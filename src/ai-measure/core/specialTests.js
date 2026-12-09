// ai-measure/core/specialTests.js
// ════════════════════════════════════════════════════════════════════════
//  스페셜 테스트(정형 도수검사) — 검사 데이터(179개)가 필요한 함수 + 기본 부분 재노출.
//   · 상수·부위·질문·요약·회차 비교·연계(데이터 불필요)는 specialTestsBase.js 에 있다.
//   · 측정 화면·테스트는 이 파일 하나만 불러오면 전부 쓸 수 있다.
// ════════════════════════════════════════════════════════════════════════
import { SPECIAL_TESTS } from './specialTestData';
import {
  SPECIAL_KIND, SPECIAL_VERSION, REGION_QUESTIONS, RESULT_RANK, SIDE_KEYS,
  purposeOf, regionLabel, emptySubjective, clampVas, summarizeSpecial,
} from './specialTestsBase';

export * from './specialTestsBase';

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
    .slice(0, RECOMMEND_COUNT)
    .map(([id, s]) => ({ id, score: s, reasons: reasons.get(id) || [] }));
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

/** 저장용 기록. 이상한 값도 막지 않고 정리만 한다(저장 차단 금지). */
export function buildSpecialRecord({
  regionId, subjective = {}, selectedIds = [], resultsById = {}, recommendedIds = [],
  links = [], trainerNote = '', intakeRow = null, startedAt = null, endedAt = null,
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
    recommendedIds: recommendedIds.filter((id) => TEST_BY_ID[id]).slice(0, RECOMMEND_COUNT),
    intakeRow: intakeRow ? { area: intakeRow.area || '', side: intakeRow.side || '', level: intakeRow.level || '' } : null,
    links: (Array.isArray(links) ? links : []).slice(0, 10).map((l) => ({ source: l.source, label: l.label, text: String(l.text || '').slice(0, 200) })),
    trainerNote: String(trainerNote || '').slice(0, 500),
    startedAt, endedAt,
  };
}
