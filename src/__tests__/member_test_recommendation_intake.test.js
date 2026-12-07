import { describe, expect, it } from 'vitest';
import { buildMemberTestRecommendations, RECOMMENDABLE_TESTS, isBroadJumpReport } from '../ai-measure/core/memberTestRecommendation';
import { MEASURE_MENUS } from '../ai-measure/registry';
import { emptyIntake } from '../ai-measure/core/memberIntake';

const NOW = new Date('2026-12-07T03:00:00.000Z');
const CALM = [{ recordedAt: '2026-12-06', painNrs: 0, fatigue: 1 }];
const consented = (patch = {}) => ({ ...emptyIntake(), healthConsent: true, painNone: true, historyNone: true, ...patch });

function build({ member = {}, bodyRecords = CALM, reportsByKind = { body: CALM } } = {}) {
  return buildMemberTestRecommendations({ member: { id: 'm1', name: '홍길동', birthDate: '1990-05-05', ...member }, bodyRecords, reportsByKind, now: NOW });
}
const cand = (result, id) => result.candidates.find((c) => c.id === id);
const ids = (result) => result.recommendations.map((r) => r.id);

describe('추천 엔진 v2 — 대상·연령 조건', () => {
  it('추천 대상 id 는 모두 registry 메뉴 id 와 일치한다', () => {
    const menuIds = new Set(MEASURE_MENUS.map((m) => m.id));
    RECOMMENDABLE_TESTS.forEach((t) => expect(menuIds.has(t.id)).toBe(true));
    expect(RECOMMENDABLE_TESTS).toHaveLength(14);
  });

  it('시니어 테스트는 60세 이상, PAPS 는 만 18세 이하 회원에게만 후보가 된다', () => {
    const adult = build();
    expect(cand(adult, 'senior')).toBeUndefined();
    expect(cand(adult, 'paps')).toBeUndefined();
    const senior = build({ member: { birthDate: '1960-01-01' } });
    expect(cand(senior, 'senior')).toBeDefined();
    expect(cand(senior, 'paps')).toBeUndefined();
    const youth = build({ member: { birthDate: '2012-03-01' } });
    expect(cand(youth, 'paps')).toBeDefined();
    expect(cand(youth, 'senior')).toBeUndefined();
    const unknown = build({ member: { birthDate: '' } });
    expect(cand(unknown, 'senior')).toBeUndefined();
    expect(cand(unknown, 'paps')).toBeUndefined();
  });

  it('수평 점프 기록은 7번(broadjump)으로 분리된다', () => {
    expect(isBroadJumpReport({ jumpSubType: 'sbj' })).toBe(true);
    expect(isBroadJumpReport({ jumpSubType: 'cmj' })).toBe(false);
  });
});

describe('추천 엔진 v2 — 문진 가산', () => {
  it('문진이 없으면 기존 동작을 유지하고 문진 미입력으로 표시한다', () => {
    const r = build();
    expect(r.intakeSummary.hasIntake).toBe(false);
    expect(r.engineVersion).toBe('member-test-v2');
  });

  it('통증 개선 목적이면 ROM·자세가 상위에 오른다', () => {
    const r = build({ member: { intake: { goal: ['pain'] } }, reportsByKind: { body: CALM, rom: [{ createdAt: '2026-12-06T00:00:00Z' }], posture: [{ createdAt: '2026-12-06T00:00:00Z' }] } });
    expect(cand(r, 'rom').reasons.join(' ')).toContain('통증 개선');
    expect(cand(r, 'rom').score).toBeGreaterThan(cand(build({ reportsByKind: { body: CALM, rom: [{ createdAt: '2026-12-06T00:00:00Z' }] } }), 'rom').score);
  });

  it('러닝 종목 + 지구력 움직임이면 보행(4번)이 추천된다', () => {
    const r = build({ member: { intake: { sports: ['running'], movement: ['endurance_run'] } } });
    expect(ids(r)).toContain('gait');
    expect(cand(r, 'gait').reasons.join(' ')).toContain('러닝');
  });

  it('장시간 좌식 + 고개 내밀기는 자세 측정 이유를 만든다', () => {
    const r = build({ member: { intake: { workPattern: ['prolonged_sitting'], habits: ['forward_head'] } } });
    expect(cand(r, 'posture').reasons.join(' ')).toContain('거북목');
  });

  it('같은 테스트에 여러 규칙이 걸려도 점수는 가장 큰 값 하나만 더한다(과대 가산 방지)', () => {
    const one = build({ member: { intake: { goal: ['posture'] } } });
    const many = build({ member: { intake: { goal: ['posture'], workPattern: ['prolonged_sitting'], habits: ['forward_head'] } } });
    // posture: 목적 25 vs 작업×습관 14 → 최대 25 만 반영되므로 둘의 점수 차가 14 이상 벌어지지 않는다.
    expect(cand(many, 'posture').score - cand(one, 'posture').score).toBeLessThan(14);
  });

  it('부상 복귀 목적 + 하지 이력이면 한발 점프·멀리뛰기, 상지면 ROM 을 우선한다', () => {
    const lower = build({ member: { intake: consented({ goal: ['rts'], historyNone: false, history: [{ type: 'knee_ankle_ligament', window: '1to2y', cleared: 'na' }] }) } });
    expect(cand(lower, 'jump').reasons.join(' ')).toContain('복귀');
    const upper = build({ member: { intake: consented({ goal: ['rts'], historyNone: false, history: [{ type: 'shoulder_rotator', window: '1to2y', cleared: 'na' }] }) } });
    expect(cand(upper, 'rom').reasons.join(' ')).toContain('복귀');
  });
});

