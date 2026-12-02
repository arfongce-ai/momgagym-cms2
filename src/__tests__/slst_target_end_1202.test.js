// [2026-12-02] SLST: 목표 시간을 채운 뒤의 발내림·휘청임은 정상 종료 (43.9초 버텼는데 '위험'으로 나오던 문제)
import { describe, it, expect } from 'vitest';
import { evaluateSingleLegStanceWithEyes, computeStanceScore, explainLegStatus } from '../ai-measure/core/singleLegStance';
import { SingleLegStanceTracker } from '../ai-measure/core/singleLegStanceTracker';

const ok = (holdTimeMs, extra = {}) => ({ trial1: { valid: true, holdTimeMs, pelvicTiltDeg: 3, balanceLoss: false, stepOut: false, ...extra } });

describe('판정: 목표 이후 종료는 실패가 아님', () => {
  it('43.9초 버티고 마지막에 스텝아웃/균형상실이 찍혀도 위험이 아니다', () => {
    const r = evaluateSingleLegStanceWithEyes({
      open: { left: ok(43900, { stepOut: true }), right: ok(42000, { stepOut: true }) },
      closed: { left: ok(59300, { balanceLoss: true }), right: ok(56000, { balanceLoss: true }) },
      ageYears: 30,
    });
    expect(r.status).toBe('normal');
    expect(computeStanceScore(r)).toBeGreaterThanOrEqual(90);
  });
  it('중간 종료는 버틴 시간 단계별: 10초 미만 위험 / 10~목표 주의 / 목표 이상 정상', () => {
    const run = (ms, extra) => evaluateSingleLegStanceWithEyes({
      open: { left: ok(ms, extra), right: ok(35000) }, closed: { left: ok(20000), right: ok(20000) }, ageYears: 30,
    });
    expect(run(5000, { stepOut: true }).status).toBe('risk');
    expect(run(15000, { stepOut: true }).status).toBe('caution');
    expect(run(20000, { balanceLoss: true }).status).toBe('caution');
    expect(run(25000, { balanceLoss: true }).status).toBe('normal'); // 양호(24.3초↑)
    expect(run(46000, { stepOut: true }).status).toBe('normal');
  });
  it('조기 종료 사유가 리포트 설명에 나온다', () => {
    const r = evaluateSingleLegStanceWithEyes({
      open: { left: ok(15000, { stepOut: true }), right: ok(35000) }, closed: { left: ok(20000), right: ok(20000) }, ageYears: 30,
    });
    expect(explainLegStatus(r.eyesOpen.left).join(' ')).toMatch(/유지 시간 등급: 경계/);
  });
  it('목표 전(5초)의 스텝아웃·균형상실은 여전히 즉시 위험', () => {
    const r = evaluateSingleLegStanceWithEyes({
      open: { left: ok(5000, { stepOut: true }), right: ok(35000) }, closed: { left: ok(20000), right: ok(20000) }, ageYears: 30,
    });
    expect(r.status).toBe('risk');
    const r2 = evaluateSingleLegStanceWithEyes({ open: { left: ok(8000, { balanceLoss: true }), right: ok(35000) }, closed: { left: ok(20000), right: ok(20000) }, ageYears: 30 });
    expect(r2.status).toBe('risk');
  });
  it('눈감고: 연령 목표(18~39세 15.2초) 넘긴 뒤의 휘청임은 정상', () => {
    const r = evaluateSingleLegStanceWithEyes({ open: { left: ok(35000), right: ok(35000) }, closed: { left: ok(20000, { balanceLoss: true }), right: ok(16000) }, ageYears: 30 });
    expect(r.status).toBe('normal');
  });
});

describe('추적기: 목표 이후 발내림은 stepOut 아님', () => {
  const lm = (ankleYR) => {
    const a = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
    a[23] = { x: 0.45, y: 0.5, z: 0, visibility: 1 }; a[24] = { x: 0.55, y: 0.5, z: 0, visibility: 1 };
    a[27] = { x: 0.45, y: 0.9, z: 0, visibility: 1 }; a[28] = { x: 0.55, y: ankleYR, z: 0, visibility: 1 };
    return a;
  };
  const calib = { baselineFeetY: 0.9, baselinePelvisY: 0.5, baselineAnkleYL: 0.9, baselineAnkleYR: 0.9 };
  const run = (downAtMs, targetMs) => {
    const t = new SingleLegStanceTracker(calib, 'left', { maxTrials: 1, targetMs });
    for (let ms = 0; ms <= downAtMs + 600; ms += 33) t.push(lm(ms < downAtMs ? 0.8 : 0.9), ms);
    return t.trials[0];
  };
  it('30초 목표를 채운 뒤 발을 내리면 stepOut=false', () => {
    const tr = run(32000, 30000);
    expect(tr.stepOut).toBe(false);
    expect(tr.holdTimeMs).toBeGreaterThanOrEqual(30000);
  });
  it('목표 전에 발을 내리면 stepOut=true', () => {
    const tr = run(8000, 30000);
    expect(tr.stepOut).toBe(true);
  });
  it('45초 상한에서 자동 정상 종료', () => {
    const t = new SingleLegStanceTracker(calib, 'left', { maxTrials: 1, targetMs: 30000 });
    for (let ms = 0; ms <= 50000; ms += 33) t.push(lm(0.8), ms);
    expect(t.trials[0].holdTimeMs).toBeLessThan(46000);
    expect(t.trials[0].stepOut).toBe(false);
  });
});
