// ai-measure/core/memberIntake.js
// ════════════════════════════════════════════════════════════════════════
//  회원 문진(intake) — 맞춤 테스트 추천·안전 필터링용 등록 정보. 순수 함수/상수만.
//
//  설계 원칙 (2026-12-07 합의)
//   · 공통 문항(A)은 동의 없이 받고, 통증·부상·안전 스크리닝(B = 건강정보)은
//     healthConsent === true 일 때만 저장한다. 동의가 없으면 B는 비운다.
//   · 통증 단계는 기존 컨디션 판정(conditionAssessment.js CONDITION_TUNING)과 같은
//     숫자(4 이상 주의, 7 이상 위험)를 import 해서 쓴다 → 두 곳이 어긋나지 않는다.
//   · 안전 판정은 "더 보수적인 쪽"을 쓰고, 최종 판단은 트레이너 확인(AI가 확정하지 않음).
//   · 이 파일의 테스트 id 는 registry.js 의 menu id 와 같다.
//     gait(4) sprint(5) jump(6) broadjump(7) lifting(8) stance(9) squat(10)
//     cardio(11) cardio_field(12) senior(13) paps(14)
// ════════════════════════════════════════════════════════════════════════
import { CONDITION_TUNING } from './conditionAssessment';

export const INTAKE_VERSION = 'intake-v1';

const opt = (value, label) => ({ value, label });

// ── A. 공통 문항 (동의 불필요) ──────────────────────────────────────────
export const GOAL_OPTIONS = [
  opt('pain', '통증·불편함 개선'),
  opt('posture', '체형·자세 교정'),
  opt('fitness', '기초체력·다이어트'),
  opt('performance', '스포츠 퍼포먼스·기록 향상'),
  opt('rts', '부상·수술 후 복귀 확인'),
];

export const WORK_PATTERN_OPTIONS = [
  opt('prolonged_sitting', '장시간 앉아 있음 (사무직·운전·학생)'),
  opt('prolonged_standing', '장시간 서 있거나 걸음 (서비스직·교사·의료진)'),
  opt('heavy_lifting', '무거운 물건을 들거나 허리를 자주 숙임 (현장직·물류·육아)'),
  opt('overhead_work', '팔을 앞으로 뻗거나 머리 위로 자주 듦 (미용·요리·치과·작업직)'),
  opt('athlete_training', '운동선수·체육 입시생 (종목 훈련·경기를 하루 수 시간 반복)'),
  opt('none', '특별히 해당 없음 / 활동량 적음'),
];

export const LEVEL_OPTIONS = [
  opt('beginner', '운동 거의 안 함 (주 0회)'),
  opt('recreational', '가벼운 생활체육 (주 1~3회)'),
  opt('amateur', '열정적인 동호인·아마추어 (주 4회 이상)'),
  opt('elite', '전문 선수 / 체육 입시생'),
];

export const SPORT_OPTIONS = [
  opt('none', '해당 없음'),
  opt('running', '러닝·마라톤·육상'),
  opt('soccer', '축구·풋살·농구·배구'),
  opt('racket', '테니스·배드민턴·스쿼시·탁구'),
  opt('golf', '골프·야구 (회전 스포츠)'),
  opt('weight', '웨이트 트레이닝·크로스핏'),
  opt('martial_arts', '태권도·격투기·무술'),
  opt('swim_cycle_hike', '수영·자전거·등산'),
  opt('other', '기타'),
];

export const MOVEMENT_OPTIONS = [
  opt('jump_land', '점프와 착지가 많음'),
  opt('cod_cutting', '급정지·방향 전환(컷팅)이 많음'),
  opt('unilateral_rotation', '한쪽 방향으로 회전·스윙을 많이 함'),
  opt('endurance_run', '일정한 속도로 오래 달림 (지구력)'),
  opt('heavy_load', '무거운 중량을 다룸'),
];

