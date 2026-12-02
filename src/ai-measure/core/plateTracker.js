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
function radiusHistogram(G, thr, cx, cy, rLo, rHi) {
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
    }
  }
  const sup = new Float32Array(raw.length);
  for (let r = Math.max(1, Math.floor(rLo)); r < raw.length - 1; r++) {
    sup[r] = (raw[r - 1] + raw[r] + raw[r + 1]) / (2 * Math.PI * r * 1.6);
  }
  return sup;
}

/**
 * 반지름 지지도에서 "가장 바깥의 뚜렷한 원"을 고른다.
 * 원판은 글자 링·허브 같은 안쪽 동심원이 더 진하게 잡힐 수 있어(검정 원판의 흰 글자),
 * 가장 센 값의 절반 이상인 봉우리 중 가장 큰 반지름 = 원판 바깥 테두리로 본다(거리 기준 450mm 가 여기에 걸림).
 */
export function pickOuterRadius(sup, rLo, rHi, minSup = 0.1) {
  let max = 0;
  for (let r = Math.ceil(rLo); r <= rHi && r < sup.length - 1; r++) if (sup[r] > max) max = sup[r];
  if (max < minSup) return null;
  for (let r = Math.min(Math.floor(rHi), sup.length - 2); r >= Math.ceil(rLo); r--) {
    const v = sup[r];
    if (v < max * 0.5 || v < minSup) continue;
    if (v >= sup[r - 1] && v >= sup[r + 1]) {
      // 포물선 보간으로 소수점 반지름
      const a = sup[r - 1], c = sup[r + 1], den = a - 2 * v + c;
      const off = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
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
    const small = detectCircles(half, hw, hh, { ...opts, _half: true, maxCandidates: (opts.maxCandidates ?? 4) + 2, minCoverage: (opts.minCoverage ?? 0.3) * 0.9, minPeak: (opts.minPeak ?? 0.09) * 0.8 });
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
  const rMin = Math.max(5, Math.round((opts.rMinFrac ?? 0.07) * short));
  const rMax = Math.max(rMin + 2, Math.round((opts.rMaxFrac ?? 0.48) * short));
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
  const ext = Math.max(rMaxR, opts.reRadius ? r0 * (opts.reRadiusHi ?? 1.25) : 0);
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
    if (!best || score > best.score) best = { cx, cy, r, score, peak: pv };
  }
  if (!best) return null;
  let r = best.r;
  if (opts.reRadius) {
    // 찾은 중심에서 반지름을 다시 잰다(바깥 테두리). 너무 벗어나면(±25%) 무시.
    const lo = r0 * (opts.reRadiusLo ?? 0.75), hi = r0 * (opts.reRadiusHi ?? 1.25);
    const sup = radiusHistogram(G, thr, best.cx, best.cy, lo, hi);
    const pk = pickOuterRadius(sup, lo, hi, 0.08);
    if (pk) r = pk.r;
  }
  const cov = circleCoverage(G, thr, best.cx, best.cy, r);
  return { cx: best.cx, cy: best.cy, r, rVote: best.r, cov, peak: best.score };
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

  const SIG_TOL = opts.signatureTolerance ?? 30;  // 링 밝기 지문이 이보다 크게 달라지면 다른 원으로 본다(0~255)
  const mkTrack = (c) => ({ sig: null, id: nextId++, cx: c.cx, cy: c.cy, r: c.r, cov: c.cov, vx: 0, vy: 0, minY: c.cy, maxY: c.cy, lost: 0, age: 0, rs: [c.r], hist: [] });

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
    update(g, w, h, ts) {
      W = w; H = h;
      const list = locked ? [locked] : tracks;
      for (const t of list) {
        // 직전 속도의 절반만 앞질러 본다(멈추는 순간 지나쳐 엉뚱한 곳으로 가는 것 방지), 한 번에 반지름의 35%까지
        let px = t.vx * 0.5, py = t.vy * 0.5;
        const step = Math.hypot(px, py), cap = t.r * 0.35;
        if (step > cap) { px *= cap / step; py *= cap / step; }
        const pred = { cx: t.cx + px, cy: t.cy + py, r: t.r };
        const settled = t.age >= 5;
        // 중심은 지금 반지름으로 찾고, 반지름은 넓게(0.7~1.45배) 다시 재서 "가장 바깥 테두리"의 중앙값으로 굳힌다.
        // (검정 원판은 흰 글자 링이 테두리보다 진하게 잡혀 반지름이 20% 작게 굳는 문제가 있었다)
        const res = refineCircle(g, w, h, pred, {
          search: Math.max(3, t.r * 0.45 + step * 0.5),
          radii: settled ? [0.97, 1, 1.03] : [0.92, 1, 1.08],
          reRadius: true, reRadiusLo: 0.7, reRadiusHi: 1.45,
        });
        if (!res || res.cov < MIN_COV) { t.lost += 1; t.vx *= 0.5; t.vy *= 0.5; continue; }
        const sig = ringSignature(g, w, h, res.cx, res.cy, t.r);
        if (t.sig && signatureDist(sig, t.sig) > SIG_TOL) { t.lost += 1; t.vx *= 0.5; t.vy *= 0.5; continue; }
        t.sig = t.sig ? t.sig.map((v, i) => (v == null || sig[i] == null ? (v ?? sig[i]) : v * 0.9 + sig[i] * 0.1)) : sig;
        const nvx = res.cx - t.cx, nvy = res.cy - t.cy;
        t.vx = t.vx * 0.5 + nvx * 0.5; t.vy = t.vy * 0.5 + nvy * 0.5;
        t.cx = res.cx; t.cy = res.cy; t.cov = res.cov; t.lost = 0; t.age += 1;
        t.rs.push(res.r); if (t.rs.length > 45) t.rs.shift();
        t.r = median(t.rs);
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
          .filter((t) => (t.maxY - t.minY) >= Math.max(t.r * LOCK_TRAVEL, h * 0.035) && t.lost === 0 && t.age >= 4 && t.r >= Math.min(w, h) * 0.06)
          .sort((a, b) => (b.maxY - b.minY) / b.r - (a.maxY - a.minY) / a.r)[0];
        if (mover) { locked = mover; tracks = [mover]; }
      } else if (locked.lost >= LOST_LIMIT * 3) {
        // 오래 놓치면 잠금을 풀고 다시 찾는다
        tracks = []; locked = null;
      }
      return api.current();
    },

    /** 현재 원판(정규화). locked=false 면 아직 움직임으로 확정 전(가장 그럴듯한 후보). */
    current() {
      const t = locked || [...tracks].filter((q) => q.lost === 0).sort((a, b) => (b.cov * b.r) - (a.cov * a.r))[0];
      if (!t || !W || !H) return null;
      return {
        x: t.cx / W, y: t.cy / H, r: t.r,
        diameterRatio: (2 * t.r) / H,      // 원판 지름 ÷ 영상 높이(거리 기준용)
        cov: t.cov, locked: !!locked && t === locked, lost: t.lost > 0,
        source: 'plate',
      };
    },
    isLocked() { return !!locked; },
    /** 잠긴 원판의 지난 위치(정규화, sinceTs 이후). 잠기기 전 따라가던 기록도 포함된다(첫 렙 앞부분을 잃지 않게). */
    history(sinceTs = -Infinity) { return locked ? locked.hist.filter((p) => p.ts >= sinceTs) : []; },
    /** 사용자가 원판을 눌러 고른 경우: 움직임 확인 없이 바로 잠근다. c = detectCircles 결과(px) */
    forceLock(c) {
      if (!c) return false;
      locked = mkTrack(c); locked.age = 5; tracks = [locked];
      return true;
    },
    hasCandidates() { return tracks.some((t) => t.lost === 0) || (!!locked && locked.lost === 0); },
    candidates() { return tracks.map((t) => ({ x: t.cx / (W || 1), y: t.cy / (H || 1), r: t.r, lost: t.lost })); },
    reset() { tracks = []; locked = null; },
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
 * 순수 함수(DOM 없음)라 테스트로 확인한다.
 */
export function createBarSourceSelector({ waitNoPlateMs = 2000, waitMaxMs = 6000 } = {}) {
  let src = null, start = 0, buf = [];
  return {
    begin(ts) { src = null; start = ts; buf = []; },
    source() { return src; },
    /**
     * @param {number} ts
     * @param {object} p
     *   plateLocked, plateBar(측정 좌표)/plateRaw(원본 좌표) — 이번 프레임에 원판을 찾았을 때만
     *   plateHistory(sinceTs) → [{x,y,ts}] 원본 좌표, toMeasure(raw) → 측정 좌표
     *   hasCandidates, wristBar/wristRaw — 손목(전신 인식될 때만)
     * @returns {{reset:boolean, points:Array<{bar:object, raw:object, ts:number}>, lost:boolean, waiting:boolean}}
     */
    step(ts, p = {}) {
      if (p.plateLocked && src !== 'plate') {
        src = 'plate'; buf = [];
        const hist = (p.plateHistory ? p.plateHistory(start) : []);
        const points = hist.map((h) => ({ bar: p.toMeasure ? p.toMeasure(h) : h, raw: h, ts: h.ts }));
        return { reset: true, points, lost: false, waiting: false };
      }
      if (src === 'plate') {
        return { reset: false, points: p.plateBar ? [{ bar: p.plateBar, raw: p.plateRaw, ts }] : [], lost: !p.plateBar, waiting: false };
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
