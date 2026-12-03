// ai-measure/core/multiCamSync.js
// 3카메라 시간 맞춤·분석 순서 관리. 전부 순수 함수/클래스라 브라우저 없이 테스트된다.
//
// 배경: 웹캠 3대는 하드웨어 동기가 없다. 그래서
//  1) 프레임마다 "찍힌 시각"(captureTime, 없으면 도착 시각)을 카메라별로 기록하고,
//  2) 녹화 시작 시 각 카메라 첫 프레임 시각 차이(offset)와 속도 차이(drift)를 저장해 두고,
//  3) 분석은 카메라별로 따로 하되(3D 삼각측량 안 함) 시각은 위 기록을 쓴다.
// 이 값은 "참고용 동기 품질"이며 1프레임(60fps에서 약 16.7ms) 이하 정렬을 보장하지 않는다.

/** 카메라 1대의 프레임 시각 기록. */
export class FrameClock {
  constructor({ keep = 240 } = {}) {
    this.keep = keep;
    this.count = 0;          // 지금까지 받은 프레임 수
    this.firstTs = null;
    this.lastTs = null;
    this._recent = [];       // 최근 프레임 시각(ms)
  }

  /** 새 프레임 도착. ts 는 captureTime 또는 performance.now(). 역행·중복은 무시. */
  push(ts) {
    if (!Number.isFinite(ts)) return false;
    if (this.lastTs != null && ts <= this.lastTs) return false;
    if (this.firstTs == null) this.firstTs = ts;
    this.lastTs = ts;
    this.count += 1;
    this._recent.push(ts);
    if (this._recent.length > this.keep) this._recent.shift();
    return true;
  }

  /** 최근 구간 평균 fps(프레임 3개 미만이면 null). */
  fps() {
    const r = this._recent;
    if (r.length < 3) return null;
    const span = r[r.length - 1] - r[0];
    return span > 0 ? Math.round(((r.length - 1) / span) * 1000) : null;
  }

  /** 프레임 간격 표준편차(ms) — 값이 크면 프레임이 고르게 안 들어오는 것. */
  jitterMs() {
    const r = this._recent;
    if (r.length < 4) return null;
    const d = [];
    for (let i = 1; i < r.length; i += 1) d.push(r[i] - r[i - 1]);
    const mean = d.reduce((a, b) => a + b, 0) / d.length;
    const v = d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length;
    return Math.round(Math.sqrt(v) * 10) / 10;
  }

  /** 지금까지 평균 fps(처음~마지막). 녹화 구간 요약용. */
  overallFps() {
    if (this.count < 2 || this.firstTs == null) return null;
    const span = this.lastTs - this.firstTs;
    return span > 0 ? ((this.count - 1) / span) * 1000 : null;
  }

  reset() {
    this.count = 0; this.firstTs = null; this.lastTs = null; this._recent = [];
  }
}

/**
 * <video> 새 프레임마다 clock.push 를 부른다. requestVideoFrameCallback 이 있으면 captureTime 사용,
 * 없으면 requestAnimationFrame 으로 currentTime 변화를 본다. 반환값은 해제 함수.
 * latest 객체에 마지막 프레임 정보를 채워 준다({ts, counter}).
 */
export function attachFrameClock(video, clock, latest = {}) {
  let stopped = false;
  let handle = null;
  latest.counter = latest.counter || 0;
  const hasRvfc = video && typeof video.requestVideoFrameCallback === 'function';
  if (hasRvfc) {
    const cb = (now, meta) => {
      if (stopped) return;
      const ts = Number.isFinite(meta?.captureTime) ? meta.captureTime : now;
      if (clock.push(ts)) { latest.ts = ts; latest.counter += 1; }
      handle = video.requestVideoFrameCallback(cb);
    };
    handle = video.requestVideoFrameCallback(cb);
    return () => { stopped = true; try { video.cancelVideoFrameCallback?.(handle); } catch (e) { /* noop */ } };
  }
  let lastMedia = -1;
  const tick = () => {
    if (stopped) return;
    if (video && video.currentTime !== lastMedia) {
      lastMedia = video.currentTime;
      const ts = performance.now();
      if (clock.push(ts)) { latest.ts = ts; latest.counter += 1; }
    }
    handle = requestAnimationFrame(tick);
  };
  handle = requestAnimationFrame(tick);
  return () => { stopped = true; if (handle != null) cancelAnimationFrame(handle); };
}

