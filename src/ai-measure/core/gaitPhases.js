// ai-measure/core/gaitPhases.js
// ═════════════════════════════════════════════════════════════════
//  [2026-12-09] 걸음 단계 나누기 → 단계별 각도 → 정상 대비 편위 후보
//
//  목적: 기존 보행·러닝 측정(측면 촬영)에 '걸음 8단계(초기접지~말기유각)'별 관절 각도를 더해
//        정상 보행 자료(Perry 9장, 관찰을 통한 보행분석 등)와 견줘 이상 걸음 '후보'를 찾는다.
//        기존 추적기(GaitCycleTracker·AngleAccumulator·BiomechAccumulator)는 건드리지 않고
//        같은 프레임을 한 번 더 받아 쓰는 별도 추적기다("있던 것에 추가").
//
//  정직성 원칙 (프로젝트 설계 원칙: 바로 확정 판정하지 않는다)
//   · 단일 카메라 2D 좌표 기반의 '참고 추정'이다. 결과는 전부 '후보'이며 신뢰도와 사이클 수를 함께 낸다.
//   · 책 숫자(Perry 9장 단계별 자세)는 비교 기준(REF)으로만 쓰고, 2D 오차를 감안한 허용폭(PHASE_TUNING)은
//     '앱 보정값'으로 따로 둔다. 허용폭은 책 값이 아니며 센터 실측으로 조정할 시작값이다.
//   · 측면 촬영에서만 계산한다(앞·뒤에서는 무릎·고관절 굴곡을 잴 수 없다).
//   · 발 안쪽·바깥쪽으로 쏠리는 회내/회외는 2D 로 믿을 수 없어 판정하지 않는다.
//   · 단계 경계(%)는 영상에서 찾은 사건(반대발 뗌·뒤꿈치 듦·반대발 닿음·이 발 뗌 등)으로 잡고,
//     못 찾으면 Perry 고정 % 로 대신한다. 이때는 notes 에 적는다.
//   · 달리기는 걷기 8단계가 그대로 맞지 않아 단계 표 대신 닿기·최대굽힘·뗄 때 각도만 기록한다.
//
//  각도 약속 (측면, 화면 y 는 아래로 증가)
//   · 대퇴 기울기(고관절 굴곡 근사) = 무릎이 엉덩이보다 앞이면 +. 골반 기울기는 반영하지 않는다.
//   · 무릎 굴곡 = 대퇴 기울기 − 하퇴 기울기. 0 미만이면 과신전 쪽(부호 있음).
//   · 발목 = 발 피치(발끝 위가 +) − 하퇴 기울기. 배측굴곡 +, 저측굴곡 −.
//     발 피치는 사람마다 뒤꿈치·발끝 점 위치 차이가 있어 '발바닥이 평평한 중간입각기' 값을 0 으로 맞춘다.
// ═════════════════════════════════════════════════════════════════
import { getFrameAspect } from './geometry.js';
import { classifyGaitMode } from './gaitMode.js';

// ── 앱 보정값(책 숫자가 아님): 2D 오차 허용폭과 판정 문턱 ──
export const PHASE_TUNING = {
  resampleHz: 60,
  maxGapMs: 250,              // 이보다 긴 누락은 이어 붙이지 않는다
  minVisibility: 0.3,
  smoothSec: 0.08,
  minFrames: 45,
  minCyclesPerSide: 3,        // 한 발당 이 수 미만이면 '표본 부족'
  walkCycleSec: [0.6, 2.4],
  runCycleSec: [0.4, 1.4],
  icProminenceFrac: 0.4,      // 앞뒤 흔들림 폭의 이 비율 이상 솟은 봉우리만 접지로 인정
  minIcDistSec: 0.35,
  oppTOPct: [3, 28], oppICPct: [33, 68], ownTOPct: [48, 80],   // 사건 순서 검증 범위(% 주기)
  heelRiseDeg: 5,             // 평평한 발 대비 발끝이 이만큼 내려가면 뒤꿈치 듦으로 본다
  heelRiseStartDeg: 1.5,      // 거슬러 올라가 내려가기 시작한 점을 찾을 때 문턱
  heelRiseClampPct: [20, 46],
  offsetWindowPct: [8, 30],   // 발바닥 평평 구간 후보(부하반응~중간입각기)
  boundaryWindowPct: 1.5,     // 경계 각도는 ±1.5% 평균
  // 편위 후보 허용폭(도)
  tolHipDeg: 10,
  tolKneeDeg: 10,
  tolAnkleDeg: 10,
  tolBigMult: 2,              // 허용폭의 이 배수를 넘으면 '위험' 단계
  hyperextDeg: -5,            // 입각기 무릎이 이보다 더 뒤로 젖혀지면 과신전 후보
  lrKneePeakLowDeg: 10,       // 부하반응기 무릎 굴곡 최대가 이보다 작으면 충격 흡수 부족 후보
  swingKneePeakLowDeg: 45,    // 유각기 무릎 굴곡 최대가 이보다 작으면 굴곡 부족 후보
  tswKneeHighDeg: 15,         // 말기 유각기 끝 무릎이 이보다 굽어 있으면 덜 펴짐 후보
  stanceKneeHighDeg: 15,      // 중간·말기 입각기 무릎이 이보다 굽어 있으면 과굴곡 후보
  hipExtLowDeg: -10,          // 말기입각~전유각 최대 신전이 이보다 덜하면(예: -4) 신전 부족 후보
  hipSwingPeakLowDeg: 15,
  hipLrHighDeg: 30,           // 부하반응기 고관절(허벅지) 굽힘이 이보다 크면 과도한 굴곡 후보 — Perry 13장 p.240 '>30°'
  ankleDfStanceLowDeg: 0,     // 입각기 최대 배측굴곡이 이보다 작으면 부족 후보
  ankleDfStanceHighDeg: 20,
  ankleSwingDropDeg: -10,     // 중간·말기 유각기 발목이 이보다 더 저측이면 처짐 후보
  pswPfLowDeg: -5,            // 전유각기 끝 발목이 이보다 덜 저측이면 밀어내기 약함 후보
  heelRiseEarlyPct: 22,
  heelRiseLatePct: 46,
  lrDiffDeg: 10,              // 좌우 같은 단계 값 차이
  wobbleAmpDeg: 4,
  wobbleReversals: 2,          // 정상 2회 전환을 뺀 추가 전환 수
  contactHeelDeg: 7,          // 접지 때 발끝이 이만큼 위면 뒤꿈치 접지
  contactForeDeg: -7,
  frontHipSepRatio: 0.15,     // 좌우 엉덩이 가로 간격 ÷ 다리 길이가 이 이상이면 정면·후면(또는 많이 비스듬한) 촬영
};
const T = PHASE_TUNING;

