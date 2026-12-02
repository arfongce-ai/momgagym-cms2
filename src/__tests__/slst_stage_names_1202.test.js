import { describe, it, expect } from 'vitest';
import { evaluateSingleLegStance, computeStanceScore, holdStage, needsReassess, holdThresholdsForAge, explainLegStatus, STANCE_STAGE_SCORE } from '../ai-measure/core/singleLegStance';

const th = holdThresholdsForAge(null); // 눈뜨고 목표 45s
const ok = { valid: true, pelvicTiltDeg: 1 };
const leg = (ms, extra = {}) => evaluateSingleLegStance({ left: { trial1: { ...ok, holdTimeMs: ms, ...extra }, trial2: { ...ok, holdTimeMs: ms, ...extra } } }).left;

describe('SLST 유지시간 7단계', () => {
  it('경계값(대표님 지정표)', () => {
    const at = (s) => holdStage(s * 1000, th);
    expect([at(45), at(46)]).toEqual(['normal', 'normal']);
    expect([at(34), at(44.9)]).toEqual(['safe', 'safe']);
    expect([at(24.3), at(33.9)]).toEqual(['good', 'good']);
    expect([at(16.7), at(24.2)]).toEqual(['attention', 'attention']);
    expect([at(10), at(16.6)]).toEqual(['watch', 'watch']);
    expect([at(5), at(9.9)]).toEqual(['severe', 'severe']);
    expect([at(0), at(4.9)]).toEqual(['reassess', 'reassess']);
  });
  it('status 매핑: 정상·안전·양호=normal, 주의·경계=caution, 심각·재평가=risk', () => {
    expect(leg(40000).status).toBe('normal');
    expect(leg(30000).status).toBe('normal');
    expect(leg(20000).status).toBe('caution');
    expect(leg(12000).status).toBe('caution');
    expect(leg(7000).status).toBe('risk');
    expect(leg(3000).status).toBe('risk');
  });
  it('10초 미만은 값이 기록되고, 5초 미만은 재평가 필요함', () => {
    expect(leg(7000, { stepOut: true }).trials[0].holdTimeMs).toBe(7000);
    expect(leg(7000).reassess).toBe(false);
    expect(needsReassess(4000, th)).toBe(true);
    const l = leg(3000, { balanceLoss: true });
    expect(l.reassess).toBe(true);
    expect(explainLegStatus(l).join(' ')).toContain('재평가 필요함');
  });
  it('점수: 정상100 안전90 양호80 주의70 경계60 심각40 재평가20', () => {
    expect(STANCE_STAGE_SCORE).toEqual({ normal: 100, safe: 90, good: 80, attention: 70, watch: 60, severe: 40, reassess: 20 });
    const sc = (ms) => computeStanceScore({ eyesOpen: { valid: true, left: leg(ms) } });
    expect([sc(46000), sc(40000), sc(30000), sc(20000), sc(12000), sc(7000), sc(3000)]).toEqual([100, 90, 80, 70, 60, 40, 20]);
  });
  it('눈감고·연령별 목표에도 같은 비율 적용', () => {
    const closed = holdThresholdsForAge(30, { eyes: 'closed' }); // 15.2s
    expect(holdStage(15200, closed)).toBe('normal');
    expect(holdStage(closed.targetMs * 0.1, closed)).toBe('reassess');
  });
});
