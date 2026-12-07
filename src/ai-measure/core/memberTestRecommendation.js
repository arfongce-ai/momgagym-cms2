import { buildProblemFocus } from './crossMeasureContext';
import { BROAD_JUMP_SUBTYPES } from './jumpTypes';
import { activeOverrides } from './safetyOverride';
import { buildTestDetails } from './recommendationDetail';
import { ageFromBirthDate, buildIntakeSafety, normalizeIntake } from './memberIntake';

// [2026-12-07] v2: 문진(member.intake) 반영 + 추천 대상 9→14개(제자리멀리뛰기·심폐 실내/필드·시니어·PAPS 추가).
export const TEST_RECOMMENDATION_VERSION = 'member-test-v2';

/** gait_reports(kind:'jump') 중 수평 점프(제자리멀리뛰기·한발멀리뛰기·홉)인지 — 7번 메뉴 기록. */
export const isBroadJumpReport = (report) => BROAD_JUMP_SUBTYPES.includes(report?.jumpSubType);

export const RECOMMENDABLE_TESTS = [
  { id: 'body', title: '신체 정보' },
  { id: 'posture', title: '자세·체형 측정' },
  { id: 'rom', title: 'ROM 좌우 비교' },
  { id: 'gait', title: '보행 & 러닝 (트레드밀용)' },
  { id: 'jump', title: '점프 & RSI' },
  { id: 'sprint', title: '보행 & 스프린터 (필드용)' },
  { id: 'lifting', title: '바벨 리프팅' },
  { id: 'stance', title: '한다리서기 (SLST)' },
  { id: 'squat', title: '오버헤드 딥 스쿼트' },
  // [2026-12-07] 아래 5개는 registry.js 메뉴 id 와 같다(7·11·12·13·14번).
  { id: 'broadjump', title: '제자리멀리뛰기' },
  { id: 'cardio', title: '심폐지구력 · 실내용 (VO2max)' },
  { id: 'cardio_field', title: '심폐지구력 · 필드용 (VO2max)' },
  { id: 'senior', title: '시니어 기능 테스트' },
  { id: 'paps', title: 'PAPS 체력평가' },
];

// 연령으로만 나오는 테스트(60세 이상 시니어 / 만 18세 이하 PAPS). 나이를 모르면 후보에서 뺀다.
function isApplicable(id, age) {
  if (id === 'senior') return age != null && age >= 60;
  if (id === 'paps') return age != null && age <= 18;
  return true;
}

// '아직 측정 기록 없음' 가산. 기존 9개는 25점, 범용 신규 3개는 10점(모든 회원에게 상위로 뜨는 것 방지).
const NO_RECORD_BONUS = { broadjump: 10, cardio: 10, cardio_field: 10 };

const COMPLEMENTS = {
  posture: ['rom', 'squat', 'stance'],
  rom: ['squat', 'gait', 'stance'],
  gait: ['rom', 'stance', 'squat'],
  jump: ['rom', 'stance', 'squat'],
  // [트레드밀/필드 구분 2026-09-05] sprint(5m/10m)·agility(5-0-5) — 스타트 반응속도·
  // 감속(무릎 제동력) 이슈는 ROM·스쿼트(무릎 정렬)·한다리서기(균형)와 교차 확인.
  sprint: ['rom', 'squat', 'stance'],
  lifting: ['rom', 'squat'],
  stance: ['gait', 'rom', 'squat'],
  squat: ['rom', 'stance', 'gait'],
};

const GOAL_SIGNALS = [
  { words: ['러닝', '달리기', '마라톤', '보행'], tests: ['gait', 'rom', 'stance'], label: '러닝·보행 목적' },
  { words: ['근력', '웨이트', '바벨', '파워리프팅', '역도'], tests: ['lifting', 'squat', 'rom'], label: '근력 향상 목적' },
  { words: ['점프', '순발력', '민첩성', '스포츠', '선수'], tests: ['jump', 'stance', 'squat'], label: '스포츠 수행 목적' },
  { words: ['스프린트', '단거리', '속도', '아질리티', '방향전환'], tests: ['sprint', 'rom', 'squat'], label: '스프린트·아질리티 목적' },
  { words: ['체형', '자세', '교정', '재활'], tests: ['posture', 'rom', 'squat'], label: '자세·기능 개선 목적' },
  { words: ['시니어', '노인', '낙상', '균형'], tests: ['stance', 'gait', 'rom'], label: '균형·낙상 예방 목적' },
];

