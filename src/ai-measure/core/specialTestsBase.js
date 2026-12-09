// ai-measure/core/specialTestsBase.js
// (데이터 파일을 읽지 않는 부분 — 결과리포트·측정이력이 179개 검사 데이터를 같이 불러오지 않도록 분리. 화면용 함수는 specialTests.js)
// ════════════════════════════════════════════════════════════════════════
//  스페셜 테스트(정형 도수검사) — 부위별 체크 기록 · S/O · VAS · 회차 비교. 순수 함수/상수만.
//
//  설계 원칙 (2026-12-09 합의)
//   · 기존 측정과 별개의 새 탭(registry id 'special')이다. 저장은 기존 세션(aiStore.addSession)에
//     menu:'special', data.kind:'special_test' 로 얹는다(새 컬렉션 없음).
//   · 실시간 녹화가 아니라 "체크" 방식: 양성/음성/통증만/시행불가 + VAS(0~10 점).
//   · 대상 부위: 신규등록 문진(member.intake)에서 통증 체크를 한 부위. 문진이 없으면 직접 고른다.
//   · 추천은 부위당 3개. 기본 세트 + 트레이너가 고른 S(주관적 증상) 칩으로 가산한다.
//     의뢰·위험 표시(caution) 검사는 추천하지 않는다.
//   · 판정은 AI가 확정하지 않는다. 양성/음성은 트레이너가 체크한 값이고, 민감도·특이도는
//     가이드의 "참고 수치"(원문 논문 대조 전)라 점수·판정에 쓰지 않는다.
//   · 기존 측정 연계: 신체정보(통증 NRS)·자세체형·ROM 의 최신 값을 "참고"로 붙인다. 새 판정 기준 없음.
// ════════════════════════════════════════════════════════════════════════

export const SPECIAL_KIND = 'special_test';
export const SPECIAL_VERSION = 'special-v1';

// ── 부위 ────────────────────────────────────────────────────────────────
// intakeAreas: 문진 통증 부위(memberIntake PAIN_AREA_OPTIONS) 중 이 부위를 열어주는 값.
// joint: ROM 측정(romClinical JOINT_KO)의 관절 키. 없으면 ROM 연계 안 함.
export const SPECIAL_REGIONS = [
  { id: 'neck', label: '목(경추)', joint: 'NECK', intakeAreas: ['neck_shoulder'] },
  { id: 'shoulder', label: '어깨', joint: 'SHOULDER', intakeAreas: ['neck_shoulder'] },
  { id: 'thoracic', label: '흉추·TOS', joint: 'TRUNK', intakeAreas: ['neck_shoulder'] },
  { id: 'elbow', label: '팔꿈치', joint: 'ELBOW', intakeAreas: ['elbow_wrist'] },
  { id: 'wrist', label: '손목·손', joint: null, intakeAreas: ['elbow_wrist'] },
  { id: 'lumbar', label: '허리(요추)', joint: 'TRUNK', intakeAreas: ['back_pelvis'] },
  { id: 'pelvis', label: '골반·고관절', joint: 'HIP', intakeAreas: ['back_pelvis'] },
  { id: 'knee', label: '무릎', joint: 'KNEE', intakeAreas: ['knee'] },
  { id: 'ankle', label: '발목·발', joint: 'ANKLE', intakeAreas: ['ankle_foot'] },
  { id: 'nerve', label: '신경(저림·방사통)', joint: null, intakeAreas: [] },
  { id: 'vestibular', label: '전정(어지럼)', joint: null, intakeAreas: [] },
];
export const REGION_BY_ID = Object.fromEntries(SPECIAL_REGIONS.map((r) => [r.id, r]));
export const regionLabel = (id) => REGION_BY_ID[id]?.label || id || '';

// ── 평가 대상(구조) · 목적 ────────────────────────────────────────────────
export const STRUCTURE_OPTIONS = [
  { id: 'tendon', label: '근·건' },
  { id: 'ligament', label: '인대·불안정성' },
  { id: 'cartilage', label: '연골·관절와순' },
  { id: 'nerve', label: '신경' },
  { id: 'joint', label: '관절·분절' },
  { id: 'mobility', label: '가동성·길이' },
  { id: 'screen', label: '선별·의뢰' },
  { id: 'vestibular', label: '전정' },
];
export const STRUCTURE_LABEL = Object.fromEntries(STRUCTURE_OPTIONS.map((o) => [o.id, o.label]));

