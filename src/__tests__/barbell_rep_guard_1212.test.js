// 2026-12-12 바벨(VBT·1RM) 렙 카운터 오인식 방지 + 궤적 한 동작 표시 + 1RM 궤적 켜기/끄기 + 녹화 fps 확보
//  실제 태블릿 녹화 영상 대조 결과(데드리프트 실제 5회 → 앱 7회 / 스쿼트 실제 3회 → 앱 5회, 7초 지점 1→0 감소)를 재현·방지한다.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { BarbellAccumulator, repGuardFor } from '../ai-measure/core/barbellBiomechanics';
import { pushTrailPoint } from '../ai-measure/core/barbell';
import { createRepTrail, drawSolidBarTrail } from '../ai-measure/core/barTrail';
import { createBarSourceSelector } from '../ai-measure/core/plateTracker';

const read = (p) => fs.readFileSync(p, 'utf8');

// y(0=위, 1=아래) 시계열 합성: 구간 목록 [{to, sec}] 을 dt 간격으로 부드럽게 이어 붙인다.
function series(start, legs, dtMs = 120) {
  const out = []; let t = 0; let y = start;
  out.push({ y, ts: t });
  legs.forEach(({ to, sec }) => {
    const n = Math.max(1, Math.round((sec * 1000) / dtMs));
    const y0 = y;
    for (let i = 1; i <= n; i++) {
      const k = i / n; const e = 0.5 - 0.5 * Math.cos(Math.PI * k);
      t += dtMs; out.push({ y: y0 + (to - y0) * e, ts: t });
    }
    y = to;
  });
  return out;
}
function run(acc, pts, cm = 200) {
  const seen = [];
  pts.forEach(({ y, ts }) => { acc.configure({ cmPerRatio: cm }); acc.push({ x: 0.5, y }, ts); seen.push(acc.live(cm).reps); });
  return seen;
}

