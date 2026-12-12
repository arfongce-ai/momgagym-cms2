// ai-measure/core/plateTracker.js
// [2026-12-02] 원판(지름 450mm) "원형" 추적기 — 색이 아니라 원의 테두리 모양으로 찾고 따라간다.
//
// 왜 바꿨나(현장 영상 2026-12-02 밤):
//  · 예전 방식은 "원판 색 덩어리"를 찾아 슬리브를 자동 지정했는데, 랙에 세워 둔 노랑·초록 원판(움직이지 않음)을
//    바벨 원판으로 잘못 골랐다 → 거리 기준이 틀리고(ROM 175cm), 궤적이 엉뚱한 곳(벤치·바닥)에 그려졌다.
//  · 슬리브 색 추적은 원본 해상도(1920×1080급)로 매 프레임 픽셀을 읽어 처리 속도가 7~8fps로 떨어졌다.
//
// 이 모듈의 원리(쉽게):
//  1) 영상을 작은 흑백 그림(가로 약 288px)으로 줄인다 — 매 프레임 1장만 읽어 빠르다.
//  2) 밝기가 급하게 바뀌는 테두리(엣지)마다 "이 테두리에 수직인 방향 어딘가에 원의 중심이 있다"고 투표한다.
//     원판 테두리는 어느 색이든(검정 5kg 포함) 둥근 테두리라 한 점으로 투표가 모인다(그래디언트 허프 변환).
//  3) 후보 원을 여러 개 찾고, 그중 "실제로 위아래로 움직이는 원"만 바벨 원판으로 확정(잠금)한다.
//     랙에 세워 둔 원판·벽 시계처럼 가만히 있는 원은 자동으로 탈락한다.
//  4) 확정 뒤에는 직전 위치 근처만 같은 반지름으로 다시 찾는다(프레임당 수 ms).
//  5) 원판 중심 = 바 위치(속도·궤적), 원판 지름(450mm) = 거리 기준(cm 환산)이 된다.
//
// 좌표: 내부는 축소 이미지 픽셀, 바깥으로는 정규화(0~1, 원본 영상 기준)로 돌려준다.

/** RGBA → 흑백(Float32, 0~255). out 을 재사용하면 할당이 없다. */
export function rgbaToGray(data, w, h, out = null) {
  const n = w * h;
  const g = out && out.length === n ? out : new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) g[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  return g;
}

/** 영역(x0..x1, y0..y1)의 소벨 그래디언트. 반환 배열은 영역 크기(rw×rh). */
function gradients(g, w, h, x0, y0, x1, y1) {
  x0 = Math.max(1, x0 | 0); y0 = Math.max(1, y0 | 0);
  x1 = Math.min(w - 1, Math.ceil(x1)); y1 = Math.min(h - 1, Math.ceil(y1));
  const rw = Math.max(0, x1 - x0), rh = Math.max(0, y1 - y0);
  const gx = new Float32Array(rw * rh), gy = new Float32Array(rw * rh), mag = new Float32Array(rw * rh);
  for (let y = 0; y < rh; y++) {
    const Y = y + y0;
    const r0 = (Y - 1) * w, r1 = Y * w, r2 = (Y + 1) * w;
    for (let x = 0; x < rw; x++) {
      const X = x + x0;
      const a = g[r0 + X - 1], b = g[r0 + X], c = g[r0 + X + 1];
      const d = g[r1 + X - 1], f = g[r1 + X + 1];
      const e = g[r2 + X - 1], k = g[r2 + X], l = g[r2 + X + 1];
      const vx = (c + 2 * f + l) - (a + 2 * d + e);
      const vy = (e + 2 * k + l) - (a + 2 * b + c);
      const i = y * rw + x;
      gx[i] = vx; gy[i] = vy; mag[i] = Math.sqrt(vx * vx + vy * vy);
    }
  }
  return { gx, gy, mag, x0, y0, rw, rh };
}

/** 크기 상위 q 분위의 문턱값(히스토그램 근사). */
function magThreshold(mag, q, floor) {
  let max = 0;
  for (let i = 0; i < mag.length; i++) if (mag[i] > max) max = mag[i];
  if (max <= 0) return Infinity;
  const bins = 256, hist = new Uint32Array(bins), s = (bins - 1) / max;
  for (let i = 0; i < mag.length; i++) hist[(mag[i] * s) | 0]++;
  const target = mag.length * (1 - q);
  let acc = 0;
  for (let b = bins - 1; b >= 0; b--) { acc += hist[b]; if (acc >= target) return Math.max(floor, b / s); }
  return floor;
}

/** 원 둘레 중 실제 테두리(반지름 방향 엣지)가 있는 비율(0~1). 원판이면 보통 0.35 이상. */
function circleCoverage(G, thr, cx, cy, r) {
  const { gx, gy, mag, x0, y0, rw, rh } = G;
  const nA = Math.max(24, Math.round(2 * Math.PI * r / 1.5));
  let hit = 0, tot = 0;
  for (let k = 0; k < nA; k++) {
    const a = (k / nA) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    let ok = false, inside = false;
    for (let dr = -1.5; dr <= 1.5 && !ok; dr += 0.75) {
      const X = Math.round(cx + (r + dr) * ca) - x0, Y = Math.round(cy + (r + dr) * sa) - y0;
      if (X < 0 || Y < 0 || X >= rw || Y >= rh) continue;
      inside = true;
      const i = Y * rw + X;
      if (mag[i] < thr) continue;
      const cos = Math.abs(gx[i] * ca + gy[i] * sa) / (mag[i] || 1);
      if (cos > 0.8) ok = true;
    }
    if (inside) { tot++; if (ok) hit++; }
  }
  // 화면 밖으로 잘린 부분은 빼고 계산하되, 너무 많이 잘리면(보이는 둘레 40% 미만) 신뢰하지 않는다.
  if (tot < nA * 0.4) return 0;
  return hit / tot;
}

/**
 * 중심을 알 때 반지름별 테두리 지지도(둘레 대비, 0~1 근사). 반지름 방향 엣지만 센다.
 * @returns {Float32Array} index = 반지름(px)
 */
const SECTORS = 16;
function radiusHistogram(G, thr, cx, cy, rLo, rHi, sect = null) {
  const { gx, gy, mag, x0, y0, rw, rh } = G;
  const raw = new Float32Array(Math.ceil(rHi) + 3);
  for (let y = 0; y < rh; y++) {
    const dy = y + y0 - cy;
    for (let x = 0; x < rw; x++) {
      const i = y * rw + x;
      const m = mag[i];
      if (m < thr) continue;
      const dx = x + x0 - cx;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < rLo - 1 || d > rHi + 1) continue;
      if (Math.abs(dx * gx[i] + dy * gy[i]) / (d * m) < 0.9) continue;
      const b = Math.floor(d), a = d - b;
      raw[b] += 1 - a; raw[b + 1] += a;
      if (sect) {
        // 방향별(16칸) 지지도 — 둘레 전체에 걸친 원(원판 테두리)인지, 한쪽 호(뒤 원판·랙)인지 가르기 위함
        const sIdx = Math.min(SECTORS - 1, Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * SECTORS));
        const rb = Math.round(d);
        if (rb < raw.length) sect[rb * SECTORS + sIdx] += 1;
      }
    }
  }
  const sup = new Float32Array(raw.length);
  for (let r = Math.max(1, Math.floor(rLo)); r < raw.length - 1; r++) {
    sup[r] = (raw[r - 1] + raw[r] + raw[r + 1]) / (2 * Math.PI * r * 1.6);
  }
  return sup;
}

/**
 * 원판이 여러 위치로 움직이는 동안 쌓은 "방향(16칸)×반지름" 지지도에서 원판 바깥 테두리 반지름을 고른다.
 *  · 방향마다 반지름 전체의 중앙값(배경 잡음 바닥)을 빼고 남는 초과분만 본다.
 *  · 랙 기둥처럼 원판 옆을 나란히 지나가는 세로 구조물은 한두 방향에만, 같은 바의 뒤 원판은 한쪽 호에만 남는다.
 *  · 원판 테두리·글자 링은 여러 방향에 걸쳐 남는다 → 방향 30% 이상 걸친 봉우리 중 가장 바깥 = 테두리.
 * @returns {{r:number, cover:number}|null}
 */
