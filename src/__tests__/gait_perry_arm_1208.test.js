import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildRunningFeedback } from '../ai-measure/core/runMechanics';
import { GAIT_PERRYFIG, GAIT_PERRY_ARM_MOTION, GAIT_PERRY_ARM_MUSCLES } from '../ai-measure/core/gaitTextbookRef';

const mk = (arm) => ({ cadence: 110, runMechanics: { armSwing: arm } });

describe('Perry 8장(팔)을 기존 팔 스윙·팔꿈치 피드백에 접목', () => {
  it('걷기: 팔꿈치가 거의 펴진 채(133~163°)여도 "너무 펴졌다"고 하지 않는다', () => {
    const out = buildRunningFeedback(mk({ mainRangeDeg: 32, elbowAvgDeg: 150 }), { orientation: 'side', mode: 'walk' });
    expect(out.map((o) => o.key)).not.toContain('elbow');
    expect(out.find((o) => o.key === 'arm').level).toBe('good');
  });
  it('달리기: 기존 안내(90° 접기)는 그대로', () => {
    const out = buildRunningFeedback(mk({ mainRangeDeg: 40, elbowAvgDeg: 150 }), { orientation: 'side', mode: 'run' });
    const el = out.find((o) => o.key === 'elbow');
    expect(el.text).toContain('90°');
  });
  it('걷기: 팔 흔들림이 작아도 경고(caution)가 아니라 참고(info) + 책 값(32°·39°)', () => {
    const out = buildRunningFeedback(mk({ mainRangeDeg: 12, elbowAvgDeg: 150 }), { orientation: 'side', mode: 'walk' });
    const a = out.find((o) => o.key === 'arm');
    expect(a.level).toBe('info');
    expect(a.text).toContain('32°');
    expect(a.text).toContain('39°');
  });
  it('달리기: 팔이 작으면 기존처럼 caution', () => {
    const out = buildRunningFeedback(mk({ mainRangeDeg: 12 }), { orientation: 'side', mode: 'run' });
    expect(out.find((o) => o.key === 'arm').level).toBe('caution');
  });
  it('걷기: 팔꿈치를 달리기 하한(60°)보다 많이 접으면 참고로만 알린다', () => {
    const out = buildRunningFeedback(mk({ mainRangeDeg: 35, elbowAvgDeg: 50 }), { orientation: 'side', mode: 'walk' });
    expect(out.find((o) => o.key === 'elbow').level).toBe('info');
  });
  it('카드 표시: 걷기일 때 달리기용 팔꿈치 범위(60~130°) 문구를 쓰지 않는다', () => {
    const src = readFileSync('src/ai-measure/menus/RunMechanicsCard.jsx', 'utf8');
    expect(src).toContain("mode !== 'walk'");
    expect(src).toContain('약 130~165°');
  });
  it('8장 자료: 그림 8-1~8-3, 책 값, 근육 5묶음 이내, AI 표기 없음', () => {
    expect(GAIT_PERRYFIG.arm.map((f) => f.fig)).toEqual(['8-1', '8-2', '8-3']);
    expect(GAIT_PERRYFIG.arm.every((f) => f.page && f.printed.length > 0)).toBe(true);
    expect(GAIT_PERRYFIG.arm[1].flag).toContain('47°');
    expect(GAIT_PERRY_ARM_MOTION.join('')).toContain('32°');
    expect(GAIT_PERRY_ARM_MUSCLES.length).toBe(4);
    expect(/\bAI\b/.test(JSON.stringify([GAIT_PERRYFIG.arm, GAIT_PERRY_ARM_MOTION, GAIT_PERRY_ARM_MUSCLES]))).toBe(false);
  });
});

import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import { GAIT_PERRY_TRUNK_MOTION, GAIT_PERRY_TRUNK_MUSCLES, GAIT_PERRY_TRUNK_FLAGS } from '../ai-measure/core/gaitTextbookRef';

describe('Perry 7장 재확인 반영', () => {
  const base = { angles: { ankle: { left: { rom: 20 }, right: { rom: 10 } } }, kneeFlexion: { left: { min: 120 }, right: { min: 100 } }, kneeSymmetry: 80 };
  const txt = (it) => [...it.causes, ...it.effects, ...it.check, it.ref].join('\n');
  it('골반: 정상 하강 약 4°·외전근 정점 26~28%를 정상 구분 기준으로', () => {
    const e = buildTextbookEvaluation({ ...base, pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 8, warnPct: 3, flagPct: 6 } }, 'back');
    const t = txt(e.items.find((i) => i.key === 'tb_pelvic'));
    expect(t).toContain('평균 약 4°');
    expect(t).toContain('26~28%');
    expect(t).toContain('7장 p.126');
  });
  it('체간: 골반 전방경사 10°+4°, 약 34% GC 최고점', () => {
    const e = buildTextbookEvaluation({ ...base, trunkLeanAssessment: { level: 'risk', avgDeg: 20, flagDeg: 18 } }, 'side');
    const t = txt(e.items.find((i) => i.key === 'tb_trunk'));
    expect(t).toContain('약 10°');
    expect(t).toContain('34% GC');
  });
  it('7장 자료 정정: 한 활보 2주기·4.5cm·4.2cm, 배바깥빗근 정점 75~90% GC, 불일치 표시', () => {
    const j = GAIT_PERRY_TRUNK_MOTION.join('');
    expect(j).toContain('한 활보(stride)에 오른쪽·왼쪽 걸음으로 두 번');
    expect(j).toContain('4.5cm');
    expect(j).toContain('2.7cm');
    expect(GAIT_PERRY_TRUNK_MUSCLES.map((m) => m.role).join('')).toContain('75~90% GC');
    expect(GAIT_PERRY_TRUNK_FLAGS.join('')).toContain('4°');
  });
});
