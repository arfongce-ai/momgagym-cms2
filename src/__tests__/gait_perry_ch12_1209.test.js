import { describe, it, expect } from 'vitest';
import {
  GAIT_PERRYKNEEDEV_SRC, GAIT_PERRYKNEEDEV_PHASING, GAIT_PERRYKNEEDEV_CORONAL, GAIT_PERRYKNEEDEV_ITEMS,
  GAIT_PERRYKNEEDEV_MECH, GAIT_PERRYKNEEDEV_FLAGS, GAIT_PERRYKNEEDEV_UNREAD,
} from '../ai-measure/core/gaitTextbookRef';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';

const txt = (it) => JSON.stringify(it);
const find = (e, k) => e.items.find((i) => i.key === k);
const ph = (name) => GAIT_PERRYKNEEDEV_PHASING.find((x) => x.name === name).phases.join(',');
const mech = (k) => GAIT_PERRYKNEEDEV_MECH.find((x) => x.key.includes(k)).text;

describe('Perry 12장 무릎관절 보행 편위 (2026-12-09)', () => {
  it('표 12-1 단계 × 표시를 사진 그대로 담는다', () => {
    expect(GAIT_PERRYKNEEDEV_SRC).toContain('p.215~237');
    expect(ph('제한된 무릎관절 굴곡')).toBe('LR,PSw,ISw');
    expect(ph('무릎관절 과신전')).toBe('IC,LR,MSt,TSt,PSw');
    expect(ph('신전근 밀기')).toBe('LR,MSt');
    expect(ph('과도한 무릎관절 굴곡')).toBe('IC,LR,MSt,TSt,TSw');
    expect(ph('과도한 반대측 무릎관절 굴곡')).toBe('PSw,ISw,MSw,TSw');
    expect(ph('흔들림(wobble)')).toBe('LR,MSt,TSt');
  });
  it('표 12-2 외반·내반은 입각기 4단계만', () => {
    GAIT_PERRYKNEEDEV_CORONAL.forEach((r) => expect(r.phases.join(',')).toBe('IC,LR,MSt,TSt'));
  });
  it('편위 8항목과 원인 목록', () => {
    expect(GAIT_PERRYKNEEDEV_ITEMS).toHaveLength(8);
    const lim = GAIT_PERRYKNEEDEV_ITEMS[0];
    expect(lim.causes.join('')).toContain('넙다리네갈래근 약증(부하반응기)');
    expect(lim.causes).toHaveLength(7);
    expect(GAIT_PERRYKNEEDEV_ITEMS.find((i) => i.name.includes('외반')).causes).toContain('동측 외전근 약증');
  });
  it('본문 수치를 사진과 대조한 값으로 담는다', () => {
    expect(mech('부하반응기 굴곡 제한')).toContain('5° 또는 10°');
    expect(mech('넙다리네갈래근 약증 등급')).toMatch(/MMT 0~3.*3\+~4/);
    expect(mech('초기유각기 굴곡을 방해')).toContain('약 1/4');
    expect(mech('신전 구축')).toMatch(/60°.*0\.2초|0\.2초.*60°/);
    expect(mech('부하반응기 과도한')).toContain('15°보다');
    expect(mech('입각기 신전 상실')).toContain('중립의 10° 이내');
    expect(mech('굴곡 구축')).toMatch(/30°.*15°/);
    expect(mech('슬곡근 구축')).toMatch(/10° 전방 경사.*20° 굴곡.*40°보다 작은 SLR/);
    expect(mech('단관절')).toContain('약 15° 굴곡');
    expect(mech('외반')).toContain('약 10°');
  });
  it('단계 차이는 flag가 아님, 불명확한 곳만 flag + unread', () => {
    const f = GAIT_PERRYKNEEDEV_FLAGS.join('\n');
    expect(f).not.toMatch(/서로 다릅니다/);
    expect(f).toContain('확인 못 함');
    expect(GAIT_PERRYKNEEDEV_UNREAD).toContain('읽지 않았습니다');
  });
  it('AI 표기 없음', () => {
    const all = JSON.stringify([GAIT_PERRYKNEEDEV_ITEMS, GAIT_PERRYKNEEDEV_MECH, GAIT_PERRYKNEEDEV_FLAGS, GAIT_PERRYKNEEDEV_UNREAD]);
    expect(/\bAI\b/.test(all)).toBe(false);
  });
  it('무릎 대칭: 굴곡제한 원인·과도한 굴곡 구분을 설명에 추가, 레벨은 그대로', () => {
    const m = { kneeSymmetry: 80, kneeFlexion: { left: { min: 100 }, right: { min: 60 } } };
    const it = find(buildTextbookEvaluation(m, 'side'), 'tb_knee_sym');
    expect(it.level).toBe('risk');
    const t = txt(it);
    expect(t).toContain('넙적다리곧은근 경직(환자 약 1/4)');
    expect(t).toContain('반대쪽이 과도하게 굽혀진 것일 수도');
    expect(t).toContain('중립 10° 이내로 신전하지 못함');
    expect(t).toContain('30° 구축은 비정상');
    expect(t).toContain('강직된-다리');
    expect(it.ref).toContain('12장 p.216~233');
  });
  it('외반·내반: 입각기 진단·정상 10° 외전 설명 추가', () => {
    const mk = (key) => ({ kneeAlignment: { status: 'caution', key, flaggedFramePct: 20 } });
    const val = find(buildTextbookEvaluation(mk('genu_valgum'), 'front'), 'tb_knee_align');
    const vr = find(buildTextbookEvaluation(mk('genu_varum'), 'front'), 'tb_knee_align');
    expect(txt(val)).toContain('약 10°의 외전');
    expect(txt(val)).toContain('가골-외반');
    expect(val.ref).toContain('12장 p.234~237');
    expect(txt(vr)).toContain('표 12-2');
    expect(vr.ref).toContain('12장');
    expect(val.level).toBe('caution');
  });
  it('평가 항목에 AI 표기 없음', () => {
    const mk = (key) => ({ kneeAlignment: { status: 'caution', key, flaggedFramePct: 20 } });
    const e = buildTextbookEvaluation(mk('genu_valgum'), 'front');
    expect(/\bAI\b/.test(JSON.stringify(e))).toBe(false);
  });
});