export function rimFromSectors(sect, lo, hi, { minCover = 0.3, minTotal = 0.2, debug = null } = {}) {
  const S = SECTORS;
  const r0 = Math.max(1, Math.ceil(lo)), r1 = Math.min(Math.floor(hi), Math.floor(sect.length / S) - 2);
  if (r1 - r0 < 4) return null;
  const n = r1 - r0 + 1;
  const ex = new Float32Array(n * S);
  const sm = (k, q) => sect[(k - 1) * S + q] + sect[k * S + q] + sect[(k + 1) * S + q];
  for (let q = 0; q < S; q++) {
    const vals = [];
    for (let k = r0; k <= r1; k++) vals.push(sm(k, q) / k);      // 둘레가 큰 반지름일수록 표가 많아지는 것 보정
    const base = [...vals].sort((a, b) => a - b)[vals.length >> 1];
    let mx = 0;
    vals.forEach((v, i) => { const e = Math.max(0, v - base); ex[i * S + q] = e; if (e > mx) mx = e; });
    if (mx > 0) for (let i = 0; i < n; i++) ex[i * S + q] /= mx;  // 방향마다 최댓값=1(밝기 대비가 다른 방향도 같은 비중)
  }
  const total = new Float32Array(n), cover = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let t = 0, c = 0;
    for (let q = 0; q < S; q++) { const e = ex[i * S + q]; t += e; if (e >= 0.3) c++; }
    total[i] = t; cover[i] = c / S;
  }
  let tmax = 0;
  for (let i = 0; i < n; i++) if (total[i] > tmax) tmax = total[i];
  if (tmax <= 0) return null;
  if (debug) for (let i = 0; i < n; i++) debug.push([r0 + i, +(total[i] / tmax).toFixed(2), +cover[i].toFixed(2)]);
  for (let i = n - 2; i >= 1; i--) {
    // 검정 원판은 테두리가 어두운 배경과 붙어 위쪽 일부만 보이는 일이 많다(현장 영상: 둘레 약 40%) → 문턱을 낮게.
    //  배경 바닥을 뺀 뒤라 랙·잡음 봉우리는 0.1 이하로 남아 여기에 걸리지 않는다.
    if (total[i] < tmax * minTotal || cover[i] < minCover) continue;
    if (total[i] >= total[i - 1] && total[i] >= total[i + 1]) {
      const a = total[i - 1], v = total[i], c = total[i + 1], den = a - 2 * v + c;
      const off = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
      return { r: r0 + i + off, cover: cover[i] };
    }
  }
  return null;
}

/**
 * 반지름 지지도에서 "가장 바깥의 뚜렷한 원"을 고른다.
 * 원판은 글자 링·허브 같은 안쪽 동심원이 더 진하게 잡힐 수 있어(검정 원판의 흰 글자),
 * 가장 센 값의 절반 이상인 봉우리 중 가장 큰 반지름 = 원판 바깥 테두리로 본다(거리 기준 450mm 가 여기에 걸림).
 */
export function pickOuterRadius(sup, rLo, rHi, minSup = 0.1, coverageAt = null) {
  let max = 0, rMaxSup = -1;
  for (let r = Math.ceil(rLo); r <= rHi && r < sup.length - 1; r++) if (sup[r] > max) { max = sup[r]; rMaxSup = r; }
  if (max < minSup) return null;
  // 둘레를 고르게 덮는지(한쪽 호만 있는 뒤 원판·랙 모서리 제외): 가장 센 봉우리 둘레 비율의 60% 이상이어야 채택
  const covBest = coverageAt ? coverageAt(rMaxSup) : null;
  for (let r = Math.min(Math.floor(rHi), sup.length - 2); r >= Math.ceil(rLo); r--) {
    const v = sup[r];
    if (v < max * 0.5 || v < minSup) continue;
    if (v >= sup[r - 1] && v >= sup[r + 1]) {
      // 포물선 보간으로 소수점 반지름
      const a = sup[r - 1], c = sup[r + 1], den = a - 2 * v + c;
      const off = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
      if (coverageAt && r !== rMaxSup) {
        const cov = coverageAt(r + off);
        if (cov < Math.max(0.3, (covBest ?? 0) * 0.6)) continue;
      }
      return { r: r + off, sup: v, max };
    }
  }
  return null;
}

/**
 * 전체 이미지에서 원 후보 찾기(그래디언트 허프). 초기 탐색·놓쳤을 때 재탐색용(3~4회/초).
 * @returns {Array<{cx:number, cy:number, r:number, cov:number}>} 픽셀 단위, 점수순
 */
export function detectCircles(g, w, h, opts = {}) {
  // 큰 그림은 절반으로 줄여 후보를 찾고(약 8배 빠름) 원래 크기에서 다시 다듬는다.
  if (!opts._half && Math.max(w, h) > 180) {
    const hw = w >> 1, hh = h >> 1;
    const half = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
      const i = (2 * y) * w + 2 * x;
      half[y * hw + x] = (g[i] + g[i + 1] + g[i + w] + g[i + w + 1]) * 0.25;
    }
    const small = detectCircles(half, hw, hh, { ...opts, _half: true, rMinPx: opts.rMinPx != null ? opts.rMinPx / 2 : undefined, rMaxPx: opts.rMaxPx != null ? opts.rMaxPx / 2 : undefined, maxCandidates: (opts.maxCandidates ?? 4) + 2, minCoverage: (opts.minCoverage ?? 0.3) * 0.9, minPeak: (opts.minPeak ?? 0.09) * 0.8 });
    const out = [];
    for (const c of small) {
      const ref = refineCircle(g, w, h, { cx: c.cx * 2 + 0.5, cy: c.cy * 2 + 0.5, r: c.r * 2 }, { search: 3, radii: [0.97, 1, 1.03], reRadius: true, reRadiusLo: 0.7, reRadiusHi: 1.45 });
      if (!ref || ref.cov < (opts.minCoverage ?? 0.3) || ref.peak < (opts.minPeak ?? 0.09)) continue;
      out.push(ref);
    }
    out.sort((a, b) => (b.cov * Math.sqrt(b.r)) - (a.cov * Math.sqrt(a.r)));
    return out.slice(0, opts.maxCandidates ?? 4);
  }
  const short = Math.min(w, h);
  const rMin = Math.max(5, Math.round(opts.rMinPx ?? (opts.rMinFrac ?? 0.07) * short));
  const rMax = Math.max(rMin + 2, Math.round(opts.rMaxPx ?? (opts.rMaxFrac ?? 0.48) * short));
  const maxOut = opts.maxCandidates ?? 4;
  const G = gradients(g, w, h, 1, 1, w - 1, h - 1);
  const thr = magThreshold(G.mag, opts.edgeQuantile ?? 0.88, opts.edgeFloor ?? 40);
  const acc = new Float32Array(w * h);
  const { gx, gy, mag, x0, y0, rw, rh } = G;
  const edges = [];
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const i = y * rw + x;
      const m = mag[i];
      if (m < thr) continue;
      const ux = gx[i] / m, uy = gy[i] / m;
      const X = x + x0, Y = y + y0;
      edges.push(X, Y, ux, uy);
      for (let s = -1; s <= 1; s += 2) {
        for (let r = rMin; r <= rMax; r++) {
          const cx = (X + s * r * ux + 0.5) | 0, cy = (Y + s * r * uy + 0.5) | 0;
          if (cx < 0 || cy < 0 || cx >= w || cy >= h) break;
          acc[cy * w + cx] += 1;
        }
      }
    }
  }
  // 3×3 평활 후 극대점(가까운 극대는 하나로)
  const sm = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += acc[(y + dy) * w + x + dx];
    sm[y * w + x] = s;
  }
  const peaks = [];
  const nms = Math.max(3, Math.round(rMin * 0.6));
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const v = sm[y * w + x];
    if (v < 6) continue;
    let isMax = true;
    for (let dy = -2; dy <= 2 && isMax; dy++) for (let dx = -2; dx <= 2; dx++) {
      if ((dx || dy) && sm[(y + dy) * w + x + dx] > v) { isMax = false; break; }
    }
    if (isMax) peaks.push({ x, y, v });
  }
  peaks.sort((a, b) => b.v - a.v);
  const top = [];
  for (const p of peaks) {
    if (top.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > nms)) top.push(p);
    if (top.length >= 16) break;
  }
  // 각 중심 후보 → 반지름 지지도 → 가장 바깥의 뚜렷한 원 → 국소 재추정 → 투표 집중도·둘레 비율로 거름
  const out = [];
  for (const p of top) {
    const sup = radiusHistogram(G, thr, p.x, p.y, rMin, rMax);
    const pick = pickOuterRadius(sup, rMin, rMax, 0.1);
    if (!pick) continue;
    const ref = refineCircle(g, w, h, { cx: p.x, cy: p.y, r: pick.r }, { search: 3, radii: [0.97, 1, 1.03] });
    if (!ref || ref.cov < (opts.minCoverage ?? 0.3) || ref.peak < (opts.minPeak ?? 0.09)) continue;
    out.push(ref);
  }
  // 같은 축(동심원)·중복 제거 — 큰 원을 남긴다
  out.sort((a, b) => b.r - a.r);
  const uniq = [];
  for (const c of out) {
    if (uniq.some((u) => Math.hypot(u.cx - c.cx, u.cy - c.cy) < Math.max(u.r, c.r) * 0.35)) continue;
    uniq.push(c);
  }
  uniq.sort((a, b) => (b.cov * Math.sqrt(b.r)) - (a.cov * Math.sqrt(a.r)));
  return uniq.slice(0, maxOut);
}