describe('BarbellAccumulator 렙 보호 규칙 (2026-12-12)', () => {
  it('기본값은 예전 동작 그대로(규칙 꺼짐)', () => {
    const acc = new BarbellAccumulator();
    // 작은 흔들림(0.07 ≈ 화면의 7%)도 예전에는 렙으로 센다
    const pts = series(0.6, [{ to: 0.53, sec: 0.8 }, { to: 0.6, sec: 0.8 }, { to: 0.53, sec: 0.8 }, { to: 0.6, sec: 0.8 }]);
    run(acc, pts);
    acc.finish();
    expect(acc.live(200).reps).toBeGreaterThanOrEqual(1);
  });

  it('데드리프트: 바닥에서 쉬며 몸이 흔들리거나 세트 뒤 걸어 나가도 렙이 늘지 않는다(영상: 실제 5회 → 7회)', () => {
    const acc = new BarbellAccumulator();
    acc.configure(repGuardFor('deadlift'));
    // 실제 3회: 바닥(0.80) ↔ 잠금(0.48), 한 번에 약 3초
    const legs = [];
    for (let i = 0; i < 3; i++) { legs.push({ to: 0.48, sec: 1.6 }, { to: 0.48, sec: 0.4 }, { to: 0.8, sec: 1.8 }, { to: 0.8, sec: 1.5 }); }
    // 바닥에서 쉬며 몸 흔들기(0.07 ≈ 14cm) 3번 + 세트 뒤 걸어 나가며 몸 이동(0.10 ≈ 20cm)
    legs.push({ to: 0.73, sec: 0.7 }, { to: 0.8, sec: 0.7 }, { to: 0.73, sec: 0.7 }, { to: 0.8, sec: 0.7 }, { to: 0.73, sec: 0.7 }, { to: 0.8, sec: 0.7 });
    legs.push({ to: 0.7, sec: 0.8 }, { to: 0.8, sec: 0.8 });
    run(acc, series(0.8, legs));
    acc.finish();
    expect(acc.confirmedReps()).toBe(3);
    expect(acc.live(200).reps).toBe(3);
  });

  it('같은 동작을 규칙 없이 돌리면 가짜 렙이 붙는다(보호 규칙이 실제로 막고 있음을 확인)', () => {
    const acc = new BarbellAccumulator();
    const legs = [];
    for (let i = 0; i < 3; i++) { legs.push({ to: 0.48, sec: 1.6 }, { to: 0.48, sec: 0.4 }, { to: 0.8, sec: 1.8 }, { to: 0.8, sec: 1.5 }); }
    legs.push({ to: 0.73, sec: 0.7 }, { to: 0.8, sec: 0.7 }, { to: 0.73, sec: 0.7 }, { to: 0.8, sec: 0.7 });
    run(acc, series(0.8, legs));
    acc.finish();
    expect(acc.confirmedReps()).toBeGreaterThan(3);
  });

  it('스쿼트: 랙에서 바를 빼는 동작(하강 없이 상승)은 렙이 아니다(영상: 실제 3회 → 5회)', () => {
    const guarded = new BarbellAccumulator(); guarded.configure(repGuardFor('squat'));
    const legacy = new BarbellAccumulator();
    const legs = [{ to: 0.2, sec: 0.8 }, { to: 0.3, sec: 0.8 }]; // 랙에서 빼며 0.30 → 0.20(≈20cm) → 0.30
    for (let i = 0; i < 3; i++) legs.push({ to: 0.62, sec: 1.4 }, { to: 0.62, sec: 0.3 }, { to: 0.3, sec: 1.2 }, { to: 0.3, sec: 1.2 });
    const pts = series(0.3, legs);
    run(guarded, pts); guarded.finish();
    run(legacy, pts); legacy.finish();
    expect(guarded.confirmedReps()).toBe(3);
    expect(legacy.confirmedReps()).toBeGreaterThan(3);
  });

  it('종목 탭을 스쿼트로 둔 채 바닥에서 시작하는 데드리프트도 첫 렙을 놓치지 않는다(영상: 데드·벤치 탭이 스쿼트로 남아 있었음)', () => {
    const acc = new BarbellAccumulator(); acc.configure(repGuardFor('squat'));
    const legs = [];
    for (let i = 0; i < 5; i++) legs.push({ to: 0.48, sec: 1.5 }, { to: 0.48, sec: 0.4 }, { to: 0.8, sec: 1.6 }, { to: 0.8, sec: 1.2 });
    run(acc, series(0.8, legs)); acc.finish();
    expect(acc.confirmedReps()).toBe(5);
  });

  it('보호 규칙이 켜져 있어도 정상 렙은 놓치지 않는다(스쿼트 5회·벤치 5회·데드 5회)', () => {
    [['squat', 0.3, 0.62], ['bench_press', 0.35, 0.6], ['deadlift', 0.8, 0.48]].forEach(([ex, a, b]) => {
      const acc = new BarbellAccumulator(); acc.configure(repGuardFor(ex));
      const legs = [];
      for (let i = 0; i < 5; i++) {
        if (ex === 'deadlift') legs.push({ to: b, sec: 1.5 }, { to: b, sec: 0.4 }, { to: a, sec: 1.6 }, { to: a, sec: 0.8 });
        else legs.push({ to: b, sec: 1.4 }, { to: b, sec: 0.3 }, { to: a, sec: 1.2 }, { to: a, sec: 0.8 });
      }
      run(acc, series(a, legs)); acc.finish();
      expect(acc.confirmedReps(), ex).toBe(5);
    });
  });

  it('live().repsConfirmed 는 확정된 렙만 센다(reps 는 올라가는 중인 렙을 미리 +1)', () => {
    const acc = new BarbellAccumulator(); acc.configure(repGuardFor('deadlift'));
    // 바닥 → 올라가는 중(아직 잠금 전)
    const pts = series(0.8, [{ to: 0.48, sec: 1.6 }]);
    run(acc, pts.slice(0, Math.floor(pts.length * 0.7)));
    const lv = acc.live(200);
    expect(lv.repsConfirmed).toBe(0);
    expect(lv.reps).toBe(1);
  });
});

