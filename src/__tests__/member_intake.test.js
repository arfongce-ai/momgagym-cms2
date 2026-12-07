import { describe, expect, it } from 'vitest';
import { CONDITION_TUNING } from '../ai-measure/core/conditionAssessment';
import {
  emptyIntake, normalizeIntake, isIntakeBlank, validateIntake, buildIntakeSafety,
  ageFromBirthDate, ageGroupOf, summarizeIntake, PAIN_LEVEL_OPTIONS, DYNAMIC_TEST_IDS, WORK_PATTERN_OPTIONS,
} from '../ai-measure/core/memberIntake';

const NOW = new Date('2026-12-07T03:00:00.000Z');
const consented = (patch = {}) => ({ ...emptyIntake(), healthConsent: true, painNone: true, historyNone: true, ...patch });
const safety = (intake, member = { birthDate: '1990-05-05' }) => buildIntakeSafety({ member, intake, now: NOW });

describe('문진 정규화·검증', () => {
  it('모르는 값은 버리고 "해당 없음"은 다른 값과 같이 두지 않는다', () => {
    const n = normalizeIntake({ goal: ['pain', 'hack'], workPattern: ['none', 'prolonged_sitting'], sports: ['none', 'running'], level: 'zzz' });
    expect(n.goal).toEqual(['pain']);
    expect(n.workPattern).toEqual(['prolonged_sitting']);
    expect(n.sports).toEqual(['running']);
    expect(n.level).toBe('');
  });

  it('작업 패턴에 운동선수 항목이 있고, 해당 없음과는 같이 두지 않는다', () => {
    expect(WORK_PATTERN_OPTIONS.map((o) => o.value)).toContain('athlete_training');
    expect(normalizeIntake({ workPattern: ['athlete_training'] }).workPattern).toEqual(['athlete_training']);
    expect(normalizeIntake({ workPattern: ['none', 'athlete_training'] }).workPattern).toEqual(['athlete_training']);
  });

  it('움직임 특성은 종목을 고른 경우에만 저장한다', () => {
    expect(normalizeIntake({ sports: [], movement: ['jump_land'] }).movement).toEqual([]);
    expect(normalizeIntake({ sports: ['soccer'], movement: ['jump_land'] }).movement).toEqual(['jump_land']);
  });

  it('건강정보 동의가 없으면 통증·부상·스크리닝을 저장하지 않는다', () => {
    const n = normalizeIntake({ goal: ['pain'], pain: [{ area: 'knee', side: 'L', level: 'severe' }], history: [{ type: 'spine_disc', window: 'lt3m' }], painTiming: ['rest_night'], screening: { chestDizzy: true } });
    expect(n.healthConsent).toBe(false);
    expect(n.pain).toEqual([]);
    expect(n.history).toEqual([]);
    expect(n.painTiming).toEqual([]);
    expect(n.screening).toEqual({});
    expect(n.goal).toEqual(['pain']);
  });

  it('동의가 있으면 부위당 1줄만 남기고 동의 시각을 기록한다', () => {
    const n = normalizeIntake({ healthConsent: true, pain: [{ area: 'knee', side: 'L', level: 'mild' }, { area: 'knee', side: 'R', level: 'severe' }, { area: 'x', side: 'L', level: 'mild' }] }, { now: NOW });
    expect(n.pain).toHaveLength(1);
    expect(n.healthConsentAt).toBe(NOW.toISOString());
  });

  it('"통증 없음"이면 통증 부위·시점·양상을 비운다', () => {
    const n = normalizeIntake({ healthConsent: true, painNone: true, pain: [{ area: 'knee', side: 'L', level: 'mild' }], painTiming: ['rest_night'] });
    expect(n.pain).toEqual([]);
    expect(n.painTiming).toEqual([]);
  });

  it('건강정보 동의 시 통증은 "없음" 또는 부위 선택을 요구한다 (미응답이 안전 필터를 끄지 않도록)', () => {
    expect(validateIntake({ healthConsent: true, pain: [], painNone: false, historyNone: true })).toContain('통증 부위');
    expect(validateIntake({ healthConsent: true, painNone: true, historyNone: true })).toBeNull();
    expect(validateIntake({ healthConsent: true, pain: [{ area: 'knee', side: '', level: '' }], historyNone: true })).toContain('무릎');
    expect(validateIntake({ healthConsent: true, painNone: true, history: [{ type: 'spine_disc', window: '' }] })).toContain('시기');
    expect(validateIntake({ healthConsent: false })).toBeNull();
  });

  it('아무것도 입력하지 않으면 blank 로 본다', () => {
    expect(isIntakeBlank(emptyIntake())).toBe(true);
    expect(isIntakeBlank({ goal: ['pain'] })).toBe(false);
    expect(isIntakeBlank({ healthConsent: true })).toBe(false);
  });

  it('통증 강도 칩의 숫자 경계는 컨디션 판정(CONDITION_TUNING)과 같다', () => {
    const labels = PAIN_LEVEL_OPTIONS.map((o) => o.label).join(' ');
    expect(labels).toContain(`1~${CONDITION_TUNING.painCautionAt - 1}점`);
    expect(labels).toContain(`${CONDITION_TUNING.painCautionAt}~${CONDITION_TUNING.painRiskAt - 1}점`);
    expect(labels).toContain(`${CONDITION_TUNING.painRiskAt}점 이상`);
    expect([CONDITION_TUNING.painCautionAt, CONDITION_TUNING.painRiskAt]).toEqual([4, 7]);
  });

  it('요약은 동의 여부에 따라 건강정보 행을 구분한다', () => {
    expect(summarizeIntake({ goal: ['pain'] }).find((r) => r.l === '건강정보')?.v).toContain('동의 안 함');
    const rows = summarizeIntake(consented({ painNone: false, pain: [{ area: 'knee', side: 'L', level: 'moderate' }] }));
    expect(rows.find((r) => r.l === '통증 부위').v).toContain('무릎');
  });
});

