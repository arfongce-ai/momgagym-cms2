// 측정이력 로딩 — "기록 없음"과 "읽기 실패"를 구분해 보여주기 위한 정보 (2026-12-07)
import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { aiStore } from '../demoData';
import { loadMeasureEntriesDetailed, loadMeasureEntries } from '../services/measureHistoryService';

const src = (...p) => readFileSync(join(process.cwd(), ...p), 'utf8');
afterEach(() => { vi.restoreAllMocks(); aiStore._loadErrors = { ai: '', gait: '', posture: '', rom: '' }; });

const stub = ({ sessions = [], gait = [], posture = [], rom = [], errors = {} } = {}) => {
  vi.spyOn(aiStore, 'ensureSessions').mockImplementation(async () => { aiStore._loadErrors.ai = errors.ai || ''; return sessions; });
  vi.spyOn(aiStore, 'ensureGaitReports').mockImplementation(async () => { aiStore._loadErrors.gait = errors.gait || ''; return gait; });
  vi.spyOn(aiStore, 'ensurePostureReports').mockImplementation(async () => { aiStore._loadErrors.posture = errors.posture || ''; return posture; });
  vi.spyOn(aiStore, 'ensureRomReports').mockImplementation(async () => { aiStore._loadErrors.rom = errors.rom || ''; return rom; });
};

describe('loadMeasureEntriesDetailed', () => {
  it('컬렉션별 읽은 건수를 돌려준다', async () => {
    stub({ sessions: [{ id: 's1', menu: 'jump', recordedAt: '2026-12-01', data: { kind: 'jump' } }], gait: [{ id: 'g1', createdAt: '2026-12-02T00:00:00Z', kind: 'gait' }] });
    const r = await loadMeasureEntriesDetailed('m1');
    expect(r.counts).toEqual({ sessions: 1, gait: 1, posture: 0, rom: 0 });
    expect(r.errors).toEqual({});
    expect(r.entries.length).toBeGreaterThan(0);
  });

  it('보행·자세·ROM 읽기가 실패해도 조용히 넘기지 않고 errors 에 담는다', async () => {
    stub({ errors: { gait: 'unavailable', rom: 'permission-denied' } });
    const r = await loadMeasureEntriesDetailed('m1');
    expect(r.entries).toEqual([]);
    expect(Object.keys(r.errors).sort()).toEqual(['gait', 'rom']);
    expect(r.errors.gait.code).toBe('unavailable');
    expect(r.errors.rom.label).toBe('ROM');
  });

  it('회원 id 가 없으면 빈 결과', async () => {
    const r = await loadMeasureEntriesDetailed('');
    expect(r.entries).toEqual([]);
    expect(r.counts.sessions).toBe(0);
  });

  it('기존 loadMeasureEntries 는 목록만 돌려준다(호환)', async () => {
    stub({ sessions: [{ id: 's1', menu: 'jump', recordedAt: '2026-12-01', data: { kind: 'jump' } }] });
    const list = await loadMeasureEntries('m1');
    expect(Array.isArray(list)).toBe(true);
    expect(list).toHaveLength(1);
  });
});

describe('aiStore 오류 기록', () => {
  it('컬렉션별 오류 슬롯이 있고 읽기 실패 시 채우는 코드가 있다', () => {
    expect(Object.keys(aiStore._loadErrors).sort()).toEqual(['ai', 'gait', 'posture', 'rom']);
    const text = src('src/demoData.js');
    ['gait', 'rom', 'posture', 'ai'].forEach((key) => expect(text).toContain(`_loadErrors.${key} =`));
  });
});

describe('측정이력 화면', () => {
  it('상태 요약·다시 불러오기·일부 실패 안내·카드 경계가 연결돼 있다', () => {
    const text = src('src/components/ai/MemberMeasureHistory.jsx');
    ['history-counts', 'history-reload', 'history-source-errors', 'history-card-failed', 'CardBoundary', 'loadMeasureEntriesDetailed'].forEach((k) => expect(text).toContain(k));
  });
});