// ── 비교 기준: Perry 9장 '단계별 자세' 각 단계 끝 시점 값(p.140~150, GAIT_PERRY_LIMB_POSTURES) ──
// 부호: 고관절 굴곡 +, 무릎 굴곡 +, 발목 배측굴곡 +(저측굴곡 −). 초기접지기는 0% 시점.
export const PHASE_KEYS = ['ic', 'lr', 'mst', 'tst', 'psw', 'isw', 'msw', 'tsw'];
export const PHASE_NAMES = {
  ic: '초기 접지기', lr: '부하 반응기', mst: '중간 입각기', tst: '말기 입각기',
  psw: '전유각기', isw: '초기 유각기', msw: '중간 유각기', tsw: '말기 유각기',
};
export const PHASE_REF_END = {
  ic:  { hip: 20,  knee: 5,  ankle: 0 },
  lr:  { hip: 20,  knee: 20, ankle: -5 },
  mst: { hip: 0,   knee: 5,  ankle: 5 },
  tst: { hip: -20, knee: 5,  ankle: 10 },
  psw: { hip: -10, knee: 40, ankle: -15 },
  isw: { hip: 15,  knee: 60, ankle: -5 },
  msw: { hip: 25,  knee: 25, ankle: 0 },
  tsw: { hip: 20,  knee: 5,  ankle: 0 },
};
// 사건을 못 찾았을 때 쓰는 Perry 고정 경계(% 보행주기, p.9~18 / 9장)
export const PHASE_FIXED_PCT = { icEnd: 2, lrEnd: 12, mstEnd: 31, tstEnd: 50, pswEnd: 62, iswEnd: 75, mswEnd: 87 };

const DEG = 180 / Math.PI;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (n) => (n == null || !isNum(n) ? null : Math.round(n * 10) / 10);
const median = (arr) => {
  const a = arr.filter(isNum).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const pct = (arr, p) => {
  const a = arr.filter(isNum).sort((x, y) => x - y);
  if (!a.length) return null;
  return a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
};
const clampPct = (p) => Math.min(T.heelRiseClampPct[1], Math.max(T.heelRiseClampPct[0], p));
const vis = (p) => !!p && (p.visibility == null || p.visibility >= T.minVisibility);

// ── 프레임 저장 ──
// 한 프레임 = [t, (좌) hipx,hipy,knx,kny,akx,aky,hex,hey,tox,toy, (우) 같은 10개]. 안 보이면 NaN.
const SIDE_LM = { left: [23, 25, 27, 29, 31], right: [24, 26, 28, 30, 32] };
const NCH = 20;

export class GaitPhaseTracker {
  constructor({ maxFrames = 24000 } = {}) {
    this.frames = [];
    this.maxFrames = maxFrames;
  }

  push(lm, ts) {
    if (!lm || !isNum(ts)) return;
    if (this.frames.length >= this.maxFrames) return;
    const asp = getFrameAspect() || 1;
    const row = new Array(1 + NCH).fill(NaN);
    row[0] = ts;
    let any = false;
    ['left', 'right'].forEach((side, si) => {
      const pts = SIDE_LM[side].map((i) => lm[i]);
      if (!pts.every(vis)) return;
      pts.forEach((p, k) => {
        row[1 + si * 10 + k * 2] = p.x * asp;
        row[1 + si * 10 + k * 2 + 1] = p.y;
      });
      any = true;
    });
    if (any) this.frames.push(row);
  }

  summary(opts = {}) {
    return analyzePhases(this.frames, opts);
  }
}

// ── 균일 격자 재표본 ──
function resample(frames, hz) {
  if (frames.length < 2) return null;
  const t0 = frames[0][0];
  const t1 = frames[frames.length - 1][0];
  const dt = 1000 / hz;
  const n = Math.floor((t1 - t0) / dt) + 1;
  if (n < 2) return null;
  const out = Array.from({ length: NCH }, () => new Float64Array(n).fill(NaN));
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = t0 + i * dt;
    while (j < frames.length - 2 && frames[j + 1][0] < t) j++;
    const a = frames[j]; const b = frames[j + 1];
    if (!b || t < a[0] - 1e-6 || t > b[0] + 1e-6) continue;
    if (b[0] - a[0] > T.maxGapMs) continue;
    const u = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < NCH; c++) {
      const va = a[1 + c]; const vb = b[1 + c];
      if (isNum(va) && isNum(vb)) out[c][i] = va + (vb - va) * u;
    }
  }
  return { t0, dt, n, ch: out };
}

function smooth(sig, win) {
  if (win <= 1) return sig;
  const n = sig.length; const half = Math.floor(win / 2);
  const out = new Float64Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    let s = 0; let c = 0;
    for (let k = Math.max(0, i - half); k <= Math.min(n - 1, i + half); k++) {
      if (isNum(sig[k])) { s += sig[k]; c++; }
    }
    if (c >= Math.ceil(win / 2) && isNum(sig[i])) out[i] = s / c;
  }
  return out;
}

// 국소 봉우리(sign=+1) / 골(sign=-1)
function findExtrema(sig, sign, minDist, minProm, promWin) {
  const n = sig.length; const out = [];
  for (let i = 1; i < n - 1; i++) {
    const v = sig[i];
    if (!isNum(v)) continue;
    let ok = true;
    for (let k = Math.max(0, i - minDist); k <= Math.min(n - 1, i + minDist); k++) {
      if (k === i || !isNum(sig[k])) continue;
      if (sign * sig[k] > sign * v || (sign * sig[k] === sign * v && k < i)) { ok = false; break; }
    }
    if (!ok) continue;
    let prom = 0;
    for (let k = Math.max(0, i - promWin); k <= Math.min(n - 1, i + promWin); k++) {
      if (isNum(sig[k])) prom = Math.max(prom, sign > 0 ? v - sig[k] : sig[k] - v);
    }
    if (prom >= minProm) out.push(i);
  }
  return out;
}

// 보간으로 시각(격자 소수 인덱스)의 값
function at(sig, x) {
  const i = Math.floor(x); const u = x - i;
  const a = sig[i]; const b = sig[i + 1];
  if (!isNum(a)) return NaN;
  if (u === 0 || !isNum(b)) return a;
  return a + (b - a) * u;
}
function meanAround(sig, x, w) {
  const lo = Math.max(0, Math.floor(x - w)); const hi = Math.min(sig.length - 1, Math.ceil(x + w));
  let s = 0; let c = 0;
  for (let k = lo; k <= hi; k++) if (isNum(sig[k])) { s += sig[k]; c++; }
  return c ? s / c : NaN;
}
function rangeStat(sig, a, b, kind) {
  const lo = Math.max(0, Math.ceil(a)); const hi = Math.min(sig.length - 1, Math.floor(b));
  let best = NaN;
  for (let k = lo; k <= hi; k++) {
    const v = sig[k];
    if (!isNum(v)) continue;
    if (!isNum(best) || (kind === 'max' ? v > best : v < best)) best = v;
  }
  return best;
}
function argExtreme(sig, a, b, kind) {
  const lo = Math.max(0, Math.ceil(a)); const hi = Math.min(sig.length - 1, Math.floor(b));
  let best = NaN; let bi = -1;
  for (let k = lo; k <= hi; k++) {
    const v = sig[k];
    if (!isNum(v)) continue;
    if (bi < 0 || (kind === 'max' ? v > best : v < best)) { best = v; bi = k; }
  }
  return bi;
}
function validFrac(sig, a, b) {
  const lo = Math.max(0, Math.ceil(a)); const hi = Math.min(sig.length - 1, Math.floor(b));
  if (hi < lo) return 0;
  let c = 0;
  for (let k = lo; k <= hi; k++) if (isNum(sig[k])) c++;
  return c / (hi - lo + 1);
}