export const HABIT_OPTIONS = [
  opt('cross_legs', '다리를 꼬거나 한쪽 엉덩이에 기대앉는 습관이 있다'),
  opt('uneven_standing', '짝다리(한쪽 발에 체중 싣기)로 서 있는 경우가 많다'),
  opt('one_shoulder_bag', '가방을 항상 한쪽 어깨로만 멘다'),
  opt('forward_head', '스마트폰·모니터를 볼 때 고개를 앞으로 내미는 편이다'),
  opt('prone_side_sleep', '엎드려 자거나 한쪽 방향으로만 옆으로 누워 잔다'),
  opt('floor_sitting', '양반다리나 쪼그려 앉는 좌식 생활을 자주 한다'),
];

export const FOOTWEAR_OPTIONS = [
  opt('restrictive_shoes', '구두·하이힐·안전화·슬리퍼 등 발이 불편한 신발을 자주 신는다'),
  opt('uneven_sole_wear', '신발 밑창이 한쪽(안쪽 또는 바깥쪽)만 유독 빨리 닳는다'),
  opt('hard_ground', '평지보다 계단·오르막길이나 딱딱한 바닥을 많이 걷는다'),
];

export const HAND_FOOT_OPTIONS = [opt('R', '오른쪽'), opt('L', '왼쪽'), opt('B', '양쪽'), opt('unknown', '모름')];

// ── B. 건강정보 (선택 · 별도 동의 후) ──────────────────────────────────
export const PAIN_AREA_OPTIONS = [
  opt('neck_shoulder', '목·어깨'),
  opt('back_pelvis', '허리·골반'),
  opt('knee', '무릎'),
  opt('ankle_foot', '발목·발'),
  opt('elbow_wrist', '팔꿈치·손목'),
];
export const SIDE_OPTIONS = [opt('L', '좌측'), opt('R', '우측'), opt('B', '양쪽/중앙')];

// 통증 강도 칩: 숫자 경계는 conditionAssessment 와 동일(4 / 7).
export const PAIN_LEVEL_OPTIONS = [
  opt('mild', `1~${CONDITION_TUNING.painCautionAt - 1}점: 약간 뻐근하고 신경 쓰이는 정도`),
  opt('moderate', `${CONDITION_TUNING.painCautionAt}~${CONDITION_TUNING.painRiskAt - 1}점: 특정 동작이나 운동할 때 아픔`),
  opt('severe', `${CONDITION_TUNING.painRiskAt}점 이상: 일상생활이 불편할 정도로 아픔`),
];

export const PAIN_TIMING_OPTIONS = [
  opt('morning_stiffness', '아침에 일어났을 때 뻣뻣하고 아픔 (움직이면 좀 풀림)'),
  opt('fatigue_onset', '운동 시작할 땐 괜찮은데 후반부(피로할 때)에 아픔'),
  opt('specific_angle', '특정 각도·동작(쪼그려 앉기, 점프 착지, 팔 들기 등)에서만 찌릿함'),
  opt('prolonged_posture', '오래 앉아 있거나 오래 서 있을 때 묵직하게 아픔'),
  opt('rest_night', '가만히 쉬거나 밤에 잘 때도 욱신거림'),
];

export const PAIN_QUALITY_OPTIONS = [
  opt('muscular', '뻐근함·당김·뭉침'),
  opt('joint', '찌르는 듯함·걸리거나 뚝 소리 남'),
  opt('neuro', '저림·화끈거림·감각 둔화·힘이 빠짐'),
];

export const HISTORY_OPTIONS = [
  opt('knee_ankle_ligament', '무릎·발목 인대/연골 손상 및 수술'),
  opt('spine_disc', '허리·목 디스크, 협착증, 척추 시술'),
  opt('shoulder_rotator', '어깨 회전근개·관절와순 손상 및 수술'),
  opt('muscle_tear', '근육 파열 (햄스트링·종아리·내전근 등)'),
  opt('fracture_other', '골절·철심 제거 등 기타 정형외과 수술'),
];
export const HISTORY_WINDOW_OPTIONS = [
  opt('lt3m', '3개월 미만'),
  opt('3to6m', '3~6개월'),
  opt('6to12m', '6~12개월'),
  opt('1to2y', '1~2년'),
];
export const HISTORY_CLEARED_OPTIONS = [opt('yes', '의사 운동 허가 받음'), opt('no', '아직 못 받음'), opt('na', '해당 없음/모름')];
const RECENT_WINDOWS = new Set(['lt3m', '3to6m', '6to12m']); // 12개월 미만

