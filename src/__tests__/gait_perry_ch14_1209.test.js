import { describe, it, expect } from 'vitest';
import {
  GAIT_PERRYTRUNK_SRC, GAIT_PERRYTRUNK_INTRO, GAIT_PERRYTRUNK_ITEMS, GAIT_PERRYTRUNK_MECH,
  GAIT_PERRYTRUNK_REFS, GAIT_PERRYTRUNK_NORMAL_CHECK, GAIT_PERRYTRUNK_FLAGS, GAIT_PERRYTRUNK_UNREAD, GAIT_PERRYHIPDEV_UNREAD,
} from '../ai-measure/core/gaitTextbookRef';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import { phaseEvidenceFor } from '../ai-measure/core/gaitPhaseEval';

const txt = (x) => JSON.stringify(x);
const find = (e, k) => e.items.find((i) => i.key === k);
const mech = (k) => GAIT_PERRYTRUNK_MECH.find((x) => x.key.includes(k)).text;
const item = (n) => GAIT_PERRYTRUNK_ITEMS.find((i) => i.name.startsWith(n));

describe('Perry 14장 체간과 골반의 보행 편위 상수(사진 10장 대조)', () => {
  it('출처·도입 7문단·편위 13항목과 쪽수', () => {
    expect(GAIT_PERRYTRUNK_SRC).toContain('p.261~279');
    expect(GAIT_PERRYTRUNK_INTRO).toHaveLength(7);
    expect(GAIT_PERRYTRUNK_ITEMS.map((i) => i.name)).toEqual([
      '골반 전방경사(두덩뼈결합 하강)', '골반 후방경사(두덩뼈결합 상승)', '골반 올림(Pelvic hike)',
      '반대측 골반의 하강(Contralateral Pelvic Drop)', '동측 골반 하강(Ipsilateral Pelvic Drop)',
      '과도한 골반 전방회전(Excessive Forward Pelvic Rotation)', '과도한 골반 후방회전(Excessive Backward Pelvic Rotation)',
      '제한된 골반 회전-전방 또는 후방(Limited Pelvic Rotation)', '체간 후방 기울기(backward lean)', '체간 전방기울기(Forward Lean)',
      '동측 체간 기울기(Ipsilateral Trunk Lean)', '반대측 체간 기울기(Contralateral Trunk Lean)', '과도한 체간 회전(Excessive Trunk Rotation)',
    ]);
    expect(GAIT_PERRYTRUNK_ITEMS.map((i) => i.page)).toEqual([
      'p.262~263', 'p.263~264', 'p.264~265', 'p.266~267', 'p.267~268', 'p.269', 'p.269', 'p.270', 'p.270~272', 'p.272~275', 'p.275~277', 'p.277~278', 'p.279',
    ]);
  });
  it('편위별 주기·원인 개수', () => {
    expect(item('골반 올림').phases).toBe('초기유각기, 중간유각기, 말기유각기');
    expect(item('반대측 골반').phases).toBe('부하반응기, 중간입각기, 말기입각기');
    expect(item('체간 전방기울기').causes).toHaveLength(5);
    expect(item('체간 후방 기울기').causes).toHaveLength(2);
    expect(item('동측 체간').causes).toHaveLength(5);
    expect(item('반대측 체간').causes).toHaveLength(5);
    expect(item('과도한 체간 회전').causes).toHaveLength(3);
    expect(item('골반 전방경사').causes).toEqual(['엉덩관절 신전근 약증', '엉덩관절 굴곡 구축 또는 경직', '복근의 약증']);
  });
  it('본문 수치를 사진과 대조한 값으로 담는다', () => {
    expect(GAIT_PERRYTRUNK_INTRO[0]).toContain('겨우 5°');
    expect(GAIT_PERRYTRUNK_INTRO[3]).toContain('3등급 이하');
    expect(mech('엉덩관절 굴곡 구축·경직')).toContain('40°');
    expect(mech('골반 올림 설명')).toContain('5°');
    expect(mech('반대측 골반 하강: 엉덩관절 외전근 약증')).toContain('3+');
    expect(mech('골반 회전 도입')).toContain('5° 이상');
    expect(mech('전방기울기: 과도한 발목관절 저측굴곡')).toContain('가자미근이나 장딴지근');
    expect(mech('전방기울기: 엉덩관절 신전근 불충분')).toContain('부하반응기와 중간입각기 초기');
    expect(mech('후방 기울기: 약한 엉덩관절 신전근')).toContain('초기접지기에 시작');
    expect(GAIT_PERRYTRUNK_REFS).toHaveLength(3);
  });
  it('flag 는 불명확한 곳만, 확인 못 함 표기 + 웹 대조 + unread', () => {
    expect(GAIT_PERRYTRUNK_FLAGS.length).toBeGreaterThanOrEqual(5);
    GAIT_PERRYTRUNK_FLAGS.forEach((x) => expect(x).toContain('확인 못 함'));
    const f = GAIT_PERRYTRUNK_FLAGS.join('\n');
    expect(f).toContain('PubMed 10821310');
    expect(f).toContain('두덩정간근');
    expect(f).toContain('PMC2565125');
    expect(f).toContain('앱은 "뒤꿈치 들기 부족"으로 읽습니다');
    expect(GAIT_PERRYTRUNK_UNREAD).toContain('읽지 않았습니다');
    expect(GAIT_PERRYHIPDEV_UNREAD).toContain('체간과 골반');
  });
  it('측정 불가 항목의 정상 보행 기준 재확인: 골반은 있음, 체간 각도는 추후 업데이트', () => {
    const by = (n) => GAIT_PERRYTRUNK_NORMAL_CHECK.find((x) => x.item.includes(n));
    expect(by('골반 앞뒤 경사').found).toBe(true);
    expect(by('골반 회전').found).toBe(true);
    expect(by('올림·처짐').found).toBe(true);
    expect(by('체간 앞뒤').found).toBe(false);
    expect(by('체간 옆기울기').found).toBe(false);
    expect(by('체간 회전').found).toBe(false);
    GAIT_PERRYTRUNK_NORMAL_CHECK.forEach((x) => expect(x.src).toBeTruthy());
    expect(buildTextbookEvaluation({}, 'side').notEvaluated.join('\n')).toContain('추후 업데이트');
  });
  it('AI 표기 없음', () => {
    const all = JSON.stringify([GAIT_PERRYTRUNK_NORMAL_CHECK, GAIT_PERRYTRUNK_INTRO, GAIT_PERRYTRUNK_ITEMS, GAIT_PERRYTRUNK_MECH, GAIT_PERRYTRUNK_FLAGS, GAIT_PERRYTRUNK_UNREAD]);
    expect(/\bAI\b/.test(all)).toBe(false);
  });
});

