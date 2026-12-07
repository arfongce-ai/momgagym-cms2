// 추천 세부 권장(어떤 세부 종목·관절·촬영 면부터 볼지)과 점수 세분화 (2026-12-07)
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { buildTestDetails, MAX_DETAILS } from '../ai-measure/core/recommendationDetail';
import { buildMemberTestRecommendations } from '../ai-measure/core/memberTestRecommendation';
import { emptyIntake, normalizeIntake } from '../ai-measure/core/memberIntake';
import { MEASURE_MENUS } from '../ai-measure/registry';
import MemberTestRecommendationPanel from '../components/ai/MemberTestRecommendationPanel.jsx';

const NOW = new Date('2026-12-07T03:00:00.000Z');
const CALM = [{ recordedAt: '2026-12-06', painNrs: 0, fatigue: 1 }];
const intakeOf = (patch) => normalizeIntake({ ...emptyIntake(), healthConsent: true, painNone: true, historyNone: true, ...patch }, { now: NOW });
const build = (intake, member = {}) => buildMemberTestRecommendations({
  member: { id: 'm1', name: '홍길동', birthDate: '1990-05-05', intake, ...member }, bodyRecords: CALM, reportsByKind: { body: CALM }, now: NOW,
});
const cand = (r, id) => r.candidates.find((c) => c.id === id);

describe('세부 권장 — 문진에 맞춰 달라진다', () => {
  it('문진이 없으면 문진 의존 안내는 없다', () => {
    expect(buildTestDetails('jump', {})).toEqual([]);
    expect(buildTestDetails('rom', {})).toEqual([]);
  });

  it('알 수 없는 테스트 id 는 빈 배열', () => {
    expect(buildTestDetails('nope', { intake: intakeOf({}) })).toEqual([]);
  });

  it('통증 부위·좌우를 ROM 관절 이름과 함께 안내한다', () => {
    const intake = intakeOf({ painNone: false, pain: [{ area: 'knee', side: 'L', level: 'mild' }, { area: 'neck_shoulder', side: 'R', level: 'mild' }] });
    const text = buildTestDetails('rom', { intake }).join(' ');
    expect(text).toContain('무릎');
    expect(text).toContain('목(경추)·어깨');
    expect(text).toContain('좌측');
    expect(text).toContain('통증이 없는 범위');
  });

  it('자세: 습관별로 촬영 면과 확인 항목이 다르다', () => {
    const head = buildTestDetails('posture', { intake: intakeOf({ habits: ['forward_head'] }) }).join(' ');
    expect(head).toContain('옆모습');
    expect(head).toContain('거북목');
    const bag = buildTestDetails('posture', { intake: intakeOf({ habits: ['one_shoulder_bag'] }) }).join(' ');
    expect(bag).toContain('정면');
    expect(bag).toContain('어깨 높이');
  });

  it('점프: 안전 확인이 필요하면 DJ·60초를 뺀다', () => {
    const text = buildTestDetails('jump', { intake: intakeOf({ sports: ['soccer'], movement: ['jump_land'] }), safety: 'review' }).join(' ');
    expect(text).toContain('CMJ');
    expect(text).toContain('DJ');
    expect(text).toContain('뺍니다');
  });

  it('점프: 축구·착지가 많으면 CMJ→DJ, 하지 이력이면 한발 점프 좌우 비교가 붙는다', () => {
    const intake = intakeOf({ sports: ['soccer'], movement: ['jump_land'], historyNone: false, history: [{ type: 'knee_ankle_ligament', window: '1to2y', cleared: 'yes' }] });
    const items = buildTestDetails('jump', { intake, safety: 'allowed' });
    expect(items.join(' ')).toContain('DJ(드롭점프)');
    expect(items.join(' ')).toContain('SLJ(한발 점프)');
  });

  it('제자리멀리뛰기: 하지 이력이면 한발멀리뛰기·트리플 홉, 아니면 SBJ', () => {
    const rts = buildTestDetails('broadjump', { intake: intakeOf({ goal: ['rts'] }) }).join(' ');
    expect(rts).toContain('트리플 홉');
    expect(buildTestDetails('broadjump', { intake: intakeOf({}) }).join(' ')).toContain('SBJ');
  });

  it('스프린트·보행·스탠스·시니어·PAPS 도 안내가 나온다', () => {
    expect(buildTestDetails('sprint', { intake: intakeOf({ sports: ['soccer'], movement: ['cod_cutting'] }) }).join(' ')).toContain('5m 왕복 달리기');
    expect(buildTestDetails('gait', { intake: intakeOf({ sports: ['running'] }) }).join(' ')).toContain('러닝');
    expect(buildTestDetails('gait', { intake: intakeOf({ footwear: ['uneven_sole_wear'] }) }).join(' ')).toContain('밑창');
    expect(buildTestDetails('stance', { intake: intakeOf({}), age: 70 }).join(' ')).toContain('눈 뜨고 먼저');
    expect(buildTestDetails('senior', { intake: intakeOf({}) })[0]).toContain('30초 의자 일어서기');
    expect(buildTestDetails('paps', { intake: intakeOf({}) })[0]).toContain('학년·성별');
  });

  it('12번(심폐 필드)은 11번과 같은 규칙, 위험 신호가 있으면 의사 확인 안내', () => {
    const intake = intakeOf({ screening: { chestDizzy: true } });
    expect(buildTestDetails('cardio_field', { intake }).join(' ')).toContain('의사 확인');
    expect(buildTestDetails('cardio', { intake }).join(' ')).toContain('의사 확인');
  });

  it(`항목은 중복 없이 최대 ${MAX_DETAILS}개`, () => {
    const intake = intakeOf({ habits: ['forward_head', 'one_shoulder_bag', 'uneven_standing', 'cross_legs'], workPattern: ['prolonged_sitting', 'prolonged_standing', 'overhead_work'] });
    const items = buildTestDetails('posture', { intake });
    expect(items.length).toBeLessThanOrEqual(MAX_DETAILS);
    expect(new Set(items).size).toBe(items.length);
  });

  it('등록된 모든 추천 id 에 대해 예외 없이 동작한다', () => {
    const intake = intakeOf({ sports: ['running'], movement: ['jump_land'], painNone: false, pain: [{ area: 'back_pelvis', side: 'B', level: 'moderate' }] });
    MEASURE_MENUS.forEach((menu) => {
      expect(() => buildTestDetails(menu.id, { intake, age: 40, safety: 'review' })).not.toThrow();
    });
  });
});

