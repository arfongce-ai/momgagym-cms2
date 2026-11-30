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

// 관찰을 통한 보행분석 2판 제2장(p.9~18) — RLANRC(Rancho) 보행 8단계. 간격은 보행주기 대비 %.
// 초기 닿기는 0%의 한 순간, 부하 반응기는 0~12%(p.12). 표 2.4(p.17)의 단계별 역할을 purpose에 옮김.
// edge = 책이 정의한 단계의 시작 → 마지막 사건(p.12~13).
export const GAIT_PHASES = [
  { key: 'ic',  group: 'WA',  name: '초기 닿기',   en: 'Initial Contact',  from: 0,  to: 0,   hint: '발이 땅에 처음 닿는 순간(0%)', purpose: '충격 흡수의 준비', edge: '다리가 지면에 닿는 순간' },
  { key: 'lr',  group: 'WA',  name: '부하 반응기', en: 'Loading Response', from: 0,  to: 12,  hint: '체중이 실리며 충격을 받는 구간(첫 번째 양다리 지지)', purpose: '충격 흡수, 하중 지지하며 안정성 보증, 전방 움직임 유지', edge: '초기 닿기 → 반대쪽 발이 땅에서 떨어질 때' },
  { key: 'mst', group: 'SLS', name: '중간 입각기', en: 'Mid Stance',       from: 12, to: 31,  hint: '반대쪽 발이 떠 있는 동안 한 발로 서서 몸이 발 위로 지나가는 구간', purpose: '지지하는 발의 전족부 위까지 신체를 가져감, 다리와 체간의 안정성', edge: '반대쪽 발이 떨어질 때 → 발뒤꿈치가 떨어질 때' },
  { key: 'tst', group: 'SLS', name: '말기 입각기', en: 'Terminal Stance',  from: 31, to: 50,  hint: '뒤꿈치가 올라가며 몸이 발 앞쪽으로 나가는 구간', purpose: '지지하는 발 바로 위를 넘어 신체를 앞으로 가져감', edge: '발뒤꿈치가 떨어질 때 → 반대쪽 초기 닿기' },
  { key: 'psw', group: 'SLA', name: '전유각기',    en: 'Pre-Swing',        from: 50, to: 62,  hint: '반대쪽 발이 닿아 체중이 넘어가고, 이 다리는 유각을 준비하는 구간(두 번째 양다리 지지)', purpose: '유각기의 준비태세', edge: '반대쪽 초기 닿기 → 발끝이 땅에서 떨어질 때' },
  { key: 'isw', group: 'SLA', name: '초기 유각기', en: 'Initial Swing',    from: 62, to: 75,  hint: '발이 땅에서 떨어져 앞으로 가기 시작하는 구간', purpose: '발이 바닥에서 떨어짐, 다리를 앞으로 가져감', edge: '발끝이 떨어질 때 → 양쪽 족관절이 시상면에서 교차' },
  { key: 'msw', group: 'SLA', name: '중간 유각기', en: 'Mid Swing',        from: 75, to: 87,  hint: '스윙하는 발이 반대쪽 다리와 나란히 지나가는 구간', purpose: '다리를 잇달아 앞으로, 발과 바닥의 충분한 클리어런스 확보', edge: '양쪽 하퇴가 교차 → 하퇴가 바닥에 직각' },
  { key: 'tsw', group: 'SLA', name: '말기 유각기', en: 'Terminal Swing',   from: 87, to: 100, hint: '무릎이 펴지며 다음 접지를 준비하는 구간', purpose: '다리를 앞으로 가져가는 것의 종료, 초기 닿기의 준비', edge: '하퇴가 바닥에 직각 → 발이 바닥에 닿음(초기 닿기)' },
];

// 책이 말하는 말기 단계의 관절 모습(p.18). 책의 서술이며 판정 기준이 아님.
export const GAIT_TERMINAL_DETAIL = {
  tsw: ['고관절 굴곡 20° 이하', '슬관절 약간 굴곡 5° 이하(눈으로는 중립 0°)', '골반 정방회전 5° 이하'],
  tst: ['족관절 10° 배굴', '발꿈치 떨어짐', '고관절 20° 신전(trailing limb)', '골반 후방회전 약 5°'],
  note: '정상적인 보폭(STEP)은 7개 요인으로 실현되며, 3개는 말기 유각기, 4개는 말기 입각기에 나타난다(p.18).',
};

// 예전 용어(Rancho/란초·로스·아미고 방식)와 8단계 대응(p.11 표 2.1)
export const GAIT_OLD_TERMS = [
  { old: '발뒤꿈치 닿기(heel strike)', now: '초기 닿기' },
  { old: '발바닥 닿기(foot flat)', now: '부하 반응기' },
  { old: '중간 입각기(mid stance)', now: '중간 입각기' },
  { old: '발뒤꿈치 떼기(heel off)', now: '말기 입각기' },
  { old: '발끝 떼기(toe off)', now: '전유각기' },
  { old: '가속기(acceleration)', now: '초기 유각기' },
  { old: '중간 유각기(mid swing)', now: '중간 유각기' },
  { old: '감속기(deceleration)', now: '말기 유각기' },
];

// 양다리 지지 / 한쪽 다리 지지 구분(p.16~18)
export const GAIT_SUPPORT_SPLIT = [
  { name: '초기 양다리 지지', pct: 10, phases: '초기 닿기·부하 반응기' },
  { name: '한쪽 다리 지지', pct: 40, phases: '중간·말기 입각기' },
  { name: '말기 양다리 지지', pct: 10, phases: '전유각기' },
];
export const GAIT_SPEED_EFFECT = '시간 비율은 보행속도에 따라 변한다. 80m/분의 약간 느린 보행은 입각기 62%·유각기 38%, 더 느리면 양다리 지지가 길어지고, 빠르면 짧아지며, 달릴 때는 양다리 지지가 없다(p.18).';

// 관찰하는 다리의 단계 ↔ 반대쪽 다리의 단계(p.18 표 2.6)
export const GAIT_OPPOSITE_LEG = [
  { obs: '초기 닿기·부하 반응기', opp: '전유각기' },
  { obs: '중간 입각기', opp: '초기 유각기·중간 유각기' },
  { obs: '말기 입각기', opp: '말기 유각기' },
  { obs: '전유각기', opp: '초기 닿기·부하 반응기' },
  { obs: '초기 유각기', opp: '중간 입각기' },
  { obs: '중간 유각기', opp: '중간 입각기' },
  { obs: '말기 유각기', opp: '말기 입각기' },
];

// 3가지 기본 동작(TASK): 체중수용기(WA), 단하지지지기(SLS), 유각기 하지의 진행(SLA)
export const GAIT_TASKS = [
  { key: 'WA',  name: '체중수용기',        en: 'Weight Acceptance',      phases: ['ic', 'lr'] },
  { key: 'SLS', name: '단하지지지기',      en: 'Single Limb Support',    phases: ['mst', 'tst'] },
  { key: 'SLA', name: '유각기 하지의 진행', en: 'Swing Limb Advancement', phases: ['psw', 'isw', 'msw', 'tsw'] },
];

export const GAIT_STANCE_SWING_NOTE = '대략 입각기 60%·유각기 40%(책 정리). 단계 구간으로는 입각기가 0~62%(전유각기 끝까지), 유각기가 62~100%. 간격은 한 걸음 주기 대비 %.';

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
  { name: '한걸음 길이(stride length)', desc: '같은 발이 두 번 연속 닿는 거리(= 걸음 두 번). 한걸음은 거리, 보행주기는 시간' },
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
