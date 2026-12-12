// ai-measure/core/barTrail.js
// 바벨 궤적 "표시" 전용 유틸 (속도·렙 판정에는 관여하지 않는다).
//  1) createOneEuro      : 속도 적응형 저역통과 — 느릴 땐 강하게 눌러 떨림 제거, 빠를 땐 지연 없이 따라감
//  2) createSleeveAnchor : 슬리브(봉 끝) 추적점 ↔ 손목 오프셋 보정 — 추적이 끊겨도 점프 없이 이어감
//  3) createRepTrail     : 한 렙이 끝날 때까지 궤적 유지, 다음 렙 시작 때 새로 시작
//  4) drawSolidBarTrail  : 사라지지 않는 곡선 궤적 렌더링

const TWO_PI = Math.PI * 2;

function alphaFor(cutoffHz, dtSec) {
  const tau = 1 / (TWO_PI * cutoffHz);
  return 1 / (1 + tau / dtSec);
}

/** One-Euro 필터(2D). 좌표는 정규화(0~1), ts는 ms. */
export function createOneEuro({ minCutoff = 0.8, beta = 7, dCutoff = 1.0 } = {}) {
  let prev = null; // {x,y,ts}
  let dx = 0, dy = 0;
  return {
    filter(pt, ts) {
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return prev ? { x: prev.x, y: prev.y } : null;
      if (!prev || !Number.isFinite(ts) || ts <= prev.ts || ts - prev.ts > 1000) {
        prev = { x: pt.x, y: pt.y, ts: Number.isFinite(ts) ? ts : 0 };
        dx = 0; dy = 0;
        return { x: pt.x, y: pt.y };
      }
      const dt = Math.max(0.001, (ts - prev.ts) / 1000);
      const ad = alphaFor(dCutoff, dt);
      const rawDx = (pt.x - prev.x) / dt, rawDy = (pt.y - prev.y) / dt;
      dx += (rawDx - dx) * ad;
      dy += (rawDy - dy) * ad;
      const speed = Math.hypot(dx, dy);
      const a = alphaFor(minCutoff + beta * speed, dt);
      const x = prev.x + (pt.x - prev.x) * a;
      const y = prev.y + (pt.y - prev.y) * a;
      prev = { x, y, ts };
      return { x, y };
    },
    reset() { prev = null; dx = 0; dy = 0; },
  };
}

/**
 * 슬리브 추적점이 살아있을 땐 그 점을 쓰고, 오프셋(슬리브-손목)을 천천히 학습한다.
 * 추적이 끊기면 "손목 + 마지막 오프셋"으로 이어가 손목↔슬리브 사이 점프를 막는다.
 * 슬리브를 지정하지 않았으면(sleeve==null && 오프셋 없음) 손목을 그대로 쓴다.
 */
export function createSleeveAnchor({ maxDev = 0.12, maxStep = 0.10, stuckLimit = 12 } = {}) {
  let offset = null; // {x,y}
  let last = null;   // 마지막으로 채택한 슬리브 위치(손목 없을 때 순간이동 판별용)
  let streak = 0;    // 슬리브 추적이 손목 기준에서 연속으로 크게 벗어난 프레임 수
  return {
    resolve({ sleeve, active, wrist }) {
      if (sleeve && active) {
        // [2026-12-01] 색 추적이 천장 조명·배경으로 흘러가면(슬리브와 비슷한 밝은 색) 궤적이 화면 밖으로 튄다.
        // 손목+학습 오프셋 위치에서 maxDev(화면비율) 이상 벗어난 슬리브 점은 버리고 손목 기준으로 잇는다.
        if (wrist && offset) {
          const ex = wrist.x + offset.x, ey = wrist.y + offset.y;
          if (Math.hypot(sleeve.x - ex, sleeve.y - ey) > maxDev) {
            streak += 1;
            return { x: ex, y: ey, source: 'wrist+offset', rejected: true };
          }
        }
        // [2026-12-02] 손목이 안 보일 때(전신·손목 미검출)도 튐을 막는다: 직전 채택 위치에서
        // 한 프레임에 maxStep 이상 순간이동한 슬리브 점은 버리고 직전 위치를 유지한다.
        // 연속 stuckLimit 프레임 거부되면 실제 이동으로 보고 받아들인다(추적이 영영 얼어붙지 않게).
        if (!wrist && last) {
          if (Math.hypot(sleeve.x - last.x, sleeve.y - last.y) > maxStep) {
            streak += 1;
            if (streak < stuckLimit) return { x: last.x, y: last.y, source: 'sleeve-hold', rejected: true };
          }
        }
        streak = 0;
        last = { x: sleeve.x, y: sleeve.y };
        if (wrist) {
          const o = { x: sleeve.x - wrist.x, y: sleeve.y - wrist.y };
          offset = offset ? { x: offset.x + (o.x - offset.x) * 0.1, y: offset.y + (o.y - offset.y) * 0.1 } : o;
        }
        return { x: sleeve.x, y: sleeve.y, source: 'sleeve' };
      }
      if (wrist && offset) return { x: wrist.x + offset.x, y: wrist.y + offset.y, source: 'wrist+offset' };
      if (wrist && !sleeve) return { x: wrist.x, y: wrist.y, source: 'wrist' };
      if (sleeve) return { x: sleeve.x, y: sleeve.y, source: 'sleeve-hold' };
      return null;
    },
    hasOffset() { return !!offset; },
    rejectedStreak() { return streak; },
    clearStreak() { streak = 0; },
    reset() { offset = null; streak = 0; last = null; },
  };
}

