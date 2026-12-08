// [측정 결과리포트 공유 2026-08-19] stance/squat의 지표별 값·상태는 아래
// extractKeyMetrics()에서 이 두 core 모듈의 판정 함수를 직접 재사용한다(자세한
// 이유는 extractKeyMetrics 안의 주석 참고 — range 기반 재채점이 아니라 이미
// 확정된 판정을 그대로 신뢰한다).
import { extractSquatMetrics, squatMetricStatus, computeSquatScore } from './squatBiomechanics';
import { legMetrics, stanceMetricStatus, computeStanceScore } from './singleLegStance';
import { computeGaitScore, normalizeGaitMetrics, computeJumpScore } from './scoring';
import { cadenceRangeFor, stanceRangeFor, verticalOscRangeFor } from './gaitMode';
import { ROM_SYMMETRY_RANGE } from './romThresholds';
import { POSTURE_THRESHOLDS } from './postureMath';
import { cardioHistoryMetrics } from './cardioTest';
import { seniorHistoryMetrics } from './seniorTests';
import { papsHistoryMetrics } from './papsTests';

export const MOMGAGYM_BLOG_URL = 'https://blog.naver.com/posture_gym';
export const MOMGAGYM_PUBLIC_URL = 'https://momgagym-cms2.pages.dev';
export const MOMGAGYM_CHANNEL_POPUP_PATH = '/login?official=1';

const STATUS = Object.freeze({
  normal: {
    key: 'normal',
    label: '정상',
    tone: 'green',
    colorClass: 'text-emerald-300',
    bgClass: 'bg-emerald-500/12',
    borderClass: 'border-emerald-400/35',
    score: 100,
    rank: 0,
  },
  caution: {
    key: 'caution',
    label: '주의',
    tone: 'yellow',
    colorClass: 'text-amber-300',
    bgClass: 'bg-amber-500/12',
    borderClass: 'border-amber-400/35',
    score: 65,
    rank: 1,
  },
  risk: {
    key: 'risk',
    label: '위험',
    tone: 'red',
    colorClass: 'text-red-300',
    bgClass: 'bg-red-500/12',
    borderClass: 'border-red-400/35',
    score: 35,
    rank: 2,
  },
  unknown: {
    key: 'unknown',
    label: '확인 필요',
    tone: 'slate',
    colorClass: 'text-slate-400',
    bgClass: 'bg-slate-500/12',
    borderClass: 'border-slate-500/35',
    score: 0,
    rank: 3,
  },
  // [측정 결과리포트 공유 2026-08-19] stance(SLST)/squat 전용 — 같은 소프트
  // 신호가 한 시행에서만 나오고 반대쪽/재시행에서 반복되지 않아 아직 확정
  // (caution/risk)까지는 못 갔지만, 정상도 아닌 "관찰됨" 상태. squatMetricStatus
  // ·stanceMetricStatus(core/squatBiomechanics.js·singleLegStance.js)가 이미
  // 쓰던 상태값을 공유 리포트(SessionShareReport 등)에서도 같은 라벨/색으로
  // 보여주기 위해 공용 STATUS에 추가한다(각 ReportDashboard의 로컬
  // METRIC_STATUS_TOKEN.observed와 동일한 라벨).
  observed: {
    key: 'observed',
    label: '1회만 관찰(재현 안 됨)',
    tone: 'slate',
    colorClass: 'text-slate-400',
    bgClass: 'bg-slate-500/12',
    borderClass: 'border-slate-400/35',
    score: 50,
    rank: 1,
  },
});

