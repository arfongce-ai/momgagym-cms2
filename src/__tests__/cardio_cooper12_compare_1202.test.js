import { describe, it, expect } from 'vitest';
import { cardioDerived, cardioChangeSummary, cardioGroupHistory } from '../ai-measure/core/cardioTest.js';

const mk = (date, { dist, avgHr = 150, hr60 = 120, drop60 = 25, first = 140, second = 160 } = {}) => {
  const t = []; const hr = [];
  for (let i = 0; i < 720; i += 1) { t.push(i); hr.push(i < 360 ? first : second); }
  return {
    kind: 'cardio_test', protocolId: 'field_cooper12', machineId: 'field', startedAt: `${date}T09:00:00.000Z`,
    result: { durationSec: 720, distanceM: dist, manualDistance: true, avgHr },
    recovery: { drop60, hr60, endHr: hr60 + drop60 }, estimates: { vo2max: { value: 40 } },
    series: { stepSec: 1, t, hr },
  };
};

describe('12분 달리기 비교 확장 (거리 외 지표)', () => {
  it('거리·시간으로 평균 속도·1km 페이스, 심박당 거리, 후반 심박 상승을 계산한다', () => {
    const d = cardioDerived(mk('2026-12-01', { dist: 2400 }));
    expect(d.kmh).toBe(12);
    expect(d.pace1kmSec).toBe(300);
    expect(d.mPerBeat).toBe(1.33); // 2400 / (150 × 12분)
    expect(d.hrDrift).toBe(20);
  });
  it('거리가 가정값(distanceAssumed)이면 심박당 거리는 계산하지 않는다', () => {
    const r = mk('2026-12-01', { dist: 2400 }); r.result.distanceAssumed = true;
    expect(cardioDerived(r).mPerBeat).toBeNull();
  });
  it('원본 심박이 짧으면 후반 심박 상승은 null', () => {
    const r = mk('2026-12-01', { dist: 2400 }); r.series = { t: [0, 1, 2], hr: [100, 101, 102] };
    expect(cardioDerived(r).hrDrift).toBeNull();
  });
  it('이전 대비 변화 요약에 거리 외 행이 들어간다', () => {
    const prev = mk('2026-11-20', { dist: 2300, avgHr: 160, hr60: 130, first: 145, second: 170 });
    const cur = mk('2026-12-01', { dist: 2450, avgHr: 150, hr60: 120, first: 142, second: 152 });
    const s = cardioChangeSummary(cur, prev);
    const labels = s.rows.map((r) => r.label);
    ['거리', '평균 속도', '1km 페이스', '심박당 이동거리', '후반 심박 상승(전반 대비)', '1분 뒤 심박', '평균 심박'].forEach((l) => expect(labels).toContain(l));
    expect(s.rows.find((r) => r.label === '평균 속도').direction).toBe('improved');
    expect(s.rows.find((r) => r.label === '1km 페이스').direction).toBe('improved');
    expect(s.rows.find((r) => r.label === '후반 심박 상승(전반 대비)').direction).toBe('improved');
  });
  it('추이 표 행에 속도·심박당 거리·후반 심박 값이 담긴다', () => {
    const cur = mk('2026-12-01', { dist: 2450 });
    const h = cardioGroupHistory(cur, [mk('2026-11-20', { dist: 2300 })]);
    expect(h.rows[0]).toMatchObject({ kmh: 11.5, hrDrift: 20 });
    expect(h.rows[0].mPerBeat).toBeGreaterThan(1);
  });
  it('시간이 고정되지 않은 테스트(2.4km)는 속도·페이스 행을 따로 만들지 않는다', () => {
    const base = (date, sec) => ({ kind: 'cardio_test', protocolId: 'curved_2400', machineId: 'treadmill', startedAt: `${date}T09:00:00Z`, result: { durationSec: sec, distanceM: 2400, distanceAssumed: true, avgHr: 160 }, recovery: {}, estimates: {} });
    const s = cardioChangeSummary(base('2026-12-01', 700), base('2026-11-01', 740));
    expect(s).not.toBeNull();
    expect(s.rows.map((r) => r.label)).not.toContain('평균 속도');
  });
});
