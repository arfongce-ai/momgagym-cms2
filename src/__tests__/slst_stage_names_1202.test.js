import { describe, it, expect } from 'vitest';
import { evaluateSingleLegStance, computeStanceScore, earlyEndStage, needsReassess, holdThresholdsForAge, explainLegStatus } from '../ai-measure/core/singleLegStance';

const th = holdThresholdsForAge(null); // 눈뜨고: 최소 10s, 목표 30s
const ok = { valid: true, pelvicTiltDeg: 1 };
const leg = (t) => evaluateSingleLegStance({ left: { trial1: t, trial2: t } }).left;

describe('SLST 조기 종료 세부 단계', () => {
  it('최소~목표를 3등분해 주의/관심/경계', () => {
    expect(earlyEndStage(12000, th)).toBe('attention');
    expect(earlyEndStage(18000, th)).toBe('interest');
    expect(earlyEndStage(26000, th)).toBe('watch');
  });
  it('조기 종료 시 status는 caution, stage가 붙음', () => {
    const l = leg({ ...ok, holdTimeMs: 18000, stepOut: true });
    expect(l.status).toBe('caution');
    expect(l.stage).toBe('interest');
  });
  it('10초 미만은 위험으로 기록하고 값은 남김', () => {
    const l = leg({ ...ok, holdTimeMs: 7000, stepOut: true });
    expect(l.status).toBe('risk');
    expect(l.reassess).toBe(false);
    expect(l.trials[0].holdTimeMs).toBe(7000);
  });
  it('5초 미만은 재평가 필요함', () => {
    expect(needsReassess(4000, th)).toBe(true);
    const l = leg({ ...ok, holdTimeMs: 3000, balanceLoss: true });
    expect(l.status).toBe('risk');
    expect(l.reassess).toBe(true);
    expect(explainLegStatus(l).join(' ')).toContain('재평가 필요함');
  });
  it('단계별 점수는 주의<관심<경계<정상', () => {
    const sc = (ms) => computeStanceScore({ eyesOpen: { valid: true, left: leg({ ...ok, holdTimeMs: ms, stepOut: true }) } });
    expect(sc(12000)).toBeLessThan(sc(18000));
    expect(sc(18000)).toBeLessThan(sc(26000));
    expect(sc(26000)).toBeLessThan(100);
  });
});
