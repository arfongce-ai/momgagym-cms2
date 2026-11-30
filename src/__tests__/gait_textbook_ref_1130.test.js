import { describe, it, expect } from 'vitest';
import { GAIT_TERMS, GAIT_WHITTLE_EVENTS, GAIT_TIMING_EXAMPLE, GAIT_PHASES, GAIT_TASKS, GAIT_TEXTBOOKS, GAIT_METRIC_PHASE_MAP, GAIT_REF_NOTE } from '../ai-measure/core/gaitTextbookRef';

describe('보행 교재 참고 자료', () => {
  it('휘틀 2장: 사건 7개, 입각+유각=100%, 용어 6개', () => {
    expect(GAIT_WHITTLE_EVENTS).toHaveLength(7);
    expect(GAIT_TIMING_EXAMPLE.stancePct + GAIT_TIMING_EXAMPLE.swingPct).toBe(100);
    expect(GAIT_TERMS).toHaveLength(6);
  });
  it('Perry 2장: 8주기 간격이 0~100%를 빈틈없이 잇는다', () => {
    expect(GAIT_PHASES[0].from).toBe(0);
    expect(GAIT_PHASES[7].to).toBe(100);
    for (let i = 1; i < 8; i += 1) expect(GAIT_PHASES[i].from).toBe(GAIT_PHASES[i - 1].to);
    expect(GAIT_PHASES.find((p) => p.key === 'psw').from).toBe(50);
  });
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
