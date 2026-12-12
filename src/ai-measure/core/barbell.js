// ai-measure/core/barbell.js
// 바벨 위치/이동 추적 — MediaPipe 손목(LEFT/RIGHT_WRIST) 중점을 바벨 손잡이 위치로 본다.
// 별도 객체검출 없이 사람 관절만으로 바벨 궤적을 근사(역도/1RM 보조용).
//
//  - 바벨 중심 = 양 손목 중점 (둘 중 하나만 보이면 그 손목)
//  - 수직 변위(ROM): 한 세트 동안의 y 최저점~최고점 폭
//  - 화면비율 → cm 변환은 사람 키 스케일 사용(geometry.offsetToCm 와 동일 원리)

import { LM, getFrameAspect } from './geometry';

/** 양 손목 중점(정규화 0~1). 손목이 안 보이면 null. */
export function barbellPoint(lms) {
  if (!lms) return null;
  const lw = lms[LM.LEFT_WRIST], rw = lms[LM.RIGHT_WRIST];
  const vis = (p) => p && (p.visibility == null || p.visibility >= 0.3);
  if (vis(lw) && vis(rw)) return { x: (lw.x + rw.x) / 2, y: (lw.y + rw.y) / 2 };
  if (vis(lw)) return { x: lw.x, y: lw.y };
  if (vis(rw)) return { x: rw.x, y: rw.y };
  return null;
}

/**
 * 바벨 기울기(deg): 양 손목을 잇는 선이 수평에서 벗어난 각. 정면·후면 촬영 모두에서 쓸 수 있고
 * (절댓값 기준은 촬영 방향과 무관), 양수=화면 오른쪽이 낮음 — 부호는 화면 기준이라 후면에서는
 * 사람의 좌우와 반대다. 측면 촬영에서는 호출하지 않는다. 손목 하나라도 안 보이면 null(정직성: 추정하지 않음).
 * 손목은 바를 잡은 손 위치라 실제 바 각도의 근사치다(그립 폭·손목 각도 영향).
 */
export function barTiltDeg(lms) {
  if (!lms) return null;
  const lw = lms[LM.LEFT_WRIST], rw = lms[LM.RIGHT_WRIST];
  const vis = (p) => p && (p.visibility == null || p.visibility >= 0.3);
  if (!vis(lw) || !vis(rw)) return null;
  const dx = (rw.x - lw.x) * getFrameAspect(), dy = rw.y - lw.y;
  if (!dx && !dy) return null;
  // 미러링 없는 정면 영상은 왼손목이 화면 오른쪽이므로 dx 부호를 맞춰 수평 기준으로 환산.
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const folded = deg > 90 ? deg - 180 : deg < -90 ? deg + 180 : deg;
  return folded;
}

/** 기울기 샘플(deg 배열) 요약: 절대값 평균/최대, 부호 있는 중앙값(한쪽으로 기우는 경향). */
export function summarizeBarTilt(samples = []) {
  const v = samples.filter((x) => Number.isFinite(x));
  if (v.length < 5) return null;
  const abs = v.map(Math.abs);
  const sorted = [...v].sort((a, b) => a - b);
  const r1 = (x) => Math.round(x * 10) / 10;
  return {
    meanAbsDeg: r1(abs.reduce((s, x) => s + x, 0) / abs.length),
    maxAbsDeg: r1(Math.max(...abs)),
    medianDeg: r1(sorted[Math.floor(sorted.length / 2)]),
    samples: v.length,
  };
}

// 추적 안정화 상수 (민감도 낮춤)
//  - EMA_ALPHA: 작을수록 부드러움↑(떨림↓). 0.25 = 강한 떨림 완화.
//  - DEADZONE:  이보다 작은 프레임 간 이동은 "정지"로 보고 무시(미세 흔들림 컷).
const EMA_ALPHA = 0.25;
const DEADZONE = 0.004; // 화면비율(0~1) 기준 약 0.4% — 미세 떨림 흡수

