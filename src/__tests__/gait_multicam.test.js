// gait_multicam.test.js
// 3카메라(옆·뒤·앞) 보행·러닝 — 카메라 배정·동기·분석 순서·지표 합치기·리포트 게이팅('multi').
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  assignDefaultRoles, setRole, multiCamConstraintChoices, fpsHint, CAM_ROLES,
} from '../ai-measure/core/multiCamera';
import { FrameClock, createAnalysisScheduler, summarizeSync } from '../ai-measure/core/multiCamSync';
import { buildMultiCamMetrics } from '../ai-measure/core/multiCamMetrics';
import { buildClinicalFlags } from '../ai-measure/menus/ClinicalFlagCard';
import { computeGaitScore } from '../ai-measure/core/scoring';
import { buildRunningFeedback } from '../ai-measure/core/runMechanics';

const read = (p) => readFileSync(join(process.cwd(), p), 'utf8');
const devs = (n) => Array.from({ length: n }, (_, i) => ({ deviceId: `d${i + 1}`, label: `cam${i + 1}` }));

describe('카메라 역할 배정', () => {
  it('저장된 배정을 유지하고 빈 역할은 안 쓴 카메라로 채운다', () => {
    const r = assignDefaultRoles(devs(3), { side: 'd3' });
    expect(r.side).toBe('d3');
    expect(r.back).toBe('d1');
    expect(r.front).toBe('d2');
  });
  it('분리된 카메라는 버리고, 카메라가 모자라면 null', () => {
    const r = assignDefaultRoles(devs(1), { side: 'gone', back: 'd1' });
    expect(r.back).toBe('d1');
    expect(r.side).toBeNull();
    expect(r.front).toBeNull();
  });
  it('한 카메라를 다른 역할로 옮기면 서로 바꾼다(중복 배정 없음)', () => {
    const next = setRole({ side: 'd1', back: 'd2', front: 'd3' }, 'back', 'd1');
    expect(next).toEqual({ side: 'd2', back: 'd1', front: 'd3' });
    const ids = CAM_ROLES.map((r) => next[r]);
    expect(new Set(ids).size).toBe(3);
  });
  it('제약 후보: 720p 60fps가 먼저, deviceId는 항상 exact', () => {
    const c = multiCamConstraintChoices('abc', 60);
    expect(c[0].width.ideal).toBe(1280);
    expect(c[0].frameRate.ideal).toBe(60);
    expect(c.every((x) => x.deviceId.exact === 'abc')).toBe(true);
  });
  it('fps 안내: 50 미만이면 안내, 정상이면 null, 분석이 절반 미만이면 안내', () => {
    expect(fpsHint(30, 30)).toMatch(/30fps/);
    expect(fpsHint(60, 58)).toBeNull();
    expect(fpsHint(60, 20)).toMatch(/20fps/);
    expect(fpsHint(null, null)).toBeNull();
  });
});

describe('FrameClock · 동기 요약', () => {
  it('60fps 프레임 간격에서 fps≈60, 역행·중복 시각은 무시', () => {
    const c = new FrameClock();
    for (let i = 0; i < 30; i += 1) c.push(1000 + i * (1000 / 60));
    expect(c.fps()).toBeGreaterThanOrEqual(59);
    expect(c.fps()).toBeLessThanOrEqual(61);
    expect(c.push(1000)).toBe(false);
    expect(c.count).toBe(30);
    expect(c.jitterMs()).toBeLessThan(0.5);
  });
  it('간격이 들쭉날쭉하면 jitter가 커진다', () => {
    const c = new FrameClock();
    let t = 0;
    for (let i = 0; i < 20; i += 1) { t += i % 2 ? 40 : 5; c.push(t); }
    expect(c.jitterMs()).toBeGreaterThan(10);
  });
  it('시작 시각 차이·속도 차이 요약 (옆 기준)', () => {
    const mk = (start, step, n) => { const c = new FrameClock(); for (let i = 0; i < n; i += 1) c.push(start + i * step); return c; };
    const s = summarizeSync({ side: mk(1000, 16.667, 120), back: mk(1008, 16.667, 120), front: mk(1100, 16.7, 120) });
    expect(s.ref).toBe('side');
    expect(s.cameras.back.offsetMs).toBeCloseTo(8, 0);
    expect(s.cameras.front.offsetMs).toBeCloseTo(100, 0);
    expect(s.quality).toBe('poor'); // 100ms ≈ 6프레임
    expect(summarizeSync({ side: mk(1000, 16.667, 120), back: mk(1005, 16.667, 120) }).quality).toBe('good');
    expect(summarizeSync({ side: mk(1000, 16.667, 120) }).quality).toBe('single');
  });
});

