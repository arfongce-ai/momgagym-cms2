// ai-measure/core/resave.js
// [2026-12-02] 측정 화면에서 '저장한 뒤' 거리·횟수·메모를 고쳐도 저장본에 반영되지 않던 문제.
// 저장된 세션(ai)의 data 를 새 기록으로 '교체'할 패치를 만든다. updateSession 은 얕게 병합하므로,
// 새 기록에 없는 옛 키는 null 로 지워 준다(예: 입력을 비운 값이 옛 값으로 남지 않게).
// 모미 메모(momiNote)처럼 측정 화면 밖에서 붙은 값은 건드리지 않는다.
const KEEP_KEYS = new Set(['momiNote', 'trainerReview']);

export function buildResavePatch(oldData = {}, record = {}) {
  const patch = { ...record };
  Object.keys(oldData || {}).forEach((k) => {
    if (KEEP_KEYS.has(k)) return;
    if (!(k in patch)) patch[k] = null;
  });
  Object.keys(patch).forEach((k) => { if (patch[k] === undefined) patch[k] = null; });
  return patch;
}

// 화면 입력이 저장 당시와 달라졌는지 비교하는 서명.
export const inputSignature = (...parts) => JSON.stringify(parts);