// 목적: 가이드의 민감도·특이도 "참고 수치"로 나눈다(통상 SnNout/SpPin 어림 기준). 확진이 아니다.
export const SENS_HIGH = 80;
export const SPEC_HIGH = 90;
export const PURPOSE_OPTIONS = [
  { id: 'screen_out', label: '선별용', hint: '민감도 높음 — 음성이면 배제에 도움' },
  { id: 'confirm', label: '확인용', hint: '특이도 높음 — 양성이면 의심이 커짐' },
  { id: 'both', label: '선별+확인', hint: '민감도·특이도 모두 높음' },
  { id: 'none', label: '수치 없음', hint: '가이드에 수치가 없어 임상 경험 기반' },
];
export const PURPOSE_LABEL = Object.fromEntries(PURPOSE_OPTIONS.map((o) => [o.id, o.label]));

export function purposeOf(test) {
  const s = Number(test?.sens);
  const p = Number(test?.spec);
  const hasS = Number.isFinite(s);
  const hasP = Number.isFinite(p);
  if (!hasS && !hasP) return 'none';
  const sHigh = hasS && s >= SENS_HIGH;
  const pHigh = hasP && p >= SPEC_HIGH;
  if (sHigh && pHigh) return 'both';
  if (sHigh) return 'screen_out';
  if (pHigh) return 'confirm';
  return 'none'; // 수치는 있으나 어느 쪽도 높지 않음 → 단독 근거로 쓰기 어려움
}

export const CAUTION_TEXT = {
  refer: '선별·의뢰용 검사입니다. 양성이거나 의심되면 운동을 멈추고 의료기관 확인을 권하세요.',
  risk: '시행 자체에 주의가 필요한 검사입니다(혈관·상부 경추·어지럼 등). 안전한 자세를 확보하고, 반복되면 의료기관을 권하세요.',
};


// ── S(Subjective) 질문 ────────────────────────────────────────────────────
const opt = (value, label) => ({ value, label });

export const SIDE_CHOICES = [opt('L', '왼쪽'), opt('R', '오른쪽'), opt('B', '양쪽')];
export const ONSET_OPTIONS = [opt('sudden', '갑자기(다치면서)'), opt('gradual', '서서히(반복·사용)'), opt('unknown', '모르겠음')];
export const DURATION_OPTIONS = [opt('lt1w', '1주 미만'), opt('1to4w', '1~4주'), opt('1to3m', '1~3개월'), opt('gt3m', '3개월 이상')];
export const COURSE_OPTIONS = [opt('better', '좋아지는 중'), opt('same', '비슷함'), opt('worse', '나빠지는 중')];
export const YESNO_OPTIONS = [opt('yes', '예'), opt('no', '아니오'), opt('unknown', '모름')];

