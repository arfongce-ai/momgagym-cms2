// ai-measure/core/specialInsightsBase.js
// ═════════════════════════════════════════════════════════════════════════
//  스페셜 테스트 분석·평가(참고 소견) — 데이터 파일을 읽지 않는 순수 함수(결과리포트가 가볍게 불러오도록).
//
//  원칙 (2026-12-10 대표님 지시 · 기존 설계 원칙 유지)
//   · 트레이너가 체크한 양성/통증/음성 "개수"를 규칙으로 묶어 "~ 의심(가능성)"으로만 표현한다. 확정 진단이 아니다.
//   · 민감도·특이도는 점수·판정에 쓰지 않는다(원문 논문 대조 전). 개수와 쪽(좌/우)만 쓴다.
//   · ① 같은 부위 검사 묶음 → 부위 안 소견   ② 다른 부위 검사끼리 → 연결 소견   ③ 같은 관절 ROM(기존 제한 판정) → ROM 결합 소견
//   · 새 판정 기준 수치를 만들지 않는다. ROM 은 저장된 left/right_restricted · hypermobile 판정만 옮겨 쓰고,
//     자세는 romPostureIntegration.js 가 이미 쓰는 기준(어깨 18mm·전방머리 45mm·골반 15mm·무게중심 8%)만 쓴다.
//     신체정보 통증 NRS 는 문턱값 없이 이번 VAS 와 높다/낮다/같다만 비교한다.
//   · 문구에 "AI"를 쓰지 않는다(센터 콘텐츠 규칙).
// ═════════════════════════════════════════════════════════════════════════
import { REGION_BY_ID, regionLabel, SPECIAL_KIND } from './specialTestsBase';

export const INSIGHT_NOTE = '체크한 검사 결과를 규칙으로 묶은 참고 소견이며 진단이 아닙니다. 트레이너가 확인한 뒤, 필요하면 의료기관 진료를 권하세요.';
export const COMBINE_DAYS = 30;   // 다른 부위 스페셜 테스트를 묶는 기간
const ROM_MAX_DAYS = 365;         // buildSpecialLinks 의 ROM 연계와 같은 1년
const DAY = 86400000;
const BODY_PAIN_DAYS = 14;        // buildSpecialLinks 의 신체정보 통증 기준과 같은 14일
// 자세 기준: ai-measure/core/romPostureIntegration.js (shoulder_alignment_context 18 · forward_head_context 45 · pelvis_alignment_context 15 · cog_shift_context 8)와 같다.
export const POSTURE_LIMITS = { shoulderDiffMm: 18, forwardHeadMm: 45, pelvisDiffMm: 15, cogOffsetPct: 8 };