export const REPORT_TERM_MAP = Object.freeze({
  pelvicDrop: {
    expert: 'Pelvic Drop',
    label: '골반 틀어짐',
    description: '좌우 골반 높이나 기울기 차이를 쉽게 표현한 지표입니다.',
    category: 'alignment',
  },
  pelvicImbalance: {
    expert: 'Pelvic Imbalance',
    label: '골반 좌우 균형',
    description: '착지나 정렬 중 골반이 한쪽으로 치우치는 정도입니다.',
    category: 'alignment',
  },
  rsi: {
    expert: 'RSI',
    label: '반응 탄성',
    description: '짧게 딛고 빠르게 다시 튀어 오르는 능력입니다.',
    category: 'power',
  },
  reactiveStrengthIndex: {
    expert: 'Reactive Strength Index',
    label: '반응 탄성',
    description: '짧은 접지 시간 대비 체공 시간을 보는 반응 점프 지표입니다.',
    category: 'power',
  },
  vbt: {
    expert: 'VBT',
    label: '운동 속도 기반 근력',
    description: '중량을 움직이는 속도로 근력과 피로도를 추정합니다.',
    category: 'strength',
  },
  meanVelocity: {
    expert: 'Mean Velocity',
    label: '평균 운동 속도',
    description: '동작 중 바벨이나 신체가 움직인 평균 속도입니다.',
    category: 'strength',
  },
  velocityLoss: {
    expert: 'Velocity Loss',
    label: '속도 저하',
    description: '반복 중 속도가 얼마나 떨어졌는지 보는 피로 지표입니다.',
    category: 'strength',
  },
  oneRM: {
    expert: '1RM',
    label: '최대 근력',
    description: '한 번 들 수 있을 것으로 추정되는 최대 중량입니다.',
    category: 'strength',
  },
  formulaSpread: {
    expert: 'Formula Spread',
    label: '1RM 공식 편차',
    description: '1RM 공식별 추정값의 최소~최대 차이입니다.',
    category: 'strength',
  },
  jumpHeight: {
    expert: 'Jump Height',
    label: '점프 높이',
    description: '체공 시간 기반으로 계산한 점프 높이입니다.',
    category: 'power',
  },
  peakPower: {
    expert: 'Peak Power',
    label: '폭발력',
    description: '순간적으로 힘을 만들어내는 능력입니다.',
    category: 'power',
  },
  takeoffVelocity: {
    expert: 'Takeoff Velocity',
    label: '도약 속도',
    description: '바닥을 밀고 올라가는 속도입니다.',
    category: 'power',
  },
  eur: {
    expert: 'Eccentric Utilization Ratio',
    label: '반동 활용 비율',
    description: '반동점프(CMJ) 높이를 스쿼트점프(SJ) 높이로 나눈 값입니다. 반동(빠른 하강)이 점프에 얼마나 보태졌는지 보는 참고값입니다.',
    category: 'power',
  },
  comTakeoffVelocity: {
    expert: 'CoM Takeoff Velocity (reference)',
    label: '도약 속도(움직임측정 참고)',
    description: '영상 속 몸 중심의 움직임으로 구한 이륙 속도입니다. 체공 시간으로 구한 값과 함께 보는 참고값입니다.',
    category: 'power',
  },
  comVelocityGap: {
    expert: 'CoM vs Flight-time Gap',
    label: '두 방식 속도 차이',
    description: '움직임측정 이륙 속도와 체공 시간 이륙 속도의 차이(%)입니다. 클수록 영상 측정의 신뢰가 낮습니다.',
    category: 'power',
  },
  boscoPower: {
    expert: 'Bosco Power Endurance (mechanical power)',
    label: '연속점프 파워',
    description: '60초 동안 반동점프를 반복했을 때의 체중당 기계적 파워(W/kg)입니다.',
    category: 'power',
  },
  boscoJumps: {
    expert: 'Bosco Jump Count',
    label: '연속점프 횟수',
    description: '정해진 시간 동안 완료한 점프 횟수입니다.',
    category: 'power',
  },
  boscoPercentile: {
    expert: 'Bosco Percentile (book norm)',
    label: '연속점프 백분위(교재 기준)',
    description: '교재 규준표에서 같은 성별 집단의 어느 구간에 해당하는지 보는 참고값입니다.',
    category: 'power',
  },
  horizontalPower5: {
    expert: 'Horizontal Power 0-5m (book formula)',
    label: '수평 파워 0~5m(교재 공식)',
    description: '체중 × 5m ÷ 5m 통과 시간(kg·m/s)입니다. 출발 가속 구간의 값이며 참고값입니다.',
    category: 'power',
  },
  horizontalPower10: {
    expert: 'Horizontal Power 0-10m (book formula)',
    label: '수평 파워 0~10m(교재 공식)',
    description: '체중 × 10m ÷ 10m 통과 시간(kg·m/s)입니다. 체중이 다른 회원끼리 비교할 때 쓰는 참고값입니다.',
    category: 'power',
  },
  olyPeakVelocity: {
    expert: 'Olympic Lift Peak Bar Velocity',
    label: '바 최고속도(역도 동작)',
    description: '스내치·클린&저크 한 동작에서 바가 가장 빠르게 올라간 속도(m/s)입니다. 양 손목 중점 기준 참고값입니다.',
    category: 'power',
  },
  olyBarTop: {
    expert: 'Olympic Lift Bar Top Height',
    label: '바 최고 높이(역도 동작)',
    description: '출발 대비 바가 올라간 최고 높이(cm)입니다. 참고값입니다.',
    category: 'power',
  },
  olyCatchDepth: {
    expert: 'Olympic Lift Catch Depth',
    label: '캐치 깊이(고관절)',
    description: '캐치 순간 고관절이 일어선 자세보다 얼마나 낮아졌는지(cm)입니다. 참고값입니다.',
    category: 'mobility',
  },
  horizontalPower: {
    expert: 'Horizontal Power (book formula)',
    label: '수평 파워(교재 공식)',
    description: '체중 × 이동거리 ÷ 시간으로 구한 교재 공식 값(kg·m/s)입니다. 힘판으로 잰 실측이 아닙니다.',
    category: 'power',
  },
  contactTime: {
    expert: 'Contact Time',
    label: '접지 시간',
    description: '발이 바닥에 닿아 있던 시간입니다.',
    category: 'power',
  },
  flightTime: {
    expert: 'Flight Time',
    label: '체공 시간',
    description: '공중에 떠 있던 시간입니다.',
    category: 'power',
  },
  landingKneeAngle: {
    expert: 'Landing Knee Angle',
    label: '착지 무릎 각도',
    description: '착지 때 무릎이 얼마나 안정적으로 굽혀졌는지 봅니다.',
    category: 'technique',
  },
  trunkLean: {
    expert: 'Trunk Lean',
    label: '상체 기울기',
    description: '몸통이 앞뒤로 얼마나 기울어지는지 보는 지표입니다.',
    category: 'technique',
  },
  footLandingSymmetry: {
    expert: 'Foot Landing Symmetry',
    label: '착지 좌우 대칭',
    description: '좌우 발의 착지 위치가 얼마나 비슷한지 봅니다.',
    category: 'balance',
  },
  cadence: {
    expert: 'Cadence',
    label: '걸음 리듬',
    description: '1분 동안의 걸음 수입니다.',
    category: 'gait',
  },
  stancePct: {
    expert: 'Stance Phase',
    label: '발 디딤 비율',
    description: '발이 지면에 닿아 있는 시간 비율입니다.',
    category: 'gait',
  },
  kneeSymmetry: {
    expert: 'Knee Symmetry',
    label: '무릎 좌우 대칭',
    description: '좌우 무릎 움직임이 얼마나 비슷한지 봅니다.',
    category: 'gait',
  },
  verticalOscillation: {
    expert: 'Vertical Oscillation',
    label: '상하 흔들림',
    description: '보행이나 달리기 중 몸이 위아래로 흔들리는 정도입니다.',
    category: 'gait',
  },
  rom: {
    expert: 'ROM',
    label: '관절 가동범위',
    description: '관절이 움직일 수 있는 범위입니다.',
    category: 'mobility',
  },
  asymmetry: {
    expert: 'Asymmetry',
    label: '좌우 차이',
    description: '왼쪽과 오른쪽의 차이입니다.',
    category: 'balance',
  },
  forwardHead: {
    expert: 'Forward Head',
    label: '거북목 경향',
    description: '머리가 몸통보다 앞으로 이동한 정도입니다.',
    category: 'posture',
  },
  thoracicKyphosis: {
    expert: 'Thoracic Kyphosis',
    label: '굽은 등',
    description: '등 상부가 둥글게 말린 정도입니다.',
    category: 'posture',
  },
  shoulderHeightDiff: {
    expert: 'Shoulder Height Difference',
    label: '어깨 높이차',
    description: '좌우 어깨 높이 차이입니다.',
    category: 'posture',
  },
  pelvisHeightDiff: {
    expert: 'Pelvis Height Difference',
    label: '골반 높이차',
    description: '좌우 골반 높이 차이입니다.',
    category: 'posture',
  },
  centerOfGravity: {
    expert: 'Center of Gravity',
    label: '무게중심 치우침',
    description: '몸의 중심이 좌우 또는 앞뒤로 치우친 정도입니다.',
    category: 'posture',
  },
  // [측정 결과리포트 공유 2026-08-19] 이 키들이 여기 없어서 getLaymanTerm()이
  // humanizeKey()로 폴백해 "squat Depth" 같은 영문 camelCase 라벨을 그대로
  // 보여주고 있었다(카카오톡 공유 리포트 실사용 신고로 발견). 라벨·설명은
  // SquatReportDashboard.jsx METRIC_RANGES·StanceReportDashboard.jsx와 동일하게 맞춘다.
  squatDepth: {
    expert: 'Squat Depth',
    label: '스쿼트 깊이',
    description: '패러렐(허벅지 수평)까지 남은 각도입니다. 0°에 가까울수록 깊게 앉은 것입니다.',
    category: 'squat',
  },
  squatTorsoLean: {
    expert: 'Torso Lean',
    label: '상체 전방 기울기',
    description: '스쿼트 중 상체가 앞으로 얼마나 숙여지는지입니다.',
    category: 'squat',
  },
  squatKneeValgus: {
    expert: 'Knee Valgus',
    label: '무릎 안쪽 쏠림',
    description: '스쿼트 중 무릎이 안쪽으로 모이는 정도입니다.',
    category: 'squat',
  },
  squatPelvicTilt: {
    expert: 'Pelvic Tilt',
    label: '골반 기울기',
    description: '스쿼트 중 골반이 한쪽으로 기울거나 쏠리는 정도입니다.',
    category: 'squat',
  },
  squatArmDrop: {
    expert: 'Arm Drop',
    label: '팔(막대) 처짐',
    description: '스쿼트 중 팔(막대)이 수직에서 앞으로 떨어지는 각도입니다.',
    category: 'squat',
  },
  stanceHoldTimeLeft: {
    expert: 'Hold Time (Left)',
    label: '왼발 유지시간',
    description: '왼발로 한발서기를 유지한 시간입니다.',
    category: 'stance',
  },
  stanceHoldTimeRight: {
    expert: 'Hold Time (Right)',
    label: '오른발 유지시간',
    description: '오른발로 한발서기를 유지한 시간입니다.',
    category: 'stance',
  },
  stancePelvicTiltLeft: {
    expert: 'Pelvic Tilt (Left)',
    label: '왼발 골반 기울기',
    description: '왼발 한발서기 중 골반이 기울어지는 정도입니다.',
    category: 'stance',
  },
  stancePelvicTiltRight: {
    expert: 'Pelvic Tilt (Right)',
    label: '오른발 골반 기울기',
    description: '오른발 한발서기 중 골반이 기울어지는 정도입니다.',
    category: 'stance',
  },
  // [트레드밀/필드 구분 2026-09-05] sprint(5m/10m 스프린트)·agility(5-0-5) 리포트가
  // 여기 없어 getLaymanTerm()이 humanizeKey()로 폴백해 영문 라벨을 그대로
  // 보여주던 문제를 gait_reports 공유 저장 시점에 함께 해결한다.
  reactionTime: {
    expert: 'Reaction Time',
    label: '출발 반응(영상 기준)',
    description: '출발 소리 후 영상에서 몸이 움직이기 시작한 것으로 인식된 시점까지의 시간입니다. 영상 프레임(약 33ms)과 움직임 인식 지연이 포함돼 실제 반응보다 크게 나올 수 있어, 같은 조건에서 찍은 회차끼리 비교해 주세요.',
    category: 'sprint',
  },
  totalTime: {
    expert: 'Total Time',
    label: '기록',
    description: '측정 구간을 통과하는 데 걸린 총 시간입니다.',
    category: 'sprint',
  },
  avgVelocity: {
    expert: 'Average Velocity',
    label: '평균 속도',
    description: '측정 구간 전체의 평균 이동 속도입니다.',
    category: 'sprint',
  },
  peakVelocity: {
    expert: 'Peak Velocity',
    label: '최고 속도',
    description: '측정 구간(또는 동작) 중 순간적으로 가장 빨랐던 속도입니다.',
    category: 'sprint',
  },
  peakVelocitySmooth: {
    expert: 'Peak Velocity (0.2 s mean)',
    label: '최고 속도(0.2초 평균)',
    description: '프레임 한 장의 흔들림을 줄이기 위해 0.2초 동안의 평균으로 구한 최고 속도입니다.',
    category: 'sprint',
  },
  maxAccel: {
    expert: 'Max Acceleration',
    label: '최대 가속',
    description: '출발 후 최고 속도에 이르는 동안 속도가 가장 빠르게 늘어난 정도입니다.',
    category: 'sprint',
  },
  firstHalf: {
    expert: '0-5 m Time',
    label: '0~5m 구간 기록',
    description: '출발해서 5m 지점까지 걸린 시간(가속 구간)입니다.',
    category: 'sprint',
  },
  secondHalf: {
    expert: '5-10 m Time',
    label: '5~10m 구간 기록',
    description: '5m 지점에서 10m 지점까지 걸린 시간(최고 속도 구간)입니다.',
    category: 'sprint',
  },
  speedMaintenance: {
    expert: 'Speed Maintenance',
    label: '속도 유지율',
    description: '마지막 2m의 평균 속도가 최고 속도의 몇 %인지 나타냅니다. 높을수록 끝까지 속도를 유지한 것입니다.',
    category: 'sprint',
  },
  decelTime: {
    expert: 'Deceleration Time',
    label: '감속 시간',
    description: '방향전환(아질리티) 시 최고 속도에서 멈추기까지 걸린 시간입니다.',
    category: 'sprint',
  },
});