/**
 * [2026-12-03] 사람 위치로 좁힌 원판 찾기 — 손목·어깨(anchors) 근처, 사람 키에 맞는 크기(rMin~rMax)의 원만 원판으로 본다.
 *  실제 체육관 영상에서 머리·배경 메디신볼·랙 원판·허브 같은 원으로 옮겨붙던 문제를 막는다.
 *  옆에서 찍으면 바 끝(원판 중심)과 손이 거의 같은 자리에 겹친다(스쿼트는 어깨 쪽).
 * @param anchors [{x,y}] px, rMin/rMax px
 * @returns 점수순 후보 [{cx,cy,r,cov,peak,anchorDist}] (px)
 */
/**
 * 포즈(원본 좌표, 정규화) → 원판 찾기 힌트(px). 손목 중점 = 바 위치 기준, 코~발목 = 사람 키(원판 크기 범위).
 *  사람이 안 잡히면 anchors 가 빈 배열(추적기는 마지막 손목·원판 위치로 이어 간다).
 */
export function plateHintFromPose(lms, w, h) {
  const ok = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
  if (!Array.isArray(lms) || !ok(lms[15]) || !ok(lms[16])) return { anchors: [], bodyPx: 0 };
  const anchors = [{ x: (lms[15].x + lms[16].x) / 2 * w, y: (lms[15].y + lms[16].y) / 2 * h }];
  let bodyPx = 0;
  if (ok(lms[0]) && ok(lms[27]) && ok(lms[28])) {
    const ax = (lms[27].x + lms[28].x) / 2 * w, ay = (lms[27].y + lms[28].y) / 2 * h;
    bodyPx = Math.hypot(lms[0].x * w - ax, lms[0].y * h - ay);
  }
  return { anchors, bodyPx };
}

/**
 * 원판 정중앙의 바 끝(슬리브) 작은 원 확인 — 원판에만 있고, 몸통·허벅지 곡선이나 배경에는 없다.
 *  실제 영상 측정: 진짜 원판 둘레 0.6~1.0·선명도 0.67(바닥 검정 원판)~2.1, 몸통·허벅지 곡선은 둘레·선명도가 함께 낮다.
 * @returns {{cov:number, peak:number, cx:number, cy:number}|null}
 */
export function hubCheck(g, w, h, c) {
  const hr = refineCircle(g, w, h, { cx: c.cx, cy: c.cy, r: Math.max(3, c.r * 0.13) }, { search: Math.max(2, c.r * 0.1), radii: [0.6, 0.8, 1, 1.25, 1.55] });
  return hr ? { cov: hr.cov, peak: hr.peak, cx: hr.cx, cy: hr.cy } : null;
}
export const HUB_OK = (hb) => !!hb && hb.cov >= 0.55 && hb.peak >= 0.6;

export function detectPlateNear(g, w, h, { anchors = [], rMin, rMax, maxDist = 1.8, minCoverage = 0.28, minPeak = 0.07, requireHub = true } = {}) {
  if (!anchors.length || !(rMax > rMin)) return [];
  const pad = rMax * 2.6;
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (const a of anchors) { bx0 = Math.min(bx0, a.x); by0 = Math.min(by0, a.y); bx1 = Math.max(bx1, a.x); by1 = Math.max(by1, a.y); }
  const x0 = Math.max(0, Math.floor(bx0 - pad)), y0 = Math.max(0, Math.floor(by0 - pad));
  const x1 = Math.min(w, Math.ceil(bx1 + pad)), y1 = Math.min(h, Math.ceil(by1 + pad));
  const sw = x1 - x0, sh = y1 - y0;
  if (sw < rMin * 2 || sh < rMin * 2) return [];
  let sub = g;
  if (sw !== w || sh !== h) {
    sub = new Float32Array(sw * sh);
    for (let y = 0; y < sh; y++) sub.set(g.subarray((y + y0) * w + x0, (y + y0) * w + x0 + sw), y * sw);
  }
  const cands = detectCircles(sub, sw, sh, { maxCandidates: 6, rMinPx: rMin, rMaxPx: rMax, minCoverage, minPeak });
  const out = [];
  for (const c of cands) {
    const cx = c.cx + x0, cy = c.cy + y0;
    if (c.r < rMin * 0.9 || c.r > rMax * 1.1) continue;
    const d = Math.min(...anchors.map((a) => Math.hypot(cx - a.x, cy - a.y))) / c.r;
    if (d > maxDist) continue;
    const hub = requireHub ? hubCheck(g, w, h, { cx, cy, r: c.r }) : null;
    if (requireHub && !HUB_OK(hub)) continue;
    out.push({ ...c, cx, cy, anchorDist: d, hub, score: c.cov * Math.max(0.02, c.peak) * (1 - 0.35 * d / maxDist) * (hub ? Math.min(2, hub.peak) : 1) });
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * 알고 있는 원(중심·반지름) 근처에서 같은 원을 다시 찾는다(프레임별 추적).
 * search: 중심이 움직일 수 있는 최대 거리(px). radii: 반지름 배율 후보.
 * @returns {{cx:number, cy:number, r:number, cov:number, peak:number}|null}
 */
export function refineCircle(g, w, h, prev, opts = {}) {
  const r0 = prev.r;
  const S = Math.max(2, Math.round(opts.search ?? r0 * 0.6));
  const radii = (opts.radii || [0.95, 1, 1.05]).map((k) => r0 * k);
  const rMaxR = Math.max(...radii);
  const pcx = prev.cx, pcy = prev.cy;
  const ext = Math.max(rMaxR, opts.reRadius ? r0 * (opts.reRadiusHi ?? 1.25) : 0, opts.supRange ? opts.supRange[1] : 0);
  const G = gradients(g, w, h, pcx - S - ext - 2, pcy - S - ext - 2, pcx + S + ext + 3, pcy + S + ext + 3);
  if (!G.rw || !G.rh) return null;
  const thr = magThreshold(G.mag, 0.75, opts.edgeFloor ?? 30);
  const side = 2 * S + 1;
  const ox = Math.round(pcx) - S, oy = Math.round(pcy) - S;
  let best = null;
  const { gx, gy, mag, x0, y0, rw, rh } = G;
  for (const r of radii) {
    const acc = new Float32Array(side * side);
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const i = y * rw + x;
        const m = mag[i];
        if (m < thr) continue;
        const ux = gx[i] / m, uy = gy[i] / m;
        const X = x + x0, Y = y + y0;
        for (let s = -1; s <= 1; s += 2) {
          const fx = X + s * r * ux - ox, fy = Y + s * r * uy - oy;
          const ix = Math.floor(fx), iy = Math.floor(fy);
          if (ix < 0 || iy < 0 || ix >= side - 1 || iy >= side - 1) continue;
          const ax = fx - ix, ay = fy - iy;
          const j = iy * side + ix;
          acc[j] += (1 - ax) * (1 - ay); acc[j + 1] += ax * (1 - ay);
          acc[j + side] += (1 - ax) * ay; acc[j + side + 1] += ax * ay;
        }
      }
    }
    let pv = -1, px = 0, py = 0;
    for (let y = 1; y < side - 1; y++) for (let x = 1; x < side - 1; x++) {
      // 3×3 합으로 봉우리 찾기(투표가 한두 칸에 퍼지는 것 흡수)
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += acc[(y + dy) * side + x + dx];
      if (s > pv) { pv = s; px = x; py = y; }
    }
    if (pv <= 0) continue;
    // 무게중심으로 소수점 이하 위치(3×3)
    let sx = 0, sy = 0, sw = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const v = acc[(py + dy) * side + px + dx];
      sx += (px + dx) * v; sy += (py + dy) * v; sw += v;
    }
    const cx = ox + (sw > 0 ? sx / sw : px), cy = oy + (sw > 0 ? sy / sw : py);
    const score = pv / (2 * Math.PI * r);
    if (!best || score > best.score) best = { cx, cy, r, score, peak: pv, acc, px, py };
  }
  if (!best) return null;
  let r = best.r;
  if (opts.reRadius) {
    // 찾은 중심에서 반지름을 다시 잰다(바깥 테두리). 너무 벗어나면(±25%) 무시.
    const lo = r0 * (opts.reRadiusLo ?? 0.75), hi = r0 * (opts.reRadiusHi ?? 1.25);
    const sup = radiusHistogram(G, thr, best.cx, best.cy, lo, hi);
    const pk = pickOuterRadius(sup, lo, hi, 0.08, (rr) => circleCoverage(G, thr, best.cx, best.cy, rr));
    if (pk) r = pk.r;
  }
  const cov = circleCoverage(G, thr, best.cx, best.cy, r);
  // 추적기가 여러 프레임에 걸쳐 쌓을 반지름 지지도(원판과 함께 움직이는 테두리만 같은 반지름에 쌓인다)
  // 검정 원판은 바깥 테두리가 어두운 배경(랙·바닥)과 붙어 약하게 보이고 흰 글자 링이 더 뚜렷하다 —
  // 같은 중심의 가장 뚜렷한 링 둘레 비율도 함께 보고 더 큰 값을 "이 원판이 보이는 정도"로 쓴다.
  const finish = (cx, cy, rr, score) => {
    const c0 = circleCoverage(G, thr, cx, cy, rr);
    const sect = opts.supRange ? new Float32Array((Math.ceil(opts.supRange[1]) + 3) * SECTORS) : null;
    const sup = opts.supRange ? radiusHistogram(G, thr, cx, cy, opts.supRange[0], opts.supRange[1], sect) : null;
    let covAll = c0;
    if (sup) {
      let rb = -1, vb = 0;
      for (let k = Math.ceil(opts.supRange[0]); k <= opts.supRange[1] && k < sup.length - 1; k++) if (sup[k] > vb) { vb = sup[k]; rb = k; }
      if (rb > 0) covAll = Math.max(c0, circleCoverage(G, thr, cx, cy, rb));
    }
    return { cx, cy, r: rr, rVote: best.r, cov: covAll, peak: score, sup, sect };
  };
  const main = finish(best.cx, best.cy, r, best.score);
  // 다른 봉우리(두 번째·세 번째로 센 원) — 가장 센 원이 다른 물체(뒤 원판·랙 구멍)로 판정되면 추적기가 차례로 확인한다
  if (opts.alternatives) {
    const { acc, px: bx, py: by } = best;
    const sum3 = (x, y) => {
      let t = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) t += acc[(y + dy) * side + x + dx];
      return t;
    };
    const top = sum3(bx, by);
    const minD = Math.max(3, best.r * 0.35);
    const picks = [{ x: bx, y: by }];
    const cands = [];
    for (let y = 1; y < side - 1; y++) for (let x = 1; x < side - 1; x++) {
      const v = sum3(x, y);
      if (v >= top * 0.4) cands.push({ x, y, v });
    }
    cands.sort((p, q) => q.v - p.v);
    main.alts = [];
    for (const c of cands) {
      if (picks.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < minD)) continue;
      picks.push(c);
      let sx = 0, sy = 0, sw = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const v = acc[(c.y + dy) * side + c.x + dx];
        sx += (c.x + dx) * v; sy += (c.y + dy) * v; sw += v;
      }
      main.alts.push(finish(ox + (sw > 0 ? sx / sw : c.x), oy + (sw > 0 ? sy / sw : c.y), best.r, c.v / (2 * Math.PI * best.r)));
      if (main.alts.length >= 2) break;
    }
  }
  return main;
}

