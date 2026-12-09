import { describe, it, expect } from 'vitest';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import {
  GAIT_PERRY_LIMB_POSTURES, GAIT_PERRY_LIMB_TABLES, GAIT_PERRY_LIMB_SYNERGY, GAIT_PERRY_LIMB_NOTES,
  GAIT_PERRY_LIMB_FLAGS, GAIT_PERRY_LIMB_UNREAD, GAIT_PHASES, GAIT_OBS_PHASE_TABLE,
} from '../ai-measure/core/gaitTextbookRef';

const base = { angles: { ankle: { left: { rom: 20 }, right: { rom: 10 } } }, kneeFlexion: { left: { min: 120 }, right: { min: 100 } }, kneeSymmetry: 80 };
const txt = (it) => [it.verdict, ...it.causes, ...it.effects, ...it.check, it.ref].join('\n');
const find = (e, k) => e.items.find((i) => i.key === k);
const row = (table, name) => GAIT_PERRY_LIMB_TABLES.find((t) => t.id === table).rows.find((r) => r[0] === name);

describe('Perry 9장 원자료 저장(사진 확대 대조값)', () => {
  it('단계별 자세가 기존 8단계와 같은 순서·구간이다', () => {
    expect(GAIT_PERRY_LIMB_POSTURES).toHaveLength(8);
    const to = (g) => g.replace('%', '').split('~').map(Number);
    GAIT_PERRY_LIMB_POSTURES.slice(1).forEach((p, i) => {
      const ph = GAIT_PHASES[i + 1];
      expect(to(p.gc)[1]).toBe(ph.to);
    });
    expect(GAIT_PERRY_LIMB_POSTURES[0].gc).toBe('0~2%');
  });
  it('핵심 자세 값', () => {
    const g = (k) => GAIT_PERRY_LIMB_POSTURES.find((p) => p.phase === k);
    expect(g('부하반응기').knee).toContain('20°');
    expect(g('전유각기').knee).toContain('40°');
    expect(g('전유각기').ankle).toContain('15°');
    expect(g('초기유각기').knee).toContain('60°');
    expect(g('중간유각기').hip).toContain('25°');
    expect(g('말기입각기').hip).toContain('20°');
    expect(g('말기유각기').hip).toContain('20°');
  });
  it('표 9-1·9-2·9-3 행 수와 대표 값', () => {
    expect(GAIT_PERRY_LIMB_TABLES.map((t) => t.rows.length)).toEqual([19, 9, 10]);
    expect(row('표 9-1', '넙다리두갈래근 장두')).toEqual(['넙다리두갈래근 장두', 82, 5, 93]);
    expect(row('표 9-1', '중간볼기근')).toEqual(['중간볼기근', 96, 29, 7]);
    expect(row('표 9-1', '긴엄지굽힘근')).toEqual(['긴엄지굽힘근', 31, 54, 49]);
    expect(row('표 9-2', '두덩정강근(박근)')).toEqual(['두덩정강근(박근)', 50, 4, 69]);
    expect(row('표 9-2', '긴엄지폄근')).toEqual(['긴엄지폄근', 58, 9, 74]);
    expect(row('표 9-3', '가자미근')).toEqual(['가자미근', 7, 52, 43]);
  });
  it('표 9-3의 9-1과 겹치는 행은 값이 같다', () => {
    ['뒤정강근', '가자미근', '장딴지근', '긴발가락굽힘근', '긴종아리근', '짧은종아리근', '긴엄지굽힘근'].forEach((n) => {
      expect(row('표 9-3', n)).toEqual(row('표 9-1', n));
    });
    ['앞정강근', '긴발가락폄근', '긴엄지폄근'].forEach((n) => expect(row('표 9-3', n)).toEqual(row('표 9-2', n)));
  });
  it('공동작용 3개, 입각기 12+18+20=50% 기록', () => {
    expect(GAIT_PERRY_LIMB_SYNERGY).toHaveLength(3);
    expect(GAIT_PERRY_LIMB_NOTES.join('\n')).toMatch(/12%.*18%.*20%.*50%/);
    expect(GAIT_PERRY_LIMB_SYNERGY[2].desc).toContain('4 cm');
  });
  it('단계별로 다른 값은 flag가 아니라 notes에, 뜻이 불명확한 곳만 flag에 남긴다', () => {
    const f = GAIT_PERRY_LIMB_FLAGS.join('\n');
    const n = GAIT_PERRY_LIMB_NOTES.join('\n');
    expect(n).toMatch(/중간입각기 약 5°.*말기입각기 약 10°.*3°~5°/);
    expect(n).toContain('38%');
    expect(n).toContain('약 4°');
    expect(f).not.toMatch(/서로 다릅니다/);
    expect(f).not.toContain('3°~5°');
    expect(f).toContain('확인 못 함');
    expect(GAIT_PERRY_LIMB_UNREAD).toContain('담지 않았습니다');
  });
  it('AI 표기 없음', () => {
    const all = JSON.stringify([GAIT_PERRY_LIMB_POSTURES, GAIT_PERRY_LIMB_TABLES, GAIT_PERRY_LIMB_SYNERGY, GAIT_PERRY_LIMB_NOTES, GAIT_PERRY_LIMB_FLAGS, GAIT_PERRY_LIMB_UNREAD]);
    expect(all).not.toMatch(/\bAI\b/);
  });
});

