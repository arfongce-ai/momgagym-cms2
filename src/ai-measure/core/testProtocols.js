// ai-measure/core/testProtocols.js
// ════════════════════════════════════════════════════════════════════════
//  목적별 측정 조합(프로토콜) 정의 — 데이터만 둔다(순수·화면 없음). 2026-12-07
//
//  배경: 점프 하나만 봐서는 "근육의 힘으로 뛰는지 / 반동·탄성으로 뛰는지 / 좌우가 같은지"를 알 수 없다.
//  그래서 운동 목적(문진 goal: pain·posture·fitness·performance·rts)에 맞는 2~4개 테스트를 묶어
//  순서대로 재고, 같은 날 기록끼리 교차 분석한다(protocolAnalysis.js).
//
//  근거 원칙(이 앱의 기존 방침을 따름 — 출처 없는 규준 숫자는 판정 기준으로 쓰지 않는다)
//   · 근거 등급을 "조합 전체"와 "분석 규칙"에 각각 붙인다.
//       A = 교재·공식 기준(이 앱에 이미 반영된 것: 교재 p.313 EUR, 국민체력100, CDC STEADI, PAPS 등급표)
//       B = 동료심사 연구·종설로 확인한 것(아래 EVIDENCE 에 식별자 기록)
//       C = 현장 설계(조합 구성·순서는 센터의 설계이며 조합 자체를 직접 검증한 연구는 없음)
//   · 조합을 짠 것만으로 효과가 검증된 것은 아니다. 개별 분석 규칙(비율·좌우 대칭 등)에 근거가 있어도
//     "조합"의 등급은 보수적으로 매긴다. 판정은 보조이며 최종 판단은 트레이너 몫이다.
//   · 확인하지 못한 수치(활동수준별 점프 높이 규준, 양측성 결손 정상범위, RSI 등급표, 피로 5~10% 하락 등)는
//     넣지 않았다. 대신 같은 사람의 기준선 대비 변화를 본다.
// ════════════════════════════════════════════════════════════════════════

export const EVIDENCE_LEVEL = Object.freeze({
  A: { key: 'A', label: '교재·공식 기준', hint: '교재 또는 공식 기준표에 있는 방법입니다.' },
  B: { key: 'B', label: '연구 근거', hint: '동료심사 연구·종설로 확인한 방법입니다. 대상·조건이 달라 그대로 적용되지 않을 수 있습니다.' },
  C: { key: 'C', label: '현장 설계', hint: '센터의 현장 설계입니다. 조합 자체를 검증한 연구는 확인하지 못했습니다. 참고로만 쓰세요.' },
});

// 근거 레지스트리 — 확인한 것만 적는다(식별자로 직접 찾아볼 수 있게).
export const EVIDENCE = Object.freeze({
  haff_eur: {
    level: 'A', cite: '교재(Haff & Dumke) p.313 · 표 12.6 — EUR=CMJ÷SJ, 종목별 규준(McGuigan 외)',
    supports: 'EUR 계산식과 종목별 평균 비교', limits: '선수 집단 규준이며 일반 회원 규준이 아닙니다. 높이 기반 계산입니다(힘판 실측 아님).',
  },
  mcguigan_2006: {
    level: 'B', cite: 'McGuigan 외 2006, J Strength Cond Res — EUR: 종목·훈련 시기 효과 (ro.ecu.edu.au/ecuworks/1874)',
    supports: '종목·훈련 시기에 따라 EUR 이 달라짐', limits: '집단 평균 연구입니다. 한 사람의 EUR 로 훈련 방향을 정하는 근거는 아닙니다.',
  },
  vanhooren_2017: {
    level: 'B', cite: 'Van Hooren & Zolotarjova 2017, J Strength Cond Res — CMJ·SJ 차이의 기전 종설',
    supports: 'CMJ와 SJ의 차이는 탄성 에너지 외에도 여러 요인이 섞여 있음', limits: '차이가 크다고 곧 "탄성이 좋다/나쁘다"로 단정할 수 없습니다.',
  },
  kozinc_2021: {
    level: 'B', cite: 'Kozinc 외 2021, Int J Environ Res Public Health 18(22):11754 — 배구 선수에서 EUR 의 활용성에 의문',
    supports: 'EUR 단독으로 훈련 처방을 정하면 안 된다는 경고', limits: '배구 선수 대상 연구입니다.',
  },
  flanagan_2008: {
    level: 'B', cite: 'Flanagan & Comyns 2008, Strength Cond J 30(5) — 접지시간과 RSI 로 빠른 SSC 훈련 최적화 (DOI 10.1519/SSC.0b013e318187e25b)',
    supports: '빠른 SSC(짧은 접지)와 느린 SSC(CMJ)는 따로 평가·훈련', limits: '접지시간 기준은 전문가 합의 수준이며, 폰 영상 접지시간은 힘판보다 거칩니다.',
  },
  grindem_2016: {
    level: 'B', cite: 'Grindem 외 2016, Br J Sports Med — Delaware-Oslo ACL 코호트 (PMC4912389)',
    supports: '복귀 전 근력·한발 점프 검사에서 좌우 지수(LSI) 90% 이상 기준을 통과하지 못한 군에서 재손상이 더 많았음',
    limits: 'ACL 재건술 후 환자 대상입니다. 일반 회원의 좌우 차이에 그대로 쓰는 임상 기준은 아닙니다.',
  },
  wellsandt_2017: {
    level: 'B', cite: 'Wellsandt 외 2017, J Orthop Sports Phys Ther 47(5):334-338 — LSI 가 무릎 기능을 과대평가할 수 있음 (PubMed 28355978)',
    supports: '다치지 않은 쪽이 이미 약해졌으면 LSI 가 좋아 보일 수 있음', limits: '부상 전 기준값이 있으면 그것과 함께 보세요.',
  },
  hop_lsi_pmc5834373: {
    level: 'B', cite: 'ACL 재건 6개월 시점 복귀 기준 연구 (PMC5834373) — 단일·삼중·6m 타임드 홉의 LSI 가 12개월 복귀 여부를 설명',
    supports: '홉 검사 LSI 를 복귀 판단에 함께 쓰는 근거', limits: '6m 타임드 홉은 이 앱에 없습니다. 단독 판정 금지.',
  },
  hop_lsi_adolescent_pmc9842113: {
    level: 'B', cite: '청소년·젊은 성인 ACL 재손상 연구 (PMC9842113) — 90% 기준이 재손상 고위험군을 가려내지 못함',
    supports: '90% 기준 통과가 안전 보장이 아님', limits: '대상이 청소년·젊은 운동선수입니다.',
  },
  claudino_2017: {
    level: 'B', cite: 'Claudino 외 2017, J Sci Med Sport 20(4):397-402 — CMJ 로 신경근 상태(피로·초과회복) 모니터링 메타분석',
    supports: '여러 번 뛴 평균 점프 높이가 최고값보다 피로 변화를 더 민감하게 반영', limits: '고정된 하락 % 기준은 없습니다. 같은 사람의 기준선과 비교하세요.',
  },
  steadi: {
    level: 'A', cite: 'CDC STEADI — 30초 의자 일어서기·TUG(12초 이상 낙상 위험) 낙상 위험 선별 (앱 core/seniorTests.js 에 반영)',
    supports: '낙상 위험 선별 3종(의자 일어서기·TUG·균형)', limits: '선별 도구이며 진단이 아닙니다. 이 앱의 한다리서기는 STEADI 4단계 균형검사와 같지 않습니다.',
  },
  kook100: {
    level: 'A', cite: '국민체력100 성인 인증기준 항목별 기준(앱 core/adultNorms.js, 대표님 확인 2026-11-25)',
    supports: '앉아윗몸앞으로굽히기·상대악력·제자리멀리뛰기 항목별 등급 기준', limits: '최종 1~6등급은 전 종목을 재야 정해집니다.',
  },
  paps: {
    level: 'A', cite: 'PAPS 등급표(앱 core/papsNorms.js)', supports: '학년·성별 등급 판정', limits: '학년·성별 입력이 있을 때만 등급을 냅니다.',
  },
  rom_textbook: {
    level: 'A', cite: '교재 ROM 측정법 요약(프로젝트 문서 2026-11-25~26 — 어깨·팔꿈치·엉덩관절·무릎·발목)',
    supports: '관절별 측정 자세·방법', limits: '관절 조합(하지 체인 등)의 묶음 자체는 센터 설계입니다.',
  },
  pareja_blanco_2017: {
    level: 'B', cite: 'Pareja-Blanco 외 2017 — 세트 중 속도 손실 20% vs 40% 비교(앱 unifiedReport.js 에 반영)',
    supports: '속도 손실 20%·40% 구분', limits: '훈련 효과 비교 연구이며 개인 위험 판정이 아닙니다.',
  },
  lab_manual_cardio: {
    level: 'A', cite: '교재 Laboratory Manual for Exercise Physiology 8장 · 장비별 VO2max 추정(앱 core/cardioTest.js 에 반영)',
    supports: '현장·장비 심폐 테스트의 방법과 VO2max 추정 방식', limits: '추정값이며 실험실 측정(가스분석)과 다릅니다. 같은 장비·같은 방법끼리 비교할 때 가장 정확합니다.',
  },
  center_design: {
    level: 'C', cite: '몸가짐운동센터 현장 설계(2026-12-07)',
    supports: '목적별 테스트 순서·묶음', limits: '조합 자체를 직접 검증한 연구는 확인하지 못했습니다.',
  },
});