/**
 * 원 안쪽의 "링별 평균 밝기" — 회전해도 같은 값이라 원판이 돌아가도 유지된다.
 * 추적이 다른 원(뒤 원판·벽 시계·랙 구멍)으로 옮겨붙는 것을 막는 지문으로 쓴다.
 */
export function ringSignature(g, w, h, cx, cy, r) {
  const rings = [0.3, 0.55, 0.8];
  const out = [];
  for (const k of rings) {
    const n = Math.max(16, Math.round(2 * Math.PI * r * k / 2));
    let s = 0, c = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const X = Math.round(cx + r * k * Math.cos(a)), Y = Math.round(cy + r * k * Math.sin(a));
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      s += g[Y * w + X]; c++;
    }
    out.push(c ? s / c : null);
  }
  return out;
}
function signatureDist(a, b) {
  let m = 0;
  for (let i = 0; i < a.length; i++) if (a[i] != null && b[i] != null) m = Math.max(m, Math.abs(a[i] - b[i]));
  return m;
}

/**
 * 원판 추적기. 매 프레임 update(), 놓쳤거나 아직 못 찾았으면 scan()(3~4회/초)을 부른다.
 * 여러 후보 원을 동시에 따라가다가, 위아래로 움직이는 원 하나를 바벨 원판으로 잠근다.
 */
