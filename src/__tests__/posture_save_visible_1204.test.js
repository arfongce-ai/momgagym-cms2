import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('자세 측정 저장 확인 팝업·저장 상태 표시 (2026-12-04)', () => {
  it('허브: 품질 계산이 실패해도 저장 확인 팝업은 띄운다', () => {
    const src = read('ai-measure/AiMeasureHub.jsx');
    const i = src.indexOf('const askSaveConfirm');
    const block = src.slice(i, src.indexOf('const answerSavePrompt'));
    expect(block).toMatch(/try \{ q = currentQuality\(\); \} catch/);
    expect(block).toMatch(/setSavePrompt\(true\)/);
    expect(block).not.toMatch(/setSaveQuality\(currentQuality\(\)\)/);
  });
  it('자세 측정: 저장 중(saving) 상태를 화면에 문구로 보여준다', () => {
    const src = read('ai-measure/menus/PostureMeasure.jsx');
    expect(src).toMatch(/saveState === 'saving'[\s\S]{0,200}posture-saving/);
  });
});