/**
 * 한 세트(reps) 동안 바벨 궤적을 누적해 ROM·반복을 추정하는 트래커.
 * createBarbellTracker() → tracker.push(point, ts) 반복 → tracker.summary().
 *
 * 안정화 처리:
 *  1) EMA 평활 — 들어온 좌표를 부드럽게 만들어 떨림 제거.
 *  2) 데드존 — 직전 평활값과의 이동이 미세하면 위치를 갱신하지 않음(정지로 간주).
 *  이 두 가지로 "가만히 있어도 ROM이 커지는" 문제와 "선이 튀는" 문제를 함께 잡는다.
 */
export function createBarbellTracker() {
  const samples = [];     // { x, y, ts } — 평활·데드존 적용된 안정 좌표
  let minY = Infinity, maxY = -Infinity;
  let sx = null, sy = null; // EMA 상태(평활 좌표)

  return {
    reset() {
      samples.length = 0; minY = Infinity; maxY = -Infinity; sx = null; sy = null;
    },
    push(point, ts) {
      if (!point) return;
      // 1) EMA 평활
      if (sx == null) { sx = point.x; sy = point.y; }
      else {
        sx = sx + (point.x - sx) * EMA_ALPHA;
        sy = sy + (point.y - sy) * EMA_ALPHA;
      }
      // 2) 데드존 — 직전 안정 좌표와 거의 같으면 정지로 보고 새 점 추가 안 함
      const last = samples[samples.length - 1];
      if (last) {
        const dx = sx - last.x, dy = sy - last.y;
        if (Math.hypot(dx, dy) < DEADZONE) {
          // 시간만 갱신(정지 구간도 시간엔 포함되도록)
          last.ts = ts;
          return;
        }
      }
      samples.push({ x: sx, y: sy, ts });
      if (sy < minY) minY = sy;
      if (sy > maxY) maxY = sy;
    },
    /** 화면에 그릴 안정 좌표(궤적) 반환 */
    path() { return samples; },
    /** 현재 안정(평활) 좌표 — 점 표시용 */
    current() { return sx == null ? null : { x: sx, y: sy }; },
    /** @returns {{ romRatio:number, samples:number, durationMs:number }|null} */
    summary() {
      if (samples.length < 5) return null;
      const romRatio = maxY - minY;            // 화면비율(0~1) 수직 변위
      const durationMs = samples[samples.length - 1].ts - samples[0].ts;
      return {
        romRatio: Math.round(romRatio * 1000) / 1000,
        samples: samples.length,
        durationMs: Math.round(durationMs),
      };
    },
  };
}

/**
 * 화면비율 변위 → cm. personHeightRatio(머리~발목 y폭)와 실제 키로 스케일.
 */
export function romToCm(romRatio, personHeightRatio, heightCm) {
  if (!romRatio || !personHeightRatio || !heightCm) return null;
  return Math.round((romRatio / personHeightRatio) * heightCm * 10) / 10;
}

export function romToCmScaled(romRatio, cmPerRatio) {
  const ratio = Number(romRatio);
  const scale = Number(cmPerRatio);
  if (!Number.isFinite(ratio) || ratio <= 0 || !Number.isFinite(scale) || scale <= 0) return null;
  return Math.round(ratio * scale * 10) / 10;
}