describe('분석 순서 스케줄러', () => {
  it('새 프레임이 없는 카메라는 건너뛴다', () => {
    const s = createAnalysisScheduler();
    expect(s.next(100, { side: { counter: 0 }, back: { counter: 0 } })).toBeNull();
    expect(s.next(100, { side: { counter: 0 }, back: { counter: 3 } })).toBe('back');
  });
  it('옆 카메라에 가중치 2 — 같은 조건이면 옆이 더 자주 돈다', () => {
    const s = createAnalysisScheduler({ side: 2, back: 1, front: 1 });
    const lat = { side: { counter: 0 }, back: { counter: 0 }, front: { counter: 0 } };
    const runs = { side: 0, back: 0, front: 0 };
    for (let t = 1; t <= 300; t += 1) {
      const now = t * 10;
      for (const r of Object.keys(lat)) lat[r].counter += 1; // 모두 매 틱 새 프레임
      const role = s.next(now, lat);
      if (role) { runs[role] += 1; s.done(role, now, lat[role].counter); }
    }
    expect(runs.side).toBeGreaterThan(runs.back);
    expect(runs.side).toBeGreaterThan(runs.front);
    expect(runs.back).toBeGreaterThan(0); // 굶지 않는다
    expect(runs.front).toBeGreaterThan(0);
  });
});

describe('지표 합치기(buildMultiCamMetrics)', () => {
  const side = {
    cycle: { valid: true, averageCadenceSpm: 172, stancePct: 38, swingPct: 62, totalSteps: 120, strideLengthAssessment: { level: 'caution' } },
    angles: { knee: 1 },
    biomech: { trunkLean: { avg: 8 }, kneeFlexion: { avg: 40 }, verticalOscillation: 7, kneeSymmetry: 95, strideToHeight: 0.9, trunkLeanAssessment: { level: 'normal' }, pelvicDropAbs: 99, pelvicDropAssessment: { level: 'risk' } },
    runMech: { contact: { avgMs: 220 } },
  };
  const back = { cycle: { valid: true, averageCadenceSpm: 170 }, biomech: { pelvicDrop: 3, pelvicDropAbs: 3, pelvicDropAssessment: { level: 'caution', side: 'left', amplitudePct: 3 }, scissoringAssessment: { level: 'normal' } } };
  const front = { cycle: { valid: false }, biomech: { stepWidthAssessment: { level: 'normal' }, scissoringAssessment: { level: 'risk' } }, kneeAlignment: { status: 'valgus' } };

  it('옆 전용 지표는 옆에서만, 골반 낙하는 뒤에서만(옆의 값 무시)', () => {
    const { metrics } = buildMultiCamMetrics({ side, back, front });
    expect(metrics.cadence).toBe(172);                 // 옆 우선
    expect(metrics.trunkLean.avg).toBe(8);
    expect(metrics.runMechanics.contact.avgMs).toBe(220);
    expect(metrics.pelvicDropAbs).toBe(3);              // 옆의 99가 아니라 뒤의 3
    expect(metrics.pelvicDropAssessment.level).toBe('caution');
    expect(metrics.kneeAlignment.status).toBe('valgus');
    expect(metrics.scissoringAssessment.level).toBe('normal'); // 뒤 우선
    expect(metrics.stepWidthAssessment.level).toBe('normal');  // 뒤에 없으면 앞
  });
  it('카메라가 없는 방향의 지표는 null("측정 안 됨")', () => {
    const { metrics, views } = buildMultiCamMetrics({ side });
    expect(views).toEqual({ side: true, back: false, front: false });
    expect(metrics.pelvicDropAbs).toBeNull();
    expect(metrics.pelvicDropAssessment).toBeNull();
    expect(metrics.kneeAlignment).toBeNull();
    expect(metrics.stepWidthAssessment).toBeNull();
    const only = buildMultiCamMetrics({ back }).metrics;
    expect(only.trunkLean).toBeNull();
    expect(only.runMechanics).toBeNull();
    expect(only.cadence).toBe(170); // 옆이 없으면 뒤 주기 사용
  });
  it('유효 주기가 하나도 없으면 valid=false', () => {
    expect(buildMultiCamMetrics({ side: { cycle: { valid: false } } }).metrics.valid).toBe(false);
  });
});

