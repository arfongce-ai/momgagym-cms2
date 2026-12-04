import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';

describe('휘틀 4~5장 측정·평가 방법 참고', () => {
  it('공식은 책 순서대로 5개', () => {
    expect(R.GAIT_WHITTLE_FORMULAS.map((x) => x.name)).toEqual(['보행주기(s)', '분당 걸음수(steps/min)', '속도(m/s)', '활보 길이(m)', '2와 60의 뜻']);
  });
  it('공식 검증: 20걸음 / 12초 / 14m 예', () => {
    const steps = 20, t = 12, d = 14;
    const cycle = (t * 2) / steps, cad = (steps * 60) / t, v = d / t;
    expect(cycle).toBeCloseTo(1.2, 5);
    expect(cad).toBe(100);
    expect(v * cycle).toBeCloseTo((v * 2 * 60) / cad, 5);
  });
  it('항목이 비어 있지 않고 AI 표기 없음', () => {
    for (const k of ['VISUAL', 'SETUP', 'VIDEO', 'VARIABLES', 'EQUIPMENT', 'CLINICAL']) expect(R[`GAIT_WHITTLE_${k}`].length, k).toBeGreaterThan(0);
    const txt = JSON.stringify([R.GAIT_WHITTLE_VISUAL, R.GAIT_WHITTLE_SETUP, R.GAIT_WHITTLE_VIDEO, R.GAIT_WHITTLE_VARIABLES, R.GAIT_WHITTLE_FORMULAS, R.GAIT_WHITTLE_EQUIPMENT, R.GAIT_WHITTLE_CLINICAL]);
    expect(/\bAI\b/.test(txt)).toBe(false);
  });
  it('카드 연결', () => {
    const src = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(src).toContain('data-testid="gait-whittle-method"');
    expect(src).toContain('GAIT_WHITTLE_EQUIPMENT.map');
  });
});

describe('휘틀 4·5장 사진 대조 반영', () => {
  it('표 4.1 관찰 방향 17항목', () => {
    expect(R.GAIT_WHITTLE_OBS_DIRECTION.length).toBe(17);
    expect(R.GAIT_WHITTLE_OBS_DIRECTION[0]).toEqual({ name: '체간의 외측 굽힘', dir: '옆' });
    expect(R.GAIT_WHITTLE_OBS_DIRECTION.at(-1)).toEqual({ name: '리듬 불균형', dir: '옆' });
  });
  it('보행로 길이·폭, MDP 상관 값이 책과 같다', () => {
    const txt = JSON.stringify([R.GAIT_WHITTLE_SETUP, R.GAIT_WHITTLE_CLINICAL]);
    for (const s of ['8m(26ft)', '12m(39ft)', '3m(10ft)', '4m(13ft)', '5~6m(16~20ft)', 'r²=0.927']) expect(txt).toContain(s);
  });
});