// ── 관절 신호 (한 발) ──
function sideSignals(g, side, dir, hipMidX, win) {
  const o = side === 'left' ? 0 : 10;
  const { n, ch } = g;
  const f = new Float64Array(n); const s = new Float64Array(n);
  const hip = new Float64Array(n); const knee = new Float64Array(n);
  const phi = new Float64Array(n); const psi = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const hx = ch[o][i]; const hy = ch[o + 1][i]; const kx = ch[o + 2][i]; const ky = ch[o + 3][i];
    const ax = ch[o + 4][i]; const ay = ch[o + 5][i]; const ex = ch[o + 6][i]; const ey = ch[o + 7][i];
    const tx = ch[o + 8][i]; const ty = ch[o + 9][i];
    if (![hx, hy, kx, ky, ax, ay, ex, ey, tx, ty].every(isNum)) {
      f[i] = s[i] = hip[i] = knee[i] = phi[i] = psi[i] = NaN; continue;
    }
    const pt = Math.atan2(dir * (kx - hx), ky - hy) * DEG;
    const ps = Math.atan2(dir * (ax - kx), ay - ky) * DEG;
    hip[i] = pt; phi[i] = ps; knee[i] = pt - ps;
    psi[i] = Math.atan2(-(ty - ey), dir * (tx - ex)) * DEG;
    f[i] = dir * (ax - (isNum(hipMidX[i]) ? hipMidX[i] : hx));
    s[i] = dir * (ax - kx);
  }
  return {
    f: smooth(f, win), s: smooth(s, win), hip: smooth(hip, win), knee: smooth(knee, win),
    phi: smooth(phi, win), psi: smooth(psi, win),
  };
}

