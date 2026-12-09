// 2026-12-10 — 스페셜 테스트: ① 음성 2개 이상 추가 추천 ② 리포트 분석·평가(의심) ③ 다른 부위·ROM 결합 소견.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  buildSpecialRecord, recommendMoreTests, analyzeSpecialTests, combineSpecialInsights, pickRecentOtherRegions,
  SUSPECT_GROUPS, groupOfTest, COMBINE_DAYS, INSIGHT_NOTE, TEST_BY_ID,
} from '../ai-measure/core/specialTests';
import SpecialTestReportSheet from '../components/report/SpecialTestReportSheet.jsx';

const res = (map) => Object.fromEntries(Object.entries(map).map(([id, [l, r]]) => [id, { L: l ? { result: l } : {}, R: r ? { result: r } : {} }]));
const rec = (regionId, map, extra = {}) => buildSpecialRecord({ regionId, selectedIds: Object.keys(map), resultsById: res(map), subjective: { side: 'L' }, ...extra });

describe('검사 묶음 데이터', () => {
  it('묶음의 검사 id 는 모두 실제 검사 목록에 있고, 한 검사는 한 묶음에만 속한다', () => {
    const seen = new Set();
    SUSPECT_GROUPS.forEach((g) => g.ids.forEach((id) => {
      expect(TEST_BY_ID[id], `${g.id}:${id}`).toBeTruthy();
      expect(seen.has(id), `중복 ${id}`).toBe(false);
      seen.add(id);
    }));
    expect(groupOfTest('neer').id).toBe('sh-impingement');
    expect(groupOfTest('no-such')).toBeNull();
  });
});

describe('② 부위 안 분석·평가', () => {
  it('같은 묶음 2개 양성 = 의심, 1개 = 의심 가능성, 통증만 = 참고, 음성 2개 = 가능성 낮음', () => {
    const a = analyzeSpecialTests(rec('shoulder', { 'hawkins-kennedy': ['pos', 'neg'], neer: ['pos', ''], 'empty-can': ['pos', ''], 'drop-arm': ['neg', ''], 'full-can': ['neg', ''], yergason: ['pain', ''], bear: [] }).tests);
    const imp = a.findings.find((f) => f.groupId === 'sh-impingement');
    expect(imp.level).toBe('strong');
    expect(imp.sides).toEqual(['L']);
    expect(imp.text).toContain('견봉하 충돌 증후군 의심 (좌)');
    expect(imp.text).toContain('2개 양성');
    const cuff = a.findings.find((f) => f.groupId === 'sh-cuff-supra');
    expect(cuff.level).toBe('possible');
    expect(cuff.text).toContain('의심 가능성');
    expect(cuff.text).toContain('음성 2개');
    const bic = a.findings.find((f) => f.groupId === 'sh-biceps');
    expect(bic.level).toBe('weak');
    expect(bic.text).toContain('양성은 아님');
    expect(a.findings.map((f) => f.level)).toEqual(['strong', 'possible', 'weak']);
  });
  it('음성만 2개 이상인 묶음은 가능성 낮음으로 따로 나온다', () => {
    const a = analyzeSpecialTests(rec('knee', { lachman: ['neg', 'neg'], 'anterior-drawer-knee': ['neg', ''] }).tests);
    expect(a.findings).toEqual([]);
    expect(a.lowered[0]).toMatchObject({ groupId: 'kn-acl', neg: 2 });
    expect(a.negativeCount).toBe(2);
  });
  it('묶음에 없는 검사는 자기 target 이름으로 단독 소견이 된다', () => {
    const a = analyzeSpecialTests(rec('knee', { 'patellar-tap': ['pos', ''] }).tests);
    expect(a.findings[0].text).toContain('슬관절 삼출액 의심 가능성');
  });
  it('의뢰·위험 검사 양성은 의료기관 확인 권장이 붙는다', () => {
    const a = analyzeSpecialTests(rec('neck', { 'sharp-purser': ['pos', ''] }).tests);
    expect(a.findings[0].refer).toBe(true);
    expect(a.findings[0].text).toContain('의료기관 확인 권장');
  });
  it('저장 기록에 insights 가 들어가고 문구에 AI 표현이 없다', () => {
    const r = rec('shoulder', { 'hawkins-kennedy': ['pos', ''], neer: ['pos', ''] }, { combos: [{ id: 'x', kind: 'region', title: 't', text: 'tx', sources: ['a'] }] });
    expect(r.insights.findings[0]).toMatchObject({ groupId: 'sh-impingement', level: 'strong' });
    expect(r.insights.combos).toHaveLength(1);
    expect(JSON.stringify(r.insights) + INSIGHT_NOTE).not.toMatch(/\bAI\b|인공지능/);
    expect(rec('shoulder', {}).insights).toEqual({ findings: [], lowered: [], combos: [] });
  });
});