// 안전 스크리닝(예/아니오만 저장 — 질환명은 저장하지 않는다).
// ⚠ 문구는 ACSM 사전검진·PAR-Q+ 원문 대조 전의 초안이다(확정 전 확인 필요).
export const SCREENING_ITEMS = [
  { key: 'physicianRestriction', label: '의사에게 운동을 제한하라는 말을 들은 적이 있다 (심장·혈압 등)' },
  { key: 'chestDizzy', label: '운동 중 가슴 통증·심한 어지럼·실신이 있었다' },
  { key: 'pregnancy', label: '현재 임신 중이거나 출산 후 6개월 이내이다', femaleOnly: true },
  { key: 'fallOsteoporosis', label: '최근 1년 안에 넘어진 적이 있거나 골다공증 진단을 받았다', minAge: 60 },
];

const VALUES = (list) => new Set(list.map((o) => o.value));
const SETS = {
  goal: VALUES(GOAL_OPTIONS), work: VALUES(WORK_PATTERN_OPTIONS), level: VALUES(LEVEL_OPTIONS),
  sport: VALUES(SPORT_OPTIONS), movement: VALUES(MOVEMENT_OPTIONS), habit: VALUES(HABIT_OPTIONS),
  footwear: VALUES(FOOTWEAR_OPTIONS), handFoot: VALUES(HAND_FOOT_OPTIONS),
  area: VALUES(PAIN_AREA_OPTIONS), side: VALUES(SIDE_OPTIONS), painLevel: VALUES(PAIN_LEVEL_OPTIONS),
  timing: VALUES(PAIN_TIMING_OPTIONS), quality: VALUES(PAIN_QUALITY_OPTIONS),
  history: VALUES(HISTORY_OPTIONS), window: VALUES(HISTORY_WINDOW_OPTIONS), cleared: VALUES(HISTORY_CLEARED_OPTIONS),
};

export function emptyIntake() {
  return {
    version: INTAKE_VERSION,
    goal: [], workPattern: [], level: '', sports: [], movement: [],
    dominant: { hand: '', foot: '' }, habits: [], footwear: [],
    healthConsent: false, healthConsentAt: null,
    painNone: false, pain: [], painTiming: [], painQuality: [],
    historyNone: false, history: [], screening: {},
  };
}

const pickList = (arr, set) => (Array.isArray(arr) ? [...new Set(arr.filter((v) => set.has(v)))] : []);
const pickOne = (v, set) => (set.has(v) ? v : '');

/**
 * 어떤 입력이든 안전한 intake 객체로 정리한다(모르는 값 제거).
 * healthConsent 가 true 가 아니면 건강정보(B)는 전부 비운다.
 */