const DAY = 24 * 60 * 60 * 1000;

function dateValue(value) {
  if (!value) return 0;
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  if (typeof value?.seconds === 'number') return value.seconds * 1000;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function reportDate(report) {
  return dateValue(report?.createdAt || report?.measuredAt || report?.recordedAtFull || report?.recordedAt || report?.basic_info?.createdAt);
}

function latest(list = []) {
  return [...list].filter(Boolean).sort((a, b) => reportDate(b) - reportDate(a))[0] || null;
}

function ageOf(member, now) {
  return ageFromBirthDate(member?.birthDate, now);
}

function addReason(candidate, points, reason) {
  candidate.score += points;
  if (reason && !candidate.reasons.includes(reason)) candidate.reasons.push(reason);
}

function memberGoalText(member) {
  return [member?.category, member?.goal, member?.purpose, ...(member?.classTypes || [])]
    .filter(Boolean)
    .join(' ');
}

function conditionSafety(bodyRecords, now) {
  // [2026-12-07] 통증·피로·회복(PRS)을 각각 "값이 있는 가장 최근 기록"에서 읽는다(14일 이내).
  // 같은 날 뒤에 추가된 체중 전용 기록이나 피로만 적은 기록이 앞서 기록된 통증을 덮어
  // 안전 판정이 꺼지는 것을 막기 위함이다. 같은 시각이면 나중에 추가된 기록을 쓴다.
  const recent = [...(bodyRecords || [])]
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => {
      const at = reportDate(record);
      return at > 0 && (now.getTime() - at) <= 14 * DAY;
    })
    .sort((a, b) => reportDate(b.record) - reportDate(a.record) || b.index - a.index)
    .map(({ record }) => record);
  const pick = (key) => {
    const record = recent.find((item) => item?.[key] !== '' && item?.[key] != null && Number.isFinite(Number(item[key])));
    return record ? { value: Number(record[key]), record } : null;
  };
  const pain = pick('painNrs');
  const fatigue = pick('fatigue');
  const prs = pick('prs');
  const newest = [pain, fatigue, prs].filter(Boolean).map((hit) => hit.record).sort((a, b) => reportDate(b) - reportDate(a))[0] || null;
  return {
    record: newest,
    pain: pain ? pain.value : null,
    fatigue: fatigue ? fatigue.value : null,
    prs: prs ? prs.value : null,
  };
}

// ── 문진 가산 규칙 (2026-12-07) ───────────────────────────────────────────
// 같은 테스트에 여러 규칙이 걸리면 점수는 가장 높은 것 하나만 쓰고(과대 가산 방지),
// 이유(reasons)는 최대 2개까지 보여준다. 안전 판정은 점수와 별개(buildIntakeSafety)다.
const LOWER_LIMB_HISTORY = ['knee_ankle_ligament', 'muscle_tear', 'fracture_other'];

