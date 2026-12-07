import { describe, it, expect } from 'vitest';
import { renameSchedule, renameInDoc } from '../services/memberRename';

describe('renameSchedule', () => {
  it('같은 회원의 옛 이름만 바꾼다', () => {
    expect(renameSchedule({ id: 's', memberId: 'm1', memberName: '옛' }, 'm1', '새')).toEqual({ id: 's', memberId: 'm1', memberName: '새' });
  });
  it('이미 같거나 다른 회원이면 null', () => {
    expect(renameSchedule({ memberId: 'm1', memberName: '새' }, 'm1', '새')).toBeNull();
    expect(renameSchedule({ memberId: 'm2', memberName: '옛' }, 'm1', '새')).toBeNull();
    expect(renameSchedule({ memberId: null, memberName: null }, 'm1', '새')).toBeNull();
    expect(renameSchedule({ memberId: 'm1', memberName: '옛' }, 'm1', '')).toBeNull();
  });
});

describe('renameInDoc', () => {
  it('memberName 과 member.name 을 바꾸고 나머지는 보존한다(원본 불변)', () => {
    const doc = { id: 'r', memberName: '옛', member: { id: 'm1', name: '옛', isVirtual: false }, score: 80 };
    const out = renameInDoc(doc, '새');
    expect(out).toEqual({ id: 'r', memberName: '새', member: { id: 'm1', name: '새', isVirtual: false }, score: 80 });
    expect(doc.memberName).toBe('옛');
  });
  it('중첩된 객체 안(share 등)도 바꾼다', () => {
    expect(renameInDoc({ share: { memberName: '옛' } }, '새')).toEqual({ share: { memberName: '새' } });
  });
  it('트레이너 이름 등 다른 name 키는 건드리지 않는다', () => {
    const doc = { trainer: { name: '김코치' }, member: { name: '새' }, memberName: '새' };
    expect(renameInDoc(doc, '새')).toBeNull();
    expect(renameInDoc({ trainer: { name: '김코치' }, member: { name: '옛' } }, '새').trainer.name).toBe('김코치');
  });
  it('배열 안쪽은 들여다보지 않고, 바꿀 게 없으면 null', () => {
    expect(renameInDoc({ frames: [{ memberName: '옛' }] }, '새')).toBeNull();
    expect(renameInDoc({ a: 1 }, '새')).toBeNull();
    expect(renameInDoc(null, '새')).toBeNull();
    expect(renameInDoc({ memberName: '옛' }, '')).toBeNull();
  });
});
