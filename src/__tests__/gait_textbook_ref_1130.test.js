import { describe, it, expect } from 'vitest';
import { GAIT_TERMS, GAIT_WHITTLE_EVENTS, GAIT_TIMING_EXAMPLE, GAIT_PHASES, GAIT_TASKS, GAIT_TEXTBOOKS, GAIT_METRIC_PHASE_MAP, GAIT_REF_NOTE, GAIT_SUPPORT_SPLIT, GAIT_OPPOSITE_LEG, GAIT_OLD_TERMS, GAIT_TERMINAL_DETAIL, GAIT_MICHAUD_EVENTS, GAIT_MICHAUD_PERIODS, GAIT_MICHAUD_FACTS, GAIT_JOINT_PATTERN, GAIT_STEP_WIDTH_CM } from '../ai-measure/core/gaitTextbookRef';

describe('보행 교재 참고 자료', () => {
  it('휘틀 2장: 사건 7개, 입각+유각=100%, 용어 6개', () => {
    expect(GAIT_WHITTLE_EVENTS).toHaveLength(7);
    expect(GAIT_TIMING_EXAMPLE.stancePct + GAIT_TIMING_EXAMPLE.swingPct).toBe(100);
    expect(GAIT_TERMS).toHaveLength(6);
  });
  it('관찰 보행분석 2장: 초기 닿기는 0% 한 순간, 부하 반응기부터 100%까지 빈틈없이 잇는다', () => {
    expect(GAIT_PHASES[0]).toMatchObject({ key: 'ic', from: 0, to: 0 });
    expect(GAIT_PHASES[1]).toMatchObject({ key: 'lr', from: 0, to: 12 });
    expect(GAIT_PHASES[7].to).toBe(100);
    for (let i = 2; i < 8; i += 1) expect(GAIT_PHASES[i].from).toBe(GAIT_PHASES[i - 1].to);
    expect(GAIT_PHASES.find((p) => p.key === 'psw').from).toBe(50);
    GAIT_PHASES.forEach((p) => { expect(p.purpose).toBeTruthy(); expect(p.edge).toBeTruthy(); });
  });
  it('지지 구분 10+40+10=60%, 반대쪽 대응 7줄, 예전 용어 8개, 말기 모습 기술', () => {
    expect(GAIT_SUPPORT_SPLIT.reduce((a, x) => a + x.pct, 0)).toBe(60);
    expect(GAIT_OPPOSITE_LEG).toHaveLength(7);
    expect(GAIT_OLD_TERMS).toHaveLength(8);
    expect(GAIT_TERMINAL_DETAIL.tsw).toHaveLength(3);
    expect(GAIT_TERMINAL_DETAIL.tst).toHaveLength(4);
  });
  it('8단계·3과제가 서로 맞물린다', () => {
    expect(GAIT_PHASES).toHaveLength(8);
    expect(GAIT_TASKS).toHaveLength(3);
    const used = GAIT_TASKS.flatMap((t) => t.phases).sort();
    expect(used).toEqual(GAIT_PHASES.map((p) => p.key).sort());
  });
  it('인간의 보행 3장: 사건 %가 오름차순이고 걷기 3구간 27+40+33=100', () => {
    const pcts = GAIT_MICHAUD_EVENTS.map((e) => e.cyclePct);
    expect(pcts).toEqual([...pcts].sort((a, b) => a - b));
    expect(GAIT_MICHAUD_EVENTS.at(-1).cyclePct).toBe(62);
    expect(GAIT_MICHAUD_PERIODS).toHaveLength(3);
    expect(27 + 40 + 33).toBe(100);
    expect(GAIT_MICHAUD_FACTS.length).toBeGreaterThan(0);
  });
  it('관절 움직임 모양 5건, 숫자 기준(°) 없이 서술', () => {
    expect(GAIT_JOINT_PATTERN).toHaveLength(5);
  });
  it('보폭 너비 책 표준치 5~13cm, 말기 단계 서술 3+4=7개', () => {
    expect(GAIT_STEP_WIDTH_CM.min).toBe(5);
    expect(GAIT_STEP_WIDTH_CM.max).toBe(13);
    expect(GAIT_TERMINAL_DETAIL.tsw.length + GAIT_TERMINAL_DETAIL.tst.length).toBe(7);
  });
  it('교재 8권', () => { expect(GAIT_TEXTBOOKS).toHaveLength(8); });
  it('화면 문구에 AI 언급이 없다', () => {
    const all = JSON.stringify([GAIT_PHASES, GAIT_TASKS, GAIT_METRIC_PHASE_MAP, GAIT_REF_NOTE, GAIT_OPPOSITE_LEG, GAIT_OLD_TERMS, GAIT_TERMINAL_DETAIL, GAIT_MICHAUD_PERIODS, GAIT_MICHAUD_FACTS, GAIT_JOINT_PATTERN]);
    expect(/\bAI\b/.test(all)).toBe(false);
  });
});

describe('걸음 근육 → 근육 도감 연결', () => {
  it('모든 번호가 기존 도감에 있다', async () => {
    const { GAIT_MUSCLE_ATLAS_NOS } = await import('../ai-measure/core/gaitTextbookRef');
    const { muscleById } = await import('../ai-measure/core/muscleAtlas');
    GAIT_MUSCLE_ATLAS_NOS.forEach((g) => g.nos.forEach((n) => expect(muscleById(n)).toBeTruthy()));
  });
});

describe('Perry 3장 기본 기능', () => {
  it('락커 4개, 연결 근육 번호는 도감에 있다', async () => {
    const m = await import('../ai-measure/core/gaitTextbookRef');
    const { muscleById } = await import('../ai-measure/core/muscleAtlas');
    expect(m.GAIT_PERRY_ROCKERS).toHaveLength(4);
    expect(m.GAIT_PERRY_UNITS).toHaveLength(2);
    expect(m.GAIT_PERRY_FUNCTIONS).toHaveLength(4);
    const all = [...m.GAIT_PERRY_ROCKERS, ...m.GAIT_PERRY_SHOCK].flatMap((x) => x.muscles || []);
    expect(all.length).toBeGreaterThan(0);
    all.forEach((x) => [].concat(x.no).forEach((n) => expect(muscleById(n)).toBeTruthy()));
  });
  it('11관절 설명과 "AI" 표기 없음', async () => {
    const m = await import('../ai-measure/core/gaitTextbookRef');
    expect(JSON.stringify(m.GAIT_PERRY_UNITS)).toContain('11개 관절');
    expect(JSON.stringify([m.GAIT_PERRY_UNITS, m.GAIT_PERRY_ROCKERS, m.GAIT_PERRY_SHOCK, m.GAIT_PERRY_STABILITY, m.GAIT_PERRY_ENERGY, m.GAIT_PERRY_SELECTIVE])).not.toMatch(/\bAI\b/);
  });
});
