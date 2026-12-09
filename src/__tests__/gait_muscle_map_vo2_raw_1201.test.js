import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { atlasByItem, muscleById } from '../ai-measure/core/muscleAtlas';
import { gaitMuscleItems } from '../ai-measure/menus/GaitReportDashboard.jsx';

describe('보행 근육 경향 해부도', () => {
  it('골반 드롭 주의 → 중둔근(19) 강화 쪽으로 연결', () => {
    const g = atlasByItem([{ key: 'pelvicDrop', label: '골반 들어짐', value: 4.8, unit: '%', level: 'caution' }]);
    expect(g).toHaveLength(1);
    expect(g[0].weak).toEqual([19]);
    expect(g[0].tight).toEqual([]);
    expect(muscleById(19).name).toContain('중둔근');
  });
  it('정상·기준 없음 항목은 연결하지 않는다', () => {
    expect(atlasByItem([{ key: 'pelvicDrop', level: 'normal' }, { key: 'stancePct', level: 'caution' }])).toEqual([]);
  });
  it('gaitMuscleItems: 주의·위험만, 데이터 없으면 빈 배열', () => {
    expect(gaitMuscleItems(null)).toEqual([]);
    const items = gaitMuscleItems({ kind: 'gait', orientation: 'back', metrics: { cadence: 116, pelvicDropAbs: 4.8, kneeSymmetry: 99, verticalOscillation: 6 } });
    items.forEach((x) => expect(['risk', 'caution']).toContain(x.level));
  });
});
describe('VO2 저장 기록 열람', () => {
  it('심폐 전용 리포트가 있으면 원본 숫자 표를 같이 그리지 않는다', () => {
    const src = fs.readFileSync('src/pages/Report.jsx', 'utf-8');
    expect(src).toMatch(/!hasDedicatedSessionReport\(sessionViewer\.session\)[\s\S]{0,1200}<SessionShareReport/);
    expect(src).not.toContain('<SessionDataSheet');
  });
});