function goalPlans(intake) {
  const plans = [];
  const lower = intake.history.some((h) => LOWER_LIMB_HISTORY.includes(h.type))
    || intake.pain.some((p) => p.area === 'knee' || p.area === 'ankle_foot');
  intake.goal.forEach((goal) => {
    if (goal === 'pain') plans.push(['rom', 25, '통증 개선 목적: 좌우 가동범위 비교를 우선합니다.'], ['posture', 18, '통증 개선 목적: 자세·체형 정렬을 함께 봅니다.']);
    if (goal === 'posture') plans.push(['posture', 25, '체형·자세 교정 목적: 자세·체형 측정을 우선합니다.'], ['squat', 18, '체형·자세 교정 목적: 스쿼트 보상 패턴을 확인합니다.']);
    if (goal === 'fitness') {
      if (!intake.level || intake.level === 'beginner') plans.push(['posture', 25, '기초체력 목적(초보): 자세 확인부터 시작합니다.'], ['jump', 18, '기초체력 목적(초보): 기본 점프(SJ·CMJ)로 하체 파워를 확인합니다.']);
      else plans.push(['jump', 25, '기초체력 목적: 점프 파워와 연속 점프 지구력을 확인합니다.'], ['cardio', 18, '기초체력 목적: 심폐지구력을 확인합니다.']);
    }
    if (goal === 'performance') {
      if (intake.level === 'elite') plans.push(['jump', 25, '퍼포먼스 목적(선수): 점프·RSI를 우선합니다.'], ['lifting', 18, '퍼포먼스 목적(선수): 바벨 속도(VBT)로 근력을 확인합니다.']);
      else plans.push(['jump', 25, '퍼포먼스 목적: 점프·RSI를 우선합니다.'], ['broadjump', 18, '퍼포먼스 목적: 제자리멀리뛰기로 수평 파워를 확인합니다.']);
    }
    if (goal === 'rts') {
      if (lower) plans.push(['jump', 25, '복귀 확인 목적(하지): 한발 점프 좌우 대칭을 확인합니다.'], ['broadjump', 18, '복귀 확인 목적(하지): 한발 멀리뛰기·홉 대칭을 확인합니다.']);
      else plans.push(['rom', 25, '복귀 확인 목적: 환부 ROM 좌우 비교를 우선합니다.'], ['posture', 18, '복귀 확인 목적: 자세·정렬을 함께 확인합니다.']);
    }
  });
  return plans;
}

function causePlans(intake) {
  const plans = [];
  const has = (list, ...values) => values.some((v) => list.includes(v));
  const { workPattern: work, habits, footwear } = intake;
  if (has(work, 'prolonged_sitting')) {
    if (has(habits, 'forward_head')) plans.push(['posture', 14, '장시간 좌식 + 고개 내밀기: 거북목·흉추 정렬을 확인합니다.'], ['rom', 11, '장시간 좌식 + 고개 내밀기: 흉추·경추 가동성을 확인합니다.']);
    if (has(habits, 'cross_legs', 'floor_sitting')) plans.push(['rom', 14, '좌식 + 다리 꼬기·양반다리: 고관절 좌우 회전 비대칭을 확인합니다.'], ['squat', 11, '좌식 + 다리 꼬기·양반다리: 스쿼트 시 골반 편위를 확인합니다.']);
    plans.push(['posture', 10, '장시간 좌식: 자세 정렬을 확인합니다.'], ['rom', 8, '장시간 좌식: 고관절·흉추 가동성을 확인합니다.'], ['squat', 6, '장시간 좌식: 스쿼트 시 상체 숙임·고관절 제한을 확인합니다.']);
  }
  if (has(work, 'prolonged_standing')) {
    if (has(habits, 'uneven_standing') || has(footwear, 'uneven_sole_wear')) plans.push(['stance', 14, '짝다리·신발 편마모: 한쪽 지지 안정성을 확인합니다.'], ['posture', 11, '짝다리·신발 편마모: 무게중심 쏠림을 확인합니다.']);
    if (has(footwear, 'restrictive_shoes', 'hard_ground')) plans.push(['rom', 14, '불편한 신발·딱딱한 바닥: 발목 가동성을 확인합니다.'], ['gait', 11, '불편한 신발·딱딱한 바닥: 보행 접지 패턴을 확인합니다.']);
    plans.push(['posture', 8, '장시간 기립: 무게중심 정렬을 확인합니다.'], ['rom', 8, '장시간 기립: 발목 가동성을 확인합니다.'], ['stance', 6, '장시간 기립: 단일 지지 안정성을 확인합니다.']);
  }
  if (has(work, 'heavy_lifting')) plans.push(['squat', 14, '중량물·숙임 작업: 힙힌지·상체 기울기를 확인합니다.'], ['rom', 11, '중량물·숙임 작업: 햄스트링·고관절 굴곡 가동성을 확인합니다.']);
  if (has(work, 'overhead_work')) {
    if (has(habits, 'one_shoulder_bag', 'prone_side_sleep')) plans.push(['posture', 14, '팔 거상 작업 + 편측 습관: 견갑골 높이·비대칭을 확인합니다.'], ['rom', 11, '팔 거상 작업 + 편측 습관: 어깨 가동범위 좌우를 확인합니다.']);
    plans.push(['rom', 10, '팔 거상·전방 작업: 어깨 가동범위를 확인합니다.'], ['posture', 8, '팔 거상·전방 작업: 견갑골 정렬을 확인합니다.'], ['squat', 6, '팔 거상·전방 작업: 팔 들기 시 허리 꺾임 보상을 확인합니다.']);
  }
  // 작업 패턴과 무관한 습관(편측)도 약하게 반영
  if (has(habits, 'one_shoulder_bag') && !has(work, 'overhead_work')) plans.push(['posture', 8, '한쪽 어깨 가방 습관: 어깨 높이 비대칭을 확인합니다.']);
  if (has(habits, 'cross_legs', 'uneven_standing') && !has(work, 'prolonged_sitting', 'prolonged_standing')) plans.push(['posture', 8, '다리 꼬기·짝다리 습관: 골반 정렬을 확인합니다.']);
  return plans;
}

