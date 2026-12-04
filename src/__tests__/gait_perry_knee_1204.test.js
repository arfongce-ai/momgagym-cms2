import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';
import { muscleById } from '../ai-measure/core/muscleAtlas';

describe('Perry 5장 무릎 참고', () => {
  it('8개 시기와 GC 구간', () => {
    expect(R.GAIT_PERRY_KNEE_PHASES.map((x) => x.gc)).toEqual(['0~2%', '2~12%', '12~31%', '31~50%', '50~62%', '62~75%', '75~87%', '87~100%']);
  });
  it('모든 근육의 도감 번호가 실제 존재', () => {
    for (const m of R.GAIT_PERRY_KNEE_MUSCLES) {
      expect(m.atlas.length, m.name).toBeGreaterThan(0);
      for (const no of m.atlas) expect(muscleById(no), `${m.name}:${no}`).not.toBeNull();
    }
    expect(muscleById(25).name).toBe('대퇴직근');
    expect(muscleById(33).name).toContain('햄스트링');
  });
  it('AI 표기 없음 + 카드 연결', () => {
    const txt = JSON.stringify([R.GAIT_PERRY_KNEE_MOTION, R.GAIT_PERRY_KNEE_PHASES, R.GAIT_PERRY_KNEE_MUSCLES, R.GAIT_PERRY_KNEE_NOTES]);
    expect(/\bAI\b/.test(txt)).toBe(false);
    const src = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(src).toContain('data-testid="gait-perry-knee"');
  });
});
