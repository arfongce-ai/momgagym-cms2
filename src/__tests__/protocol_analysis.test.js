import { describe, it, expect } from 'vitest';
import * as TP from '../ai-measure/core/testProtocols.js';

const { getProtocol } = TP;
import { evaluateProtocol, matchStep, isUsableEntry, entrySubKey, LSI_PASS_PCT } from '../ai-measure/core/protocolAnalysis.js';

const NOW = new Date(2026, 11, 7, 15, 0, 0);
const at = (daysAgo = 0, hour = 10) => new Date(2026, 11, 7 - daysAgo, hour, 0, 0).toISOString();
const jump = (sub, heightCm, o = {}) => ({
  id: `${sub}-${heightCm}-${o.daysAgo || 0}-${o.leg || ''}`, type: 'jump', at: at(o.daysAgo || 0, o.hour || 10), date: at(o.daysAgo || 0).slice(0, 10),
  payload: { jumpSubType: sub, heightCm, ...(o.leg ? { leg: o.leg } : {}), ...(o.extra || {}) },
});
const horiz = (sub, distanceCm, o = {}) => ({
  id: `${sub}-${distanceCm}-${o.leg || ''}`, type: 'jump', at: at(o.daysAgo || 0), date: at(o.daysAgo || 0).slice(0, 10),
  payload: { jumpSubType: sub, distanceCm, ...(o.leg ? { leg: o.leg } : {}) },
});
const run = (id, entries, member) => evaluateProtocol(getProtocol(id), entries, { member, now: NOW });
const f = (res, id) => res.findings.find((x) => x.id === id);

describe('matchStep / isUsableEntry', () => {
  it('세부 키가 정확히 같을 때만 맞는다 (한발 점프 좌우 구분)', () => {
    const slL = { type: 'jump', payload: { jumpSubType: 'slj', leg: 'left', heightCm: 20 } };
    expect(entrySubKey(slL)).toBe('slj:left');
    expect(matchStep({ type: 'jump', keys: ['slj:left'] }, slL)).toBe(true);
    expect(matchStep({ type: 'jump', keys: ['slj:right'] }, slL)).toBe(false);
    expect(matchStep({ type: 'jump', keys: ['cmj'] }, slL)).toBe(false);
    expect(matchStep({ type: 'rom', prefix: 'HIP:' }, { type: 'rom', payload: { joint: 'HIP', poseMode: 'STANDING' } })).toBe(true);
    expect(matchStep({ type: 'rom', prefix: 'HIP:' }, { type: 'rom', payload: { joint: 'KNEE', poseMode: 'STANDING' } })).toBe(false);
  });
  it('무효·재확인 필요 기록은 쓰지 않는다', () => {
    expect(isUsableEntry({ payload: { valid: false } })).toBe(false);
    expect(isUsableEntry({ payload: { needsReview: true } })).toBe(false);
    expect(isUsableEntry({ payload: { invalid: true } })).toBe(false);
    expect(isUsableEntry({ payload: { data: { valid: false } } })).toBe(false);
    expect(isUsableEntry({ payload: { heightCm: 30 } })).toBe(true);
    expect(isUsableEntry({})).toBe(false);
  });
});

describe('진행 상태', () => {
  it('기록이 없으면 전부 미측정이고 다음은 첫 단계다', () => {
    const r = run('jump-power-profile', []);
    expect(r.doneToday).toBe(0);
    expect(r.steps.every((s) => s.status === 'none')).toBe(true);
    expect(r.next.id).toBe(r.steps[0].id);
    expect(r.findings).toEqual([]);
    expect(r.complete).toBe(false);
  });
  it('오늘 / 이전 기록을 구분하고, 다음 단계를 건너뛰지 않는다', () => {
    const r = run('jump-power-profile', [jump('sj', 25, { daysAgo: 0 }), jump('cmj', 30, { daysAgo: 3 })]);
    expect(r.steps.find((s) => s.id === 'sj').status).toBe('today');
    expect(r.steps.find((s) => s.id === 'cmj').status).toBe('earlier');
    expect(r.steps.find((s) => s.id === 'cmj').lastDate).toBe(at(3).slice(0, 10));
    expect(r.next.id).toBe('cmj');
    expect(r.doneToday).toBe(1);
  });
  it('무효 기록은 완료로 치지 않는다', () => {
    const bad = jump('sj', 25, { extra: { valid: false } });
    expect(run('jump-power-profile', [bad]).steps[0].status).toBe('none');
  });
});