// ── 검사 묶음(같은 구조를 보는 검사끼리). 묶음에 없는 검사는 자기 target 이름으로 단독 소견을 만든다. ──
//   ids 는 specialTestData 의 검사 id. 묶음 라벨은 각 검사의 target(대상) 필드에서 가져온 말이다.
export const SUSPECT_GROUPS = [
  // 어깨
  { id: 'sh-impingement', label: '견봉하 충돌 증후군', ids: ['hawkins-kennedy', 'neer', 'painful-arc', 'yocum', 'scapular-assistance'] },
  { id: 'sh-cuff-supra', label: '극상근(회전근개) 건 병변', ids: ['empty-can', 'full-can', 'drop-arm', 'rent-test', 'supraspinatus-spring'] },
  { id: 'sh-cuff-infra', label: '극하근·소원근 병변', ids: ['drop-sign', 'lateral-rotation-lag', 'hornblowers'] },
  { id: 'sh-subscap', label: '견갑하근 병변', ids: ['bear-hug', 'lift-off', 'belly-press', 'internal-rotation-lag', 'belly-off-sign'] },
  { id: 'sh-biceps', label: '이두박근 장두 건 병변', ids: ['speeds', 'yergason', 'lippman-test', 'ludington-test'] },
  { id: 'sh-slap', label: '관절와순(SLAP) 병변', ids: ['obrien', 'crank-test', 'biceps-load1', 'biceps-load2', 'compression-rotation', 'anterior-slide-test', 'clunk-test', 'distraction-adduction-shoulder'] },
  { id: 'sh-ant-instab', label: '전방 견관절 불안정성', ids: ['apprehension', 'relocation', 'andrews-test', 'anterior-drawer-shoulder', 'rowe-test', 'dugas-test', 'load-shift'] },
  { id: 'sh-post-instab', label: '후방 견관절 불안정성', ids: ['jerk-test', 'posterior-apprehension', 'posterior-stress-shoulder'] },
  { id: 'sh-inf-instab', label: '하방 견관절 불안정성', ids: ['sulcus', 'feagin-test'] },
  { id: 'sh-ac', label: '견봉쇄골(AC) 관절 병변', ids: ['crossbody', 'paxinos', 'ac-compression'] },
  { id: 'sh-stiff', label: '어깨 가동성 제한(후방 관절낭 구축 등)', ids: ['apley-scratch', 'gird-test'] },
  // 무릎
  { id: 'kn-acl', label: '전방십자인대(ACL) 손상', ids: ['lachman', 'anterior-drawer-knee', 'pivot-shift', 'lever-sign', 'hughston-jerk-test', 'losee-test', 'slocum-test'] },
  { id: 'kn-pcl', label: '후방십자인대(PCL) 손상', ids: ['posterior-drawer-knee', 'posterior-sag-sign'] },
  { id: 'kn-mcl', label: '내측 측부인대(MCL) 손상', ids: ['valgus-stress-knee'] },
  { id: 'kn-lcl', label: '외측 측부인대(LCL) 손상', ids: ['varus-stress-knee'] },
  { id: 'kn-meniscus', label: '반월상 연골 파열', ids: ['mcmurray', 'thessaly', 'apley-grind', 'eges-test', 'bounce-home-test', 'apley-distraction'] },
  { id: 'kn-plc', label: '후외측 구조물 손상', ids: ['dial-test', 'external-rotation-recurvatum'] },
  { id: 'kn-patella', label: '슬개대퇴(슬개골) 문제', ids: ['patella-apprehension', 'patellofemoral-grind'] },
  { id: 'kn-itb', label: '장경인대 증후군', ids: ['nobles-compression', 'renne-test'] },
  // 목·흉추
  { id: 'nk-radic', label: '경추 신경근 압박(경추 방사통)', ids: ['spurling', 'cervical-distraction', 'cervical-compression', 'shoulder-abduction-sign', 'valsalva'] },
  { id: 'nk-tos', label: '흉곽출구 증후군(TOS)', ids: ['eden-test', 'roos-test', 'adson-test', 'brachial-plexus-compression', 'wrights-test', 'cyriax-release', 'cervical-rotation-lateral-flexion'] },
  // 팔꿈치·손목
  { id: 'el-lateral', label: '외측 상과염(테니스 엘보)', ids: ['cozen', 'mills', 'maudsley'] },
  { id: 'el-medial', label: '내측 상과염(골퍼 엘보)', ids: ['golfers-elbow', 'reverse-cozen', 'reverse-mills'] },
  { id: 'el-ucl', label: '팔꿈치 내측 측부인대(UCL) 손상', ids: ['moving-valgus', 'valgus-stress-elbow', 'milking-maneuver'] },
  { id: 'el-cubital', label: '척골신경 포착(팔꿈치터널)', ids: ['tinel-elbow', 'elbow-flexion-test', 'scratch-collapse'] },
  { id: 'el-biceps', label: '원위 이두근 건 파열', ids: ['hook-test', 'biceps-squeeze'] },
  { id: 'wr-dq', label: '드케르벵 건막염', ids: ['finkelstein', 'eichhoff'] },
  { id: 'wr-cts', label: '수근관 증후군', ids: ['carpal-compression', 'reverse-phalen', 'phalen', 'tinel-wrist'] },
  { id: 'wr-tfcc', label: '삼각섬유연골복합체(TFCC) 손상', ids: ['tfcc-compression', 'fovea-sign', 'ulnar-grinding'] },
  { id: 'ul-tension', label: '상지 신경 긴장(정중·요골·척골 신경가동성)', ids: ['ultt1', 'ultt2a', 'ultt2b', 'ultt3'] },
  // 허리·골반
  { id: 'lb-radic', label: '요추 신경근 자극(추간판 탈출 등)', ids: ['straight-leg-raise-lumbar', 'crossed-slr', 'slump-lumbar', 'bowstring-test', 'bragard-test', 'kemps-test', 'slr', 'slump'] },
  { id: 'pv-si', label: '천장관절(SIJ) 기능 이상', ids: ['si-compression', 'si-distraction', 'posterior-pelvic-pain', 'gaenslen', 'sacral-thrust', 'gillet-test', 'yeomans-test', 'active-slr'] },
  { id: 'pv-hip', label: '고관절 병변(충돌·관절와순 등)', ids: ['fadir', 'faber', 'hibbs-test'] },
  { id: 'pv-piriformis', label: '이상근 증후군(심부 둔근)', ids: ['flexion-abduction-er', 'fair-test', 'beatty-test'] },
  { id: 'pv-flexor', label: '엉덩 굽힘근·대퇴직근 단축', ids: ['thomas-test', 'ely-test', 'kendall-test'] },
  // 발목
  { id: 'an-lateral', label: '외측 발목 인대(ATFL·CFL) 손상', ids: ['anterior-drawer-ankle', 'talar-tilt'] },
  { id: 'an-syndesmosis', label: '경비인대 결합 손상(높은 발목 염좌)', ids: ['squeeze-test-ankle', 'external-rotation-stress', 'cotton-test', 'fibular-translation'] },
  { id: 'an-achilles', label: '아킬레스건 파열', ids: ['thompson', 'matles-test'] },
];

