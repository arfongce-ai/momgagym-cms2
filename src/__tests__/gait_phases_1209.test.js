import { describe, it, expect } from 'vitest';
import { GaitPhaseTracker, analyzePhases, PHASE_REF_END, PHASE_KEYS, PHASE_TUNING } from '../ai-measure/core/gaitPhases';
import { GAIT_PERRY_LIMB_POSTURES } from '../ai-measure/core/gaitTextbookRef';
import { makeWalk, win, holdFSolveHip } from './helpers/syntheticWalk';

const run = (opts = {}, sum = {}) => {
  const tr = new GaitPhaseTracker();
  makeWalk(opts).forEach((f) => tr.push(f.lm, f.t));
  return tr.summary(sum);
};
const keys = (r) => r.candidates.map((c) => `${c.side}:${c.key}`);

describe('단계 기준값이 저장된 Perry 9장 표와 같다', () => {
  it('PHASE_REF_END 숫자가 GAIT_PERRY_LIMB_POSTURES 문구와 일치', () => {
    const num = (s) => Number((String(s).match(/(\d+)°/) || [])[1]);
    const sign = (s, v) => (/신전|저측/.test(s) ? -v : v);
    GAIT_PERRY_LIMB_POSTURES.forEach((p, i) => {
      const k = PHASE_KEYS[i];
      const ref = PHASE_REF_END[k];
      const hip = /중립/.test(p.hip) && !/\d/.test(p.hip) ? 0 : sign(p.hip, num(p.hip) || 0);
      expect(ref.hip).toBe(hip);
      expect(ref.knee).toBe(num(p.knee));
      const ank = /중립/.test(p.ankle) ? 0 : sign(p.ankle.replace(/\(.*?\)/g, ''), num(p.ankle));
      expect(ref.ankle).toBe(ank);
    });
  });
});

describe('정상 합성 걸음', () => {
  const r = run();
  it('걷기로 읽고 좌우 주기를 찾는다', () => {
    expect(r.ok).toBe(true);
    expect(r.mode).toBe('walk');
    expect(r.facing).toBe('right');
    expect(r.quality.cyclesUsed.left).toBeGreaterThanOrEqual(6);
    expect(r.quality.cyclesUsed.right).toBeGreaterThanOrEqual(6);
    expect(r.confidence).toBe('high');
  });
  it('경계가 Perry 순서·범위에 든다(부하반응 끝≈12, 반대발 닿음≈50, 이 발 뗌≈62)', () => {
    const b = Object.fromEntries(r.phaseTable.map((x) => [x.key, x.toPct]));
    expect(b.lr).toBeGreaterThan(8); expect(b.lr).toBeLessThan(16);
    expect(b.tst).toBeGreaterThan(46); expect(b.tst).toBeLessThan(54);
    expect(b.psw).toBeGreaterThan(57); expect(b.psw).toBeLessThan(66);
    expect(b.mst).toBeGreaterThan(b.lr); expect(b.mst).toBeLessThan(b.tst);
  });
  it('주요 각도가 곡선 값에 가깝다', () => {
    const row = (k) => r.phaseTable.find((x) => x.key === k).left;
    expect(Math.abs(row('tst').hip - -20)).toBeLessThan(5);
    expect(Math.abs(row('lr').knee - 20)).toBeLessThan(5);
    expect(Math.abs(row('tsw').hip - 20)).toBeLessThan(5);
    expect(r.sides.left.peaks.kneeSwingPeak).toBeGreaterThan(52);
    expect(r.sides.left.peaks.hipExtMax).toBeLessThan(-15);
    expect(r.sides.left.contact).toBe('heel');
  });
  it('정상 곡선에는 후보가 없다', () => {
    expect(keys(r)).toEqual([]);
  });
  it('왼쪽을 향해 걸어도(거울상) 같은 결과', () => {
    const m = run({ dir: -1 });
    expect(m.ok).toBe(true);
    expect(m.facing).toBe('left');
    expect(keys(m)).toEqual([]);
    expect(Math.abs(m.phaseTable[3].left.hip - r.phaseTable[3].left.hip)).toBeLessThan(2);
  });
  it('작은 좌표 떨림(±0.002)에도 정상은 정상', () => {
    const m = run({ jitter: 0.002, seconds: 14 });
    expect(m.ok).toBe(true);
    expect(keys(m)).toEqual([]);
  });
  it('프레임 속도가 15fps여도 사건을 찾는다', () => {
    const m = run({ fps: 15 });
    expect(m.ok).toBe(true);
    expect(m.confidence).not.toBe('high');
  });
});

