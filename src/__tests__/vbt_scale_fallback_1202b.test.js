// [2026-12-02] 손목 없는 슬리브 튐 방지, 60→30fps 폴백, 선 키 비율·신뢰도
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createSleeveAnchor } from '../ai-measure/core/barTrail';
import { uprightHeightRatio, bodyHeightScale, resolveDistanceScale, scaleConfidence, NOSE_ANKLE_FRACTION } from '../ai-measure/core/calibration';

describe('손목 없는 슬리브 순간이동 차단', () => {
  it('직전 위치에서 크게 튄 점은 버리고 직전 위치 유지', () => {
    const a = createSleeveAnchor();
    a.resolve({ sleeve: { x: 0.5, y: 0.5 }, active: true, wrist: null });
    const r = a.resolve({ sleeve: { x: 0.5, y: 0.05 }, active: true, wrist: null });
    expect(r.rejected).toBe(true);
    expect(r.y).toBeCloseTo(0.5, 5);
  });
  it('정상 이동은 통과, 오래 지속되면 받아들임', () => {
    const a = createSleeveAnchor();
    a.resolve({ sleeve: { x: 0.5, y: 0.5 }, active: true, wrist: null });
    expect(a.resolve({ sleeve: { x: 0.5, y: 0.45 }, active: true, wrist: null }).source).toBe('sleeve');
    let r;
    for (let i = 0; i < 14; i++) r = a.resolve({ sleeve: { x: 0.9, y: 0.1 }, active: true, wrist: null });
    expect(r.source).toBe('sleeve');
  });
});

describe('60→30fps 단계 폴백', () => {
  const src = fs.readFileSync(new URL('../ai-measure/core/cameraSelect.js', import.meta.url), 'utf8');
  it('min 하드 제약 → ideal → 30fps 순', () => {
    expect(src).toMatch(/min: Math\.round\(preferFps \* 0\.83\)/);
    expect(src).toMatch(/\{ min: 24, ideal: 30 \}/);
  });
});

describe('선 키 비율·신뢰도', () => {
  it('앉은 구간이 섞여도 서 있는 값(상위 분위수) 사용', () => {
    const s = [...Array(40).fill(0.6), ...Array(20).fill(0.4)];
    expect(uprightHeightRatio(s)).toBeCloseTo(0.6, 5);
  });
  it('코~발목 비율 보정: 175cm → 155.75cm 기준', () => {
    expect(bodyHeightScale(0.5, 175, NOSE_ANKLE_FRACTION).cmPerRatio).toBeCloseTo(311.5, 1);
    expect(bodyHeightScale(0.5, 175).cmPerRatio).toBeCloseTo(350, 1);
  });
  it('기준물 > 키 환산, 일치하면 가산·크게 다르면 감점', () => {
    const ref = { source: 'reference', cmPerRatio: 300, referenceRatio: 0.2, isCalibrated: true };
    const body = { cmPerRatio: 310 };
    const ok = scaleConfidence({ scale: ref, referenceScale: ref, bodyScale: body, ratioSamples: [] });
    const bad = scaleConfidence({ scale: ref, referenceScale: ref, bodyScale: { cmPerRatio: 450 }, ratioSamples: [] });
    expect(ok.pct).toBeGreaterThan(bad.pct);
    expect(ok.level).toBe('high');
  });
  it('키 환산은 표본이 충분·안정적일수록 높음, 기준 없으면 0', () => {
    const scale = resolveDistanceScale({ personHeightRatio: 0.6, heightCm: 175, heightFraction: NOSE_ANKLE_FRACTION });
    const many = scaleConfidence({ scale, ratioSamples: Array(80).fill(0.6) });
    const few = scaleConfidence({ scale, ratioSamples: [0.6, 0.6] });
    expect(many.pct).toBeGreaterThan(few.pct);
    expect(scaleConfidence({ scale: resolveDistanceScale({}) }).pct).toBe(0);
  });
});