describe('① 음성 2개 이상이면 추가 추천', () => {
  const knee2neg = rec('knee', { lachman: ['neg', ''], 'valgus-stress-knee': ['neg', ''] });
  it('음성 1개면 추천하지 않는다', () => {
    const r = recommendMoreTests({ regionId: 'knee', tests: rec('knee', { lachman: ['neg', ''] }).tests, selectedIds: ['lachman'] });
    expect(r.triggered).toBe(false);
    expect(r.extra).toEqual([]);
  });
  it('양성·통증이 있는 검사는 음성으로 세지 않는다', () => {
    const r = recommendMoreTests({ regionId: 'knee', tests: rec('knee', { lachman: ['neg', 'pos'], mcmurray: ['neg', ''] }).tests, selectedIds: ['lachman', 'mcmurray'] });
    expect(r.negativeCount).toBe(1);
    expect(r.triggered).toBe(false);
  });
  it('음성 2개면 이미 한 검사를 뺀 같은 부위 검사를 최대 3개 권하고 안 본 구조에 가산한다', () => {
    const r = recommendMoreTests({ regionId: 'knee', tests: knee2neg.tests, selectedIds: ['lachman', 'valgus-stress-knee', 'mcmurray'] });
    expect(r.triggered).toBe(true);
    expect(r.negativeCount).toBe(2);
    expect(r.extra.length).toBeGreaterThan(0);
    expect(r.extra.length).toBeLessThanOrEqual(3);
    r.extra.forEach((x) => {
      expect(['lachman', 'valgus-stress-knee', 'mcmurray']).not.toContain(x.id);
      expect(TEST_BY_ID[x.id].region).toBe('knee');
      expect(TEST_BY_ID[x.id].caution).toBeFalsy();
      expect(x.reasons[0]).toContain('앞선 검사 2개 음성');
    });
    // 인대만 봤으므로 인대가 아닌 구조(연골·관절 등)가 상위에 온다
    expect(TEST_BY_ID[r.extra[0].id].st).not.toBe('ligament');
    expect(r.extra[0].reasons.join(' ')).toContain('아직 보지 않은');
    expect(r.related.map((x) => x.id)).toContain('pelvis');
  });
  it('담은 검사는 추천 목록에서 빠진다', () => {
    const first = recommendMoreTests({ regionId: 'knee', tests: knee2neg.tests, selectedIds: ['lachman', 'valgus-stress-knee'] }).extra[0].id;
    const again = recommendMoreTests({ regionId: 'knee', tests: knee2neg.tests, selectedIds: ['lachman', 'valgus-stress-knee', first] });
    expect(again.extra.map((x) => x.id)).not.toContain(first);
  });
  it('부위가 없으면 빈 값', () => {
    expect(recommendMoreTests({}).triggered).toBe(false);
  });
});

