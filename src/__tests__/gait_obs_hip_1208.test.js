import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';
import { muscleById } from '../ai-measure/core/muscleAtlas';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';

const base = { angles: { ankle: { left: {}, right: {} } }, kneeFlexion: { left: {}, right: {} } };
const hipKeys = Object.keys(R).filter((k) => k.startsWith('GAIT_OBSH_'));
const countItems = (arr) => arr.reduce((n, g) => n + g.items.length, 0);

describe('관찰 보행분석 5.4 고관절·5.5 골반 시작 참고 데이터 (p.157~167)', () => {
  it('섹션별 데이터 수', () => {
    expect(R.GAIT_OBSH_LIMIT).toHaveLength(5);
    expect(countItems(R.GAIT_OBSH_LIMIT)).toBe(2 + 3 + 9 + 4 + 8);
    expect(R.GAIT_OBSH_EXCESS).toHaveLength(6);
    expect(R.GAIT_OBSH_RETURN).toHaveLength(3);
    expect(R.GAIT_OBSH_IROT).toHaveLength(2);
    expect(R.GAIT_OBSH_EROT).toHaveLength(4);
    expect(R.GAIT_OBSH_ADDUCT).toHaveLength(3);
    expect(R.GAIT_OBSH_ABDUCT).toHaveLength(2);
    expect(R.GAIT_OBSH_PELVIS_PRE).toHaveLength(3);
  });
  it('p.157 정의 미완 문구가 사라지고 되돌림 정의가 완성됨', () => {
    const t = R.GAIT_OBSK_HIP_PRE.join(' ');
    expect(t).not.toContain('아직 받지 못했습니다');
    expect(t).toContain('직후에 일어나는 후퇴하는 움직임');
    expect(R.GAIT_OBSK_UNREAD).not.toContain('p.158 이후는 아직');
  });
  it('교재 수치는 원문 그대로(15° · 40° · 5°)', () => {
    const t = JSON.stringify([R.GAIT_OBSH_LIMIT, R.GAIT_OBSH_LIMIT_NOTES, R.GAIT_OBSH_ROT_NOTES]);
    expect(t).toContain('40°');
    expect(t).toContain('15°');
    expect(t).toContain('5° 이내');
  });
  it('도감 번호 유효', () => {
    R.GAIT_OBSH_ATLAS.forEach((g) => g.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy()));
  });
  it('AI 표기 없음', () => {
    expect(/\bAI\b/.test(JSON.stringify(hipKeys.map((k) => R[k])))).toBe(false);
  });
  it('카드에 섹션 존재', () => {
    const s = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(s).toContain('data-testid="gait-obs-hip"');
    ['GAIT_OBSH_LIMIT', 'GAIT_OBSH_EXCESS', 'GAIT_OBSH_RETURN', 'GAIT_OBSH_IROT', 'GAIT_OBSH_EROT', 'GAIT_OBSH_ADDUCT', 'GAIT_OBSH_ABDUCT', 'GAIT_OBSH_PELVIS_PRE'].forEach((n) => expect(s).toContain(n));
  });
});

describe('고관절 항목 평가 반영', () => {
  it('가위걸음·교차 → 과도한 고관절 내전 (후면)', () => {
    const e = buildTextbookEvaluation({ ...base, scissoringAssessment: { level: 'risk', crossedPct: 30, flagPct: 20 }, crossoverAssessment: { level: 'caution', crossedPct: 12, flagPct: 20 } }, 'back');
    const it = e.items.find((i) => i.key === 'tb_adduction');
    expect(it.level).toBe('risk');
    expect(it.verdict).toContain('과도한 고관절 내전');
    expect(it.check.join(' ')).toContain('거짓내전');
    it.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy());
  });
  it('측면 촬영에서는 내전·외전·발 방향 항목 제외', () => {
    const e = buildTextbookEvaluation({ ...base, scissoringAssessment: { level: 'risk', crossedPct: 30, flagPct: 20 }, stepWidthAssessment: { level: 'risk', widthPct: 60, flagPct: 50 }, toeAngleAssessment: { level: 'risk', direction: 'in', side: 'left', leftPct: -20, rightPct: 0, flagPct: 15 } }, 'side');
    expect(e.items).toHaveLength(0);
  });
  it('보행 폭 넓음 → 과도한 고관절 외전 소견', () => {
    const e = buildTextbookEvaluation({ ...base, stepWidthAssessment: { level: 'caution', widthPct: 40, flagPct: 50 } }, 'front');
    expect(e.items[0].key).toBe('tb_abduction');
    expect(e.items[0].level).toBe('caution');
  });
  it('발 방향 → 내회전/외회전, 정상 회전 5° 이내 근거 포함', () => {
    const inn = buildTextbookEvaluation({ ...base, toeAngleAssessment: { level: 'risk', direction: 'in', side: 'left', leftPct: -20, rightPct: 0, flagPct: 15 } }, 'back').items[0];
    expect(inn.key).toBe('tb_toe_rotation');
    expect(inn.title).toContain('왼쪽');
    expect(inn.title).toContain('내회전');
    expect(inn.verdict).toContain('5° 이내');
    const out = buildTextbookEvaluation({ ...base, toeAngleAssessment: { level: 'caution', direction: 'out', side: 'right', leftPct: 0, rightPct: 18, flagPct: 25 } }, 'back').items[0];
    expect(out.title).toContain('외회전');
    expect(out.title).toContain('오른쪽');
  });
  it('골반 낙하에 5.4.6 근거(MMT·30분 걷기·반대측 처짐) 추가', () => {
    const it = buildTextbookEvaluation({ ...base, pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 7, flagPct: 6 } }, 'back').items[0];
    expect(it.check.join(' ')).toContain('30분');
    expect(it.check.join(' ')).toContain('MMT 3 이하');
    expect(it.causes.join(' ')).toContain('5.4.6');
  });
  it('보폭 비대칭에 굴곡제한·되돌림 원인 추가', () => {
    const it = buildTextbookEvaluation({ ...base, strideLengthAssessment: { level: 'risk', asymmetryPct: 25, flagPct: 20, shorterSide: 'left' } }, 'side').items[0];
    expect(it.causes.join(' ')).toContain('5.4.1');
    expect(it.causes.join(' ')).toContain('5.4.3');
  });
  it('평가하지 못한 항목 안내에 고관절·골반 5.5 명시', () => {
    const e = buildTextbookEvaluation({ ...base }, 'back');
    expect(e.notEvaluated.join(' ')).toContain('5.4.1~5.4.5');
    expect(e.notEvaluated.join(' ')).toContain('5.5');
  });
  it('새 항목에 AI 표기 없음', () => {
    const e = buildTextbookEvaluation({ ...base, scissoringAssessment: { level: 'risk', crossedPct: 30, flagPct: 20 }, stepWidthAssessment: { level: 'risk', widthPct: 60, flagPct: 50 }, toeAngleAssessment: { level: 'risk', direction: 'out', side: 'left', leftPct: 30, rightPct: 0, flagPct: 25 } }, 'back');
    expect(/\bAI\b/.test(JSON.stringify(e))).toBe(false);
  });
});
