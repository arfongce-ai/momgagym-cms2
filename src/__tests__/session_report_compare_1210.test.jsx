// 2026-12-10 — 전용 시트 없는 측정의 A4 결과 리포트에 '직전 회차 대비 ▲▼'.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { compareTiles, extractSessionDetailTiles } from '../components/report/sessionShare';
import SessionShareReport from '../components/report/SessionShareReport.jsx';
import { sessionViewerItem } from '../pages/Report.jsx';

const body = (id, weight, height = 175, extra = {}) => ({ id, menu: 'body', menuTitle: '신체 정보', recordedAt: '2026-12-09', data: { weight, height, ...extra } });
const html = (cur, prev) => renderToString(<SessionShareReport item={sessionViewerItem(cur, null)} member={null} previous={prev} />).replace(/<!-- -->/g, '');

describe('compareTiles', () => {
  it('같은 라벨의 숫자 값끼리 차이를 계산한다(소수 둘째 자리)', () => {
    const cur = extractSessionDetailTiles('body', { weight: 72.5, height: 175 });
    const prev = extractSessionDetailTiles('body', { weight: 74, height: 175 });
    const out = compareTiles(cur, prev);
    expect(out.find((t) => t.label === '체중').delta).toBe(-1.5);
    expect(out.find((t) => t.label === '키').delta).toBe(0);
  });
  it('이전 값이 없거나 숫자가 아니면 delta 는 null (혈압 "120/80" 은 비교하지 않는다)', () => {
    const cur = extractSessionDetailTiles('body', { weight: 70, systolic: 120, diastolic: 80 });
    const prev = extractSessionDetailTiles('body', { systolic: 118, diastolic: 78 });
    const out = compareTiles(cur, prev);
    expect(out.find((t) => t.label === '체중').delta).toBeNull();
    expect(out.find((t) => t.label === '혈압').delta).toBeNull();
    expect(compareTiles(cur, []).every((t) => t.delta === null)).toBe(true);
    expect(compareTiles(null, null)).toEqual([]);
  });
});

describe('A4 결과 리포트의 ▲▼', () => {
  it('직전 기록이 있으면 변한 값에만 ▲▼ 와 안내 문구가 나온다', () => {
    const h = html(body('b2', 72.5), body('b1', 74));
    expect(h).toContain('session-tile-delta');
    expect(h).toContain('▼1.5 kg');
    expect(h).toContain('바로 이전 회차 대비 변화');
    expect(h).not.toMatch(/▲\d/);
  });
  it('올라가면 ▲', () => {
    expect(html(body('b2', 75), body('b1', 74))).toContain('▲1 kg');
  });
  it('변화가 없거나 직전 기록이 없으면 표시하지 않는다', () => {
    expect(html(body('b2', 74), body('b1', 74))).not.toContain('session-tile-delta');
    expect(html(body('b2', 74), null)).not.toContain('session-tile-delta');
    expect(html(body('b2', 74), null)).not.toContain('바로 이전 회차');
  });
  it('열람 화면이 직전 기록을 넘긴다', () => {
    const src = readFileSync('src/pages/Report.jsx', 'utf-8');
    expect(src).toMatch(/<SessionShareReport item=\{sessionViewerItem\(sessionViewer\.session, member\)\} member=\{member\} previous=\{sessionViewer\.previous\}/);
  });
});