const TERM_LOOKUP = Object.freeze(
  Object.entries(REPORT_TERM_MAP).reduce((acc, [key, value]) => {
    acc[normalizeTermKey(key)] = { key, ...value };
    acc[normalizeTermKey(value.expert)] = { key, ...value };
    acc[normalizeTermKey(value.label)] = { key, ...value };
    return acc;
  }, {})
);

const VIDEO_FIELD_NAMES = new Set([
  'videoblob',
  'videofile',
  'videourl',
  'previewvideourl',
  'recordedblob',
  'recordedvideoblob',
  'recordedvideourl',
  'sourcevideo',
  'rawvideo',
  'overlayvideo',
  'mediastream',
  'stream',
]);

const SCORE_PATHS = [
  'summary.score',
  'summary.overallScore',
  'overallScore',
  'totalScore',
  'score',
  'analysis.score',
  'postureScore',
  'integrated_assessment.confidenceScore',
];

const MEASURED_AT_PATHS = [
  'measuredAt',
  'createdAt',
  'recordedAtFull',
  'recordedAt',
  'basic_info.createdAt',
  'summary.measuredAt',
];

export const METRIC_DEFINITIONS = Object.freeze({
  jump: [
    // [2026-10] 점프 높이·RSI는 나이/성별/종목/측정방식(드롭 높이)에 따라 정상이 크게 달라 일괄 기준(40cm, RSI 2)이
    //  일반 회원을 '주의/위험'으로 잘못 보이게 했다. 검증된 연령·성별 규준을 확인하지 못해 등급 없이 값과 회차 변화(높을수록 좋음)만 본다.
    { key: 'jumpHeight', paths: ['heightCm'], unit: 'cm', better: 'higher' },
    { key: 'peakPower', paths: ['peakPower'], unit: 'W' },
    { key: 'takeoffVelocity', paths: ['takeoffVelocity'], unit: 'm/s' },
    // [2026-11-24] 아래 지표는 모두 '참고값'이다(힘판 실측 아님). 검증된 판정 범위가 없어 등급 없이 값·회차 변화로만 본다.
    { key: 'eur', paths: ['eur', 'eurRef.eur'], unit: '' },
    { key: 'comTakeoffVelocity', paths: ['comTakeoff.velocity'], unit: 'm/s' },
    { key: 'comVelocityGap', paths: ['comTakeoff.gapPct'], unit: '%' },
    { key: 'boscoPower', paths: ['bosco.powerWPerKg'], unit: 'W/kg', better: 'higher' },
    { key: 'boscoJumps', paths: ['bosco.jumps'], unit: '회', better: 'higher' },
    { key: 'boscoPercentile', paths: ['bosco.percentile'], unit: '백분위' },
    { key: 'horizontalPower', paths: ['horizontalPower.value'], unit: 'kg·m/s', better: 'higher' },
    // [2026-10] 착지 무릎 각도는 검증된 정상범위가 없어 판정 범위를 두지 않는다(값·회차 변화만 표시).
    //  근거: Krosshaug 2016(AJSM) — 최대 무릎 굴곡이 작을수록 ACL 손상 위험이 높았지만(10°↑당 HR 0.55)
    //  개인 선별에는 쓸 수 없음(AUC 0.6), 절단값 없음. 평균 최대 굴곡은 부상 81.5°/비부상 84.6°(3D, 30cm 드롭점프).
    { key: 'landingKneeAngle', paths: ['biomech.landingKneeAngle'], unit: '도' },
    // [2026-10] 착지 대칭은 힘(지면반력)이 아니라 '두 발 착지 위치 차이(키 대비 %)'를 10%=0점으로 환산한 자체 점수라
    //  문헌의 비대칭 절단값(힘 기준 10~15%)과 직접 비교할 수 없다. 검증된 기준이 없어 판정 범위를 두지 않고 값만 표시한다.
    { key: 'footLandingSymmetry', paths: ['biomech.footLandingSymmetry.symmetryPct'], unit: '%' },
    { key: 'pelvicImbalance', paths: ['biomech.pelvicImbalance'], unit: '%', range: { good: [0, 4], warn: [0, 7] } },
    { key: 'rsi', paths: ['rsi.rsi'], unit: '', better: 'higher' },
    { key: 'contactTime', paths: ['rsi.contactTimeMs'], unit: 'ms' },
    { key: 'flightTime', paths: ['rsi.flightTimeMs', 'flightTimeMs'], unit: 'ms' },
  ],
  posture: [
    { key: 'forwardHead', paths: ['analysis.sagittal.forwardHeadMm', 'sagittal.forwardHeadMm'], unit: 'mm', range: { good: [0, POSTURE_THRESHOLDS.forwardHeadMm[0]], warn: [0, POSTURE_THRESHOLDS.forwardHeadMm[1]] } }, // 다른 화면과 같은 기준(postureMath.js 단일 소스)
    { key: 'thoracicKyphosis', paths: ['analysis.sagittal.kyphosisProxyDeg', 'sagittal.kyphosisProxyDeg'], unit: '도' },
    { key: 'shoulderHeightDiff', paths: ['analysis.frontal.shoulderHeightDiffMm', 'frontal.shoulderHeightDiffMm'], unit: 'mm', abs: true, range: { good: [0, POSTURE_THRESHOLDS.shoulderDiffMm[0]], warn: [0, POSTURE_THRESHOLDS.shoulderDiffMm[1]] } },
    { key: 'pelvisHeightDiff', paths: ['analysis.frontal.pelvisHeightDiffMm', 'frontal.pelvisHeightDiffMm'], unit: 'mm', abs: true, range: { good: [0, POSTURE_THRESHOLDS.pelvisDiffMmNeutral[0]], warn: [0, POSTURE_THRESHOLDS.pelvisDiffMmNeutral[1]] } },
    { key: 'centerOfGravity', paths: ['analysis.cog.offsetPct', 'cog.offsetPct'], unit: '%', range: { good: [0, 12], warn: [0, 25] } },
    { key: 'asymmetry', paths: ['analysis.asymmetry.averageAsi', 'asymmetry.averageAsi'], unit: '%', range: { good: [0, 10], warn: [0, 18] } },
  ],
  gait: [
    { key: 'cadence', paths: ['metrics.cadence', 'cadence'], unit: 'SPM', range: { good: [160, 180], warn: [150, 190] } },
    { key: 'stancePct', paths: ['metrics.stancePct', 'stancePct'], unit: '%', range: { good: [55, 65], warn: [50, 70] } },
    { key: 'pelvicDrop', paths: ['metrics.pelvicDropAbs', 'pelvicDropAbs', 'metrics.pelvicDrop.avg'], unit: '%', range: { good: [0, 4], warn: [0, 7] } },
    { key: 'kneeSymmetry', paths: ['metrics.kneeSymmetry', 'kneeSymmetry'], unit: '%', range: { good: [92, 100], warn: [85, 100] } },
    { key: 'verticalOscillation', paths: ['metrics.verticalOscillation', 'verticalOscillation'], unit: '%', range: { good: [4, 9], warn: [0, 13] } },
  ],
  // [트레드밀/필드 구분 2026-09-05] sprint(5m/10m)·agility(5-0-5) 공용 —
  // crossMeasureContext.js buildProblemFocus()의 sprint/agility 분기(reactionTimeMs>300,
  // deceleration.decelTimeMs>600)와 같은 기준값으로 range를 맞춘다. avgVelocity/
  // peakVelocity/totalTime은 테스트 종류(5m/10m/505)마다 기준이 달라 range 생략 —
  // 카드에는 표시되지만 unknown 상태로 점수에는 반영하지 않는다.
  // [SprintReportDashboard 2026-09-07] 헤드라인 카드 3개(SprintReportDashboard.jsx의
  // summary.keyMetrics.slice(0,3))가 총 소요시간·최고속도·반응속도가 되도록 순서를
  // 맞춘다 — 라이브/업로드 결과 화면의 ResultRow 순서와도 동일.
  sprint: [
    { key: 'totalTime', paths: ['totalTimeMs'], unit: 'ms' },
    { key: 'peakVelocity', paths: ['peakVelocityMs'], unit: 'm/s' },
    // [2026-10] 출발 반응은 영상 프레임(약 33ms)+움직임 인식 지연+소리 출력 지연이 섞여 등급 기준(220/300ms)을 쓸 수 없다.
    //  등급 없이 값만 표시하고 같은 조건의 회차끼리 변화(작을수록 빠름)만 본다.
    { key: 'reactionTime', paths: ['reactionTimeMs'], unit: 'ms', better: 'lower' },
    { key: 'avgVelocity', paths: ['avgVelocityMs'], unit: 'm/s' },
    { key: 'decelTime', paths: ['deceleration.decelTimeMs'], unit: 'ms', range: { good: [0, 400], warn: [0, 600] } },
    // [2026-10] 10m 전체 지표(core/sprintMetrics.js) — 뒤쪽에 둬서 헤드라인 카드 3개 순서는 그대로 유지
    { key: 'peakVelocitySmooth', paths: ['analysis.peakVelocitySmoothMs'], unit: 'm/s', better: 'higher' },
    { key: 'maxAccel', paths: ['analysis.maxAccelMs2'], unit: 'm/s²', better: 'higher' },
    { key: 'firstHalf', paths: ['analysis.firstHalfMs'], unit: 'ms', better: 'lower' },
    { key: 'secondHalf', paths: ['analysis.secondHalfMs'], unit: 'ms', better: 'lower' },
    { key: 'speedMaintenance', paths: ['analysis.speedMaintenancePct'], unit: '%', better: 'higher' },
    // [2026-11-24] 직선 스프린트 수평 파워(교재 p.307) — 참고값, 등급 없음
    { key: 'horizontalPower5', paths: ['horizontalPower.p5'], unit: 'kg·m/s', better: 'higher' },
    { key: 'horizontalPower10', paths: ['horizontalPower.p10'], unit: 'kg·m/s', better: 'higher' },
  ],
  rom: [
    { key: 'rom', paths: ['summary.max_rom', 'summary.left_max_rom', 'summary.right_max_rom', 'summary.max_angle', 'maxAngle', 'angle', 'rom'], unit: '도' },
    // [2026-10] 기준은 romThresholds.js 한 곳에서 관리. 단위가 다른 leftRightDiffDeg(도) 경로는 % 지표에 섞이지 않게 뺐다.
    { key: 'asymmetry', paths: ['summary.symmetry_index_score', 'symmetry_index_score'], unit: '%', range: ROM_SYMMETRY_RANGE },
  ],
  one_rm: [
    { key: 'oneRM', paths: ['metrics.oneRM', 'estimatedOneRM', 'oneRM', 'summary.oneRM'], unit: 'kg' },
    { key: 'formulaSpread', paths: ['metadata.formulaSpreadKg', 'metadata.estimateStats.spreadKg', 'formulaSpreadKg'], unit: 'kg' },
    { key: 'meanVelocity', paths: ['metrics.meanVelocity', 'meanVelocity', 'vbt.meanVelocity'], unit: 'm/s' },
    { key: 'velocityLoss', paths: ['metrics.velocityLoss', 'velocityLoss', 'vbt.velocityLoss'], unit: '%', range: { good: [0, 20], warn: [0, 40] } }, // Pareja-Blanco 2017: 20%·40% 비교 연구 기준(15/30은 출처 미확인이어서 교체)
  ],
  vbt: [
    { key: 'meanVelocity', paths: ['metrics.meanVelocity', 'meanVelocity', 'vbt.meanVelocity'], unit: 'm/s' },
    { key: 'peakVelocity', paths: ['metrics.peakVelocity', 'peakVelocity', 'vbt.peakVelocity'], unit: 'm/s' },
    { key: 'peakPower', paths: ['metrics.peakPower', 'metrics.meanPower', 'peakPower', 'vbt.peakPower'], unit: 'W' },
    { key: 'rom', paths: ['metrics.rangeOfMotion'], unit: 'cm' },
    // [2026-11-24] 스내치·클린&저크 구간 분석(core/olyLiftAnalysis.js) — 참고값, 등급 없음. 첫 동작(스내치·클린) 기준.
    { key: 'olyPeakVelocity', paths: ['oly.lifts.0.peakVelocity'], unit: 'm/s', better: 'higher' },
    { key: 'olyBarTop', paths: ['oly.lifts.0.barTopHeightCm'], unit: 'cm' },
    { key: 'olyCatchDepth', paths: ['oly.lifts.0.catchDepthCm'], unit: 'cm' },
    { key: 'velocityLoss', paths: ['metrics.velocityLoss', 'velocityLoss', 'vbt.velocityLoss'], unit: '%', range: { good: [0, 20], warn: [0, 40] } }, // Pareja-Blanco 2017: 20%·40% 비교 연구 기준(15/30은 출처 미확인이어서 교체)
  ],
  // stance/squat는 이미 CMS 판정 모듈(singleLegStance.js/squatBiomechanics.js)이
  // normal/caution/risk로 확정한 결과라, 다른 타입처럼 원시 수치에 범위(range)를
  // 적용해 재판정하지 않는다 — status를 그대로 신뢰도로만 노출한다(status가
  // 있으므로 range 생략 시 unknown이 아니라 status 그대로 반영되도록 아래에서
  // status를 직접 넘긴다).
  stance: [
    { key: 'stanceHoldTime', paths: ['left.trials.0.holdTimeMs', 'right.trials.0.holdTimeMs'], unit: 'ms' },
  ],
  squat: [
    { key: 'squatDepth', paths: ['trials.0.thighInclineDeg'], unit: '도' },
    { key: 'squatTorsoLean', paths: ['trials.0.torsoLeanDeg'], unit: '도' },
    { key: 'squatKneeValgus', paths: ['trials.0.kneeValgusDeg'], unit: '도' },
  ],
});

