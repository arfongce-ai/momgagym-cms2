import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';
import { muscleById } from '../ai-measure/core/muscleAtlas';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';

const base = { angles: { ankle: { left: {}, right: {} } }, kneeFlexion: { left: {}, right: {} } };
const keys = Object.keys(R).filter((k) => /^GAIT_OBS[PT]_/.test(k));

describe('관찰 보행분석 5.5 골반·5.6 체간 참고 데이터 (p.168~179)', () => {
  it('섹션 수', () => {
    expect(R.GAIT_OBSP_DEF).toHaveLength(7);
    expect(R.GAIT_OBSP_ITEMS).toHaveLength(9);
    expect(R.GAIT_OBSP_ITEMS.map((g) => g.name.slice(0, 5))).toEqual(['5.5.1', '5.5.2', '5.5.3', '5.5.4', '5.5.5', '5.5.6', '5.5.7', '5.5.8', '5.5.9']);
    expect(R.GAIT_OBST_DEF).toHaveLength(4);
    expect(R.GAIT_OBST_ITEMS).toHaveLength(5);
    expect(R.GAIT_OBST_ITEMS.map((g) => g.name.slice(0, 5))).toEqual(['5.6.1', '5.6.2', '5.6.3', '5.6.4', '5.6.5']);
  });
  it('원문 핵심 수치·용어 보존', () => {
    const t = JSON.stringify([R.GAIT_OBSP_ITEMS, R.GAIT_OBSP_NOTES, R.GAIT_OBST_ITEMS]);
    expect(t).toContain('약 10° 전경');
    expect(t).toContain('5°를 넘는 회전');
    expect(t).toContain('MMT 3+ 미만');
    expect(t).toContain('뒤시엔느');
    expect(t).toContain('푸셔');
  });
  it('도감 번호 유효', () => {
    R.GAIT_OBSP_ATLAS.forEach((g) => g.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy()));
  });
  it('AI 표기 없음', () => {
    expect(/\bAI\b/.test(JSON.stringify(keys.map((k) => R[k])))).toBe(false);
  });
  it('카드에 두 섹션 존재', () => {
    const s = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(s).toContain('data-testid="gait-obs-pelvis"');
    expect(s).toContain('data-testid="gait-obs-trunk"');
    ['GAIT_OBSP_DEF', 'GAIT_OBSP_ITEMS', 'GAIT_OBST_DEF', 'GAIT_OBST_ITEMS', 'GAIT_OBST_NOTES'].forEach((n) => expect(s).toContain(n));
  });
});

describe('골반·체간 항목 평가 반영', () => {
  it('골반 낙하에 5.5.8~5.5.9 근거 추가', () => {
    const it = buildTextbookEvaluation({ ...base, pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 7, flagPct: 6 } }, 'back').items[0];
    const all = JSON.stringify(it);
    expect(all).toContain('MMT 3+ 미만');
    expect(all).toContain('뒤시엔느');
    expect(all).toContain('5.5.9');
    expect(all).toContain('5.5.8');
    expect(all).toContain('측만증');
  });
  it('체간 기울기에 5.6.1·5.6.2 원인 추가', () => {
    const it = buildTextbookEvaluation({ ...base, trunkLeanAssessment: { level: 'caution', avgDeg: 10, warnDeg: 8, flagDeg: 15 } }, 'side').items[0];
    const c = it.causes.join(' ');
    expect(c).toContain('5.6.1');
    expect(c).toContain('5.6.2');
    expect(it.atlas.every((n) => muscleById(n))).toBe(true);
  });
  it('미평가 안내에 5.5.1~5.5.7·5.6.3~5.6.5 명시', () => {
    const n = buildTextbookEvaluation({ ...base }, 'side').notEvaluated.join(' ');
    expect(n).toContain('5.5.1~5.5.7');
    expect(n).toContain('5.6.3~5.6.5');
  });
  it('AI 표기 없음', () => {
    const e = buildTextbookEvaluation({ ...base, pelvicDropAssessment: { level: 'risk', side: 'right', amplitudePct: 7, flagPct: 6 }, trunkLeanAssessment: { level: 'risk', avgDeg: 20, warnDeg: 8, flagDeg: 15 } }, 'back');
    expect(/\bAI\b/.test(JSON.stringify(e))).toBe(false);
  });
});