describe('EUR', () => {
  it('같은 날 CMJ·SJ 로만 계산한다', () => {
    const r = run('jump-power-profile', [jump('cmj', 33, {}), jump('sj', 30, {})]);
    expect(f(r, 'eur').value).toBe('1.1');
    expect(f(r, 'eur').evidence).toContain('haff_eur');
    expect(f(r, 'eur-check')).toBeUndefined();
  });
  it('다른 날 기록은 짝으로 쓰지 않는다', () => {
    const r = run('jump-power-profile', [jump('cmj', 33, {}), jump('sj', 30, { daysAgo: 2 })]);
    expect(f(r, 'eur')).toBeUndefined();
  });
  it('SJ 가 더 높으면 재측정 안내(판정 아님)', () => {
    const r = run('jump-power-profile', [jump('cmj', 28, {}), jump('sj', 31, {})]);
    expect(f(r, 'eur-check').tone).toBe('caution');
    expect(f(r, 'eur-check').text).toContain('재측정');
  });
});

describe('DJ 빠른 반동', () => {
  const dj = (contactTimeMs, rsi) => ({ type: 'jump', at: at(0), date: at(0).slice(0, 10), payload: { jumpSubType: 'dj', heightCm: 25, rsi: { rsi, contactTimeMs } } });
  it('접지시간 250ms 초과는 주의, 이하는 정보', () => {
    expect(f(run('jump-power-profile', [dj(320, 1.1)]), 'ssc-dj').tone).toBe('caution');
    expect(f(run('jump-power-profile', [dj(210, 1.6)]), 'ssc-dj').tone).toBe('info');
  });
  it('RSI 등급표를 만들지 않는다', () => {
    const t = f(run('jump-power-profile', [dj(210, 1.6)]), 'ssc-dj').text;
    expect(t).not.toMatch(/우수|보통|낮음|등급/);
  });
  it('접지시간·RSI 가 없으면 아무것도 내지 않는다', () => {
    expect(f(run('jump-power-profile', [{ type: 'jump', at: at(0), payload: { jumpSubType: 'dj', heightCm: 25 } }]), 'ssc-dj')).toBeUndefined();
  });
});

describe('좌우 지수(LSI)', () => {
  it('90% 이상이면 ok, 미만이면 caution 이고 약한 쪽을 알려 준다', () => {
    const ok = run('jump-return-symmetry', [jump('slj', 20, { leg: 'left' }), jump('slj', 21, { leg: 'right' })]);
    const lsi = ok.findings.find((x) => x.id.startsWith('lsi-slj'));
    expect(Number.parseFloat(lsi.value)).toBeGreaterThanOrEqual(LSI_PASS_PCT);
    expect(lsi.tone).toBe('ok');
    const bad = run('jump-return-symmetry', [jump('slj', 15, { leg: 'left' }), jump('slj', 21, { leg: 'right' })]);
    const b = bad.findings.find((x) => x.id.startsWith('lsi-slj'));
    expect(b.tone).toBe('caution');
    expect(b.text).toContain('왼발');
    expect(b.evidence).toEqual(expect.arrayContaining(['grindem_2016', 'wellsandt_2017']));
  });
  it('한쪽만 있거나 14일보다 오래된 쪽이 있으면 계산하지 않는다', () => {
    expect(run('jump-return-symmetry', [jump('slj', 20, { leg: 'left' })]).findings).toEqual([]);
    const old = run('jump-return-symmetry', [jump('slj', 20, { leg: 'left' }), jump('slj', 21, { leg: 'right', daysAgo: 20 })]);
    expect(old.findings.filter((x) => x.id.startsWith('lsi-'))).toEqual([]);
  });
  it('여러 종 측정하면 종합을 내고, 보장 문구는 쓰지 않는다', () => {
    const r = run('hop-return-battery', [horiz('shjf', 150, { leg: 'left' }), horiz('shjf', 155, { leg: 'right' }), horiz('thop', 440, { leg: 'left' }), horiz('thop', 450, { leg: 'right' })]);
    const sum = f(r, 'lsi-summary');
    expect(sum).toBeTruthy();
    expect(sum.text).not.toContain('보장');
  });
});