describe('③ 다른 부위·ROM 과 결합', () => {
  const NOW = Date.parse('2026-12-10T12:00:00Z');
  const sh = rec('shoulder', { 'hawkins-kennedy': ['pos', ''], neer: ['pos', ''] });
  const wr = rec('wrist', { 'carpal-compression': ['pos', ''], finkelstein: ['neg', ''] });
  const rom = (joint, flags, date = '2026-12-01') => ({ joint, measuredAt: date, summary: { valid: true }, diagnosis: { flags } });

  it('어깨 + 손목 양성 → 팔꿈치 의심(연결 구간)과 팔꿈치 검사 권장', () => {
    const c = combineSpecialInsights({ current: wr, others: [sh], now: NOW });
    const e = c.find((x) => x.id === 'shoulder-wrist-elbow');
    expect(e.title).toContain('팔꿈치 의심');
    expect(e.suggest).toBe('elbow');
    expect(e.sources).toEqual(['어깨 스페셜 테스트', '손목·손 스페셜 테스트']);
    // 어깨 쪽에서 봐도 같다
    expect(combineSpecialInsights({ current: sh, others: [wr], now: NOW }).some((x) => x.id === 'shoulder-wrist-elbow')).toBe(true);
  });
  it('쪽이 서로 다르면(좌 어깨 + 우 손목) 묶지 않는다', () => {
    const wrR = rec('wrist', { 'carpal-compression': ['', 'pos'] });
    expect(combineSpecialInsights({ current: wrR, others: [sh], now: NOW }).some((x) => x.id === 'shoulder-wrist-elbow')).toBe(false);
  });
  it('팔꿈치를 이미 검사했으면 연결 구간 추천은 빠지고, 팔꿈치도 양성이면 팔꿈치 중심 소견이 나온다', () => {
    const elNeg = rec('elbow', { cozen: ['neg', ''] });
    expect(combineSpecialInsights({ current: wr, others: [sh, elNeg], now: NOW }).some((x) => x.id === 'shoulder-wrist-elbow')).toBe(false);
    const elPos = rec('elbow', { cozen: ['pos', ''], mills: ['pos', ''] });
    const c = combineSpecialInsights({ current: wr, others: [sh, elPos], now: NOW });
    expect(c.some((x) => x.id === 'upper-limb-elbow-center')).toBe(true);
  });
  it('목 신경근 + 손목 수근관 → 이중 압박 가능성, 목 + 어깨 → 목에서 오는 어깨 증상', () => {
    const nk = rec('neck', { spurling: ['pos', ''], 'cervical-compression': ['pos', ''] });
    expect(combineSpecialInsights({ current: nk, others: [wr], now: NOW }).some((x) => x.id === 'double-crush')).toBe(true);
    expect(combineSpecialInsights({ current: nk, others: [sh], now: NOW }).some((x) => x.id === 'neck-shoulder')).toBe(true);
  });
  it('요추 + 골반, 골반 + 무릎, 무릎 + 발목 규칙', () => {
    const lb = rec('lumbar', { 'straight-leg-raise-lumbar': ['pos', ''] });
    const pv = rec('pelvis', { 'si-compression': ['pos', ''], gaenslen: ['pos', ''] });
    const kn = rec('knee', { lachman: ['pos', ''] });
    const an = rec('ankle', { 'anterior-drawer-ankle': ['pos', ''] });
    expect(combineSpecialInsights({ current: lb, others: [pv], now: NOW }).some((x) => x.id === 'lumbar-pelvis')).toBe(true);
    expect(combineSpecialInsights({ current: kn, others: [pv], now: NOW }).some((x) => x.id === 'hip-knee')).toBe(true);
    expect(combineSpecialInsights({ current: kn, others: [an], now: NOW }).some((x) => x.id === 'knee-ankle')).toBe(true);
  });
  it('양성이 없으면 결합 소견도 없다', () => {
    const neg = rec('shoulder', { neer: ['neg', ''] });
    expect(combineSpecialInsights({ current: neg, others: [wr], now: NOW })).toEqual([]);
  });

  it('어깨 충돌 양성(좌) + 어깨 ROM 좌 제한 → ROM 결합 소견', () => {
    const c = combineSpecialInsights({ current: sh, romReports: [rom('SHOULDER', ['left_restricted'])], now: NOW });
    const r = c.find((x) => x.kind === 'rom');
    expect(r.title).toContain('견봉하 충돌 증후군 의심 + 어깨 ROM 제한(좌)');
    expect(r.text).toContain('견갑골');
    expect(r.sources[1]).toContain('어깨 ROM(2026-12-01)');
  });
  it('ROM 제한이 반대쪽이거나 다른 관절, 1년 지난 ROM, 판정 불가 ROM 은 쓰지 않는다', () => {
    expect(combineSpecialInsights({ current: sh, romReports: [rom('SHOULDER', ['right_restricted'])], now: NOW }).some((x) => x.kind === 'rom')).toBe(false);
    expect(combineSpecialInsights({ current: sh, romReports: [rom('KNEE', ['left_restricted'])], now: NOW }).some((x) => x.kind === 'rom')).toBe(false);
    expect(combineSpecialInsights({ current: sh, romReports: [rom('SHOULDER', ['left_restricted'], '2025-01-01')], now: NOW }).some((x) => x.kind === 'rom')).toBe(false);
    expect(combineSpecialInsights({ current: sh, romReports: [rom('SHOULDER', ['left_restricted', 'insufficient_data'])], now: NOW }).some((x) => x.kind === 'rom')).toBe(false);
  });
  it('불안정성 양성 + 과가동 판정 → 안정화 소견, 쪽 정보가 없으면 쪽 구분 없이 결합', () => {
    const inst = rec('shoulder', { apprehension: ['pos', ''], relocation: ['pos', ''] });
    const c = combineSpecialInsights({ current: inst, romReports: [rom('SHOULDER', ['left_hypermobile'])], now: NOW });
    expect(c.find((x) => x.kind === 'rom').text).toContain('안정화');
    const noSide = { ...sh, tests: sh.tests.map((t) => ({ ...t, sides: { L: {}, R: { result: 'pos' } } })) };
    expect(combineSpecialInsights({ current: sh, romReports: [rom('SHOULDER', ['right_restricted'])], now: NOW }).length).toBe(0);
    expect(combineSpecialInsights({ current: noSide, romReports: [rom('SHOULDER', ['right_restricted'])], now: NOW }).some((x) => x.kind === 'rom')).toBe(true);
  });
  it('묶음 문구가 없는 소견도 일반 문구로 ROM 과 결합된다', () => {
    const kn = rec('knee', { 'patellar-tap': ['pos', ''] });
    const c = combineSpecialInsights({ current: kn, romReports: [rom('KNEE', ['left_restricted'])], now: NOW });
    expect(c.find((x) => x.kind === 'rom').text).toContain('수동 가동범위');
  });

  it('pickRecentOtherRegions: 현재 부위 제외 · 부위별 최신 · 30일 이내', () => {
    const mk = (id, region, date) => ({ id, menu: 'special', data: { ...rec(region, { neer: ['pos', ''] }), regionId: region, startedAt: `${date}T09:00:00.000Z`, endedAt: `${date}T09:10:00.000Z` } });
    const sessions = [mk('a', 'shoulder', '2026-12-05'), mk('b', 'wrist', '2026-12-01'), mk('c', 'wrist', '2026-12-08'), mk('d', 'knee', '2026-10-01'), { id: 'e', menu: 'senior', data: { kind: 'senior_test' } }];
    const out = pickRecentOtherRegions(sessions, 'shoulder', NOW);
    expect(out.map((r) => r.regionId)).toEqual(['wrist']);
    expect(out[0].endedAt).toContain('2026-12-08');
    expect(COMBINE_DAYS).toBe(30);
  });
});