export function normalizeIntake(raw, { now = new Date() } = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = emptyIntake();
  out.goal = pickList(r.goal, SETS.goal);
  out.workPattern = pickList(r.workPattern, SETS.work);
  // '해당 없음'은 다른 값과 같이 둘 수 없다.
  if (out.workPattern.includes('none') && out.workPattern.length > 1) out.workPattern = out.workPattern.filter((v) => v !== 'none');
  out.level = pickOne(r.level, SETS.level);
  out.sports = pickList(r.sports, SETS.sport);
  if (out.sports.includes('none') && out.sports.length > 1) out.sports = out.sports.filter((v) => v !== 'none');
  out.movement = out.sports.length && !out.sports.includes('none') ? pickList(r.movement, SETS.movement) : [];
  out.dominant = {
    hand: pickOne(r.dominant?.hand, SETS.handFoot),
    foot: pickOne(r.dominant?.foot, SETS.handFoot),
  };
  out.habits = pickList(r.habits, SETS.habit);
  out.footwear = pickList(r.footwear, SETS.footwear);

  if (r.healthConsent === true) {
    out.healthConsent = true;
    out.healthConsentAt = typeof r.healthConsentAt === 'string' && r.healthConsentAt ? r.healthConsentAt : now.toISOString();
    out.painNone = r.painNone === true;
    const seen = new Set();
    out.pain = out.painNone ? [] : (Array.isArray(r.pain) ? r.pain : []).map((p) => ({
      area: pickOne(p?.area, SETS.area),
      side: pickOne(p?.side, SETS.side),
      level: pickOne(p?.level, SETS.painLevel),
    })).filter((p) => {
      if (!p.area || seen.has(p.area)) return false; // 부위당 1줄
      seen.add(p.area);
      return true;
    });
    out.painTiming = out.pain.length ? pickList(r.painTiming, SETS.timing) : [];
    out.painQuality = out.pain.length ? pickList(r.painQuality, SETS.quality) : [];
    out.historyNone = r.historyNone === true;
    const seenH = new Set();
    out.history = out.historyNone ? [] : (Array.isArray(r.history) ? r.history : []).map((h) => ({
      type: pickOne(h?.type, SETS.history),
      window: pickOne(h?.window, SETS.window),
      cleared: pickOne(h?.cleared, SETS.cleared) || 'na',
    })).filter((h) => {
      if (!h.type || seenH.has(h.type)) return false;
      seenH.add(h.type);
      return true;
    });
    const sc = {};
    SCREENING_ITEMS.forEach(({ key }) => {
      if (r.screening && (r.screening[key] === true || r.screening[key] === false)) sc[key] = r.screening[key];
    });
    out.screening = sc;
  }
  return out;
}

/** 아무것도 입력하지 않았는지(저장할 가치가 없는지). */
export function isIntakeBlank(intake) {
  const n = normalizeIntake(intake);
  return !n.goal.length && !n.workPattern.length && !n.level && !n.sports.length
    && !n.dominant.hand && !n.dominant.foot && !n.habits.length && !n.footwear.length
    && !n.healthConsent;
}

/**
 * 입력 검증. 건강정보 동의가 켜져 있으면 통증은 "없음" 또는 부위 선택을 반드시 요구한다
 * (미응답이 '통증 없음'으로 처리되어 안전 필터가 꺼지는 것을 막는다).
 * @returns {string|null} 오류 메시지 또는 null
 */
export function validateIntake(raw) {
  if (!raw?.healthConsent) return null;
  const painRows = Array.isArray(raw.pain) ? raw.pain : [];
  if (!raw.painNone && painRows.length === 0) return "통증 부위에서 '없음' 또는 해당 부위를 선택해 주세요.";
  for (const p of painRows) {
    if (!p?.side || !p?.level) {
      const label = PAIN_AREA_OPTIONS.find((o) => o.value === p?.area)?.label || '선택한 부위';
      return `${label}의 좌·우와 통증 강도를 선택해 주세요.`;
    }
  }
  const histRows = Array.isArray(raw.history) ? raw.history : [];
  if (!raw.historyNone && histRows.length === 0) return "부상·수술 이력에서 '없음' 또는 해당 항목을 선택해 주세요.";
  for (const h of histRows) {
    if (!h?.window) {
      const label = HISTORY_OPTIONS.find((o) => o.value === h?.type)?.label || '선택한 이력';
      return `${label}의 시기를 선택해 주세요.`;
    }
  }
  return null;
}

// ── 연령 ────────────────────────────────────────────────────────────────
export function ageFromBirthDate(birthDate, now = new Date()) {
  const born = birthDate && new Date(birthDate);
  if (!born || Number.isNaN(born.getTime())) return null;
  let age = now.getFullYear() - born.getFullYear();
  const before = now.getMonth() < born.getMonth()
    || (now.getMonth() === born.getMonth() && now.getDate() < born.getDate());
  if (before) age -= 1;
  return age;
}