export function normalizeTermKey(term) {
  return String(term || '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');
}

export function getLaymanTerm(termKey) {
  const mapped = TERM_LOOKUP[normalizeTermKey(termKey)];
  if (mapped) return mapped;
  const fallback = humanizeKey(termKey);
  return {
    key: String(termKey || 'unknown'),
    expert: fallback,
    label: fallback,
    description: '측정 결과에서 확인한 항목입니다.',
    category: 'general',
  };
}

export function scoreToStatus(score) {
  const n = toFiniteNumber(score);
  if (n == null) return STATUS.unknown;
  if (n >= 80) return STATUS.normal;
  if (n >= 60) return STATUS.caution;
  return STATUS.risk;
}

export function rangeToStatus(value, range) {
  const n = toFiniteNumber(value);
  if (n == null || !range) return STATUS.unknown;
  if (inRange(n, range.good)) return STATUS.normal;
  if (inRange(n, range.warn)) return STATUS.caution;
  return STATUS.risk;
}

export function toLaymanMetric(metricKey, value, options = {}) {
  const term = getLaymanTerm(metricKey);
  const numeric = options.abs ? Math.abs(Number(value)) : toFiniteNumber(value);
  const finalValue = numeric == null ? value : numeric;
  const status = options.status || (options.range ? rangeToStatus(finalValue, options.range) : STATUS.unknown);
  return {
    key: term.key,
    expertLabel: term.expert,
    label: options.label || term.label,
    description: options.description || term.description,
    category: term.category,
    value: finalValue,
    displayValue: formatMetricValue(finalValue, options.unit),
    unit: options.unit || '',
    status,
    score: status.score,
    // [결과시트 UI 2026-11-15] 눈금 막대를 그리기 위해 판정에 쓴 범위·좋은 방향을 함께 넘긴다(판정 자체는 그대로).
    range: options.range || null,
    better: options.better || null,
  };
}