// 부위별 "어떤 때 아픈가/어떤 증상인가" 칩 → 추천에 가산할 검사 id(앞쪽일수록 가중치 큼).
// 모든 id 는 specialTestData 에 있어야 하고(테스트가 확인), caution 검사는 넣지 않는다.
export const REGION_QUESTIONS = {
  neck: {
    base: ['spurling', 'cervical-distraction', 'shoulder-abduction-sign'],
    chips: [
      { id: 'arm_radiating', label: '팔·손으로 저리거나 뻗치는 통증', boost: ['spurling', 'cervical-distraction', 'shoulder-abduction-sign'] },
      { id: 'extend_rotate', label: '목을 젖히거나 돌릴 때 심해짐', boost: ['spurling', 'cervical-compression', 'cervical-distraction'] },
      { id: 'headache', label: '뒷목·두통이 같이 옴', boost: ['flexion-rotation-test', 'cervical-compression'] },
      { id: 'arm_up_numb', label: '팔을 들면 저리거나 차가워짐', boost: ['roos-test', 'adson-test', 'eden-test'] },
      { id: 'cough_strain', label: '기침·힘줄 때 심해짐', boost: ['valsalva', 'spurling'] },
    ],
  },
  shoulder: {
    base: ['painful-arc', 'hawkins-kennedy', 'full-can'],
    chips: [
      { id: 'overhead', label: '팔을 머리 위로 올릴 때 아픔', boost: ['painful-arc', 'hawkins-kennedy', 'full-can'] },
      { id: 'lying_night', label: '아픈 쪽으로 누울 때·밤에 아픔', boost: ['hawkins-kennedy', 'painful-arc', 'drop-arm'] },
      { id: 'weak', label: '팔에 힘이 빠짐(들기 어려움)', boost: ['full-can', 'drop-arm', 'lateral-rotation-lag'] },
      { id: 'reach_back', label: '등 뒤로 손을 보낼 때 아픔', boost: ['lift-off', 'belly-press', 'bear-hug'] },
      { id: 'unstable', label: '빠질 것 같은 불안감(던지기·뒤로 젖힐 때)', boost: ['apprehension', 'relocation', 'load-shift'] },
      { id: 'catching', label: '걸리거나 딸깍거림', boost: ['biceps-load2', 'crank-test', 'anterior-slide-test'] },
      { id: 'front_biceps', label: '어깨 앞쪽·이두근 부위가 아픔', boost: ['speeds', 'yergason'] },
      { id: 'top_ac', label: '어깨 위쪽(쇄골 끝)이 아픔', boost: ['crossbody', 'paxinos', 'ac-compression'] },
    ],
  },
  thoracic: {
    base: ['cervical-rotation-lateral-flexion', 'wrights-test', 'cyriax-release'],
    chips: [
      { id: 'arm_numb', label: '팔·손이 저리거나 힘이 빠짐(TOS 의심)', boost: ['wrights-test', 'cyriax-release', 'cervical-rotation-lateral-flexion'] },
      { id: 'rib_neck', label: '목 뒤·첫째 갈비뼈 쪽이 뻣뻣함', boost: ['cervical-rotation-lateral-flexion', 'wrights-test'] },
    ],
  },
  elbow: {
    base: ['cozen', 'golfers-elbow', 'tinel-elbow'],
    chips: [
      { id: 'lateral', label: '팔꿈치 바깥쪽이 아픔(손목 젖힐 때)', boost: ['cozen', 'mills', 'maudsley'] },
      { id: 'medial', label: '팔꿈치 안쪽이 아픔(손목 굽힐 때)', boost: ['golfers-elbow', 'reverse-cozen', 'reverse-mills'] },
      { id: 'pinky_numb', label: '새끼·약지 저림(팔꿈치 굽힐 때)', boost: ['tinel-elbow', 'elbow-flexion-test', 'scratch-collapse'] },
      { id: 'throw', label: '던지기·밀기에서 안쪽이 아픔·불안정', boost: ['moving-valgus', 'milking-maneuver', 'valgus-stress-elbow'] },
      { id: 'front_weak', label: '팔꿈치 앞쪽 통증·당길 때 힘이 빠짐', boost: ['hook-test', 'biceps-squeeze'] },
    ],
  },
  wrist: {
    base: ['finkelstein', 'carpal-compression', 'tfcc-compression'],
    chips: [
      { id: 'thumb_side', label: '엄지 쪽 손목이 아픔', boost: ['finkelstein', 'eichhoff'] },
      { id: 'hand_numb', label: '엄지~중지 저림(밤·손목 굽힐 때)', boost: ['carpal-compression', 'reverse-phalen'] },
      { id: 'pinky_side', label: '새끼손가락 쪽·손목 돌릴 때 아픔', boost: ['tfcc-compression', 'fovea-sign', 'ulnar-grinding'] },
      { id: 'click_unstable', label: '딸깍거림·손목이 불안정함', boost: ['watson-test', 'lichtman-test'] },
    ],
  },
  lumbar: {
    base: ['straight-leg-raise-lumbar', 'slump-lumbar', 'kemps-test'],
    chips: [
      { id: 'leg_pain', label: '다리로 퍼지거나 저림', boost: ['slump-lumbar', 'straight-leg-raise-lumbar', 'crossed-slr'] },
      { id: 'bend_fwd', label: '앞으로 숙이거나 오래 앉으면 심해짐', boost: ['straight-leg-raise-lumbar', 'slump-lumbar', 'central-posterior-anterior'] },
      { id: 'extend_twist', label: '뒤로 젖히거나 돌릴 때 심해짐', boost: ['kemps-test', 'central-posterior-anterior'] },
      { id: 'morning_stiff', label: '아침에 뻣뻣하고 움직이면 풀림', boost: ['schober-test', 'central-posterior-anterior'] },
    ],
  },
  pelvis: {
    base: ['active-slr', 'fadir', 'trendelenburg'],
    chips: [
      { id: 'groin', label: '사타구니·고관절 앞쪽이 아픔', boost: ['fadir', 'faber', 'adductor-squeeze'] },
      { id: 'si_back', label: '골반 뒤쪽 한쪽이 아픔(한 발 서기·뒤척임)', boost: ['active-slr', 'gaenslen', 'sacral-thrust'] },
      { id: 'buttock_sit', label: '앉으면 엉덩이 깊은 곳이 아픔·다리로 뻗침', boost: ['fair-test', 'beatty-test', 'flexion-abduction-er'] },
      { id: 'lateral_hip', label: '엉덩이 바깥쪽·한 발 서기가 불안함', boost: ['trendelenburg', 'ober'] },
      { id: 'front_tight', label: '허벅지 앞·고관절이 당기고 뻣뻣함', boost: ['thomas-test', 'ely-test', 'kendall-test'] },
    ],
  },
  knee: {
    base: ['lachman', 'valgus-stress-knee', 'mcmurray'],
    chips: [
      { id: 'giving_way', label: '무릎이 꺾이는 느낌·다친 뒤 불안정', boost: ['lachman', 'lever-sign', 'valgus-stress-knee'] },
      { id: 'locking', label: '걸림·잠김, 쪼그려 앉을 때 관절 틈이 아픔', boost: ['thessaly', 'mcmurray', 'eges-test'] },
      { id: 'front_stairs', label: '무릎 앞쪽·계단·오래 앉은 뒤 아픔', boost: ['patellofemoral-grind', 'patella-apprehension', 'patellar-tap'] },
      { id: 'lateral_run', label: '무릎 바깥쪽·달릴 때 아픔', boost: ['nobles-compression', 'renne-test', 'varus-stress-knee'] },
      { id: 'swelling', label: '붓기가 있음', boost: ['patellar-tap', 'lachman', 'mcmurray'] },
      { id: 'back_fall', label: '정강이 앞을 부딪친 뒤·뒤쪽 불안정', boost: ['posterior-drawer-knee', 'posterior-sag-sign', 'dial-test'] },
    ],
  },
  ankle: {
    base: ['anterior-drawer-ankle', 'talar-tilt', 'squeeze-test-ankle'],
    chips: [
      { id: 'inversion', label: '발목을 접질린 뒤(바깥쪽)', boost: ['anterior-drawer-ankle', 'talar-tilt'] },
      { id: 'high_ankle', label: '발목 위쪽·비틀 때 아픔', boost: ['squeeze-test-ankle', 'external-rotation-stress', 'cotton-test'] },
      { id: 'achilles', label: '아킬레스건 쪽 통증·"퍽" 소리 후 힘이 빠짐', boost: ['thompson', 'matles-test'] },
      { id: 'heel_arch', label: '아침 첫걸음에 뒤꿈치·발바닥이 아픔', boost: ['windlass-test', 'tinel-ankle'] },
      { id: 'forefoot', label: '앞발·발가락 저림·타는 느낌', boost: ['mortons-neuroma', 'tinel-ankle'] },
    ],
  },
  nerve: {
    base: ['slump', 'ultt1', 'phalen'],
    chips: [
      { id: 'arm_hand', label: '팔·손이 저림', boost: ['ultt1', 'ultt2a', 'ultt3'] },
      { id: 'leg_back', label: '엉덩이~다리 뒤쪽이 저림', boost: ['slump', 'slr'] },
      { id: 'thigh_front', label: '허벅지 앞쪽이 저림', boost: ['prone-knee-bend'] },
      { id: 'hand_wrist', label: '손목·손바닥 저림', boost: ['phalen', 'tinel-wrist'] },
    ],
  },
  // 전정: 시행 주의 검사만 있어 추천하지 않는다(어지럼은 선별 후 의료기관 확인이 우선).
  vestibular: { base: [], chips: [] },
};

