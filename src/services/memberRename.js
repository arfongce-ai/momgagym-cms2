// 회원 이름 변경을 이름 "복사본"에 전파하기 위한 순수 함수 모음 (2026-12-07)
//
// 배경: 스케줄(schedules.memberName)과 측정 리포트(ai·gait/posture/rom_reports,
// users/{mid}/reports 미러)는 저장 시점의 회원 이름을 복사해 둔다. 회원 이름만 고치면
// 이 복사본이 옛 이름으로 남아 스케줄·리포트에 잘못 표시된다. 수납·정산은 회원 이름을
// 그때그때 읽으므로 해당 없음.
//
// 이 파일은 Firestore 를 모르는 순수 함수만 둔다(테스트 가능). 실제 저장은 demoData.js.

const MAX_DEPTH = 4;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// 스케줄 1건의 이름 복사본을 새 이름으로 맞춘 사본을 돌려준다. 바꿀 게 없으면 null.
export function renameSchedule(schedule, memberId, newName) {
  if (!schedule || !memberId || !newName) return null;
  if (schedule.memberId !== memberId) return null;
  if (schedule.memberName === newName) return null;
  return { ...schedule, memberName: newName };
}

// 리포트/세션/통합 미러 문서 안의 이름 복사본을 새 이름으로 바꾼 사본을 돌려준다. 바꿀 게 없으면 null.
//  · 키 `memberName`(문자열)  → 새 이름
//  · 키 `member`(객체)의 `name`(문자열) → 새 이름
// 배열 안쪽(프레임·좌표 등 큰 데이터)은 들여다보지 않고, 깊이는 MAX_DEPTH 로 제한한다.
export function renameInDoc(doc, newName) {
  if (!newName) return null;
  let changed = false;
  const walk = (node, depth) => {
    if (!isPlainObject(node) || depth > MAX_DEPTH) return node;
    let out = node;
    const set = (key, value) => { if (out === node) out = { ...node }; out[key] = value; };
    Object.keys(node).forEach((key) => {
      const value = node[key];
      if (key === 'memberName' && typeof value === 'string') {
        if (value !== newName) { set(key, newName); changed = true; }
      } else if (key === 'member' && isPlainObject(value)) {
        let next = value;
        if (typeof value.name === 'string' && value.name !== newName) { next = { ...value, name: newName }; changed = true; }
        const deeper = walk(next, depth + 1);
        if (deeper !== value) set(key, deeper);
      } else if (isPlainObject(value)) {
        const deeper = walk(value, depth + 1);
        if (deeper !== value) set(key, deeper);
      }
    });
    return out;
  };
  const next = walk(doc, 0);
  return changed ? next : null;
}
