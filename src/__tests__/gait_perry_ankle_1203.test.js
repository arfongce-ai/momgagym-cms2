import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';

describe('Perry 4장 발목-발 참고', () => {
  it('8개 시기와 GC 구간', () => {
    expect(R.GAIT_PERRY_ANKLE_PHASES.map((x) => x.gc)).toEqual(['0~2%', '2~12%', '12~31%', '31~50%', '50~62%', '62~75%', '75~87%', '87~100%']);
  });
  it('표 4-1~4-4 값', () => {
    const t = Object.fromEntries(R.GAIT_PERRY_ANKLE_TABLES.map((x) => [x.id, x.rows]));
    expect(t['표 4-1'].find((r) => r.name === '앞정강근')).toMatchObject({ cm2: 13.5, arm: 4.2 });
    expect(t['표 4-2'].find((r) => r.name === '가자미근')).toMatchObject({ cm2: 84.1, arm: 5.2 });
    expect(t['표 4-3'].find((r) => r.name === '뒤정강근')).toMatchObject({ cm2: 16.9, arm: 3.4 });
    expect(t['표 4-4'].find((r) => r.name === '긴종아리근')).toMatchObject({ cm2: 13.9, arm: 3.1 });
    expect(R.GAIT_PERRY_ANKLE_ARCS).toHaveLength(4);
  });
  it('AI 표기 없음 + 카드 연결', () => {
    const txt = JSON.stringify([R.GAIT_PERRY_ANKLE_PHASES, R.GAIT_PERRY_ANKLE_TABLES, R.GAIT_PERRY_ANKLE_NOTES, R.GAIT_PERRY_ANKLE_JOINTS]);
    expect(/\bAI\b/.test(txt)).toBe(false);
    const src = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(src).toContain('data-testid="gait-perry-ankle"');
  });
});

import { muscleById } from '../ai-measure/core/muscleAtlas';
describe('Perry 4장 도감 연결', () => {
  it('모든 표 근육이 도감 번호에 연결되고 번호가 실제 존재', () => {
    for (const t of R.GAIT_PERRY_ANKLE_TABLES) for (const r of t.rows) {
      const no = R.GAIT_PERRY_ANKLE_ATLAS[r.name];
      expect(no, r.name).toBeTruthy();
      expect(muscleById(no), r.name).not.toBeNull();
    }
    expect(muscleById(R.GAIT_PERRY_ANKLE_ATLAS['가자미근']).name).toContain('가자미');
    expect(muscleById(R.GAIT_PERRY_ANKLE_ATLAS['앞정강근']).name).toBe('앞정강근');
  });
});