// 모든 부위 공통 위험 신호 질문(예/아니오/모름).
export const RED_FLAG_QUESTIONS = [
  { key: 'night', label: '가만히 쉬거나 밤에 자다가도 아픈가요?' },
  { key: 'neuro', label: '저림·화끈거림·감각 둔함·힘 빠짐이 있나요?' },
];

export const RED_FLAG_MESSAGE = '밤·휴식 시 통증이나 저림·힘 빠짐이 있어, 검사는 증상이 심해지지 않는 범위에서만 하고 의료기관 확인을 권합니다.';

export function emptySubjective(regionId = '') {
  return {
    regionId, side: '', onset: '', duration: '', course: '',
    night: '', neuro: '', aggravators: [],
    vasNow: null, vasWorst: null,
    customQuestions: [], note: '',
  };
}

const clampVas = (v) => {
  const n = Number(v);
  if (v === null || v === '' || v === undefined || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(10, Math.round(n)));
};
export { clampVas };

// ── VAS 5 이상 = "전문의 진료 권장" ──────────────────────────────────────
// 기준: 지금 통증(vasNow) 또는 검사 중 통증(각 검사·각 쪽 vas) 중 하나라도 5 이상. "최근 가장 심할 때"(vasWorst)는 과거 값이라 제외.
export const VAS_REFER_AT = 5;
export const VAS_REFER_TEXT = '전문의 진료 권장';
export function vasReferral(rec) {
  const now = clampVas(rec?.subjective?.vasNow ?? rec?.summary?.vasNow);
  let testMax = null;
  (Array.isArray(rec?.tests) ? rec.tests : []).forEach((t) => {
    ['L', 'R'].forEach((k) => {
      const v = clampVas(t?.sides?.[k]?.vas);
      if (v !== null && (testMax === null || v > testMax)) testMax = v;
    });
  });
  const reasons = [];
  if (now !== null && now >= VAS_REFER_AT) reasons.push({ key: 'now', label: '지금 통증', value: now });
  if (testMax !== null && testMax >= VAS_REFER_AT) reasons.push({ key: 'test', label: '검사 중 통증', value: testMax });
  return { refer: reasons.length > 0, text: VAS_REFER_TEXT, reasons, vasNow: now, vasTestMax: testMax };
}

