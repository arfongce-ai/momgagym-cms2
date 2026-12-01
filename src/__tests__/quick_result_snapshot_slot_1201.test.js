// 측정 사진 칸이 고정 크기(120×160)로 그려지고, 이전/현재가 같은 줄 묶음에 들어가는지 확인
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SnapshotStrip, SNAPSHOT_SLOT } from '../components/report/QuickResultSheet.jsx';

const img = 'data:image/jpeg;base64,AAAA';
const snaps = [{ dataUrl: img, label: '시작' }, { dataUrl: img, label: '중간' }, { dataUrl: img, label: '끝' }];

describe('SnapshotStrip 고정 칸', () => {
  it('칸 크기는 120×160', () => { expect(SNAPSHOT_SLOT).toEqual({ width: 120, height: 160 }); });
  it('비교: 이전·현재 묶음이 각각 2칸(최대 2장)', () => {
    const html = renderToStaticMarkup(React.createElement(SnapshotStrip, { snapshots: snaps, previousSnapshots: snaps, sameDevice: true }));
    expect(html).toContain('report-snapshots-이전');
    expect(html).toContain('report-snapshots-현재');
    expect((html.match(/<img /g) || []).length).toBe(4);
    expect(html).toContain('width:120px;height:160px');
  });
  it('사진 없으면 아무것도 안 그린다', () => { expect(renderToStaticMarkup(React.createElement(SnapshotStrip, { snapshots: [] }))).toBe(''); });
});
