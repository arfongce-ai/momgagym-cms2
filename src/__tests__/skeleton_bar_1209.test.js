import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createPlateTracker, plateHintFromPose } from '../ai-measure/core/plateTracker';
import { holdLowVisibility } from '../ai-measure/core/smoothing';

// [2026-12-09] 8번 스켈레톤/원판 고리 어긋남 · 바 궤적 · 18번 스켈레톤 끊김 수정
const read = (p) => fs.readFileSync(p, 'utf8');

describe('측정 화면 캔버스 크기 = 영상 크기(오버레이 어긋남 방지)', () => {
  for (const [name, file, vid] of [
    ['VBT', 'src/ai-measure/menus/VbtMeasure.jsx', '_video'],
    ['1RM', 'src/ai-measure/menus/OneRMEstimate.jsx', '_video'],
    ['리프팅', 'src/ai-measure/menus/LiftingMeasure.jsx', 'video'],
  ]) {
    it(`${name}: 프레임마다 canvas 를 영상 크기에 맞춘다`, () => {
      const s = read(file);
      expect(s).toContain(`canvas.width !== ${vid}.videoWidth`);
      expect(s).toContain(`canvas.width = ${vid}.videoWidth; canvas.height = ${vid}.videoHeight;`);
    });
  }
});

describe('원판 크기 범위', () => {
  it('사람 키(코~발목)의 0.12~0.30배만 원판으로 본다(랙·배경의 큰 원 제외)', () => {
    const tr = createPlateTracker();
    tr.update(new Float32Array(216 * 288), 216, 288, 0, { anchors: [{ x: 100, y: 150 }], bodyPx: 120 });
    const { rMin, rMax } = tr.radiusRange();
    expect(rMin).toBeCloseTo(14.4, 1);
    expect(rMax).toBeCloseTo(36, 1);
  });
  it('사람이 안 잡히면 화면 짧은 변 기준 기본 범위', () => {
    const tr = createPlateTracker();
    tr.update(new Float32Array(216 * 288), 216, 288, 0, { anchors: [], bodyPx: 0 });
    const { rMin, rMax } = tr.radiusRange();
    expect(rMin).toBeCloseTo(216 * 0.06, 1);
    expect(rMax).toBeCloseTo(216 * 0.5, 1);
  });
  it('힌트: 손목 중점과 코~발목 길이', () => {
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
    lms[0] = { x: 0.5, y: 0.2, visibility: 1 }; lms[27] = lms[28] = { x: 0.5, y: 0.8, visibility: 1 };
    const h = plateHintFromPose(lms, 200, 300);
    expect(h.bodyPx).toBeCloseTo(180, 0);
  });
});

describe('원판 추적기 — 손목을 따라 안 움직이는 가짜 잠금 해제', () => {
  it('배선: 손목 이동량 대비 원 이동량 검사 + 금지 위치', () => {
    const s = read('src/ai-measure/core/plateTracker.js');
    expect(s).toContain('pn < wn * 0.3');
    expect(s).toContain('banned.push(');
    expect(s).toContain('.find((c) => !isBanned(c, ts))');
    expect(s).toContain('banned = [];');
  });
});

describe('관절별 잠깐 보존(18번 스켈레톤 깜빡임 완화)', () => {
  const mk = (vis) => Array.from({ length: 3 }, (_, i) => ({ x: 0.1 * (i + 1), y: 0.2, visibility: vis[i] }));
  it('신뢰도가 잠깐 떨어진 관절은 마지막 좋은 위치를 유지한다', () => {
    const mem = {};
    holdLowVisibility(mk([1, 1, 1]), mem, 0);
    const out = holdLowVisibility(mk([1, 0.1, 1]).map((p, i) => (i === 1 ? { ...p, x: 0.9 } : p)), mem, 300);
    expect(out[1].x).toBeCloseTo(0.2);          // 직전 좋은 위치
    expect(out[1].visibility).toBeGreaterThanOrEqual(0.35);
    expect(out[0].x).toBeCloseTo(0.1);
  });
  it('0.7초 넘게 안 보이면 정직하게 숨긴다(낮은 신뢰도 그대로)', () => {
    const mem = {};
    holdLowVisibility(mk([1, 1, 1]), mem, 0);
    const out = holdLowVisibility(mk([1, 0.1, 1]), mem, 900);
    expect(out[1].visibility).toBeCloseTo(0.1);
  });
  it('처음부터 안 보인 관절은 만들어 내지 않고, 입력 배열은 바꾸지 않는다', () => {
    const mem = {};
    const input = mk([1, 0.1, 1]);
    const out = holdLowVisibility(input, mem, 0);
    expect(out[1].visibility).toBeCloseTo(0.1);
    expect(input[1].visibility).toBeCloseTo(0.1);
  });
  it('18번 배선: 새 프레임만 검출 + 보존 적용', () => {
    const s = read('src/ai-measure/menus/RecordMeasure.jsx');
    expect(s).toContain('detectPoseThisFrame(video, poseDetectTsRef, poseGateRef)');
    expect(s).toContain('holdLowVisibility(smootherRef.current(landmarks), holdMemRef.current, performance.now())');
  });
});