/** 검사의 의학적 문구(target)를 그대로 적고 "의심"으로 기록한다. 예: "경추 신경근 압박 (Cervical Radiculopathy) 의심". */
export const suspectText = (t) => {
  const target = String(t?.target || '').trim();
  return target ? `${target} 의심` : '';
};

/** 선택지 목록에서 값의 한글 라벨(없으면 빈 문자열). */
export const optionLabel = (list, value) => (list || []).find((o) => o.value === value)?.label || '';

/** 저장된 악화 동작·증상 칩 id → 한글 라벨 목록. */
export function aggravatorLabels(regionId, ids = []) {
  const chips = REGION_QUESTIONS[regionId]?.chips || [];
  return (ids || []).map((id) => chips.find((c) => c.id === id)?.label).filter(Boolean);
}

/** 기록의 기준 날짜(YYYY-MM-DD). */
export const recordDate = (data) => String(data?.startedAt || data?.endedAt || data?.measuredAt || '').slice(0, 10);

// ── 문진(신규등록) 연계 ──────────────────────────────────────────────────
const INTAKE_LEVEL_LABEL = { mild: '약함', moderate: '움직일 때', severe: '일상도 아픔' };

/**
 * 스페셜 테스트는 건강정보 수집·이용 동의(신규등록 문진, 선택)를 한 등록 회원에게만 쓴다(2026-12-09 대표님 지시).
 * 미등록회원·회원 미선택·동의 없음·문진 없음이면 false. 동의 값은 member.intake.healthConsent === true 만 인정.
 */
export function hasHealthConsent(member) {
  return !!member && member.isVirtual !== true && member.intake?.healthConsent === true;
}

/** 동의가 없어 막을 때 화면에 보여 줄 이유(동의가 있으면 빈 문자열). */
export function consentBlockReason(member) {
  if (hasHealthConsent(member)) return '';
  if (!member) return '회원을 먼저 선택하세요.';
  if (member.isVirtual) return '미등록회원은 건강정보 동의 기록이 없어 스페셜 테스트를 할 수 없습니다.';
  if (!member.intake) return '신규등록 문진이 없어 건강정보 동의를 확인할 수 없습니다.';
  return '이 회원은 건강정보 수집·이용에 동의하지 않았습니다.';
}

/**
 * 저장 직후 "정말 저장됐는지" 확인. 저장된 세션 목록에서 세션 id 로 찾아 종류·부위·시행 건수가 맞는지 본다.
 * @returns {{ok:boolean, reason:string, testedCount:number, positiveCount:number}}
 */
export function verifySavedSpecial(sessions = [], sessionId = '', record = null) {
  const none = { ok: false, testedCount: 0, positiveCount: 0 };
  if (!sessionId) return { ...none, reason: '저장된 기록 번호를 받지 못했습니다.' };
  const hit = (Array.isArray(sessions) ? sessions : []).find((x) => x?.id === sessionId);
  if (!hit) return { ...none, reason: '저장 목록에서 이 기록을 찾지 못했습니다.' };
  if (hit.menu !== 'special' || hit.data?.kind !== SPECIAL_KIND) return { ...none, reason: '저장된 기록의 종류가 다릅니다.' };
  if (record && hit.data?.regionId !== record.regionId) return { ...none, reason: '저장된 기록의 부위가 다릅니다.' };
  const sm = hit.data?.summary || summarizeSpecial(hit.data?.tests, hit.data?.subjective);
  const want = record?.tests?.length;
  if (Number.isFinite(want) && (hit.data?.tests?.length ?? 0) !== want) return { ...none, reason: '저장된 검사 건수가 화면과 다릅니다.' };
  return { ok: true, reason: '', testedCount: sm.testedCount || 0, positiveCount: sm.positiveCount || 0 };
}

/**
 * 회원 문진에서 "통증 체크한 부위"를 스페셜 테스트 부위로 바꾼다.
 * 건강정보 동의(healthConsent)가 없거나 통증이 없으면 빈 배열(= 직접 선택 안내).
 * @returns {Array<{regionId:string, area:string, side:string, level:string, levelLabel:string}>}
 */
export function regionsFromIntake(member) {
  const intake = member?.intake;
  if (!intake || intake.healthConsent !== true || intake.painNone === true) return [];
  const rows = Array.isArray(intake.pain) ? intake.pain : [];
  const out = [];
  const seen = new Set();
  rows.forEach((p) => {
    SPECIAL_REGIONS.filter((r) => r.intakeAreas.includes(p?.area)).forEach((r) => {
      if (seen.has(r.id)) return;
      seen.add(r.id);
      out.push({ regionId: r.id, area: p.area, side: p.side || '', level: p.level || '', levelLabel: INTAKE_LEVEL_LABEL[p.level] || '' });
    });
  });
  // 저림·힘 빠짐(문진)이 있으면 신경 검사를 같이 열어 둔다.
  if (rows.length && Array.isArray(intake.painQuality) && intake.painQuality.includes('neuro') && !seen.has('nerve')) {
    out.push({ regionId: 'nerve', area: 'neuro', side: '', level: '', levelLabel: '' });
  }
  return out;
}