export function createPlateTracker(opts = {}) {
  const LOCK_TRAVEL = opts.lockTravel ?? 0.35;   // 반지름의 이만큼 이상 위아래로 움직이면 바벨 원판으로 확정
  const MIN_COV = opts.minCoverage ?? 0.22;      // 추적 중 이보다 테두리가 안 보이면 이번 프레임은 놓침
  const LOST_LIMIT = opts.lostLimit ?? 12;       // 연속 놓침이 이만큼이면 후보에서 뺀다
  let tracks = [];                               // {cx,cy,r,cov,vx,vy,minY,maxY,lost,hist:[{cy,ts}],static}
  let locked = null;
  let W = 0, H = 0;
  let nextId = 1;
  let lastDeep = -Infinity;
  // [사람 기준 모드 2026-12-03] update(…, hint) 로 손목·어깨 위치를 받으면 그 근처의 사람 키에 맞는 원만 원판으로 본다.
  let anchored = false;
  let bodyHist = [];                             // 최근 8초 코~발목 길이(px) — 선 자세 기준 원판 크기 범위
  let pend = null;                               // 잠금 전 후보(연속 2번 같은 자리면 잠금)
  let lastAnchorScan = -Infinity;
  let lastChallenge = -Infinity, challenger = null;   // [2026-12-12] 굳은 잠금을 손목 쪽 원판으로 갈아타는 확인용
  let prevAnchor = null;
  let lastAnchors = null;
  let offAnchor = 0;
  let banned = [];                               // [2026-12-09] 손목을 따라 움직이지 않아 풀어 낸 가짜 원(위치·반지름·만료시각)
  const isBanned = (c, ts) => banned.some((b) => ts < b.until && Math.hypot(c.cx - b.cx, c.cy - b.cy) < Math.max(c.r, b.r) * 0.7 && Math.abs(c.r - b.r) / b.r < 0.3);
  const ANCHOR_SCAN_MS = opts.anchorScanMs ?? 150;
  const CHALLENGE_MS = opts.challengeMs ?? 300;
  const radiusRange = () => {
    const body = bodyHist.length ? Math.max(...bodyHist.map((b) => b.v)) : 0;
    const short = Math.min(W || 1, H || 1);
    return body > short * 0.25
      ? { rMin: body * 0.12, rMax: body * 0.3 }   // [2026-12-09] 실제 원판 반지름 ≈ 코~발목의 0.145배 → 상한 0.42→0.3(랙·배경의 큰 원을 원판으로 잡던 것 차단)
      : { rMin: short * 0.06, rMax: short * 0.5 };
  };                      // 마지막 전체 탐색 시각(잠금 중 도전자 후보 찾기)
  const quality = (t) => t.covEma * Math.max(0.02, t.pkEma);   // 테두리가 얼마나 뚜렷하고 빙 둘러 보이는가
  const travelOf = (t) => t.maxY - t.minY;
  const isMover = (t, h) => travelOf(t) >= Math.max(t.r * LOCK_TRAVEL, h * 0.035) && t.lost === 0 && t.age >= 4 && t.r >= Math.min(W, H) * 0.06;

  const SIG_TOL = opts.signatureTolerance ?? 30;  // 링 밝기 지문이 이보다 크게 달라지면 다른 원으로 본다(0~255)
  const mkTrack = (c) => ({ sig: null, id: nextId++, cx: c.cx, cy: c.cy, r: c.r, cov: c.cov, vx: 0, vy: 0, minY: c.cy, maxY: c.cy, lost: 0, age: 0, rs: [c.r], rAll: [c.r], hist: [], rRef: c.r, sectAcc: null, nAcc: 0, covEma: c.cov, pkEma: c.peak ?? 0.1 });

  const api = {
    /** 전체 탐색 — 잠금 전에는 후보를 갱신, 잠금 후에는 놓쳤을 때만 의미가 있다. hint: 손목(정규화) */
    scan(g, w, h, hint = null) {
      W = w; H = h;
      if (locked && locked.lost === 0) return api.current();
      const cands = detectCircles(g, w, h, { maxCandidates: 4 });
      // 손목이 보이면 손목에서 먼 원(지름의 1.6배 이상)은 바벨 원판일 수 없다.
      const near = hint
        ? cands.filter((c) => Math.hypot(c.cx - hint.x * w, c.cy - hint.y * h) <= c.r * 3.2)
        : cands;
      const pool = near.length ? near : cands;
      if (locked) {
        // 잠근 원판을 놓친 상태: 같은 크기(±15%)에서 가장 가까운 후보로 복구
        const same = pool.filter((c) => Math.abs(c.r - locked.r) / locked.r < 0.15)
          .sort((a, b) => Math.hypot(a.cx - locked.cx, a.cy - locked.cy) - Math.hypot(b.cx - locked.cx, b.cy - locked.cy))[0];
        if (same) Object.assign(locked, { cx: same.cx, cy: same.cy, cov: same.cov, lost: 0, vx: 0, vy: 0 });
        return api.current();
      }
      for (const c of pool) {
        const t = tracks.find((q) => Math.hypot(q.cx - c.cx, q.cy - c.cy) < Math.max(q.r, c.r) * 0.5);
        if (t) {
          // 같은 축의 더 큰 원(허브·글자 링이 먼저 잡혔다가 바깥 테두리가 잡힌 경우) → 큰 원으로 바꾼다
          if (c.r > t.r * 1.2) Object.assign(t, { cx: c.cx, cy: c.cy, r: c.r, rs: [c.r], sig: null, lost: 0 });
          else if (t.lost) Object.assign(t, { cx: c.cx, cy: c.cy, r: c.r, lost: 0 });
        }
        else if (tracks.length < 4) tracks.push(mkTrack(c));
      }
      return api.current();
    },

    /** 프레임별 추적(축소 흑백 이미지). 잠금되면 그 원판만 따라간다. */
    update(g, w, h, ts, hint = null) {
      W = w; H = h;
      if (hint) return api._updateAnchored(g, w, h, ts, hint);
      // 잠금 중에도 도전자(다른 후보 원)를 함께 따라간다 — 처음에 몸통처럼 약한 원을 잘못 잠갔을 때 진짜 원판으로 갈아타기 위해
      const list = locked ? [locked, ...tracks.filter((t) => t !== locked)] : tracks;
      if (locked && ts != null) {
        const every = locked.covEma < 0.55 || locked.lost > 0 ? 400 : 1500;
        if (ts - lastDeep >= every) {
          lastDeep = ts;
          for (const c of detectCircles(g, w, h, { maxCandidates: 4 })) {
            if (c.cov < 0.4) continue;
            if (tracks.some((q) => Math.hypot(q.cx - c.cx, q.cy - c.cy) < Math.max(q.r, c.r) * 0.5)) continue;
            if (tracks.length < 4) tracks.push(mkTrack(c));
          }
        }
      }
      for (const t of list) {
        // 직전 속도의 절반만 앞질러 본다(멈추는 순간 지나쳐 엉뚱한 곳으로 가는 것 방지), 한 번에 반지름의 35%까지
        // [저fps 수정 2026-12-03] 4fps 화면에서는 원판이 한 프레임에 반지름만큼 움직인다 → 속도를 더 믿고 상한도 넓힌다
        let px = t.vx * 0.6, py = t.vy * 0.6;
        const step = Math.hypot(px, py), cap = t.r * 0.8;
        if (step > cap) { px *= cap / step; py *= cap / step; }
        const pred = { cx: t.cx + px, cy: t.cy + py, r: t.r };
        const settled = t.age >= 5;
        // 반지름: 매 프레임 따로 고르면 바깥 쪽(랙·뒤 원판의 호)으로 조금씩 끌려가 커졌다(고해상도 검정 원판에서 +20~50%).
        //  대신 처음 잡힌 반지름의 0.6~1.6배 범위 지지도를 프레임마다 "누적"해 가장 바깥의 뚜렷한 봉우리를 쓴다.
        //  배경 구조물은 원판이 움직이면 원판 중심 기준 반지름이 계속 바뀌어 흩어지고, 원판 테두리만 같은 반지름에 쌓인다.
        const lo = t.rRef * 0.6, hi = t.rRef * 1.6;
        const res0 = refineCircle(g, w, h, pred, {
          alternatives: true,
          // 놓친 프레임이 이어지면 찾는 범위를 넓힌다(원판은 그사이에도 움직이므로) — 최대 반지름의 1.45배
          search: Math.max(3, t.r * (0.45 + 0.25 * Math.min(t.lost, 4)) + step * 0.5),
          radii: settled ? [0.97, 1, 1.03] : [0.92, 1, 1.08],
          supRange: [lo, hi],
        });
        // 가장 센 원부터 차례로: 테두리가 충분히 보이고(cov) 링 밝기 지문이 같은(같은 원판) 첫 후보를 채택
        let res = null, sig = null, why = 'none', altIdx = -1;
        for (const cand of res0 ? [res0, ...(res0.alts || [])] : []) {
          altIdx += 1;
          // 이미 뚜렷하게 따라가던 원판이면 테두리가 절반 아래로 떨어질 때(배경 잡동사니에 붙는 경우)도 놓친 것으로 본다
          if (cand.cov < Math.max(MIN_COV, t.age >= 5 ? t.covEma * 0.5 : 0)) { why = `cov ${cand.cov.toFixed(2)}`; continue; }
          const sg = ringSignature(g, w, h, cand.cx, cand.cy, t.r);
          if (t.sig && signatureDist(sg, t.sig) > SIG_TOL) { why = `sig ${signatureDist(sg, t.sig).toFixed(0)}`; continue; }
          res = cand; sig = sg; break;
        }
        if (!res) { t.lost += 1; t.vx *= 0.5; t.vy *= 0.5; t.why = why; continue; }
        t.why = null; t.alt = altIdx;
        t.sig = t.sig ? t.sig.map((v, i) => (v == null || sig[i] == null ? (v ?? sig[i]) : v * 0.9 + sig[i] * 0.1)) : sig;
        const nvx = res.cx - t.cx, nvy = res.cy - t.cy;
        t.vx = t.vx * 0.5 + nvx * 0.5; t.vy = t.vy * 0.5 + nvy * 0.5;
        t.cx = res.cx; t.cy = res.cy; t.cov = res.cov; t.lost = 0; t.age += 1;
        t.covEma = t.covEma * 0.85 + res.cov * 0.15; t.pkEma = t.pkEma * 0.85 + (res.peak ?? t.pkEma) * 0.15;
        // 반지름: 원판이 반지름의 15% 이상 옮겨 간 프레임마다 "방향×반지름" 지지도를 쌓고(rimFromSectors),
        //  서로 다른 위치 8곳 이상 쌓이면 그 값으로 바꾼다(그전에는 처음 찾은 반지름).
        //  프레임마다 따로 고르거나 현재 반지름 기준 범위로 고르면 랙 기둥·뒤 원판 쪽으로 커졌다(검정 원판 +20~50%).
        if (res.sect && (!t.lastAccPos || Math.hypot(res.cx - t.lastAccPos.x, res.cy - t.lastAccPos.y) >= t.rRef * 0.15)) {
          if (!t.sectAcc || t.sectAcc.length < res.sect.length) {
            const nn = new Float32Array(res.sect.length); if (t.sectAcc) nn.set(t.sectAcc); t.sectAcc = nn;
          }
          for (let i = 0; i < res.sect.length; i++) t.sectAcc[i] += res.sect[i];
          t.nAcc += 1;
          t.lastAccPos = { x: res.cx, y: res.cy };
          if (t.nAcc >= 8) {
            const rim = rimFromSectors(t.sectAcc, lo, hi);
            if (rim) t.r = rim.r;
          }
        }
        t.rs.push(t.r); if (t.rs.length > 45) t.rs.shift();
        t.rAll.push(t.r); if (t.rAll.length > 5000) t.rAll.shift();
        if (t.age <= 2) { t.minY = t.maxY = res.cy; }   // 처음 몇 프레임은 자리 잡는 중(움직임으로 치지 않음)
        if (res.cy < t.minY) t.minY = res.cy;
        if (res.cy > t.maxY) t.maxY = res.cy;
        t.ts = ts;
        t.hist.push({ x: res.cx / w, y: res.cy / h, ts });
        if (t.hist.length > 3600) t.hist.shift();
      }
      if (!locked) {
        tracks = tracks.filter((t) => t.lost < LOST_LIMIT);
        const mover = tracks
          // 움직임 기준: 반지름의 35% 이상 + 화면 높이의 3.5% 이상(작은 원의 흔들림을 움직임으로 오인하지 않게)
          .filter((t) => isMover(t, h))
          // 여럿이 움직이면 테두리가 가장 뚜렷한 원(원판)을 고른다 — 같이 움직이는 몸통·옷 주름 원은 약하다
          .sort((a, b) => quality(b) - quality(a))[0];
        if (mover) { locked = mover; tracks = [mover, ...tracks.filter((t) => t !== mover)].slice(0, 4); }
      } else if (locked.lost >= LOST_LIMIT * 3) {
        // 오래 놓치면 잠금을 풀고 다시 찾는다
        tracks = []; locked = null;
      } else {
        tracks = tracks.filter((t) => t === locked || t.lost < LOST_LIMIT);
        // 갈아타기: 움직이는 도전자가 지금 잠근 원보다 훨씬 뚜렷하면(약한 원을 잘못 잠근 경우) 도전자가 원판이다
        const ch = tracks.filter((t) => t !== locked && isMover(t, h) && quality(t) >= quality(locked) * 1.6)
          .sort((a, b) => quality(b) - quality(a))[0];
        if (ch) { locked = ch; tracks = [ch, ...tracks.filter((t) => t !== ch)].slice(0, 4); }
      }
      return api.current();
    },

    /**
     * 사람 기준 모드(실시간 VBT·1RM). hint = { anchors:[{x,y}] px(손목 중점·어깨 중점), bodyPx: 코~발목(px) }.
     *  · 잠금 전: 손목·어깨 근처에서 사람 키 비율에 맞는 원을 찾고(150ms마다), 같은 자리에서 2번 연속 잡히면 잠금
     *  · 잠금 후: 그 원만 프레임마다 따라간다. 예측은 손목이 움직인 만큼(저fps에서도 원판은 손과 함께 움직인다)
     *  · 원판이 손·어깨에서 3프레임 연속 멀어지면 잘못 잡은 것으로 보고 풀어 다시 찾는다(눌러서 고른 원판은 예외)
     *  · 놓치면 손 근처에서 다시 찾아 이어 붙인다
     */
    _updateAnchored(g, w, h, ts, hint) {
      anchored = true;
      let anchors = (hint.anchors || []).filter((a) => a && Number.isFinite(a.x) && Number.isFinite(a.y));
      // 원판이 몸을 가리면 사람 인식이 끊긴다(클린 받기·스쿼트) → 1.5초 안의 마지막 손목 위치와 마지막 원판 위치 근처에서 찾는다
      let fallback = false;
      if (anchors.length) lastAnchors = { pts: anchors, ts };
      else if (lastAnchors && ts - lastAnchors.ts <= 1500) {
        anchors = [...lastAnchors.pts];
        if (locked) anchors.push({ x: locked.cx, y: locked.cy });
        fallback = true;
      }
      if (hint.bodyPx > 0) { bodyHist.push({ ts, v: hint.bodyPx }); }
      bodyHist = bodyHist.filter((b) => ts - b.ts <= 8000);
      const { rMin, rMax } = radiusRange();
      const lead = fallback ? null : (anchors[0] || null);
      const delta = lead && prevAnchor ? { x: lead.x - prevAnchor.x, y: lead.y - prevAnchor.y } : null;
      prevAnchor = lead;

      if (locked) {
        const t = locked;
        // 손목이 움직인 만큼 앞질러 본다(없으면 직전 속도의 절반)
        let px = delta ? delta.x : t.vx * 0.5, py = delta ? delta.y : t.vy * 0.5;
        const step = Math.hypot(px, py), cap = t.r * 1.2;
        if (step > cap) { px *= cap / step; py *= cap / step; }
        const lo = t.rRef * 0.6, hi = t.rRef * 1.6;
        const res0 = refineCircle(g, w, h, { cx: t.cx + px, cy: t.cy + py, r: t.r }, {
          alternatives: true,
          search: Math.max(3, t.r * (0.4 + 0.2 * Math.min(t.lost, 3))),
          radii: t.age >= 5 ? [0.97, 1, 1.03] : [0.92, 1, 1.08],
          supRange: [lo, hi],
        });
        let res = null, sig = null;
        for (const cand of res0 ? [res0, ...(res0.alts || [])] : []) {
          if (cand.cov < Math.max(MIN_COV, t.age >= 5 ? t.covEma * 0.5 : 0)) continue;
          if (anchors.length && !t.forced) {
            const d = Math.min(...anchors.map((a) => Math.hypot(cand.cx - a.x, cand.cy - a.y))) / t.r;
            if (d > 2.2) continue;
          }
          const sg = ringSignature(g, w, h, cand.cx, cand.cy, t.r);
          if (t.sig && signatureDist(sg, t.sig) > SIG_TOL * 1.3) continue;
          res = cand; sig = sg; break;
        }
        if (res) {
          t.sig = t.sig ? t.sig.map((v, i) => (v == null || sig[i] == null ? (v ?? sig[i]) : v * 0.9 + sig[i] * 0.1)) : sig;
          api._accept(t, res, w, h, ts, lo, hi);
          // 슬리브(정중앙 작은 원)가 3프레임 연속 안 보이면 원판이 아닌 곳(몸통·배경)으로 미끄러진 것 → 풀고 다시 찾는다
          if (!t.forced) {
            const hb = hubCheck(g, w, h, t);
            t.hubMiss = hb && hb.cov >= 0.45 && hb.peak >= 0.6 ? 0 : (t.hubMiss || 0) + 1;
            if (t.hubMiss >= 3) { locked = null; tracks = []; pend = null; offAnchor = 0; return api.current(); }
          }
          // [2026-12-09] 진짜 원판은 손목과 함께 움직인다 — 손목이 반지름의 0.8배 이상 움직였는데 원은 30% 미만이면
          //   배경·랙에 걸린 정지 원으로 보고 풀고 4초간 같은 자리를 후보에서 뺀다(눌러서 고른 원판 예외)
          if (!t.forced && !fallback && lead) {
            if (!t.mRef) t.mRef = { ax: lead.x, ay: lead.y, px: t.cx, py: t.cy };
            else {
              const wn = Math.hypot(lead.x - t.mRef.ax, lead.y - t.mRef.ay);
              if (wn >= t.r * 0.8) {
                const pn = Math.hypot(t.cx - t.mRef.px, t.cy - t.mRef.py);
                if (pn < wn * 0.3) {
                  banned.push({ cx: t.cx, cy: t.cy, r: t.r, until: ts + 4000 });
                  locked = null; tracks = []; pend = null; offAnchor = 0;
                  return api.current();
                }
                t.mRef = { ax: lead.x, ay: lead.y, px: t.cx, py: t.cy };
              }
            }
          }
        } else {
          t.lost += 1; t.vx *= 0.5; t.vy *= 0.5;
        }
        // 손·어깨에서 멀리 떨어져 있으면(머리·배경 원) 풀고 다시 찾는다
        if (anchors.length && !fallback && !t.forced && t.lost === 0) {
          const d = Math.min(...anchors.map((a) => Math.hypot(t.cx - a.x, t.cy - a.y))) / t.r;
          offAnchor = d > 1.8 ? offAnchor + 1 : 0;
          if (offAnchor >= 3 || t.r < rMin * 0.75 || t.r > rMax * 1.25) { locked = null; tracks = []; offAnchor = 0; pend = null; }
        }
        if (locked && locked.lost >= LOST_LIMIT * 3) { locked = null; tracks = []; pend = null; }
      }

      // [2026-12-12 클린 영상] 링이 풀리지 않은(초록) 채 실제 바에서 1~1.8지름 떨어진 원(엉덩이·랙 원판)에 굳어 몇 초씩 안 돌아왔다.
      //   손목이 거의 안 움직이면 '손목은 움직이는데 원은 정지'(0.8r) 규칙도, '멀어짐'(1.8r) 규칙도 안 걸린다.
      //   → 손목에서 멀리 있는 잠금보다 훨씬 가까운 같은 크기·허브 있는 원판이 두 번 연속(≥300ms 간격) 보이면 갈아탄다.
      //   눌러 고른 원판은 더 보수적으로(1.4r 이상 떨어지고 0.9r 이상 더 가까울 때만).
      if (!locked) challenger = null;
      else if (locked.lost === 0 && anchors.length && !fallback && ts - lastChallenge >= CHALLENGE_MS) {
        lastChallenge = ts;
        const t = locked;
        const dOf = (c) => Math.min(...anchors.map((a) => Math.hypot(c.cx - a.x, c.cy - a.y))) / t.r;
        const dLock = dOf(t);
        const needFar = t.forced ? 1.4 : 1.2, needGain = t.forced ? 0.9 : 0.7;
        let cand = null;
        if (dLock >= needFar) {
          cand = detectPlateNear(g, w, h, { anchors, rMin, rMax, maxDist: 1.2 }).find((c) => !isBanned(c, ts)
            && Math.abs(c.r - t.r) / t.r < 0.25
            && Math.hypot(c.cx - t.cx, c.cy - t.cy) >= t.r * 0.8
            && dOf(c) <= dLock - needGain) || null;
        }
        if (!cand) challenger = null;
        else {
          const same = challenger && Math.hypot(cand.cx - challenger.cx, cand.cy - challenger.cy) < t.r * 0.6;
          challenger = { cx: cand.cx, cy: cand.cy, cov: cand.cov, n: same ? challenger.n + 1 : 1 };
          if (challenger.n >= 2) {
            banned.push({ cx: t.cx, cy: t.cy, r: t.r, until: ts + 3000 });
            Object.assign(t, { cx: cand.cx, cy: cand.cy, lost: 0, vx: 0, vy: 0, hubMiss: 0, mRef: null, sig: null, cov: cand.cov, covEma: cand.cov, lastAccPos: null });
            t.hist.push({ x: cand.cx / w, y: cand.cy / h, ts });
            t.minY = Math.min(t.minY, cand.cy); t.maxY = Math.max(t.maxY, cand.cy);
            offAnchor = 0; challenger = null;
          }
        }
      }

      // 아직 못 잡았거나 놓친 상태: 손·어깨 근처에서 찾는다
      if ((!locked || locked.lost > 0) && anchors.length && ts - lastAnchorScan >= ANCHOR_SCAN_MS) {
        lastAnchorScan = ts;
        const best = detectPlateNear(g, w, h, { anchors, rMin, rMax, maxDist: fallback ? 2.6 : 1.8 }).find((c) => !isBanned(c, ts));
        if (best && locked) {
          if (Math.abs(best.r - locked.r) / locked.r < 0.25) {
            Object.assign(locked, { cx: best.cx, cy: best.cy, lost: 0, vx: 0, vy: 0 });
            locked.hist.push({ x: best.cx / w, y: best.cy / h, ts });
          }
        } else if (best) {
          const same = pend && Math.hypot(best.cx - pend.cx, best.cy - pend.cy) < Math.max(best.r, pend.r) * 0.6 && Math.abs(best.r - pend.r) / pend.r < 0.2;
          pend = same ? { ...best, n: pend.n + 1, hist: [...pend.hist, { x: best.cx / w, y: best.cy / h, ts }], ts } : { ...best, n: 1, hist: [{ x: best.cx / w, y: best.cy / h, ts }], ts };
          if (pend.n >= 2) {
            locked = mkTrack(best); locked.age = 5; locked.hist = pend.hist; tracks = [locked];
            locked.minY = Math.min(...pend.hist.map((p) => p.y * h)); locked.maxY = Math.max(...pend.hist.map((p) => p.y * h));
            pend = null; offAnchor = 0;
          }
        } else if (pend && ts - pend.ts > 1000) {
          pend = null;
        }
      }
      return api.current();
    },
    /** 추적 성공 프레임 반영(위치·속도·반지름 누적·기록) — 사람 기준 모드 전용 */
    _accept(t, res, w, h, ts, lo, hi) {
      const nvx = res.cx - t.cx, nvy = res.cy - t.cy;
      t.vx = t.vx * 0.5 + nvx * 0.5; t.vy = t.vy * 0.5 + nvy * 0.5;
      t.cx = res.cx; t.cy = res.cy; t.cov = res.cov; t.lost = 0; t.age += 1;
      t.covEma = t.covEma * 0.85 + res.cov * 0.15; t.pkEma = t.pkEma * 0.85 + (res.peak ?? t.pkEma) * 0.15;
      if (res.sect && (!t.lastAccPos || Math.hypot(res.cx - t.lastAccPos.x, res.cy - t.lastAccPos.y) >= t.rRef * 0.15)) {
        if (!t.sectAcc || t.sectAcc.length < res.sect.length) {
          const nn = new Float32Array(res.sect.length); if (t.sectAcc) nn.set(t.sectAcc); t.sectAcc = nn;
        }
        for (let i = 0; i < res.sect.length; i++) t.sectAcc[i] += res.sect[i];
        t.nAcc += 1; t.lastAccPos = { x: res.cx, y: res.cy };
        if (t.nAcc >= 8) { const rim = rimFromSectors(t.sectAcc, lo, hi); if (rim) t.r = rim.r; }
      }
      if (res.cy < t.minY) t.minY = res.cy;
      if (res.cy > t.maxY) t.maxY = res.cy;
      t.ts = ts;
      t.hist.push({ x: res.cx / w, y: res.cy / h, ts });
      if (t.hist.length > 3600) t.hist.shift();
    },
    /** 사람 기준 모드의 원판 반지름 범위(px) — 화면을 눌러 고를 때도 같은 범위로 찾는다 */
    radiusRange() { return radiusRange(); },

    /** 현재 원판(정규화). locked=false 면 아직 움직임으로 확정 전(가장 그럴듯한 후보). */
    current() {
      const t = locked || (anchored ? (pend ? { ...pend, lost: 0 } : null) : [...tracks].filter((q) => q.lost === 0).sort((a, b) => (b.cov * b.r) - (a.cov * a.r))[0]);
      if (!t || !W || !H) return null;
      return {
        x: t.cx / W, y: t.cy / H, r: t.r,
        diameterRatio: (2 * t.r) / H,      // 원판 지름 ÷ 영상 높이(거리 기준용)
        cov: t.cov, locked: !!locked && t === locked, lost: t.lost > 0, why: t.why || null, alt: t.alt ?? 0,   // why: 놓친 이유, alt: 몇 번째 후보를 썼는지(진단용)
        source: 'plate',
      };
    },
    isLocked() { return !!locked; },
    /** 잠긴 원판의 지난 위치(정규화, sinceTs 이후). 잠기기 전 따라가던 기록도 포함된다(첫 렙 앞부분을 잃지 않게). */
    history(sinceTs = -Infinity) { return locked ? locked.hist.filter((p) => p.ts >= sinceTs) : []; },
    /** 사용자가 원판을 눌러 고른 경우: 움직임 확인 없이 바로 잠근다. c = detectCircles 결과(px) */
    forceLock(c) {
      if (!c) return false;
      locked = mkTrack(c); locked.age = 5; locked.forced = true; tracks = [locked]; pend = null; offAnchor = 0;
      return true;
    },
    /** 잠긴 원판의 반지름(px) — 추적한 모든 프레임의 테두리 지지도를 누적해 고른 값(업로드 분석의 거리 기준용) */
    radiusEstimate() { return locked ? locked.r : null; },
    /** 진단용: 반지름 표본 */
    _debugRadius() {
      if (!locked?.sectAcc) return null;
      const dbg = [];
      rimFromSectors(locked.sectAcc, locked.rRef * 0.6, locked.rRef * 1.6, { debug: dbg });
      return { rRef: locked.rRef, r: locked.r, nAcc: locked.nAcc, dbg };
    },
    hasCandidates() { return (anchored && !!pend) || tracks.some((t) => t.lost === 0) || (!!locked && locked.lost === 0); },
    candidates() { return tracks.map((t) => ({ x: t.cx / (W || 1), y: t.cy / (H || 1), r: t.r, lost: t.lost })); },
    reset() { tracks = []; locked = null; pend = null; offAnchor = 0; banned = []; prevAnchor = null; lastAnchors = null; lastAnchorScan = -Infinity; lastChallenge = -Infinity; challenger = null; },
    /** 잠금만 풀고 다시 움직임으로 확정(세트 사이에 랙에 걸었다 다시 들 때 등) */
    unlock() { if (locked) { tracks = [locked]; locked.minY = locked.maxY = locked.cy; locked = null; } },
  };
  return api;
}

