// [2026-12-02 밤] 원판 원형 추적기 — 합성 그림(더미)으로 확인. 회원 영상은 쓰지 않는다.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import {
  detectCircles, refineCircle, createPlateTracker, createBarSourceSelector, ringSignature, pickOuterRadius,
} from '../ai-measure/core/plateTracker';

const W = 216, H = 288;

// 결정적 의사난수(테스트 재현성)
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** 배경(밝은 벽 + 어두운 바닥 + 랙 기둥 같은 세로 막대) 위에 원판들을 그린 흑백 그림 */
function scene(plates, { seed = 1, noise = 6 } = {}) {
  const g = new Float32Array(W * H);
  const rand = rng(seed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = y < H * 0.62 ? 170 : 60;                    // 벽 / 바닥
    if (x > 18 && x < 30) v = 35;                         // 랙 기둥(어두운 세로 막대)
    if (x > 150 && x < 158 && y < H * 0.62) v = 45;
    g[y * W + x] = v + (rand() - 0.5) * noise;
  }
  for (const p of plates) {
    for (let y = Math.max(0, Math.floor(p.cy - p.r - 1)); y <= Math.min(H - 1, p.cy + p.r + 1); y++) {
      for (let x = Math.max(0, Math.floor(p.cx - p.r - 1)); x <= Math.min(W - 1, p.cx + p.r + 1); x++) {
        const d = Math.hypot(x - p.cx, y - p.cy);
        if (d > p.r) continue;
        let v = p.body;
        // 흰 글자 링(0.65~0.85r) — 글자처럼 끊어진 조각
        if (p.letters && d > p.r * 0.65 && d < p.r * 0.85) {
          const a = Math.atan2(y - p.cy, x - p.cx) + (p.rot || 0);
          if (Math.sin(a * 9) > 0.1) v = 215;
        }
        if (d < p.r * 0.12) v = 200;                       // 허브(슬리브 끝)
        g[y * W + x] = v;
      }
    }
  }
  return g;
}

const blackPlate = (cx, cy, extra = {}) => ({ cx, cy, r: 36, body: 28, letters: true, ...extra });
const storagePlate = (cx, cy) => ({ cx, cy, r: 30, body: 205, letters: false }); // 랙에 세워 둔 밝은 색 원판(안 움직임)

describe('원 검출', () => {
  it('검정 원판(흰 글자 링)도 찾고, 반지름은 글자 링이 아니라 바깥 테두리(±6%)', () => {
    const g = scene([blackPlate(80, 90)]);
    const c = detectCircles(g, W, H);
    const hit = c.find((q) => Math.hypot(q.cx - 80, q.cy - 90) < 5);
    expect(hit).toBeTruthy();
    expect(Math.abs(hit.r - 36) / 36).toBeLessThan(0.06);
  });
  it('반지름 지지도에서 가장 바깥의 뚜렷한 봉우리를 고른다', () => {
    const sup = new Float32Array(60);
    sup[24] = 0.5; sup[23] = 0.3; sup[25] = 0.3;   // 안쪽 링(더 진함)
    sup[36] = 0.3; sup[35] = 0.2; sup[37] = 0.2;   // 바깥 테두리(절반 이상)
    sup[50] = 0.1;                                  // 약한 잡음
    expect(Math.round(pickOuterRadius(sup, 10, 55).r)).toBe(36);
  });
  it('프레임별 재추정: 조금 움직인 원판을 소수점 위치로 다시 찾는다', () => {
    const g = scene([blackPlate(81.5, 97.25)]);
    const r = refineCircle(g, W, H, { cx: 80, cy: 90, r: 36 }, { search: 20, reRadius: true, reRadiusLo: 0.7, reRadiusHi: 1.45 });
    expect(Math.abs(r.cx - 81.5)).toBeLessThan(1.2);
    expect(Math.abs(r.cy - 97.25)).toBeLessThan(1.2);
  });
});