/** 문진 값으로 S 입력의 초기값을 채운다(트레이너가 고칠 수 있다). */
export function prefillSubjective(regionId, member) {
  const base = emptySubjective(regionId);
  const row = regionsFromIntake(member).find((r) => r.regionId === regionId);
  const intake = member?.intake;
  if (!row || !intake) return base;
  if (row.side === 'L' || row.side === 'R' || row.side === 'B') base.side = row.side;
  if (Array.isArray(intake.painTiming) && intake.painTiming.includes('rest_night')) base.night = 'yes';
  if (Array.isArray(intake.painQuality) && intake.painQuality.includes('neuro')) base.neuro = 'yes';
  return base;
}

export const hasRedFlag = (s) => s?.night === 'yes' || s?.neuro === 'yes';

// ── O(Objective) 체크 ────────────────────────────────────────────────────
export const RESULT_OPTIONS = [
  { value: 'neg', label: '음성', short: '−', tone: 'emerald' },
  { value: 'pain', label: '통증만', short: '통', tone: 'amber' },
  { value: 'pos', label: '양성', short: '+', tone: 'rose' },
  { value: 'unable', label: '시행불가', short: '×', tone: 'slate' },
];
export const RESULT_LABEL = Object.fromEntries(RESULT_OPTIONS.map((o) => [o.value, o.label]));
// 나쁜 정도(회차 비교용): 음성 0 < 통증만 1 < 양성 2 < 시행불가 3
export const RESULT_RANK = { neg: 0, pain: 1, pos: 2, unable: 3 };
export const SIDE_KEYS = ['L', 'R'];
export const SIDE_LABEL = { L: '좌', R: '우' };


export function summarizeSpecial(tests = [], subjective = {}) {
  let positive = 0; let painOnly = 0; let unable = 0; let tested = 0;
  const positives = [];
  const referFlags = [];
  tests.forEach((t) => {
    SIDE_KEYS.forEach((k) => {
      const r = t.sides?.[k]?.result;
      if (!r) return;
      tested += 1;
      if (r === 'pos') {
        positive += 1;
        positives.push({ id: t.id, ko: t.ko, side: k, suspect: suspectText(t) });
        if (t.caution) referFlags.push({ id: t.id, ko: t.ko, caution: t.caution });
      } else if (r === 'pain') painOnly += 1;
      else if (r === 'unable') unable += 1;
    });
  });
  return {
    testedCount: tested, positiveCount: positive, painOnlyCount: painOnly, unableCount: unable,
    positives, referFlags,
    vasNow: clampVas(subjective?.vasNow), vasWorst: clampVas(subjective?.vasWorst),
    redFlag: hasRedFlag(subjective),
    vasRefer: vasReferral({ tests, subjective }).refer,
  };
}


// ── 회차 비교 ─────────────────────────────────────────────────────────────
/** 이 회원의 세션들에서 같은 부위의 스페셜 테스트 기록만 최신순으로. */
export function specialHistory(sessions = [], regionId = '') {
  return (Array.isArray(sessions) ? sessions : [])
    .filter((s) => s?.menu === 'special' && s?.data?.kind === SPECIAL_KIND && (!regionId || s.data.regionId === regionId))
    .sort((a, b) => String(b.recordedAtFull || b.recordedAt || '').localeCompare(String(a.recordedAtFull || a.recordedAt || '')))
    .map((s) => ({ sessionId: s.id, date: s.recordedAt || String(s.recordedAtFull || '').slice(0, 10), at: s.recordedAtFull || '', data: s.data }));
}

const CHANGE_LABEL = { improved: '호전', worsened: '악화', same: '변화 없음', new: '이번에 새로 확인', dropped: '이번엔 미시행' };

/**
 * 이전 회차(previous)와 현재(current)를 비교한다. 같은 부위·같은 검사·같은 쪽끼리만.
 * VAS 변화는 현재 통증(vasNow)·최고(vasWorst)·검사 중 통증(vasMax) 모두 숫자 차이로 보여 준다(음수=호전).
 */
