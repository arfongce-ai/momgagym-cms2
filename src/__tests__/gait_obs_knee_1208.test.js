import { describe, it, expect } from 'vitest';
import fs from 'fs';
import * as R from '../ai-measure/core/gaitTextbookRef';
import { muscleById } from '../ai-measure/core/muscleAtlas';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';

describe('관찰 보행분석 5.3 슬관절 참고 데이터 (p.147~157)', () => {
  it('섹션별 데이터 존재', () => {
    expect(R.GAIT_OBSK_LR).toHaveLength(2);
    expect(R.GAIT_OBSK_EXFLEX).toHaveLength(2);
    expect(R.GAIT_OBSK_WOBBLE).toHaveLength(3);
    expect(R.GAIT_OBSK_HYPER).toHaveLength(4);
    expect(R.GAIT_OBSK_VV).toHaveLength(3);
    expect(R.GAIT_OBSK_CONTRA).toHaveLength(3);
    expect(R.GAIT_OBSK_HIP_PRE).toHaveLength(3);
  });
  it('도감 번호 유효', () => {
    R.GAIT_OBSK_ATLAS.forEach((g) => g.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy()));
  });
  it('AI 표기 없음', () => {
    const t = JSON.stringify(Object.entries(R).filter(([k]) => k.startsWith('GAIT_OBSK_')));
    expect(/\bAI\b/.test(t)).toBe(false);
  });
  it('카드에 섹션 존재', () => {
    const s = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(s).toContain('data-testid="gait-obs-knee"');
    expect(s).toContain('GAIT_OBSK_VV');
  });
});

describe('5.3 반영 평가', () => {
  const base = { angles: { ankle: { left: {}, right: {} } }, kneeFlexion: { left: {}, right: {} } };
  it('무릎 대칭: 유각기 굴곡제한과 toe drag 확인 포함', () => {
    const m = { ...base, kneeSymmetry: 80, kneeFlexion: { left: { min: 100 }, right: { min: 60 } } };
    const it2 = buildTextbookEvaluation(m, 'side').items.find((i) => i.key === 'tb_knee_sym');
    expect(it2.verdict).toContain('유각기');
    expect(it2.causes.join(' ')).toContain('p.149');
    expect(it2.check.join(' ')).toContain('toe drag');
  });
  it('외반: 고관절 외전근 약화 원인과 입각기 재확인, 중둔근 도감', () => {
    const m = { ...base, kneeAlignment: { key: 'genu_valgum', status: 'risk', flaggedFramePct: 20 } };
    const it2 = buildTextbookEvaluation(m, 'front').items[0];
    expect(it2.causes.join(' ')).toContain('중둔근');
    expect(it2.check.join(' ')).toContain('입각기');
    expect(it2.atlas).toContain(19);
    it2.atlas.forEach((n) => expect(muscleById(n)).toBeTruthy());
  });
  it('내반: 내측 구조 마모·체간 기울임 영향', () => {
    const m = { ...base, kneeAlignment: { key: 'genu_varum', status: 'caution', flaggedFramePct: 10 } };
    const it2 = buildTextbookEvaluation(m, 'front').items[0];
    expect(it2.effects.join(' ')).toContain('내측');
  });
  it('미평가 안내에 과신전·동요 포함', () => {
    const e = buildTextbookEvaluation({ ...base }, 'side');
    expect(e.notEvaluated.join(' ')).toContain('과신전');
  });
});
