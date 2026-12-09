import { describe, it, expect } from 'vitest';
import {
  GAIT_PERRYHIPDEV_SRC, GAIT_PERRYHIPDEV_INTRO, GAIT_PERRYHIPDEV_ITEMS, GAIT_PERRYHIPDEV_MECH,
  GAIT_PERRYHIPDEV_FLAGS, GAIT_PERRYHIPDEV_UNREAD,
} from '../ai-measure/core/gaitTextbookRef';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import { GaitPhaseTracker, PHASE_TUNING, PHASE_REF_END } from '../ai-measure/core/gaitPhases';
import { phaseEvidenceFor, buildPhaseItems, phaseChangeRows } from '../ai-measure/core/gaitPhaseEval';
import { makeWalk, win } from './helpers/syntheticWalk';

const txt = (it) => JSON.stringify(it);
const find = (e, k) => e.items.find((i) => i.key === k);
const mech = (k) => GAIT_PERRYHIPDEV_MECH.find((x) => x.key.includes(k)).text;
const item = (n) => GAIT_PERRYHIPDEV_ITEMS.find((i) => i.name.startsWith(n));
const analyze = (opts = {}, sum = { orientation: 'side' }) => {
  const tr = new GaitPhaseTracker();
  makeWalk(opts).forEach((f) => tr.push(f.lm, f.t));
  return tr.summary(sum);
};
const keys = (r) => r.candidates.map((c) => `${c.side}:${c.key}`);

describe('Perry 13장 엉덩관절 보행의 편위 상수(사진 11장 대조)', () => {
  it('출처·도입·7개 편위', () => {
    expect(GAIT_PERRYHIPDEV_SRC).toContain('p.239~258');
    expect(GAIT_PERRYHIPDEV_INTRO).toHaveLength(4);
    expect(GAIT_PERRYHIPDEV_ITEMS.map((i) => i.name)).toEqual([
      '과도한 굴곡', '제한된 굴곡', '이전으로 후퇴(Past Retract)', '과도한 내전', '과도한 외전', '과도한 외회전', '과도한 내회전',
    ]);
    expect(GAIT_PERRYHIPDEV_ITEMS.map((i) => i.page)).toEqual([
      'p.240~246', 'p.246~249', 'p.248~250', 'p.250~253', 'p.253~255', 'p.256~257', 'p.257~258',
    ]);
  });
  it('편위별 주기·원인 개수', () => {
    expect(item('과도한 굴곡').phases).toBe('초기접지기, 부하반응기, 중간입각기, 말기입각기, 중간유각기');
    expect(item('과도한 굴곡').causes).toHaveLength(5);
    expect(item('제한된 굴곡').phases).toContain('초기유각기');
    expect(item('제한된 굴곡').causes).toHaveLength(6);
    expect(item('이전으로 후퇴').phases).toBe('말기유각기');
    expect(item('이전으로 후퇴').causes).toEqual(['넙다리네갈래근(대퇴사두근) 약증', '공동작용(패턴) 움직임', '발목관절 또는 무릎관절에 고유수용감각 손상']);
    expect(item('과도한 내전').causes).toHaveLength(4);
    expect(item('과도한 외전').causes).toHaveLength(5);
    expect(item('과도한 외회전').causes).toHaveLength(5);
    expect(item('과도한 내회전').causes).toHaveLength(3);
  });
  it('본문 수치를 사진과 대조한 값으로 담는다', () => {
    expect(mech('체중수용기 과도한 굴곡')).toContain('>30°');
    expect(mech('굴곡 구축 15°')).toContain('15°');
    expect(mech('유각기 고정된 굴곡')).toMatch(/35°.*25°.*10°/);
    expect(mech('수의적 굴곡')).toContain('30°');
    expect(mech('제한된 굴곡 영향')).toMatch(/20° 굴곡.*15°.*25°/);
    expect(mech('굴곡근 약증')).toContain('2+');
    expect(mech('외전근 약증')).toContain('3+');
    expect(mech('통증과 굴곡 자세')).toContain('30°~60°');
    expect(mech('관절고정술(굴곡 자세)')).toMatch(/15°에서 30°.*30°에서 60°/);
    expect(mech('횡단면 회전 개요')).toMatch(/5° 호.*10°/);
    expect(mech('엉덩관절 굴곡근 경직')).toContain('40°');
    expect(mech('내회전: 넙다리네갈래근')).toContain('이것은 무릎관절에서 과신전을 할 수 없을 때');
    expect(mech('가성 내전 원인')).toContain('경직성 슬곡근의 뇌성마비 환자');
    expect(mech('내회전 관찰')).toContain('해부학적 기시점');
    expect(mech('관절고정술(굴곡 자세)')).toContain('전만성 스트레스가 최소화');
  });
  it('flag 는 불명확한 곳만, 확인 못 함 표기 + unread', () => {
    const f = GAIT_PERRYHIPDEV_FLAGS.join('\n');
    expect(GAIT_PERRYHIPDEV_FLAGS.length).toBeGreaterThanOrEqual(5);
    GAIT_PERRYHIPDEV_FLAGS.forEach((x) => expect(x).toContain('확인 못 함'));
    expect(f).toContain('제한된 굴곡');
    expect(f).toContain('외전근');
    expect(GAIT_PERRYHIPDEV_UNREAD).toContain('읽지 않았습니다');
    expect(GAIT_PERRYHIPDEV_UNREAD).toContain('체간과 골반');
  });
  it('웹 대조로 우세한 쪽을 반영: 제한된 굴곡=굴곡 부족, 내전 원인=외전근 약증, 중간유각기 25°', () => {
    expect(item('제한된 굴곡').def).toContain('더 작은');
    expect(item('과도한 내전').causes[0]).toBe('반대측 골반이 떨어지는 외전근의 약증');
    const f = GAIT_PERRYHIPDEV_FLAGS.join('\n');
    expect(f).toContain('2026-12-09 웹 대조');
    expect(f).toContain('앱은 외전근 약증으로 읽습니다');
    expect(f).toContain('앱은 9장 표값(25°/20°)');
    expect(PHASE_REF_END.msw.hip).toBe(25);
    expect(PHASE_REF_END.tsw.hip).toBe(20);
  });
  it('AI 표기 없음', () => {
    const all = JSON.stringify([GAIT_PERRYHIPDEV_INTRO, GAIT_PERRYHIPDEV_ITEMS, GAIT_PERRYHIPDEV_MECH, GAIT_PERRYHIPDEV_FLAGS, GAIT_PERRYHIPDEV_UNREAD]);
    expect(/\bAI\b/.test(all)).toBe(false);
  });
});

