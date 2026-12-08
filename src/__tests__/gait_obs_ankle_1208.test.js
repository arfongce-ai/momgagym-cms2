import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';
import { muscleById } from '../ai-measure/core/muscleAtlas';

describe('관찰 보행분석 5.1 족관절 참고 데이터', () => {
  it('12가지 비정상 운동', () => {
    expect(R.GAIT_OBSA_LIST).toHaveLength(12);
  });
  it('단계별·원인 데이터 존재', () => {
    expect(R.GAIT_OBSA_PF_PHASES.length).toBeGreaterThanOrEqual(6);
    expect(R.GAIT_OBSA_PF_CAUSES.length).toBeGreaterThanOrEqual(6);
    expect(R.GAIT_OBSA_HINTS.length).toBeGreaterThanOrEqual(3);
  });
  it('p.140~147 추가 데이터', () => {
    expect(R.GAIT_OBSA_DF2.length).toBeGreaterThanOrEqual(4);
    expect(R.GAIT_OBSA_DF_CAUSES.length).toBeGreaterThanOrEqual(4);
    expect(R.GAIT_OBSA_SUP_PRO).toHaveLength(2);
    expect(R.GAIT_OBSA_MISC).toHaveLength(4);
    expect(R.GAIT_OBSA_TOES).toHaveLength(4);
    expect(R.GAIT_OBSA_KNEE_PRE.length).toBe(3);
  });
  it('도감 번호 유효', () => {
    R.GAIT_OBSA_ATLAS.forEach((g) => g.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy()));
  });
  it('AI 표기 없음', () => {
    const t = JSON.stringify(Object.entries(R).filter(([k]) => k.startsWith('GAIT_OBSA_')));
    expect(/\bAI\b/.test(t)).toBe(false);
  });
  it('카드에 섹션 존재', () => {
    const s = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(s).toContain('data-testid="gait-obs-ankle"');
  });
});