describe('엔진에서 세부 권장이 후보마다 붙는다', () => {
  it('후보에는 details 배열이 있고 상위 추천에도 포함된다', () => {
    const r = build({ ...emptyIntake(), goal: ['posture'], habits: ['forward_head'], workPattern: ['prolonged_sitting'] });
    r.candidates.forEach((c) => expect(Array.isArray(c.details)).toBe(true));
    expect(cand(r, 'posture').details.join(' ')).toContain('거북목');
    expect(r.recommendations.some((c) => c.id === 'posture')).toBe(true);
  });

  it('안전 판정이 막힌 상태의 점프는 낮은 강도 안내로 바뀐다', () => {
    const intake = { ...emptyIntake(), healthConsent: true, painNone: false, pain: [{ area: 'back_pelvis', side: 'B', level: 'moderate' }], historyNone: true };
    const jump = cand(build(intake), 'jump');
    expect(jump.safety).toBe('review');
    expect(jump.details.join(' ')).toContain('낮은 강도');
  });
});

describe('점수 세분화', () => {
  it('근거가 여러 개 겹친 테스트가 한 개뿐인 테스트보다 앞선다(과대 가산은 막음)', () => {
    const one = cand(build({ ...emptyIntake(), goal: ['posture'] }), 'posture');
    const many = cand(build({ ...emptyIntake(), goal: ['posture'], workPattern: ['prolonged_sitting'], habits: ['forward_head'] }), 'posture');
    expect(many.score).toBeGreaterThan(one.score);
    expect(many.score - one.score).toBeLessThanOrEqual(8);
  });

  it('동점이면 기록이 없거나 더 오래전에 측정한 테스트를 먼저 둔다', () => {
    const r = buildMemberTestRecommendations({
      member: { id: 'm1', name: '홍길동', birthDate: '1990-05-05' }, bodyRecords: CALM,
      reportsByKind: { body: CALM, gait: [{ createdAt: '2026-10-01T00:00:00Z' }], sprint: [{ createdAt: '2026-11-01T00:00:00Z' }] }, now: NOW,
    });
    const gait = r.candidates.findIndex((c) => c.id === 'gait');
    const sprint = r.candidates.findIndex((c) => c.id === 'sprint');
    const g = cand(r, 'gait'); const s = cand(r, 'sprint');
    if (g.score === s.score && g.safety === s.safety) expect(gait).toBeLessThan(sprint);
  });
});

describe('화면', () => {
  const result = build({ ...emptyIntake(), goal: ['posture'], habits: ['forward_head'] });
  it('상위 추천 카드에 "세부 권장"이 보인다', () => {
    const html = renderToString(React.createElement(MemberTestRecommendationPanel, { member: { id: 'm1', name: '홍길동' }, result }));
    expect(html).toContain('세부 권장');
    expect(html).toContain('data-testid="recommendation-details-posture"');
  });
});