describe('내 기준선(CMJ)', () => {
  const hist = (vals) => vals.map((v, i) => jump('cmj', v, { daysAgo: i + 1 }));
  it('이전 기록이 3회 미만이면 기준선 준비 중', () => {
    const r = run('jump-readiness', [jump('cmj', 30), ...hist([30, 31])]);
    expect(f(r, 'baseline-pending').value).toBe('2/3회');
    expect(f(r, 'baseline')).toBeUndefined();
  });
  it('평소 범위 안이면 ok', () => {
    const r = run('jump-readiness', [jump('cmj', 30.2), ...hist([30, 31, 29.5, 30.5])]);
    expect(f(r, 'baseline').tone).toBe('ok');
    expect(f(r, 'baseline').text).toContain('범위 안');
  });
  it('평소보다 크게 낮으면 caution, 높으면 caution 이 아니다', () => {
    const low = run('jump-readiness', [jump('cmj', 24), ...hist([30, 31, 29.5, 30.5])]);
    expect(f(low, 'baseline').tone).toBe('caution');
    const high = run('jump-readiness', [jump('cmj', 36), ...hist([30, 31, 29.5, 30.5])]);
    expect(f(high, 'baseline').tone).toBe('ok');
  });
  it('90일보다 오래된 기록은 기준선에 쓰지 않는다', () => {
    const old = [100, 101, 102].map((d, i) => jump('cmj', 30 + i, { daysAgo: d }));
    expect(f(run('jump-readiness', [jump('cmj', 30), ...old]), 'baseline-pending').value).toBe('0/3회');
  });
  it('오늘 기록이 없으면 아무것도 내지 않는다', () => {
    expect(run('jump-readiness', hist([30, 31, 30, 29])).findings).toEqual([]);
  });
});

describe('방향 전환(스프린트)', () => {
  const sp = (testKey, totalTimeMs) => ({ type: 'sprint', at: at(0), date: at(0).slice(0, 10), payload: { testKey, totalTimeMs } });
  it('5m 왕복 − 10m 직선 차이를 초로 보여 주되 판정하지 않는다', () => {
    const p = getProtocol('sprint-accel-cod');
    const r = evaluateProtocol(p, [sp('sprint10', 2000), sp('agility505', 3200)], { now: NOW });
    const c = f(r, 'cod');
    expect(c.value).toBe('+1.2초');
    expect(c.tone).toBe('info');
  });
});

describe('국민체력100 / PAPS / 낙상', () => {
  const adult = { sex: 'male', birthDate: '1990-05-05' };
  const paps = (testId, value, extra = {}) => ({ type: 'paps_test', at: at(0), date: at(0).slice(0, 10), payload: { kind: 'paps_test', testId, testLabel: testId, value, unit: 'cm', valid: true, ...extra } });
  it('제자리멀리뛰기는 성별·나이가 있어야 비교한다', () => {
    const proto = getProtocol('power-sbj-cmj');
    const withMember = evaluateProtocol(proto, [horiz('sbj', 230)], { member: adult, now: NOW });
    const none = evaluateProtocol(proto, [horiz('sbj', 230)], { now: NOW });
    expect(f(withMember, 'norm-sbj').evidence).toContain('kook100');
    expect(f(withMember, 'norm-sbj').text).toMatch(/등급|못 미칩니다/);
    expect(f(none, 'norm-sbj').text).toContain('성별');
  });
  it('악력·앉아윗몸은 저장된 항목 기준 결과를 그대로 보여 준다(새 기준을 만들지 않는다)', () => {
    const r = evaluateProtocol(getProtocol('fitness-total'), [paps('grip', 45, { adultLevel: 1, statusLabel: '1등급 기준 이상', reference: '19~24세 남 1등급 40' })], { member: adult, now: NOW });
    const g = f(r, 'norm-grip');
    expect(g.tone).toBe('ok');
    expect(g.text).toContain('1등급');
  });
  it('PAPS 등급은 저장된 grade 를 쓴다', () => {
    const r = evaluateProtocol(getProtocol('paps-youth'), [paps('sitreach', 12, { grade: 4, statusLabel: '4등급' })], { now: NOW });
    const x = r.findings.find((y) => y.id.startsWith('paps-'));
    expect(x.value).toBe('4등급');
    expect(x.tone).toBe('caution');
  });
  it('낙상: TUG 12초 이상은 주의 + 종합, 정상이면 선별 도구임을 밝힌다', () => {
    const proto = getProtocol('balance-fall-screen');
    const tug = { type: 'senior_test', at: at(0), date: at(0).slice(0, 10), payload: { testId: 'tug', value: 13, status: 'caution', statusLabel: '12초 이상(주의)', valid: true, reference: { text: '12초 이상이면 낙상 위험 신호' } } };
    const r = evaluateProtocol(proto, [tug], { now: NOW });
    expect(f(r, 'fall-tug').tone).toBe('caution');
    expect(f(r, 'fall-summary').tone).toBe('caution');
    const ok = evaluateProtocol(proto, [{ ...tug, payload: { ...tug.payload, value: 9, status: 'normal', statusLabel: '12초 미만' } }], { now: NOW });
    expect(f(ok, 'fall-summary').tone).toBe('ok');
    expect(f(ok, 'fall-summary').text).toContain('선별');
  });
});

