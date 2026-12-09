// 2026-12-10 — ① 스페셜 테스트가 '빈 결과' 이상 데이터로 잡히지 않는다 ② 전용 리포트 아래 원본 값 목록을 숨긴다.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeRecord, findAnomalies } from '../ai-measure/core/comprehensiveReport';
import { hasDedicatedSessionReport, DEDICATED_SESSION_REPORTS } from '../pages/Report.jsx';

const special = (extra = {}) => ({
  id: 's1', menu: 'special', menuTitle: '스페셜 테스트', recordedAt: '2026-12-09', recordedAtFull: '2026-12-09T15:53:00',
  data: { kind: 'special_test', version: 'special-v1', regionId: 'lumbar', subjective: { side: 'B' }, tests: [], summary: { vasNow: 0, positiveCount: 0 }, ...extra },
});

describe('① 스페셜 테스트는 빈 결과 이상 데이터가 아니다', () => {
  it('점수·지표가 없어도 빈 결과로 잡지 않는다', () => {
    const r = normalizeRecord('ai', special());
    expect(r.score).toBeNull();
    expect(r.keyMetrics).toHaveLength(0);
    const hit = findAnomalies([r], { today: '2026-12-10' });
    expect(hit.some((a) => a.reasons.some((x) => /빈 결과/.test(x)))).toBe(false);
    expect(hit).toHaveLength(0);
  });
  it('다른 측정의 빈 결과는 그대로 잡는다', () => {
    const r = normalizeRecord('ai', { id: 'e1', menu: 'unknown-x', recordedAt: '2026-12-09', data: {} });
    expect(findAnomalies([r], { today: '2026-12-10' }).some((a) => a.reasons.some((x) => /빈 결과/.test(x)))).toBe(true);
  });
  it('스페셜 테스트도 측정일이 없으면 날짜 이상은 잡는다', () => {
    const s = special(); delete s.recordedAt; delete s.recordedAtFull;
    const r = normalizeRecord('ai', s);
    expect(findAnomalies([r], { today: '2026-12-10' }).some((a) => a.reasons.some((x) => /측정일 없음/.test(x)))).toBe(true);
  });
});

describe('② 전용 리포트 아래 원본 값 목록 숨김', () => {
  it('전용 리포트가 있는 측정만 숨김 대상', () => {
    expect(hasDedicatedSessionReport({ menu: 'special', data: { kind: 'special_test' } })).toBe(true);
    expect(hasDedicatedSessionReport({ menu: 'cardio', data: { kind: 'cardio_test' } })).toBe(true);
    expect(hasDedicatedSessionReport({ menu: 'paps', data: { kind: 'paps_test' } })).toBe(true);
    expect(hasDedicatedSessionReport({ menu: 'senior', data: { kind: 'senior_test' } })).toBe(true);
    expect(hasDedicatedSessionReport({ menu: 'special', data: { kind: 'other' } })).toBe(false);
    expect(hasDedicatedSessionReport({ menu: 'lifting', data: { oneRM: 80 } })).toBe(false);
    expect(hasDedicatedSessionReport(null)).toBe(false);
    expect(Object.keys(DEDICATED_SESSION_REPORTS)).toEqual(['cardio', 'paps', 'special', 'senior']);
  });
  it('Report.jsx 는 전용 리포트가 있으면 SessionDataSheet 를 그리지 않는다', () => {
    const src = readFileSync('src/pages/Report.jsx', 'utf-8');
    expect(src).toMatch(/!hasDedicatedSessionReport\(sessionViewer\.session\)[\s\S]{0,40}<SessionDataSheet/);
  });
});