describe('연령', () => {
  it('생일 전이면 한 살 적게 계산하고 연령대를 나눈다', () => {
    expect(ageFromBirthDate('1990-12-31', NOW)).toBe(35);
    expect(ageFromBirthDate('', NOW)).toBeNull();
    expect(ageGroupOf(18)).toBe('youth');
    expect(ageGroupOf(19)).toBe('adult');
    expect(ageGroupOf(60)).toBe('senior');
    expect(ageGroupOf(null)).toBeNull();
  });
});

describe('문진 안전 판정', () => {
  it('문진이 없으면 아무 제한도 걸지 않는다', () => {
    const r = safety(null);
    expect(r.hasIntake).toBe(false);
    expect(r.tests).toEqual({});
  });

  it('Red Flag(야간통·저림·7점 이상)는 동적 측정 전체를 잠그고 자세·ROM·한다리서기는 남긴다', () => {
    ['rest_night'].forEach(() => {
      const r = safety(consented({ painNone: false, pain: [{ area: 'knee', side: 'L', level: 'mild' }], painTiming: ['rest_night'] }));
      expect(r.redFlag).toBe(true);
      DYNAMIC_TEST_IDS.forEach((id) => expect(r.tests[id].safety).toBe('blocked'));
      ['posture', 'rom', 'stance', 'body'].forEach((id) => expect(r.tests[id]).toBeUndefined());
    });
    const neuro = safety(consented({ painNone: false, pain: [{ area: 'back_pelvis', side: 'B', level: 'mild' }], painQuality: ['neuro'] }));
    expect(neuro.redFlag).toBe(true);
    const severe = safety(consented({ painNone: false, pain: [{ area: 'neck_shoulder', side: 'R', level: 'severe' }] }));
    expect(severe.redFlag).toBe(true);
    expect(severe.redFlagReasons.join(' ')).toContain('7점 이상');
  });

  it('무릎 중등도 통증은 점프·멀리뛰기·스프린트를 잠그고 보행·스쿼트는 확인 후 측정으로 둔다', () => {
    const r = safety(consented({ painNone: false, pain: [{ area: 'knee', side: 'L', level: 'moderate' }] }));
    expect(r.redFlag).toBe(false);
    ['jump', 'broadjump', 'sprint'].forEach((id) => expect(r.tests[id].safety).toBe('blocked'));
    ['gait', 'squat', 'lifting'].forEach((id) => expect(r.tests[id].safety).toBe('review'));
    expect(r.tests.stance).toBeUndefined();
  });

  it('경미한 통증은 잠그지 않고 안내만 남긴다', () => {
    const r = safety(consented({ painNone: false, pain: [{ area: 'ankle_foot', side: 'R', level: 'mild' }] }));
    expect(r.tests.jump).toBeUndefined();
    expect(r.notes.jump[0]).toContain('경미한 통증');
  });

  it('허리·골반 중등도는 바벨·스쿼트를 잠근다', () => {
    const r = safety(consented({ painNone: false, pain: [{ area: 'back_pelvis', side: 'B', level: 'moderate' }] }));
    expect(r.tests.lifting.safety).toBe('blocked');
    expect(r.tests.squat.safety).toBe('blocked');
    expect(r.tests.jump.safety).toBe('review');
  });

  it('인대/연골 수술 12개월 미만은 잠그되, 의사 허가가 있으면 확인 후 측정으로 낮춘다', () => {
    const base = { historyNone: false };
    const blocked = safety(consented({ ...base, history: [{ type: 'knee_ankle_ligament', window: '3to6m', cleared: 'no' }] }));
    expect(blocked.tests.jump.safety).toBe('blocked');
    const cleared = safety(consented({ ...base, history: [{ type: 'knee_ankle_ligament', window: '3to6m', cleared: 'yes' }] }));
    expect(cleared.tests.jump.safety).toBe('review');
    const old = safety(consented({ ...base, history: [{ type: 'knee_ankle_ligament', window: '1to2y', cleared: 'no' }] }));
    expect(old.tests.jump).toBeUndefined();
  });

  it('디스크 이력(12개월 미만)은 바벨·스쿼트 잠금', () => {
    const r = safety(consented({ historyNone: false, history: [{ type: 'spine_disc', window: 'lt3m', cleared: 'na' }] }));
    expect(r.tests.lifting.safety).toBe('blocked');
    expect(r.tests.squat.safety).toBe('blocked');
  });

  it('상지 통증·회전근개 이력은 잠그지 않고 확인 후 측정으로 둔다', () => {
    const r = safety(consented({ painNone: false, pain: [{ area: 'neck_shoulder', side: 'L', level: 'moderate' }], historyNone: false, history: [{ type: 'shoulder_rotator', window: 'lt3m', cleared: 'na' }] }));
    expect(r.tests.lifting.safety).toBe('review');
    expect(r.tests.squat.safety).toBe('review');
    expect(r.tests.cardio.safety).toBe('review');
    expect(Object.values(r.tests).some((t) => t.safety === 'blocked')).toBe(false);
  });

  it('안전 스크리닝 "예"는 고강도 측정을 확인 후 측정으로 올린다', () => {
    const r = safety(consented({ screening: { chestDizzy: true, physicianRestriction: false } }));
    ['sprint', 'jump', 'broadjump', 'lifting', 'cardio', 'cardio_field'].forEach((id) => expect(r.tests[id].safety).toBe('review'));
    expect(r.tests.posture).toBeUndefined();
  });

  it('60세 이상(선수 제외)은 점프·스프린트를 확인 후 측정, 만 18세 이하는 바벨 1RM 안내', () => {
    const senior = safety(null, { birthDate: '1960-01-01' });
    ['sprint', 'jump', 'broadjump'].forEach((id) => expect(senior.tests[id].safety).toBe('review'));
    const elite = safety({ level: 'elite' }, { birthDate: '1960-01-01' });
    expect(elite.tests.jump).toBeUndefined();
    const youth = safety(null, { birthDate: '2012-03-01' });
    expect(youth.tests.lifting.reasons[0]).toContain('서브맥시멀');
  });

  it('건강정보 동의가 없으면 문진 통증·부상 규칙을 적용하지 않는다', () => {
    const r = safety({ goal: ['pain'], pain: [{ area: 'knee', side: 'L', level: 'severe' }] });
    expect(r.healthConsent).toBe(false);
    expect(r.redFlag).toBe(false);
    expect(r.tests).toEqual({});
  });
});