function sportPlans(intake) {
  const plans = [];
  const { sports, movement, painTiming, healthConsent } = intake;
  const sport = (v) => sports.includes(v);
  const move = (v) => movement.includes(v);
  if (sport('running')) plans.push(['gait', move('endurance_run') ? 16 : 12, '러닝 종목: 케이던스·착지 충격과 후반부 피로 패턴을 확인합니다.']);
  if (sport('soccer')) {
    if (move('cod_cutting')) plans.push(['sprint', 16, '급정지·방향전환 종목: 5-0-5 좌우 기록과 감속 능력을 확인합니다.'], ['broadjump', 12, '급정지·방향전환 종목: 크로스오버 홉으로 측면 무릎 안정성을 확인합니다.']);
    if (move('jump_land')) plans.push(['jump', 16, '점프·착지 종목: RSI와 착지 충격 흡수를 확인합니다.'], ['squat', 12, '점프·착지 종목: 무릎 정렬(외반)을 확인합니다.']);
    plans.push(['sprint', 10, '구기 종목: 가속·방향전환 능력을 확인합니다.']);
  }
  if (sport('racket')) plans.push(['sprint', 14, '라켓 종목: 5-0-5 방향전환을 확인합니다.'], ['jump', 12, '라켓 종목: 한발 점프·RSI를 확인합니다.'], ['rom', 12, '라켓 종목: 어깨·고관절 회전 좌우 비대칭을 확인합니다.']);
  if (sport('golf')) plans.push(['rom', 16, '회전 종목: 흉추·고관절 회전 가동범위를 좌우 비교합니다.'], ['stance', 14, '회전 종목: 하체 지지력(한다리서기)을 확인합니다.']);
  if (sport('weight')) plans.push(['lifting', 16, '웨이트 종목: 바벨 궤적·속도로 근력을 확인합니다.'], ['squat', 14, '웨이트 종목: 딥 스쿼트 보상 패턴(발목·흉추)을 확인합니다.'], ['rom', 8, '웨이트 종목: 발목·어깨 가동성을 확인합니다.']);
  if (sport('martial_arts')) plans.push(['jump', 14, '격투·무술 종목: 점프·RSI와 한발 점프를 확인합니다.'], ['stance', 14, '격투·무술 종목: 지지발 단일 균형을 확인합니다.'], ['rom', 10, '격투·무술 종목: 고관절 가동범위를 확인합니다.']);
  if (sport('swim_cycle_hike')) plans.push(['cardio_field', 10, '지구력 종목: 심폐지구력(필드)을 확인합니다.'], ['rom', 6, '지구력 종목: 관절 가동성을 확인합니다.']);
  // 움직임 특성만으로도(종목 불문) 약하게 반영
  if (move('jump_land')) plans.push(['jump', 12, '점프·착지가 많은 움직임: RSI와 착지 패턴을 확인합니다.']);
  if (move('cod_cutting')) plans.push(['sprint', 12, '방향전환이 많은 움직임: 5-0-5를 확인합니다.']);
  if (move('unilateral_rotation')) plans.push(['rom', 12, '한쪽 회전·스윙 움직임: 회전 가동범위 좌우를 확인합니다.'], ['stance', 10, '한쪽 회전·스윙 움직임: 한다리서기 좌우를 확인합니다.']);
  if (move('heavy_load')) plans.push(['lifting', 12, '중량을 다루는 움직임: 바벨 속도·궤적을 확인합니다.'], ['squat', 10, '중량을 다루는 움직임: 딥 스쿼트 가동범위를 확인합니다.']);
  // 통증 시점 — 건강정보 동의가 있을 때만
  if (healthConsent) {
    if (painTiming.includes('specific_angle')) plans.push(['rom', 8, '특정 각도에서 아픈 증상: 해당 관절 ROM 좌우를 확인합니다.']);
    if (painTiming.includes('morning_stiffness') && move('jump_land')) plans.push(['jump', 8, '아침 뻣뻣함 + 점프·착지: 착지 충격 흡수(RSI)를 확인합니다.']);
    if (painTiming.includes('fatigue_onset') && (sport('running') || move('endurance_run'))) plans.push(['jump', 8, '후반부 피로 시 통증: 60초 연속 점프로 피로 저항력을 확인합니다.']);
    if (painTiming.includes('prolonged_posture')) plans.push(['posture', 8, '오래 앉거나 서 있을 때 통증: 자세 정렬을 확인합니다.']);
  }
  return plans;
}