describe('추적·잠금', () => {
  // 바벨 원판이 위아래로 움직이고(벤치 1렙), 랙의 원판은 가만히 있다
  const frames = [];
  for (let i = 0; i <= 60; i++) {
    const y = 90 + 45 * (1 - Math.cos((i / 30) * Math.PI)) / 2;   // 90 → 135 → 90
    frames.push({ y, g: scene([blackPlate(85, y, { rot: i * 0.01 }), storagePlate(180, 200)], { seed: i + 3 }) });
  }
  it('움직이는 원판만 잠그고(랙 원판은 탈락), 위치를 따라간다', () => {
    const tr = createPlateTracker();
    let lockedAt = -1;
    const errs = [];
    frames.forEach((f, i) => {
      if (!tr.isLocked() && i % 2 === 0) tr.scan(f.g, W, H);
      const c = tr.update(f.g, W, H, i * 33);
      if (c?.locked && lockedAt < 0) lockedAt = i;
      if (c?.locked) errs.push(Math.abs(c.y * H - f.y));
    });
    expect(lockedAt).toBeGreaterThan(0);
    expect(lockedAt).toBeLessThan(20);
    const cur = tr.current();
    expect(Math.abs(cur.x * W - 85)).toBeLessThan(3);           // 랙 원판(180,200)이 아님
    expect(Math.max(...errs)).toBeLessThan(3);                  // 1px ≈ 0.6cm
    expect(Math.abs(cur.r - 36) / 36).toBeLessThan(0.06);       // 거리 기준(450mm)이 바깥 테두리에 걸림
    // 잠기기 전 기록도 남아 있어 첫 렙 앞부분을 잃지 않는다
    expect(tr.history(0)[0].ts).toBeLessThan(lockedAt * 33);
  });
  it('가만히 있는 원판만 있으면 잠그지 않는다', () => {
    const tr = createPlateTracker();
    for (let i = 0; i < 30; i++) {
      const g = scene([storagePlate(100, 100)], { seed: i + 50 });
      if (i % 2 === 0) tr.scan(g, W, H);
      tr.update(g, W, H, i * 33);
    }
    expect(tr.isLocked()).toBe(false);
    expect(tr.current()).toBeTruthy();    // 후보로는 보인다(흰 점선 고리)
  });
  it('눌러서 고르면 움직임 확인 없이 바로 잠긴다', () => {
    const tr = createPlateTracker();
    const g = scene([blackPlate(85, 90)]);
    const c = detectCircles(g, W, H)[0];
    expect(tr.forceLock(c)).toBe(true);
    expect(tr.update(g, W, H, 0).locked).toBe(true);
  });
  it('링 밝기 지문은 원판이 돌아가도 거의 같다', () => {
    const a = ringSignature(scene([blackPlate(85, 90, { rot: 0 })]), W, H, 85, 90, 36);
    const b = ringSignature(scene([blackPlate(85, 90, { rot: 0.4 })]), W, H, 85, 90, 36);
    a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(25));
  });
});

describe('바 위치 출처 선택(한 세트 안에서 섞지 않음)', () => {
  const toMeasure = (p) => ({ x: p.x, y: p.y });
  it('원판이 확정되면 녹화 시작 이후 원판 기록을 처음부터 다시 넣는다(reset + 재생)', () => {
    const sel = createBarSourceSelector();
    sel.begin(1000);
    expect(sel.step(1033, { hasCandidates: true, wristBar: { x: 0.5, y: 0.5 }, wristRaw: { x: 0.5, y: 0.5 } }).waiting).toBe(true);
    const hist = [{ x: 0.4, y: 0.3, ts: 900 }, { x: 0.4, y: 0.32, ts: 1033 }, { x: 0.4, y: 0.35, ts: 1066 }];
    const r = sel.step(1066, { plateLocked: true, plateHistory: (since) => hist.filter((h) => h.ts >= since), toMeasure, hasCandidates: true });
    expect(r.reset).toBe(true);
    expect(r.points.map((p) => p.ts)).toEqual([1033, 1066]);   // 녹화 시작(1000) 전 기록은 제외
    expect(sel.source()).toBe('plate');
    expect(sel.step(1100, { plateLocked: true, plateBar: { x: 0.4, y: 0.36 }, plateRaw: { x: 0.4, y: 0.36 } }).points).toHaveLength(1);
    expect(sel.step(1133, { plateLocked: true, plateBar: null, wristBar: { x: 0.5, y: 0.5 } }).lost).toBe(true); // 원판을 놓친 프레임에 손목을 섞지 않음
  });
  it('원판 후보가 없으면 2초 뒤 손목으로(모아 둔 손목 기록 재생)', () => {
    const sel = createBarSourceSelector();
    sel.begin(0);
    for (let t = 33; t < 2000; t += 33) expect(sel.step(t, { hasCandidates: false, wristBar: { x: 0.5, y: 0.5 + t / 1e5 }, wristRaw: { x: 0.5, y: 0.5 } }).waiting).toBe(true);
    const r = sel.step(2010, { hasCandidates: false, wristBar: { x: 0.5, y: 0.52 }, wristRaw: { x: 0.5, y: 0.52 } });
    expect(r.reset).toBe(true);
    expect(r.points.length).toBeGreaterThan(50);
    expect(sel.source()).toBe('wrist');
  });
  it('후보는 있지만 6초가 지나도 확정이 안 되면 손목, 그 뒤 원판이 확정되면 원판으로 바꿔 다시 계산', () => {
    const sel = createBarSourceSelector();
    sel.begin(0);
    let r;
    for (let t = 33; t <= 6033; t += 33) r = sel.step(t, { hasCandidates: true, wristBar: { x: 0.5, y: 0.5 }, wristRaw: { x: 0.5, y: 0.5 } });
    expect(sel.source()).toBe('wrist');
    r = sel.step(7000, { plateLocked: true, plateHistory: () => [{ x: 0.4, y: 0.3, ts: 6900 }], toMeasure });
    expect(r.reset).toBe(true);
    expect(sel.source()).toBe('plate');
  });
});

describe('VbtMeasure 배선', () => {
  const src = fs.readFileSync('src/ai-measure/menus/VbtMeasure.jsx', 'utf8');
  it('매 프레임 축소 흑백 1장으로 원판 추적(원본 해상도 색 추적 제거 — 처리 7~8fps 원인)', () => {
    expect(src).toContain('grabGrayFrame(_video, grayRef.current, PLATE_FRAME_PX)');
    expect(src).not.toContain('createMultiTracker');
    expect(src).not.toContain('scanPlateDisc');
  });
  it('세트 시작 때 출처 선택을 초기화하고 결과에 출처를 남긴다', () => {
    expect(src).toContain('barSelRef.current.begin(performance.now())');
    expect(src).toContain("barSource: barSelRef.current.source()");
  });
});