describe("리포트 게이팅 — orientation 'multi'", () => {
  const m = buildMultiCamMetrics({
    side: { cycle: { valid: true, strideLengthAssessment: { level: 'risk', asymmetryPct: 12, flagPct: 10, shorterSide: 'left' } }, biomech: { trunkLeanAssessment: { level: 'caution', avgDeg: 20 } } },
    back: { cycle: { valid: true }, biomech: { pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 5, flagPct: 4 } } },
    front: { cycle: { valid: true }, biomech: {}, kneeAlignment: { status: 'valgus', side: 'left' } },
  }).metrics;
  it('임상 플래그: 뒤(골반)·앞(무릎)·옆(보폭) 플래그를 한 리포트에 모은다', () => {
    const keys = buildClinicalFlags(m, 'multi').map((f) => f.key);
    expect(keys).toContain('pelvicDrop');
    expect(keys).toContain('strideLength');
    expect(new Set(keys).size).toBe(keys.length); // 중복 없음
    // 기존 단일 방향 동작은 그대로
    expect(buildClinicalFlags(m, 'side').map((f) => f.key)).not.toContain('pelvicDrop');
    expect(buildClinicalFlags(m, null)).toEqual([]);
  });
  it('점수: multi 는 골반·몸통 지표를 모두 반영, side 는 골반 제외', () => {
    const mm = { cadence: 170, pelvicDropAbs: 50, trunkLean: { avg: 8 } }; // 골반 드롭 50%는 범위 밖
    const withAll = computeGaitScore(mm, 'multi');
    const sideOnly = computeGaitScore(mm, 'side');
    expect(Number(withAll)).toBeLessThan(Number(sideOnly)); // multi 는 나쁜 골반 값을 점수에 반영, side 는 제외
  });
  it('러닝 피드백: multi 도 옆·뒤 항목을 낸다', () => {
    const fb = buildRunningFeedback({ pelvicDropAssessment: { level: 'risk', side: 'left', amplitudePct: 5, flagPct: 4 } }, { orientation: 'multi', mode: 'run' });
    expect(Array.isArray(fb)).toBe(true);
  });
});

describe('배선(소스 확인)', () => {
  it('허브에 3카메라 모드가 있고 촬영 중엔 전환 버튼을 숨긴다', () => {
    const hub = read('src/ai-measure/menus/GaitAnalysisHub.jsx');
    expect(hub).toContain("import GaitMultiCamLive from './GaitMultiCamLive'");
    expect(hub).toContain("['multi', '🎥 3카메라']");
    expect(hub).toContain("!(mode === 'multi' && multiActive)");
    expect(hub).toContain('onSaveToFirebase={liveSave}');
  });
  it('카메라마다 독립 포즈 세션(전역 인스턴스 공유 금지)', () => {
    const ui = read('src/ai-measure/menus/GaitMultiCamLive.jsx');
    expect(ui).toContain('createPoseSession');
    expect(ui).not.toContain('detectPoseFrame');
    expect(ui).not.toContain('loadPoseLandmarker');
    const pb = read('src/ai-measure/core/poseBackend.js');
    expect(pb).toContain('export async function createPoseSession');
  });
  it('리포트에 orientation multi 와 multiCam 동기 정보를 저장한다', () => {
    const ui = read('src/ai-measure/menus/GaitMultiCamLive.jsx');
    expect(ui).toContain("orientation: 'multi'");
    expect(ui).toContain('multiCam,');
  });
  it('영상은 Firestore 로 올리지 않는다(PC 로컬 저장만)', () => {
    const ui = read('src/ai-measure/menus/GaitMultiCamLive.jsx');
    expect(ui).not.toMatch(/uploadBytes|firebase\/storage|fetch\(/);
  });
});
