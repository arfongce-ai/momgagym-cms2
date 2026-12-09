import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { GaitPhaseTracker } from '../ai-measure/core/gaitPhases';
import { buildPhaseItems, phaseChangeRows, phaseEvidenceFor } from '../ai-measure/core/gaitPhaseEval';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import { normalizeGaitMetrics } from '../ai-measure/core/scoring';
import GaitTextbookEvalCard, { PhaseTable } from '../ai-measure/menus/GaitTextbookEvalCard';
import { makeWalk, win, holdFSolveHip } from './helpers/syntheticWalk';

const analyze = (opts = {}, sum = { orientation: 'side' }) => {
  const tr = new GaitPhaseTracker();
  makeWalk(opts).forEach((f) => tr.push(f.lm, f.t));
  return tr.summary(sum);
};
const stiffSwingRight = { mod: (s, p, v) => (s === 'right' ? { ...v, knee: v.knee * (1 - 0.5 * win(p, 62, 68, 85, 96)) } : v) };
const hyperLeft = { mod: (s, p, v) => { if (s !== 'left') return v; const w = win(p, 6, 14, 46, 54); const knee = v.knee + (-10 - v.knee) * w; return { ...v, knee, hip: holdFSolveHip(v.hip, v.knee, knee), keepPsi: true }; } };

const hasUndefinedOrNaN = (o, path = '') => {
  if (o === undefined) return path;
  if (typeof o === 'number' && !Number.isFinite(o)) return path;
  if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) { const r = hasUndefinedOrNaN(v, `${path}.${k}`); if (r) return r; }
  }
  return null;
};

describe('저장 가능한 모양', () => {
  it('Firestore 에 넣을 수 있게 undefined·NaN 이 없고 크기가 작다', () => {
    [analyze(), analyze(stiffSwingRight), analyze({}, { orientation: 'side', mode: 'run' }), analyze({}, { orientation: 'front' })].forEach((r) => {
      expect(hasUndefinedOrNaN(r)).toBeNull();
      expect(JSON.stringify(r).length).toBeLessThan(12000);
      expect(Object.keys(r.quality?.rejected?.left || {}).every((k) => !/[./]/.test(k))).toBe(true);
    });
  });
});

describe('교재 평가 항목으로 연결', () => {
  const pa = analyze(stiffSwingRight);
  it('후보마다 항목이 생기고 교재 원인·영향·확인 방법·출처가 채워진다', () => {
    const its = buildPhaseItems(pa);
    expect(its.length).toBeGreaterThan(0);
    its.forEach((it) => {
      expect(it.key).toMatch(/^tb_phase_/);
      expect(it.causes.length).toBeGreaterThan(0);
      expect(it.check.length).toBeGreaterThan(0);
      expect(it.ref.length).toBeGreaterThan(5);
      expect(Array.isArray(it.atlas)).toBe(true);
      [...it.causes, ...it.effects, ...it.check].forEach((t) => { expect(typeof t).toBe('string'); expect(t).not.toMatch(/undefined|null/); });
      expect(`${it.title}${it.verdict}${it.measured}${it.ref}`).not.toMatch(/\bAI\b/);
    });
    const sw = its.find((i) => i.key.includes('knee_swing_limited'));
    expect(sw.causes.join(' ')).toMatch(/저굴근군 또는 슬관절 신근군의 과긴장/);
    expect(sw.measured).toMatch(/신뢰도/);
    expect(sw.verdict).toMatch(/후보/);
    expect(sw.measured).not.toMatch(/°°/);
  });
  it('모든 후보 key 가 근거를 가진다(교재 문장이 비어 있지 않음)', () => {
    ['knee_hyperext', 'knee_lr_limited', 'knee_swing_limited', 'knee_excess_mst', 'knee_excess_tst', 'knee_tsw_excess', 'knee_wobble', 'hip_ext_limited', 'hip_swing_limited',
      'ankle_df_limited', 'ankle_df_excess', 'ankle_psw_weak', 'ankle_swing_drop', 'heel_rise_early', 'heel_rise_late', 'contact_fore',
      'lr_diff_knee_lr', 'lr_diff_knee_swing', 'lr_diff_hip_ext', 'lr_diff_hip_swing', 'lr_diff_ankle_df', 'run_lr_diff_kneeSwingPeak', 'run_contact_mismatch'].forEach((k) => {
      const e = phaseEvidenceFor(k);
      expect(e.causes.length, k).toBeGreaterThan(0);
      expect(e.check.length, k).toBeGreaterThan(0);
      [...e.causes, ...e.effects].forEach((t) => expect(t.length, k).toBeGreaterThan(3));
    });
  });
  it('buildTextbookEvaluation 에 합쳐지고 단계 분석이 되면 "재지 않았다" 문구가 바뀐다', () => {
    const m = normalizeGaitMetrics({ metrics: { cadence: 110, phaseAnalysis: pa }, orientation: 'side' });
    const ev = buildTextbookEvaluation(m, 'side');
    expect(ev.items.some((i) => i.key.startsWith('tb_phase_'))).toBe(true);
    const txt = ev.notEvaluated.join(' ');
    expect(txt).toMatch(/걸음 단계별/);
    expect(txt).not.toMatch(/이번 측정에서 재지 않아/);
    expect(txt).toMatch(/회내·회외/);
  });
  it('단계 분석이 없거나 실패하면 기존 문구를 그대로 쓴다', () => {
    const none = buildTextbookEvaluation(normalizeGaitMetrics({ metrics: { cadence: 110 } }), 'side');
    expect(none.notEvaluated.join(' ')).toMatch(/이번 측정에서 재지 않아/);
    const fail = buildTextbookEvaluation(normalizeGaitMetrics({ metrics: { phaseAnalysis: { ok: false, reason: '프레임이 부족합니다' } } }), 'side');
    expect(fail.notEvaluated.join(' ')).toMatch(/프레임이 부족합니다/);
    expect(fail.items.filter((i) => i.key.startsWith('tb_phase_'))).toEqual([]);
  });
  it('신뢰도 낮으면 유의미를 주의로 낮춘다', () => {
    const low = { ...pa, confidence: 'low', candidates: pa.candidates.map((c) => ({ ...c, level: 'risk' })) };
    expect(buildPhaseItems(low).every((i) => i.level === 'caution')).toBe(true);
  });
});