describe('궤적 표시 필터 — 처리 fps 가 낮을 때 (2026-12-12)', () => {
  it('maxSpeed: 4fps(250ms 간격)에서 정상적인 빠른 이동은 받아들이고, 예전 방식은 걸러낸다', () => {
    const last = [{ x: 0.5, y: 0.6, ts: 0 }];
    const legacyTrail = last.map(p => ({ ...p }));
    const newTrail = last.map(p => ({ ...p }));
    const p = { x: 0.5, y: 0.35 }; // 0.25 이동 / 250ms = 1.0/초
    expect(pushTrailPoint(legacyTrail, { skipped: 0 }, p, 250, { keepMs: 5000 })).toBe(false);
    const st = { skipped: 0 };
    expect(pushTrailPoint(newTrail, st, p, 250, { keepMs: 5000, maxSpeed: 1.2, gapMs: 700 })).toBe(true);
    expect(st.broke).toBe(false);
  });

  it('순간이동(다른 물체로 옮겨 탐)은 한도까지 걸러내고, 억지로 받아들일 때는 선을 끊는다', () => {
    const trail = [{ x: 0.5, y: 0.6, ts: 0 }];
    const st = { skipped: 0 };
    const opts = { keepMs: 5000, maxSpeed: 1.2, gapMs: 700 };
    expect(pushTrailPoint(trail, st, { x: 0.1, y: 0.1 }, 120, opts)).toBe(false);
    expect(pushTrailPoint(trail, st, { x: 0.1, y: 0.1 }, 240, opts)).toBe(false);
    expect(pushTrailPoint(trail, st, { x: 0.1, y: 0.1 }, 360, opts)).toBe(false);
    expect(pushTrailPoint(trail, st, { x: 0.1, y: 0.1 }, 480, opts)).toBe(true);
    expect(st.broke).toBe(true);
  });

  it('긴 공백(원판을 놓쳤다 다시 잡음) 뒤 첫 점은 선을 끊는다', () => {
    const trail = [{ x: 0.5, y: 0.6, ts: 0 }];
    const st = { skipped: 0 };
    expect(pushTrailPoint(trail, st, { x: 0.52, y: 0.58 }, 1500, { keepMs: 5000, maxSpeed: 1.2, gapMs: 700 })).toBe(true);
    expect(st.broke).toBe(true);
  });

  it('옵션을 안 주면 예전 동작과 같다', () => {
    const trail = [{ x: 0.5, y: 0.6, ts: 0 }];
    const st = { skipped: 0 };
    expect(pushTrailPoint(trail, st, { x: 0.52, y: 0.58 }, 33)).toBe(true);
    expect(st.broke).toBe(false);
  });
});