function median(a) {
  const s = [...a].sort((x, y) => x - y);
  return s[s.length >> 1];
}

/**
 * 화면을 눌러 원판 고르기: 누른 점 근처에서 사람 키에 맞는 크기의 원을 찾는다(슬리브 확인 없이 — 사람이 고른 것).
 *  전체 화면 탐색은 어두운·흔들린 원판에서 자주 실패했다("눌러도 안 됨"). 못 찾으면 누른 점에서 반지름까지 다시 맞춰 본다.
 * @returns 원(px) 또는 null
 */
export function pickPlateAt(g, w, h, tx, ty, range) {
  const { rMin, rMax } = range;
  const near = detectPlateNear(g, w, h, { anchors: [{ x: tx, y: ty }], rMin, rMax, maxDist: 1.0, minCoverage: 0.2, minPeak: 0.05, requireHub: false })[0];
  if (near) return near;
  const mid = (rMin + rMax) / 2;
  const ref = refineCircle(g, w, h, { cx: tx, cy: ty, r: mid }, { search: Math.max(3, mid * 0.5), radii: [0.8, 1, 1.25], reRadius: true, reRadiusLo: rMin / mid, reRadiusHi: rMax / mid });
  return ref && ref.cov >= 0.2 ? ref : null;
}

/**
 * 비디오 → 축소 흑백 이미지(재사용 holder). 프레임당 한 번만 불러 추적·자동 인식이 함께 쓴다.
 * 긴 변을 longSide(px)로 줄인다.
 */
