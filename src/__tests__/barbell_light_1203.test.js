// 바벨 리프팅(8번) 경량 모드 연결 확인 — 소스 문자열 검사(다른 측정 화면은 건드리지 않았는지 포함)
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

describe('바벨 리프팅 경량 모드 [2026-12-03]', () => {
  it('VBT·1RM 은 lite 모델 + 720p 카메라 + 작은 녹화 캔버스를 쓴다', () => {
    for (const f of ['ai-measure/menus/VbtMeasure.jsx', 'ai-measure/menus/OneRMEstimate.jsx']) {
      const s = read(f);
      expect(s).toMatch(/modelTier: BARBELL_MODEL_TIER, light: true/);
      expect(s).toMatch(/outputSize\(aspectRef\.current, true\)/);
    }
    expect(read('ai-measure/core/barbellLight.js')).toMatch(/BARBELL_MODEL_TIER = 'lite'/);
  });

  it('light 카메라 후보는 1280×720 부터 시작하고 1920 을 요청하지 않는다', () => {
    const s = read('ai-measure/core/cameraSelect.js');
    const fn = s.slice(s.indexOf('function baseVideoConstraints'), s.indexOf('export function readStreamFps'));
    const lightPart = fn.slice(fn.indexOf('light ? ['), fn.indexOf(') : ['));
    expect(lightPart).toMatch(/hd\(\)/);
    expect(lightPart).not.toMatch(/1920/);
  });

  it('다른 측정 화면은 경량 옵션을 쓰지 않는다', () => {
    for (const f of ['ai-measure/menus/RomMeasure.jsx', 'ai-measure/menus/SquatLiveAnalysis.jsx', 'ai-measure/menus/GaitRunningAnalysis.jsx', 'ai-measure/menus/LiftingMeasure.jsx']) {
      expect(read(f)).not.toMatch(/light: true|BARBELL_MODEL_TIER/);
    }
  });
});
