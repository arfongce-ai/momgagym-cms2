// [2026-12-12 클린 영상] 링이 풀리지 않은(초록) 채 실제 바에서 1~1.8지름 떨어진 원에 굳어 몇 초씩 돌아오지 않았다.
//  손목이 거의 안 움직이면 "손목은 움직이는데 원은 정지" 규칙도 안 걸리고, 손목에서 1.8지름 안이라 "멀어짐" 규칙도 안 걸린다.
//  → 손목 쪽에 같은 크기·허브 있는 원판이 훨씬 가까이 있으면 그쪽으로 갈아탄다. (합성 그림 — 실제 영상 아님)
import { describe, it, expect } from 'vitest';
import { createPlateTracker } from '../ai-measure/core/plateTracker';

const W = 216, H = 288, R = 30;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function scene(plates, seed = 1) {
  const g = new Float32Array(W * H); const rand = rng(seed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = (y < H * 0.62 ? 170 : 60) + (rand() - 0.5) * 6;
  for (const p of plates) {
    for (let y = Math.max(0, Math.floor(p.cy - p.r - 1)); y <= Math.min(H - 1, p.cy + p.r + 1); y++) {
      for (let x = Math.max(0, Math.floor(p.cx - p.r - 1)); x <= Math.min(W - 1, p.cx + p.r + 1); x++) {
        const d = Math.hypot(x - p.cx, y - p.cy); if (d > p.r) continue;
        let v = 28;
        if (d > p.r * 0.65 && d < p.r * 0.85) { const a = Math.atan2(y - p.cy, x - p.cx) + (p.rot || 0); if (Math.sin(a * 9) > 0.1) v = 215; }
        if (d < p.r * 0.12) v = 200;
        g[y * W + x] = v;
      }
    }
  }
  return g;
}
const A = { cx: 100, cy: 200 };   // 잘못 굳는 원(랙·바닥 원판)
const B = { cx: 100, cy: 152 };   // 실제 바 원판 — 손목 바로 옆

describe('원판 링 갈아타기 — 손목 쪽에 더 가까운 같은 크기 원판 (2026-12-12)', () => {
  const feed = (tr, i, plates, wrist) => tr.update(scene(plates, 30 + i), W, H, i * 250, { anchors: [wrist], bodyPx: 200 });

  it('눌러 고른 원판이 어긋나 1.5지름 떨어져 있어도, 손목 쪽 원판으로 갈아탄다', () => {
    const tr = createPlateTracker();
    feed(tr, 0, [{ ...A, r: R, rot: 0 }, { ...B, r: R, rot: 0 }], { x: 102, y: 156 });   // 손목은 처음부터 B 쪽
    tr.forceLock({ cx: A.cx, cy: A.cy, r: R, cov: 0.8 });                               // 그런데 A 를 눌러 골랐다(또는 한 번 어긋났다)
    let c;
    for (let i = 1; i < 14; i++) c = feed(tr, i, [{ ...A, r: R, rot: 0 }, { ...B, r: R, rot: i * 0.2 }], { x: 102, y: 156 });
    expect(c).toBeTruthy();
    expect(Math.abs(c.y * H - B.cy)).toBeLessThan(6);
  });

  it('자동으로 잡은 원판이 손목에서 1.2~1.8지름 떨어진 채 굳어도 갈아탄다', () => {
    const tr = createPlateTracker();
    // A 가 훨씬 또렷하고(회전 글자) B 는 손목 바로 옆 — 처음엔 어느 쪽으로 잠겨도 결국 B 에 있어야 한다
    let c;
    for (let i = 0; i < 16; i++) c = feed(tr, i, [{ ...A, r: R, rot: 0 }, { ...B, r: R, rot: i * 0.25 }], { x: 102, y: 156 });
    expect(c).toBeTruthy();
    expect(Math.abs(c.y * H - B.cy)).toBeLessThan(6);
  });

  it('손목 바로 위 원판을 잘 따라가고 있으면 건드리지 않는다(위쪽에 다른 원판이 있어도)', () => {
    const tr = createPlateTracker();
    let c;
    for (let i = 0; i < 24; i++) {
      const y = 200 - i * 4;
      c = feed(tr, i, [{ cx: 100, cy: y, r: R, rot: i * 0.3 }, { cx: 100, cy: y - 80, r: R, rot: 0.5 }], { x: 101, y: y + 4 });
    }
    expect(Math.abs(c.y * H - (200 - 23 * 4))).toBeLessThan(5);
  });
});
