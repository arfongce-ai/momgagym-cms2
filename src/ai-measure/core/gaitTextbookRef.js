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
  note: '정상적인 보폭(STEP)은 7개 요인으로 실현되며, 3개는 말기 유각기, 4개는 말기 입각기에 나타난다(p.18 — 위 두 목록이 그 7개).',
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
  { name: '보폭 너비(step width)', desc: '두 발 뒤꿈치 중심 사이의 옆 방향 거리(walking base). 진행방향에 직각으로 재며 책의 표준치는 5~13cm(Whittle 2001, 관찰 보행분석 p.10)' },
  { name: '발 각도(toe out)', desc: '발의 진행 방향과 발 축 사이 각도. 조용히 서 있을 때 각 발이 약 7° 바깥으로 돌아 있고 걸을 때도 관찰됨(p.10)' },
  { name: '겹버팀(double support)', desc: '두 발이 모두 땅에 있는 구간. 한 발만 있으면 홀버팀(single support)' },
  { name: '분당 걸음수(cadence)', desc: '1분 동안의 걸음 수(step/min). 주기시간(초) = 120 ÷ 분당 걸음수' },
];
export const GAIT_STEP_WIDTH_CM = { min: 5, max: 13, source: 'Whittle 2001 (관찰을 통한 보행분석 p.10)' };
export const GAIT_SPEED_FORMULA = '보행속도(m/s) = 한걸음 길이(m) × 분당 걸음수 ÷ 120  (= 한걸음 길이 ÷ 주기시간)';
export const GAIT_TIMING_EXAMPLE = {
  note: '책 그림 예시(1인) 기준 — 속도·개인에 따라 달라짐',
  stancePct: 60, swingPct: 40, doubleSupportEachPct: 10,
  heelRisePct: 32, oppositeInitialContactPct: 50, toeOffPct: 60, feetAdjacentPct: 77, tibiaVerticalPct: 86,
};

// 인간의 보행(Michaud) 제3장(p.87~123) — 입각기를 착지·중간기립·추진 3구간으로 나누는 방식.
// 앞 교재의 8단계와 같은 걸음을 다른 눈금으로 본 것. 숫자는 책 본문·그림(그림 3.1·3.2)에서 읽은 값이며 판정 기준이 아님.
export const GAIT_MICHAUD_EVENTS = [
  { key: 'hs',  name: '뒤꿈치 착지(HS)',     cyclePct: 0 },
  { key: 'ffl', name: '전족 전체 부하(FFL)', cyclePct: 18 },
  { key: 'hl',  name: '뒤꿈치 띄기(HL)',     cyclePct: 42 },
  { key: 'to',  name: '발가락 띄기(TO)',     cyclePct: 62 },
];
export const GAIT_MICHAUD_PERIODS = [
  { key: 'contact',    name: '착지기간',   from: 'HS', to: 'FFL', stancePctWalk: '처음 27%', stancePctRun: '0~20%',  hint: '발이 닿아 전족 전체가 지면에 닿을 때까지(충격 흡수)' },
  { key: 'midstance',  name: '중간기립',   from: 'FFL', to: 'HL', stancePctWalk: '27~67%(약 40%, p.105)', stancePctRun: '20~45%', hint: '몸의 무게중심이 입각 발 위를 넘어가는 구간(vaulting). 약 0.24초' },
  { key: 'propulsive', name: '추진기간',   from: 'HL', to: 'TO',  stancePctWalk: '마지막 33%', stancePctRun: '마지막 55%', hint: '뒤꿈치가 떨어진 뒤 발가락이 떨어질 때까지. 약 0.2초' },
];
export const GAIT_MICHAUD_FACTS = [
  '보행주기는 약 1초: 입각 0.6초(약 62%), 유각(이동단계) 0.4초(약 38%)',
  '평균 분당 걸음수 약 115(여성은 보폭이 약간 짧고 걸음수가 더 많은 경향, 7세 전후 어린이 약 143)',
  '한걸음(stride) 길이는 키의 약 0.8배(이 번역서는 stride를 보폭이라 부름 — 휘틀·관찰 보행분석 번역서의 보폭=step과 뜻이 다름)',
  '달리기는 착지·중간기립이 짧아지고 추진기간이 길어짐(입각기의 마지막 55%)',
  '걷기는 거꾸로 선 진자(inverted pendulum), 달리기는 튀는(bounce) 방식으로 에너지를 씀. 걷기→달리기 전환 속도는 사람마다 다르며 약 2m/초 부근에서 나타나는 경향(p.93)',
  '달리기 선수 415명 조사에서 뒤꿈치 착지 75%, 중족 착지 약 24%, 전족 착지 1.4%(p.94)',
  '골반은 수평면에서 각 방향 약 3°씩 회전(p.104)',
  '걸을 때는 착지 기간에 무릎이 약 10~20° 굽고 하지를 비교적 곧게 유지해 중간기립 중간에 무게중심이 가장 높아짐. 달릴 때는 중간기립 내내 무릎·고관절이 굽어 무게중심이 낮아지고, 중간기립이 보행주기의 약 25%로 짧아짐(p.105)',
];