describe('평가 문구에 13장 추가(수준은 그대로)', () => {
  it('골반 처짐: 외전근 3+ 미만·체중 받는 기간 내내 지속', () => {
    const m = { pelvicDropAssessment: { level: 'caution', side: 'left', amplitudePct: 3 } };
    const e = buildTextbookEvaluation(m, 'back');
    const it = find(e, 'tb_pelvic');
    expect(it).toBeTruthy();
    expect(it.level).toBe('caution');
    expect(txt(it)).toContain('3+보다 작으면');
    expect(txt(it)).toContain('체중 받는 기간 내내');
    expect(it.ref).toContain('13장 p.250~252');
  });
  it('가위걸음: 가성내전 구분·BOS', () => {
    const m = { scissoringAssessment: { level: 'caution', crossedPct: 20, flagPct: 15 } };
    const it = find(buildTextbookEvaluation(m, 'back'), 'tb_adduction');
    expect(it.level).toBe('caution');
    expect(txt(it)).toContain('가성내전');
    expect(txt(it)).toContain('지지면(BOS)을 좁히고');
    expect(it.ref).toContain('13장 p.250~253');
  });
  it('보행 폭: 다리 길이 차이·측만증', () => {
    const m = { stepWidthAssessment: { level: 'risk', widthPct: 30, flagPct: 20 } };
    const it = find(buildTextbookEvaluation(m, 'back'), 'tb_abduction');
    expect(it.level).toBe('risk');
    expect(txt(it)).toContain('척추 측만증');
    expect(txt(it)).toContain('다리 길이 차이');
    expect(it.ref).toContain('13장 p.253~255');
  });
  it('발 방향: 내·외회전 원인 추가', () => {
    const mk = (direction) => ({ toeAngleAssessment: { level: 'caution', side: 'left', direction, leftPct: 20, rightPct: 0, flagPct: 15 } });
    const a = find(buildTextbookEvaluation(mk('in'), 'back'), 'tb_toe_rotation');
    const b = find(buildTextbookEvaluation(mk('out'), 'back'), 'tb_toe_rotation');
    expect(txt(a)).toContain('내측 슬곡근');
    expect(txt(b)).toContain('큰볼기근의 과도한 활동');
    expect(txt(a)).toContain('약 5°(전체 10°)');
    expect(a.ref).toContain('13장 p.256~258');
    expect(a.level).toBe('caution');
  });
});