export function grabGrayFrame(video, holder, longSide = 288) {
  const vw = video?.videoWidth, vh = video?.videoHeight;
  if (!vw || !vh) return null;
  const k = longSide / Math.max(vw, vh);
  const w = Math.max(32, Math.round(vw * k)), h = Math.max(32, Math.round(vh * k));
  if (!holder.canvas) holder.canvas = document.createElement('canvas');
  const cv = holder.canvas;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  // willReadFrequently 를 켜지 않는다: GPU 캔버스가 영상을 작게 줄인 뒤 작은 그림(약 288×162)만 읽어 오는 편이
  // 원본 크기 프레임을 CPU 로 통째로 가져오는 것보다 빠르다(예전 색 추적이 원본 크기를 읽어 7~8fps 로 떨어졌음).
  if (!holder.ctx) holder.ctx = cv.getContext('2d');
  holder.ctx.drawImage(video, 0, 0, w, h);
  const img = holder.ctx.getImageData(0, 0, w, h);
  holder.gray = rgbaToGray(img.data, w, h, holder.gray);
  holder.w = w; holder.h = h;
  return holder;
}

/**
 * 이번 세트(녹화)에서 바 위치를 어디서 받을지 정한다 — 한 세트 안에서 출처를 섞지 않는다(섞이면 가짜 렙·ROM 튐).
 *  · 원판이 움직임으로 확정되면 → 원판(녹화 시작 이후 원판 기록을 처음부터 다시 넣는다: reset + 재생)
 *  · 원판 후보가 아예 없이 2초, 또는 6초가 지나도 확정이 안 되면 → 손목(그동안 모아 둔 손목 기록 재생)
 *  · 손목으로 가다가 나중에 원판이 확정되면 → 원판으로 바꿔 처음부터 다시(원판이 더 정확)
 *  · [2026-12-09] 원판을 쓰다가 2.5초 넘게 못 잡으면 → 손목으로 되돌아가 처음부터 다시(되돌아간 뒤엔 원판으로 안 바꿈)
 * 순수 함수(DOM 없음)라 테스트로 확인한다.
 */