export function inferReportType(report = {}) {
  // addSession 은 측정 페이로드를 { menu, data: payload } 로 감싸 저장한다.
  // 미러링 시 이 래퍼가 와도 페이로드 필드를 인식하도록 data 를 먼저 펼친 뒤
  // 최상위(menu/kind 등)로 덮어쓴다.
  const r = (report && typeof report.data === 'object' && report.data)
    ? { ...report.data, ...report }
    : report;
  const kind = String(r.kind || r.menu || r.reportType || '').toLowerCase();
  // [11번 심폐지구력 2026-11-13] 저장 기록(kind:'cardio_test')을 통합 리포트로도 쌓는다.
  if (kind.includes('cardio')) return 'cardio';
  // [시니어 2026-11-24] 저장 기록(kind:'senior_test')
  if (kind.includes('senior')) return 'senior';
  if (kind.includes('paps')) return 'paps';
  if (kind.includes('posture')) return 'posture';
  if (kind.includes('rom')) return 'rom';
  if (kind.includes('gait') || kind.includes('running')) return 'gait';
  // [트레드밀/필드 구분 2026-09-05] sprintAgility.js SprintTracker.finalize()가
  // kind:'sprint'|'agility' 를 채워 넘긴다 — 둘 다 같은 METRIC_DEFINITIONS.sprint로 채점.
  if (kind.includes('sprint') || kind.includes('agility')) return 'sprint';
  if (kind.includes('stance')) return 'stance';
  if (kind.includes('squat')) return 'squat';
  if (kind.includes('jump') || r.jumpType || r.rsi) return 'jump';
  // 통합 바벨 리프팅 페이로드(type:'lifting' + mode) — 모드로 세부 분류.
  if (r.type === 'lifting' || r.mode === 'lifting' || r.mode === 'vbt' || r.mode === 'onerm') {
    if (r.mode === 'onerm' || r.metrics?.oneRM != null) return 'one_rm';
    return 'vbt'; // 역도·VBT 모두 속도 기반 평가로 묶어 표시
  }
  if (kind.includes('jump') || r.heightCm != null) return 'jump';
  if (kind.includes('1rm') || r.estimatedOneRM != null || r.oneRM != null) return 'one_rm';
  if (kind.includes('vbt') || r.vbt || r.meanVelocity != null) return 'vbt';
  if (r.analysis?.frontal || r.analysis?.sagittal) return 'posture';
  if (r.summary?.max_angle || r.diagnosis) return 'rom';
  return 'general';
}

export function sanitizeReportPayload(value, options = {}) {
  const seen = new WeakSet();
  return sanitizeValue(value, seen, options);
}

// stance(SLST)/squat(오버헤드 딥 스쿼트)는 singleLegStance.js/squatBiomechanics.js가
// 이미 normal/caution/risk로 확정한 결과다. 그런데 extractKeyMetrics가 쓰는
// METRIC_DEFINITIONS의 stanceHoldTime/squat* 항목은 range가 없어 rangeToStatus가
// 전부 unknown을 반환 → computeScoreFromMetrics가 채점 가능한 지표를 하나도
// 못 찾아 null → 실제로는 위험/주의인 리포트도 점수 0·상태 "확인 필요"로
// 나오던 문제(2026-08-02 발견). 아래에서 이 두 타입은 raw 지표 재채점 대신
// 이미 확정된 report.status를 점수로 직접 환산해 우선 사용한다.
const JUDGED_STATUS_REPORT_TYPES = new Set(['stance', 'squat']);