/** youth(~18) / adult(19~59) / senior(60~) / null(알 수 없음) */
export function ageGroupOf(age) {
  if (age == null) return null;
  if (age <= 18) return 'youth';
  if (age >= 60) return 'senior';
  return 'adult';
}

// ── 안전 규칙 ───────────────────────────────────────────────────────────
// 동적·부하 측정 전체(Red Flag·심한 통증 시 잠금). 1~3·9번(자세·ROM·한다리서기)은 제외.
export const DYNAMIC_TEST_IDS = ['gait', 'sprint', 'jump', 'broadjump', 'lifting', 'squat', 'cardio', 'cardio_field', 'senior', 'paps'];
const RANK = { allowed: 0, review: 1, blocked: 2 };

const AREA_LABEL = Object.fromEntries(PAIN_AREA_OPTIONS.map((o) => [o.value, o.label]));
const HISTORY_LABEL = Object.fromEntries(HISTORY_OPTIONS.map((o) => [o.value, o.label]));
const SIDE_LABEL = { L: '좌측', R: '우측', B: '양쪽' };

/**
 * 문진 기반 안전 판정.
 * @returns {{ hasIntake, healthConsent, redFlag, redFlagReasons, ageGroup,
 *             tests: Record<string,{safety:'review'|'blocked', reasons:string[]}>,
 *             notes: Record<string,string[]> }}
 */
