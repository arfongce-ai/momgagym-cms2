import { describe, it, expect } from 'vitest';
import { cadenceCheckText } from '../ai-measure/menus/GaitReportDashboard.jsx';
import { stanceRangeFor } from '../ai-measure/core/gaitMode';
import { computeGaitScore } from '../ai-measure/core/scoring';

describe('분당 걸음수 확인용 문구', () => {
  it('근거 값이 없으면 빈 문자열', () => { expect(cadenceCheckText({ cadence: 129 })).toBe(''); expect(cadenceCheckText(null)).toBe(''); });
  it('걸음수·주기·구간을 보여준다', () => {
    const t = cadenceCheckText({ stepCountCadenceSpm: 129, frequencyCadenceSpm: 126, stepSpanSec: 28.8, cadenceSource: 'steps' });
    expect(t).toContain('걸음수 기준 129'); expect(t).toContain('주기 기준 126'); expect(t).toContain('구간 28.8초');
  });
  it('주기 값을 쓴 경우 표시', () => { expect(cadenceCheckText({ stepCountCadenceSpm: 199, frequencyCadenceSpm: 118, cadenceSource: 'frequency' })).toContain('주기 값 사용'); });
});
describe('발 디딤 비율은 참고값', () => {
  it('걷기·달리기 모두 기준 없음, 점수에 안 들어간다', () => {
    expect(stanceRangeFor(129)).toBeNull();
    const base = { cadence: 116, kneeSymmetry: 99, verticalOscillation: 3.3 };
    expect(computeGaitScore({ ...base, stancePct: 46 })).toBe(computeGaitScore({ ...base, stancePct: 60 }));
  });
});