describe('한 동작(렙) 단위 궤적 (2026-12-12)', () => {
  it('렙이 끝난 뒤 다음 동작은 끝난 지점에서 이어 시작한다(정지 구간 점은 버린다)', () => {
    const t = createRepTrail();
    for (let i = 0; i < 30; i++) t.push({ x: 0.5, y: 0.8 - i * 0.01 }, i * 100, 0); // 올라가는 중
    t.push({ x: 0.5, y: 0.5 }, 3000, 1); // 확정 렙 +1
    for (let i = 0; i < 12; i++) t.push({ x: 0.5, y: 0.5 }, 3100 + i * 100, 1); // 위에서 정지
    const frozen = t.points().length;
    expect(t.isFinished()).toBe(true);
    // 내려가기 시작
    for (let i = 0; i < 12; i++) t.push({ x: 0.5, y: 0.5 + i * 0.02 }, 4300 + i * 100, 1);
    expect(t.isFinished()).toBe(false);
    const pts = t.points();
    expect(pts.length).toBeLessThan(frozen);
    // 새 궤적의 첫 점은 위(끝난 지점 근처)에서 시작해야 한다 — 내려가는 앞부분이 잘리지 않음
    expect(pts[0].y).toBeLessThan(0.55);
    expect(pts[pts.length - 1].y).toBeGreaterThan(pts[0].y);
  });

  it('끊김(brk) 표시는 궤적에 보존되고, 그릴 때 구간을 나눠 가로지르는 선을 긋지 않는다', () => {
    const t = createRepTrail();
    t.push({ x: 0.5, y: 0.7 }, 0, 0);
    t.push({ x: 0.5, y: 0.6 }, 100, 0);
    t.push({ x: 0.1, y: 0.1, brk: true }, 200, 0);
    t.push({ x: 0.1, y: 0.2 }, 300, 0);
    const pts = t.points();
    expect(pts[2].brk).toBe(true);
    const calls = [];
    const ctx = new Proxy({}, { get: (_, k) => (k === 'save' || k === 'restore' ? () => {} : (...a) => { calls.push([k, a]); }), set: () => true });
    drawSolidBarTrail(ctx, pts, 100, 100, {});
    const moves = calls.filter(([k]) => k === 'moveTo').length;
    // 외곽선 + 본선 = 2회 그리기 × 구간 2개 = moveTo 4회
    expect(moves).toBe(4);
    // 끊긴 뒤 구간은 새 시작점(10,10)에서 moveTo 로 시작해야 한다(이어 그리지 않음)
    const starts = calls.filter(([k]) => k === 'moveTo').map(([, a]) => `${Math.round(a[0])},${Math.round(a[1])}`);
    expect(starts).toContain('10,10');
    expect(starts).toContain('50,70');
  });
});

describe('바 위치 출처 — 렙을 센 뒤에는 손목으로 되돌아가지 않는다 (2026-12-12)', () => {
  const mk = () => {
    const sel = createBarSourceSelector({ plateConfirmMs: 0, plateLostMs: 1000 });
    sel.begin(0);
    const base = { plateLocked: true, plateHistory: () => [{ x: 0.5, y: 0.5, ts: 100 }], toMeasure: (p) => p, hasCandidates: true, wristBar: { x: 0.4, y: 0.5 }, wristRaw: { x: 0.4, y: 0.5 } };
    const first = sel.step(100, { ...base, plateBar: { x: 0.5, y: 0.5 }, plateRaw: { x: 0.5, y: 0.5 } });
    expect(first.reset).toBe(true);
    expect(sel.source()).toBe('plate');
    return { sel, base };
  };
  it('keepPlate 없이 원판을 오래 놓치면(예전 동작) 손목으로 되돌아가 누적기를 처음부터 다시 계산', () => {
    const { sel, base } = mk();
    let r;
    for (let i = 1; i <= 30; i++) r = sel.step(100 + i * 100, { ...base, plateBar: null, plateRaw: null });
    expect(sel.demoted()).toBe(true);
    expect(sel.source()).toBe('wrist');
    expect(r).toBeTruthy();
  });
  it('keepPlate=true 면 원판을 놓쳐도 손목으로 되돌아가지 않고 lost 로 멈춘다', () => {
    const { sel, base } = mk();
    let r;
    for (let i = 1; i <= 30; i++) r = sel.step(100 + i * 100, { ...base, plateBar: null, plateRaw: null, keepPlate: true });
    expect(sel.demoted()).toBe(false);
    expect(sel.source()).toBe('plate');
    expect(r.lost).toBe(true);
    expect(r.reset).toBe(false);
    // 다시 잡히면 이어서 쓴다
    const back = sel.step(5000, { ...base, plateBar: { x: 0.5, y: 0.4 }, plateRaw: { x: 0.5, y: 0.4 }, keepPlate: true });
    expect(back.points.length).toBe(1);
    expect(back.lost).toBe(false);
  });
});

