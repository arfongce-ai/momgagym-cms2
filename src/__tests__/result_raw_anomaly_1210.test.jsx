// 2026-12-10 — ① 스페셜 테스트가 '빈 결과' 이상 데이터로 잡히지 않는다 ② 전용 리포트 아래 원본 값 목록을 숨긴다.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeRecord, findAnomalies } from '../ai-measure/core/comprehensiveReport';
import { hasDedicatedSessionReport, DEDICATED_SESSION_REPORTS, sessionViewerItem } from '../pages/Report.jsx';
import SessionShareReport from '../components/report/SessionShareReport.jsx';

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

describe('② 원본 값 목록 숨김 + 전용 시트 없는 측정은 A4 결과 리포트', () => {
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
    expect(src).toMatch(/!hasDedicatedSessionReport\(sessionViewer\.session\)[\s\S]{0,1200}<SessionShareReport/);
    expect(src).not.toContain('<SessionDataSheet');
    expect(src).not.toContain("import('../components/report/SessionDataSheet')");
  });
  it('전용 시트가 없는 측정은 A4 결과 리포트로 열린다(원본 키 이름이 보이지 않는다)', () => {
    const body = { id: 'b1', menu: 'body', menuTitle: '신체 정보', recordedAt: '2026-12-09', recordedAtFull: '2026-12-09T10:00:00', data: { weight: 72.5, height: 175, systolic: 120, diastolic: 80, kind: 'body_info', version: 'v1' } };
    const item = sessionViewerItem(body, { id: 'm1', name: '테스트' });
    expect(item.source).toBe('session');
    expect(item.session.id).toBe('b1');
    const html = renderToString(<SessionShareReport item={item} member={{ id: 'm1', name: '테스트' }} />).replace(/<!-- -->/g, '');
    expect(html).toContain('72.5');
    expect(html).toContain('체중');
    expect(html).not.toMatch(/regionId|version|subjective/);
    const onerm = { id: 'o1', menu: 'onerm', menuTitle: '1RM', recordedAt: '2026-12-09', data: { oneRM: 100, liftLabel: '스쿼트', weight: 80, reps: 5 } };
    const html2 = renderToString(<SessionShareReport item={sessionViewerItem(onerm, null)} member={null} />).replace(/<!-- -->/g, '');
    expect(html2).toContain('추정 1RM');
    expect(html2).toContain('100');
  });
});