export function buildIntakeSafety({ member, intake, now = new Date() } = {}) {
  const n = intake ? normalizeIntake(intake, { now }) : null;
  const age = ageFromBirthDate(member?.birthDate, now);
  const ageGroup = ageGroupOf(age);
  const result = {
    hasIntake: !!n && !isIntakeBlank(n),
    healthConsent: !!n?.healthConsent,
    redFlag: false,
    redFlagReasons: [],
    ageGroup,
    tests: {},
    notes: {},
  };
  const put = (id, safety, reason) => {
    const cur = result.tests[id];
    if (!cur) result.tests[id] = { safety, reasons: [reason] };
    else {
      if (RANK[safety] > RANK[cur.safety]) cur.safety = safety;
      if (!cur.reasons.includes(reason)) cur.reasons.push(reason);
    }
  };
  const note = (id, text) => {
    if (!result.notes[id]) result.notes[id] = [];
    if (!result.notes[id].includes(text)) result.notes[id].push(text);
  };
  const lockDynamic = (reason) => DYNAMIC_TEST_IDS.forEach((id) => put(id, 'blocked', reason));

  // 연령 기반 규칙 — 동의 없이도 생년월일만으로 적용 (등록정보)
  const isElite = n?.level === 'elite';
  if (ageGroup === 'senior' && !isElite) {
    ['sprint', 'jump', 'broadjump'].forEach((id) => put(id, 'review', '60세 이상: 고강도 점프·스프린트는 트레이너 확인 후 진행하세요.'));
  }
  if (ageGroup === 'youth') {
    put('lifting', 'review', '만 18세 이하: 1RM 대신 서브맥시멀(속도 기반) 측정을 권장합니다.');
  }

  if (!n || !n.healthConsent) return result;

  // ── Red Flag ──
  if (n.painTiming.includes('rest_night')) result.redFlagReasons.push('휴식 시·야간에도 통증이 있다고 체크됨');
  if (n.painQuality.includes('neuro')) result.redFlagReasons.push('저림·화끈거림·힘 빠짐(신경학적 증상) 체크됨');
  n.pain.filter((p) => p.level === 'severe').forEach((p) => {
    result.redFlagReasons.push(`${AREA_LABEL[p.area]} 통증 ${CONDITION_TUNING.painRiskAt}점 이상`);
  });
  if (result.redFlagReasons.length) {
    result.redFlag = true;
    lockDynamic(`문진 Red Flag(${result.redFlagReasons.join(' · ')}): 부하 측정을 보류하고 전문의 확인을 우선하세요.`);
  }

  // ── 안전 스크리닝 ──
  const sc = n.screening || {};
  const HIGH = ['sprint', 'jump', 'broadjump', 'lifting', 'cardio', 'cardio_field'];
  if (sc.physicianRestriction === true) HIGH.forEach((id) => put(id, 'review', '의사의 운동 제한 이력이 체크됨: 고강도 측정 전 의사 확인을 권장합니다.'));
  if (sc.chestDizzy === true) HIGH.forEach((id) => put(id, 'review', '운동 중 흉통·어지럼·실신 이력이 체크됨: 고강도 측정 전 의사 확인을 권장합니다.'));
  if (sc.pregnancy === true) HIGH.forEach((id) => put(id, 'review', '임신·출산 후 6개월 이내: 충격·최대강도 측정 전 확인이 필요합니다.'));
  if (sc.fallOsteoporosis === true) ['sprint', 'jump', 'broadjump', 'lifting'].forEach((id) => put(id, 'review', '낙상·골다공증 이력: 충격 동작 전 확인이 필요합니다.'));

  // ── 부위별 통증 × 부상 이력 ──
  const areaLevel = {};
  n.pain.forEach((p) => { areaLevel[p.area] = p; });
  const recentHist = (type) => n.history.find((h) => h.type === type && RECENT_WINDOWS.has(h.window));
  // 의사 운동 허가를 받은 최근 이력은 잠금 대신 '확인 후 측정'으로 낮춘다.
  const histSafety = (h) => (h?.cleared === 'yes' ? 'review' : 'blocked');

  const sideTxt = (area) => (areaLevel[area] ? `${AREA_LABEL[area]}(${SIDE_LABEL[areaLevel[area].side] || ''}) ` : '');
  const moderate = (area) => areaLevel[area]?.level === 'moderate';

  // 무릎·발목·발
  ['knee', 'ankle_foot'].forEach((area) => {
    if (moderate(area)) {
      const why = `${sideTxt(area)}통증 ${CONDITION_TUNING.painCautionAt}~${CONDITION_TUNING.painRiskAt - 1}점: 충격·방향전환 측정을 제한합니다.`;
      ['jump', 'broadjump', 'sprint'].forEach((id) => put(id, 'blocked', why));
      put('gait', 'review', `${sideTxt(area)}통증: 러닝은 제외하고 저속 보행만 확인하세요.`);
      put('squat', 'review', `${sideTxt(area)}통증: 스쿼트 깊이를 제한해 확인하세요.`);
      put('lifting', 'review', `${sideTxt(area)}통증: 하체 바벨 종목은 제외하고 확인하세요.`);
    } else if (areaLevel[area]?.level === 'mild') {
      ['jump', 'broadjump', 'sprint'].forEach((id) => note(id, `${AREA_LABEL[area]} 경미한 통증: 동작 중 통증이 늘면 중단하세요.`));
    }
  });
  const kh = recentHist('knee_ankle_ligament');
  if (kh) {
    const why = `무릎·발목 인대/연골 수술·손상 12개월 미만${kh.cleared === 'yes' ? '(의사 허가 있음)' : ''}: 충격·방향전환 측정 전 확인하세요.`;
    ['jump', 'broadjump', 'sprint'].forEach((id) => put(id, histSafety(kh), why));
  }

  // 허리·골반
  if (moderate('back_pelvis')) {
    const why = `허리·골반 통증 ${CONDITION_TUNING.painCautionAt}~${CONDITION_TUNING.painRiskAt - 1}점: 척추 압박·급감속 측정을 제한합니다.`;
    ['lifting', 'squat'].forEach((id) => put(id, 'blocked', why));
    put('jump', 'review', '허리·골반 통증: 높은 박스 낙하(DJ)는 제외하고 확인하세요.');
    put('cardio', 'review', '허리·골반 통증: 로잉·스키 장비는 제외하세요.');
    put('paps', 'review', '허리·골반 통증: 윗몸일으키기는 제외하세요.');
  } else if (areaLevel.back_pelvis?.level === 'mild') {
    ['lifting', 'squat'].forEach((id) => note(id, '허리·골반 경미한 통증: 동작 중 통증이 늘면 중단하세요.'));
  }
  const sh = recentHist('spine_disc');
  if (sh) {
    const why = `허리·목 디스크·협착 이력 12개월 미만${sh.cleared === 'yes' ? '(의사 허가 있음)' : ''}: 척추 부하 측정 전 확인하세요.`;
    ['lifting', 'squat'].forEach((id) => put(id, histSafety(sh), why));
  }

  // 목·어깨·팔꿈치·손목 (상지)
  ['neck_shoulder', 'elbow_wrist'].forEach((area) => {
    if (moderate(area)) {
      const why = `${sideTxt(area)}통증 ${CONDITION_TUNING.painCautionAt}~${CONDITION_TUNING.painRiskAt - 1}점: 상지 부하 동작은 제외하고 확인하세요.`;
      put('lifting', 'review', why);
      put('squat', 'review', area === 'neck_shoulder' ? `${sideTxt(area)}통증: 팔을 머리 위로 드는 동작을 피해 확인하세요.` : why);
      put('cardio', 'review', `${sideTxt(area)}통증: 로잉·스키 장비는 제외하세요.`);
      put('paps', 'review', `${sideTxt(area)}통증: 매달리기·팔굽혀펴기는 제외하세요.`);
    }
  });
  const rh = recentHist('shoulder_rotator');
  if (rh) {
    put('lifting', 'review', '어깨 회전근개·관절와순 이력 12개월 미만: 상지 부하 종목은 확인 후 진행하세요.');
    put('squat', 'review', '어깨 회전근개·관절와순 이력 12개월 미만: 팔 들기 동작을 피해 확인하세요.');
  }

  // 근육 파열·골절/기타 수술
  const mh = recentHist('muscle_tear');
  if (mh) ['sprint', 'jump', 'broadjump'].forEach((id) => put(id, 'review', '근육 파열 이력 12개월 미만: 전력 질주·점프 측정 전 확인하세요.'));
  const fh = recentHist('fracture_other');
  if (fh) ['jump', 'broadjump', 'lifting'].forEach((id) => put(id, 'review', '골절·정형외과 수술 이력 12개월 미만: 충격·부하 측정 전 확인하세요.'));

  return result;
}