// ── 메인 ──
export function analyzePhases(frames, opts = {}) {
  const { mode: modeOpt = 'auto', orientation = 'side' } = opts;
  const fail = (reason) => ({ version: 1, ok: false, reason });
  if (orientation && orientation !== 'side') return fail('측면 촬영에서만 단계별 분석을 합니다');
  if (!frames || frames.length < T.minFrames) return fail('프레임이 부족합니다');

  const g = resample(frames, T.resampleHz);
  if (!g) return fail('프레임이 부족합니다');
  const { n, dt, ch } = g;
  const hz = 1000 / dt;

  // 진행 방향: 발끝이 뒤꿈치보다 향하는 쪽
  let dirSum = 0; let dirN = 0;
  for (let i = 0; i < n; i++) {
    [0, 10].forEach((o) => {
      const h = ch[o + 6][i]; const t = ch[o + 8][i];
      if (isNum(h) && isNum(t)) { dirSum += t - h; dirN++; }
    });
  }
  if (!dirN || Math.abs(dirSum / dirN) < 0.003) return fail('진행 방향을 알 수 없습니다');
  const dir = dirSum > 0 ? 1 : -1;

  // 측면 촬영 확인: 정면·후면이면 좌우 엉덩이가 가로로 멀리 떨어져 보인다
  const seps = []; const legs = [];
  for (let i = 0; i < n; i += 3) {
    const a = ch[0][i]; const b = ch[10][i]; const hy = ch[1][i]; const ay = ch[5][i];
    if (isNum(a) && isNum(b)) seps.push(Math.abs(a - b));
    if (isNum(hy) && isNum(ay)) legs.push(ay - hy);
  }
  const hipSepRatio = median(seps) != null && median(legs) > 0 ? median(seps) / median(legs) : null;
  const obliqueView = hipSepRatio != null && hipSepRatio >= T.frontHipSepRatio;
  if (obliqueView && !orientation) return fail('정면·후면(또는 많이 비스듬한) 영상으로 보여 단계별 각도를 계산하지 않았습니다. 옆에서 찍은 영상이 필요합니다');

  const win = Math.max(1, Math.round(T.smoothSec * hz) | 1);
  const hipMidX = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = ch[0][i]; const b = ch[10][i];
    hipMidX[i] = isNum(a) && isNum(b) ? (a + b) / 2 : (isNum(a) ? a : b);
  }
  const sig = { left: sideSignals(g, 'left', dir, hipMidX, win), right: sideSignals(g, 'right', dir, hipMidX, win) };

  // 접지(IC)·뗌(TO): 골반 기준 발목 앞뒤 위치의 봉우리·골
  const events = {};
  for (const side of ['left', 'right']) {
    const f = sig[side].f;
    const vals = Array.from(f).filter(isNum);
    if (vals.length < T.minFrames) return fail('좌우 다리가 모두 보이지 않습니다');
    const range = (pct(vals, 0.95) ?? 0) - (pct(vals, 0.05) ?? 0);
    if (range < 0.02) return fail('발 움직임이 너무 작습니다(걷지 않음)');
    const minDist = Math.round(T.minIcDistSec * hz);
    const ic = findExtrema(f, +1, minDist, range * T.icProminenceFrac, Math.round(0.5 * hz));
    const to = [];
    for (let k = 0; k + 1 < ic.length; k++) {
      const m = argExtreme(f, ic[k], ic[k + 1], 'min');
      to.push(m);
    }
    events[side] = { ic, to, range };
  }

  // 사이클 길이로 걷기/달리기 구분
  const cycSecAll = [];
  for (const side of ['left', 'right']) {
    const ic = events[side].ic;
    for (let k = 0; k + 1 < ic.length; k++) cycSecAll.push((ic[k + 1] - ic[k]) / hz);
  }
  const medCyc = median(cycSecAll);
  if (!medCyc) return fail('걸음(접지)을 찾지 못했습니다');
  const spm = 120 / medCyc;
  const mode = modeOpt === 'walk' || modeOpt === 'run' ? modeOpt : (classifyGaitMode(spm) || 'walk');
  const [cMin, cMax] = mode === 'run' ? T.runCycleSec : T.walkCycleSec;

  const notes = [];
  if (obliqueView) notes.push('카메라가 정확히 옆이 아니라 비스듬해 보입니다. 각도가 실제보다 작게 나올 수 있어 신뢰도를 낮췄습니다');

  const offsets = {};

  // 1차: 발바닥 평평 구간으로 발 피치 보정값 구하기(걷기). 달리기는 접지 직후 안정 구간.
  const buildCycles = (side, offset) => {
    const opp = side === 'left' ? 'right' : 'left';
    const own = events[side]; const oe = events[opp];
    const S = sig[side]; const O = sig[opp];
    const cycles = [];
    let rejected = 0;
    const why = {};
    const rej = (r) => { rejected++; why[r] = (why[r] || 0) + 1; };
    for (let k = 0; k + 1 < own.ic.length; k++) {
      const i0 = own.ic[k]; const i1 = own.ic[k + 1];
      const dur = (i1 - i0) / hz;
      if (dur < cMin || dur > cMax) { rej('길이'); continue; }
      if (validFrac(S.knee, i0, i1) < 0.85) { rej('가려짐'); continue; }
      const len = i1 - i0;
      if (mode === 'run') {
        const toIdx = own.to[k];
        if (!isNum(toIdx) || toIdx <= i0 || toIdx >= i1) { rej('뗌'); continue; }
        cycles.push({ i0, i1, len, ownTO: toIdx });
        continue;
      }
      // 걷기: 반대발 사건
      const oppIC = oe.ic.filter((x) => x > i0 && x < i1);
      if (oppIC.length !== 1) { rej('반대발 닿음'); continue; }
      const oppICi = oppIC[0];
      // 반대발 뗌: 반대발 TO 중 (i0, oppIC) 사이의 마지막
      let oppTO = null;
      for (let q = 0; q + 1 < oe.ic.length; q++) {
        const tq = oe.to[q];
        if (isNum(tq) && tq > i0 && tq < oppICi) oppTO = tq;
      }
      const ownTO = own.to[k];
      if (oppTO == null || !isNum(ownTO)) { rej('뗌'); continue; }
      const pOppTO = ((oppTO - i0) / len) * 100; const pOppIC = ((oppICi - i0) / len) * 100; const pOwnTO = ((ownTO - i0) / len) * 100;
      if (pOppTO < T.oppTOPct[0] || pOppTO > T.oppTOPct[1] || pOppIC < T.oppICPct[0] || pOppIC > T.oppICPct[1]
        || pOwnTO < T.ownTOPct[0] || pOwnTO > T.ownTOPct[1] || !(oppTO < oppICi && oppICi < ownTO)) { rej('순서'); continue; }
      const c = { i0, i1, len, oppTO, oppIC: oppICi, ownTO, pOppTO, pOppIC, pOwnTO };
      // 유각기 중간 경계: 두 발목이 나란해지는 점(ISw→MSw), 하퇴가 수직이 되는 점(MSw→TSw)
      let iswEnd = null;
      for (let x = Math.ceil(ownTO); x < i1; x++) {
        const a = S.f[x] - O.f[x]; const b = S.f[x + 1] - O.f[x + 1];
        if (isNum(a) && isNum(b) && a < 0 && b >= 0) { iswEnd = x + (-a) / (b - a); break; }
      }
      let pIsw = iswEnd == null ? null : ((iswEnd - i0) / len) * 100;
      if (pIsw != null && (pIsw < 66 || pIsw > 84)) { pIsw = null; iswEnd = null; }
      let mswEnd = null;
      for (let x = Math.ceil(iswEnd ?? ownTO); x < i1; x++) {
        const a = S.s[x]; const b = S.s[x + 1];
        if (isNum(a) && isNum(b) && a < 0 && b >= 0) { mswEnd = x + (-a) / (b - a); break; }
      }
      let pMsw = mswEnd == null ? null : ((mswEnd - i0) / len) * 100;
      if (pMsw != null && (pMsw < 80 || pMsw > 96 || (pIsw != null && pMsw <= pIsw + 3))) { pMsw = null; mswEnd = null; }
      c.iswEnd = iswEnd; c.mswEnd = mswEnd; c.pIsw = pIsw; c.pMsw = pMsw;
      // 뒤꿈치 듦: 보정된 발 피치가 -heelRiseDeg 아래로 내려간 첫 시점에서 내려가기 시작한 점까지 거슬러 감
      c.heel = null;
      if (offset != null) {
        const a = Math.ceil(i0 + len * 0.12); const b = Math.floor(oppICi + len * 0.04);
        let cross = null;
        for (let x = a; x <= b; x++) {
          const v = S.psi[x] - offset;
          if (isNum(v) && v < -T.heelRiseDeg) { cross = x; break; }
        }
        if (cross != null) {
          let st = cross;
          while (st > a && isNum(S.psi[st - 1]) && S.psi[st - 1] - offset < -T.heelRiseStartDeg) st--;
          const p = ((st - i0) / len) * 100;
          c.heel = st; c.pHeel = p;
        }
      }
      cycles.push(c);
    }
    return { cycles, rejected, why };
  };

  // 발 피치 보정(걷기·달리기 모두 입각기 앞쪽 평평한 구간 기준)
  for (const side of ['left', 'right']) {
    const first = buildCycles(side, null);
    const meds = [];
    for (const c of first.cycles) {
      // 발바닥이 평평한 구간의 발 피치 = 입각기 앞쪽 구간에서 가장 발끝이 위인 쪽(80백분위).
      // 뒤꿈치가 일찍 들려도 앞쪽 평평한 구간이 남아 있어 중앙값보다 덜 흔들린다.
      const [wa, wb] = mode === 'run' ? [0.1, 0.8] : [T.offsetWindowPct[0] / 100, T.offsetWindowPct[1] / 100];
      const span = mode === 'run' ? (c.ownTO - c.i0) : c.len;
      const seg = [];
      for (let x = Math.ceil(c.i0 + span * wa); x <= Math.floor(c.i0 + span * wb); x++) {
        if (isNum(sig[side].psi[x])) seg.push(sig[side].psi[x]);
      }
      const m = pct(seg, 0.8);
      if (m != null) meds.push(m);
    }
    offsets[side] = median(meds);
  }

  const valid = {};
  for (const side of ['left', 'right']) {
    const r = buildCycles(side, offsets[side]);
    valid[side] = r;
  }

  const quality = {
    fps: Math.round(1000 / (median(frames.slice(1).map((r, i) => r[0] - frames[i][0])) || 33)),
    cyclesDetected: { left: Math.max(0, events.left.ic.length - 1), right: Math.max(0, events.right.ic.length - 1) },
    cyclesUsed: { left: valid.left.cycles.length, right: valid.right.cycles.length },
    rejected: { left: valid.left.why, right: valid.right.why },
  };
  const minC = T.minCyclesPerSide;
  if (valid.left.cycles.length < minC && valid.right.cycles.length < minC) {
    return { ...fail(`걸음 주기를 ${minC}회 이상 찾지 못했습니다(좌 ${valid.left.cycles.length}·우 ${valid.right.cycles.length}회)`), quality, mode };
  }

  const win2 = Math.max(1, Math.round((T.boundaryWindowPct / 100) * medCyc * hz));

  const result = {
    version: 1, ok: true, mode, hipSepRatio: r1(hipSepRatio === null ? null : hipSepRatio * 100) == null ? null : Math.round(hipSepRatio * 100) / 100, facing: dir > 0 ? 'right' : 'left',
    spm: Math.round(spm), quality, notes, candidates: [], phaseTable: null, running: null,
    sides: {},
  };

  if (mode === 'run') {
    result.running = buildRunning(sig, valid, hz, offsets, win2);
    result.sides = null;
    result.phaseTable = null;
    result.notes.push('달리기는 걷기 8단계가 그대로 맞지 않아 단계 표 대신 접지·최대 굽힘·뗄 때 각도만 기록합니다');
    result.confidence = confidenceOf(quality, mode, obliqueView);
    result.candidates = runningCandidates(result.running);
    return result;
  }

  // ── 걷기: 사이클마다 8단계 경계 값 ──
  const perSide = {};
  for (const side of ['left', 'right']) {
    const S = sig[side];
    const rows = valid[side].cycles.map((c) => {
      const b = {
        ic: c.i0,
        lr: c.oppTO,
        mst: c.heel != null ? c.i0 + c.len * (clampPct(c.pHeel) / 100) : c.i0 + c.len * (PHASE_FIXED_PCT.mstEnd / 100),
        tst: c.oppIC,
        psw: c.ownTO,
        isw: c.iswEnd ?? c.i0 + c.len * (PHASE_FIXED_PCT.iswEnd / 100),
        msw: c.mswEnd ?? c.i0 + c.len * (PHASE_FIXED_PCT.mswEnd / 100),
        tsw: c.i1,
      };
      const flags = { heelDetected: c.heel != null, iswDetected: c.iswEnd != null, mswDetected: c.mswEnd != null };
      const off = offsets[side] ?? 0;
      const end = {};
      PHASE_KEYS.forEach((k) => {
        const x = k === 'ic' ? c.i0 + 1 : b[k];
        const w = k === 'tsw' ? win2 : win2;
        const xx = k === 'tsw' ? b[k] - win2 : x;
        end[k] = {
          hip: meanAround(S.hip, xx, w), knee: meanAround(S.knee, xx, w),
          ankle: meanAround(S.psi, xx, w) - off - meanAround(S.phi, xx, w),
        };
      });
      // 단계 안 극값
      const ank = new Float64Array(S.psi.length);
      for (let q = 0; q < ank.length; q++) ank[q] = S.psi[q] - off - S.phi[q];
      const span = (a, z) => ({
        kneeMin: rangeStat(S.knee, a, z, 'min'), kneeMax: rangeStat(S.knee, a, z, 'max'),
        hipMin: rangeStat(S.hip, a, z, 'min'), hipMax: rangeStat(S.hip, a, z, 'max'),
        ankMin: rangeStat(ank, a, z, 'min'), ankMax: rangeStat(ank, a, z, 'max'),
      });
      const ext = {
        stance: span(b.ic, b.psw), lr: span(b.ic, b.lr), mstTst: span(b.lr, b.tst), swing: span(b.psw, b.tsw),
        mswTsw: span(b.isw, b.tsw), tstPsw: span(b.mst, b.psw),
      };
      // 접지 방식: 접지 직후 발 피치(보정 후)
      const contactRel = meanAround(S.psi, c.i0 + Math.round(c.len * 0.015), Math.max(1, Math.round(c.len * 0.015))) - off;
      // 흔들림: 입각기(접지~반대발 닿음) 무릎 각도의 방향 전환(진폭 wobbleAmpDeg 이상) 횟수.
      // 정상 걸음도 부하반응기 정점·중간입각기 골에서 2번 꺾이므로 그 2번을 뺀 '추가 전환'만 센다.
      let rev = 0; let dirNow = 0; let pivot = NaN;
      for (let q = Math.ceil(c.i0); q <= Math.floor(c.oppIC); q++) {
        const v = S.knee[q];
        if (!isNum(v)) continue;
        if (!isNum(pivot)) { pivot = v; continue; }
        if (dirNow >= 0 && v > pivot) { pivot = v; dirNow = 1; } else if (dirNow <= 0 && v < pivot) { pivot = v; dirNow = -1; } else if (dirNow === 1 && pivot - v >= T.wobbleAmpDeg) { rev++; dirNow = -1; pivot = v; } else if (dirNow === -1 && v - pivot >= T.wobbleAmpDeg) { rev++; dirNow = 1; pivot = v; }
      }
      rev = Math.max(0, rev - 2);
      return { end, ext, contactRel, flags, pcts: { oppTO: c.pOppTO, heel: c.pHeel ?? null, oppIC: c.pOppIC, ownTO: c.pOwnTO, isw: c.pIsw, msw: c.pMsw }, rev, stanceFrac: c.pOwnTO / 100 };
    });
    perSide[side] = rows;
  }

  // 집계(중앙값)
  const agg = {};
  for (const side of ['left', 'right']) {
    const rows = perSide[side];
    const m = (fn) => median(rows.map(fn));
    const a = {
      n: rows.length,
      end: {},
      ext: {},
      pct: {
        oppTO: m((r) => r.pcts.oppTO), heel: median(rows.map((r) => r.pcts.heel).filter(isNum)), oppIC: m((r) => r.pcts.oppIC),
        ownTO: m((r) => r.pcts.ownTO), isw: median(rows.map((r) => r.pcts.isw).filter(isNum)), msw: median(rows.map((r) => r.pcts.msw).filter(isNum)),
      },
      heelDetectedFrac: rows.length ? rows.filter((r) => r.flags.heelDetected).length / rows.length : 0,
      contactRel: m((r) => r.contactRel),
      wobble: m((r) => r.rev),
    };
    PHASE_KEYS.forEach((k) => {
      a.end[k] = { hip: m((r) => r.end[k].hip), knee: m((r) => r.end[k].knee), ankle: m((r) => r.end[k].ankle) };
    });
    ['stance', 'lr', 'mstTst', 'swing', 'mswTsw', 'tstPsw'].forEach((z) => {
      a.ext[z] = {};
      ['kneeMin', 'kneeMax', 'hipMin', 'hipMax', 'ankMin', 'ankMax'].forEach((q) => { a.ext[z][q] = m((r) => r.ext[z][q]); });
    });
    agg[side] = a;
  }

  // 단계 경계(% 보행주기) — 좌우 합쳐 중앙값
  const bnd = {
    ic: 0,
    lr: median([agg.left.pct.oppTO, agg.right.pct.oppTO].filter(isNum)),
    mst: isNum(median([agg.left.pct.heel, agg.right.pct.heel].filter(isNum))) ? clampPct(median([agg.left.pct.heel, agg.right.pct.heel].filter(isNum))) : PHASE_FIXED_PCT.mstEnd,
    tst: median([agg.left.pct.oppIC, agg.right.pct.oppIC].filter(isNum)),
    psw: median([agg.left.pct.ownTO, agg.right.pct.ownTO].filter(isNum)),
    isw: median([agg.left.pct.isw, agg.right.pct.isw].filter(isNum)) ?? PHASE_FIXED_PCT.iswEnd,
    msw: median([agg.left.pct.msw, agg.right.pct.msw].filter(isNum)) ?? PHASE_FIXED_PCT.mswEnd,
    tsw: 100,
  };
  const fixedUsed = [];
  if (!isNum(median([agg.left.pct.heel, agg.right.pct.heel].filter(isNum)))) fixedUsed.push('뒤꿈치 듦 시점');
  if (!isNum(median([agg.left.pct.isw, agg.right.pct.isw].filter(isNum)))) fixedUsed.push('초기→중간 유각기 경계');
  if (!isNum(median([agg.left.pct.msw, agg.right.pct.msw].filter(isNum)))) fixedUsed.push('중간→말기 유각기 경계');
  if (fixedUsed.length) notes.push(`영상에서 못 찾아 Perry 고정 %로 대신한 경계: ${fixedUsed.join(', ')}`);

  const phaseTable = PHASE_KEYS.map((k, i) => {
    const prevEnd = i === 0 ? 0 : bnd[PHASE_KEYS[i - 1]];
    const row = { key: k, name: PHASE_NAMES[k], fromPct: r1(i === 0 ? 0 : prevEnd), toPct: r1(k === 'ic' ? PHASE_FIXED_PCT.icEnd : bnd[k]), ref: PHASE_REF_END[k] };
    ['left', 'right'].forEach((side) => {
      const e = agg[side].end[k];
      row[side] = { hip: r1(e.hip), knee: r1(e.knee), ankle: r1(e.ankle) };
    });
    return row;
  });

  const cand = detectWalkCandidates(agg, quality);
  result.phaseTable = phaseTable;
  result.sides = {};
  for (const side of ['left', 'right']) {
    const a = agg[side];
    result.sides[side] = {
      cycles: a.n,
      heelRisePct: r1(a.pct.heel),
      heelRiseDetectedFrac: Math.round(a.heelDetectedFrac * 100) / 100,
      contact: contactPattern(a.contactRel),
      contactRelDeg: r1(a.contactRel),
      stancePct: r1(a.pct.ownTO),
      peaks: {
        kneeStanceMin: r1(a.ext.stance.kneeMin), kneeLrPeak: r1(a.ext.lr.kneeMax), kneeSwingPeak: r1(a.ext.swing.kneeMax),
        kneeTswEnd: r1(a.end.tsw.knee), hipExtMax: r1(a.ext.tstPsw.hipMin), hipSwingPeak: r1(a.ext.mswTsw.hipMax), hipLrPeak: r1(a.ext.lr.hipMax),
        ankleDfStanceMax: r1(a.ext.stance.ankMax), ankleSwingMin: r1(a.ext.mswTsw.ankMin),
      },
      wobble: r1(a.wobble),
    };
  }
  result.candidates = cand;
  result.confidence = confidenceOf(quality, mode, obliqueView);
  result.offsets = { left: r1(offsets.left), right: r1(offsets.right) };
  return result;
}