describe('이상 걸음 후보', () => {
  // 합성 수정은 물리적으로 말이 되게 한다: 입각기(발이 땅에 있음)는 발 위치를 고정한 채 관절만 바꾸고,
  // 유각기는 접지·뗌 시점이 흔들리지 않게 완만하게 줄였다 되돌린다.
  it('왼쪽 입각기 무릎 과신전', () => {
    const r = run({ mod: (s, p, v) => {
      if (s !== 'left') return v;
      const w = win(p, 6, 14, 46, 54);
      const knee = v.knee + (-10 - v.knee) * w;
      return { ...v, knee, hip: holdFSolveHip(v.hip, v.knee, knee), keepPsi: true };
    } });
    expect(r.ok).toBe(true);
    expect(keys(r)).toContain('left:knee_hyperext');
    expect(keys(r).filter((k) => k.startsWith('right:'))).toEqual([]);
    const c = r.candidates.find((x) => x.key === 'knee_hyperext');
    expect(c.value).toBeLessThan(-5);
    expect(c.source).toMatch(/12장/);
  });
  it('오른쪽 유각기 무릎 굽힘 부족 + 좌우 차이', () => {
    const r = run({ mod: (s, p, v) => (s === 'right' ? { ...v, knee: v.knee * (1 - 0.5 * win(p, 62, 68, 85, 96)) } : v) });
    expect(r.ok).toBe(true);
    expect(keys(r)).toContain('right:knee_swing_limited');
    expect(keys(r)).toContain('both:lr_diff_knee_swing');
    expect(keys(r)).not.toContain('left:knee_swing_limited');
  });
  it('왼쪽 말기입각기 고관절 신전 부족', () => {
    const r = run({ mod: (s, p, v) => (s === 'left' ? { ...v, hip: v.hip + (Math.max(v.hip, -4) - v.hip) * win(p, 28, 36, 54, 60), keepPsi: true } : v) });
    expect(r.ok).toBe(true);
    expect(keys(r)).toContain('left:hip_ext_limited');
    expect(keys(r)).not.toContain('right:hip_ext_limited');
  });
  it('오른쪽 유각기 발끝 처짐', () => {
    const r = run({ mod: (s, p, v) => (s === 'right' ? { ...v, ankle: v.ankle + (-25 - v.ankle) * win(p, 62, 68, 95, 100) } : v) });
    expect(r.ok).toBe(true);
    expect(keys(r)).toContain('right:ankle_swing_drop');
  });
  it('왼쪽 무릎이 말기 유각기에 덜 펴짐(발 위치는 유지)', () => {
    const r = run({ mod: (s, p, v) => { if (s !== 'left') return v; const w = win(p, 80, 90, 100, 110) + win(p + 100, 80, 90, 100, 110); return { ...v, knee: v.knee + 20 * w, hip: v.hip + 20 * w }; } });
    expect(r.ok).toBe(true);
    expect(keys(r)).toContain('left:knee_tsw_excess');
  });
  it('뒤꿈치가 일찍 들림', () => {
    const r = run({ mod: (s, p, v) => (s === 'left' ? { ...v, ankle: v.ankle - 14 * win(p, 17, 22, 55, 62) } : v) });
    expect(r.ok).toBe(true);
    expect(keys(r)).toContain('left:heel_rise_early');
    expect(r.sides.left.heelRisePct).toBeLessThan(22);
  });
  it('뒤꿈치가 안 들림(말기입각기에 발바닥이 평평하게 유지)', () => {
    // 발 피치 = 발목 + 하퇴 기울기. 피치를 0 으로 붙들려면 발목 = −하퇴 기울기(= knee − hip).
    const r = run({ mod: (s, p, v) => (s === 'right' ? { ...v, ankle: v.ankle + ((v.knee - v.hip) - v.ankle) * win(p, 25, 31, 56, 62) } : v) });
    expect(r.ok).toBe(true);
    expect(keys(r)).toContain('right:heel_rise_late');
    expect(keys(r)).not.toContain('left:heel_rise_late');
  });
  it('후보에는 사이클 수와 신뢰도가 붙고 AI 라는 말이 없다', () => {
    const r = run({ mod: (s, p, v) => (s === 'right' ? { ...v, ankle: v.ankle + (-25 - v.ankle) * win(p, 62, 68, 95, 100) } : v) });
    expect(r.candidates.length).toBeGreaterThan(0);
    r.candidates.forEach((c) => {
      expect(c.cycles).toBeGreaterThan(0);
      expect(['high', 'mid', 'low']).toContain(c.confidence);
      expect(['caution', 'risk']).toContain(c.level);
    });
    expect(JSON.stringify(r)).not.toMatch(/\bAI\b/);
  });
});