// goal 키는 문진(memberIntake.js GOAL_OPTIONS)과 같다: pain · posture · fitness · performance · rts
export const GOAL_LABEL = Object.freeze({
  pain: '통증·불편함 개선', posture: '체형·자세 교정', fitness: '기초체력·다이어트',
  performance: '스포츠 퍼포먼스', rts: '부상·수술 후 복귀 확인',
});

// 단계(step) 매칭 규칙
//  · tab: 측정 메뉴 id(registry.js) — 단계를 눌렀을 때 여는 탭
//  · type: 측정 기록의 type(measureHistoryService: jump·sprint·rom·gait·stance·squat·vbt·one_rm·cardio_test·senior_test·paps_test…)
//  · keys: 세부 테스트 키(measureSubtype.subtypeOf 의 key) 중 하나와 정확히 같음
//  · prefix / includes: 키가 이 문자열로 시작 / 포함(ROM 'HIP:STANDING', 보행 'run:side' 등)
//  · open: 단계를 열 때 허브에 넘길 초기 선택(현재는 점프·멀리뛰기 세부 종류만 지원)
const J = (id, label, key, tip, leg) => ({
  id, label, tab: ['sbj', 'shjf', 'shjm', 'shjl', 'thop', 'chop'].includes(key) ? 'broadjump' : 'jump',
  type: 'jump', keys: [leg ? `${key}:${leg}` : key], tip,
  open: { jumpSubType: key, ...(leg ? { leg } : {}) },
});

