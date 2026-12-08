import { describe, it, expect } from 'vitest';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import { GAIT_PERRYFIG, GAIT_PERRYFIG_CH3, GAIT_PERRYFIG_MISSING } from '../ai-measure/core/gaitTextbookRef';

const base = { angles: { ankle: { left: { rom: 20 }, right: { rom: 10 } } }, kneeFlexion: { left: { min: 120 }, right: { min: 100 } }, kneeSymmetry: 80 };
const txt = (it) => [...it.causes, ...it.effects, ...it.check, it.ref].join('\n');

describe('Perry 그림·3장 내용을 기존 평가 항목에 반영', () => {
  it('골반: 뒤꿈치 들기 부족 → 동측 골반 하강(p.42), 입각 0~30% 확인', () => {
    const e = buildTextbookEvaluation({ ...base, pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 8, warnPct: 3, flagPct: 6 } }, 'back');
    const t = txt(e.items.find((i) => i.key === 'tb_pelvic'));
    expect(t).toContain('뒤꿈치');
    expect(t).toContain('Perry 3장 p.42');
    expect(t).toContain('0~30%');
  });
  it('발목: 약 40~43% 활동 정점·약 10° 배굴(p.75), 탄성 반동(p.77)', () => {
    const e = buildTextbookEvaluation(base, 'side');
    const t = txt(e.items.find((i) => i.key === 'tb_ankle_rom'));
    expect(t).toContain('40~43%');
    expect(t).toContain('Perry 그림 4-23');
    expect(t).toContain('Perry 4장 p.75~77');
  });
  it('무릎: 유각기 최대 약 60°(p.86), 양쪽 모두 낮으면 측정 오차도 의심', () => {
    const e = buildTextbookEvaluation(base, 'side');
    const t = txt(e.items.find((i) => i.key === 'tb_knee_sym'));
    expect(t).toContain('약 60°');
    expect(t).toContain('추적 오차');
    expect(t).toContain('Perry 5장 p.86');
  });
  it('보폭: 굴곡근 정점(p.109)·밀기 54%(p.63)', () => {
    const e = buildTextbookEvaluation({ ...base, strideLengthAssessment: { level: 'risk', shorterSide: 'left', asymmetryPct: 20, flagPct: 15 } }, 'side');
    const t = txt(e.items.find((i) => i.key === 'tb_stride'));
    expect(t).toContain('p.109');
    expect(t).toContain('54%');
  });
  it('체간: 넙다리 신전 20° = 엉덩관절 약 10° + 골반 전방경사 3~7°(p.104~105)', () => {
    const e = buildTextbookEvaluation({ ...base, trunkLeanAssessment: { level: 'risk', avgDeg: 20, flagDeg: 18 } }, 'side');
    const t = txt(e.items.find((i) => i.key === 'tb_trunk'));
    expect(t).toContain('3~7°');
    expect(t).toContain('Perry 6장 p.104~105');
  });
  it('발 방향: toe-out 정상 약 7°/5°(p.28)는 바깥 향함에만', () => {
    const mk = (direction) => buildTextbookEvaluation({ ...base, toeAngleAssessment: { level: 'caution', side: 'left', direction, leftPct: 12, rightPct: 0, flagPct: 10 } }, 'back').items.find((i) => i.key === 'tb_toe_rotation');
    expect(txt(mk('out'))).toContain('약 7°');
    expect(txt(mk('in'))).not.toContain('약 7°');
  });
});

describe('옮겨 적은 그림 자료(화면에는 쓰지 않음)', () => {
  it('4장 5쪽·5장 5쪽·6장 7쪽·3장 5쪽', () => {
    expect(GAIT_PERRYFIG.ankle).toHaveLength(5);
    expect(GAIT_PERRYFIG.knee).toHaveLength(5);
    expect(GAIT_PERRYFIG.hip).toHaveLength(7);
    expect(GAIT_PERRYFIG_CH3.map((f) => f.page)).toEqual(['27', '28', '42', '43', '44']);
  });
  it('모든 그림에 인쇄값(printed)이 있고 눈대중(rough)은 따로 둔다', () => {
    [...GAIT_PERRYFIG.ankle, ...GAIT_PERRYFIG.knee, ...GAIT_PERRYFIG.hip, ...GAIT_PERRYFIG_CH3].forEach((f) => {
      expect(f.printed.length).toBeGreaterThan(0);
      expect(f.fig && f.page && f.title).toBeTruthy();
    });
    expect(GAIT_PERRYFIG.hip[0].rough[0]).toContain('약');
  });
  it('7장 체간 사진 누락을 명시', () => {
    expect(GAIT_PERRYFIG_MISSING).toContain('7장');
  });
  it('AI 표기가 없다', () => {
    expect(/\bAI\b/.test(JSON.stringify([GAIT_PERRYFIG, GAIT_PERRYFIG_CH3]))).toBe(false);
  });
});