export function createBarSourceSelector({ waitNoPlateMs = 2000, waitMaxMs = 6000, plateLostMs = 2500, plateConfirmMs = 300 } = {}) {
  let src = null, start = 0, buf = [], wbuf = [], lostSince = null, demoted = false, lockStart = null;
  return {
    begin(ts) { src = null; start = ts; buf = []; wbuf = []; lostSince = null; demoted = false; lockStart = null; },
    source() { return src; },
    /** 원판을 쓰다가 오래 놓쳐 손목으로 되돌아갔는가(이번 세트) */
    demoted() { return demoted; },
    /**
     * @param {number} ts
     * @param {object} p
     *   plateLocked, plateBar(측정 좌표)/plateRaw(원본 좌표) — 이번 프레임에 원판을 찾았을 때만
     *   plateHistory(sinceTs) → [{x,y,ts}] 원본 좌표, toMeasure(raw) → 측정 좌표
     *   hasCandidates, wristBar/wristRaw — 손목(전신 인식될 때만)
     *   keepPlate — true 면 원판을 오래 놓쳐도 손목으로 되돌아가지 않는다(이미 확정된 렙이 있을 때)
     * @returns {{reset:boolean, points:Array<{bar:object, raw:object, ts:number}>, lost:boolean, waiting:boolean}}
     */
    step(ts, p = {}) {
      // [2026-12-09] 손목 기록은 출처와 상관없이 계속 모아 둔다 — 원판을 오래 놓치면 손목으로 되돌아가 처음부터 다시 계산
      if (p.wristBar && wbuf.length < 40000) wbuf.push({ bar: p.wristBar, raw: p.wristRaw, ts });
      // 잠금이 plateConfirmMs 이상 이어져야 원판으로 바꾼다(스쳐 지나가는 가짜 잠금 무시)
      if (!p.plateLocked) lockStart = null; else if (lockStart == null) lockStart = ts;
      if (p.plateLocked && src !== 'plate' && !demoted && ts - lockStart >= plateConfirmMs) {
        src = 'plate'; buf = []; lostSince = null;
        const hist = (p.plateHistory ? p.plateHistory(start) : []);
        const points = hist.map((h) => ({ bar: p.toMeasure ? p.toMeasure(h) : h, raw: h, ts: h.ts }));
        return { reset: true, points, lost: false, waiting: false };
      }
      if (src === 'plate') {
        if (p.plateBar) { lostSince = null; return { reset: false, points: [{ bar: p.plateBar, raw: p.plateRaw, ts }], lost: false, waiting: false }; }
        if (lostSince == null) lostSince = ts;
        // 원판이 plateLostMs 이상 안 잡히면(잘못 잠갔거나 가려짐) 손목으로 되돌아간다. 한 번 되돌아가면 이번 세트에서는 다시 원판으로 안 바꾼다(출처가 계속 뒤집히면 가짜 렙).
        // [2026-12-12] keepPlate: 원판으로 이미 렙을 센 뒤에는 손목으로 되돌아가지 않는다. 되돌아가면 누적기를 처음부터 다시 계산해
        //  숫자가 줄어들고(영상: 1→0), 손목은 쉬는 동안 몸이 흔들리거나 세트가 끝나 걸어 나갈 때도 움직여 가짜 렙이 붙었다.
        //  원판을 놓친 동안은 lost 로 두고 숫자를 멈춰 둔다(다시 잡히면 이어서 센다).
        if (ts - lostSince >= plateLostMs && wbuf.length >= 15 && !p.keepPlate) {
          src = 'wrist'; demoted = true; lostSince = null;
          return { reset: true, points: wbuf.slice(), lost: false, waiting: false };
        }
        return { reset: false, points: [], lost: true, waiting: false };
      }
      if (src === 'wrist') {
        return { reset: false, points: p.wristBar ? [{ bar: p.wristBar, raw: p.wristRaw, ts }] : [], lost: !p.wristBar, waiting: false };
      }
      if (p.wristBar) buf.push({ bar: p.wristBar, raw: p.wristRaw, ts });
      const waited = ts - start;
      if ((!p.hasCandidates && waited >= waitNoPlateMs) || waited >= waitMaxMs) {
        src = 'wrist';
        const points = buf; buf = [];
        return { reset: true, points, lost: false, waiting: false };
      }
      return { reset: false, points: [], lost: false, waiting: true };
    },
  };
}

/**
 * 화면 표시용 원판 고리. mark = {x,y,rx,ry,locked,lost}(정규화, 캔버스=원본 영상 크기).
 * 초록 실선 = 바벨 원판 확정(추적 중) · 흰 점선 = 후보(바를 움직이면 확정) · 주황 = 잠깐 놓침
 */
export function drawPlateRing(ctx, w, h, mark) {
  if (!mark || !Number.isFinite(mark.x) || !Number.isFinite(mark.y)) return;
  const u = Math.max(w, h) / 100;
  const color = mark.locked ? (mark.lost ? '#f59e0b' : '#22c55e') : 'rgba(255,255,255,0.9)';
  ctx.save();
  ctx.lineWidth = Math.max(3, u * 0.45);
  if (!mark.locked) ctx.setLineDash([u * 1.4, u * 1.0]);
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.ellipse(mark.x * w, mark.y * h, mark.rx * w + 2, mark.ry * h + 2, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.beginPath(); ctx.ellipse(mark.x * w, mark.y * h, mark.rx * w, mark.ry * h, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.arc(mark.x * w, mark.y * h, u * 0.6, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}

/**
 * 두 흑백 프레임의 평균 밝기 차(성기게 샘플). 업로드 분석에서 같은 프레임이 두 번 잡힌 것(seek 가 같은 장면에
 * 떨어짐)을 걸러 계단식 궤적·속도 잡음을 막는다. 같은 장면이면 0에 가깝다.
 */
export function frameDiff(a, b, step = 4) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i += step) { s += Math.abs(a[i] - b[i]); n++; }
  return n ? s / n : Infinity;
}

/**
 * 시간 기준 영위상(앞뒤 대칭) 평활 — 각 점을 앞뒤 halfWindowMs 안의 점들로 2차식 맞춤해 그 시점 값으로 바꾼다
 * (사비츠키-골레이와 같은 원리, 간격이 고르지 않아도 됨). 위치의 미세한 떨림(서브픽셀 잡음)이 순간속도에서
 * 크게 부풀려지는 것을 막고, 2차식이라 실제 가속·감속 모양(최고속도)은 덜 깎인다.
 * @param {Array<{x:number,y:number,ts:number}>} pts  시간순
 */
export function smoothTrack(pts, { halfWindowMs = 25 } = {}) {
  if (!Array.isArray(pts) || pts.length < 5) return pts ? pts.slice() : [];
  const out = new Array(pts.length);
  let lo = 0, hi = 0;
  for (let i = 0; i < pts.length; i++) {
    const t0 = pts[i].ts;
    while (pts[lo].ts < t0 - halfWindowMs) lo++;
    while (hi + 1 < pts.length && pts[hi + 1].ts <= t0 + halfWindowMs) hi++;
    const n = hi - lo + 1;
    if (n < 4) { out[i] = { ...pts[i] }; continue; }
    // 2차 최소제곱(시간은 t0 기준, 초 단위로 정규화해 수치 안정)
    let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, Y0 = 0, Y1 = 0, Y2 = 0, X0 = 0, X1 = 0, X2 = 0;
    for (let k = lo; k <= hi; k++) {
      const u = (pts[k].ts - t0) / 1000, u2 = u * u;
      S0 += 1; S1 += u; S2 += u2; S3 += u2 * u; S4 += u2 * u2;
      Y0 += pts[k].y; Y1 += pts[k].y * u; Y2 += pts[k].y * u2;
      X0 += pts[k].x; X1 += pts[k].x * u; X2 += pts[k].x * u2;
    }
    const det = S0 * (S2 * S4 - S3 * S3) - S1 * (S1 * S4 - S3 * S2) + S2 * (S1 * S3 - S2 * S2);
    if (Math.abs(det) < 1e-18) { out[i] = { ...pts[i] }; continue; }
    // 절편(u=0에서의 값)만 필요: 크래머 공식 첫 성분
    const c0 = (v0, v1, v2) => (v0 * (S2 * S4 - S3 * S3) - S1 * (v1 * S4 - S3 * v2) + S2 * (v1 * S3 - S2 * v2)) / det;
    out[i] = { ...pts[i], x: c0(X0, X1, X2), y: c0(Y0, Y1, Y2) };
  }
  return out;
}

/**
 * 평활한 궤적을 최소 간격(minGapMs)으로 솎는다. 고속영상(240fps = 4ms 간격)은 이웃 프레임 차이로 속도를 내면
 * 남은 미세 떨림이 크게 부풀어(4ms로 나눔) 최고속도가 과대해진다. 약 15ms(≈66Hz) 간격이면 바벨 최고속도
 * (지속 50ms 이상)는 그대로 잡히고 떨림 영향은 3배 이상 줄어든다. 30fps 영상은 그대로 둔다.
 */
export function decimateTrack(pts, minGapMs = 12) {
  if (!Array.isArray(pts) || pts.length < 3) return pts ? pts.slice() : [];
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) if (pts[i].ts - out[out.length - 1].ts >= minGapMs) out.push(pts[i]);
  const last = pts[pts.length - 1];
  if (last.ts - out[out.length - 1].ts >= minGapMs * 0.5) out.push(last); else out[out.length - 1] = last;
  return out;
}