export const PROTOCOLS = Object.freeze([
  // ───────────────── 점프(6번) ─────────────────
  {
    id: 'jump-power-profile', tab: 'jump', goals: ['performance', 'fitness'], level: 'B',
    title: '파워 프로파일 (SJ → CMJ → DJ)',
    summary: '순수 근력(SJ)·느린 반동(CMJ)·빠른 반동(DJ)을 따로 재서 어디가 약한지 봅니다.',
    who: '기록·점프력 향상이 목표인 선수·동호인 (점프 훈련에 익숙한 사람)',
    steps: [
      J('sj', 'SJ 스쿼트 점프', 'sj', '앉은 자세에서 2~3초 멈춘 뒤 점프 · 손은 허리에 고정(팔 스윙은 높이를 부풀림) · 연습 1회 후 2~3회'),
      J('cmj', 'CMJ 반동 점프', 'cmj', '같은 방식(손 허리)으로 2~3회 · SJ와 같은 날 측정해야 비교됨'),
      J('dj', 'DJ 드롭 점프', 'dj', '낮은 박스(20~30cm)에서 시작 · 착지 즉시 재도약 · 접지시간을 짧게'),
    ],
    analyses: ['eur', 'ssc'], evidence: ['haff_eur', 'mcguigan_2006', 'vanhooren_2017', 'kozinc_2021', 'flanagan_2008'],
    cautions: ['EUR 한 숫자로 "근력 부족/탄성 부족"을 단정하지 않습니다. 같은 사람의 변화로 보세요.', '측정 순서: 신경계 피로를 줄이려면 SJ → CMJ → DJ 순서가 좋습니다.'],
  },
  {
    id: 'jump-return-symmetry', tab: 'jump', goals: ['rts', 'pain'], level: 'B',
    title: '복귀 확인 · 좌우 비교 (CMJ → 한발 왼 → 한발 오)',
    summary: '양발 CMJ 와 한발 점프(좌·우)로 좌우 차이(LSI)를 봅니다.',
    who: '하체 부상·수술 후 복귀를 확인하는 사람, 편측 종목(축구·테니스 등) 선수',
    steps: [
      J('cmj', 'CMJ 양발', 'cmj', '손은 허리에 고정, 2~3회'),
      J('slj-L', 'SLJ 한발 · 왼발', 'slj', '안전한 곳에서 천천히 · 균형을 잃으면 중단', 'left'),
      J('slj-R', 'SLJ 한발 · 오른발', 'slj', '왼발과 같은 조건(같은 시간대·같은 신발)', 'right'),
    ],
    analyses: ['lsi'], evidence: ['grindem_2016', 'wellsandt_2017', 'hop_lsi_adolescent_pmc9842113'],
    cautions: ['90% 미만이면 "추가 확인 필요" 표시일 뿐입니다. 의사·재활 전문가 판단을 대신하지 않습니다.', '통증·불안정감이 있으면 한발 점프는 건너뛰세요.'],
  },
  {
    id: 'jump-readiness', tab: 'jump', goals: ['performance', 'fitness'], level: 'B',
    title: '컨디션 점검 · 피로 추적 (CMJ 기준선 비교)',
    summary: '오늘 CMJ 를 내 평소 기록(기준선)과 비교해 평소 범위를 벗어났는지 봅니다.',
    who: '대회 시즌·고강도 훈련 주기에 있는 사람 (주 1~2회 빠른 점검)',
    steps: [J('cmj', 'CMJ 반동 점프', 'cmj', '매번 같은 조건(손 허리·같은 시간대)으로 3회, 평균을 사용')],
    analyses: ['baseline'], evidence: ['claudino_2017'],
    cautions: ['고정된 "몇 % 하락 = 피로" 기준은 근거가 없어 쓰지 않습니다. 내 기준선의 변동 범위와 비교합니다.', '기준선은 이전 CMJ 기록이 3회 이상 있어야 계산됩니다.'],
  },
  {
    id: 'jump-safe-basic', tab: 'jump', goals: ['fitness', 'posture', 'pain'], level: 'C',
    title: '기초 점프 · 안전형 (SJ → CMJ)',
    summary: '박스 낙하·한발 착지 없이 하체 반동 사용만 안전하게 봅니다.',
    who: '점프가 익숙하지 않은 일반 회원·시니어·유소년',
    steps: [
      J('sj', 'SJ 스쿼트 점프', 'sj', '가벼운 높이로, 착지 자세(무릎이 모이지 않게) 먼저 확인'),
      J('cmj', 'CMJ 반동 점프', 'cmj', '반동 타이밍이 어색하면 SJ 와 비슷하게 나옵니다 — 정상입니다'),
    ],
    analyses: ['eur'], evidence: ['haff_eur', 'center_design'],
    cautions: ['점프 시 통증·어지러움이 있으면 중단하고 트레이너에게 알리세요.'],
  },

  // ───────────────── 제자리멀리뛰기(7번) ─────────────────
  {
    id: 'hop-return-battery', tab: 'broadjump', goals: ['rts'], level: 'B',
    title: '홉 복귀 배터리 (한발멀리뛰기 → 트리플 → 크로스오버, 좌·우)',
    summary: '한발 홉 3종을 좌우로 재서 종목마다 좌우 차이(LSI)를 봅니다.',
    who: '하체 부상·수술 후 복귀 단계에서 트레이너·재활 전문가와 함께 확인하는 사람',
    steps: [
      J('shjf-L', '한발멀리뛰기 정면 · 왼발', 'shjf', '옆에서 촬영 · 연습 1회 후 측정', 'left'),
      J('shjf-R', '한발멀리뛰기 정면 · 오른발', 'shjf', '왼발과 같은 조건', 'right'),
      J('thop-L', '트리플 홉 · 왼발', 'thop', '3번 뛰고 마지막에 2초 버티기', 'left'),
      J('thop-R', '트리플 홉 · 오른발', 'thop', '왼발과 같은 조건', 'right'),
      J('chop-L', '크로스오버 홉 · 왼발', 'chop', '중앙선 테이프 · 선 넘었는지는 측정자가 확인', 'left'),
      J('chop-R', '크로스오버 홉 · 오른발', 'chop', '왼발과 같은 조건', 'right'),
    ],
    analyses: ['lsi'], evidence: ['hop_lsi_pmc5834373', 'grindem_2016', 'wellsandt_2017', 'hop_lsi_adolescent_pmc9842113'],
    cautions: ['6m 타임드 홉은 이 앱에 없어 빠져 있습니다.', '복귀 여부는 근력·통증·심리 준비도와 함께 전문가가 판단합니다. 이 화면은 보조입니다.'],
  },
  {
    id: 'hop-multidirection', tab: 'broadjump', goals: ['performance', 'pain'], level: 'C',
    title: '3방향 한발 홉 (정면·안쪽·바깥쪽, 좌·우)',
    summary: '앞뿐 아니라 옆 방향 한발 도약의 좌우 차이를 봅니다.',
    who: '방향 전환·컷팅이 많은 종목 선수, 발목·무릎 안정성을 보고 싶은 사람',
    steps: [
      J('shjf-L', '정면 · 왼발', 'shjf', '옆에서 촬영', 'left'), J('shjf-R', '정면 · 오른발', 'shjf', '옆에서 촬영', 'right'),
      J('shjm-L', '안쪽 · 왼발', 'shjm', '정면에서 촬영', 'left'), J('shjm-R', '안쪽 · 오른발', 'shjm', '정면에서 촬영', 'right'),
      J('shjl-L', '바깥쪽 · 왼발', 'shjl', '정면에서 촬영', 'left'), J('shjl-R', '바깥쪽 · 오른발', 'shjl', '정면에서 촬영', 'right'),
    ],
    analyses: ['lsi'], evidence: ['hop_lsi_pmc5834373', 'center_design'],
    cautions: ['옆 방향 홉의 좌우 기준은 앞 방향보다 근거가 약합니다. 같은 사람의 추이를 우선하세요.'],
  },
  {
    id: 'power-sbj-cmj', tab: 'broadjump', goals: ['fitness', 'performance'], level: 'A',
    title: '수평+수직 파워 (제자리멀리뛰기 → CMJ)',
    summary: '제자리멀리뛰기를 국민체력100 항목 기준과 비교하고, CMJ 로 수직 파워를 함께 봅니다.',
    who: '기초체력·퍼포먼스 확인(성인 19~64세 항목 기준)',
    steps: [
      J('sbj', 'SBJ 제자리멀리뛰기', 'sbj', '옆에서 촬영 · 출발선에 발을 맞추고 균형 잡고 마무리'),
      J('cmj', 'CMJ 반동 점프', 'cmj', '손 허리, 2~3회'),
    ],
    analyses: ['adultnorm'], evidence: ['kook100', 'center_design'],
    cautions: ['국민체력100 항목 기준은 성별·나이(19~64세)가 있을 때만 판정합니다.'],
  },

  // ───────────────── 스프린트(5번) ─────────────────
  {
    id: 'sprint-accel-cod', tab: 'sprint', goals: ['performance'], level: 'C',
    title: '가속 + 방향 전환 (5m → 10m → 5m 왕복)',
    summary: '직선 가속과 방향 전환 시간을 비교해 방향 전환에서 시간이 얼마나 더 드는지 봅니다.',
    who: '구기·라켓 종목 선수, 방향 전환이 많은 종목',
    steps: [
      { id: 'sprint5', label: '5m 스프린트', tab: 'sprint', type: 'sprint', keys: ['sprint5'], tip: '바닥 기준점 2점 터치로 거리 보정' },
      { id: 'sprint10', label: '10m 스프린트', tab: 'sprint', type: 'sprint', keys: ['sprint10'], tip: '5m 와 같은 출발 방식' },
      { id: 'agility505', label: '5m 왕복 달리기', tab: 'sprint', type: 'sprint', keys: ['agility505'], tip: '왕복 거리 합이 10m — 직선 10m 와 비교' },
    ],
    analyses: ['cod'], evidence: ['center_design'],
    cautions: ['시간 차이는 참고값입니다. 판정 기준표가 없어 같은 사람의 변화로 보세요.', '폰 영상 기반이라 출발 반응은 등급 없이 값만 봅니다.'],
  },
  {
    id: 'sprint-return-ramp', tab: 'sprint', goals: ['rts', 'fitness'], level: 'C',
    title: '속도 단계 확인 (5m → 10m)',
    summary: '짧은 거리에서 시작해 거리를 늘리며 통증과 속도를 확인합니다.',
    who: '하체 부상 후 달리기를 재개하는 후반 단계, 일반 체력 확인',
    steps: [
      { id: 'sprint5', label: '5m 스프린트', tab: 'sprint', type: 'sprint', keys: ['sprint5'], tip: '70~80% 강도로 시작' },
      { id: 'sprint10', label: '10m 스프린트', tab: 'sprint', type: 'sprint', keys: ['sprint10'], tip: '통증이 없을 때만 전력' },
    ],
    analyses: [], evidence: ['center_design'], cautions: ['햄스트링·종아리 통증, 당기는 느낌이 있으면 즉시 중단하세요.'],
  },

  // ───────────────── ROM(3번)·자세(2번) ─────────────────
  {
    id: 'rom-lower-chain', tab: 'rom', goals: ['pain', 'posture', 'fitness', 'performance'], level: 'A',
    title: '하지 가동성 체인 (고관절 → 무릎 → 발목)',
    summary: '하체 세 관절을 좌우로 재서 가동성이 막힌 곳과 좌우 차이를 찾습니다.',
    who: '허리·무릎·발목 불편, 스쿼트·러닝 자세 개선이 필요한 사람',
    steps: [
      { id: 'hip', label: '고관절 ROM', tab: 'rom', type: 'rom', prefix: 'HIP:', tip: '통증이 없는 범위까지 · 좌우 같은 자세' },
      { id: 'knee', label: '무릎 ROM', tab: 'rom', type: 'rom', prefix: 'KNEE:', tip: '좌우 같은 자세' },
      { id: 'ankle', label: '발목 ROM', tab: 'rom', type: 'rom', prefix: 'ANKLE:', tip: '배측굴곡(발목 올림) 중심으로' },
    ],
    analyses: ['romsym'], evidence: ['rom_textbook', 'center_design'],
    cautions: ['관절별 방법은 교재 기준이지만 세 관절을 묶은 구성은 센터 설계입니다.'],
  },
  {
    id: 'rom-upper-chain', tab: 'rom', goals: ['pain', 'posture', 'performance'], level: 'A',
    title: '상지 가동성 (어깨 → 팔꿈치)',
    summary: '어깨·팔꿈치 가동범위를 좌우로 비교합니다.',
    who: '어깨·목 불편, 머리 위 동작이 많은 사람, 투구·라켓 종목',
    steps: [
      { id: 'shoulder', label: '어깨 ROM', tab: 'rom', type: 'rom', prefix: 'SHOULDER:', tip: '통증이 없는 범위까지' },
      { id: 'elbow', label: '팔꿈치 ROM', tab: 'rom', type: 'rom', prefix: 'ELBOW:', tip: '좌우 같은 자세' },
    ],
    analyses: ['romsym'], evidence: ['rom_textbook', 'center_design'], cautions: ['저림·힘 빠짐이 있으면 측정을 멈추고 전문가 확인을 권하세요.'],
  },
  {
    id: 'posture-corrective', tab: 'posture', goals: ['posture', 'pain'], level: 'C',
    title: '자세 교정 연계 (자세 → 고관절·어깨 ROM → 한다리서기)',
    summary: '서 있는 자세에서 보이는 문제를 관절 가동성·균형과 연결해 봅니다.',
    who: '체형 교정, 장시간 앉아 일하는 사람',
    steps: [
      { id: 'posture', label: '자세·체형', tab: 'posture', type: 'posture', tip: '정면·측면 촬영' },
      { id: 'hip', label: '고관절 ROM', tab: 'rom', type: 'rom', prefix: 'HIP:', tip: '좌우 비교' },
      { id: 'shoulder', label: '어깨 ROM', tab: 'rom', type: 'rom', prefix: 'SHOULDER:', tip: '좌우 비교' },
      { id: 'stance', label: '한다리서기', tab: 'stance', type: 'stance', tip: '눈 뜨고 먼저 좌우' },
    ],
    analyses: [], evidence: ['center_design'],
    cautions: ['자세 이상과 가동성 제한이 같은 쪽에 보이면 "연결됐을 가능성"이지 원인 확정이 아닙니다.'],
  },

  // ───────────────── 보행·러닝(4번) ─────────────────
  {
    id: 'gait-running-views', tab: 'gait', goals: ['performance', 'rts'], level: 'C',
    title: '러닝 다면 분석 (측면 → 후면)',
    summary: '같은 속도에서 측면(보폭·착지)과 후면(골반·무릎 정렬)을 함께 봅니다.',
    who: '러닝·마라톤 선수·동호인, 러닝 복귀 단계',
    steps: [
      { id: 'side', label: '러닝 측면', tab: 'gait', type: 'gait', includes: ':side', tip: '같은 속도·같은 신발' },
      { id: 'back', label: '러닝 후면', tab: 'gait', type: 'gait', includes: ':back', tip: '측면과 같은 속도' },
    ],
    analyses: [], evidence: ['center_design'], cautions: ['면마다 얻는 정보가 달라 값을 서로 비교하지 않습니다.'],
  },
  {
    id: 'gait-daily-views', tab: 'gait', goals: ['pain', 'posture', 'fitness'], level: 'C',
    title: '일상 보행 좌우 (정면 → 측면)',
    summary: '걸을 때 좌우 흔들림(정면)과 보폭·발 디딤(측면)을 함께 봅니다.',
    who: '걸을 때 통증·절뚝임, 자세 교정이 필요한 사람',
    steps: [
      { id: 'front', label: '보행 정면', tab: 'gait', type: 'gait', includes: ':front', tip: '편한 속도' },
      { id: 'side', label: '보행 측면', tab: 'gait', type: 'gait', includes: ':side', tip: '정면과 같은 속도' },
    ],
    analyses: [], evidence: ['center_design'], cautions: ['통증이 심하면 측정보다 전문가 확인이 먼저입니다.'],
  },

  // ───────────────── 바벨(8번) ─────────────────
  {
    id: 'lift-strength-profile', tab: 'lifting', goals: ['performance'], level: 'C',
    title: '근력 프로파일 (1RM 추정 → VBT)',
    summary: '최대 근력 추정과 중량별 바 속도를 함께 봅니다.',
    who: '웨이트·역도·파워 종목 선수·동호인',
    steps: [
      { id: 'onerm', label: '1RM 추정', tab: 'lifting', type: 'one_rm', tip: '가벼운~중간 중량의 속도로 추정 가능(청소년은 서브맥시멀)' },
      { id: 'vbt', label: 'VBT 속도', tab: 'lifting', type: 'vbt', tip: '같은 종목·같은 중량 단계로' },
    ],
    analyses: [], evidence: ['pareja_blanco_2017', 'center_design'],
    cautions: ['속도 손실 20%·40% 구분은 연구의 비교 기준이지 위험 판정이 아닙니다.', '통증이 있는 부위는 해당 종목을 빼세요.'],
  },

  // ───────────────── 균형·낙상 / 스쿼트 ─────────────────
  {
    id: 'balance-fall-screen', tab: 'senior', goals: ['pain', 'fitness'], level: 'A',
    title: '낙상 위험 선별 (30초 의자 → TUG → 한다리서기)',
    summary: 'CDC STEADI 의 선별 항목(의자 일어서기·TUG)에 한다리서기를 더해 하체 기능과 균형을 봅니다.',
    who: '60세 이상, 최근 넘어진 적이 있거나 균형이 불안한 사람',
    steps: [
      { id: 'chair30', label: '30초 의자 일어서기', tab: 'senior', type: 'senior_test', keys: ['chair30'], tip: '팔짱 · 첫 동작에 팔을 쓰면 0회' },
      { id: 'tug', label: 'TUG (일어나 걷기)', tab: 'senior', type: 'senior_test', keys: ['tug'], tip: '평소 속도 · 12초 이상은 낙상 위험 신호' },
      { id: 'stance', label: '한다리서기', tab: 'stance', type: 'stance', tip: '벽·보조 옆에서 눈 뜨고 먼저' },
    ],
    analyses: ['fall'], evidence: ['steadi', 'center_design'],
    cautions: ['선별 도구이며 진단이 아닙니다.', '한다리서기는 STEADI 의 4단계 균형검사와 같지 않아 참고로만 봅니다.'],
  },
  {
    id: 'senior-lower-function', tab: 'senior', goals: ['fitness'], level: 'A',
    title: '하체 기능 추적 (30초 의자 + 5회 의자)',
    summary: '같은 회원의 하체 기능을 두 방법으로 교차 확인하고 추이를 봅니다.',
    who: '60세 이상 일반 회원',
    steps: [
      { id: 'chair30', label: '30초 의자 일어서기', tab: 'senior', type: 'senior_test', keys: ['chair30'], tip: '팔짱' },
      { id: 'sts5', label: '5회 의자 일어서기', tab: 'senior', type: 'senior_test', keys: ['sts5'], tip: '5회를 빠르게, 시간 측정' },
    ],
    analyses: [], evidence: ['steadi'], cautions: ['나이·성별 기준표 밖이면 판정하지 않고 값만 기록합니다.'],
  },
  {
    id: 'squat-quality', tab: 'squat', goals: ['posture', 'pain', 'performance'], level: 'C',
    title: '스쿼트 질 점검 (발목 ROM → 고관절 ROM → 오버헤드 스쿼트)',
    summary: '스쿼트가 깊이 안 내려갈 때 발목·고관절 가동성이 원인 후보인지 같이 봅니다.',
    who: '스쿼트 깊이·자세가 안 나오는 사람, 하체 운동 입문자',
    steps: [
      { id: 'ankle', label: '발목 ROM', tab: 'rom', type: 'rom', prefix: 'ANKLE:', tip: '배측굴곡 중심' },
      { id: 'hip', label: '고관절 ROM', tab: 'rom', type: 'rom', prefix: 'HIP:', tip: '좌우 비교' },
      { id: 'squat', label: '오버헤드 딥 스쿼트', tab: 'squat', type: 'squat', tip: '통증 없는 범위까지' },
    ],
    analyses: [], evidence: ['rom_textbook', 'center_design'],
    cautions: ['가동성 제한이 스쿼트 제한의 "원인 후보"일 뿐 확정이 아닙니다.'],
  },

  // ───────────────── 기초체력 종합 / PAPS ─────────────────
  {
    id: 'fitness-total', tab: 'paps', goals: ['fitness'], level: 'A',
    title: '기초체력 종합 (악력 · 앉아윗몸앞으로굽히기 · 제자리멀리뛰기)',
    summary: '국민체력100 항목 기준으로 근력·유연성·순발력을 한 번에 확인합니다.',
    who: '성인 19~64세 기초체력 확인',
    steps: [
      { id: 'grip', label: '악력', tab: 'paps', type: 'paps_test', keys: ['grip'], tip: '체중 입력 시 상대악력으로 판정' },
      { id: 'sitreach', label: '앉아윗몸앞으로굽히기', tab: 'paps', type: 'paps_test', keys: ['sitreach'], tip: '무릎을 펴고, 반동 없이' },
      J('sbj', 'SBJ 제자리멀리뛰기', 'sbj', '옆에서 촬영'),
    ],
    analyses: ['adultnorm'], evidence: ['kook100'],
    cautions: ['국민체력100 최종 등급은 전 종목(심폐·체성분 포함)을 재야 정해집니다. 항목별 기준만 비교합니다.'],
  },
  {
    id: 'paps-youth', tab: 'paps', goals: ['fitness', 'performance'], level: 'A',
    title: '청소년 PAPS 체력 (팔굽혀펴기 · 윗몸말아올리기 · 유연성 · 사이드스텝)',
    summary: '근력·근지구력·유연성·민첩성을 학년·성별 등급으로 확인합니다.',
    who: '초·중·고 학생',
    steps: [
      { id: 'pushup', label: '팔굽혀펴기', tab: 'paps', type: 'paps_test', includes: 'pushup', tip: '자세가 무너지면 무효' },
      { id: 'curlup', label: '윗몸말아올리기', tab: 'paps', type: 'paps_test', keys: ['curlup'], tip: '메트로놈 속도' },
      { id: 'sitreach', label: '앉아윗몸앞으로굽히기', tab: 'paps', type: 'paps_test', keys: ['sitreach'], tip: '반동 없이' },
      { id: 'sidestep20', label: '사이드스텝(20초)', tab: 'paps', type: 'paps_test', keys: ['sidestep20'], tip: '20초' },
    ],
    analyses: ['papsgrade'], evidence: ['paps'], cautions: ['학년·성별을 입력해야 등급이 나옵니다.'],
  },
  // ───────────── 탭별 조합 보강 (2026-12-07: 점프 외 탭도 탭 안 조합을 갖추기) ─────────────
  {
    id: 'jump-reactive-rsi', tab: 'jump', goals: ['performance'], level: 'B',
    title: '빠른 반동 평가 (RSI 연속 점프 → 드롭 점프)',
    summary: '짧은 접지로 튀는 능력을 연속 점프(RSI)와 드롭 점프 두 가지로 재서 서로 맞는지 봅니다.',
    who: '달리기·점프·방향 전환 종목 선수 (착지·점프 훈련에 익숙한 사람)',
    steps: [
      J('rsi', 'RSI 연속 점프', 'rsi', '제자리에서 연속 3회 이상 · 접지를 짧게 · 가능하면 고속 촬영'),
      J('dj', 'DJ 드롭 점프', 'dj', '낮은 박스에서 시작 · 착지 즉시 재도약'),
    ],
    analyses: ['ssc'], evidence: ['flanagan_2008', 'center_design'],
    cautions: ['RSI 에는 검증된 등급표를 쓰지 않습니다. 같은 사람의 변화로 보세요.', '폰 영상의 접지시간은 힘판보다 거칠어 참고값입니다.'],
  },
  {
    id: 'jump-repeat-endurance', tab: 'jump', goals: ['performance', 'fitness'], level: 'C',
    title: '반복 점프 지구력 (CMJ → 60초 연속 점프)',
    summary: '1회 최고 점프(CMJ)와 60초 동안 유지하는 점프 능력(파워지구력)을 함께 봅니다.',
    who: '반복 점프·스프린트가 많은 종목 선수, 파워지구력을 보고 싶은 사람',
    steps: [
      J('cmj', 'CMJ 반동 점프', 'cmj', '손 허리 · 2~3회 최고값으로'),
      J('bosco', '60초 연속 점프', 'bosco', '매번 같은 깊이로 · 60초 내내 전신이 화면 안에'),
    ],
    analyses: ['baseline'], evidence: ['claudino_2017', 'center_design'],
    cautions: ['60초 점프의 하락 기준(몇 % 이상이면 피로)은 확인된 근거가 없어 판정하지 않습니다. 같은 사람의 이전 기록과 비교하세요.', '체력이 낮거나 무릎·발목 통증이 있으면 하지 않습니다.'],
  },
  {
    id: 'sprint-shuttle-compare', tab: 'sprint', goals: ['performance', 'fitness'], level: 'C',
    title: '왕복 달리기 비교 (5m 왕복 → 10m 왕복)',
    summary: '짧은 왕복(잦은 방향 전환)과 긴 왕복(감속 거리 김)의 시간을 비교해 어느 쪽에서 느려지는지 봅니다.',
    who: '방향 전환이 많은 구기 종목 선수, 민첩성 변화를 추적하고 싶은 사람',
    steps: [
      { id: 'agility505', label: '5m 왕복 달리기', tab: 'sprint', type: 'sprint', keys: ['agility505'], tip: '왕복 거리 합 10m' },
      { id: 'shuttle10', label: '10m 왕복 달리기', tab: 'sprint', type: 'sprint', keys: ['shuttle10'], tip: '5m 왕복과 같은 출발 방식' },
    ],
    analyses: [], evidence: ['center_design'],
    cautions: ['두 기록 사이의 정상 비율 같은 기준표는 확인하지 못했습니다. 같은 사람의 변화로 보세요.', '준비운동 후 · 미끄럽지 않은 바닥에서.'],
  },
  {
    id: 'balance-stance-ankle', tab: 'stance', goals: ['pain', 'posture', 'rts'], level: 'C',
    title: '균형·발목 기본 (한다리서기 → 발목 ROM)',
    summary: '한다리서기 균형과 발목 가동범위를 같은 날 보고, 균형이 약한 쪽과 발목이 굳은 쪽이 같은지 봅니다.',
    who: '발목을 자주 접질린 사람, 하체 균형이 불안한 사람, 부상 후 복귀 단계',
    steps: [
      { id: 'stance', label: '한다리서기 (눈뜨고·눈감고, 좌·우)', tab: 'stance', type: 'stance', tip: '벽·보조 옆에서 눈 뜨고 먼저' },
      { id: 'ankle', label: '발목 ROM', tab: 'rom', type: 'rom', prefix: 'ANKLE:', tip: '배측굴곡(발목 올림) 중심 · 좌우 같은 자세' },
    ],
    analyses: ['romsym'], evidence: ['rom_textbook', 'center_design'],
    cautions: ['균형 시간 기준표는 쓰지 않습니다(이 앱의 한다리서기는 표준 검사와 방식이 다릅니다). 좌우 차이와 변화를 보세요.', '넘어질 수 있으니 벽·보조자 옆에서 하세요.'],
  },
  {
    id: 'cardio-bike-submax', tab: 'cardio', goals: ['fitness', 'pain', 'rts'], level: 'C',
    title: '에어바이크 최대하 확인 (Åstrand 6분 → 단계 테스트)',
    summary: '힘들지 않은 강도로 두 가지 방식의 최대하 테스트를 해서 같은 장비에서 체력 추정이 비슷한지 봅니다.',
    who: '운동을 막 시작했거나 고령·재활 단계라 전력 테스트가 부담되는 사람',
    steps: [
      { id: 'astrand', label: 'Åstrand 6분 테스트', tab: 'cardio', type: 'cardio_test', keys: ['bike:bike_astrand'], tip: '심박 125~170 사이를 유지하는 일정한 와트' },
      { id: 'step', label: '단계 테스트(최대하)', tab: 'cardio', type: 'cardio_test', keys: ['bike:step'], tip: '3분마다 와트를 올리고 최대심박 비율에 닿으면 자동 종료' },
    ],
    analyses: [], evidence: ['lab_manual_cardio', 'center_design'],
    cautions: ['VO2max 숫자는 추정이며 참고용입니다. 같은 장비·같은 방법의 변화를 우선 보세요.', '심박을 낮추는 약·카페인은 결과를 바꾸므로 메모하세요.'],
  },
  {
    id: 'cardio-rower-max-submax', tab: 'cardio', goals: ['performance', 'fitness'], level: 'C',
    title: '로잉머신 (단계 테스트 → 2000m 기록)',
    summary: '가벼운 단계 테스트로 몸 상태를 확인한 뒤 같은 날이 아니라 컨디션이 좋을 때 2000m 전력 기록을 잽니다.',
    who: '로잉 운동에 익숙한 건강한 성인 (전력 테스트 가능한 사람)',
    steps: [
      { id: 'step', label: '단계 테스트(최대하)', tab: 'cardio', type: 'cardio_test', keys: ['rower:step'], tip: '강도를 서서히 올리는 방식' },
      { id: 'rower2k', label: '2000m 기록 테스트', tab: 'cardio', type: 'cardio_test', keys: ['rower:rower_2k'], tip: '충분한 준비운동 후 최대한 빠르게' },
    ],
    analyses: [], evidence: ['lab_manual_cardio', 'center_design'],
    cautions: ['2000m 는 전력 테스트입니다. 가슴 통증·어지럼·비정상적인 숨참이 있으면 즉시 멈추세요.', '두 테스트를 같은 날 연달아 하지 않는 것이 좋습니다(피로가 기록을 바꿈).'],
  },
  {
    id: 'field-submax-walk', tab: 'cardio_field', goals: ['fitness', 'pain', 'rts'], level: 'C',
    title: '걷기 기반 최대하 체력 (6분 걷기 → 록포트 1마일)',
    summary: '평지에서 걷기만으로 하는 두 테스트로 심폐 체력을 보고, 걷는 거리와 속도 변화를 추적합니다.',
    who: '달리기가 부담되는 사람, 고령·재활 단계, 장비 없이 현장에서 보고 싶은 사람',
    steps: [
      { id: 'mwt6', label: '6분 걷기 테스트(6MWT)', tab: 'cardio_field', type: 'cardio_test', keys: ['field:field_6mwt'], tip: '6분 동안 편하게 가능한 한 멀리' },
      { id: 'rockport', label: '록포트 1마일 걷기', tab: 'cardio_field', type: 'cardio_test', keys: ['field:field_rockport'], tip: '1마일을 빠르게 걷고 끝난 직후 심박 기록' },
    ],
    analyses: [], evidence: ['lab_manual_cardio', 'center_design'],
    cautions: ['6분 걷기는 보조 도구·휴식 허용 여부가 결과에 영향을 주므로 같은 조건으로 비교하세요.', '가슴 통증·어지럼이 있으면 중단합니다.'],
  },
  {
    id: 'paps-upper-strength', tab: 'paps', goals: ['fitness', 'performance'], level: 'A',
    title: '상체 근력·근지구력 (팔굽혀펴기 → 오래매달리기 → 턱걸이)',
    summary: '밀기(팔굽혀펴기)와 당기기(매달리기·턱걸이) 능력을 학년·성별 등급표로 확인합니다.',
    who: '학생 체력 확인(PAPS) 또는 상체 근력을 항목별로 보고 싶은 사람',
    steps: [
      { id: 'pushup', label: '팔굽혀펴기', tab: 'paps', type: 'paps_test', includes: 'pushup', tip: '자세가 무너지면 거기서 종료' },
      { id: 'hang', label: '오래매달리기', tab: 'paps', type: 'paps_test', keys: ['hang'], tip: '턱이 봉 위에 있는 시간' },
      { id: 'pullup', label: '턱걸이', tab: 'paps', type: 'paps_test', keys: ['pullup'], tip: '반동 없이' },
    ],
    analyses: ['papsgrade'], evidence: ['paps'], cautions: ['학년·성별을 입력해야 등급이 나옵니다.', '어깨·손목 통증이 있으면 하지 않습니다.'],
  },
  {
    id: 'paps-flexibility', tab: 'paps', goals: ['pain', 'posture', 'fitness'], level: 'A',
    title: '유연성 (앉아윗몸앞으로굽히기 → 서서윗몸앞으로굽히기)',
    summary: '앉은 자세와 선 자세 두 방식으로 몸 뒤쪽 유연성을 보고 서로 비슷한지 확인합니다.',
    who: '허리·햄스트링이 뻣뻣한 사람, 학생 체력 확인',
    steps: [
      { id: 'sitreach', label: '앉아윗몸앞으로굽히기', tab: 'paps', type: 'paps_test', keys: ['sitreach'], tip: '무릎을 펴고, 반동 없이' },
      { id: 'standbend', label: '서서윗몸앞으로굽히기', tab: 'paps', type: 'paps_test', keys: ['standbend'], tip: '무릎을 펴고 천천히' },
    ],
    analyses: ['papsgrade'], evidence: ['paps'], cautions: ['허리·무릎 통증이 있으면 통증 없는 범위까지만 합니다.', '학년·성별을 입력해야 등급이 나옵니다.'],
  },
]);

