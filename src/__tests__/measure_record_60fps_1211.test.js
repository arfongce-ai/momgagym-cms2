// [2026-12-11] AI분석 3~8번 실시간 촬영·녹화 60fps 고정 회귀 테스트
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MEASURE_RECORD_FPS,
  createFrameGate,
  measureRecordBitrate,
  measureRecorderOptions,
} from '../ai-measure/core/recordSink';

const menu = (f) => fs.readFileSync(path.resolve(__dirname, '../ai-measure/menus', f), 'utf8');

// 3 ROM · 4 보행러닝 · 5 스프린터 · 6/7 점프·멀리뛰기 · 8 바벨(VBT·1RM)
const LIVE_FILES = [
  'RomMeasure.jsx',
  'GaitRunningAnalysis.jsx',
  'SprintLiveAnalysis.jsx',
  'JumpPrecisionAnalysis.jsx',
  'VbtMeasure.jsx',
  'OneRMEstimate.jsx',
];

describe('측정 녹화 60fps 헬퍼', () => {
  it('녹화 fps 는 60', () => {
    expect(MEASURE_RECORD_FPS).toBe(60);
  });

  it('120Hz 화면에서는 초당 60장만 그린다', () => {
    const gate = createFrameGate(60);
    let drawn = 0;
    for (let i = 0; i < 120; i += 1) if (gate(i * (1000 / 120))) drawn += 1;
    expect(drawn).toBe(60);
  });

  it('60Hz 화면의 프레임 간격 흔들림에도 30fps 로 떨어지지 않는다', () => {
    const gate = createFrameGate(60);
    let t = 0; let drawn = 0;
    for (let i = 0; i < 60; i += 1) {
      t += i % 2 ? 15.2 : 18.1; // 평균 16.65ms
      if (gate(t)) drawn += 1;
    }
    expect(drawn).toBe(60);
  });

  it('비트레이트는 4~12Mbps 범위, mime 이 없으면 mimeType 을 넣지 않는다', () => {
    expect(measureRecordBitrate(1080, 1440)).toBeGreaterThanOrEqual(4_000_000);
    expect(measureRecordBitrate(1080, 1440)).toBeLessThanOrEqual(12_000_000);
    expect(measureRecordBitrate(10, 10)).toBe(4_000_000);
    expect(measureRecorderOptions('', 1280, 720)).not.toHaveProperty('mimeType');
    expect(measureRecorderOptions('video/mp4', 1280, 720).mimeType).toBe('video/mp4');
  });
});

describe('3~8번 실시간 녹화가 60fps 로 고정됐는지', () => {
  for (const f of LIVE_FILES) {
    it(f, () => {
      const src = menu(f);
      expect(src).not.toMatch(/captureStream\(30\)/);
      expect(src).not.toMatch(/RECORD_FPS = 30/);
      expect(src).toMatch(/captureStream\((MEASURE_RECORD_FPS|RECORD_FPS)\)/);
      expect(src).toMatch(/createFrameGate\(MEASURE_RECORD_FPS\)/);
      expect(src).toMatch(/measureRecorderOptions\(/);
      // 카메라도 60fps 로 요청
      expect(src).toMatch(/preferFps: 60/);
    });
  }
});