describe('화면 연결 (소스 확인)', () => {
  const vbt = read('src/ai-measure/menus/VbtMeasure.jsx');
  const one = read('src/ai-measure/menus/OneRMEstimate.jsx');
  it('VBT·1RM 모두 종목별 렙 보호 규칙과 keepPlate 를 쓴다', () => {
    [vbt, one].forEach((src) => {
      expect(src).toMatch(/repGuardFor\(/);
      expect(src).toMatch(/keepPlate: .*confirmedReps\(\) > 0/);
      expect(src).toMatch(/\.configure\(\{ cmPerRatio/);
    });
  });
  it('궤적은 확정된 렙 수로 한 동작씩 나누고(예전: 올라가는 중 미리 +1 된 값 → 중간에 궤적이 잘림), 끊김 표시를 단다', () => {
    [vbt, one].forEach((src) => {
      expect(src).toMatch(/repTrailRef\.current\.push\([^)]*confirmedReps\(\)\)/);
      expect(src).toMatch(/brk: true/);
      expect(src).toMatch(/maxSpeed: TRAIL_MAX_SPEED/);
    });
  });
  it('1RM 에도 궤적 켜기/끄기 버튼이 있고 화면·녹화 영상 모두에 적용된다', () => {
    expect(one).toMatch(/data-testid="onerm-trail-toggle"/);
    expect(one).toMatch(/trailOnRef\.current = !trailOnRef\.current/);
    expect(one).toMatch(/if \(!canvas \|\| !trailOnRef\.current \|\| !countingRef\.current/); // 화면
    expect(one).toMatch(/trailOnRef\.current && countingRef\.current && trailRef\.current\.length > 1/); // 녹화
    expect(one).toMatch(/coverMapPath\(trailRef\.current/);
  });
  it('1RM 녹화 영상의 평균속도는 거리 스케일을 넘겨 계산한다(예전: 항상 "--") + 게이지는 우상단', () => {
    expect(one).toMatch(/accRef\.current\.live\(scaleFnRef\.current\?\.\(\) \?\? null\)/);
    expect(one).toMatch(/gaugePlacement: 'corner'/);
  });
  it('녹화 중 포즈 인식 사이 휴식(녹화 fps 확보)과 실제 녹화 fps 표시', () => {
    [vbt, one].forEach((src) => {
      expect(src).toMatch(/minGapRef: poseGapRef/);
      expect(src).toMatch(/RECORD_POSE_GAP_MS/);
      expect(src).toMatch(/녹화 \$\{recFps \?\? '…'\}fps/);
    });
    const engine = read('src/ai-measure/core/usePoseEngine.js');
    expect(engine).toMatch(/minGapRef\?\.current/);
    const sink = read('src/ai-measure/core/recordSink.js');
    expect(sink).toMatch(/export const RECORD_POSE_GAP_MS = \d+/);
  });
});

// y(0=위, 1=아래), cm 200 기준 0.1 = 20cm
describe('올림픽 리프트: 바닥으로 돌아온 뒤의 상승만 렙 (2026-12-12 클린 영상)', () => {
  // 영상: 클린 2회(바닥 당김 → 캐치 스쿼트 → 일어서기 → 바닥으로 내림)를 3회로 셌다 — 일어서기 상승이 한 렙으로 잡혔다.
  const cleanLegs = (n, floor = 0.85) => {
    const legs = [{ to: floor, sec: 1.2 }];
    for (let i = 0; i < n; i++) {
      legs.push(
        { to: 0.45, sec: 0.9 },     // 바닥에서 당겨 올림(80cm)
        { to: 0.62, sec: 0.5 },     // 캐치 스쿼트로 내려앉음(34cm)
        { to: 0.62, sec: 0.3 },
        { to: 0.42, sec: 1.0 },     // 일어서기(40cm — 최소 가동범위·일관성 기준은 통과하는 크기)
        { to: 0.42, sec: 0.6 },
        { to: floor, sec: 1.2 },    // 바닥으로 내림
        { to: floor, sec: 1.5 },    // 다음 렙 준비
      );
    }
    return legs;
  };

  it('규칙을 끄면(예전 동작) 클린 1회가 2회로 센다 — 문제 재현', () => {
    const acc = new BarbellAccumulator();
    acc.configure({ ...repGuardFor('clean'), requireReturnToBase: false });
    run(acc, series(0.85, cleanLegs(1)));
    acc.finish();
    expect(acc.confirmedReps()).toBeGreaterThanOrEqual(2);
  });

  it('클린 2회 = 2렙. 일어서기 상승은 세지 않고, 화면 표시(+1 미리보기)도 부풀지 않는다', () => {
    const acc = new BarbellAccumulator();
    acc.configure(repGuardFor('clean'));
    const seen = run(acc, series(0.85, cleanLegs(2)));
    acc.finish();
    expect(acc.confirmedReps()).toBe(2);
    expect(acc.live(200).reps).toBe(2);
    expect(Math.max(...seen)).toBe(2);
  });

  it('스내치·클린&저크도 같은 규칙: 캐치에서 일어서기·저크 상승은 렙이 아니다', () => {
    for (const ex of ['snatch', 'clean_jerk']) {
      const acc = new BarbellAccumulator();
      acc.configure(repGuardFor(ex));
      const legs = cleanLegs(2);
      // 저크: 일어선 뒤 머리 위로 밀어올림(어깨 높이에서 출발하는 큰 상승)
      const withJerk = [];
      for (const l of legs) { withJerk.push(l); if (l.to === 0.42 && l.sec === 0.6) withJerk.push({ to: 0.12, sec: 0.5 }, { to: 0.12, sec: 0.5 }, { to: 0.42, sec: 0.6 }); }
      run(acc, series(0.85, withJerk));
      acc.finish();
      expect(acc.confirmedReps()).toBe(2);
    }
  });

  it('행 클린(중간 높이에서 시작하는 반복)은 출발 높이가 같으니 전부 센다', () => {
    const acc = new BarbellAccumulator();
    acc.configure(repGuardFor('clean'));
    const legs = [{ to: 0.62, sec: 1.0 }];
    for (let i = 0; i < 3; i++) legs.push({ to: 0.32, sec: 0.8 }, { to: 0.5, sec: 0.5 }, { to: 0.34, sec: 0.8 }, { to: 0.62, sec: 1.2 }, { to: 0.62, sec: 1.2 });
    run(acc, series(0.62, legs));
    acc.finish();
    expect(acc.confirmedReps()).toBe(3);
  });

  it('출발 높이가 렙마다 조금(±0.05) 달라도(바닥 닿는 위치 차이) 센다', () => {
    const acc = new BarbellAccumulator();
    acc.configure(repGuardFor('clean'));
    const legs = [];
    [0.85, 0.82, 0.87, 0.84].forEach((fl) => legs.push({ to: fl, sec: 1.2 }, { to: fl, sec: 1.2 }, { to: 0.45, sec: 0.9 }, { to: 0.45, sec: 0.4 }));
    legs.push({ to: 0.85, sec: 1.2 });
    run(acc, series(0.85, legs));
    acc.finish();
    expect(acc.confirmedReps()).toBe(4);
  });

  it('종목별 규칙: 올림픽 3종만 켜고 나머지는 그대로', () => {
    for (const ex of ['snatch', 'clean', 'clean_jerk']) expect(repGuardFor(ex).requireReturnToBase).toBe(true);
    for (const ex of ['squat', 'deadlift', 'bench_press', 'unknown']) expect(repGuardFor(ex).requireReturnToBase).toBeFalsy();
  });
});