/**
 * 렙 단위 궤적. reps(완료 렙 수)가 늘면 "끝남"으로 표시하고 궤적을 그대로 둔다.
 * 끝난 뒤 다시 움직이기 시작하면(HOLD_MS 경과 + 이동 > RESTART_DIST) 새 궤적을 시작한다.
 */
export function createRepTrail({ holdMs = 600, restartDist = 0.03, maxPoints = 2400, seedMs = 250 } = {}) {
  let pts = [];
  let lastReps = null;
  let finished = false;
  let finishTs = 0;
  let finishPt = null;
  let after = [];   // [2026-12-12] 렙이 끝난 뒤 들어온 점 — 다음 동작은 "끝난 지점"에서 이어 시작하도록 모아 둔다
  const keep = (p) => ({ x: p.x, y: p.y, ts: p.ts, ...(p.brk ? { brk: true } : null) });
  return {
    push(pt, ts, reps) {
      if (!pt || !Number.isFinite(ts)) return pts;
      if (lastReps == null) lastReps = Number.isFinite(reps) ? reps : 0;
      if (Number.isFinite(reps) && reps > lastReps) {
        lastReps = reps;
        finished = true;
        finishTs = ts;
        finishPt = pts.length ? { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y } : { x: pt.x, y: pt.y };
        after = [];
      }
      if (finished) {
        const moved = Math.hypot(pt.x - finishPt.x, pt.y - finishPt.y);
        after.push(keep({ ...pt, ts }));
        if (after.length > 400) after.shift();
        if (ts - finishTs >= holdMs && moved > restartDist) {
          // 새 동작 시작: 끝난 직후부터 모은 점으로 이어 시작(예전엔 직전 seedMs 만 승계해 앞부분이 잘렸다)
          // 정지해 있던 점은 버리고, 끝난 지점을 떠나기 시작한 점(마지막으로 끝난 지점 근처였던 점)부터 이어 쓴다
          let dep = 0;
          for (let i = after.length - 1; i >= 0; i--) {
            if (Math.hypot(after[i].x - finishPt.x, after[i].y - finishPt.y) <= restartDist) { dep = i; break; }
          }
          const seeded = after.slice(dep).filter((p) => ts - p.ts <= Math.max(seedMs, 3000));
          pts = seeded.length ? seeded : [keep({ ...pt, ts })];
          after = [];
          finished = false;
        } else {
          return pts; // 렙 종료 후 정지 구간: 궤적 유지(완성된 한 동작 그대로 보여 준다)
        }
        return pts;
      }
      pts.push(keep({ ...pt, ts }));
      if (pts.length > maxPoints) pts.shift();
      return pts;
    },
    points() { return pts; },
    isFinished() { return finished; },
    reset() { pts = []; after = []; lastReps = null; finished = false; finishTs = 0; finishPt = null; },
  };
}

/** 사라지지 않는 곡선 궤적. 중점 보간 2차 곡선으로 각진 떨림을 눈에 띄지 않게 한다.
 *  [2026-12-12] 점에 brk 표시가 있으면 거기서 선을 끊는다(처리가 느려 원판을 놓쳤다 다시 잡았을 때
 *  엉뚱한 곳으로 가로지르는 선이 그어지지 않게). */
export function drawSolidBarTrail(ctx, path, width, height, opts = {}) {
  if (!Array.isArray(path) || path.length < 2) return;
  const rgb = opts.rgb ?? '34,211,238';
  const alpha = opts.alpha ?? 0.95;
  const lineWidth = Math.max(4, width / (opts.minWidthDivisor ?? 160));
  const P = path.map(p => ({ x: p.x * width, y: p.y * height, brk: !!p.brk }));
  // brk 에서 구간을 나눈다(점 1개짜리 구간은 선이 안 되므로 그리지 않는다)
  const runs = [];
  let cur = [];
  P.forEach((p, i) => { if (p.brk && cur.length) { runs.push(cur); cur = []; } cur.push(p); if (i === P.length - 1) runs.push(cur); });
  const lines = runs.filter(r => r.length >= 2);
  if (!lines.length) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const tracePath = () => {
    ctx.beginPath();
    lines.forEach((R) => {
      ctx.moveTo(R[0].x, R[0].y);
      for (let i = 1; i < R.length - 1; i++) {
        const mx = (R[i].x + R[i + 1].x) / 2, my = (R[i].y + R[i + 1].y) / 2;
        ctx.quadraticCurveTo(R[i].x, R[i].y, mx, my);
      }
      ctx.lineTo(R[R.length - 1].x, R[R.length - 1].y);
    });
  };
  // [2026-12-02] 어두운 외곽선을 먼저 깔아 밝은 벽·검정 원판 어느 배경에서도 선이 보이게(시인성)
  if (opts.outline !== false) {
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = lineWidth + Math.max(3, lineWidth * 0.6);
    tracePath();
    ctx.stroke();
  }
  ctx.strokeStyle = `rgba(${rgb},${alpha})`;
  ctx.lineWidth = lineWidth;
  tracePath();
  ctx.stroke();
  // 시작점(작은 흰 점) · 현재점(채운 원)
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.arc(lines[0][0].x, lines[0][0].y, lineWidth * 0.7, 0, TWO_PI); ctx.fill();
  const lastRun = lines[lines.length - 1];
  const last = lastRun[lastRun.length - 1];
  ctx.fillStyle = `rgba(${rgb},1)`;
  ctx.beginPath(); ctx.arc(last.x, last.y, lineWidth * 1.1, 0, TWO_PI); ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
  ctx.restore();
}
