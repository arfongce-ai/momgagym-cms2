// ai-measure/core/gaitTextbookRef.js
// [2026-11-30] 보행 교재 8권(목차 기준)에서 뽑은 '용어·읽는 순서' 참고 자료.
// 원칙: 목차에서 확인되는 구조·용어만 담는다. 숫자 기준값은 넣지 않는다(본문 미확인).
// 화면 문구에는 'AI'를 쓰지 않는다.

export const GAIT_TEXTBOOKS = [
  '인간의 발 (James Earls)',
  '운동의 정석 보행분석',
  '인간의 보행 (Thomas C. Michaud)',
  '보행운동학 (James Earls)',
  '휘틀의 보행분석 5판',
  'Perry 보행분석 2판',
  '관찰을 통한 보행분석 2판',
  '달리기의 해부',
];

// Perry 보행분석 2판 제2장(p.9~16) — Rancho Los Amigos 보행 8주기. 간격은 보행주기(GC) 대비 %.
// 입각기 = 초기접지~전유각(0~62%), 유각기 = 초기~말기 유각(62~100%) (p.10 그림 2-1 분류).
export const GAIT_PHASES = [
  { key: 'ic',  group: 'WA',  name: '초기접지기', en: 'Initial Contact', from: 0,  to: 2,   hint: '발이 땅에 처음 닿는 순간', purpose: '뒤꿈치 락커와 함께 입각 시작, 충격 감속' },
  { key: 'lr',  group: 'WA',  name: '부하반응기', en: 'Loading Response', from: 2,  to: 12,  hint: '체중이 실리며 충격을 받는 구간', purpose: '충격 흡수, 체중 부하 안정성, 진행의 지속성' },
  { key: 'mst', group: 'SLS', name: '중간입각기', en: 'Mid Stance',      from: 12, to: 31,  hint: '반대쪽 발이 떠 있는 동안 한 발로 서서 몸이 발 위로 지나가는 구간', purpose: '고정된 발을 지나서 진행, 하지와 몸통의 안정성' },
  { key: 'tst', group: 'SLS', name: '말기입각기', en: 'Terminal Stance', from: 31, to: 50,  hint: '뒤꿈치가 올라가며 몸이 발 앞쪽으로 나가는 구간', purpose: '지지한 발을 지나서 신체를 진행, 하지와 몸통의 안정성' },
  { key: 'psw', group: 'SLA', name: '전-유각기',  en: 'Pre-Swing',       from: 50, to: 62,  hint: '반대쪽 발이 닿아 체중이 넘어가고, 이 다리는 스윙을 준비하는 구간', purpose: '스윙을 위한 하지의 자세, 가속 진행' },
  { key: 'isw', group: 'SLA', name: '초기유각기', en: 'Initial Swing',   from: 62, to: 75,  hint: '발이 땅에서 떨어져 앞으로 가기 시작하는 구간', purpose: '지면에서 발 들기, 하지의 진행' },
  { key: 'msw', group: 'SLA', name: '중간유각기', en: 'Mid Swing',       from: 75, to: 87,  hint: '스윙하는 발이 반대쪽 다리와 나란히 지나가는 구간', purpose: '하지의 진행, 지면에서 발 들기' },
  { key: 'tsw', group: 'SLA', name: '말기유각기', en: 'Terminal Swing',  from: 87, to: 100, hint: '무릎이 펴지며 다음 접지를 준비하는 구간', purpose: '하지 진행의 완성, 입각기를 위한 하지의 준비' },
];

// 3가지 기본 동작(TASK): 체중수용기(WA), 단하지지지기(SLS), 유각기 하지의 진행(SLA)
export const GAIT_TASKS = [
  { key: 'WA',  name: '체중수용기',        en: 'Weight Acceptance',      phases: ['ic', 'lr'] },
  { key: 'SLS', name: '단하지지지기',      en: 'Single Limb Support',    phases: ['mst', 'tst'] },
  { key: 'SLA', name: '유각기 하지의 진행', en: 'Swing Limb Advancement', phases: ['psw', 'isw', 'msw', 'tsw'] },
];

export const GAIT_STANCE_SWING_NOTE = '입각기는 0~62%(초기접지~전-유각), 유각기는 62~100%. 간격은 한 걸음 주기 대비 %.';

