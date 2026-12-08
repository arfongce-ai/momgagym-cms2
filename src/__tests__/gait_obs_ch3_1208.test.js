import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';

describe('관찰 보행분석 3장 참고 데이터', () => {
  it('힌트 18개, 번호 연속', () => {
    expect(R.GAIT_OBSC3_HINTS).toHaveLength(18);
    R.GAIT_OBSC3_HINTS.forEach((h, i) => { expect(h.no).toBe(i + 1); expect(h.body.length).toBeGreaterThan(10); });
  });
  it('3단계·원인 5범주·흐름 8단계', () => {
    expect(R.GAIT_OBSC3_STEPS).toHaveLength(3);
    expect(R.GAIT_OBSC3_CAUSES).toHaveLength(5);
    expect(R.GAIT_OBSC3_FLOW).toHaveLength(8);
  });
  it('AI 표기 없음', () => {
    const t = JSON.stringify(Object.entries(R).filter(([k]) => k.startsWith('GAIT_OBSC3_')));
    expect(/\bAI\b/.test(t)).toBe(false);
  });
  it('카드에 섹션 존재', () => {
    const s = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(s).toContain('data-testid="gait-obs-ch3"');
  });
});