describe('분석 불가 상황은 숨기지 않고 이유를 낸다', () => {
  it('정면·후면 촬영은 계산하지 않는다', () => {
    const r = run({}, { orientation: 'front' });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/측면/);
  });
  it('프레임이 너무 적으면 실패', () => {
    const tr = new GaitPhaseTracker();
    makeWalk({ seconds: 1 }).forEach((f) => tr.push(f.lm, f.t));
    expect(tr.summary().ok).toBe(false);
  });
  it('서 있기만 하면(발이 안 움직임) 걷지 않음으로 처리', () => {
    const r = run({ mod: () => ({ hip: 0, knee: 0, ankle: 0 }) });
    expect(r.ok).toBe(false);
  });
  it('다리가 안 보이면(visibility 낮음) 프레임을 버린다', () => {
    const tr = new GaitPhaseTracker();
    makeWalk().forEach((f) => { f.lm.forEach((p) => { p.visibility = 0.1; }); tr.push(f.lm, f.t); });
    expect(tr.summary().ok).toBe(false);
  });
  it('튜닝값 허용폭은 책 값과 별도 상수다', () => {
    expect(PHASE_TUNING.tolKneeDeg).toBeGreaterThan(0);
  });
});

describe('달리기', () => {
  it('빠른 주기(≥140spm)는 달리기로 읽고 단계 표 대신 사건 각도를 낸다', () => {
    const r = analyzePhases(makeWalk({ cycleSec: 0.7, seconds: 10 }).map((f) => {
      const row = new Array(21).fill(NaN); row[0] = f.t;
      [[23, 25, 27, 29, 31], [24, 26, 28, 30, 32]].forEach((idx, si) => idx.forEach((i, k) => { row[1 + si * 10 + k * 2] = f.lm[i].x; row[1 + si * 10 + k * 2 + 1] = f.lm[i].y; }));
      return row;
    }));
    expect(r.ok).toBe(true);
    expect(r.mode).toBe('run');
    expect(r.phaseTable).toBeNull();
    expect(r.running.left.cycles).toBeGreaterThanOrEqual(3);
    expect(r.running.left.kneeSwingPeak).toBeGreaterThan(40);
  });
  it('명시한 mode 가 케이던스 판정보다 우선', () => {
    const r = run({}, { mode: 'run' });
    expect(r.mode).toBe('run');
  });
});

describe('촬영 방향 확인', () => {
  const asRows = (frames, dx) => frames.map((f) => {
    const row = new Array(21).fill(NaN); row[0] = f.t;
    [[23, 25, 27, 29, 31], [24, 26, 28, 30, 32]].forEach((idx, si) => idx.forEach((i, k) => {
      row[1 + si * 10 + k * 2] = f.lm[i].x + (si === 1 ? dx : 0); row[1 + si * 10 + k * 2 + 1] = f.lm[i].y;
    }));
    return row;
  });
  it('방향을 모르는 영상에서 좌우 엉덩이가 멀리 떨어져 보이면(정면·후면) 계산하지 않는다', () => {
    const r = analyzePhases(asRows(makeWalk(), 0.1), { orientation: null });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/옆/);
  });
  it('측면이라고 알려줬는데 비스듬하면 계산하되 신뢰도를 낮추고 안내한다', () => {
    const r = analyzePhases(asRows(makeWalk(), 0.1), { orientation: 'side' });
    expect(r.ok).toBe(true);
    expect(r.confidence).toBe('low');
    expect(r.notes.join(' ')).toMatch(/비스듬/);
  });
  it('정상 측면 영상은 영향 없음', () => {
    const r = analyzePhases(asRows(makeWalk(), 0), { orientation: null });
    expect(r.ok).toBe(true);
    expect(r.confidence).toBe('high');
  });
});