function painAreaPlans(intake) {
  const plans = [];
  intake.pain.forEach((p) => {
    // 통증 부위는 무부하 평가(자세·ROM·한다리서기)를 우선 — 안전 판정과는 별개 가산.
    if (p.area === 'knee' || p.area === 'ankle_foot') plans.push(['rom', 10, '무릎·발목 통증: 고관절·발목 ROM(무부하)을 우선합니다.'], ['stance', 10, '무릎·발목 통증: 한다리서기로 지지 안정성을 확인합니다.'], ['posture', 6, '무릎·발목 통증: 무릎 정렬을 확인합니다.']);
    if (p.area === 'back_pelvis') plans.push(['posture', 10, '허리·골반 통증: 골반 경사·정렬을 확인합니다.'], ['rom', 10, '허리·골반 통증: 고관절·흉추 ROM을 확인합니다.'], ['stance', 8, '허리·골반 통증: 한다리서기로 코어·고관절 안정성을 확인합니다.']);
    if (p.area === 'neck_shoulder') plans.push(['posture', 10, '목·어깨 통증: 거북목·견갑 정렬을 확인합니다.'], ['rom', 10, '목·어깨 통증: 어깨·경추 ROM을 확인합니다.']);
    if (p.area === 'elbow_wrist') plans.push(['rom', 8, '팔꿈치·손목 통증: 환부 ROM 좌우를 확인합니다.']);
  });
  return plans;
}