// 인간의 보행 그림 3.50~3.52(p.124~129) — 걷는 동안 관절 움직임을 HS→FFL→HL→TO→HS 순서로 그린 그래프.
// 그래프 모양(방향·시기)만 정리. 눈금 값은 그림에서 읽은 추정이라 숫자 기준으로 쓰지 않는다.
export const GAIT_JOINT_PATTERN = [
  { joint: '무릎(시상면, p.124)', shape: '뒤꿈치 착지 직후 살짝 굽혔다가 중간기립에서 펴지고, 발가락 띄기 이후 유각기에 크게 굽혔다가 다음 착지 전에 다시 폄' },
  { joint: '엉덩관절(시상면, p.124)', shape: '착지 때 굽힌 상태 → 입각기 동안 점차 펴짐(신전) → 발가락 띄기 전후 가장 펴짐 → 유각기에 다시 굽힘' },
  { joint: '발목(시상면, p.124)', shape: '착지 후 약간 발바닥쪽으로 → 중간기립~뒤꿈치 띄기에서 발등쪽으로 → 발가락 띄기에서 발바닥쪽으로 밀어냄' },
  { joint: '골반(관상면, p.126)', shape: '입각기 동안 한쪽이 위·아래로 오르내리는 작은 움직임(골반 드롭의 정상 범위 안 변화)' },
  { joint: '골반(수평면, p.128)', shape: '입각기에 걸쳐 내회전↔외회전이 번갈아 나타남. 책 주석: 걸음이 빨라지면 착지 때 골반 회전이 커져 한걸음 길이가 늘어남' },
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

// [2026-11-30] 걸음에 쓰이는 근육 → 기존 근육 도감(muscleAtlas.js) 번호로 연결.
// 근육 그림·이름은 자세 체형 '근육 경향 해부도'와 같은 도감을 그대로 쓴다(새로 만들지 않음).
// 단계별 근육 배정(어느 단계에서 어느 근육)은 교재 해당 쪽을 읽은 뒤 추가한다 — 지금은 연결만.
export const GAIT_MUSCLE_ATLAS_NOS = [
  { group: '엉덩관절', nos: [18, 19, 20, 21, 23, 24] },
  { group: '넙다리', nos: [25, 26, 27, 29, 30, 31, 33] },
  { group: '종아리·발', nos: [34, 35, 48, 49, 50, 51, 52, 53] },
  { group: '몸통', nos: [40, 42] },
];

// ── Perry 보행분석 제3장 '기본 기능' (p.19~45) ── 책에 적힌 내용만. 판정 기준이 아니라 읽는 법 안내.
// atlas = 근육 도감 번호(muscleAtlas.js). 책이 근육 이름을 적은 곳에만 연결한다.
export const GAIT_PERRY_UNITS = [
  { key: 'passenger', name: '전달 단위(Passenger Unit)', desc: '머리·목·몸통·팔(HAT). 보행 활동에 직접 기여하지 않고 자세만 통합합니다. 몸 질량의 약 70%이고, 중심은 엉덩관절 위 약 33cm(키 184cm 기준, T10 높이)에 있습니다.' },
  { key: 'locomotor', name: '이동 단위(Locomotor Unit)', desc: '두 하지와 골반. 11개 관절(허리엉치 1 + 엉덩 2 + 무릎 2 + 발목 2 + 목말밑 2 + 발허리발가락 2)로 구분합니다. 정상 보행은 전달 단위 기능을 최소로 하고 이동 단위가 움직이게 하는 수동적 동작입니다.' },
];
export const GAIT_PERRY_FUNCTIONS = ['기립 자세 유지', '진행(추진력)', '충격 흡수', '에너지 보존'];
export const GAIT_PERRY_FUNCTIONS_NOTE = '책 본문 번호 목록(기립 안정성·진행·충격 흡수·에너지 보존)과 표 3-1 표기(추진력·충격 흡수·입각기 안정성·에너지 보조)가 조금 달라 둘 다 적었습니다.';

export const GAIT_PERRY_ROCKERS = [
  { key: 'heel', name: '뒤꿈치 락커(Heel Rocker)', when: '초기접지~부하반응기(약 0~12%)', desc: '뒤꿈치뼈의 둥근 면이 축이 되어 정강뼈가 앞으로 구릅니다. 12%쯤 발 전체가 닿고 정강뼈는 수직, 무릎은 약 20° 굽혀집니다.', muscles: [{ name: '앞정강근(전경골근)', no: 48, role: '발끝이 떨어지는 것을 막고 정강뼈를 앞으로 끌어당김' }, { name: '대퇴사두근', no: [25, 26, 27], role: '무릎 굽힘을 막으며 넙다리뼈를 움직임' }] },
  { key: 'ankle', name: '발목관절 락커(Ankle Rocker)', when: '발 전체가 닿은 뒤~뒤꿈치 들림 전', desc: '발이 고정되고 정강뼈가 발 위에서 앞으로 진행합니다. 몸 벡터는 발허리뼈 머리 쪽으로 지나갑니다.', muscles: [{ name: '가자미근(넙치근)', no: 35, role: '정강뼈 진행을 늦추며 제어' }] },
  { key: 'forefoot', name: '전족 락커(Forefoot Rocker)', when: '뒤꿈치 들림 이후', desc: '발허리뼈 머리가 축이 되고 압력 중심이 뒤꿈치에서 발허리뼈 쪽으로 올라옵니다. 이 시기가 추진 힘이 가장 강합니다.', muscles: [{ name: '가자미근(넙치근)', no: 35, role: '앞으로 떨어지는 속도를 제한' }, { name: '장딴지근(비복근)', no: 34, role: '앞으로 떨어지는 속도를 제한' }] },
  { key: 'toe', name: '발가락 락커(Toe Rocker)', when: '전유각기', desc: '전족 안쪽 앞과 엄지발가락이 지렛대가 되어 하지 전진을 가속합니다.', muscles: [] },
];

export const GAIT_PERRY_SHOCK = [
  { name: '뒤꿈치 닿기 직전', desc: '말기유각기 끝에 뒤꿈치와 바닥 사이가 약 1cm여서 짧게 자유낙하합니다.' },
  { name: '발목', desc: '뒤꿈치 닿기는 발목 저측굴곡 약 5°에서 시작하고, 앞정강근이 전족이 닿는 것을 보행주기 12%까지 늦춥니다.', muscles: [{ name: '앞정강근(전경골근)', no: 48 }] },
  { name: '무릎', desc: '대퇴사두근이 두 번째 충격 흡수로 무릎 굽힘을 제한합니다.', muscles: [{ name: '대퇴사두근', no: [25, 26, 27] }] },
  { name: '골반', desc: '반대쪽 골반이 약 4° 내려가며(pelvic drop) 엉덩관절 외전근이 감속합니다.' },
  { name: '바닥반발력', desc: '수직 지면반발력 첫 정점(F1)은 정상 속도에서 체중의 약 110%, 뒤꿈치 순간 충격(Heel Transient)은 체중 60%가 약 0.02초입니다.' },
];

export const GAIT_PERRY_STABILITY = [
  '기립 자세에서 체중 벡터는 귀 → 등뼈 약간 앞 → 엉덩관절 뒤 → 무릎 앞 → 발목 약간 앞을 지납니다(그림 3-12).',
  '엉덩관절·무릎은 근육 조절 없이 인대(엉덩관절은 전방 인대, 무릎은 뒤쪽 인대)와 벡터 위치로 수동적 안정을 얻고, 발목은 이런 수동 안정이 없습니다.',
  '보폭 너비(step width) 남자 약 8cm·여자 약 7cm, 발끝 벌림(toe-out) 남자 약 7°·여자 약 5°(p.28). 정상 한 걸음 너비 약 8cm(p.42).',
  '한 발로 설 때는 몸 벡터를 지지 쪽으로 옮기고 엉덩관절 외전근이 골반을 지지합니다(그림 3-15·3-16).',
  '시작 걸음은 준비 → 체중 이동 → 진행의 3단계이며, 처음에 압력 중심이 뒤쪽·바깥(스윙 하지 쪽)으로 옮겨 체중 이동 힘을 만듭니다(그림 3-17).',
];

export const GAIT_PERRY_ENERGY = [
  '중력중심 수직 변위는 보정 동작이 없으면 약 9.5cm(그림 3-32). 책은 6가지 결정 요인(Saunders·Inman·Eberhart)이 이를 약 4.6cm(방향별 약 2.3cm)로 줄인다고 설명합니다(이 숫자는 사진이 흐려 확인 필요).',
  '정상 보행(80m/min)의 에너지 사용은 최대산소섭취량의 약 38%로 적혀 있습니다(사진 일부 흐림, 확인 필요).',
];

export const GAIT_PERRY_SELECTIVE = [
  { when: '부하반응기', desc: '엉덩·무릎 신전근과 발목 배측굴곡근이 선택적으로 조절됩니다.' },
  { when: '초기 중간입각기', desc: '대퇴사두근과 종아리 근육이 조절하며, 사진이 흐려 문장이 일부만 확인됩니다.' },
  { when: '말기입각기', desc: '종아리 근육(저측굴곡근)이 중심 역할을 합니다.' },
  { when: '초기유각기', desc: '굴곡근이 각 관절에서 활동합니다(그림 3-37).' },
  { when: '말기유각기', desc: '엉덩·무릎은 신전근, 발목은 굴곡(배측굴곡)근이 함께 필요합니다(그림 3-37).' },
];
export const GAIT_PERRY_UNREAD = '본문 단계별 근육 배정 일부(p.43~44), 정적 기립 힘측정판 수치(p.27), 속도별 근 활동 강도(p.28)는 사진이 흐려 담지 않았습니다.';

// 관찰을 통한 보행분석 2판 제2장 p.19~53 — 책의 표 2.7~2.15와 본문에서 읽은 값. 눈으로 볼 때의 참고이며 판정 기준이 아니다.
// 흐리게 찍힌 칸은 text 끝에 '(확인 필요)'로 표시했다. 근육 번호는 근육 도감(muscleAtlas) 번호.
const OBS_M = {
  ta: { name: '앞정강근(전경골근)', no: 48 }, tp: { name: '뒤정강근(후경골근)', no: 49 }, per: { name: '종아리근(비골근)', no: 50 },
  sol: { name: '가자미근', no: 35 }, gas: { name: '비복근', no: 34 }, fl: { name: '발가락 굽힘근', no: 52 }, ext: { name: '발가락 폄근', no: 53 },
  quad: { name: '대퇴사두근(대퇴직근 제외)', no: [26, 27] }, ham: { name: '슬괵근', no: 33 }, glut: { name: '대둔근(신근군)', no: 18 },
  abd: { name: '중둔근(외전근)', no: 19 }, add: { name: '내전근', no: [29, 30, 31] }, flex: { name: '엉덩관절 굴근', no: [23, 24, 25] },
};
export const GAIT_OBS_PHASE_TABLE = [
  { key: 'ic', name: '초기 닿기', pct: '0%', rows: [
    { joint: '고관절', value: '20° 굴곡', act: '신근군 활동', muscles: [OBS_M.glut, OBS_M.ham] },
    { joint: '슬관절', value: '5° 굴곡', act: '대퇴직근 이외의 대퇴사두근 활동', muscles: [OBS_M.quad] },
    { joint: '족관절', value: '중립위', act: '앞정강근 활동', muscles: [OBS_M.ta] },
    { joint: '거골하·발가락', value: '중립위~약간 내반', act: '앞정강근·장지신근·장무지신근 활동', muscles: [OBS_M.ta, OBS_M.ext] },
  ] },
  { key: 'lr', name: '부하 반응기', pct: '0~12%', rows: [
    { joint: '고관절', value: '20° 굴곡', act: '신근군·외전근군 활동', muscles: [OBS_M.glut, OBS_M.abd] },
    { joint: '슬관절', value: '15° 굴곡', act: '대퇴직근 이외의 대퇴사두근 활동', muscles: [OBS_M.quad] },
    { joint: '족관절', value: '5° 저굴', act: '앞정강근 활동', muscles: [OBS_M.ta] },
    { joint: '거골하', value: '종골 5° 외반(회내의 원인)', act: '뒤정강근·앞정강근 활동', muscles: [OBS_M.tp, OBS_M.ta] },
    { joint: '발가락', value: '중립위', act: '', muscles: [] },
  ] },
  { key: 'mst', name: '중간 입각기', pct: '12~31%', rows: [
    { joint: '고관절', value: '중립위', act: '외전근 활동', muscles: [OBS_M.abd] },
    { joint: '슬관절', value: '5° 굴곡', act: '대퇴사두근은 이 단계 초기에만 활동, 마지막에는 근활동 없음', muscles: [OBS_M.quad] },
    { joint: '족관절', value: '5° 배굴', act: '저굴근군의 원심성 수축', muscles: [OBS_M.sol, OBS_M.gas] },
    { joint: '거골하', value: '외반 감소', act: '내번근군(가자미근·뒤정강근·발가락 굽힘근) 활동, 측방 안정을 위해 종아리근 활동', muscles: [OBS_M.sol, OBS_M.tp, OBS_M.fl, OBS_M.per] },
    { joint: '발가락', value: '중립위', act: '', muscles: [] },
  ] },
  { key: 'tst', name: '말기 입각기', pct: '31~50%', rows: [
    { joint: '고관절', value: '20° 신전', act: '근활동 없음', muscles: [] },
    { joint: '슬관절', value: '5° 굴곡', act: '근활동 없음', muscles: [] },
    { joint: '족관절', value: '10° 배굴 · 외반 2°로 감소', act: '저굴근군 최대 활동', muscles: [OBS_M.sol, OBS_M.gas] },
    { joint: '거골하', value: '', act: '내번근군 최대 활동(가자미근·뒤정강근·발가락 굽힘근), 측방 안정을 위해 종아리근 활동', muscles: [OBS_M.sol, OBS_M.tp, OBS_M.fl, OBS_M.per] },
    { joint: '발가락', value: '30° 신전', act: '장무지굴근·장지굴근 활동', muscles: [OBS_M.fl] },
  ] },
  { key: 'psw', name: '전유각기', pct: '50~62%', rows: [
    { joint: '고관절', value: '10° 신전(표 표기 "관찰 가능한 신전")', act: '내전근군 활동 시작', muscles: [OBS_M.add] },
    { joint: '슬관절', value: '40° 굴곡', act: '근활동 없음(본문: 수동적 굴곡). 표 슬관절 칸에 "15° 굴곡"도 인쇄됨 — 족관절 저굴 값일 수 있어 책 배치 확인 필요', muscles: [] },
    { joint: '족관절', value: '저굴(본문 "족관절 저굴")', act: '저굴근군은 잔존 활동만 하고, 단계 시작 직후에는 근활동 휴지', muscles: [OBS_M.gas, OBS_M.sol] },
    { joint: '거골하', value: '중립위', act: '', muscles: [] },
    { joint: '발가락', value: '60° 신전(표에서는 거골하 칸 아래 인쇄)', act: '장무지굴근·장지굴근은 단계 처음에 잔존 활동, 시작 직후 휴지', muscles: [OBS_M.fl] },
  ] },
  { key: 'isw', name: '초기 유각기', pct: '62~75%', rows: [
    { joint: '고관절', value: '15° 굴곡', act: '굴근군 활동', muscles: [OBS_M.flex] },
    { joint: '슬관절', value: '60° 굴곡', act: '굴근군(대퇴이두근 단두) 활동', muscles: [OBS_M.ham] },
    { joint: '족관절', value: '5° 굴곡(표 표기, 본문은 저굴 위치)', act: '앞정강근군 활동', muscles: [OBS_M.ta] },
    { joint: '거골하·발가락', value: '중립위', act: '앞정강근군 활동', muscles: [OBS_M.ta] },
  ] },
  { key: 'msw', name: '중간 유각기', pct: '75~87%', rows: [
    { joint: '고관절', value: '25° 굴곡', act: '단계 처음에 굴근군, 마지막에 슬괵근 활동', muscles: [OBS_M.flex, OBS_M.ham] },
    { joint: '슬관절', value: '25° 굴곡', act: '단계 처음에만 대퇴이두근 단두 활동', muscles: [OBS_M.ham] },
    { joint: '족관절', value: '중립위', act: '앞정강근 활동', muscles: [OBS_M.ta] },
    { joint: '거골하·발가락', value: '중립위', act: '앞정강근 활동', muscles: [OBS_M.ta] },
  ] },
  { key: 'tsw', name: '말기 유각기', pct: '87~100%', rows: [
    { joint: '고관절', value: '20° 굴곡', act: '슬괵근 활동', muscles: [OBS_M.ham] },
    { joint: '슬관절', value: '0~5° 굴곡(중립위까지 신전)', act: '대퇴사두근 활동', muscles: [OBS_M.quad] },
    { joint: '족관절', value: '중립위', act: '앞정강근 활동', muscles: [OBS_M.ta] },
    { joint: '거골하', value: '중립위(약간 내반)', act: '앞정강근 활동', muscles: [OBS_M.ta] },
    { joint: '발가락', value: '0~25° 신전', act: '앞정강근군 활동', muscles: [OBS_M.ta] },
  ] },
];

// 표 2.7 다양한 보행속도(p.18)
export const GAIT_OBS_SPEEDS = [
  { what: '발(신발)을 질질 끌듯 걷기', mpm: '약 30 m/분', kmh: '약 1.8 km/시' },
  { what: '어슬렁거리기', mpm: '약 60 m/분', kmh: '' },
  { what: '보통의 속도', mpm: '약 84 m/분', kmh: '약 5 km/시' },
  { what: '부산하게 걷기·빠른 걸음', mpm: '약 100 m/분', kmh: '' },
  { what: '조깅', mpm: '약 200 m/분', kmh: '약 12 km/시' },
  { what: '구보(뛰어감)', mpm: '약 300 m/분', kmh: '' },
  { what: '100 m 세계기록', mpm: '약 600 m/분', kmh: '약 36 km/시' },
];

// 보행 파라미터(p.19~23). 값은 책 서술이며 개인·속도에 따라 달라진다.
export const GAIT_OBS_PARAMS = [
  { name: '보폭(STEP)과 한걸음(STRIDE)', desc: '한걸음의 폭(stride)은 같은 발이 두 번 닿는 거리, 보폭(step)은 한 발이 닿고 반대 발이 닿는 거리. 한걸음 폭 = 보행한 거리 ÷ 소요된 보수 × 2' },
  { name: '분당 보폭수(cadence)', desc: '1분 동안의 보수. 분당 보폭수 = 센 보수 × 60 ÷ 소요 시간(초). 표준은 약 120보/분이고 기본은 100~130보/분 정도로 성별·나이에 따라 폭넓게 변한다' },
  { name: '보행속도', desc: '보행속도(m/초) = 거리(m) ÷ 시간(초), m/분 = m/초 × 60. 분당 보폭수 × 한걸음 폭 ÷ 2 로도 구한다' },
  { name: '자유보행 속도', desc: '성인 평균 약 82~84 m/분(남성 약 86, 여성 약 77). 자유보행 속도가 60 m/분 이하면 고도의 보행 장애 가능성(Kirtley 1998)' },
  { name: '측정 방법', desc: '10 m 보행로 중 가속·감속을 빼고 가운데 구간(5~6 m)을 스톱워치로 재며, 분당 보폭수는 10초 이상 걸음을 센다' },
];
export const GAIT_OBS_AGE = [
  { who: '어린이', desc: '생후 12~15개월에 걷기 시작. 다리가 짧아 분당 보폭수가 높다(1세 약 170 → 7세 약 140 보/분). 한걸음 폭은 거의 신장과 같아 신장 약 0.6 m 어린이는 한걸음 폭 약 0.6 m, 보행속도 약 0.6 m/초. 초기 닿기는 발바닥 전체나 전족부로 하고 팔 흔들기가 없으며, 7세쯤 고관절·무릎 굴곡각이 어른에 가까워지고 16~18세 무렵 보행 파라미터가 안정된다' },
  { who: '고령자', desc: '보행 변화는 60~70세 무렵 시작. 한걸음 폭이 짧아지고 분당 보폭수가 증가하며 보행간격이 좁아진다. 나이 자체와 관절 변형·근력 저하 등이 함께 작용' },
  { who: '달리기', desc: '입각기 비율이 줄고 양다리 지지가 없어 보행주기가 짧아지며, 걷기와 달리 두 다리가 모두 공중에 뜨는 시기가 생긴다' },
];

// 패신저(HAT) 움직임·보행의 결정요인(p.24~42)
export const GAIT_OBS_COG = [
  { name: '패신저(HAT)', desc: '머리·팔·몸통. 체중의 약 70%이고 중력중심은 제10흉추 앞에 있다. 이동 단위(로코모터)는 나머지 약 30%' },
  { name: 'HAT의 상하 움직임', desc: '1보행주기에 상하 움직임이 2번(사인 곡선). 평균 약 2.5 cm, 중간 입각기에 가장 높고 부하 반응기·반대 부하 반응기에 가장 낮다' },
  { name: 'HAT의 좌우 움직임', desc: '1보행주기에 좌우로 한 번 움직이며 평균 약 4.5 cm. 한쪽 다리 지지기에 그 다리 쪽으로 가장 치우친다' },
  { name: '충격 흡수 3가지', desc: '발목(발바닥 굴림, 앞정강근)·무릎(대퇴사두근 굴곡 제어)·고관절(반대측 골반 약 4° 하강, 외전근)이 닿을 때의 충격을 나눠 받는다' },
  { name: '보행의 결정요인 6가지', desc: '① 반대측 골반의 측방경사(유각측으로 4~7°) ② 수평면 골반 회전(전체 약 10°: 말기 입각기에 후방 5°, 유각에 따라 전방 5°) ③ 골반의 측방 이동과 무릎의 생리적 외반 ④ 발목과 무릎의 협동운동 ⑤ 중간 입각기의 제어된 발의 배굴 ⑥ 말기 입각기의 발꿈치 들고 걷기와 초기 닿기의 발꿈치 닿기(Saunders 1953). 앞 3개는 골반 움직임과 이어져 수동적으로 일어나고, 4~6은 다리 운동 패턴과 이어진다. 한쪽 다리 지지기에 골반이 4° 전경하는 것도 중력중심 상승을 줄인다' },
  { name: '결정요인의 효과', desc: '중력중심의 상승·하강·좌우 동요를 줄이고 방향전환을 원활하게 한다. 일부 논문(Gard/Childress 1997)은 입각기 골반 측방경사와 무릎 굴곡이 에너지 소비에는 별로 기여하지 않을 수 있다고 보고했으나, 책은 Saunders 개념이 진단·보행 효율 개선에 여전히 유효하다고 적었다' },
  { name: '중력중심 동요', desc: '결정요인이 없으면 고관절 상하 동요 약 9.5 cm·신체 좌우 동요 약 8 cm이지만, 6가지가 조합되면 상하 약 2.3 cm·좌우 약 4.6 cm로 줄고(그림 2.26) 수평·수직 동요가 약 50% 이하로 억제되어 에너지 소비가 크게 준다' },
];
export const GAIT_OBS_UNREAD = '관찰을 통한 보행분석 p.19~53: HAT 측방 속도(cm/초), 지면반발력 위치(p.29)는 담지 않았습니다. 표 2.12(전유각기)는 책 표의 칸 배치가 어색한 두 값(15° 굴곡, 60° 신전)을 인쇄된 대로 적었습니다.';
