// ai-measure/core/frontPerson.js
// 화면에 여러 명이 잡힐 때 "맨 앞(카메라에 가장 가까운) 1명"만 측정 대상으로 고른다.
//  · 가까운 사람 = 화면에서 몸이 가장 크게 보이는 사람(보이는 관절 박스의 대각선 길이)
//  · 한 번 고른 사람은 프레임마다 바뀌지 않게 유지(sticky): 이전 위치에 가장 가까운 사람이 있고,
//    다른 사람이 그보다 STICKY_SWITCH_RATIO 배 넘게 크지 않으면 계속 그 사람.
//  · 한 명뿐이면 그대로 반환(기존 동작과 동일).
export const FRONT_PERSON_MAX_POSES = 3;
const STICKY_SWITCH_RATIO = 1.3;
const STICKY_MAX_DIST = 0.25;   // 이전 중심에서 이 거리(프레임 높이 기준) 안이면 같은 사람
const FORGET_AFTER_MISSES = 30;
const MIN_VIS = 0.3;

/** 보이는 관절들의 박스 대각선(프레임 높이=1 단위, 가로는 화면비 보정). 관절이 너무 적으면 0. */
export function personSize(lm, aspect = 1) {
  if (!Array.isArray(lm)) return 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, n = 0;
  for (const p of lm) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (p.visibility != null && p.visibility < MIN_VIS) continue;
    n += 1;
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  if (n < 6) return 0;
  return Math.hypot((maxX - minX) * (aspect || 1), maxY - minY);
}

function centerOf(lm, aspect = 1) {
  let sx = 0, sy = 0, n = 0;
  for (const p of lm) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    if (p.visibility != null && p.visibility < MIN_VIS) continue;
    sx += p.x; sy += p.y; n += 1;
  }
  return n ? { x: sx / n, y: sy / n } : null;
}

export function createFrontPersonPicker() {
  let prev = null;   // {x,y,size}
  let misses = 0;
  return {
    /** @param {Array<Array>} list MediaPipe result.landmarks (사람별 33점 배열 목록) @returns 선택된 사람의 landmarks 또는 null */
    pick(list, aspect = 1) {
      if (!Array.isArray(list) || !list.length) {
        misses += 1;
        if (misses > FORGET_AFTER_MISSES) prev = null;
        return null;
      }
      misses = 0;
      if (list.length === 1) {
        const c = centerOf(list[0], aspect);
        prev = c ? { ...c, size: personSize(list[0], aspect) } : prev;
        return list[0];
      }
      const cands = list.map((lm) => ({ lm, size: personSize(lm, aspect), c: centerOf(lm, aspect) }));
      let best = cands.reduce((a, b) => (b.size > a.size ? b : a), cands[0]);
      if (prev) {
        // 이전에 고른 사람(이전 중심에 가장 가까운 후보)
        let same = null, sd = Infinity;
        for (const cd of cands) {
          if (!cd.c) continue;
          const d = Math.hypot((cd.c.x - prev.x) * (aspect || 1), cd.c.y - prev.y);
          if (d < sd) { sd = d; same = cd; }
        }
        if (same && sd <= STICKY_MAX_DIST && best.size <= same.size * STICKY_SWITCH_RATIO) best = same;
      }
      if (best.c) prev = { ...best.c, size: best.size };
      return best.lm;
    },
    reset() { prev = null; misses = 0; },
  };
}