export function trimPathToRange(samples, startMs, endMs) {
  const start = Number(startMs);
  const end = Number(endMs);
  if (!Array.isArray(samples) || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const picked = samples.filter((s) => {
    const ts = Number(s?.ts);
    return Number.isFinite(ts) && ts >= start && ts <= end;
  });
  if (picked.length < 2) return null;
  const ys = picked.map(s => Number(s.y)).filter(Number.isFinite);
  if (ys.length < 2) return null;
  return {
    samples: picked.length,
    durationMs: Math.round(Number(picked[picked.length - 1].ts) - Number(picked[0].ts)),
    romRatio: Math.max(...ys) - Math.min(...ys),
    path: picked,
  };
}

/** 사람 화면상 신장(머리~발목 y폭, 0~1) */
/**
 * [2026-12-01] 누운 자세(벤치) 신체 길이 비율 — 코~발목 직선거리(프레임 높이 기준, 가로 보정).
 * personHeightRatio 는 세로 차이만 써서 누우면 값이 작아져 cm 환산이 폭증한다(수직이동 100cm대 오류).
 * 사람 신장 = 코~발목 길이로 근사하므로 같은 키 환산식(heightCm / ratio)에 그대로 쓴다.
 */
export function bodyLengthRatio(lms, aspect = 1) {
  if (!lms) return null;
  const top = lms[LM.NOSE] || lms[LM.LEFT_EAR] || lms[LM.RIGHT_EAR];
  const ankles = [lms[LM.LEFT_ANKLE], lms[LM.RIGHT_ANKLE]].filter(Boolean);
  if (!top || !ankles.length) return null;
  const A = Number(aspect) > 0 ? Number(aspect) : 1;
  const d = Math.max(...ankles.map(a => Math.hypot((a.x - top.x) * A, a.y - top.y)));
  return d > 0 ? d : null;
}

export function personHeightRatio(lms) {
  if (!lms) return null;
  const top = lms[LM.NOSE] || lms[LM.LEFT_EAR] || lms[LM.RIGHT_EAR];
  const ankles = [lms[LM.LEFT_ANKLE], lms[LM.RIGHT_ANKLE]].filter(Boolean);
  if (!top || !ankles.length) return null;
  const botY = Math.max(...ankles.map(a => a.y));
  return Math.abs(botY - top.y);
}

/**
 * 궤적(trail) 점 추가 — 손목 랜드마크가 튀는 구간(랙 포지션·캐치에서 손이 가려질 때)을 걸러 선이 어지럽지 않게 한다.
 *  · 한 프레임에 maxJump(정규화) 넘게 움직인 점은 건너뛴다. 단, 연속 maxSkip 번 건너뛰면 실제 이동으로 보고 받아들인다.
 *  · 받아들인 점은 살짝 평활(ema)한다. keepMs 보다 오래된 점은 버린다.
 *  · [2026-12-12 처리 fps 보정] maxSpeed(정규화/초)를 주면 허용 이동량을 "프레임당 고정값"이 아니라
 *    max(maxJump, maxSpeed × 경과초)로 잡는다. 처리가 4~8fps 로 느려지면 정상적인 빠른 동작도 한 프레임에 0.12 를
 *    넘어 계속 걸러져 궤적이 끊기고, 3번 건너뛴 뒤엔 엉뚱한 위치로 한꺼번에 튀었다(원판 놓침 후 재획득도 동일).
 *  · gapMs 이상 비었거나, 건너뛰기 한도에 걸려 억지로 받아들인 점은 state.broke=true 로 표시한다 —
 *    호출한 쪽이 선을 이어 그리지 않고 끊어서(새 구간) 시작하게 하기 위함.
 * trail 은 배열(변경됨), state 는 { skipped, broke } 객체. 점이 추가되면 true.
 */
export function pushTrailPoint(trail, state, p, ts, { maxJump = 0.12, maxSkip = 3, ema = 0.6, keepMs = 1200, maxSpeed = null, gapMs = null } = {}) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  const last = trail[trail.length - 1];
  let pt = { x: p.x, y: p.y, ts };
  state.broke = false;
  if (last) {
    const jump = Math.hypot(p.x - last.x, p.y - last.y);
    const dtSec = Math.max(0, (ts - last.ts) / 1000);
    const allowed = Number.isFinite(maxSpeed) && maxSpeed > 0 ? Math.max(maxJump, maxSpeed * dtSec) : maxJump;
    const gap = Number.isFinite(gapMs) && gapMs > 0 && ts - last.ts > gapMs;
    if (jump > allowed && (state.skipped || 0) < maxSkip) { state.skipped = (state.skipped || 0) + 1; return false; }
    // 한도까지 걸러내다 억지로 받아들이는 점 = 순간이동(다른 물체로 옮겨 탔을 가능성) → 선을 이어 그리지 않는다
    const forced = jump > allowed;
    state.skipped = 0;
    if (gap || forced) { state.broke = true; pt = { x: p.x, y: p.y, ts }; }
    else pt = { x: last.x + ema * (p.x - last.x), y: last.y + ema * (p.y - last.y), ts };
  }
  trail.push(pt);
  while (trail.length && ts - trail[0].ts > keepMs) trail.shift();
  return true;
}