describe('체중 받을 때 고관절 과도한 굽힘 후보(hip_flex_excess_lr)', () => {
  it('기준 숫자는 Perry 13장 p.240의 30°', () => {
    expect(PHASE_TUNING.hipLrHighDeg).toBe(30);
    expect(PHASE_REF_END.lr.hip).toBe(20);
  });
  it('정상 합성 걸음에는 나오지 않고, 최대값도 기록된다', () => {
    const r = analyze();
    expect(keys(r)).not.toContain('left:hip_flex_excess_lr');
    expect(keys(r)).not.toContain('right:hip_flex_excess_lr');
    expect(typeof r.sides.left.peaks.hipLrPeak).toBe('number');
    expect(r.sides.left.peaks.hipLrPeak).toBeLessThanOrEqual(30);
  });
  it('왼쪽 부하반응기에 고관절을 크게 굽히면 왼쪽만 후보', () => {
    const r = analyze({ mod: (s, p, v) => (s === 'left' ? { ...v, hip: v.hip + 18 * win(p, 1, 4, 10, 13), keepPsi: true } : v) });
    expect(r.ok).toBe(true);
    expect(r.sides.left.peaks.hipLrPeak).toBeGreaterThan(30);
    expect(keys(r)).toContain('left:hip_flex_excess_lr');
    expect(keys(r)).not.toContain('right:hip_flex_excess_lr');
    const c = r.candidates.find((x) => x.key === 'hip_flex_excess_lr');
    expect(c.phase).toBe('lr');
    expect(c.source).toContain('13장 p.240');
    expect(c.value).toBeGreaterThan(30);
  });
  it('교재 근거: 5가지 원인·체중수용기 문구, AI 표기 없음', () => {
    const ev = phaseEvidenceFor('hip_flex_excess_lr');
    expect(ev.causes).toEqual(item('과도한 굴곡').causes);
    expect(ev.causes).toContain('엉덩관절 굴곡 구축');
    expect(ev.ref).toContain('13장 p.240~246');
    expect(txt(ev)).toContain('골반 기울기');
    expect(txt(ev)).toContain('정상 고관절각 25~30°');
    expect(/\bAI\b/.test(txt(ev))).toBe(false);
  });
  it('평가 카드 항목·전/후 비교 행으로 이어진다', () => {
    const r = analyze({ mod: (s, p, v) => (s === 'left' ? { ...v, hip: v.hip + 18 * win(p, 1, 4, 10, 13), keepPsi: true } : v) });
    const its = buildPhaseItems(r);
    const it = its.find((i) => i.key === 'tb_phase_hip_flex_excess_lr_left');
    expect(it).toBeTruthy();
    expect(['caution', 'risk']).toContain(it.level);
    expect(it.verdict).toContain('후보');
    const rows = phaseChangeRows(analyze(), r);
    const row = rows.find((x) => x.label === '부하반응기 고관절 굽힘(좌우 평균)');
    expect(row).toBeTruthy();
    expect(row.curVal).toBeGreaterThan(row.prevVal);
    expect(row.unit).toBe('°');
  });
  it('단계 분석 문구: 이전으로 후퇴는 평가 못 함으로 안내', () => {
    const e = buildTextbookEvaluation({ phaseAnalysis: analyze() }, 'side');
    expect(e.notEvaluated.join('\n')).toContain('이전으로 후퇴');
  });
});
