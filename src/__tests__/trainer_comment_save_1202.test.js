import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(p, 'utf8');

describe('보행·점프 트레이너 코멘트 저장 (2026-12-02)', () => {
  it('보행: onComment 가 없어도 gait_reports 에 trainerComment 로 저장하고 버튼이 비활성이 아니다', () => {
    const s = read('src/ai-measure/menus/GaitReportDashboard.jsx');
    expect(s).toContain("aiStore.updateGaitReport(resolvedMember.id, report.id, { trainerComment: comment })");
    expect(s).toContain('disabled={!canSaveComment}');
    expect(s).not.toContain("disabled={typeof onComment !== 'function'}");
  });
  it('점프: 코멘트 칸이 onComment 없이도 보이고 같은 곳에 저장한다', () => {
    const s = read('src/ai-measure/menus/JumpReportDashboard.jsx');
    expect(s).toContain('{canSaveComment && (');
    expect(s).toContain("aiStore.updateGaitReport(resolvedMember.id, report.id, { trainerComment: comment })");
  });
  it('코멘트 저장은 분석 수정으로 취급하지 않는다(analysisUpdatedAt 미변경)', () => {
    const d = read('src/demoData.js');
    const i = d.indexOf('updateGaitReport: async');
    expect(d.slice(i, i + 400)).toContain("key !== 'trainerComment'");
  });
});
