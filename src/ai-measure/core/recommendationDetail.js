// 추천 테스트별 "세부 권장" — 어떤 세부 종목·관절·촬영 면부터 볼지 (2026-12-07)
//
// 추천 엔진은 "무슨 테스트를 할까"까지 정한다. 여기서는 그 테스트 안에서
// 문진(목적·종목·움직임·통증 부위·이력·습관)에 맞춰 "어떻게/무엇부터 볼까"를 짧게 안내한다.
//  · 화면에 실제 있는 세부 메뉴 이름만 쓴다(jumpTypes·RomMeasure·sprintTests·seniorTests 의 라벨).
//  · 판정이 아니라 트레이너 참고용 안내다. 안전 판정(safety)은 엔진이 따로 하고, 여기서는 그 결과를 읽기만 한다.
//  · 항목은 우선순위 순으로 최대 MAX_DETAILS 개.

export const MAX_DETAILS = 3;

const SIDE_KO = { L: '좌측', R: '우측', B: '양쪽' };
const AREA_KO = {
  neck_shoulder: '목·어깨', back_pelvis: '허리·골반', knee: '무릎', ankle_foot: '발목·발', elbow_wrist: '팔꿈치·손목',
};
// 통증 부위 → ROM 관절(RomMeasure.jsx 의 JOINTS 라벨)
const AREA_ROM = {
  neck_shoulder: '목(경추)·어깨', back_pelvis: '몸통(등허리)·고관절', knee: '무릎', ankle_foot: '발목', elbow_wrist: '팔꿈치',
};
const LOWER_AREAS = ['knee', 'ankle_foot'];
const LOWER_HISTORY = ['knee_ankle_ligament', 'muscle_tear', 'fracture_other'];

function makeCtx({ intake, age, safety }) {
  const it = intake || {};
  const list = (key) => (Array.isArray(it[key]) ? it[key] : []);
  const pains = list('pain').filter((p) => p && p.area);
  const history = list('history').filter((h) => h && h.type);
  const has = (key, value) => list(key).includes(value);
  const painAt = (areas) => pains.filter((p) => areas.includes(p.area));
  const sideText = (items) => {
    const sides = [...new Set(items.map((p) => SIDE_KO[p.side]).filter(Boolean))];
    return sides.length ? sides.join('·') : '';
  };
  return {
    has, pains, history, painAt, sideText, age, safety,
    level: it.level || '',
    screening: it.screening || {},
    hasIntake: !!intake,
    lowerPain: painAt(LOWER_AREAS),
    lowerHistory: history.filter((h) => LOWER_HISTORY.includes(h.type)),
    goal: (key) => has('goal', key),
    sport: (key) => has('sports', key),
    move: (key) => has('movement', key),
    work: (key) => has('workPattern', key),
    habit: (key) => has('habits', key),
    shoe: (key) => has('footwear', key),
    hist: (type) => history.some((h) => h.type === type),
    restricted: safety === 'review' || safety === 'blocked',
  };
}

