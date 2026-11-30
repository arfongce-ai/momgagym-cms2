import { describe, it, expect } from 'vitest';
import { GAIT_PHASES, GAIT_TASKS, GAIT_TEXTBOOKS, GAIT_METRIC_PHASE_MAP, GAIT_REF_NOTE } from '../ai-measure/core/gaitTextbookRef';

describe('보행 교재 참고 자료', () => {
  it('8단계·3과제가 서로 맞물린다', () => {
    expect(GAIT_PHASES).toHaveLength(8);
    expect(GAIT_TASKS).toHaveLength(3);
    const used = GAIT_TASKS.flatMap((t) => t.phases).sort();
    expect(used).toEqual(GAIT_PHASES.map((p) => p.key).sort());
  });
  it('교재 8권', () => { expect(GAIT_TEXTBOOKS).toHaveLength(8); });
  it('화면 문구에 AI 언급이 없다', () => {
    const all = JSON.stringify([GAIT_PHASES, GAIT_TASKS, GAIT_METRIC_PHASE_MAP, GAIT_REF_NOTE]);
    expect(/\bAI\b/.test(all)).toBe(false);
  });
});
