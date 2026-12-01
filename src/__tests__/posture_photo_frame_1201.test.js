import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { fitInFrame } from '../ai-measure/menus/PhotoFrame.jsx';

describe('자세 리포트 사진 고정 틀 1201', () => {
  it('사진 비율이 칸보다 넓으면 위아래 여백, 좁으면 좌우 여백으로 가운데 정렬', () => {
    const wide = fitInFrame(1.5, 0.75);
    expect(wide.width).toBe(100); expect(wide.height).toBeCloseTo(50, 5); expect(wide.top).toBeCloseTo(25, 5);
    const tall = fitInFrame(0.5625, 0.75);
    expect(tall.height).toBe(100); expect(tall.width).toBeCloseTo(75, 5); expect(tall.left).toBeCloseTo(12.5, 5);
    expect(fitInFrame(0.75, 0.75)).toEqual({ left: 0, top: 0, width: 100, height: 100 });
    expect(fitInFrame(null, 0.75).width).toBe(100);
  });
  it('스켈레톤 시트·Before&After 가 사진과 뼈대를 같은 박스에 그린다', () => {
    const sheet = fs.readFileSync('src/ai-measure/menus/PostureResultSheet.jsx', 'utf8');
    expect(sheet).toContain('<PhotoFrame');
    expect(sheet).not.toMatch(/<image href=\{photoUrl\}/); // 뼈대 크기로 확대해 칸 밖으로 넘치던 방식 제거
    const rep = fs.readFileSync('src/ai-measure/menus/PostureReport.jsx', 'utf8');
    expect(rep).toContain('<PhotoFrame');
    expect(rep).toContain('나란히');
    expect(rep).toContain('겹쳐보기');
    expect(rep).not.toContain('absolute inset-0 h-full w-full object-contain opacity-25');
  });
});