// 상세 화면이 쓰는 점수 계산을 그대로 호출한다. undefined=전용 계산 없음(기존 경로), null=점수 없음.
function dedicatedDetailScore(report, reportType) {
  const r = (report && typeof report.data === 'object' && report.data && !Array.isArray(report.data))
    ? { ...report.data, ...report } : (report || {});
  if (reportType === 'stance') {
    if (r.valid === false) return null;
    const v = computeStanceScore(r);
    return v > 0 ? v : undefined; // 세부 판정이 없으면 확정 status 환산으로
  }
  if (reportType === 'squat') {
    if (r.valid === false) return null;
    const v = computeSquatScore(r, extractSquatMetrics(r));
    return v > 0 ? v : undefined;
  }
  // 원본 지표(metrics/biomech)가 없는 요약 전용 기록은 저장된 점수 필드를 쓰는 기존 경로로 둔다.
  if (reportType === 'gait') return (r.metrics || r.cadence != null) ? computeGaitScore(normalizeGaitMetrics(r), r.orientation) : undefined;
  if (reportType === 'jump') return r.biomech ? computeJumpScore(r) : undefined;
  return undefined;
}

export function buildSummaryData(report = {}, options = {}) {
  const reportType = options.reportType || inferReportType(report);
  const detailScore = dedicatedDetailScore(report, reportType);
  const judgedStatusScore = detailScore === undefined && JUDGED_STATUS_REPORT_TYPES.has(reportType) && STATUS[report.status]
    ? STATUS[report.status].score
    : null;
  // [2026-11-17] 스탠스·스쿼트·보행·점프는 상세 화면과 같은 계산(core/scoring.js 등)을 쓴다 — 목록·종합·회차 비교 점수 불일치 방지.
  const rawScore = detailScore !== undefined
    ? detailScore
    : (judgedStatusScore ?? firstDefinedPath(report, SCORE_PATHS) ?? computeScoreFromMetrics(report, reportType));
  const score = rawScore == null ? 0 : normalizeScore(rawScore);
  const status = rawScore == null ? STATUS.unknown : scoreToStatus(score);
  const keyMetrics = extractKeyMetrics(report, reportType);
  const topFindings = extractTopFindings(report, { reportType, keyMetrics, limit: options.limit || 3 });
  // [2026-11-25] 스프린트는 종목명(5m 왕복 달리기 등)을 제목에 붙여 같은 날 여러 번 측정해도 구분되게 한다.
  const title = options.title || ((reportType === 'sprint' && report?.testLabel)
    ? `${report.testLabel} 평가`
    : reportTitle(reportType));
  const measuredAt = normalizeDate(firstDefinedPath(report, MEASURED_AT_PATHS)) || new Date().toISOString();

  return {
    title,
    reportType,
    measuredAt,
    overallScore: score,
    status: status.key,
    statusLabel: status.label,
    keyMetrics,
    topFindings,
    recommendations: extractRecommendations(report, reportType, topFindings),
  };
}

export function buildUnifiedReportDocument(report = {}, options = {}) {
  const reportType = options.reportType || inferReportType(report);
  const member = normalizeMember(options.member || report.member || report.basic_info || {});
  const reportId = options.reportId || report.id || report.reportId || createReportId(reportType);
  const measuredAt = normalizeDate(firstDefinedPath(report, MEASURED_AT_PATHS)) || new Date().toISOString();
  const rawData = sanitizeReportPayload(report);
  const summary = options.summary || buildSummaryData(report, { reportType });
  const share = extractKakaoSummary({ summary, member }, options.share || {});

  return {
    schemaVersion: 'mg-report-v1',
    reportId,
    userId: member.id || options.userId || '',
    reportType,
    member,
    measuredAt,
    createdAt: options.createdAt || new Date().toISOString(),
    storagePolicy: {
      videoStored: false,
      videoStoragePath: null,
      storesResultDataOnly: true,
    },
    raw: {
      data: rawData,
      media: {
        videoStored: false,
        hasLocalVideo: hasVideoReference(report),
      },
    },
    summary,
    share,
  };
}

export function extractKakaoSummary(reportOrDocument = {}, options = {}) {
  const looksLikeSummary = reportOrDocument
    && (reportOrDocument.overallScore != null || Array.isArray(reportOrDocument.topFindings));
  const summary = reportOrDocument.summary
    || (looksLikeSummary ? reportOrDocument : buildSummaryData(reportOrDocument, options));
  const member = normalizeMember(options.member || reportOrDocument.member || {});
  const topFindings = (summary.topFindings || []).slice(0, 3);
  const score = normalizeScore(summary.overallScore ?? summary.score);
  const status = scoreToStatus(score);
  const findingText = topFindings.map((item) => item.text).filter(Boolean);
  const description = options.description
    || `${status.label} · ${score}/100 · ${findingText.join(' / ') || '핵심 지표를 확인하세요.'}`;

  return {
    title: options.title || '몸가짐CMS 측정 결과 요약',
    memberName: member.name || options.memberName || '',
    reportType: summary.reportType || options.reportType || 'report',
    measuredAt: summary.measuredAt || options.measuredAt || '',
    score,
    status: status.key,
    statusLabel: status.label,
    topFindings,
    description,
    webUrl: options.webUrl || '',
    imageUrl: options.imageUrl || '',
  };
}

function originFromUrl(url) {
  if (!url) return '';
  try { return new URL(url).origin; }
  catch (e) { return ''; }
}

export function resolveChannelPopupUrl(sourceUrl = '') {
  const origin = originFromUrl(sourceUrl)
    || (typeof window !== 'undefined' ? window.location?.origin : '')
    || MOMGAGYM_PUBLIC_URL;
  return `${origin}${MOMGAGYM_CHANNEL_POPUP_PATH}`;
}

export function buildKakaoFeedTemplate(summaryInput = {}, options = {}) {
  const summary = summaryInput.topFindings ? summaryInput : extractKakaoSummary(summaryInput, options);
  const score = summary.overallScore ?? summary.score ?? 0;
  const findings = (summary.topFindings || [])
    .slice(0, 3)
    .map((finding, index) => `${index + 1}. ${finding.text}`)
    .join('\n');
  const header = summary.title || '몸가짐CMS 측정 결과 요약';
  const scoreLine = `${summary.statusLabel || ''} · 종합 ${score}/100`.trim();
  const blogUrl = resolveChannelPopupUrl(options.webUrl || summary.webUrl);
  const text = clampText(`${header}\n${scoreLine}${findings ? `\n${findings}` : ''}\n몸가짐 트레이너와 상담 후 운동하세요.`, 280);

  return {
    objectType: 'text',
    text,
    buttonTitle: '블로그 보기',
    link: {
      mobileWebUrl: blogUrl,
      webUrl: blogUrl,
    },
  };
}

export function shareSummaryToKakao(summaryInput, options = {}) {
  const Kakao = options.Kakao || (typeof window !== 'undefined' ? window.Kakao : null);
  if (!Kakao) throw new Error('Kakao SDK가 로드되지 않았습니다.');

  if (options.javascriptKey && typeof Kakao.init === 'function') {
    const initialized = typeof Kakao.isInitialized === 'function' ? Kakao.isInitialized() : false;
    if (!initialized) Kakao.init(options.javascriptKey);
  }

  if (!Kakao.Share?.sendDefault) {
    throw new Error('Kakao Share API를 사용할 수 없습니다.');
  }

  const template = buildKakaoFeedTemplate(summaryInput, options);
  return Kakao.Share.sendDefault(template);
}