describe('추천 엔진 v2 — 문진 안전 판정', () => {
  it('Red Flag 문진이면 부하 측정은 제한되고 추천에는 무부하 평가만 남는다', () => {
    const r = build({ member: { intake: consented({ goal: ['performance'], painNone: false, pain: [{ area: 'knee', side: 'L', level: 'mild' }], painTiming: ['rest_night'] }) } });
    expect(r.intakeSummary.redFlag).toBe(true);
    ['jump', 'lifting', 'sprint', 'gait', 'squat', 'cardio'].forEach((id) => expect(cand(r, id).safety).toBe('blocked'));
    ids(r).forEach((id) => expect(['body', 'posture', 'rom', 'stance']).toContain(id));
  });

  it('무릎 중등도 통증이면 점프가 후보에서 빠지고 ROM·한다리서기가 우선된다', () => {
    const r = build({ member: { intake: consented({ goal: ['performance'], painNone: false, pain: [{ area: 'knee', side: 'R', level: 'moderate' }] }) } });
    expect(cand(r, 'jump').safety).toBe('blocked');
    expect(ids(r)).not.toContain('jump');
    expect(cand(r, 'stance').reasons.join(' ')).toContain('무릎');
  });

  it('오늘 컨디션과 문진 중 더 보수적인 쪽이 적용된다', () => {
    // 문진은 허용(경미) · 오늘 통증은 8점 → 점프 blocked
    const r = build({
      member: { intake: consented({ painNone: false, pain: [{ area: 'ankle_foot', side: 'L', level: 'mild' }] }) },
      bodyRecords: [{ recordedAt: '2026-12-07', painNrs: 8 }],
    });
    expect(cand(r, 'jump').safety).toBe('blocked');
    // 문진은 blocked · 오늘은 정상 → 문진이 유지
    const r2 = build({ member: { intake: consented({ painNone: false, pain: [{ area: 'knee', side: 'L', level: 'moderate' }] }) } });
    expect(cand(r2, 'jump').safety).toBe('blocked');
  });

  it('건강정보 동의가 없으면 통증 문진은 무시하고 오늘 컨디션 기준만 적용한다', () => {
    const r = build({ member: { intake: { goal: ['performance'], pain: [{ area: 'knee', side: 'L', level: 'severe' }] } } });
    expect(r.intakeSummary.healthConsent).toBe(false);
    expect(cand(r, 'jump').safety).toBe('allowed');
  });

  it('통증 4~6점은 새 고강도 측정(멀리뛰기·심폐)도 확인 후 측정, 7점 이상은 제한', () => {
    const mid = build({ bodyRecords: [{ recordedAt: '2026-12-06', painNrs: 5 }] });
    ['jump', 'broadjump', 'cardio', 'cardio_field'].forEach((id) => expect(cand(mid, id).safety).toBe('review'));
    const high = build({ bodyRecords: [{ recordedAt: '2026-12-06', painNrs: 7 }] });
    ['jump', 'broadjump', 'cardio', 'cardio_field', 'lifting', 'sprint'].forEach((id) => expect(cand(high, id).safety).toBe('blocked'));
  });
});

describe('추천 엔진 v2 — 컨디션 기록 읽기', () => {
  it('같은 날 뒤에 추가된 체중 전용 기록이 앞선 통증 기록을 덮지 않는다', () => {
    const r = build({ bodyRecords: [{ recordedAt: '2026-12-07', painNrs: 8 }, { recordedAt: '2026-12-07', weight: 70 }] });
    expect(r.safetySummary.latestPainNrs).toBe(8);
    expect(cand(r, 'jump').safety).toBe('blocked');
  });

  it('같은 날짜면 나중에 추가된 통증 값을 쓰고, 14일이 지난 기록은 무시한다', () => {
    const later = build({ bodyRecords: [{ recordedAt: '2026-12-07', painNrs: 8 }, { recordedAt: '2026-12-07', painNrs: 2 }] });
    expect(later.safetySummary.latestPainNrs).toBe(2);
    const stale = build({ bodyRecords: [{ recordedAt: '2026-11-01', painNrs: 9 }] });
    expect(stale.safetySummary.latestPainNrs).toBeNull();
  });

  it('통증·피로를 서로 다른 기록에서 각각 최신값으로 읽는다', () => {
    const r = build({ bodyRecords: [{ recordedAt: '2026-12-05', painNrs: 6 }, { recordedAt: '2026-12-06', fatigue: 5 }] });
    expect(r.safetySummary.latestPainNrs).toBe(6);
    expect(r.safetySummary.latestFatigue).toBe(5);
  });
});