export function compareSpecial(current, previous) {
  if (!current || !previous || current.regionId !== previous.regionId) return null;
  const delta = (a, b) => (Number.isFinite(a) && Number.isFinite(b) ? a - b : null);
  const prevMap = new Map();
  (previous.tests || []).forEach((t) => SIDE_KEYS.forEach((k) => {
    if (t.sides?.[k]?.result) prevMap.set(`${t.id}:${k}`, { t, side: t.sides[k] });
  }));
  const rows = [];
  const seen = new Set();
  (current.tests || []).forEach((t) => SIDE_KEYS.forEach((k) => {
    const cur = t.sides?.[k];
    if (!cur?.result) return;
    const key = `${t.id}:${k}`;
    seen.add(key);
    const prev = prevMap.get(key);
    let change = 'new';
    if (prev) {
      const d = RESULT_RANK[cur.result] - RESULT_RANK[prev.side.result];
      change = d < 0 ? 'improved' : d > 0 ? 'worsened' : 'same';
    }
    rows.push({
      id: t.id, ko: t.ko, side: k, change, changeLabel: CHANGE_LABEL[change],
      from: prev?.side.result || '', to: cur.result,
      vasFrom: prev?.side.vas ?? null, vasTo: cur.vas ?? null, vasDelta: delta(cur.vas, prev?.side.vas),
    });
  }));
  prevMap.forEach(({ t, side }, key) => {
    if (seen.has(key)) return;
    const k = key.split(':')[1];
    rows.push({ id: t.id, ko: t.ko, side: k, change: 'dropped', changeLabel: CHANGE_LABEL.dropped, from: side.result, to: '', vasFrom: side.vas ?? null, vasTo: null, vasDelta: null });
  });
  const cs = current.summary || summarizeSpecial(current.tests, current.subjective);
  const ps = previous.summary || summarizeSpecial(previous.tests, previous.subjective);
  return {
    regionId: current.regionId,
    vasNow: { from: ps.vasNow, to: cs.vasNow, delta: delta(cs.vasNow, ps.vasNow) },
    vasWorst: { from: ps.vasWorst, to: cs.vasWorst, delta: delta(cs.vasWorst, ps.vasWorst) },
    positiveDelta: delta(cs.positiveCount, ps.positiveCount),
    rows,
    improved: rows.filter((r) => r.change === 'improved').length,
    worsened: rows.filter((r) => r.change === 'worsened').length,
  };
}

/** 측정이력 목록용 핵심 값(senior·paps 와 같은 모양). */
export function specialHistoryMetrics(payload = {}) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const sm = p.summary || summarizeSpecial(p.tests, p.subjective);
  const out = [];
  if (Number.isFinite(sm.vasNow)) out.push({ key: 'vasNow', label: '지금 통증(VAS)', displayValue: String(sm.vasNow), unit: '/10', value: sm.vasNow });
  if (sm.testedCount > 0) out.push({ key: 'positive', label: '양성', displayValue: `${sm.positiveCount}/${sm.testedCount}`, unit: '건', value: sm.positiveCount });
  if (Number.isFinite(sm.vasWorst)) out.push({ key: 'vasWorst', label: '최근 최고(VAS)', displayValue: String(sm.vasWorst), unit: '/10', value: sm.vasWorst });
  return out;
}

/** VAS 추이(오래된 것 → 최신). 값이 없는 회차는 건너뛴다. */
export function vasTrend(history = []) {
  return [...history].reverse()
    .map((h) => ({ date: h.date, vasNow: clampVas(h.data?.summary?.vasNow ?? h.data?.subjective?.vasNow), positives: h.data?.summary?.positiveCount ?? null }))
    .filter((p) => p.vasNow != null);
}

// ── 기존 측정 연계(신체정보·자세체형·ROM) ────────────────────────────────────
const DAY = 86400000;
const BODY_PAIN_DAYS = 14; // 추천 엔진(memberTestRecommendation)의 최근 통증 기준과 같은 14일
const LINK_MAX_DAYS = 365;  // gaitLinkContext 와 같은 1년

const dateOf = (r) => r?.measuredAt || r?.createdAt || r?.recordedAt || r?.date || '';
const tsOf = (r) => { const t = Date.parse(dateOf(r)); return Number.isFinite(t) ? t : 0; };
const ymd = (r) => String(dateOf(r)).slice(0, 10);
const flagsOf = (r) => (Array.isArray(r?.diagnosis?.flags) ? r.diagnosis.flags : []);
const SIDE_KO = { left: '왼쪽', right: '오른쪽' };
const SIDE_TO_KEY = { L: 'left', R: 'right' };

export const LINK_SOURCE_LABEL = { body: '신체정보', posture: '자세·체형', rom: 'ROM', imaging: '영상 확인' };

/**
 * 같은 회원의 최신 신체정보·자세·ROM 에서 이 부위에 참고가 되는 값을 문장으로 붙인다.
 * 새 판정 기준을 만들지 않는다: 저장된 값과 ROM 의 기존 제한 판정(flags)만 옮긴다.
 * @returns {Array<{source:'body'|'posture'|'rom'|'imaging', label:string, text:string, tone?:'match'|'info'}>}
 */