// stance/squat 전용 — squatMetricStatus()/stanceMetricStatus()가 돌려주는
// 문자열('normal'|'caution'|'risk'|'observed'|'unknown')을 공용 STATUS 토큰으로.
const JUDGED_METRIC_STATUS_MAP = {
  normal: STATUS.normal,
  caution: STATUS.caution,
  risk: STATUS.risk,
  observed: STATUS.observed,
  unknown: STATUS.unknown,
};

// [측정 결과리포트 공유 2026-08-19] extractSquatMetrics()가 "권위 소스"(무릎·
// 골반=정면, 팔=측면, 상체=torsoLeanSource, 깊이=양쪽 중 더 나쁜 값) 규칙으로
// 이미 뽑아둔 대표값 + squatMetricStatus()가 이미 확정한 상태(재현성/즉시확정)를
// 그대로 카드로 옮긴다 — 아래 METRIC_DEFINITIONS.squat(구버전, trials.0.*)처럼
// range로 재채점하지 않는다(재채점하면 range가 없어 전부 "확인 필요"가 됨 +
// trials[0]은 항상 정면 시행이라 상체기울기처럼 측면이 권위 소스인 지표는 값
// 자체도 틀리게 나온다).
function extractSquatKeyMetrics(report) {
  const m = extractSquatMetrics(report);
  return [
    ['squatDepth', m.depthDeg, 'depth_'],
    ['squatTorsoLean', m.torsoLeanDeg, 'torso_lean_'],
    ['squatKneeValgus', m.kneeValgusDeg, 'knee_valgus_'],
    ['squatPelvicTilt', m.pelvicTiltDeg, 'pelvic_tilt_'],
    ['squatArmDrop', m.armDropDeg, 'arm_drop_'],
  ]
    .filter(([, value]) => value != null)
    .map(([key, value, flagPrefix]) => toLaymanMetric(key, value, {
      unit: '도',
      status: JUDGED_METRIC_STATUS_MAP[squatMetricStatus(report, flagPrefix)] || STATUS.unknown,
    }));
}

// stance(SLST)도 위와 동일한 이유 — legMetrics()/stanceMetricStatus()가 이미
// 확정한 다리별(왼발/오른발) 유지시간·골반기울기를 그대로 옮긴다. report.left/
// report.right는 evaluateSingleLegStanceWithEyes()가 하위 호환으로 얹어주는
// 눈뜨고(eyesOpen) 조건 대표값(파일 상단 singleLegStance.js 주석 참고).
function extractStanceKeyMetrics(report) {
  const out = [];
  [['Left', report?.left], ['Right', report?.right]].forEach(([side, leg]) => {
    if (!leg) return;
    const m = legMetrics(leg);
    if (m.holdMs != null) {
      out.push(toLaymanMetric(`stanceHoldTime${side}`, Math.round(m.holdMs / 100) / 10, {
        unit: '초',
        status: JUDGED_METRIC_STATUS_MAP[stanceMetricStatus(leg, 'hold_time_', 'hold_time_insufficient')] || STATUS.unknown,
      }));
    }
    if (m.pelvicTiltDeg != null) {
      out.push(toLaymanMetric(`stancePelvicTilt${side}`, m.pelvicTiltDeg, {
        unit: '도',
        status: JUDGED_METRIC_STATUS_MAP[stanceMetricStatus(leg, 'pelvic_tilt_')] || STATUS.unknown,
      }));
    }
  });
  return out;
}

export function extractKeyMetrics(report = {}, reportType = inferReportType(report)) {
  // [측정 결과리포트 공유 2026-08-19] JUDGED_STATUS_REPORT_TYPES(위 주석 참고)와
  // 동일한 이유로, 종합 점수뿐 아니라 개별 지표 카드도 stance/squat는 range 기반
  // rangeToStatus 재채점 대신 이미 확정된 판정을 그대로 쓴다. 이 분기가 없던
  // 동안엔 아래 METRIC_DEFINITIONS.squat/stance에 range가 없어 모든 카드가 값과
  // 무관하게 "확인 필요"로만 표시됐다(카카오톡 리포트 공유 실사용 신고로 발견).
  // 심폐지구력은 판정(신호등) 없이 값만 보여준다 — 추정값이라 정상/위험으로 나누지 않는다.
  if (reportType === 'cardio') {
    return cardioHistoryMetrics(report).map((m) => ({ key: m.key, label: m.label, value: m.value, displayValue: m.displayValue, unit: m.unit, status: STATUS.unknown }));
  }
  if (reportType === 'senior') {
    return seniorHistoryMetrics(report).map((m) => ({ key: m.key, label: m.label, value: m.value, displayValue: m.displayValue, unit: m.unit, status: m.key === 'value' && report.status ? (STATUS[report.status] || STATUS.unknown) : STATUS.unknown }));
  }
  if (reportType === 'paps') {
    return papsHistoryMetrics(report).map((m) => ({ key: m.key, label: m.label, value: m.value, displayValue: m.displayValue, unit: m.unit, status: STATUS.unknown }));
  }
  if (reportType === 'squat') return extractSquatKeyMetrics(report);
  if (reportType === 'stance') return extractStanceKeyMetrics(report);

  const definitions = METRIC_DEFINITIONS[reportType] || [];
  return definitions
    .map((definition) => {
      const raw = firstDefinedPath(report, definition.paths);
      if (raw == null || raw === '') return null;
      const value = definition.abs ? Math.abs(Number(raw)) : raw;
      // [2026-10] 걷기/달리기는 케이던스로 구분해 기준을 따로 적용한다(gaitMode.js).
      let range = definition.range;
      if (reportType === 'gait' && (definition.key === 'cadence' || definition.key === 'stancePct' || definition.key === 'verticalOscillation')) {
        const cad = firstDefinedPath(report, ['metrics.cadence', 'cadence']);
        const gm = firstDefinedPath(report, ['metrics.gaitMode']);
        range = definition.key === 'cadence' ? cadenceRangeFor(cad, gm)
          : definition.key === 'verticalOscillation' ? verticalOscRangeFor(cad, gm)
          : (stanceRangeFor(cad, gm) || undefined);
      }
      return toLaymanMetric(definition.key, value, {
        unit: definition.unit,
        range,
        abs: definition.abs,
        better: definition.better,
      });
    })
    .filter(Boolean);
}

export function extractTopFindings(report = {}, options = {}) {
  const reportType = options.reportType || inferReportType(report);
  const keyMetrics = options.keyMetrics || extractKeyMetrics(report, reportType);
  const limit = options.limit || 3;
  const focusFindings = extractProblemFocusFindings(report);
  const metricFindings = keyMetrics
    .filter((metric) => metric.status?.key !== 'unknown')
    .sort((a, b) => (b.status?.rank || 0) - (a.status?.rank || 0))
    .map((metric) => ({
      level: metric.status.key,
      status: metric.status.key,
      statusLabel: metric.status.label,
      text: `${metric.label} ${metric.displayValue}${metric.unit ? metric.unit : ''} · ${metric.status.label}`,
      metricKey: metric.key,
    }));

  const findings = [...focusFindings, ...metricFindings]
    .filter((item) => item?.text)
    .filter(uniqueByText)
    .slice(0, limit);

  if (findings.length) return findings.map((item, index) => ({ rank: index + 1, ...item }));

  if (keyMetrics.length) {
    return [{
      rank: 1,
      level: 'unknown',
      status: 'unknown',
      statusLabel: '확인 필요',
      text: '핵심 수치는 저장됐고, 정상 범위 판정은 별도 기준 비교가 필요합니다.',
    }];
  }

  return [{
    rank: 1,
    level: 'normal',
    status: 'normal',
    statusLabel: '정상',
    text: `${reportTitle(reportType)}에서 큰 위험 신호는 확인되지 않았습니다.`,
  }];
}

