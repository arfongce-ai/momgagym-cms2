// 추천 엔진의 "측정 제한(blocked)"을 트레이너가 사유를 남기고 해제하는 규칙 (2026-12-07)
//
// 원칙
//  - 측정 진입은 원래 막지 않는다(허브 카드는 항상 열림). "제한"은 추천 3개에서 빠지는 것뿐이다.
//  - 해제는 그 테스트를 추천 후보로 되돌리고 상태를 "확인 후 측정(review)"으로 낮추는 것이다.
//    '측정 가능(allowed)'으로 바꾸지 않는다 — 사유·트레이너·시각이 화면에 계속 보인다.
//  - 해제 기록은 member.safetyOverrides 에 남긴다(취소해도 clearedAt 만 찍고 지우지 않는다).
//  - 해제는 아래 중 하나라도 해당하면 자동으로 무효가 된다.
//      ① 해제 후 OVERRIDE_TTL_DAYS 일이 지남
//      ② 해제 후 문진이 수정됨(intakeUpdatedAt 이 해제 시각보다 늦음)
//      ③ 해제 후 통증 NRS 7 이상 신체기록이 새로 생김

export const OVERRIDE_TTL_DAYS = 14;
export const OVERRIDE_MIN_REASON = 5;
export const OVERRIDE_MAX_REASON = 80;
export const OVERRIDE_KEEP = 30; // 회원당 보관하는 해제 기록 수(오래된 것부터 정리)

const DAY = 24 * 60 * 60 * 1000;

const toMs = (value) => {
  if (value == null || value === '') return 0;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

export function normalizeReason(reason) {
  return String(reason ?? '').replace(/\s+/g, ' ').trim().slice(0, OVERRIDE_MAX_REASON);
}

/** 사유 검증. 통과하면 '' 를 돌려준다. */
export function validateOverrideReason(reason) {
  const text = normalizeReason(reason);
  if (text.length < OVERRIDE_MIN_REASON) return `해제 사유를 ${OVERRIDE_MIN_REASON}자 이상 적어 주세요.`;
  return '';
}

/**
 * 지금 유효한 해제만 {testId: entry} 로 돌려준다.
 * @param {object} member
 * @param {Date} now
 * @param {{severePainAt?: number}} ctx  severePainAt: 통증 NRS 7 이상 신체기록 중 가장 늦은 시각(ms)
 */
export function activeOverrides(member, now = new Date(), { severePainAt = 0 } = {}) {
  const list = Array.isArray(member?.safetyOverrides) ? member.safetyOverrides : [];
  const nowMs = now.getTime();
  const intakeAt = toMs(member?.intakeUpdatedAt);
  const result = {};
  list.forEach((entry) => {
    if (!entry || typeof entry.testId !== 'string' || !entry.testId) return;
    if (entry.clearedAt) return;
    if (validateOverrideReason(entry.reason)) return;
    const at = toMs(entry.at);
    if (!at || at > nowMs + 5 * 60 * 1000) return;       // 시각이 없거나 미래면 무효
    if (nowMs - at > OVERRIDE_TTL_DAYS * DAY) return;      // ① 기간 만료
    if (intakeAt && intakeAt > at) return;                  // ② 해제 후 문진 수정
    if (severePainAt && severePainAt > at) return;          // ③ 해제 후 심한 통증 기록
    const prev = result[entry.testId];
    if (!prev || toMs(prev.at) < at) result[entry.testId] = entry; // 같은 테스트는 가장 최근 것
  });
  return result;
}

export function buildOverrideEntry({ testId, reason, by, now = new Date() }) {
  return {
    testId: String(testId),
    reason: normalizeReason(reason),
    by: String(by || '트레이너').slice(0, 40),
    at: now.toISOString(),
  };
}

/** 새 해제를 더한다. 같은 테스트의 이전 유효 해제는 기록은 남기고 clearedAt 만 찍는다. */
export function addOverride(existing, entry, now = new Date()) {
  const list = Array.isArray(existing) ? existing : [];
  const stamped = list.map((item) => (
    item && item.testId === entry.testId && !item.clearedAt
      ? { ...item, clearedAt: now.toISOString(), clearedReason: 'replaced' }
      : item
  ));
  return trim([...stamped, entry]);
}

/** 해제를 취소한다(기록은 남김). */
export function clearOverride(existing, testId, by, now = new Date()) {
  const list = Array.isArray(existing) ? existing : [];
  return list.map((item) => (
    item && item.testId === testId && !item.clearedAt
      ? { ...item, clearedAt: now.toISOString(), clearedBy: String(by || '트레이너').slice(0, 40) }
      : item
  ));
}

function trim(list) {
  if (list.length <= OVERRIDE_KEEP) return list;
  return [...list].sort((a, b) => toMs(a.at) - toMs(b.at)).slice(list.length - OVERRIDE_KEEP);
}

function actorName(user, store) {
  const trainer = user?.trainerId ? (store.getTrainers?.() || []).find((t) => t.id === user.trainerId) : null;
  return trainer?.name || user?.name || user?.email || '트레이너';
}

/** 해제 저장(회원 문서에 병합 저장). store 는 demoData 의 store. */
export async function saveSafetyOverride({ store, memberId, testId, reason, user, now = new Date() }) {
  const problem = validateOverrideReason(reason);
  if (problem) throw new Error(problem);
  const member = (store.getMembers() || []).find((m) => m.id === memberId);
  if (!member || member.isVirtual) throw new Error('등록된 회원만 해제 기록을 남길 수 있습니다.');
  const entry = buildOverrideEntry({ testId, reason, by: actorName(user, store), now });
  await store.updateMember(memberId, { safetyOverrides: addOverride(member.safetyOverrides, entry, now) });
  return entry;
}

export async function clearSafetyOverride({ store, memberId, testId, user, now = new Date() }) {
  const member = (store.getMembers() || []).find((m) => m.id === memberId);
  if (!member || member.isVirtual) throw new Error('등록된 회원만 해제 기록을 바꿀 수 있습니다.');
  await store.updateMember(memberId, { safetyOverrides: clearOverride(member.safetyOverrides, testId, actorName(user, store), now) });
}