describe('ROM 좌우', () => {
  it('좌우 차이 8% 미만 ok · 15% 이상 caution', () => {
    const proto = getProtocol('rom-lower-chain');
    const rom = (joint, pct) => ({ type: 'rom', at: at(0), date: at(0).slice(0, 10), payload: { joint, poseMode: 'STANDING', summary: { symmetry_index_score: pct } } });
    const r = evaluateProtocol(proto, [rom('HIP', 5), rom('KNEE', 18)], { now: NOW });
    const tones = r.findings.filter((x) => x.id.startsWith('rom-')).map((x) => x.tone);
    expect(tones).toContain('ok');
    expect(tones).toContain('caution');
  });
});

describe('안전', () => {
  it('entries 가 null·이상값이어도 죽지 않는다', () => {
    const p = getProtocol('jump-power-profile');
    expect(() => evaluateProtocol(p, null)).not.toThrow();
    expect(() => evaluateProtocol(p, [null, {}, { type: 'jump' }, { type: 'jump', payload: null }])).not.toThrow();
  });
  it('모든 조합이 빈 기록에서 오류 없이 평가된다', () => {
    TP.PROTOCOLS.forEach((p) => expect(() => evaluateProtocol(p, [], { now: NOW })).not.toThrow());
  });
});

import { protocolHistory, buildProtocolReport, entryValueText } from '../ai-measure/core/protocolAnalysis.js';

describe('리포트용 — 측정일별 조합 결과', () => {
  const day = (daysAgo, entries) => entries.map((e) => ({ ...e, at: at(daysAgo, e.hour || 10), date: at(daysAgo).slice(0, 10) }));
  const mk = (sub, heightCm, daysAgo, extra = {}) => day(daysAgo, [{ type: 'jump', payload: { jumpSubType: sub, heightCm, ...extra } }])[0];

  it('entryValueText — 종류별 대표 값', () => {
    expect(entryValueText({ type: 'jump', payload: { heightCm: 30.24 } })).toBe('30.2cm');
    expect(entryValueText({ type: 'jump', payload: { distanceCm: 231.6 } })).toBe('232cm');
    expect(entryValueText({ type: 'sprint', payload: { totalTimeMs: 2345 } })).toBe('2.35초');
    expect(entryValueText({ type: 'paps_test', payload: { value: 12, unit: 'cm', statusLabel: '2등급' } })).toBe('12cm · 2등급');
    expect(entryValueText({ type: 'rom', payload: { summary: { symmetry_index_score: 6.04 } } })).toBe('좌우 차이 6%');
    expect(entryValueText({ type: 'gait', payload: {} })).toBe('');
  });

  it('측정일마다 따로 평가하고 최신순이며, 그날 이후 기록은 섞지 않는다', () => {
    const p = getProtocol('jump-power-profile');
    const entries = [mk('cmj', 33, 5), mk('sj', 30, 5), mk('cmj', 36, 0), mk('sj', 30, 0)];
    const h = protocolHistory(p, entries);
    expect(h.map((d) => d.day)).toEqual([at(0).slice(0, 10), at(5).slice(0, 10)]);
    expect(h[0].findings.find((x) => x.id === 'eur').value).toBe('1.2');
    expect(h[1].findings.find((x) => x.id === 'eur').value).toBe('1.1');
    expect(h[1].steps.find((s) => s.id === 'cmj').valueText).toBe('33cm');
  });

  it('과거 날짜 기준 평가에서 미래(그 뒤) 기록을 짝으로 쓰지 않는다', () => {
    const p = getProtocol('jump-return-symmetry');
    const entries = [mk('slj', 20, 10, { leg: 'left' }), mk('slj', 21, 0, { leg: 'right' })];
    const h = protocolHistory(p, entries);
    const old = h.find((d) => d.day === at(10).slice(0, 10));
    expect(old.findings.filter((f) => f.id.startsWith('lsi-'))).toEqual([]);
  });

  it('buildProtocolReport — 기록 있는 조합만, 최근 측정일 순', () => {
    expect(buildProtocolReport([])).toEqual([]);
    const items = buildProtocolReport([mk('sj', 25, 3), mk('dj', 25, 0, { rsi: { rsi: 1.4, contactTimeMs: 200 } })]);
    const ids = items.map((i) => i.protocol.id);
    expect(ids).toContain('jump-power-profile');
    expect(ids).not.toContain('rom-lower-chain');
    for (let i = 1; i < items.length; i += 1) expect(items[i - 1].latest.day >= items[i].latest.day).toBe(true);
  });

  it('이상한 기록이 섞여도 죽지 않는다', () => {
    expect(() => buildProtocolReport([null, {}, { type: 'jump' }, { type: 'jump', payload: null }])).not.toThrow();
  });
});
