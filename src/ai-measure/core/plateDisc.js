// ai-measure/core/plateDisc.js
// 원판(올림픽 지름 450mm) 자동 인식 → 거리 기준 + 슬리브(봉 끝) 위치 자동 지정.
// 사용자가 원판 지름 두 점·슬리브를 누르지 않아도 되게 하는 게 목적. 색 원판(빨강·파랑·노랑·초록)만 자동,
// 검정(5kg)·가려진 경우는 못 찾고(null) 기존 키 환산/수동 보정으로 이어진다.
import { classifyPixel, PLATE_CALIBRATION_DIAMETER_CM } from './plates';

const PLATE_TAGS = new Set(['red', 'blue', 'yellow', 'green']);

/**
 * RGBA 이미지(축소본)에서 가장 큰 "원판 색 덩어리"를 찾아 원판 지름·중심을 구한다.
 * @param {Uint8ClampedArray} data  RGBA
 * @param {number} w @param {number} h  축소 이미지 크기
 * @param {{minAreaFrac?:number}} opt
 * @returns {{cx:number, cy:number, diameterPx:number, diameterRatio:number, tag:string, fill:number, score:number}|null}
 *   cx,cy,diameterRatio 는 0~1(프레임 높이=1 단위가 아니라 diameterRatio = 지름픽셀/h). 호출부에서 회전·화면비 환산.
 */
export function findPlateDisc(data, w, h, { minAreaFrac = 0.004 } = {}) {
  if (!data || !w || !h) return null;
  const n = w * h;
  const tags = new Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const t = classifyPixel(data[p], data[p + 1], data[p + 2]);
    tags[i] = t && PLATE_TAGS.has(t) ? t : null;
  }
  const seen = new Uint8Array(n);
  let best = null;
  const stack = [];
  for (let start = 0; start < n; start++) {
    if (!tags[start] || seen[start]) continue;
    const tag = tags[start];
    let area = 0, minX = w, maxX = 0, minY = h, maxY = 0, sx = 0, sy = 0, touch = false;
    stack.length = 0; stack.push(start); seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w, y = (i / w) | 0;
      area++; sx += x; sy += y;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touch = true;
      for (let k = 0; k < 4; k++) {
        const nx = k === 0 ? x - 1 : k === 1 ? x + 1 : x, ny = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (seen[j] || tags[j] !== tag) continue;
        seen[j] = 1; stack.push(j);
      }
    }
    if (touch || area < n * minAreaFrac) continue;
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    const ar = Math.min(bw, bh) / Math.max(bw, bh);   // 원판이면 1에 가까움(옆으로 기울면 낮아짐)
    const fill = area / (bw * bh);                    // 꽉 찬 원 0.785, 가운데 구멍·가림 있으면 낮음
    if (ar < 0.55 || fill < 0.30 || fill > 0.92) continue;
    const score = ar * 0.5 + Math.min(fill / 0.785, 1) * 0.3 + Math.min(area / (n * 0.05), 1) * 0.2;
    if (!best || score > best.score) {
      const diameterPx = Math.max(bw, bh);
      best = { cx: (minX + bw / 2) / w, cy: (minY + bh / 2) / h, diameterPx, diameterRatio: diameterPx / h, tag, fill, ar, score };
    }
  }
  return best;
}

/**
 * 연속 감지를 모아 안정적인 지름 비율을 만든다. 같은 값(±6%)이 minCount 번 이상 모이면 확정.
 */
export function createPlateDiscAccumulator({ minCount = 6, tolerance = 0.06, keep = 24 } = {}) {
  let samples = [];
  return {
    push(d) {
      if (!d) return this.state();
      samples.push(d);
      if (samples.length > keep) samples.shift();
      return this.state();
    },
    state() {
      if (samples.length < minCount) return null;
      const ratios = samples.map((s) => s.diameterRatio).sort((a, b) => a - b);
      const med = ratios[Math.floor(ratios.length / 2)];
      const good = samples.filter((s) => Math.abs(s.diameterRatio - med) / med <= tolerance);
      if (good.length < minCount) return null;
      const cxs = good.map((s) => s.cx).sort((a, b) => a - b);
      const cys = good.map((s) => s.cy).sort((a, b) => a - b);
      return { diameterRatio: med, cx: cxs[cxs.length >> 1], cy: cys[cys.length >> 1], tag: good[good.length - 1].tag, count: good.length };
    },
    reset() { samples = []; },
  };
}

/** 확정된 원판 지름(프레임 높이=1 단위) → 거리 기준 스케일. 키 환산과 35% 넘게 다르면 거부(null). */
export function autoReferenceFromPlate(diameterRatio, { bodyCmPerRatio = null, maxDisagree = 0.35 } = {}) {
  const r = Number(diameterRatio);
  if (!(r > 0.03)) return null;
  const cmPerRatio = PLATE_CALIBRATION_DIAMETER_CM / r;
  if (bodyCmPerRatio > 0 && Math.abs(cmPerRatio - bodyCmPerRatio) / bodyCmPerRatio > maxDisagree) return null;
  return { source: 'reference', auto: true, knownLengthCm: PLATE_CALIBRATION_DIAMETER_CM, referenceRatio: Math.round(r * 10000) / 10000, cmPerRatio };
}