describe('Perry 9장을 기존 평가·표의 근거에 접목(판정 기준은 그대로)', () => {
  it('관찰 보행분석 표의 "확인 필요" 값을 9장으로 대조해 적었고 기존 값은 바꾸지 않았다', () => {
    const v = (k, j) => GAIT_OBS_PHASE_TABLE.find((p) => p.key === k).rows.find((r) => r.joint === j);
    expect(v('lr', '슬관절').value).toBe('15° 굴곡');
    expect(v('lr', '슬관절').act).toContain('20°');
    expect(v('psw', '족관절').value).toContain('15°');
    expect(v('psw', '슬관절').value).toBe('40° 굴곡');
    expect(v('isw', '족관절').value).toContain('저측굴곡 5°');
  });
  it('무릎 대칭: 단계별 정상 무릎 굴곡과 전유각기 2/3 설명, 출처', () => {
    const it = find(buildTextbookEvaluation(base, 'side'), 'tb_knee_sym');
    const t = txt(it);
    expect(t).toContain('약 2/3');
    expect(t).toContain('부하반응기 약 20°');
    expect(t).toContain('전유각기 약 40°');
    expect(it.ref).toContain('9장');
  });
  it('발목: 단계별 정상 발목과 책 안 표기 차이, 뒤꿈치 4 cm', () => {
    const it = find(buildTextbookEvaluation(base, 'side'), 'tb_ankle_rom');
    const t = txt(it);
    expect(t).toContain('저측굴곡 약 15°');
    expect(t).toContain('약 4 cm');
    expect(t).not.toContain('책 안에서도 다름');
    expect(t).toContain('p.161은 말기입각기 3~5°');
    expect(it.ref).toContain('9장');
  });
  it('보폭: 말기유각기 슬곡근 22~38% MMT, 단계 자세 확인', () => {
    const m = { ...base, strideLengthAssessment: { level: 'risk', shorterSide: 'left', asymmetryPct: 20, flagPct: 15 } };
    const it = find(buildTextbookEvaluation(m, 'side'), 'tb_stride');
    const t = txt(it);
    expect(t).toContain('22~38% MMT');
    expect(t).toContain('말기유각기 엉덩 20°·무릎 5°');
    expect(it.ref).toContain('9장');
  });
  it('골반: 부하반응기 하강 5° 표기를 병기', () => {
    const m = { ...base, pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 8, warnPct: 3, flagPct: 6 } };
    const it = find(buildTextbookEvaluation(m, 'back'), 'tb_pelvic');
    expect(txt(it)).toContain('5°로 제한');
  });
  it('무릎 외반: 부하반응기 정상 범위 확인 항목, 내반에는 붙지 않음', () => {
    const val = find(buildTextbookEvaluation({ ...base, kneeAlignment: { status: 'caution', key: 'genu_valgum', flaggedFramePct: 40 } }, 'front'), 'tb_knee_align');
    expect(txt(val)).toContain('약 5° 외번');
    expect(val.ref).toContain('9장');
    const var_ = find(buildTextbookEvaluation({ ...base, kneeAlignment: { status: 'caution', key: 'genu_varum', flaggedFramePct: 40 } }, 'front'), 'tb_knee_align');
    expect(txt(var_)).not.toContain('Perry 9장');
  });
  it('판정 레벨은 기존 앱 기준 그대로(문구만 늘었다)', () => {
    const e = buildTextbookEvaluation(base, 'side');
    expect(find(e, 'tb_knee_sym').level).toBe('risk');
    const all = JSON.stringify(e);
    expect(all).not.toMatch(/\bAI\b/);
  });
});