function applyIntakeScoring(candidates, intake) {
  const best = new Map(); // id -> { pts, reasons[] }
  [...goalPlans(intake), ...causePlans(intake), ...sportPlans(intake), ...painAreaPlans(intake)].forEach(([id, pts, why]) => {
    if (!candidates[id]) return;
    const cur = best.get(id) || { pts: 0, extra: 0, reasons: [] };
    if (!cur.reasons.includes(why)) {
      if (pts > cur.pts) { cur.extra += cur.pts; cur.pts = pts; cur.reasons.unshift(why); }
      else { cur.extra += pts; cur.reasons.push(why); }
    }
    best.set(id, cur);
  });
  best.forEach(({ pts, extra, reasons }, id) => {
    // 가장 큰 규칙은 그대로, 나머지 규칙은 합의 25%(최대 +8)만 더한다 — 여러 근거가 겹치는 테스트가
    // 한 가지 근거만 있는 테스트보다 조금 더 앞서도록 순위를 세분화하되 과대 가산은 막는다.
    addReason(candidates[id], pts + Math.min(8, Math.round(extra * 0.25)), reasons[0]);
    if (reasons[1]) addReason(candidates[id], 0, reasons[1]);
    if (reasons[2]) addReason(candidates[id], 0, reasons[2]);
  });
}

/**
 * 회원의 저장 데이터만 사용해 다음 측정 후보를 순위화한다.
 * 안전 판정은 점수보다 우선하며, 모미가 이 결과를 임의로 변경하지 않는 계약이다.
 */
