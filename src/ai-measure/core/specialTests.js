// ai-measure/core/specialTests.js
// ════════════════════════════════════════════════════════════════════════
//  스페셜 테스트(정형 도수검사) — 검사 데이터(179개)가 필요한 함수 + 기본 부분 재노출.
//   · 상수·부위·질문·요약·회차 비교·연계(데이터 불필요)는 specialTestsBase.js 에 있다.
//   · 측정 화면·테스트는 이 파일 하나만 불러오면 전부 쓸 수 있다.
// ════════════════════════════════════════════════════════════════════════
import { SPECIAL_TESTS } from './specialTestData';
import {
  SPECIAL_KIND, SPECIAL_VERSION, REGION_QUESTIONS, RESULT_RANK, SIDE_KEYS, SENS_HIGH, SPEC_HIGH, STRUCTURE_LABEL, REGION_BY_ID,
  purposeOf, regionLabel, emptySubjective, clampVas, summarizeSpecial,
} from './specialTestsBase';
import { analyzeSpecialTests, trimCombos, testStatus } from './specialInsightsBase';

export * from './specialTestsBase';
export * from './specialInsightsBase';

// ── 테스트 색인 ────────────────────────────────────────────────────────────
export const TEST_BY_ID = Object.fromEntries(SPECIAL_TESTS.map((t) => [t.id, t]));
export const getSpecialTest = (id) => TEST_BY_ID[id] || null;
export const testsOfRegion = (regionId) => SPECIAL_TESTS.filter((t) => t.region === regionId);


