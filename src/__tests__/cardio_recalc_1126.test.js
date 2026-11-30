import { describe, it, expect } from 'vitest';
import { createRecorder, recordTick, computeCardioResult, buildCardioRecord, recomputeCardioRecord } from '../ai-measure/core/cardioTest';

function astrandRecord(subject) {
  const rec = createRecorder();
  for (let s = 0; s <= 420; s += 1) recordTick(rec, s, { hr: 140, powerW: 92 });
  const computed = computeCardioResult({ protocolId: 'bike_astrand', machineId: 'bike', rec, workEndSec: 360, subject });
  return buildCardioRecord({ protocolId: 'bike_astrand', machineId: 'bike', startedAt: '2026-11-26T01:00:00Z', rec, computed });
}

describe('저장된 심폐 기록 VO2max 재계산', () => {
  it('체중 없이 저장된 Åstrand 기록은 체중을 채워 다시 계산하면 VO2max 가 생긴다', () => {
    const saved = astrandRecord({ age: 14, sex: 'female', weightKg: null });
    expect(saved.estimates.vo2max.value).toBeNull();
    const patch = recomputeCardioRecord(saved, { subject: { weightKg: 50 } });
    expect(patch.estimates.vo2max.value).toBeGreaterThan(20);
    expect(patch.subject.weightKg).toBe(50);
    expect(patch.subject.sex).toBe('female');
    expect(patch.recalculatedAt).toBeTruthy();
  });
  it('원본 series·RPE 는 patch 에 들어가지 않는다(덮어쓰지 않음)', () => {
    const saved = astrandRecord({ age: 14, sex: 'female', weightKg: null });
    const patch = recomputeCardioRecord(saved, { subject: { weightKg: 50 } });
    expect(patch.series).toBeUndefined();
    expect(patch.rpe).toBeUndefined();
  });
  it('원본 기록(series)이 없으면 null', () => {
    expect(recomputeCardioRecord({ kind: 'cardio_test', result: { durationSec: 360 } })).toBeNull();
    expect(recomputeCardioRecord(null)).toBeNull();
  });
});

import { cardioPaceRecommendation } from '../ai-measure/core/cardioTest';
describe('평균 속도·페이스·다음 목표 (2026-11-30)', () => {
  it('커브드 2.4km 14분: 평균 속도·페이스와 2% 단축 목표', () => {
    const r = cardioPaceRecommendation({ protocolId: 'curved_2400', machineId: 'treadmill', result: { distanceM: 2400, durationSec: 840 } });
    expect(r.avg.kmh).toBe(10.3);
    expect(r.avg.pace).toBe('5:50');
    expect(r.next.kind).toBe('time');
    expect(r.next.timeSec).toBe(823);
  });
  it('12분 달리기: 거리 2% 증가 목표', () => {
    const r = cardioPaceRecommendation({ protocolId: 'curved_12min', machineId: 'treadmill', result: { distanceM: 2100, durationSec: 720 } });
    expect(r.next.kind).toBe('distance');
    expect(r.next.distanceM).toBe(2140);
  });
  it('로잉은 /500m 페이스, 최대하 테스트는 다음 목표 없음, 거리 없으면 null', () => {
    const r = cardioPaceRecommendation({ protocolId: 'rower_2000', machineId: 'rower', result: { distanceM: 2000, durationSec: 480 } });
    expect(r.avg.paceUnit).toBe('/500m');
    expect(r.avg.pace).toBe('2:00');
    expect(cardioPaceRecommendation({ protocolId: 'field_rockport', machineId: 'field', result: { distanceM: 1609, durationSec: 900 } }).next).toBeNull();
    expect(cardioPaceRecommendation({ protocolId: 'curved_2400', result: { durationSec: 840 } })).toBeNull();
  });
});