function confidenceOf(q, mode, oblique) {
  void mode;
  const m = Math.min(q.cyclesUsed.left || 0, q.cyclesUsed.right || 0);
  const mx = Math.max(q.cyclesUsed.left || 0, q.cyclesUsed.right || 0);
  const lowFps = q.fps < 20;
  let c = m >= 6 ? 'high' : m >= 3 ? 'mid' : 'low';
  if (mx < 3) c = 'low';
  if (oblique) c = 'low'; // 비스듬한 촬영은 각도가 작게 나와 신뢰도를 낮춘다
  if (lowFps && c === 'high') c = 'mid';
  else if (lowFps && c === 'mid') c = 'low';
  return c;
}

export function contactPattern(rel) {
  if (!isNum(rel)) return null;
  if (rel >= T.contactHeelDeg) return 'heel';
  if (rel <= T.contactForeDeg) return 'fore';
  return 'flat';
}
export const CONTACT_LABEL = { heel: '뒤꿈치부터 닿음', flat: '발바닥 전체가 닿음', fore: '앞꿈치부터 닿음' };

const lvl = (dev, tol) => (Math.abs(dev) >= tol * T.tolBigMult ? 'risk' : 'caution');

// ── 걷기 편위 후보 ──
function detectWalkCandidates(agg, q) {
  const out = [];
  const nOf = (side) => agg[side].n;
  const conf = (n) => (n >= 6 ? 'high' : n >= 3 ? 'mid' : 'low');
  const add = (c) => out.push(c);
  const sideName = { left: '왼쪽', right: '오른쪽' };
  for (const side of ['left', 'right']) {
    const a = agg[side]; const n = nOf(side);
    if (n < T.minCyclesPerSide) continue;
    const base = { side, cycles: n, confidence: conf(n) };
    const kMin = a.ext.stance.kneeMin;
    if (isNum(kMin) && kMin < T.hyperextDeg) {
      add({ ...base, key: 'knee_hyperext', phase: 'stance', title: `${sideName[side]} 입각기 무릎 과신전 후보`, value: r1(kMin), ref: '0~5 굴곡', unit: '°', devDeg: r1(kMin - 5), level: lvl(kMin - T.hyperextDeg, 5), source: 'Perry 12장 표 12-1' });
    }
    const lrPeak = a.ext.lr.kneeMax;
    if (isNum(lrPeak) && lrPeak < T.lrKneePeakLowDeg) {
      add({ ...base, key: 'knee_lr_limited', phase: 'lr', title: `${sideName[side]} 부하반응기 무릎 굽힘 부족 후보`, value: r1(lrPeak), ref: PHASE_REF_END.lr.knee, unit: '°', devDeg: r1(lrPeak - PHASE_REF_END.lr.knee), level: lvl(lrPeak - PHASE_REF_END.lr.knee, T.tolKneeDeg * 1.5), source: 'Perry 9장 p.142, 12장 표 12-1' });
    }
    ['mst', 'tst'].forEach((k) => {
      const v = a.end[k].knee;
      if (isNum(v) && v > T.stanceKneeHighDeg) {
        add({ ...base, key: `knee_excess_${k}`, phase: k, title: `${sideName[side]} ${PHASE_NAMES[k]} 무릎 과굴곡 후보`, value: r1(v), ref: PHASE_REF_END[k].knee, unit: '°', devDeg: r1(v - PHASE_REF_END[k].knee), level: lvl(v - PHASE_REF_END[k].knee, T.tolKneeDeg), source: 'Perry 12장 표 12-1' });
      }
    });
    const sw = a.ext.swing.kneeMax;
    if (isNum(sw) && sw < T.swingKneePeakLowDeg) {
      add({ ...base, key: 'knee_swing_limited', phase: 'isw', title: `${sideName[side]} 유각기 무릎 굽힘 부족 후보`, value: r1(sw), ref: PHASE_REF_END.isw.knee, unit: '°', devDeg: r1(sw - PHASE_REF_END.isw.knee), level: lvl(sw - PHASE_REF_END.isw.knee, T.tolKneeDeg * 1.5), source: 'Perry 12장 표 12-1, 9장 p.148' });
    }
    const tsw = a.end.tsw.knee;
    if (isNum(tsw) && tsw > T.tswKneeHighDeg) {
      add({ ...base, key: 'knee_tsw_excess', phase: 'tsw', title: `${sideName[side]} 말기 유각기 무릎 덜 펴짐 후보`, value: r1(tsw), ref: PHASE_REF_END.tsw.knee, unit: '°', devDeg: r1(tsw - PHASE_REF_END.tsw.knee), level: lvl(tsw - PHASE_REF_END.tsw.knee, T.tolKneeDeg), source: 'Perry 12장 표 12-1, 9장 p.150' });
    }
    const hx = a.ext.tstPsw.hipMin;
    if (isNum(hx) && hx > T.hipExtLowDeg) {
      add({ ...base, key: 'hip_ext_limited', phase: 'tst', title: `${sideName[side]} 말기 입각기 고관절 뒤로 펴짐 부족 후보`, value: r1(hx), ref: PHASE_REF_END.tst.hip, unit: '°', devDeg: r1(hx - PHASE_REF_END.tst.hip), level: lvl(hx - PHASE_REF_END.tst.hip, T.tolHipDeg * 2), source: 'Perry 9장 p.146' });
    }
    const hs = a.ext.mswTsw.hipMax;
    if (isNum(hs) && hs < T.hipSwingPeakLowDeg) {
      add({ ...base, key: 'hip_swing_limited', phase: 'msw', title: `${sideName[side]} 유각기 고관절 앞으로 굽힘 부족 후보`, value: r1(hs), ref: PHASE_REF_END.msw.hip, unit: '°', devDeg: r1(hs - PHASE_REF_END.msw.hip), level: lvl(hs - PHASE_REF_END.msw.hip, T.tolHipDeg * 1.5), source: 'Perry 9장 p.149' });
    }
    const hl = a.ext.lr.hipMax;
    if (isNum(hl) && hl > T.hipLrHighDeg) {
      add({ ...base, key: 'hip_flex_excess_lr', phase: 'lr', title: `${sideName[side]} 체중 받을 때 고관절 과도한 굽힘 후보`, value: r1(hl), ref: PHASE_REF_END.lr.hip, unit: '°', devDeg: r1(hl - PHASE_REF_END.lr.hip), level: lvl(hl - PHASE_REF_END.lr.hip, T.tolHipDeg), source: 'Perry 13장 p.240' });
    }
    const dfMax = a.ext.stance.ankMax;
    if (isNum(dfMax) && dfMax < T.ankleDfStanceLowDeg) {
      add({ ...base, key: 'ankle_df_limited', phase: 'tst', title: `${sideName[side]} 입각기 발목 배측굴곡 부족 후보`, value: r1(dfMax), ref: PHASE_REF_END.tst.ankle, unit: '°', devDeg: r1(dfMax - PHASE_REF_END.tst.ankle), level: lvl(dfMax - PHASE_REF_END.tst.ankle, T.tolAnkleDeg * 1.5), source: 'Perry 9장 p.145~146' });
    } else if (isNum(dfMax) && dfMax > T.ankleDfStanceHighDeg) {
      add({ ...base, key: 'ankle_df_excess', phase: 'tst', title: `${sideName[side]} 입각기 발목 과도한 배측굴곡 후보`, value: r1(dfMax), ref: PHASE_REF_END.tst.ankle, unit: '°', devDeg: r1(dfMax - PHASE_REF_END.tst.ankle), level: lvl(dfMax - PHASE_REF_END.tst.ankle, T.tolAnkleDeg), source: '관찰을 통한 보행분석 5.1.2' });
    }
    const pf = a.end.psw.ankle;
    if (isNum(pf) && pf > T.pswPfLowDeg) {
      add({ ...base, key: 'ankle_psw_weak', phase: 'psw', title: `${sideName[side]} 전유각기 발목 밀어내기(저측굴곡) 약함 후보`, value: r1(pf), ref: PHASE_REF_END.psw.ankle, unit: '°', devDeg: r1(pf - PHASE_REF_END.psw.ankle), level: lvl(pf - PHASE_REF_END.psw.ankle, T.tolAnkleDeg * 2), source: 'Perry 9장 p.147' });
    }
    const dr = a.ext.mswTsw.ankMin;
    if (isNum(dr) && dr < T.ankleSwingDropDeg) {
      add({ ...base, key: 'ankle_swing_drop', phase: 'msw', title: `${sideName[side]} 유각기 발끝 처짐 후보`, value: r1(dr), ref: 0, unit: '°', devDeg: r1(dr), level: lvl(dr, T.tolAnkleDeg), source: '관찰을 통한 보행분석 5.1.7, Perry 9장 p.149' });
    }
    const hp = a.pct.heel;
    if (a.heelDetectedFrac >= 0.5 && isNum(hp) && hp < T.heelRiseEarlyPct) {
      add({ ...base, key: 'heel_rise_early', phase: 'mst', title: `${sideName[side]} 뒤꿈치가 일찍 들림 후보`, value: r1(hp), ref: PHASE_FIXED_PCT.mstEnd, unit: '%', devDeg: null, level: 'caution', source: '관찰을 통한 보행분석 5.1.5' });
    } else if (a.heelDetectedFrac < 0.5 || (isNum(hp) && hp > T.heelRiseLatePct)) {
      add({ ...base, key: 'heel_rise_late', phase: 'tst', title: `${sideName[side]} 뒤꿈치가 거의 안 들림·늦게 들림 후보`, value: isNum(hp) ? r1(hp) : null, ref: PHASE_FIXED_PCT.mstEnd, unit: '%', devDeg: null, level: 'caution', source: '관찰을 통한 보행분석 5.1.6' });
    }
    if (a.contactRel != null && contactPattern(a.contactRel) === 'fore') {
      add({ ...base, key: 'contact_fore', phase: 'ic', title: `${sideName[side]} 걸을 때 앞꿈치부터 닿음 후보`, value: r1(a.contactRel), ref: '뒤꿈치 접지', unit: '°', devDeg: null, level: 'caution', source: 'Perry 9장 p.140 (초기 접지기)', confidence: n >= 6 ? 'mid' : 'low' });
    }
    if (isNum(a.wobble) && a.wobble >= T.wobbleReversals) {
      add({ ...base, key: 'knee_wobble', phase: 'lr', title: `${sideName[side]} 입각기 무릎 흔들림 후보`, value: r1(a.wobble), ref: 0, unit: '회', devDeg: null, level: 'caution', source: 'Perry 12장 표 12-1', confidence: 'low' });
    }
  }
  // 좌우 차이
  if (agg.left.n >= T.minCyclesPerSide && agg.right.n >= T.minCyclesPerSide) {
    const pairs = [
      ['knee_lr', '부하반응기 무릎 최대 굽힘', (a) => a.ext.lr.kneeMax, 'lr'],
      ['knee_swing', '유각기 무릎 최대 굽힘', (a) => a.ext.swing.kneeMax, 'isw'],
      ['hip_ext', '말기 입각기 고관절 최대 신전', (a) => a.ext.tstPsw.hipMin, 'tst'],
      ['hip_swing', '유각기 고관절 최대 굽힘', (a) => a.ext.mswTsw.hipMax, 'msw'],
      ['ankle_df', '입각기 발목 최대 배측굴곡', (a) => a.ext.stance.ankMax, 'tst'],
    ];
    pairs.forEach(([key, label, fn, phase]) => {
      const l = fn(agg.left); const r = fn(agg.right);
      if (isNum(l) && isNum(r) && Math.abs(l - r) >= T.lrDiffDeg) {
        out.push({
          key: `lr_diff_${key}`, side: 'both', phase, cycles: Math.min(agg.left.n, agg.right.n),
          confidence: conf(Math.min(agg.left.n, agg.right.n)),
          title: `좌우 ${label} 차이 후보`, value: r1(Math.abs(l - r)), valueLeft: r1(l), valueRight: r1(r), ref: 0, unit: '°', devDeg: r1(Math.abs(l - r)),
          level: lvl(Math.abs(l - r), T.lrDiffDeg * 1.5), source: 'Perry 9장(좌우 같은 단계 비교)',
        });
      }
    });
  }
  void q;
  return out;
}

