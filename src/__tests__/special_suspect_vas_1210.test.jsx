// 2026-12-10 — 스페셜 테스트: ① 의학적 문구(target)를 그대로 적고 "질환명 의심"으로 기록 ② VAS 5 이상 = "전문의 진료 권장".
import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  buildSpecialRecord, analyzeSpecialTests, combineSpecialInsights, summarizeSpecial,
  vasReferral, suspectText, VAS_REFER_AT, VAS_REFER_TEXT, TEST_BY_ID,
} from '../ai-measure/core/specialTests';
import SpecialTestReportSheet from '../components/report/SpecialTestReportSheet.jsx';

const NOW = new Date('2026-12-10T09:00:00');
const res = (map) => Object.fromEntries(Object.entries(map).map(([id, [l, r]]) => [id, { L: l || {}, R: r || {} }]));
const rec = (regionId, map, sub = {}) => buildSpecialRecord({ regionId, selectedIds: Object.keys(map), resultsById: res(map), subjective: { side: 'L', ...sub } });

describe('① 질환명 의심 기록', () => {
  it('검사의 target 문구를 그대로 쓰고 끝에 "의심"을 붙인다', () => {
    const t = TEST_BY_ID.spurling;
    expect(suspectText(t)).toBe(`${t.target} 의심`);
    expect(suspectText({})).toBe('');
  });
  it('요약의 양성 목록에 질환명 의심 문구가 같이 저장된다', () => {
    const r = rec('neck', { spurling: [{ result: 'pos' }] });
    expect(r.summary.positives[0].suspect).toBe(`${TEST_BY_ID.spurling.target} 의심`);
  });
  it('소견 문구에 "가능성" 대신 "의심"만 쓴다(양성 1개도 의심)', () => {
    const a = analyzeSpecialTests(rec('shoulder', { neer: [{ result: 'pos' }] }).tests);
    expect(a.findings[0].level).toBe('possible');
    expect(a.findings[0].text).toContain('견봉하 충돌 증후군 의심');
    expect(a.findings[0].text).not.toContain('가능성');
  });
  it('결합 소견 제목도 "~ 의심" 형태다', () => {
    const nk = rec('neck', { spurling: [{ result: 'pos' }], 'cervical-compression': [{ result: 'pos' }] });
    const wr = rec('wrist', { phalen: [{ result: 'pos' }], 'tinel-wrist': [{ result: 'pos' }] });
    const c = combineSpecialInsights({ current: nk, others: [{ ...wr, recordedAt: '2026-12-09' }], now: NOW });
    const dc = c.find((x) => x.id === 'double-crush');
    expect(dc.title).toBe('이중 압박 증후군(Double Crush) 의심');
    c.forEach((x) => expect(x.title, x.id).not.toContain('가능성'));
  });
  it('리포트의 양성 검사 줄에 "→ 질환명 의심"이 나온다(음성은 안 나온다)', () => {
    const r = rec('neck', { spurling: [{ result: 'pos' }], 'cervical-distraction': [{ result: 'neg' }] });
    const html = renderToString(<SpecialTestReportSheet report={r} member={{ name: '테스트' }} showActions={false} />).replace(/<!-- -->/g, '');
    expect(html).toContain('special-report-suspect-spurling');
    expect(html).toContain(`→ ${TEST_BY_ID.spurling.target} 의심`);
    expect(html).not.toContain('special-report-suspect-cervical-distraction');
  });
});

describe('② VAS 5 이상 → 전문의 진료 권장', () => {
  it('기준은 5, 문구는 "전문의 진료 권장"', () => {
    expect(VAS_REFER_AT).toBe(5);
    expect(VAS_REFER_TEXT).toBe('전문의 진료 권장');
  });
  it('지금 통증 4 는 아니고 5 부터 권장', () => {
    expect(vasReferral({ subjective: { vasNow: 4 }, tests: [] }).refer).toBe(false);
    const r = vasReferral({ subjective: { vasNow: 5 }, tests: [] });
    expect(r.refer).toBe(true);
    expect(r.reasons).toEqual([{ key: 'now', label: '지금 통증', value: 5 }]);
  });
  it('검사 중 통증(어느 검사·어느 쪽이든)이 5 이상이면 권장', () => {
    const r = vasReferral({ subjective: { vasNow: 2 }, tests: [{ sides: { L: { result: 'pos', vas: 3 }, R: { result: 'pain', vas: 7 } } }] });
    expect(r.refer).toBe(true);
    expect(r.reasons.map((x) => x.key)).toEqual(['test']);
    expect(r.vasTestMax).toBe(7);
  });
  it('"최근 가장 심할 때"만 5 이상이면 권장하지 않는다', () => {
    expect(vasReferral({ subjective: { vasNow: 2, vasWorst: 9 }, tests: [] }).refer).toBe(false);
  });
  it('값이 없거나 이상하면 권장 아님, 10 초과는 10 으로 본다', () => {
    expect(vasReferral({}).refer).toBe(false);
    expect(vasReferral({ subjective: { vasNow: '' } }).vasNow).toBeNull();
    expect(vasReferral({ subjective: { vasNow: 99 } }).vasNow).toBe(10);
  });
  it('요약에 vasRefer 가 남는다', () => {
    expect(summarizeSpecial([], { vasNow: 6 }).vasRefer).toBe(true);
    expect(summarizeSpecial([], { vasNow: 3 }).vasRefer).toBe(false);
  });
  it('리포트 상단 경고 상자에 VAS 와 "전문의 진료 권장"이 나온다', () => {
    const r = rec('shoulder', { neer: [{ result: 'pos', vas: 6 }] }, { vasNow: 5 });
    const html = renderToString(<SpecialTestReportSheet report={r} member={{ name: '테스트' }} showActions={false} />);
    expect(html).toContain('special-report-alert');
    expect(html).toContain('special-report-vas-refer');
    expect(html).toContain('지금 통증 VAS 5/10');
    expect(html).toContain('검사 중 통증 VAS 6/10');
    expect(html).toContain('전문의 진료 권장');
  });
  it('VAS 4 이하면 리포트에 권장 문구가 없다', () => {
    const r = rec('shoulder', { neer: [{ result: 'pos', vas: 4 }] }, { vasNow: 4 });
    const html = renderToString(<SpecialTestReportSheet report={r} member={{ name: '테스트' }} showActions={false} />);
    expect(html).not.toContain('special-report-vas-refer');
    expect(html).not.toContain('전문의 진료 권장');
  });
  it('측정 화면에 배너가 연결돼 있다', () => {
    const src = readFileSync(new URL('../ai-measure/menus/SpecialTestMeasure.jsx', import.meta.url), 'utf8');
    expect(src).toContain('special-vas-refer');
    expect(src).toContain('special-vas-now-refer');
    expect(src).toContain('vasReferral({ tests: draft?.tests || [], subjective: sub })');
    expect(src).toContain('special-suspect-');
  });
});
