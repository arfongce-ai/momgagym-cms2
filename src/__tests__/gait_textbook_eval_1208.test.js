import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import { muscleById } from '../ai-measure/core/muscleAtlas';

const base = { angles: { ankle: { left: {}, right: {} } }, kneeFlexion: { left: {}, right: {} } };

describe('교재 기반 직접 평가', () => {
  it('이상 없으면 항목 없음 + 단계별 미평가 안내', () => {
    const e = buildTextbookEvaluation({ ...base }, 'side');
    expect(e.items).toHaveLength(0);
    expect(e.summary).toContain('이상 소견이 없습니다');
    expect(e.notEvaluated[0]).toContain('단계별');
  });
  it('골반 낙하(후면)는 반대쪽 외전근으로 평가', () => {
    const e = buildTextbookEvaluation({ ...base, pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 7.2, flagPct: 6 } }, 'back');
    expect(e.items[0].key).toBe('tb_pelvic');
    expect(e.items[0].verdict).toContain('오른쪽');
    expect(e.items[0].verdict).toContain('외전근');
  });
  it('방향 전용 항목은 다른 촬영각에서 제외', () => {
    const m = { ...base, pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 7, flagPct: 6 }, trunkLeanAssessment: { level: 'risk', avgDeg: 20, flagDeg: 15 } };
    expect(buildTextbookEvaluation(m, 'side').items.map((i) => i.key)).toEqual(['tb_trunk']);
    expect(buildTextbookEvaluation(m, 'back').items.map((i) => i.key)).toEqual(['tb_pelvic']);
  });
  it('발목 ROM 좌우 차이는 작은 쪽 족관절 제한으로 평가', () => {
    const m = { ...base, angles: { ankle: { left: { rom: 20 }, right: { rom: 40 } } } };
    const e = buildTextbookEvaluation(m, 'side');
    const it = e.items.find((i) => i.key === 'tb_ankle_rom');
    expect(it.level).toBe('risk');
    expect(it.verdict).toContain('왼쪽');
    expect(it.check.join(' ')).toContain('p.137');
    expect(buildTextbookEvaluation(m, 'back').items).toHaveLength(0);
  });
  it('무릎 대칭 낮으면 굴곡 적은 쪽을 굴곡제한으로', () => {
    const m = { ...base, kneeSymmetry: 80, kneeFlexion: { left: { min: 100 }, right: { min: 60 } } };
    const it = buildTextbookEvaluation(m, 'side').items.find((i) => i.key === 'tb_knee_sym');
    expect(it.level).toBe('risk');
    expect(it.verdict).toContain('왼쪽');
    expect(it.title).toContain('굴곡제한');
  });
  it('정면 무릎 외반은 발 과도한 회내 확인으로 연결', () => {
    const m = { ...base, kneeAlignment: { key: 'genu_valgum', status: 'caution', flaggedFramePct: 12 } };
    const it = buildTextbookEvaluation(m, 'front').items[0];
    expect(it.key).toBe('tb_knee_align');
    expect(it.title).toContain('회내');
  });
  it('유의미가 먼저 정렬되고 도감 번호가 유효, AI 표기 없음', () => {
    const m = { ...base, kneeSymmetry: 88, pelvicDropAssessment: { level: 'risk', side: 'right', amplitudePct: 8, flagPct: 6 } };
    const e = buildTextbookEvaluation(m, 'back');
    expect(e.items[0].level).toBe('risk');
    e.items.forEach((i) => i.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy()));
    expect(/\bAI\b/.test(JSON.stringify(e))).toBe(false);
  });
  it('보행·스프린트 리포트에 카드 연결', () => {
    for (const f of ['GaitReportDashboard', 'SprintReportDashboard']) {
      const s = fs.readFileSync(`src/ai-measure/menus/${f}.jsx`, 'utf8');
      expect(s).toContain('<GaitTextbookEvalCard report={report}'); // 2026-12-08: memberId 도 함께 넘긴다(gait_link_review_1208.test.js)
    }
    expect(fs.readFileSync('src/ai-measure/menus/GaitTextbookEvalCard.jsx', 'utf8')).toContain('data-testid="gait-textbook-eval"');
  });
});
