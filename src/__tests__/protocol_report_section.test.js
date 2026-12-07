import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { ProtocolReportView } from '../components/ai/ProtocolReportSection.jsx';
import { buildProtocolReport } from '../ai-measure/core/protocolAnalysis.js';

const at = (d) => new Date(2026, 11, 7 - d, 10, 0, 0).toISOString();
const j = (sub, h, d, extra = {}) => ({ id: `${sub}${d}`, type: 'jump', at: at(d), date: at(d).slice(0, 10), payload: { jumpSubType: sub, heightCm: h, ...extra } });

describe('ProtocolReportView', () => {
  it('기록이 없으면 안내를 보인다', () => {
    const html = renderToString(createElement(ProtocolReportView, { items: [] }));
    expect(html).toContain('protocol-report-empty');
  });
  it('조합별 카드에 최근 측정일·단계 값·조합 분석을 보인다', () => {
    const items = buildProtocolReport([j('cmj', 33, 0), j('sj', 30, 0), j('cmj', 31, 4), j('sj', 29, 4)]);
    const html = renderToString(createElement(ProtocolReportView, { items }));
    expect(html).toContain('protocol-report-jump-power-profile');
    expect(html).toContain('33cm');
    expect(html).toContain('EUR (CMJ ÷ SJ)');
    expect(html).toContain('측정한 날 2일');
    expect(html).toContain('이전 측정일 1일 보기');
  });
  it('근거 등급·보장 문구는 화면에 내지 않는다', () => {
    const items = buildProtocolReport([j('cmj', 33, 0), j('sj', 30, 0)]);
    const html = renderToString(createElement(ProtocolReportView, { items }));
    expect(html).not.toMatch(/근거 [ABC]|보장/);
  });
});

describe('결과리포트 연결(소스 확인)', () => {
  const src = readFileSync('src/pages/Report.jsx', 'utf8');
  it('종합리포트 아래에 조합 리포트 섹션과 바로가기가 있다', () => {
    expect(src).toMatch(/<ProtocolReportSection member=\{member\} dataReady=\{dataReady\} \/>/);
    expect(src).toContain("id: 'section-protocols'");
  });
});
