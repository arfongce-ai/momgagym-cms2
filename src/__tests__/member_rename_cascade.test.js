// 회원 이름 수정 → 스케줄·측정 리포트에 복사된 옛 이름도 함께 바뀐다 (2026-12-07)
import { describe, it, expect, beforeEach, vi } from 'vitest';

const mem = {};
const fail = { batch: false };

vi.mock('../firebase', () => ({ db: { __mock: true }, auth: {} }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...segs) => ({ __coll: segs.join('/') }),
  doc: (_db, ...segs) => ({ name: segs[0], id: segs[segs.length - 1], path: segs.join('/'), segs }),
  query: (coll, ...clauses) => ({ ...coll, __clauses: clauses }),
  where: (field, op, value) => ({ field, op, value }),
  getDocs: async (q) => {
    const prefix = `${q.__coll}/`;
    const clauses = q.__clauses || [];
    const docs = Object.entries(mem)
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
      .filter(([, data]) => clauses.every(c => c.op !== '==' || data[c.field] === c.value))
      .map(([path, data]) => ({ id: path.slice(prefix.length), data: () => data }));
    return { empty: !docs.length, docs };
  },
  setDoc: async (ref, data, opts) => { mem[ref.path] = opts?.merge ? { ...(mem[ref.path] || {}), ...data } : data; },
  deleteDoc: async (ref) => { delete mem[ref.path]; },
  writeBatch: () => {
    const ops = [];
    return {
      set: (ref, data) => ops.push(['set', ref, data]),
      delete: (ref) => ops.push(['del', ref]),
      commit: async () => {
        if (fail.batch) throw new Error('batch down');
        for (const [t, ref, data] of ops) { if (t === 'set') mem[ref.path] = data; else delete mem[ref.path]; }
      },
    };
  },
}));

const { store, aiStore, initStore } = await import('../demoData.js');

beforeEach(async () => {
  for (const k of Object.keys(mem)) delete mem[k];
  fail.batch = false;
  await initStore();
});

const seed = async () => {
  const m = await store.addMember({ name: '홍길둥', phone: '010-0000-0000' });
  const sc1 = await store.addSchedule({ memberId: m.id, memberName: '홍길둥', trainerId: 't1', date: '2026-12-08', startTime: '10:00', endTime: '11:00' });
  const sc2 = await store.addSchedule({ memberId: m.id, memberName: '홍길둥', trainerId: 't1', date: '2026-12-09', startTime: '10:00', endTime: '11:00' });
  const other = await store.addMember({ name: '김영희' });
  const scOther = await store.addSchedule({ memberId: other.id, memberName: '김영희', trainerId: 't1', date: '2026-12-08', startTime: '12:00', endTime: '13:00' });
  const ext = await store.addSchedule({ memberId: null, memberName: null, isExternal: true, memo: '출강', date: '2026-12-08', startTime: '09:00', endTime: '17:00' });
  const rep = await aiStore.addPostureReport({ member: { id: m.id, name: '홍길둥' }, memberName: '홍길둥', analysis: {} });
  const rom = await aiStore.addRomReport({ member: { id: m.id, name: '홍길둥' }, memberName: '홍길둥', summary: {} });
  const sess = await aiStore.addSession(m.id, { menu: 'posture', recordedAt: '2026-12-01', data: {}, member: { id: m.id, name: '홍길둥' } });
  return { m, other, sc1, sc2, scOther, ext, rep, rom, sess };
};