describe('평가 문구에 14장 추가(수준은 그대로)', () => {
  it('골반 처짐: 반대측·동측 하강 원인, 올림과 구분', () => {
    const m = { pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 8 } };
    const it = find(buildTextbookEvaluation(m, 'back'), 'tb_pelvic');
    expect(it.level).toBe('risk');
    expect(txt(it.causes)).toContain('반대측 골반 하강');
    expect(txt(it.causes)).toContain('동측 골반 하강');
    expect(txt(it.check)).toContain('올림(hike)');
    expect(txt(it.check)).toContain('구분하지 못하므로');
    expect(it.ref).toContain('14장 p.264~268');
  });
  it('체간 기울기: 앞·뒤 원인과 앱 한계, 수준 그대로', () => {
    const m = { trunkLeanAssessment: { level: 'caution', avgDeg: 10, warnDeg: 8, flagDeg: 15 } };
    const it = find(buildTextbookEvaluation(m, 'side'), 'tb_trunk');
    expect(it.level).toBe('caution');
    expect(txt(it.causes)).toContain('p.271~272 (뒤로 기울기)');
    expect(txt(it.causes)).toContain('p.272~275 (앞으로 기울기)');
    expect(txt(it.effects)).toContain('Perry 14장 p.271~272');
    expect(txt(it.check)).toContain('방향과 걸음 단계는 구분하지 않으며');
    expect(it.ref).toContain('14장 p.270~275');
  });
  it('미평가 안내에 14장 항목 명시', () => {
    expect(buildTextbookEvaluation({}, 'side').notEvaluated.join('\n')).toContain('Perry 14장(p.261~279)');
  });
  it('걸음 단계 근거에 체간·골반 연결 안내가 붙는다', () => {
    const chk = (k) => txt(phaseEvidenceFor(k)?.check || []);
    expect(chk('hip_ext_limited')).toContain('14장 p.262~263');
    expect(chk('hip_flex_excess_lr')).toContain('14장 p.273~274');
    expect(chk('hip_swing_limited')).toContain('p.278');
    expect(chk('ankle_df_limited')).toContain('14장 p.273');
    expect(chk('heel_rise_late')).toContain('14장 p.268~269');
  });
});