const GROUP_OF = new Map();
SUSPECT_GROUPS.forEach((g) => g.ids.forEach((id) => { if (!GROUP_OF.has(id)) GROUP_OF.set(id, g); }));
export const groupOfTest = (id) => GROUP_OF.get(id) || null;

const SIDE_KO = { L: '좌', R: '우' };
const shortTarget = (t) => String(t?.target || t?.ko || t?.id || '').replace(/\s*[(（].*$/, '').trim() || String(t?.ko || t?.id || '');

/** 한 검사의 상태: pos 양성 > pain 통증만 > neg 음성 > '' (시행불가·미체크). */
export function testStatus(t) {
  const r = ['L', 'R'].map((k) => t?.sides?.[k]?.result || '');
  if (r.includes('pos')) return 'pos';
  if (r.includes('pain')) return 'pain';
  if (r.includes('neg')) return 'neg';
  return '';
}
const sidesWith = (t, result) => ['L', 'R'].filter((k) => t?.sides?.[k]?.result === result);
const sideText = (sides) => (sides.length ? sides.map((k) => SIDE_KO[k]).join('·') : '');

// ── ② 부위 안 소견 ─────────────────────────────────────────────────────────
/**
 * 저장용 tests 배열 → 소견. 양성 1개·2개 이상 모두 "질환명 의심"(2개 이상은 level=strong 으로 구분), 통증만 = "참고", 음성만 2개 이상 = "가능성 낮음".
 * @returns {{findings: Array, lowered: Array, negativeCount:number}}
 */
export function analyzeSpecialTests(tests = []) {
  const bucket = new Map();
  let negativeCount = 0;
  (Array.isArray(tests) ? tests : []).forEach((t) => {
    if (!t?.id) return;
    const st = testStatus(t);
    if (st === 'neg') negativeCount += 1;
    const g = GROUP_OF.get(t.id);
    const key = g ? g.id : `t:${t.id}`;
    const b = bucket.get(key) || { groupId: key, label: g ? g.label : shortTarget(t), pos: 0, pain: 0, neg: 0, posSides: new Set(), testIds: [], refer: false };
    if (st === 'pos') { b.pos += 1; sidesWith(t, 'pos').forEach((k) => b.posSides.add(k)); if (t.caution) b.refer = true; b.testIds.push(t.id); }
    else if (st === 'pain') { b.pain += 1; b.testIds.push(t.id); }
    else if (st === 'neg') b.neg += 1;
    bucket.set(key, b);
  });
  const findings = []; const lowered = [];
  bucket.forEach((b) => {
    const sides = ['L', 'R'].filter((k) => b.posSides.has(k));
    if (b.pos > 0 || b.pain > 0) {
      const level = b.pos >= 2 ? 'strong' : b.pos === 1 ? 'possible' : 'weak';
      const side = sideText(sides) ? ` (${sideText(sides)})` : '';
      const negNote = b.neg > 0 ? ` · 같은 묶음 음성 ${b.neg}개` : '';
      const text = level === 'strong' ? `${b.label} 의심${side} — 관련 검사 ${b.pos}개 양성${negNote}`
        : level === 'possible' ? `${b.label} 의심${side} — 관련 검사 1개 양성${negNote}`
          : `${b.label} 관련 통증 유발 — 양성은 아님, 참고만${negNote}`;
      findings.push({
        groupId: b.groupId, label: b.label, level, pos: b.pos, pain: b.pain, neg: b.neg, sides, testIds: b.testIds.slice(0, 8),
        refer: b.refer, text: b.refer ? `${text} — 의료기관 확인 권장` : text,
      });
    } else if (b.neg >= 2) {
      lowered.push({ groupId: b.groupId, label: b.label, neg: b.neg, text: `${b.label}: 음성 ${b.neg}개 — 가능성 낮아 보임` });
    }
  });
  const rank = { strong: 0, possible: 1, weak: 2 };
  findings.sort((a, b) => rank[a.level] - rank[b.level] || b.pos - a.pos);
  return { findings, lowered, negativeCount };
}

// ── ③ 다른 부위·ROM 과 결합 ───────────────────────────────────────────────
const tsOfRecord = (r) => { const t = Date.parse(r?.endedAt || r?.startedAt || r?.measuredAt || r?.createdAt || ''); return Number.isFinite(t) ? t : 0; };

/** 같은 회원의 저장 세션에서 "지정 부위를 뺀" 부위별 최신 스페셜 기록(최근 COMBINE_DAYS 일). */
export function pickRecentOtherRegions(sessions = [], exceptRegionId = '', now = Date.now()) {
  const best = new Map();
  (Array.isArray(sessions) ? sessions : []).forEach((s) => {
    const d = s?.data;
    if (s?.menu !== 'special' || d?.kind !== SPECIAL_KIND || !d.regionId || d.regionId === exceptRegionId) return;
    const t = tsOfRecord(d) || Date.parse(s?.createdAt || s?.date || '') || 0;
    if (t && now - t > COMBINE_DAYS * DAY) return;
    const prev = best.get(d.regionId);
    if (!prev || t >= prev.t) best.set(d.regionId, { t, data: d, sessionId: s.id || '' });
  });
  return [...best.values()].map((x) => x.data);
}

// 부위 규칙: needs 는 모두(AND) 만족해야 한다. 한 need = { region?: string|string[], groups?: string[], any?: need[] }.
const REGION_RULES = [
  {
    id: 'shoulder-wrist-elbow', title: '팔꿈치 연결 구간 병변 의심', suggest: 'elbow', skipIfTested: 'elbow',
    needs: [{ region: 'shoulder' }, { region: 'wrist' }],
    text: '어깨와 손목 검사가 모두 양성입니다. 두 부위 사이의 팔꿈치·전완(근막과 신경이 지나는 길) 문제가 영향을 주고 있을 수 있어 팔꿈치 스페셜 테스트를 권합니다.',
  },
  {
    id: 'upper-limb-elbow-center', title: '팔꿈치 중심의 상지 연결 문제 의심',
    needs: [{ region: 'shoulder' }, { region: 'elbow' }, { region: 'wrist' }],
    text: '어깨·팔꿈치·손목 모두 양성입니다. 한 곳의 문제가 팔 전체로 퍼졌을 가능성이 있어, 팔꿈치를 중심으로 사용 습관과 부하를 함께 확인하세요.',
  },
  {
    id: 'neck-shoulder', title: '경추성 어깨 통증(경추 신경근·흉곽출구 증후군) 의심',
    needs: [{ groups: ['nk-radic', 'nk-tos'] }, { region: 'shoulder' }],
    text: '목·흉곽출구 쪽 검사와 어깨 검사가 함께 양성입니다. 어깨 통증이 목에서 내려오는 신경 문제와 겹쳐 있을 수 있어 목 가동·신경 증상을 같이 확인하세요.',
  },
  {
    id: 'double-crush', title: '이중 압박 증후군(Double Crush) 의심',
    needs: [{ groups: ['nk-radic'] }, { any: [{ groups: ['wr-cts'] }, { groups: ['el-cubital'] }, { groups: ['ul-tension'] }] }],
    text: '경추 신경근 검사와 팔꿈치·손목 신경 검사가 모두 양성입니다. 한 신경이 여러 곳에서 눌리는 이중 압박 가능성이 있어 위쪽(목)과 아래쪽(손목·팔꿈치)을 함께 확인하세요.',
  },
  {
    id: 'tos-distal', title: '흉곽출구 증후군 + 팔 끝 신경 포착 동반 의심',
    needs: [{ groups: ['nk-tos'] }, { any: [{ groups: ['wr-cts'] }, { groups: ['el-cubital'] }, { groups: ['ul-tension'] }] }],
    text: '흉곽출구 검사와 손목·팔꿈치 신경 검사가 함께 양성입니다. 신경이 지나는 길 전체(목~손)의 압박·긴장 가능성을 의심합니다.',
  },
  {
    id: 'lumbar-pelvis', title: '요추 신경근 자극 + 천장관절·이상근·고관절 병변 동반 의심',
    needs: [{ groups: ['lb-radic'] }, { any: [{ groups: ['pv-si'] }, { groups: ['pv-piriformis'] }, { groups: ['pv-hip'] }] }],
    text: '요추 신경근 검사와 골반·고관절 검사가 함께 양성입니다. 다리로 퍼지는 통증의 원인이 허리, 골반, 엉덩이 근육 중 어디인지 구분이 필요하며 둘 다 영향 중일 수 있습니다.',
  },
  {
    id: 'lumbar-nerve-repeat', title: '요추 신경근 병증(Lumbar Radiculopathy) 의심 (여러 검사 반복 양성)',
    needs: [{ groups: ['lb-radic'], region: 'lumbar' }, { groups: ['lb-radic'], region: 'nerve' }],
    text: '허리 검사와 신경 검사(SLR·슬럼프)에서 같은 방향의 양성이 나왔습니다. 신경근 자극 소견의 신뢰가 높아집니다.',
  },
  {
    id: 'hip-knee', title: '고관절 병변에 의한 무릎 연관통 의심',
    needs: [{ region: 'pelvis' }, { region: 'knee' }],
    text: '골반·고관절 검사와 무릎 검사가 모두 양성입니다. 고관절 문제가 무릎 통증으로 이어지는 경우가 있어 고관절 가동·근력을 함께 확인하세요.',
  },
  {
    id: 'knee-ankle', title: '발목–무릎 하지 연결 문제 의심',
    needs: [{ region: 'knee' }, { region: 'ankle' }],
    text: '무릎과 발목 검사가 모두 양성입니다. 발목 불안정이 무릎 부하를 키우거나 그 반대일 수 있어 한 다리 전체의 정렬과 체중 이동을 확인하세요.',
  },
];

// ROM 결합 문구(묶음별). restricted = 같은 쪽 가동범위 제한 판정 / hyper = 과가동 판정.
const ROM_NOTES = {
  'sh-impingement': { restricted: '충돌 소견과 어깨 가동범위 제한이 같은 쪽에 함께 있습니다. 견갑골 움직임이나 후방 관절낭이 뻣뻣해 충돌이 생기는지, 능동·수동 가동범위를 비교해 확인하세요.' },
  'sh-cuff-supra': { restricted: '회전근개 건 소견과 가동범위 제한이 함께 있습니다. 통증 때문에 못 올리는 제한인지(수동은 되는지) 구조 자체의 제한인지 구분하세요.' },
  'sh-cuff-infra': { restricted: '외회전 근육 소견과 가동범위 제한이 함께 있습니다. 능동·수동 가동범위 차이로 통증성 제한인지 확인하세요.' },
  'sh-subscap': { restricted: '견갑하근 소견과 가동범위 제한이 함께 있습니다. 내회전·뒷짐 동작의 능동·수동 차이를 확인하세요.' },
  'sh-stiff': { restricted: '가동성 검사와 ROM 제한이 같은 쪽에서 모두 나왔습니다. 후방 관절낭·관절 자체의 뻣뻣함 가능성이 높아집니다.' },
  'sh-ant-instab': { hyper: '불안정성 소견과 어깨 과가동 판정이 함께 있습니다. 관절이 헐거운 체질적 요인이 겹쳤을 수 있어 안정화 중심으로 접근을 고려하세요.' },
  'sh-post-instab': { hyper: '불안정성 소견과 어깨 과가동 판정이 함께 있습니다. 안정화 중심 접근을 고려하세요.' },
  'sh-inf-instab': { hyper: '하방 불안정성 소견과 과가동 판정이 함께 있습니다. 전반적인 관절 이완 여부를 확인하세요.' },
  'kn-meniscus': { restricted: '반월상 연골 소견과 무릎 가동범위 제한이 함께 있습니다. 완전히 펴지거나 굽혀지지 않는 걸림(잠김) 증상이 있는지 확인하세요.' },
  'kn-acl': { restricted: '십자인대 소견과 무릎 가동범위 제한이 함께 있습니다. 부종이나 통증 때문에 움직임이 막힌 것인지 확인하세요.' },
  'kn-pcl': { restricted: '십자인대 소견과 무릎 가동범위 제한이 함께 있습니다. 부종·통증으로 인한 제한인지 확인하세요.' },
  'kn-patella': { restricted: '슬개골 소견과 무릎 가동범위 제한이 함께 있습니다. 굽힐 때 슬개골이 눌리는 통증인지 확인하세요.' },
  'pv-hip': { restricted: '고관절 검사와 고관절 가동범위 제한이 같은 쪽에 함께 있습니다. 관절 안쪽 병변(충돌·관절와순) 가능성이 높아져 우선 확인이 필요합니다.' },
  'pv-si': { restricted: '천장관절 검사는 양성인데 고관절 가동범위 제한이 같은 쪽에 있습니다. 고관절이 원인인지 천장관절이 원인인지 구분하세요.' },
  'pv-piriformis': { restricted: '이상근 소견과 고관절 가동범위 제한이 함께 있습니다. 엉덩이 근육 긴장으로 인한 제한인지 확인하세요.' },
  'an-lateral': { restricted: '외측 인대 소견과 발목 가동범위 제한이 함께 있습니다. 부종이나 통증으로 막힌 제한인지 확인하세요.' },
  'an-syndesmosis': { restricted: '경비인대 결합 소견과 발목 가동범위 제한이 함께 있습니다. 발목 위쪽 염좌의 회복 단계를 확인하세요.' },
  'el-lateral': { restricted: '상과염 소견과 팔꿈치 가동범위 제한이 함께 있습니다. 완전히 펴지는지 확인해 관절 안쪽 문제와 구분하세요.' },
  'el-medial': { restricted: '상과염 소견과 팔꿈치 가동범위 제한이 함께 있습니다. 완전히 펴지는지 확인해 관절 안쪽 문제와 구분하세요.' },
  'nk-radic': { restricted: '경추 신경근 소견과 목 가동범위 제한이 함께 있습니다. 어느 방향에서 팔 증상이 심해지는지 함께 확인하세요.' },
  'lb-radic': { restricted: '요추 신경근 소견과 몸통 가동범위 제한이 함께 있습니다. 어느 방향에서 다리 증상이 심해지는지 확인하세요.' },
};
const ROM_GENERIC = {
  restricted: (label, where) => `${label} 소견과 ${where} 가동범위 제한이 같은 쪽에 함께 있습니다. 같은 구조의 문제일 가능성이 높아지며, 통증 때문에 제한된 것인지 수동 가동범위로 확인하세요.`,
  hyper: (label, where) => `${label} 소견과 ${where} 과가동 판정이 함께 있습니다. 관절 이완 여부를 확인하세요.`,
};

const flagsOf = (r) => (Array.isArray(r?.diagnosis?.flags) ? r.diagnosis.flags : []);
const romTs = (r) => { const t = Date.parse(r?.measuredAt || r?.createdAt || r?.recordedAt || r?.date || ''); return Number.isFinite(t) ? t : 0; };
const SIDE_TO_KEY = { L: 'left', R: 'right' };

function latestRom(romReports, joint, now) {
  if (!joint) return null;
  return (Array.isArray(romReports) ? romReports : [])
    .filter((r) => r && r.joint === joint && r.summary?.valid !== false && !flagsOf(r).includes('insufficient_data') && (!romTs(r) || now - romTs(r) <= ROM_MAX_DAYS * DAY))
    .sort((a, b) => romTs(b) - romTs(a))[0] || null;
}

// 규칙 안의 한 조건이 이 기록 묶음에서 맞는지 본다. 맞으면 {regions, sides} 를 돌려준다.
function matchNeed(need, entries) {
  if (need.any) { for (const n of need.any) { const m = matchNeed(n, entries); if (m) return m; } return null; }
  const regions = need.region ? [].concat(need.region) : null;
  const sides = new Set(); const hitRegions = new Set(); let hit = false;
  entries.forEach((e) => {
    if (regions && !regions.includes(e.regionId)) return;
    e.findings.forEach((f) => {
      if (f.pos < 1) return;
      if (need.groups && !need.groups.includes(f.groupId)) return;
      hit = true; hitRegions.add(e.regionId); f.sides.forEach((k) => sides.add(k));
    });
  });
  return hit ? { regions: hitRegions, sides } : null;
}
const sidesCompatible = (list) => {
  const known = list.map((s) => s.sides).filter((s) => s.size > 0);
  if (known.length < 2) return true;
  return [...known[0]].some((k) => known.every((s) => s.has(k)));
};

/**
 * 현재 기록 + (같은 회원의) 다른 부위 최근 기록 + ROM → 결합 소견.
 * @param {{current:object, others?:object[], romReports?:object[], postureContext?:object|null, postureDate?:string, bodyRecords?:object[], now?:number}} p
 * @returns {Array<{id:string, kind:'region'|'rom'|'posture'|'body', title:string, text:string, sources:string[], suggest?:string}>}
 */
export function combineSpecialInsights({ current, others = [], romReports = [], postureContext = null, postureDate = '', bodyRecords = [], now = Date.now() } = {}) {
  const out = [];
  if (!current?.regionId) return out;
  const entryOf = (rec) => ({ regionId: rec.regionId, findings: analyzeSpecialTests(rec.tests).findings, rec });
  const entries = [entryOf(current), ...(Array.isArray(others) ? others : []).filter((r) => r?.regionId && r.regionId !== current.regionId).map(entryOf)];
  const hasPos = (e) => e.findings.some((f) => f.pos >= 1);
  const testedRegions = new Map(entries.map((e) => [e.regionId, e]));

  // 부위끼리 — 현재 기록이 조건에 들어 있을 때만(이미 본 다른 부위끼리의 결합을 반복해서 보여 주지 않는다).
  REGION_RULES.forEach((rule) => {
    if (rule.skipIfTested && testedRegions.has(rule.skipIfTested)) return;
    const matches = rule.needs.map((n) => matchNeed(n, entries));
    if (matches.some((m) => !m)) return;
    if (!matches.some((m) => m.regions.has(current.regionId))) return;
    if (!sidesCompatible(matches)) return;
    const involved = [...new Set(matches.flatMap((m) => [...m.regions]))];
    out.push({
      id: rule.id, kind: 'region', title: rule.title, text: rule.text, suggest: rule.suggest,
      sources: involved.map((r) => `${regionLabel(r)} 스페셜 테스트`),
    });
  });

  // ROM — 같은 관절의 최신 ROM 판정과 현재 부위 소견.
  const cur = entries[0];
  const joint = REGION_BY_ID[current.regionId]?.joint;
  const rom = latestRom(romReports, joint, now);
  if (rom && hasPos(cur)) {
    const flags = flagsOf(rom);
    const restricted = ['left', 'right'].filter((k) => flags.includes(`${k}_restricted`));
    const hyper = ['left', 'right'].filter((k) => flags.includes(`${k}_hypermobile`));
    const where = `${regionLabel(current.regionId)} ROM`;
    const date = String(rom.measuredAt || rom.createdAt || rom.recordedAt || rom.date || '').slice(0, 10);
    let n = 0;
    cur.findings.filter((f) => f.pos >= 1).forEach((f) => {
      if (n >= 3) return;
      const sameSide = (keys) => !f.sides.length || keys.some((k) => f.sides.some((s) => SIDE_TO_KEY[s] === k));
      const sideLabel = (keys) => keys.map((k) => (k === 'left' ? '좌' : '우')).join('·');
      const note = ROM_NOTES[f.groupId] || {};
      if (restricted.length && sameSide(restricted) && (note.restricted || !note.hyper)) {
        out.push({
          id: `rom-restricted-${f.groupId}`, kind: 'rom', title: `${f.label} 의심 + ${where} 제한(${sideLabel(restricted)})`,
          text: (note.restricted || ROM_GENERIC.restricted(f.label, where)), sources: [`${regionLabel(current.regionId)} 스페셜 테스트`, `${where}(${date})`],
        });
        n += 1;
      } else if (hyper.length && sameSide(hyper) && (note.hyper || !note.restricted)) {
        out.push({
          id: `rom-hyper-${f.groupId}`, kind: 'rom', title: `${f.label} 의심 + ${where} 과가동(${sideLabel(hyper)})`,
          text: (note.hyper || ROM_GENERIC.hyper(f.label, where)), sources: [`${regionLabel(current.regionId)} 스페셜 테스트`, `${where}(${date})`],
        });
        n += 1;
      }
    });
  }
  // 자세·체형 / 신체정보 — 현재 부위에 양성 소견이 있을 때만.
  if (hasPos(cur)) {
    const top = cur.findings.find((f) => f.pos >= 1);
    const posture = postureCombo(current.regionId, top, postureContext, postureDate);
    if (posture) out.push(posture);
    const body = bodyCombo(current, top, bodyRecords, now);
    if (body) out.push(body);
  }
  return out;
}

const mmText = (v) => (Number.isFinite(v) ? `${Math.round(Math.abs(v))}mm` : '');
const POSTURE_SIDE = { left: '왼쪽', right: '오른쪽' };

function postureCombo(regionId, top, ctx, date) {
  if (!ctx || !top) return null;
  const rel = ctx.reliability || {};
  if (Number.isFinite(rel.validCount) && rel.requiredCount && rel.validCount / rel.requiredCount < 0.7) return null; // 신뢰도 낮으면 결합하지 않는다
  const f = ctx.frontal || {}; const sg = ctx.sagittal || {}; const cog = ctx.cog || {};
  const shoulder = Number.isFinite(f.shoulderHeightDiffMm) && Math.abs(f.shoulderHeightDiffMm) >= POSTURE_LIMITS.shoulderDiffMm ? `어깨 높이차 ${mmText(f.shoulderHeightDiffMm)}` : '';
  const head = Number.isFinite(sg.forwardHeadMm) && Math.abs(sg.forwardHeadMm) >= POSTURE_LIMITS.forwardHeadMm ? `머리 앞쪽 이동 ${mmText(sg.forwardHeadMm)}` : '';
  const pelvis = Number.isFinite(f.pelvisHeightDiffMm) && Math.abs(f.pelvisHeightDiffMm) >= POSTURE_LIMITS.pelvisDiffMm
    ? `골반 높이차 ${mmText(f.pelvisHeightDiffMm)}${f.pelvisHigherSide ? `(${POSTURE_SIDE[f.pelvisHigherSide] || f.pelvisHigherSide}이 높음)` : ''}` : '';
  const shift = cog.available && Number.isFinite(cog.offsetPct) && Math.abs(cog.offsetPct) >= POSTURE_LIMITS.cogOffsetPct ? `무게중심 편위 ${Math.round(Math.abs(cog.offsetPct))}%` : '';
  const when = String(date || ctx.measuredAt || '').slice(0, 10);
  const mk = (suffix, bits, text) => ({
    id: `posture-${regionId}`, kind: 'posture', title: `${top.label} 의심 + 자세 요인(${suffix})`, text,
    sources: [`${regionLabel(regionId)} 스페셜 테스트`, `자세·체형${when ? `(${when})` : ''}: ${bits.join(' · ')}`],
  });
  if (regionId === 'shoulder') {
    const bits = [shoulder, head].filter(Boolean);
    if (bits.length) return mk('어깨 정렬·전방머리', bits, `어깨 검사 소견과 함께 ${bits.join(', ')}이(가) 관찰됩니다. 견갑·흉곽 정렬과 목·등 보상이 어깨 증상에 영향을 주고 있을 수 있어 자세와 가동성을 함께 확인하세요.`);
  }
  if (regionId === 'neck' || regionId === 'thoracic') {
    const bits = [head, shoulder].filter(Boolean);
    if (bits.length) return mk('목·어깨 정렬', bits, `목·흉추 검사 소견과 함께 ${bits.join(', ')}이(가) 관찰됩니다. 자세가 신경·혈관이 지나는 통로를 좁히는 요인일 수 있어 목·어깨 정렬을 함께 확인하세요.`);
  }
  if (regionId === 'elbow' || regionId === 'wrist') {
    const bits = [shoulder, head].filter(Boolean);
    if (bits.length) return mk('어깨·목 정렬', bits, `팔 쪽 검사 소견과 함께 ${bits.join(', ')}이(가) 관찰됩니다. 어깨·목 정렬이 팔로 가는 신경과 근막 경로에 영향을 줄 수 있어 위쪽 정렬도 함께 확인하세요.`);
  }
  if (['lumbar', 'pelvis', 'knee', 'ankle'].includes(regionId)) {
    const bits = [pelvis, shift].filter(Boolean);
    if (bits.length) return mk('골반·체중 분배', bits, `하체 검사 소견과 함께 ${bits.join(', ')}이(가) 관찰됩니다. 한쪽 다리에 부하가 쏠려 증상 쪽 구조에 영향을 줄 수 있어 체중 분배와 골반 정렬을 함께 확인하세요.`);
  }
  return null;
}

const vasOf = (rec) => (Number.isFinite(rec?.subjective?.vasNow) ? rec.subjective.vasNow : null);
const bodyTs = (r) => { const t = Date.parse(r?.measuredAt || r?.createdAt || r?.recordedAt || r?.date || ''); return Number.isFinite(t) ? t : 0; };

function bodyCombo(current, top, bodyRecords, now) {
  const body = [...(Array.isArray(bodyRecords) ? bodyRecords : [])]
    .filter((r) => r && r.painNrs !== '' && r.painNrs != null && Number.isFinite(Number(r.painNrs)))
    .sort((a, b) => bodyTs(b) - bodyTs(a))[0];
  if (!body || (bodyTs(body) && now - bodyTs(body) > BODY_PAIN_DAYS * DAY)) return null;
  const nrs = Number(body.painNrs);
  const vas = vasOf(current);
  const when = String(body.measuredAt || body.createdAt || body.recordedAt || body.date || '').slice(0, 10);
  let text;
  if (vas == null) text = `최근 신체정보에 일상 통증 NRS ${nrs}/10이 기록돼 있습니다. 이번 양성 소견이 일상 통증과 이어지는지 함께 확인하세요.`;
  else if (nrs === 0 && vas > 0) text = `최근 일상 통증은 NRS 0이었는데 이번 VAS는 ${vas}/10입니다. 평소엔 없다가 특정 동작이나 부하에서만 나타나는 통증일 수 있어 어떤 동작에서 아픈지 확인하세요.`;
  else if (vas > nrs) text = `이번 VAS ${vas}/10이 최근 일상 통증 NRS ${nrs}/10보다 높습니다. 최근에 악화됐거나 검사 자극으로 올라간 것일 수 있어 경과를 다시 확인하세요.`;
  else if (vas < nrs) text = `이번 VAS ${vas}/10이 최근 일상 통증 NRS ${nrs}/10보다 낮습니다. 검사 당일 컨디션이 나았거나 일상 동작에서 더 아픈 것일 수 있어 일상 통증 유발 동작을 확인하세요.`;
  else text = `이번 VAS ${vas}/10이 최근 일상 통증 NRS ${nrs}/10과 같습니다. 일상 통증과 이번 양성 소견이 이어진다고 볼 수 있습니다.`;
  return {
    id: 'body-pain', kind: 'body', title: `${top.label} 의심 + 최근 신체정보 통증 NRS ${nrs}/10`, text,
    sources: [`${regionLabel(current.regionId)} 스페셜 테스트`, `신체정보${when ? `(${when})` : ''} 통증 NRS ${nrs}/10`],
  };
}

/** 저장용으로 줄인 결합 소견(문구 길이 제한·개수 제한). */
export function trimCombos(combos = []) {
  return (Array.isArray(combos) ? combos : []).slice(0, 8).map((c) => ({
    id: String(c.id || '').slice(0, 60), kind: ['rom', 'posture', 'body'].includes(c.kind) ? c.kind : 'region',
    title: String(c.title || '').slice(0, 80), text: String(c.text || '').slice(0, 260),
    sources: (Array.isArray(c.sources) ? c.sources : []).slice(0, 4).map((s) => String(s).slice(0, 40)),
    ...(c.suggest ? { suggest: String(c.suggest).slice(0, 20) } : {}),
  }));
}