describe('화면·리포트 연결', () => {
  const r = rec('shoulder', { 'hawkins-kennedy': ['pos', ''], neer: ['pos', ''], 'empty-can': ['neg', ''], 'full-can': ['neg', ''] }, {
    combos: [{ id: 'shoulder-wrist-elbow', kind: 'region', title: '팔꿈치 의심 (연결 구간)', text: '어깨와 손목 검사가 모두 양성입니다.', sources: ['어깨 스페셜 테스트', '손목·손 스페셜 테스트'] }],
  });
  it('리포트에 분석·평가(의심)·종합·안내문이 나온다', () => {
    const html = renderToString(<SpecialTestReportSheet report={r} member={{ name: '테스트' }} showActions={false} />);
    expect(html).toContain('special-report-insights');
    expect(html).toContain('분석·평가 (참고)');
    expect(html).toContain('견봉하 충돌 증후군 의심');
    expect(html).toContain('팔꿈치 의심 (연결 구간)');
    expect(html).toContain('다른 검사와 종합');
    expect(html).toContain('확정 진단 아님');
    expect(html).toContain('극상근(회전근개) 건 병변: 음성 2개');
  });
  it('이전에 저장된(insights 없는) 기록도 체크값으로 소견을 다시 계산해 보여 준다', () => {
    const old = { ...r }; delete old.insights;
    const html = renderToString(<SpecialTestReportSheet report={old} member={{ name: '테스트' }} showActions={false} />);
    expect(html).toContain('견봉하 충돌 증후군 의심');
    expect(html).not.toContain('다른 검사와 종합');
  });
  it('양성·음성 소견이 전혀 없으면 분석 구역을 그리지 않는다', () => {
    const html = renderToString(<SpecialTestReportSheet report={rec('shoulder', { neer: ['', ''] })} member={{ name: '테스트' }} showActions={false} />);
    expect(html).not.toContain('special-report-insights');
  });
  it('측정 화면 소스: 추가 추천 · 종합 분석 · 결합 소견 저장 배선', () => {
    const src = readFileSync('src/ai-measure/menus/SpecialTestMeasure.jsx', 'utf8');
    expect(src).toContain('recommendMoreTests(');
    expect(src).toContain('special-extra-add-');
    expect(src).toContain('combineSpecialInsights(');
    expect(src).toContain('pickRecentOtherRegions(ctx.sessions');
    expect(src).toContain('endedAt: endedAtRef.current || new Date().toISOString(), combos');
    expect(src).toContain('special-insights');
  });
});
