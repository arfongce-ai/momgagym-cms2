import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { GAIT_OBSJ_JOINTS, GAIT_OBSJ_ATLAS, GAIT_OBSJ_PHASES, GAIT_OBSJ_UNREAD, GAIT_OBSJ_SRC } from '../ai-measure/core/gaitTextbookRef';
import { muscleById } from '../ai-measure/core/muscleAtlas';

describe('관찰을 통한 보행분석 2.6 관절별', () => {
  it('구간 8개, 족관절 8행', () => {
    expect(GAIT_OBSJ_PHASES).toHaveLength(8);
    expect(GAIT_OBSJ_JOINTS.ankle.rows.map((r) => r.gc)).toEqual(['IC', 'LR', 'MSt', 'TSt', 'PSw', 'ISw', 'MSw', 'TSw']);
    expect(GAIT_OBSJ_JOINTS.hip.rows).toHaveLength(8);
  });
  it('도감 번호 유효', () => {
    GAIT_OBSJ_ATLAS.forEach((g) => g.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy()));
  });
  it('AI 표기 없음, 카드 연결', () => {
    const t = JSON.stringify(GAIT_OBSJ_JOINTS) + GAIT_OBSJ_UNREAD + GAIT_OBSJ_SRC;
    expect(/\bAI\b/.test(t)).toBe(false);
    expect(fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8')).toContain('data-testid="gait-obs-joints"');
  });
});
