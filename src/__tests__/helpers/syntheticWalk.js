// 합성 걸음 생성기 — 단계 분할 알고리즘이 '사건·각도를 제대로 읽는지'만 확인하는 용도.
// 실제 사람 영상이 아니며 정상 범위 검증 근거가 아니다(Perry 9장 단계 끝 자세를 매끄럽게 이은 곡선).
export const ANCHOR_PCT = [0, 12, 31, 50, 62, 75, 87, 100];
export const NORMAL = {
  hip: [20, 20, 0, -20, -10, 15, 25, 20],
  knee: [5, 20, 5, 5, 40, 60, 25, 5],
  ankle: [0, -5, 5, 10, -15, -5, 0, 0], // 배측굴곡 +
};
const smooth = (u) => u * u * (3 - 2 * u);
export function curve(vals, pctIn) {
  const p = ((pctIn % 100) + 100) % 100;
  for (let i = 0; i + 1 < ANCHOR_PCT.length; i++) {
    if (p >= ANCHOR_PCT[i] && p <= ANCHOR_PCT[i + 1]) {
      const u = (p - ANCHOR_PCT[i]) / (ANCHOR_PCT[i + 1] - ANCHOR_PCT[i]);
      return vals[i] + (vals[i + 1] - vals[i]) * smooth(u);
    }
  }
  return vals[0];
}
const RAD = Math.PI / 180;
export function legPoints(hipFlex, kneeFlex, ankleDf, dir = 1, hip = { x: 0.5, y: 0.5 }) {
  const L1 = 0.25; const L2 = 0.25; const Lf = 0.08;
  const pt = hipFlex; const ps = hipFlex - kneeFlex;
  const knee = { x: hip.x + dir * L1 * Math.sin(pt * RAD), y: hip.y + L1 * Math.cos(pt * RAD) };
  const ank = { x: knee.x + dir * L2 * Math.sin(ps * RAD), y: knee.y + L2 * Math.cos(ps * RAD) };
  const psi = ankleDf + ps;
  const u = { x: dir * Math.cos(psi * RAD), y: -Math.sin(psi * RAD) };
  const heel = { x: ank.x - 0.25 * Lf * u.x, y: ank.y - 0.25 * Lf * u.y };
  const toe = { x: ank.x + 0.75 * Lf * u.x, y: ank.y + 0.75 * Lf * u.y };
  return { hip, knee, ank, heel, toe };
}
/** 사다리꼴 가중치: a→b 올라가고 b~c 유지, c→d 내려옴(0~1). 급변을 피하려고 쓴다. */
export const win = (p, a, b, c, d) => {
  if (p <= a || p >= d) return 0;
  if (p < b) return smooth((p - a) / (b - a));
  if (p <= c) return 1;
  return smooth((d - p) / (d - c));
};
const FOOT_L1 = 0.25; const FOOT_L2 = 0.25;
/** 발이 땅에 고정된 입각기: 무릎 굴곡을 바꿔도 골반 기준 발목 앞뒤 위치(f)는 그대로 두도록 고관절을 다시 푼다 */
export function holdFSolveHip(hip, knee, newKnee) {
  const f0 = FOOT_L1 * Math.sin(hip * RAD) + FOOT_L2 * Math.sin((hip - knee) * RAD);
  const k = newKnee * RAD;
  const A = FOOT_L1 + FOOT_L2 * Math.cos(k); const B = FOOT_L2 * Math.sin(k);
  const R = Math.hypot(A, B); const d = Math.atan2(B, A);
  return (d + Math.asin(Math.max(-1, Math.min(1, f0 / R)))) / RAD;
}
/** opts: {fps, seconds, cycleSec, dir, mod(side,pct,{hip,knee,ankle})→수정된 값, dropEvery} */
export function makeWalk({ fps = 30, seconds = 10, cycleSec = 1.1, dir = 1, mod = null, jitter = 0, seed = 1 } = {}) {
  let r = seed;
  const rnd = () => { r = (r * 16807) % 2147483647; return (r / 2147483647 - 0.5) * 2; };
  const frames = [];
  const n = Math.floor(seconds * fps);
  for (let i = 0; i < n; i++) {
    const t = (i / fps) * 1000;
    const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 1 }));
    ['left', 'right'].forEach((side) => {
      const ph = (((t / 1000) / cycleSec) * 100 + (side === 'right' ? 50 : 0)) % 100;
      let v = { hip: curve(NORMAL.hip, ph), knee: curve(NORMAL.knee, ph), ankle: curve(NORMAL.ankle, ph) };
      if (mod) {
        const r0 = mod(side, ph, v) || v;
        // keepPsi: 발바닥 각도(발 피치)를 그대로 두고 하퇴 기울기가 바뀐 만큼 발목을 맞춘다(발이 땅에 평평히 있는 구간)
        v = r0.keepPsi ? { ...r0, ankle: v.ankle + ((v.hip - v.knee) - (r0.hip - r0.knee)) } : r0;
      }
      const P = legPoints(v.hip, v.knee, v.ankle, dir);
      const idx = side === 'left' ? [23, 25, 27, 29, 31] : [24, 26, 28, 30, 32];
      [P.hip, P.knee, P.ank, P.heel, P.toe].forEach((q, k) => {
        lm[idx[k]] = { x: q.x + jitter * rnd(), y: q.y + jitter * rnd(), visibility: 1 };
      });
    });
    frames.push({ t, lm });
  }
  return frames;
}