describe('이름 수정 전파', () => {
  it('스케줄의 옛 이름이 캐시와 저장소 모두에서 새 이름으로 바뀐다', async () => {
    const { m, sc1, sc2 } = await seed();
    await store.updateMember(m.id, { name: '홍길동' });
    const list = store.getSchedules().filter(s => s.memberId === m.id);
    expect(list).toHaveLength(2);
    list.forEach(s => expect(s.memberName).toBe('홍길동'));
    expect(mem[`schedules/${sc1.id}`].memberName).toBe('홍길동');
    expect(mem[`schedules/${sc2.id}`].memberName).toBe('홍길동');
  });

  it('다른 회원·외부 일정은 건드리지 않는다', async () => {
    const { m, scOther, ext } = await seed();
    await store.updateMember(m.id, { name: '홍길동' });
    expect(mem[`schedules/${scOther.id}`].memberName).toBe('김영희');
    expect(store.getSchedules().find(s => s.id === ext.id).memberName).toBeNull();
  });

  it('측정 리포트(자세·ROM)와 세션의 이름 복사본도 바뀐다', async () => {
    const { m, rep, rom, sess } = await seed();
    await store.updateMember(m.id, { name: '홍길동' });
    expect(mem[`posture_reports/${rep.id}`].member.name).toBe('홍길동');
    expect(mem[`posture_reports/${rep.id}`].memberName).toBe('홍길동');
    expect(mem[`rom_reports/${rom.id}`].member.name).toBe('홍길동');
    expect(mem[`ai/${sess.id}`].member.name).toBe('홍길동');
    expect(aiStore.getPostureReports(m.id)[0].member.name).toBe('홍길동');
    expect(aiStore.getPostureReports(m.id)[0].member.id).toBe(m.id);
  });

  it('통합 리포트 미러(users/{id}/reports)의 이름도 바뀐다', async () => {
    const { m } = await seed();
    mem[`users/${m.id}/reports/r1`] = { member: { id: m.id, name: '홍길둥' }, share: { memberName: '홍길둥' } };
    await store.updateMember(m.id, { name: '홍길동' });
    expect(mem[`users/${m.id}/reports/r1`].member.name).toBe('홍길동');
    expect(mem[`users/${m.id}/reports/r1`].share.memberName).toBe('홍길동');
  });

  it('이름을 안 건드린 수정(메모 등)에는 스케줄·리포트를 다시 쓰지 않는다', async () => {
    const { m, sc1 } = await seed();
    mem[`schedules/${sc1.id}`] = { ...mem[`schedules/${sc1.id}`], memberName: '손으로바꿈' };
    await store.updateMember(m.id, { memo: '메모' });
    expect(mem[`schedules/${sc1.id}`].memberName).toBe('손으로바꿈');
  });

  it('이미 이름만 고쳐져 옛 이름이 남은 회원은 기본정보를 다시 저장하면 복구된다', async () => {
    const { m, sc1, rep } = await seed();
    // 예전 방식: 이름만 바뀌고 복사본은 그대로
    await store.updateMember(m.id, { memo: 'x' });
    const members = store.getMembers();
    members.find(x => x.id === m.id).name = '홍길동';
    await store.updateMember(m.id, { name: '홍길동' });   // 이름이 같아도 stale 일정이 있으면 전파
    expect(mem[`schedules/${sc1.id}`].memberName).toBe('홍길동');
    expect(mem[`posture_reports/${rep.id}`].member.name).toBe('홍길동');
  });

  it('전파가 실패하면 알리고 재시도 표시를 남기며, 다시 저장하면 마저 반영된다', async () => {
    const { m, sc1 } = await seed();
    fail.batch = true;
    await expect(store.updateMember(m.id, { name: '홍길동' })).rejects.toThrow('이름 갱신');
    expect(store.getMembers().find(x => x.id === m.id).name).toBe('홍길동');
    expect(store.getMembers().find(x => x.id === m.id).nameSyncPending).toBe(true);
    expect(mem[`schedules/${sc1.id}`].memberName).toBe('홍길둥');

    fail.batch = false;
    await store.updateMember(m.id, { memo: '재시도' });
    expect(mem[`schedules/${sc1.id}`].memberName).toBe('홍길동');
    expect(store.getMembers().find(x => x.id === m.id).nameSyncPending).toBeUndefined();
    expect(mem[`members/${m.id}`].nameSyncPending).toBeUndefined();
  });
});