const BY_ID = new Map(PROTOCOLS.map((p) => [p.id, p]));

export function getProtocol(id) { return BY_ID.get(id) || null; }

/** 이 탭이 단계에 들어 있는 모든 조합 */
export function protocolsForTab(tabId) {
  return PROTOCOLS.filter((p) => p.steps.some((s) => s.tab === tabId));
}

/** 이 탭이 "대표 탭"인 조합 */
export function protocolsHomedOn(tabId) {
  return PROTOCOLS.filter((p) => p.tab === tabId);
}

/** 문진 목적(goal 배열)에 맞는 조합. 목적이 없으면 빈 배열. */
export function protocolsForGoals(goals = []) {
  const set = new Set(Array.isArray(goals) ? goals : []);
  if (!set.size) return [];
  return PROTOCOLS.filter((p) => p.goals.some((g) => set.has(g)));
}

/**
 * 테스트 하나 기준으로 "이 테스트가 들어 있는 조합"을 찾는다. (TEST별 조합)
 *   spec: { tab, type, key } — key 는 measureSubtype 의 세부 키('cmj','slj:left','HIP:STANDING' 등), 없으면 탭·type 만 본다.
 * 좌우 키('slj:left')로 물어도 반대쪽 단계가 같은 조합에 있으므로 기본키('slj')로도 맞춘다.
 */