const RULES = {
  body: (c) => {
    const out = [];
    if (c.pains.length) out.push(`통증 부위(${c.pains.map((p) => AREA_KO[p.area]).filter(Boolean).join('·')})의 오늘 통증 점수(0~10)를 먼저 다시 입력하세요.`);
    out.push('오늘 컨디션(피로·수면·회복)을 입력해 두면 이후 측정의 안전 확인에 반영됩니다.');
    return out;
  },

  posture: (c) => {
    const out = [];
    if (c.habit('forward_head')) out.push('옆모습: 머리가 어깨보다 앞으로 나온 정도(거북목)를 먼저 확인하세요.');
    if (c.work('prolonged_sitting')) out.push('옆모습: 등 굽음·몸통 기울기를 확인하세요(장시간 앉는 생활).');
    if (c.habit('one_shoulder_bag')) out.push('정면: 양쪽 어깨 높이 차이를 확인하세요(한쪽 가방).');
    if (c.habit('uneven_standing') || c.habit('cross_legs')) out.push('정면: 골반 높이와 무릎 방향의 좌우 차이를 확인하세요.');
    if (c.work('prolonged_standing')) out.push('옆모습: 고관절·무릎 정렬(체중 실린 선)을 확인하세요(오래 서는 일).');
    if (c.work('overhead_work')) out.push('정면·옆모습: 어깨 높이와 머리·어깨 위치를 함께 확인하세요(팔 드는 작업).');
    return out;
  },

  rom: (c) => {
    const out = [];
    const pained = c.pains.filter((p) => AREA_ROM[p.area]);
    if (pained.length) {
      const joints = [...new Set(pained.map((p) => AREA_ROM[p.area]))].join(', ');
      const side = c.sideText(pained);
      out.push(`통증 부위 관절부터: ${joints}${side ? ` (${side})` : ''}. 통증이 없는 범위까지만 측정하세요.`);
      out.push('불편한 쪽과 반대쪽을 둘 다 재서 좌우 차이를 확인하세요.');
    }
    if (c.hist('shoulder_rotator')) out.push('어깨: 서서 벌림·앞으로 올림을 좌우 비교하세요(회전근개 이력).');
    if (c.habit('floor_sitting') || c.habit('cross_legs')) out.push('고관절: 서서(기능적)와 누워서(구조적)를 모두 재서 보상 여부를 보세요.');
    if (c.work('prolonged_sitting')) out.push('고관절 엎드려(신전)·몸통 젖히기를 포함하세요(오래 앉는 생활).');
    if (c.work('overhead_work') && !pained.some((p) => p.area === 'neck_shoulder')) out.push('어깨: 서서 벌림·앞으로 올림을 확인하세요(팔 드는 작업).');
    if (c.goal('rts') && !pained.length) out.push('다쳤던 쪽과 반대쪽을 모두 재서 좌우 차이를 확인하세요.');
    return out;
  },

  gait: (c) => {
    const out = [];
    if (c.lowerPain.length || c.lowerHistory.length || c.restricted) {
      out.push('걷기 속도 위주로 진행하고, 러닝 속도는 통증이 없을 때만 올리세요.');
    } else if (c.sport('running') || c.move('endurance_run')) {
      out.push('걷기 → 러닝 속도 순으로 좌우 착지·보폭 비대칭을 확인하세요.');
    }
    if (c.shoe('uneven_sole_wear')) out.push('신발 밑창이 한쪽만 닳는다고 했으니 좌우 비대칭을 중점으로 보세요.');
    if (c.shoe('restrictive_shoes') || c.shoe('hard_ground')) out.push('평소 신발·바닥 환경을 감안해, 측정은 평소 신는 운동화로 진행하세요.');
    if ((c.age ?? 0) >= 65) out.push('걷기 속도 중심으로 보행 속도·좌우 균형을 확인하세요.');
    return out;
  },

  jump: (c) => {
    const out = [];
    if (c.restricted) {
      out.push('통증·안전 확인 후 CMJ를 낮은 강도로 1~2회부터 시작하고, 드롭점프(DJ)·연속점프 60초는 뺍니다.');
    } else if ((c.age ?? 0) >= 60 || c.level === 'beginner') {
      out.push('CMJ(반동점프)만 낮은 강도로 진행하고 DJ·연속점프 60초는 권하지 않습니다.');
    } else {
      if (c.move('jump_land') || c.sport('soccer')) out.push('CMJ → DJ(드롭점프) 순으로 도약력과 착지 반응을 함께 보세요.');
      if (c.level === 'amateur' || c.level === 'elite') out.push('SJ(스쿼트점프)와 CMJ 차이로 반동 이용 능력을 비교하세요.');
      if (c.move('endurance_run') || c.sport('martial_arts')) out.push('여유가 있으면 연속점프 60초로 파워 지구력을 확인하세요.');
    }
    if (c.lowerHistory.length || c.lowerPain.length || c.goal('rts')) out.push('SLJ(한발 점프)를 좌우 모두 재서 좌우 차이를 보세요.');
    return out;
  },

  broadjump: (c) => {
    const out = [];
    if (c.restricted) out.push('통증·안전 확인 후 제자리멀리뛰기(SBJ)만 낮은 강도로 시작하세요.');
    if (c.lowerHistory.length || c.lowerPain.length || c.goal('rts')) {
      out.push('한발멀리뛰기(정면)와 트리플 홉을 좌우 모두 재서 좌우 차이를 확인하세요.');
    }
    if (c.move('cod_cutting') || c.sport('racket')) out.push('크로스오버 홉과 한발멀리뛰기(안쪽·바깥쪽)로 옆 방향 안정성을 보세요.');
    if (!out.length) out.push('제자리멀리뛰기(SBJ)로 수평 파워를 확인하세요.');
    return out;
  },

  sprint: (c) => {
    const out = [];
    if (c.restricted) out.push('통증·안전 확인 전에는 5m 스프린트를 낮은 강도로만 하고 왕복 달리기는 뺍니다.');
    else {
      if (c.move('cod_cutting') || c.sport('soccer') || c.sport('racket')) out.push('5m 왕복 달리기로 방향 전환 능력을 확인하세요.');
      if (c.sport('running') || c.goal('performance')) out.push('5m·10m 스프린트로 가속 구간을 나눠 보세요.');
    }
    if (c.lowerHistory.length) out.push('다쳤던 쪽으로 방향 전환할 때 속도 저하가 있는지 보세요.');
    return out;
  },

  lifting: (c) => {
    const out = [];
    if (c.restricted) out.push('트레이너 확인 후, 최대 중량 대신 가벼운 중량의 속도(VBT) 위주로 진행하세요.');
    else if (c.age != null && c.age <= 18) out.push('1RM 대신 가벼운~중간 중량의 속도(VBT)로 서브맥시멀 평가를 하세요.');
    else if (c.sport('weight') || c.move('heavy_load')) out.push('주 종목 리프트의 중량별 속도(VBT)를 재고 1RM을 추정하세요.');
    if (c.pains.some((p) => p.area === 'neck_shoulder') || c.hist('shoulder_rotator')) out.push('머리 위로 드는 동작은 통증이 없을 때만 포함하세요.');
    if (c.pains.some((p) => p.area === 'back_pelvis') || c.hist('spine_disc')) out.push('허리에 부담이 큰 리프트(데드리프트 계열)는 빼고 진행하세요.');
    return out;
  },

  stance: (c) => {
    const out = [];
    if ((c.age ?? 0) >= 65) out.push('눈 뜨고 먼저, 안정적이면 눈 감고를 진행하세요(넘어짐 방지: 벽·보조 옆에서).');
    else out.push('눈 뜨고·눈 감고를 좌우 모두 재서 좌우 차이를 확인하세요.');
    if (c.habit('uneven_standing') || c.habit('cross_legs')) out.push('평소 체중을 더 싣는 쪽과 반대쪽의 차이를 중점으로 보세요.');
    if (c.pains.some((p) => p.area === 'ankle_foot') || c.hist('knee_ankle_ligament')) out.push('발목·무릎을 다쳤던 쪽의 흔들림을 따로 비교하세요.');
    return out;
  },

  squat: (c) => {
    const out = [];
    if (c.habit('floor_sitting') || c.work('prolonged_sitting') || c.habit('cross_legs')) out.push('발목·고관절 가동성 때문에 깊이가 막히는지(뒤꿈치 뜸·무릎 모임) 확인하세요.');
    if (c.pains.some((p) => p.area === 'neck_shoulder') || c.hist('shoulder_rotator')) out.push('팔을 머리 위로 올리는 구간은 통증이 없는 범위에서만 진행하세요.');
    if (c.pains.some((p) => p.area === 'knee') || c.hist('knee_ankle_ligament')) out.push('무릎이 안으로 모이는지와 깊이는 통증 없는 범위까지만 보세요.');
    if (c.pains.some((p) => p.area === 'back_pelvis')) out.push('허리가 말리는 지점을 확인하고, 그 깊이 이상은 내려가지 마세요.');
    return out;
  },

  cardio: (c) => {
    const out = [];
    if (c.restricted || c.level === 'beginner' || (c.age ?? 0) >= 60) out.push('낮은 강도 단계부터 시작하고 심박·호흡·표정을 수시로 확인하세요.');
    if (c.screening.physicianRestriction === true || c.screening.chestDizzy === true) out.push('안전 확인 문항에 "예"가 있어 최대 강도 검사는 의사 확인 뒤에 진행하세요.');
    if (c.sport('running') || c.sport('swim_cycle_hike')) out.push('평소 주로 하는 운동과 가까운 장비·프로토콜을 고르면 기록 해석이 정확합니다.');
    return out;
  },

  senior: (c) => {
    const out = ['30초 의자 일어서기 → 5회 의자 일어서기 → TUG(일어나 걷기) 순으로 진행하세요.'];
    if (c.screening.fallOsteoporosis === true) out.push('최근 넘어짐·골다공증 응답이 있어 TUG는 보조자가 옆에서 지켜보며 진행하세요.');
    if (c.pains.some((p) => p.area === 'knee' || p.area === 'back_pelvis')) out.push('무릎·허리 통증이 있으면 일어서기 반복 횟수를 줄이고 통증을 함께 기록하세요.');
    return out;
  },

  paps: (c) => {
    const out = ['초3~고3 학년·성별이 입력돼 있어야 1~5등급이 나옵니다. 먼저 확인하세요.'];
    if (c.restricted) out.push('통증·안전 확인 후, 매달리기·팔굽혀펴기 등 상지 부하 종목은 통증이 없을 때만 진행하세요.');
    if (c.goal('performance')) out.push('악력·앉아윗몸앞으로굽히기 등 부담이 적은 종목부터 시작하세요.');
    return out;
  },
};

// 'cardio_field'(12번)도 'cardio'(11번)와 같은 안내를 쓴다.
RULES.cardio_field = RULES.cardio;

/**
 * 후보 하나의 세부 권장 문구.
 * @param {string} id 테스트 id (registry 와 동일)
 * @param {{intake:object|null, age:number|null, safety:string}} ctx  intake 는 normalizeIntake 결과
 * @returns {string[]} 우선순위 순, 최대 MAX_DETAILS 개. 문진이 없으면 문진 의존 항목은 빠진다.
 */
export function buildTestDetails(id, { intake = null, age = null, safety = 'allowed' } = {}) {
  const rule = RULES[id];
  if (!rule) return [];
  try {
    const items = rule(makeCtx({ intake, age, safety })) || [];
    const seen = new Set();
    return items.filter((text) => text && !seen.has(text) && seen.add(text)).slice(0, MAX_DETAILS);
  } catch {
    return [];
  }
}
