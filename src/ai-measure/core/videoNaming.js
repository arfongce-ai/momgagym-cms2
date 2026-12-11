// ai-measure/core/videoNaming.js
// ════════════════════════════════════════════════════════════════════════
//  [2026-12-11] 측정 영상 기기 저장 파일명 통일
//   형식: YYMMDD-HHmm-측정번호(2자리)-측정명-세부N
//   예)   261211-2118-08-vbt-squat1   (8번 바벨 · VBT · 스쿼트 · 오늘 1번째 촬영)
//         261211-2120-10-ohs2         (세부가 없으면 측정명 바로 뒤에 회차)
//   · 녹화가 끝나는 순간 tagMeasureVideo(blob, ctx)로 이름을 정해 둔다(회차는 이때 1 증가).
//   · 어디서 저장하든(측정 화면·결과 리포트·공유) measureVideoFileName(blob)이 같은 이름을 돌려준다.
//   · 회차 = 같은 날·같은 측정번호·측정명·세부로 이 기기에서 몇 번째 촬영인지(localStorage).
//   · 회원 실명은 파일명에 넣지 않는다.
// ════════════════════════════════════════════════════════════════════════

/** AI분석 메뉴 id → 번호 (registry.js 의 no 와 같아야 한다 — 테스트로 확인). */
export const MEASURE_MENU_NO = Object.freeze({
  body: 1, posture: 2, rom: 3, gait: 4, sprint: 5, jump: 6, broadjump: 7, lifting: 8,
  stance: 9, squat: 10, cardio: 11, cardio_field: 12, senior: 13, paps: 14, special: 15,
  compare: 16, imaging: 17, record: 18, timer: 19,
});

const COUNT_KEY = 'momga_video_take_counts_v1';
const named = new WeakMap();
let memoryCounts = {};

const p2 = (n) => String(n).padStart(2, '0');

/** 영문 소문자·숫자만 남긴다(하이픈은 칸 구분에만 쓰므로 안에서는 뺀다). */
export function videoSlug(s) {
  return String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function dayKey(at) {
  return `${String(at.getFullYear()).slice(-2)}${p2(at.getMonth() + 1)}${p2(at.getDate())}`;
}

function readCounts() {
  try {
    if (typeof localStorage === 'undefined') return memoryCounts;
    return JSON.parse(localStorage.getItem(COUNT_KEY) || '{}') || {};
  } catch (e) {
    return memoryCounts;
  }
}

function writeCounts(counts) {
  memoryCounts = counts;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(COUNT_KEY, JSON.stringify(counts));
  } catch (e) { /* 저장 공간 문제 등 — 메모리 값으로 계속 */ }
}

/** 같은 날·같은 측정 조합의 다음 회차(1부터). 오늘이 아닌 기록은 지운다. */
export function nextTakeNumber(key, day) {
  const all = readCounts();
  const today = {};
  for (const [k, v] of Object.entries(all)) if (k.startsWith(`${day}|`)) today[k] = v;
  const full = `${day}|${key}`;
  const n = (Number(today[full]) || 0) + 1;
  today[full] = n;
  writeCounts(today);
  return n;
}

/**
 * 파일명 본체(확장자 제외)를 만든다. 회차(take)를 주면 카운터를 건드리지 않는다.
 * @param {{ id?:string, no?:number, test?:string, sub?:string, take?:number, at?:Date }} ctx
 */
export function buildMeasureVideoBase({ id, no, test, sub, take, at = new Date() } = {}) {
  const num = Number(no) || MEASURE_MENU_NO[id] || 0;
  const t = videoSlug(test || id || 'measure') || 'measure';
  const s = videoSlug(sub);
  const day = dayKey(at);
  const n = Number(take) > 0 ? Number(take) : nextTakeNumber(`${p2(num)}|${t}|${s}`, day);
  const tail = s ? `${t}-${s}${n}` : `${t}${n}`;
  return `${day}-${p2(at.getHours())}${p2(at.getMinutes())}-${p2(num)}-${tail}`;
}

export function videoExt(blob) {
  const t = String(blob?.type || '').toLowerCase();
  return t.includes('mp4') ? 'mp4' : 'webm';
}

/**
 * 녹화가 끝난 영상에 측정 이름표를 붙인다(이 시점에 회차가 정해짐). blob 을 그대로 돌려준다.
 * 이미 이름이 붙은 blob 은 그대로 둔다.
 */
export function tagMeasureVideo(blob, ctx = {}) {
  if (!blob || typeof blob !== 'object') return blob;
  if (!named.has(blob)) {
    try { named.set(blob, buildMeasureVideoBase(ctx)); } catch (e) { /* 이름 실패는 저장 때 기본값 */ }
  }
  return blob;
}

/**
 * 기기 저장용 파일명. 이름표가 없으면(업로드 영상 등) fallback 으로 지금 만든다(같은 blob 은 다시 저장해도 같은 이름).
 * @param {Blob} blob
 * @param {object} [fallback] tagMeasureVideo 와 같은 ctx
 */
export function measureVideoFileName(blob, fallback = {}) {
  if (blob && typeof blob === 'object' && !named.has(blob)) tagMeasureVideo(blob, fallback);
  const base = (blob && typeof blob === 'object' && named.get(blob)) || buildMeasureVideoBase(fallback);
  return `${base}.${videoExt(blob)}`;
}

/** 테스트 전용 — 회차 카운터 초기화. */
export function _resetVideoTakeCounts() {
  memoryCounts = {};
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(COUNT_KEY); } catch (e) { /* noop */ }
}