export function protocolsForTest({ tab, type, key = '' } = {}) {
  const base = String(key).split(':')[0];
  return PROTOCOLS.filter((p) => p.steps.some((s) => {
    if (tab && s.tab !== tab) return false;
    if (type && s.type !== type && !(type === 'agility' && s.type === 'sprint')) return false;
    if (!key) return true;
    if (s.keys) return s.keys.some((k) => k === key || k.split(':')[0] === base);
    if (s.prefix) return key.startsWith(s.prefix);
    if (s.includes) return key.includes(s.includes);
    return true;
  }));
}

/** 같은 조합에서 이 테스트와 "함께 재는" 다른 단계 목록 */
export function companionSteps(protocol, stepId) {
  return (protocol?.steps || []).filter((s) => s.id !== stepId);
}

const LEG_SUFFIX = /\s*·\s*(왼발|오른발)\s*$/;
/** 좌·우 단계를 한 테스트로 묶기 위한 짧은 이름 */
export function plainStepLabel(step) { return String(step?.label || '').replace(LEG_SUFFIX, ''); }
const testIdOf = (s) => `${s.tab}|${s.type}|${String((s.keys && s.keys[0]) || s.prefix || s.includes || '').split(':')[0]}`;

/**
 * TEST별 색인 — 측정 하나하나가 어떤 조합에 들어 있고, 함께 재는 테스트가 무엇인지.
 * 반환: [{ id, tab, type, label, protocols: [{ protocol, companions: [이름…] }] }] (탭 순서·등장 순서 유지)
 */
export function testIndex() {
  const map = new Map();
  PROTOCOLS.forEach((p) => {
    p.steps.forEach((s) => {
      const id = testIdOf(s);
      if (!map.has(id)) map.set(id, { id, tab: s.tab, type: s.type, label: plainStepLabel(s), protocols: [] });
      const entry = map.get(id);
      if (entry.protocols.some((x) => x.protocol.id === p.id)) return;
      const companions = [];
      p.steps.forEach((o) => { if (testIdOf(o) !== id) { const l = plainStepLabel(o); if (!companions.includes(l)) companions.push(l); } });
      entry.protocols.push({ protocol: p, companions });
    });
  });
  return [...map.values()];
}

/** 조합의 근거 항목(레지스트리에서 풀어서) */
export function evidenceOf(protocol) {
  return (protocol?.evidence || []).map((id) => ({ id, ...(EVIDENCE[id] || { level: 'C', cite: id, supports: '', limits: '' }) }));
}