function sanitizeValue(value, seen, options, key = '') {
  if (value == null) return value;
  if (shouldDropValue(key, value)) return undefined;
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value
      .map((item) => sanitizeValue(item, seen, options, key))
      .filter((item) => item !== undefined);
  }
  if (typeof value !== 'object') return value;
  if (seen.has(value)) return undefined;
  seen.add(value);

  const out = {};
  Object.entries(value).forEach(([childKey, childValue]) => {
    if (shouldDropValue(childKey, childValue)) return;
    const sanitized = sanitizeValue(childValue, seen, options, childKey);
    if (sanitized !== undefined) out[childKey] = sanitized;
  });
  seen.delete(value);
  return out;
}

function shouldDropValue(key, value) {
  const normalized = normalizeTermKey(key);
  if (VIDEO_FIELD_NAMES.has(normalized)) return true;
  if (/(^|[^a-z])video([^a-z]|$)/i.test(String(key || ''))) return true;
  if (isBlobLike(value) || isMediaStreamLike(value)) return true;
  if (typeof value === 'string' && value.startsWith('blob:') && /url/i.test(String(key || ''))) return true;
  return false;
}

function isBlobLike(value) {
  if (!value || typeof value !== 'object') return false;
  const hasBlob = typeof Blob !== 'undefined' && value instanceof Blob;
  const hasFile = typeof File !== 'undefined' && value instanceof File;
  return hasBlob || hasFile;
}

function isMediaStreamLike(value) {
  return Boolean(value && typeof value === 'object' && typeof value.getTracks === 'function');
}

function extractProblemFocusFindings(report) {
  const focus = report.problem_focus || report.problemFocus || report.summary?.problemFocus;
  if (!focus) return [];
  const items = [
    ...(Array.isArray(focus.issues) ? focus.issues : []),
    ...(Array.isArray(focus.items) ? focus.items : []),
  ];
  if (!items.length && focus.primaryFinding) {
    items.push({ level: focus.severity || 'normal', text: focus.primaryFinding });
  }
  return items.map((item) => {
    const level = normalizeLevel(item.level || item.status || focus.severity);
    return {
      level,
      status: level,
      statusLabel: STATUS[level]?.label || STATUS.unknown.label,
      text: item.text || item.message || item.label,
    };
  });
}

function extractRecommendations(report, reportType, findings) {
  const recommendation = report.problem_focus?.recommendedNextCheck
    || report.integrated_assessment?.recommendations?.[0]
    || report.recommendation
    || defaultRecommendation(reportType, findings?.[0]?.status);
  return [recommendation].filter(Boolean);
}

export function defaultRecommendation(reportType, status) {
  if (status === 'normal') return '현재 패턴을 기준으로 다음 측정에서 변화 추이를 확인하세요.';
  if (reportType === 'jump') return '착지 대칭, 하체 근력, 발목-무릎-골반 정렬을 함께 확인하세요.';
  if (reportType === 'posture') return '자세 정렬과 ROM 제한이 함께 나타나는지 교차 확인하세요.';
  if (reportType === 'rom') return '좌우 가동범위 차이가 반복되는지 같은 조건으로 재측정하세요.';
  if (reportType === 'gait') return '반복 보행에서 같은 비대칭이 유지되는지 확인하세요.';
  if (reportType === 'sprint') return '반응 시간·감속 구간이 반복 측정에서도 비슷한 패턴인지 확인하세요.';
  if (reportType === 'stance') return '자세·ROM 리포트에서 좌우 비대칭의 정렬적 원인을 함께 확인하세요.';
  if (reportType === 'squat') return '한다리서기·ROM 리포트와 함께 좌우 정렬·가동성 원인을 확인하세요.';
  return '핵심 지표를 다음 측정과 비교해 변화 추이를 확인하세요.';
}

const MIN_SCORED_METRICS = 2;
function computeScoreFromMetrics(report, reportType) {
  const metrics = extractKeyMetrics(report, reportType);
  const scored = metrics.filter((metric) => metric.status?.key !== 'unknown');
  // [2026-11-17] 판정 지표가 1개뿐이면 종합 점수를 만들지 않는다. 점프(골반 불균형 1개)·스프린트(감속 1개)·ROM(좌우차 1개)·
  //  VBT(속도 손실 1개)는 그 한 지표가 정상이면 높이·속도·가동범위와 무관하게 '100점 정상'이 나와 점수를 믿을 수 없었다.
  //  점수 없음 → 화면은 값과 회차 변화만 보여주고 '확인 필요'로 표시한다(측정 정직성).
  if (scored.length < MIN_SCORED_METRICS) return null;
  return Math.round(scored.reduce((sum, metric) => sum + metric.status.score, 0) / scored.length);
}

function firstDefinedPath(object, paths = []) {
  for (const path of paths) {
    const value = getByPath(object, path);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

function getByPath(object, path) {
  return String(path || '').split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), object);
}

function toFiniteNumber(value) {
  if (value === '' || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeScore(value) {
  const n = toFiniteNumber(value);
  if (n == null) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function inRange(value, range) {
  return Array.isArray(range) && value >= range[0] && value <= range[1];
}

function formatMetricValue(value, unit = '') {
  const n = toFiniteNumber(value);
  if (n == null) return String(value ?? '-');
  if (Number.isInteger(n)) return String(n);
  // [2026-12-08] 속도(m/s)·단위 없는 비율값(EUR·RSI 등)은 0.95가 '1'로 보이지 않게 소수 2자리까지 보여준다.
  if ((unit === 'm/s' || unit === '') && Math.abs(n) < 10) return String(Math.round(n * 100) / 100);
  return String(Math.round(n * 10) / 10);
}

function humanizeKey(key) {
  return String(key || '측정 항목')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function normalizeMember(member = {}) {
  return {
    id: member.id || member.memberId || '',
    name: member.name || member.memberName || '회원',
    isVirtual: member.isVirtual === true || member.isVirtualMember === true,
  };
}

function normalizeDate(value) {
  if (!value) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value?.toDate === 'function') return value.toDate().toISOString();
  return String(value);
}

function reportTitle(reportType) {
  const titles = {
    posture: '자세·체형 평가',
    rom: '관절 가동범위 평가',
    jump: '점프·반응 탄성 평가',
    gait: '보행·러닝 평가',
    sprint: '스프린트·아질리티 평가',
    one_rm: '최대 근력 평가',
    vbt: '운동 속도 기반 근력 평가',
    cardio: '심폐지구력(VO2max) 평가',
    senior: '시니어 기능 테스트 평가',
    paps: 'PAPS 체력평가',
    general: '측정 결과 평가',
  };
  return titles[reportType] || titles.general;
}

function normalizeLevel(level) {
  const key = String(level || '').toLowerCase();
  if (key === 'risk' || key === 'danger' || key === 'red') return 'risk';
  if (key === 'caution' || key === 'warning' || key === 'attention' || key === 'yellow') return 'caution';
  if (key === 'normal' || key === 'good' || key === 'green') return 'normal';
  return 'unknown';
}

function uniqueByText(item, index, list) {
  return list.findIndex((other) => other?.text === item?.text) === index;
}

function hasVideoReference(report = {}) {
  return Boolean(
    report.videoBlob
    || report.videoUrl
    || report.previewVideoUrl
    || report.hasVideo
    || report.videoMetrics?.overlayRecorded
  );
}

function createReportId(reportType) {
  return `${reportType || 'report'}_${Date.now()}`;
}

function clampText(text, maxLength) {
  const value = String(text || '');
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}