// ── 달리기: 단계 표 대신 사건 시점 각도만 ──
function buildRunning(sig, valid, hz, offsets, win2) {
  const out = {};
  for (const side of ['left', 'right']) {
    const S = sig[side]; const off = offsets[side] ?? 0;
    const rows = valid[side].cycles.map((c) => {
      const ank = (x) => meanAround(S.psi, x, win2) - off - meanAround(S.phi, x, win2);
      const stanceEnd = c.ownTO;
      const pk = argExtreme(S.knee, c.i0, stanceEnd, 'max');
      const swPk = rangeStat(S.knee, stanceEnd, c.i1, 'max');
      return {
        kneeAtIc: meanAround(S.knee, c.i0 + 1, win2), hipAtIc: meanAround(S.hip, c.i0 + 1, win2), ankleAtIc: ank(c.i0 + 1),
        kneeStancePeak: pk >= 0 ? S.knee[pk] : NaN, kneeStancePeakPct: pk >= 0 ? ((pk - c.i0) / c.len) * 100 : NaN,
        hipAtTo: meanAround(S.hip, stanceEnd, win2), kneeAtTo: meanAround(S.knee, stanceEnd, win2), ankleAtTo: ank(stanceEnd),
        kneeSwingPeak: swPk, hipMin: rangeStat(S.hip, c.i0, c.i1, 'min'), hipMax: rangeStat(S.hip, c.i0, c.i1, 'max'),
        ankleDfMax: (() => { let m = NaN; for (let x = Math.ceil(c.i0); x <= Math.floor(stanceEnd); x++) { const v = S.psi[x] - off - S.phi[x]; if (isNum(v) && (!isNum(m) || v > m)) m = v; } return m; })(),
        contactRel: meanAround(S.psi, c.i0 + Math.round(c.len * 0.02), Math.max(1, Math.round(c.len * 0.02))) - off,
        stanceFrac: (c.ownTO - c.i0) / c.len,
      };
    });
    const m = (k) => median(rows.map((r) => r[k]));
    out[side] = {
      cycles: rows.length,
      kneeAtIc: r1(m('kneeAtIc')), hipAtIc: r1(m('hipAtIc')), ankleAtIc: r1(m('ankleAtIc')),
      kneeStancePeak: r1(m('kneeStancePeak')), kneeStancePeakPct: r1(m('kneeStancePeakPct')),
      hipAtTo: r1(m('hipAtTo')), kneeAtTo: r1(m('kneeAtTo')), ankleAtTo: r1(m('ankleAtTo')),
      kneeSwingPeak: r1(m('kneeSwingPeak')), hipExtMax: r1(m('hipMin')), hipFlexMax: r1(m('hipMax')),
      ankleDfMax: r1(m('ankleDfMax')), contact: contactPattern(m('contactRel')), contactRelDeg: r1(m('contactRel')),
      stanceApproxPct: r1((m('stanceFrac') ?? NaN) * 100),
    };
  }
  void hz;
  return out;
}

