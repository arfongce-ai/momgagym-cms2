// [2026-12-02] 현장 영상 점검 반영: fps 표시, 거리 기준 보정, 탭 중복 방지, 슬리브 표시 배선
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createFpsMeter, fpsLevel } from '../ai-measure/core/fpsMeter';
import { buildReferenceScale, pointDistanceRatio, MIN_REFERENCE_RATIO } from '../ai-measure/core/calibration';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

describe('fpsMeter', () => {
  it('60fps 입력 → 약 60', () => {
    const m = createFpsMeter();
    for (let i = 0; i <= 120; i++) m.tick(i * (1000 / 60));
    expect(Math.round(m.fps())).toBeGreaterThanOrEqual(58);
  });
  it('등급', () => {
    expect(fpsLevel(60, 58)).toBe('good');
    expect(fpsLevel(30, 30)).toBe('warn');
    expect(fpsLevel(15, 15)).toBe('bad');
  });
});

describe('거리 기준 보정', () => {
  it('가로 거리에 화면비를 곱한다', () => {
    expect(pointDistanceRatio({ x: 0, y: 0 }, { x: 0.1, y: 0 }, 2)).toBeCloseTo(0.2, 5);
  });
  it('너무 가까운 두 점은 거부', () => {
    const p = [{ x: 0.5, y: 0.5 }, { x: 0.5 + MIN_REFERENCE_RATIO / 4, y: 0.5 }];
    expect(buildReferenceScale(p, 100, 1)).toBeNull();
  });
});

describe('화면 배선', () => {
  it('CameraStage 탭 중복(touch+click) 방지', () => {
    const s = read('../ai-measure/menus/CameraStage.jsx');
    expect(s).toMatch(/lastTouchRef/);
    expect(s).toMatch(/onClick=\{handleTap\}/);
  });
  it('VbtMeasure 바 위치 출처(원판/손목)·fps 저장', () => {
    const s = read('../ai-measure/menus/VbtMeasure.jsx');
    expect(s).toMatch(/usePlate/);
    expect(s).toMatch(/barSource: result\.barSource/);
    expect(s).toMatch(/captureFps/);
    expect(s).toMatch(/processedFps/);
  });
});
