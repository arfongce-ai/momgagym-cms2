// [2026-12-02] 원판 자동 인식 → 거리 기준(450mm)·슬리브 자동 지정
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { findPlateDisc, createPlateDiscAccumulator, autoReferenceFromPlate } from '../ai-measure/core/plateDisc';

function img(w, h, shapes, bg = [60, 60, 60]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = bg[0]; d[i * 4 + 1] = bg[1]; d[i * 4 + 2] = bg[2]; d[i * 4 + 3] = 255; }
  for (const s of shapes) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot((x - s.cx) * (s.sx || 1), y - s.cy);
      if (r <= s.r && r >= (s.hole || 0)) { const p = (y * w + x) * 4; d[p] = s.c[0]; d[p + 1] = s.c[1]; d[p + 2] = s.c[2]; }
    }
  }
  return d;
}

describe('원판 자동 인식', () => {
  it('노랑 원판(가운데 구멍) 지름·중심', () => {
    const W = 160, H = 90;
    const d = findPlateDisc(img(W, H, [{ cx: 100, cy: 45, r: 30, hole: 6, c: [242, 194, 0] }]), W, H);
    expect(d).not.toBeNull();
    expect(d.tag).toBe('yellow');
    expect(d.diameterRatio).toBeCloseTo(61 / 90, 1);
    expect(Math.abs(d.cx * W - 100)).toBeLessThan(1.5);
    expect(Math.abs(d.cy * H - 45)).toBeLessThan(1.5);
  });
  it('원판이 없거나 화면 가장자리에 걸치면 null', () => {
    const W = 160, H = 90;
    expect(findPlateDisc(img(W, H, []), W, H)).toBeNull();
    expect(findPlateDisc(img(W, H, [{ cx: 150, cy: 45, r: 30, c: [242, 194, 0] }]), W, H)).toBeNull();
  });
  it('검정 원판은 자동 인식 안 함', () => {
    const W = 160, H = 90;
    expect(findPlateDisc(img(W, H, [{ cx: 80, cy: 45, r: 30, c: [20, 20, 20] }]), W, H)).toBeNull();
  });
  it('가늘고 긴 색 물체(원판 아님)는 거부', () => {
    const W = 160, H = 90;
    expect(findPlateDisc(img(W, H, [{ cx: 80, cy: 45, r: 30, sx: 0.2, c: [242, 194, 0] }]), W, H)).toBeNull();
  });
  it('안정 누적 후에만 확정, 450mm 환산', () => {
    const acc = createPlateDiscAccumulator();
    let st = null;
    for (let i = 0; i < 5; i++) st = acc.push({ diameterRatio: 0.4, cx: 0.7, cy: 0.5, tag: 'blue' });
    expect(st).toBeNull();
    st = acc.push({ diameterRatio: 0.402, cx: 0.7, cy: 0.5, tag: 'blue' });
    expect(st.diameterRatio).toBeCloseTo(0.4, 2);
    expect(autoReferenceFromPlate(0.4).cmPerRatio).toBeCloseTo(112.5, 1);
  });
  it('키 환산과 35% 넘게 다르면 자동 기준 거부', () => {
    expect(autoReferenceFromPlate(0.4, { bodyCmPerRatio: 112 })).not.toBeNull();
    expect(autoReferenceFromPlate(0.4, { bodyCmPerRatio: 250 })).toBeNull();
  });
  it('VbtMeasure 배선: 원판 추적 자동 기준, 직접 지정은 우선(색 덩어리 슬리브 자동 지정은 2026-12-02 밤 제거)', () => {
    const s = fs.readFileSync(new URL('../ai-measure/menus/VbtMeasure.jsx', import.meta.url), 'utf8');
    expect(s).toMatch(/autoReferenceFromPlate/);
    expect(s).toMatch(/!cur \|\| cur\.auto/);
    expect(s).toMatch(/autoReferenceFromPlate\(ratioRot, \{ tag: 'track' \}\)/);
    expect(s).not.toMatch(/scanPlateDisc/);
  });
});

describe('검정(5kg) 원판·1RM 적용', () => {
  const dark = (cx, cy, r) => { const W = 160, H = 90; return { W, H, d: img(W, H, [{ cx, cy, r, hole: 5, c: [22, 22, 22] }], [150, 150, 150]) }; };
  it('손목 근처 검정 원판은 인식, 먼 곳이면 거부', () => {
    const { W, H, d } = dark(100, 45, 26);
    const near = findPlateDisc(d, W, H, { allowDark: true, hint: { x: 0.55, y: 0.5, aspect: 16 / 9, maxDist: 0.35 } });
    expect(near?.tag).toBe('black');
    expect(near.diameterRatio).toBeCloseTo(53 / 90, 1);
    const far = findPlateDisc(d, W, H, { allowDark: true, hint: { x: 0.05, y: 0.05, aspect: 16 / 9, maxDist: 0.35 } });
    expect(far).toBeNull();
  });
  it('hint 없으면 검정은 시도하지 않음', () => {
    const { W, H, d } = dark(100, 45, 26);
    expect(findPlateDisc(d, W, H)).toBeNull();
  });
  it('검정 자동 기준은 키 환산과 25% 넘게 다르면 거부', () => {
    expect(autoReferenceFromPlate(0.4, { bodyCmPerRatio: 160, tag: 'black' })).toBeNull();
    expect(autoReferenceFromPlate(0.4, { bodyCmPerRatio: 160, tag: 'yellow' })).not.toBeNull();
  });
  it('1RM 화면: 원판 자동 기준 우선(2026-12-02 밤 원판 원형 추적으로 교체), 탭 색 추적은 쓰지 않음', () => {
    const s = fs.readFileSync(new URL('../ai-measure/menus/OneRMEstimate.jsx', import.meta.url), 'utf8');
    expect(s).toMatch(/createPlateTracker/);
    expect(s).not.toMatch(/scanPlateDisc/);
    expect(s).toMatch(/plateScaleRef\.current/);
    expect(s).not.toContain('cap.update(');
  });
});
