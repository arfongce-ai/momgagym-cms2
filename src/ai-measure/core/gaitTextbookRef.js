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

// Perry/RLA 보행 8단계 (한 걸음 주기) — 발이 닿는 쪽 다리 기준
export const GAIT_PHASES = [
  { key: 'ic',  group: 'weight', name: '초기 접지',   hint: '발이 땅에 처음 닿는 순간' },
  { key: 'lr',  group: 'weight', name: '하중 반응',   hint: '체중이 실리며 충격을 받는 구간' },
  { key: 'mst', group: 'single', name: '입각 중기',   hint: '한 발로 서서 몸이 발 위를 지나는 구간' },
  { key: 'tst', group: 'single', name: '입각 말기',   hint: '발뒤꿈치가 떠오르며 몸이 앞으로 나가는 구간' },
  { key: 'psw', group: 'advance', name: '전유각기',   hint: '발가락으로 밀고 반대 발로 체중이 넘어가는 구간' },
  { key: 'isw', group: 'advance', name: '유각 초기',  hint: '발이 땅에서 떨어져 다리가 앞으로 가기 시작' },
  { key: 'msw', group: 'advance', name: '유각 중기',  hint: '다리가 몸 아래를 지나가는 구간' },
  { key: 'tsw', group: 'advance', name: '유각 말기',  hint: '다음 접지를 위해 다리를 앞으로 펴는 구간' },
];

export const GAIT_TASKS = [
  { key: 'weight',  name: '체중 받기',      phases: ['ic', 'lr'] },
  { key: 'single',  name: '한 발로 버티기', phases: ['mst', 'tst'] },
  { key: 'advance', name: '다리 앞으로 보내기', phases: ['psw', 'isw', 'msw', 'tsw'] },
];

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