/**
 * 한 번에 포즈 추론은 한 카메라씩만 돈다(브라우저 한 스레드). 그래서 "다음에 어느 카메라 프레임을
 * 분석할지"를 정한다: 새 프레임이 있는 카메라 중 (마지막 분석 후 경과 × 가중치)가 가장 큰 쪽.
 * 접지·체공은 옆 카메라 정밀도에 달려 있어 옆 가중치를 높게 둔다.
 */
export function createAnalysisScheduler(weights = { side: 2, back: 1, front: 1 }) {
  const lastRun = {};
  const analyzed = {};
  return {
    /**
     * @param {number} now
     * @param {Record<string,{counter:number}>} latest  카메라별 마지막 프레임 정보
     * @returns {string|null} 이번에 분석할 role (분석할 새 프레임이 없으면 null)
     */
    next(now, latest) {
      let best = null; let bestScore = -Infinity;
      for (const role of Object.keys(weights)) {
        const l = latest?.[role];
        if (!l || !(l.counter > (analyzed[role] || 0))) continue;
        const since = lastRun[role] == null ? 1000 : now - lastRun[role]; // 한 번도 안 돈 카메라는 먼저
        const score = since * weights[role];
        if (score > bestScore) { bestScore = score; best = role; }
      }
      return best;
    },
    /** role 의 프레임 counter 를 분석했다고 기록. */
    done(role, now, counter) {
      lastRun[role] = now;
      analyzed[role] = counter;
    },
    reset() {
      for (const k of Object.keys(lastRun)) delete lastRun[k];
      for (const k of Object.keys(analyzed)) delete analyzed[k];
    },
  };
}

/**
 * 녹화 구간 동기 요약. 기준 카메라(기본 side) 대비 시작 오프셋(ms)과 속도 차이(%)를 낸다.
 * @param {Record<string,FrameClock>} clocks role → 녹화 구간 FrameClock
 */
export function summarizeSync(clocks, ref = 'side') {
  const roles = Object.keys(clocks || {}).filter((r) => clocks[r] && clocks[r].count > 1);
  const base = clocks?.[ref] && clocks[ref].count > 1 ? ref : roles[0];
  if (!base) return { ref: null, cameras: {}, quality: 'unknown', maxOffsetMs: null };
  const baseFps = clocks[base].overallFps();
  const cameras = {};
  let maxOff = 0;
  for (const r of roles) {
    const c = clocks[r];
    const fps = c.overallFps();
    const offsetMs = Math.round((c.firstTs - clocks[base].firstTs) * 10) / 10;
    const driftPct = baseFps && fps ? Math.round(((fps / baseFps) - 1) * 10000) / 100 : null;
    cameras[r] = {
      frames: c.count,
      fps: fps != null ? Math.round(fps * 10) / 10 : null,
      jitterMs: c.jitterMs(),
      offsetMs,
      driftPct,
    };
    if (r !== base) maxOff = Math.max(maxOff, Math.abs(offsetMs));
  }
  const frameMs = baseFps ? 1000 / baseFps : 16.7;
  const quality = roles.length < 2 ? 'single' : maxOff <= frameMs ? 'good' : maxOff <= frameMs * 3 ? 'fair' : 'poor';
  return { ref: base, cameras, maxOffsetMs: Math.round(maxOff * 10) / 10, quality };
}

export const SYNC_QUALITY_KO = {
  good: '시작 시각 차이 1프레임 이내',
  fair: '시작 시각 차이 1~3프레임',
  poor: '시작 시각 차이 3프레임 초과',
  single: '카메라 1대',
  unknown: '확인 불가',
};