// 휘틀의 보행분석 5판 제2장(p.36~52) — 용어·공식. 숫자는 책의 그림 예시(1인)이며 속도·개인에 따라 달라진다. 기준 컷오프가 아님.
export const GAIT_WHITTLE_EVENTS = [
  '초기 닿기(IC)', '반대 발가락 들기', '뒤꿈치 올리기', '반대 초기 닿기', '발가락 들기', '양발 접근', '정강뼈 수직',
];
export const GAIT_WHITTLE_PERIODS = {
  stance: '디딤기(입각기): 초기 닿기 ~ 발가락 들기 — 체중기, 중간디딤기, 끝디딤기, 앞흔들기',
  swing: '흔들기(유각기): 발가락 들기 ~ 다음 초기 닿기 — 초기·중간·끝흔들기',
};
export const GAIT_TERMS = [
  { name: '걸음 길이(step length)', desc: '한 발이 닿고 반대 발이 닿을 때까지의 앞뒤 거리' },
  { name: '한걸음 길이(stride length)', desc: '같은 발이 두 번 연속 닿는 거리(= 걸음 두 번)' },
  { name: '보폭 너비(step width)', desc: '두 발 사이의 옆 방향 거리(walking base)' },
  { name: '발 각도(toe out)', desc: '발의 진행 방향과 발 축 사이 각도' },
  { name: '겹버팀(double support)', desc: '두 발이 모두 땅에 있는 구간. 한 발만 있으면 홀버팀(single support)' },
  { name: '분당 걸음수(cadence)', desc: '1분 동안의 걸음 수(step/min). 주기시간(초) = 120 ÷ 분당 걸음수' },
];
export const GAIT_SPEED_FORMULA = '보행속도(m/s) = 한걸음 길이(m) × 분당 걸음수 ÷ 120  (= 한걸음 길이 ÷ 주기시간)';
export const GAIT_TIMING_EXAMPLE = {
  note: '책 그림 예시(1인) 기준 — 속도·개인에 따라 달라짐',
  stancePct: 60, swingPct: 40, doubleSupportEachPct: 10,
  heelRisePct: 32, oppositeInitialContactPct: 50, toeOffPct: 60, feetAdjacentPct: 77, tibiaVerticalPct: 86,
};

// 이 화면의 측정값이 8단계 중 어디를 보여주는지 (읽는 순서 안내용)
export const GAIT_METRIC_PHASE_MAP = [
  { metric: '땅 딛는 · 뜨는 비율', phases: '입각기(초기 접지~전유각기) ↔ 유각기', note: '두 비율의 합은 100%' },
  { metric: '분당 걸음수', phases: '한 걸음 주기의 빠르기', note: '걷기·달리기 모드에 따라 해석이 다름' },
  { metric: '무릎 굽힘', phases: '하중 반응·유각 초기', note: '체중을 받을 때 무릎이 얼마나 접히는지' },
  { metric: '골반 드롭(뒤에서)', phases: '입각 중기', note: '한 발로 설 때 반대쪽 골반이 내려가는지' },
  { metric: '몸통 기울기(옆에서)', phases: '입각기 전체', note: '몸통이 앞뒤로 쏠리는지' },
  { metric: '발 닿는 위치', phases: '초기 접지', note: '몸보다 얼마나 앞에 닿는지' },
];

// 관찰 보행분석 — 관절별로 볼 곳 (눈으로 확인하는 체크 순서)
export const GAIT_OBSERVE_ORDER = [
  { part: '발목·발', look: '발뒤꿈치로 닿는지, 발이 쿵 떨어지는지, 뗄 때 발가락으로 미는지' },
  { part: '무릎', look: '접지 때 무릎이 과하게 펴지거나 무너지는지, 좌우가 같은지' },
  { part: '엉덩관절', look: '다리가 뒤로 충분히 넘어가는지, 걸음 크기가 좌우 같은지' },
  { part: '골반', look: '한 발로 설 때 골반이 내려가거나 비틀리는지' },
  { part: '몸통·머리·팔', look: '몸통 쏠림, 고개 위치, 팔 흔들림이 좌우 같은지' },
];

export const GAIT_REF_NOTE = '교재 목차 기준 용어 안내입니다. 숫자 기준은 담지 않았고, 측정값은 참고 추정값이라 트레이너가 눈으로 함께 확인합니다.';