/** 목록 필터: 부위·평가대상·목적·검색어. 빈 값은 전체. */
export function filterSpecialTests({ region = '', structure = '', purpose = '', query = '' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  return SPECIAL_TESTS.filter((t) => {
    if (region && t.region !== region) return false;
    if (structure && t.st !== structure) return false;
    if (purpose && purposeOf(t) !== purpose) return false;
    if (q && !`${t.ko} ${t.en} ${t.target}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

// 시행 방법 요약(표시용): 영문 괄호를 지우고 군더더기 공백을 정리한다. 원문은 steps 에 그대로 있다.
export function briefSteps(test) {
  return (test?.steps || []).map((s) => String(s)
    .replace(/\s*\([A-Za-z0-9 ,.'/+\-–—:;%°]+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()).filter(Boolean);
}

// ── 추천(부위당 3개) ──────────────────────────────────────────────────────
export const RECOMMEND_COUNT = 3;

/**
 * 기본 세트 + 선택한 증상 칩으로 상위 3개를 고른다. 의뢰·위험(caution) 검사는 제외.
 * 점수: 기본 세트 1~3점(순서), 칩 가산 10·9·8점(칩 안의 순서). 동점이면 기본 세트 순서.
 * @returns {Array<{id:string, score:number, reasons:string[]}>}
 */
export function recommendSpecialTests({ regionId, aggravators = [] } = {}) {
  return rankSpecialTests({ regionId, aggravators }).slice(0, RECOMMEND_COUNT);
}

/** 추천 점수 전체 순위(자르지 않음). recommendSpecialTests 와 추가 추천이 같은 점수를 쓴다. */
function rankSpecialTests({ regionId, aggravators = [] } = {}) {
  const q = REGION_QUESTIONS[regionId];
  if (!q) return [];
  const score = new Map();
  const reasons = new Map();
  const bump = (id, pts, why) => {
    const t = TEST_BY_ID[id];
    // 같은 부위 검사만, 의뢰·위험(caution) 검사는 추천하지 않는다.
    if (!t || t.caution || t.region !== regionId) return;
    score.set(id, (score.get(id) || 0) + pts);
    if (why) {
      const list = reasons.get(id) || [];
      if (!list.includes(why)) list.push(why);
      reasons.set(id, list);
    }
  };
  q.base.forEach((id, i) => bump(id, 3 - i > 0 ? 3 - i : 1, '기본 세트'));
  const chosen = new Set(aggravators);
  q.chips.filter((c) => chosen.has(c.id)).forEach((c) => {
    c.boost.forEach((id, i) => bump(id, Math.max(8, 10 - i), c.label));
  });
  const order = new Map(q.base.map((id, i) => [id, i]));
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1] || (order.get(a[0]) ?? 99) - (order.get(b[0]) ?? 99))
    .map(([id, s]) => ({ id, score: s, reasons: reasons.get(id) || [] }));
}


// ── ① 추가 추천: 음성이 2개 이상이면 같은 부위의 "다른 구조"를 보는 검사를 더 권한다 ──────────────
export const EXTRA_TRIGGER_NEG = 2;   // 음성 검사 개수 기준
export const EXTRA_COUNT = 3;

// 이 부위 증상이 다른 부위에서 올 때를 위한 인접 부위(안내만 — 부위를 바꾸는 건 트레이너가 한다).
const RELATED_REGIONS = {
  neck: [['shoulder', '목 통증이 어깨에서 올 수 있어'], ['nerve', '팔 저림이면 신경 검사로']],
  shoulder: [['neck', '어깨 통증이 목(경추)에서 내려올 수 있어'], ['thoracic', '흉곽출구·견갑 쪽 원인도']],
  thoracic: [['neck', '목·흉곽출구 연결 확인'], ['shoulder', '어깨 쪽 영향도']],
  elbow: [['neck', '팔꿈치 증상이 목 신경에서 올 수 있어'], ['wrist', '손목·전완 쪽도'], ['shoulder', '어깨 쪽 영향도']],
  wrist: [['neck', '손목 증상이 목 신경에서 올 수 있어'], ['elbow', '팔꿈치(척골·정중신경 경로)도']],
  lumbar: [['pelvis', '허리 통증이 골반·고관절에서 올 수 있어'], ['nerve', '다리 저림이면 신경 검사로']],
  pelvis: [['lumbar', '골반 통증이 허리에서 올 수 있어'], ['knee', '무릎 쪽 영향도']],
  knee: [['pelvis', '무릎 통증이 고관절에서 올 수 있어'], ['ankle', '발목 쪽 영향도'], ['lumbar', '허리 신경에서 올 수도']],
  ankle: [['knee', '무릎 쪽 영향도'], ['lumbar', '허리 신경에서 올 수도']],
  nerve: [['neck', '팔 저림이면 목(경추)도'], ['lumbar', '다리 저림이면 허리도']],
  vestibular: [['neck', '목 원인 어지럼도']],
};

/**
 * 지금까지 체크한 검사 중 "음성"(양성·통증 없이 음성만 체크)이 2개 이상이면 추가 검사를 추천한다.
 * 이미 담은 검사는 빼고, 아직 안 본 구조(인대·건·신경 등)의 검사에 가산한다. 의뢰·위험(caution) 검사는 추천하지 않는다.
 * @param {{regionId:string, aggravators?:string[], tests?:Array, selectedIds?:string[]}} p
 * @returns {{triggered:boolean, negativeCount:number, extra:Array<{id:string,score:number,reasons:string[]}>, related:Array<{id:string,why:string}>}}
 */
export function recommendMoreTests({ regionId, aggravators = [], tests = [], selectedIds = [] } = {}) {
  const done = (Array.isArray(tests) ? tests : []).filter((t) => testStatus(t));
  const negTests = done.filter((t) => testStatus(t) === 'neg');
  const negativeCount = negTests.length;
  const none = { triggered: false, negativeCount, extra: [], related: [] };
  if (!regionId || negativeCount < EXTRA_TRIGGER_NEG) return none;

  const taken = new Set([...(Array.isArray(selectedIds) ? selectedIds : []), ...done.map((t) => t.id)]);
  const seenStructures = new Set(done.map((t) => t.st).filter(Boolean));
  const negStructures = [...new Set(negTests.map((t) => t.st).filter(Boolean))];
  const baseRank = new Map(rankSpecialTests({ regionId, aggravators }).map((r, i, arr) => [r.id, { r, pos: arr.length - i }]));

  const scored = testsOfRegion(regionId)
    .filter((t) => !t.caution && !taken.has(t.id))
    .map((t) => {
      const reasons = []; let score = 0;
      const ranked = baseRank.get(t.id);
      if (ranked) { score += 2 + Math.min(ranked.pos, 6) * 0.1; ranked.r.reasons.forEach((x) => reasons.push(x)); }
      if (t.st && !seenStructures.has(t.st)) { score += 5; reasons.push(`아직 보지 않은 ${STRUCTURE_LABEL[t.st] || t.st} 확인`); }
      if (Number.isFinite(t.sens) && t.sens >= SENS_HIGH) { score += 1.5; reasons.push('민감도 높은 선별 검사(참고)'); }
      if (Number.isFinite(t.spec) && t.spec >= SPEC_HIGH) { score += 1; reasons.push('특이도 높은 확인 검사(참고)'); }
      return { id: t.id, score: Math.round(score * 10) / 10, reasons: [...new Set(reasons)] };
    })
    .sort((a, b) => b.score - a.score);

  const lead = `앞선 검사 ${negativeCount}개 음성${negStructures.length ? ` (${negStructures.map((s) => STRUCTURE_LABEL[s] || s).join('·')})` : ''}`;
  const extra = scored.slice(0, EXTRA_COUNT).map((x) => ({ ...x, reasons: [lead, ...x.reasons.filter((r) => r !== '기본 세트')].slice(0, 3) }));
  const related = (RELATED_REGIONS[regionId] || []).filter(([id]) => REGION_BY_ID[id]).map(([id, why]) => ({ id, why }));
  return { triggered: true, negativeCount, extra, related };
}


const cleanSide = (x) => {
  const result = RESULT_RANK[x?.result] != null ? x.result : '';
  return { result, vas: result ? clampVas(x?.vas) : null };
};

/** 화면 입력(testId → {L:{result,vas}, R:{...}})을 저장용 배열로 정리. 아무것도 체크 안 한 검사는 뺀다. */
export function normalizeTestResults(selectedIds = [], resultsById = {}) {
  const out = [];
  const seen = new Set();
  selectedIds.forEach((id) => {
    const t = TEST_BY_ID[id];
    if (!t || seen.has(id)) return;
    seen.add(id);
    const raw = resultsById?.[id] || {};
    const sides = { L: cleanSide(raw.L), R: cleanSide(raw.R) };
    if (!sides.L.result && !sides.R.result) return;
    const vasMax = Math.max(-1, ...SIDE_KEYS.map((k) => (sides[k].vas == null ? -1 : sides[k].vas)));
    out.push({
      id, ko: t.ko, en: t.en, region: t.region, target: t.target, st: t.st,
      caution: t.caution || null,
      sides,
      vasMax: vasMax >= 0 ? vasMax : null,
    });
  });
  return out;
}

/** 저장용 분석·평가: 부위 안 소견(검사 체크에서 계산) + 다른 부위·ROM 결합 소견(화면에서 받아 온 것). */
function buildInsights(tests, combos) {
  const { findings, lowered } = analyzeSpecialTests(tests);
  return {
    findings: findings.slice(0, 8).map((f) => ({ groupId: f.groupId, label: f.label, level: f.level, pos: f.pos, pain: f.pain, neg: f.neg, sides: f.sides, refer: !!f.refer, text: f.text })),
    lowered: lowered.slice(0, 6).map((l) => ({ groupId: l.groupId, label: l.label, neg: l.neg, text: l.text })),
    combos: trimCombos(combos),
  };
}

/** 저장용 기록. 이상한 값도 막지 않고 정리만 한다(저장 차단 금지). */
export function buildSpecialRecord({
  regionId, subjective = {}, selectedIds = [], resultsById = {}, recommendedIds = [],
  links = [], trainerNote = '', intakeRow = null, startedAt = null, endedAt = null, combos = [],
} = {}) {
  const sub = { ...emptySubjective(regionId), ...subjective, regionId };
  sub.vasNow = clampVas(sub.vasNow);
  sub.vasWorst = clampVas(sub.vasWorst);
  sub.aggravators = (Array.isArray(sub.aggravators) ? sub.aggravators : []).filter((id) => REGION_QUESTIONS[regionId]?.chips.some((c) => c.id === id));
  sub.customQuestions = (Array.isArray(sub.customQuestions) ? sub.customQuestions : [])
    .map((c) => ({ q: String(c?.q || '').trim().slice(0, 80), a: ['yes', 'no', 'unknown'].includes(c?.a) ? c.a : '', memo: String(c?.memo || '').trim().slice(0, 120) }))
    .filter((c) => c.q).slice(0, 8);
  sub.note = String(sub.note || '').slice(0, 300);
  const tests = normalizeTestResults(selectedIds, resultsById);
  return {
    kind: SPECIAL_KIND,
    version: SPECIAL_VERSION,
    regionId,
    regionLabel: regionLabel(regionId),
    subjective: sub,
    tests,
    summary: summarizeSpecial(tests, sub),
    insights: buildInsights(tests, combos),
    recommendedIds: recommendedIds.filter((id) => TEST_BY_ID[id]).slice(0, RECOMMEND_COUNT),
    intakeRow: intakeRow ? { area: intakeRow.area || '', side: intakeRow.side || '', level: intakeRow.level || '' } : null,
    links: (Array.isArray(links) ? links : []).slice(0, 10).map((l) => ({ source: l.source, label: l.label, text: String(l.text || '').slice(0, 200) })),
    trainerNote: String(trainerNote || '').slice(0, 500),
    startedAt, endedAt,
  };
}