/** 회원 상세 등에 보여줄 한 줄 요약. */
export function summarizeIntake(intake) {
  const n = normalizeIntake(intake);
  const label = (list, v) => list.find((o) => o.value === v)?.label || v;
  const rows = [];
  if (n.goal.length) rows.push({ l: '방문 목적', v: n.goal.map((v) => label(GOAL_OPTIONS, v)).join(', ') });
  if (n.level) rows.push({ l: '활동 수준', v: label(LEVEL_OPTIONS, n.level) });
  if (n.sports.length) rows.push({ l: '주 종목', v: n.sports.map((v) => label(SPORT_OPTIONS, v)).join(', ') });
  if (n.workPattern.length) rows.push({ l: '작업 패턴', v: n.workPattern.map((v) => label(WORK_PATTERN_OPTIONS, v)).join(', ') });
  if (n.dominant.hand || n.dominant.foot) rows.push({ l: '우세측', v: `손 ${label(HAND_FOOT_OPTIONS, n.dominant.hand) || '-'} · 발 ${label(HAND_FOOT_OPTIONS, n.dominant.foot) || '-'}` });
  if (n.healthConsent) {
    rows.push({
      l: '통증 부위',
      v: n.painNone ? '없음' : (n.pain.map((p) => `${AREA_LABEL[p.area]} ${SIDE_LABEL[p.side] || ''} · ${label(PAIN_LEVEL_OPTIONS, p.level).split(':')[0]}`).join(' / ') || '미입력'),
    });
    rows.push({
      l: '부상·수술',
      v: n.historyNone ? '없음' : (n.history.map((h) => `${HISTORY_LABEL[h.type]} (${label(HISTORY_WINDOW_OPTIONS, h.window)})`).join(' / ') || '미입력'),
    });
  } else {
    rows.push({ l: '건강정보', v: '동의 안 함 (통증·부상 문항 미수집)' });
  }
  return rows;
}
