import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';
import { muscleById } from '../ai-measure/core/muscleAtlas';

describe('Perry 7장 머리·체간·골반 참고', () => {
  it('시기 구간', () => {
    expect(R.GAIT_PERRY_TRUNK_PHASES.map((x) => x.gc)).toEqual(['0~2%', '2~12%', '12~31%', '31~50%', '50~62%', '62~87%', '87~100%']);
  });
  it('모든 근육의 도감 번호가 실제 존재', () => {
    for (const m of R.GAIT_PERRY_TRUNK_MUSCLES) {
      expect(m.atlas.length, m.name).toBeGreaterThan(0);
      for (const no of m.atlas) expect(muscleById(no), `${m.name}:${no}`).not.toBeNull();
    }
    expect(muscleById(42).name).toBe('척추기립근');
    expect(muscleById(44).name).toBe('복직근');
  });
  it('AI 표기 없음 + 카드 연결', () => {
    const txt = JSON.stringify([R.GAIT_PERRY_TRUNK_MOTION, R.GAIT_PERRY_TRUNK_PHASES, R.GAIT_PERRY_TRUNK_MUSCLES, R.GAIT_PERRY_TRUNK_NOTES]);
    expect(/\bAI\b/.test(txt)).toBe(false);
    const src = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(src).toContain('data-testid="gait-perry-trunk"');
  });
});
