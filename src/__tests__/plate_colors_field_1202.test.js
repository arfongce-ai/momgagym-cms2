// [2026-12-02] 현장 원판(Podium) 사진에서 실측한 색으로 인식 규칙 검증 — 색 인식 안 됨 문제
import { describe, it, expect } from 'vitest';
import { classifyPixel } from '../ai-measure/core/plates';

// HSV(도, 0~1, 0~1) → RGB
function hsv(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

describe('현장 원판 실측 색', () => {
  it('10kg 초록(색상 110°, 채도 0.44, 명도 0.45)', () => {
    expect(classifyPixel(...hsv(110, 0.44, 0.45))).toBe('green');
  });
  it('15kg 노랑 — 황금색(색상 34°, 채도 0.71, 명도 0.63)도 노랑', () => {
    expect(classifyPixel(...hsv(34, 0.71, 0.63))).toBe('yellow');
    expect(classifyPixel(...hsv(36, 0.8, 0.55))).toBe('yellow');
  });
  it('20kg 파랑 — 짙은 남색(색상 226°, 채도 0.14~0.28, 명도 0.24~0.48)도 파랑', () => {
    expect(classifyPixel(...hsv(226, 0.21, 0.35))).toBe('blue');
    expect(classifyPixel(...hsv(226, 0.28, 0.48))).toBe('blue');
    expect(classifyPixel(...hsv(226, 0.16, 0.30))).toBe('blue');
  });
  it('밝고 푸르스름한 회색(벽·천장)은 파랑으로 오인하지 않는다', () => {
    expect(classifyPixel(...hsv(215, 0.15, 0.70))).not.toBe('blue');
  });
  it('기존 선명한 IWF 색은 그대로', () => {
    expect(classifyPixel(11, 97, 164)).toBe('blue');
    expect(classifyPixel(242, 194, 0)).toBe('yellow');
  });
  it('검정(5kg)은 자동 인식하지 않는다(바닥·랙과 구분 불가 → 수동 추가)', () => {
    expect(classifyPixel(...hsv(20, 0.15, 0.13))).toBeNull();
  });
});