export function buildSpecialLinks({ regionId, side = '', bodyRecords = [], postureContext = null, postureReport = null, romReports = [], now = Date.now() } = {}) {
  const out = [];
  const region = REGION_BY_ID[regionId];
  if (!region) return out;

  // 1) 신체정보: 최근 14일 통증 NRS(0~10) — VAS(0~10)와 같은 눈금이지만 측정 시점·방법이 달라 합치지 않고 나란히만 보여 준다.
  const body = [...(Array.isArray(bodyRecords) ? bodyRecords : [])]
    .filter((r) => r && r.painNrs !== '' && r.painNrs != null && Number.isFinite(Number(r.painNrs)))
    .sort((a, b) => tsOf(b) - tsOf(a))[0];
  if (body && (!tsOf(body) || now - tsOf(body) <= BODY_PAIN_DAYS * DAY)) {
    out.push({ source: 'body', label: LINK_SOURCE_LABEL.body, tone: 'info', text: `최근 신체정보(${ymd(body)}) 통증 NRS ${Number(body.painNrs)}/10 — 이번 VAS와 측정 시점이 달라 합치지 않고 참고로만 봅니다.` });
  }

  // 2) 자세·체형: 저장된 값만(판정 없음). 부위별로 관련 지표만 고른다.
  const p = postureContext;
  if (p) {
    const when = `자세 측정 ${ymd(postureReport) || ''}`.trim();
    const f = p.frontal || {}; const s = p.sagittal || {};
    const bits = [];
    const mm = (v) => (Number.isFinite(v) ? `${Math.round(Math.abs(v))}mm` : null);
    if (['shoulder', 'neck', 'thoracic'].includes(regionId)) {
      if (mm(f.shoulderHeightDiffMm)) bits.push(`어깨 높이차 ${mm(f.shoulderHeightDiffMm)}`);
    }
    if (['neck', 'thoracic'].includes(regionId)) {
      if (mm(s.forwardHeadMm)) bits.push(`머리 앞쪽 이동 ${mm(s.forwardHeadMm)}`);
      if (Number.isFinite(s.kyphosisProxyDeg)) bits.push(`등 굽음 지표 ${Math.round(s.kyphosisProxyDeg)}°`);
    }
    if (['lumbar', 'pelvis'].includes(regionId)) {
      if (mm(f.pelvisHeightDiffMm)) bits.push(`골반 높이차 ${mm(f.pelvisHeightDiffMm)}${f.pelvisHigherSide ? `(${SIDE_KO[f.pelvisHigherSide] || f.pelvisHigherSide}이 높음)` : ''}`);
    }
    if (regionId === 'knee') {
      if (f.legAlignment) bits.push(`다리 정렬 ${f.legAlignment}`);
      if (Number.isFinite(s.kneeExtensionProxyDeg)) bits.push(`무릎 폄 지표 ${Math.round(s.kneeExtensionProxyDeg)}°`);
    }
    if (bits.length) out.push({ source: 'posture', label: LINK_SOURCE_LABEL.posture, tone: 'info', text: `${when}: ${bits.join(' · ')}` });
  }

  // 3) ROM: 같은 관절의 최신 측정에서 기존 "제한" 판정(left/right_restricted)을 옮긴다.
  if (region.joint) {
    const rom = (Array.isArray(romReports) ? romReports : [])
      .filter((r) => r && r.joint === region.joint && r.summary?.valid !== false && !flagsOf(r).includes('insufficient_data')
        && (!tsOf(r) || now - tsOf(r) <= LINK_MAX_DAYS * DAY))
      .sort((a, b) => tsOf(b) - tsOf(a))[0];
    if (rom) {
      const sides = ['left', 'right'].filter((k) => flagsOf(rom).includes(`${k}_restricted`));
      const wanted = SIDE_TO_KEY[side] || '';
      if (sides.length) {
        const match = wanted && sides.includes(wanted);
        out.push({
          source: 'rom', label: LINK_SOURCE_LABEL.rom, tone: match ? 'match' : 'info',
          text: `ROM(${ymd(rom)})에서 ${sides.map((k) => SIDE_KO[k]).join('·')} 가동범위 제한 판정${match ? ' — 증상 쪽과 같은 쪽입니다.' : wanted ? ' — 증상 쪽과 다른 쪽입니다. 양쪽을 비교해 확인하세요.' : '.'}`,
        });
      } else {
        out.push({ source: 'rom', label: LINK_SOURCE_LABEL.rom, tone: 'info', text: `ROM(${ymd(rom)})에서 제한으로 판정된 쪽은 없었습니다.` });
      }
    }
  }

  // 4) 영상: 앱 안에 저장된 값이 없어 안내만(X-ray·MRI 소견이 있으면 해당 메뉴에 기록).
  out.push({ source: 'imaging', label: LINK_SOURCE_LABEL.imaging, tone: 'info', text: 'X-ray·MRI 등 영상 소견이 있으면 "근골격계 영상 확인" 메뉴에서 함께 확인하세요.' });
  return out;
}