export function buildMemberTestRecommendations({
  member,
  bodyRecords = [],
  reportsByKind = {},
  now = new Date(),
} = {}) {
  if (!member?.id) return null;

  const age = ageOf(member, now);
  const candidates = Object.fromEntries(RECOMMENDABLE_TESTS.filter((test) => isApplicable(test.id, age)).map((test) => [test.id, {
    ...test,
    score: 40,
    safety: 'allowed',
    reasons: [],
    safetyReasons: [],
    lastMeasuredAt: null,
  }]));

  const latestByKind = {};
  RECOMMENDABLE_TESTS.forEach(({ id }) => {
    if (!candidates[id]) return;
    const report = latest(reportsByKind[id] || []);
    latestByKind[id] = report;
    const measured = reportDate(report);
    if (!measured) {
      addReason(candidates[id], NO_RECORD_BONUS[id] ?? 25, '아직 저장된 측정 기록이 없습니다.');
      return;
    }
    candidates[id].lastMeasuredAt = new Date(measured).toISOString();
    const days = Math.max(0, Math.floor((now.getTime() - measured) / DAY));
    if (days >= 90) addReason(candidates[id], 20, `마지막 측정 후 ${days}일이 지났습니다.`);
    else if (days >= 30) addReason(candidates[id], 10, `마지막 측정 후 ${days}일이 지났습니다.`);
    else if (days <= 13) addReason(candidates[id], -18, `최근 ${days === 0 ? '오늘' : `${days}일 전`} 측정해 중복 우선순위를 낮췄습니다.`);
  });

  const latestBody = latest(bodyRecords);
  const bodyAge = latestBody ? Math.floor((now.getTime() - reportDate(latestBody)) / DAY) : null;
  if (!latestBody) addReason(candidates.body, 20, '키·몸무게와 오늘 컨디션을 먼저 확인해야 합니다.');
  else if (bodyAge >= 30) addReason(candidates.body, 12, `신체 정보 기록이 ${bodyAge}일 전 자료입니다.`);

  const goalText = memberGoalText(member);
  GOAL_SIGNALS.forEach((signal) => {
    if (!signal.words.some((word) => goalText.includes(word))) return;
    signal.tests.forEach((id, index) => addReason(candidates[id], 16 - index * 3, `${signal.label}과 연관성이 높습니다.`));
  });

  if (age != null && age >= 65) {
    addReason(candidates.stance, 18, '연령을 고려해 균형 능력을 우선 확인합니다.');
    addReason(candidates.gait, 12, '연령을 고려해 이동 패턴을 함께 확인합니다.');
  }

  Object.entries(latestByKind).forEach(([kind, report]) => {
    if (!report || !COMPLEMENTS[kind]) return;
    const focus = buildProblemFocus(kind, report);
    if (focus?.severity !== 'risk' && focus?.severity !== 'caution') return;
    COMPLEMENTS[kind].forEach((target, index) => {
      const level = focus.severity === 'risk' ? 18 : 11;
      addReason(candidates[target], level - index * 2, `${candidates[kind].title}의 ${focus.severity === 'risk' ? '위험' : '주의'} 결과를 교차 확인합니다.`);
    });
  });

  // ── [2026-12-07] 문진(member.intake) 기반 가산 ──────────────────────────
  if (candidates.senior) addReason(candidates.senior, 22, '60세 이상: 기능 체력(의자 일어서기·TUG 등)을 우선 확인합니다.');
  if (candidates.paps) addReason(candidates.paps, 22, '만 18세 이하: 성장기 체력 표준 평가(PAPS)를 우선 확인합니다.');
  const intake = member.intake ? normalizeIntake(member.intake, { now }) : null;
  const intakeSafety = buildIntakeSafety({ member, intake, now });
  if (intakeSafety.hasIntake) applyIntakeScoring(candidates, intake);
  if (intakeSafety.redFlag) {
    addReason(candidates.posture, 20, '문진 Red Flag: 무부하 평가(자세·ROM)만 우선합니다.');
    addReason(candidates.rom, 20, '문진 Red Flag: 통증 없는 범위의 ROM만 확인합니다.');
    addReason(candidates.body, 20, '문진 Red Flag: 오늘 컨디션·통증을 먼저 재확인하세요.');
  }

  const eachCandidate = (ids, fn) => ids.forEach((id) => { if (candidates[id]) fn(candidates[id], id); });
  // 고강도(충격·최대강도) 측정 — 통증·피로·회복 판정에서 함께 제한한다.
  const HIGH_INTENSITY = ['jump', 'lifting', 'sprint', 'broadjump', 'cardio', 'cardio_field', 'paps'];

  const safety = conditionSafety(bodyRecords, now);
  if (safety.pain != null && safety.pain >= 7) {
    eachCandidate(HIGH_INTENSITY, (candidate) => {
      candidate.safety = 'blocked';
      candidate.safetyReasons.push(`최근 통증 NRS ${safety.pain}점으로 고강도 측정을 제한합니다.`);
    });
    eachCandidate(['posture', 'rom', 'gait', 'stance', 'squat', 'senior'], (candidate) => {
      candidate.safety = 'review';
      candidate.safetyReasons.push(`최근 통증 NRS ${safety.pain}점: 트레이너가 동작 가능 범위를 먼저 확인하세요.`);
    });
    addReason(candidates.body, 30, '높은 통증이 기록되어 오늘 컨디션 재확인이 우선입니다.');
  } else if (safety.pain != null && safety.pain >= 4) {
    eachCandidate(HIGH_INTENSITY, (candidate) => {
      candidate.safety = 'review';
      candidate.safetyReasons.push(`최근 통증 NRS ${safety.pain}점: 고강도 측정 전 트레이너 확인이 필요합니다.`);
    });
    addReason(candidates.body, 18, '최근 중등도 통증 기록을 다시 확인해야 합니다.');
  }
  if (safety.fatigue != null && safety.fatigue >= 4) {
    eachCandidate(HIGH_INTENSITY, (candidate) => {
      if (candidate.safety === 'allowed') candidate.safety = 'review';
      candidate.safetyReasons.push(`최근 피로도 ${safety.fatigue}/5: 고강도 측정 전 회복 상태를 확인하세요.`);
    });
  }
  // [PRS 2026-11-24] 운동 전 회복 느낌이 낮으면(4 이하) 고강도 측정 전에 회복 상태를 확인하도록 안내한다.
  if (safety.prs != null && safety.prs <= 4) {
    eachCandidate(HIGH_INTENSITY, (candidate) => {
      if (candidate.safety === 'allowed') candidate.safety = 'review';
      candidate.safetyReasons.push(`최근 회복 느낌(PRS) ${safety.prs}/10: 고강도 측정 전 회복 상태를 확인하세요.`);
    });
  }

  // 문진 안전 판정 병합 — 오늘 컨디션과 문진 중 더 보수적인 쪽을 쓴다(blocked > review > allowed).
  const SAFETY_RANK = { allowed: 0, review: 1, blocked: 2 };
  Object.entries(intakeSafety.tests).forEach(([id, rule]) => {
    const candidate = candidates[id];
    if (!candidate) return;
    if (SAFETY_RANK[rule.safety] > SAFETY_RANK[candidate.safety]) candidate.safety = rule.safety;
    rule.reasons.forEach((reason) => { if (!candidate.safetyReasons.includes(reason)) candidate.safetyReasons.push(reason); });
  });
  Object.entries(intakeSafety.notes).forEach(([id, notes]) => {
    if (!candidates[id]) return;
    notes.forEach((text) => { if (!candidates[id].safetyReasons.includes(text)) candidates[id].safetyReasons.push(text); });
  });

  // 트레이너 해제(사유 입력): 막힌(blocked) 테스트를 '확인 후 측정(review)'으로 낮춰 추천 후보로 되돌린다.
  // 측정 진입은 원래 막지 않으므로 이것은 추천 목록에만 영향을 준다. 규칙은 safetyOverride.js 참고.
  const severePainAt = (bodyRecords || []).reduce((max, record) => {
    const pain = Number(record?.painNrs);
    return Number.isFinite(pain) && pain >= 7 ? Math.max(max, reportDate(record) || 0) : max;
  }, 0);
  const overrides = activeOverrides(member, now, { severePainAt });
  Object.values(candidates).forEach((candidate) => {
    candidate.overridden = null;
    const entry = overrides[candidate.id];
    if (!entry || candidate.safety !== 'blocked') return;
    candidate.safety = 'review';
    candidate.overridden = { reason: entry.reason, by: entry.by, at: entry.at };
    candidate.safetyReasons.unshift(`트레이너 해제(${entry.by}): ${entry.reason}`);
  });

  // 테스트 안에서 무엇부터 볼지(세부 종목·관절·촬영 면) — 문진·통증·안전 판정을 읽어 만든 안내.
  Object.values(candidates).forEach((candidate) => {
    candidate.details = buildTestDetails(candidate.id, { intake, age, safety: candidate.safety });
  });

  Object.values(candidates).forEach((candidate) => {
    candidate.score = Math.max(0, Math.min(100, Math.round(candidate.score)));
    if (!candidate.reasons.length) candidate.reasons.push('기본 측정 주기와 회원 정보를 기준으로 계산했습니다.');
  });

  const ranked = Object.values(candidates).sort((a, b) => {
    const safetyRank = { allowed: 0, review: 1, blocked: 2 };
    const measuredAt = (item) => (item.lastMeasuredAt ? new Date(item.lastMeasuredAt).getTime() : 0);
    // 점수가 같으면 기록이 없거나 더 오래전에 측정한 테스트를 앞에 둔다(같은 점수끼리 늘 가나다순이던 것 보완).
    return safetyRank[a.safety] - safetyRank[b.safety] || b.score - a.score || measuredAt(a) - measuredAt(b) || a.title.localeCompare(b.title, 'ko');
  });

  return {
    memberId: member.id,
    generatedAt: now.toISOString(),
    engineVersion: TEST_RECOMMENDATION_VERSION,
    recommendations: ranked.filter((item) => item.safety !== 'blocked').slice(0, 3),
    candidates: ranked,
    safetySummary: {
      latestPainNrs: safety.pain,
      latestFatigue: safety.fatigue,
      latestPrs: safety.prs,
      conditionRecordedAt: safety.record ? new Date(reportDate(safety.record)).toISOString() : null,
    },
    // [2026-12-07] 문진 요약 — 패널이 "문진 미입력"/Red Flag 배너를 보여주는 데 쓴다.
    intakeSummary: {
      hasIntake: intakeSafety.hasIntake,
      healthConsent: intakeSafety.healthConsent,
      redFlag: intakeSafety.redFlag,
      redFlagReasons: intakeSafety.redFlagReasons,
      ageGroup: intakeSafety.ageGroup,
    },
  };
}