describe('카드 화면', () => {
  it('후보 항목이 나오고 단계별 각도 표는 접혀 있다', () => {
    const pa = analyze(hyperLeft);
    const html = renderToString(React.createElement(GaitTextbookEvalCard, { report: { orientation: 'side', metrics: { cadence: 110, phaseAnalysis: pa } } }));
    expect(html).toContain('왼쪽 입각기 무릎 과신전 후보');
    expect(html).toContain('걸음 단계별 각도 보기');
    expect(html).not.toContain('고관절 좌/우');
  });
  it('표를 펼치면 8단계 값과 기준 설명이 나온다', () => {
    const html = renderToString(React.createElement(PhaseTable, { pa: analyze(), defaultOpen: true }));
    ['초기 접지기', '부하 반응기', '중간 입각기', '말기 입각기', '전유각기', '초기 유각기', '중간 유각기', '말기 유각기'].forEach((n) => expect(html).toContain(n));
    expect(html).toContain('Perry 9장 단계 끝 자세');
    expect(html).toContain('뒤꿈치 듦');
  });
  it('달리기는 단계 표 대신 사건 시점 각도를 보여 준다', () => {
    const html = renderToString(React.createElement(PhaseTable, { pa: analyze({}, { orientation: 'side', mode: 'run' }), defaultOpen: true }));
    expect(html).toContain('접지 때 무릎');
    expect(html).not.toContain('부하 반응기');
  });
  it('단계 분석이 없는 기존 기록은 표가 없다', () => {
    const html = renderToString(React.createElement(GaitTextbookEvalCard, { report: { orientation: 'side', metrics: { cadence: 110 } } }));
    expect(html).not.toContain('gait-phase-table');
  });
});

describe('전/후 비교', () => {
  it('무릎 굽힘이 기준에 가까워지면 개선, 좌우 차이가 줄면 개선', () => {
    const before = analyze(stiffSwingRight);
    const after = analyze();
    const rows = phaseChangeRows(before, after);
    const sw = rows.find((r) => r.label.startsWith('유각기 무릎 최대 굽힘'));
    expect(sw.direction).toBe('improved');
    const lr = rows.find((r) => r.label === '좌우 유각기 무릎 굽힘 차이');
    expect(lr.direction).toBe('improved');
    expect(phaseChangeRows(after, before).find((r) => r.label === '좌우 유각기 무릎 굽힘 차이').direction).toBe('worsened');
  });
  it('한쪽에 단계 분석이 없거나 걷기/달리기가 다르면 비교하지 않는다', () => {
    const w = analyze();
    expect(phaseChangeRows(null, w)).toEqual([]);
    expect(phaseChangeRows({ ok: false }, w)).toEqual([]);
    expect(phaseChangeRows(w, analyze({}, { orientation: 'side', mode: 'run' }))).toEqual([]);
  });
  it('달리기끼리는 좌우 차이만 비교한다', () => {
    const a = analyze({}, { orientation: 'side', mode: 'run' });
    const rows = phaseChangeRows(a, a);
    rows.forEach((r) => expect(r.label).toMatch(/좌우/));
  });
});