// 달리기는 '정상 범위' 책 근거가 부족해 이상 판정 대신 좌우 차이·접지 방식만 후보로 낸다.
function runningCandidates(run) {
  const out = [];
  if (!run?.left || !run?.right) return out;
  const L = run.left; const R = run.right;
  if (L.cycles < T.minCyclesPerSide || R.cycles < T.minCyclesPerSide) return out;
  const conf = Math.min(L.cycles, R.cycles) >= 6 ? 'high' : 'mid';
  [['kneeStancePeak', '접지 후 무릎 최대 굽힘'], ['kneeSwingPeak', '뒤로 접는 무릎 최대 굽힘'], ['hipExtMax', '뒤로 뻗는 고관절 최대 신전'], ['ankleDfMax', '접지 중 발목 최대 배측굴곡']].forEach(([k, label]) => {
    if (isNum(L[k]) && isNum(R[k]) && Math.abs(L[k] - R[k]) >= T.lrDiffDeg) {
      out.push({ key: `run_lr_diff_${k}`, side: 'both', phase: 'run', cycles: Math.min(L.cycles, R.cycles), confidence: conf, title: `좌우 ${label} 차이 후보`, value: r1(Math.abs(L[k] - R[k])), valueLeft: L[k], valueRight: R[k], ref: 0, unit: '°', devDeg: r1(Math.abs(L[k] - R[k])), level: lvl(Math.abs(L[k] - R[k]), T.lrDiffDeg * 1.5), source: '좌우 비교(달리기)' });
    }
  });
  if (L.contact && R.contact && L.contact !== R.contact) {
    out.push({ key: 'run_contact_mismatch', side: 'both', phase: 'ic', cycles: Math.min(L.cycles, R.cycles), confidence: 'low', title: '좌우 접지 방식이 다름 후보', value: null, valueLeft: L.contact, valueRight: R.contact, ref: null, unit: '', devDeg: null, level: 'caution', source: '좌우 비교(달리기)' });
  }
  return out;
}
