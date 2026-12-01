// [2026-12-01] 누운 자세(벤치) 키 환산 — 더미 좌표만 사용
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { bodyLengthRatio, personHeightRatio } from '../ai-measure/core/barbell';
import { LM } from '../ai-measure/core/geometry';

const lying = () => {
  const lms = [];
  lms[LM.NOSE] = { x: 0.15, y: 0.6 };
  lms[LM.LEFT_ANKLE] = { x: 0.85, y: 0.65 };
  lms[LM.RIGHT_ANKLE] = { x: 0.85, y: 0.66 };
  return lms;
};

describe('bodyLengthRatio (누운 자세)', () => {
  it('세로 차이만 쓰는 신장 비율은 누우면 거의 0 → 길이 비율은 가로 길이를 반영', () => {
    const lms = lying();
    expect(personHeightRatio(lms)).toBeLessThan(0.07);
    const r = bodyLengthRatio(lms, 0.75);
    expect(r).toBeGreaterThan(0.5);
    expect(r).toBeLessThan(0.6);
  });
  it('코/발목 없으면 null', () => {
    expect(bodyLengthRatio([], 1)).toBeNull();
  });
});

describe('VbtMeasure 누운 자세 환산', () => {
  const src = readFileSync('src/ai-measure/menus/VbtMeasure.jsx', 'utf8');
  it('벤치는 코~발목 길이로 키 환산', () => {
    expect(src).toContain("exerciseTypeRef.current === 'bench_press'");
    expect(src).toContain('bodyLengthRatio');
  });
});
