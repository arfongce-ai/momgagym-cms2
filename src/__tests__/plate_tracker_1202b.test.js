// [2026-12-02 밤] 원판 원형 추적기 — 합성 그림(더미)으로 확인. 회원 영상은 쓰지 않는다.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import {
  detectCircles, refineCircle, createPlateTracker, createBarSourceSelector, ringSignature, pickOuterRadius,
  smoothTrack, frameDiff, decimateTrack, detectPlateNear, hubCheck, HUB_OK, plateHintFromPose, pickPlateAt,
} from '../ai-measure/core/plateTracker';

const W = 216, H = 288;

// 결정적 의사난수(테스트 재현성)
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** 배경(밝은 벽 + 어두운 바닥 + 랙 기둥 같은 세로 막대) 위에 원판들을 그린 흑백 그림 */
function scene(plates, { seed = 1, noise = 6, upright = null } = {}) {
  const g = new Float32Array(W * H);
  const rand = rng(seed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = y < H * 0.62 ? 170 : 60;                    // 벽 / 바닥
    if (x > 18 && x < 30) v = 35;                         // 랙 기둥(어두운 세로 막대)
    if (x > 150 && x < 158 && y < H * 0.62) v = 45;
    if (upright && x >= upright[0] && x < upright[1]) v = 30;   // 원판 바로 옆을 지나는 랙 기둥(어두움)
    g[y * W + x] = v + (rand() - 0.5) * noise;
  }
  for (const p of plates) {
    for (let y = Math.max(0, Math.floor(p.cy - p.r - 1)); y <= Math.min(H - 1, p.cy + p.r + 1); y++) {
      for (let x = Math.max(0, Math.floor(p.cx - p.r - 1)); x <= Math.min(W - 1, p.cx + p.r + 1); x++) {
        const d = Math.hypot(x - p.cx, y - p.cy);
        if (d > p.r) continue;
        let v = p.body;
        // 흰 글자 링(0.65~0.85r) — 글자처럼 끊어진 조각
        if (p.letters && d > p.r * 0.65 && d < p.r * 0.85) {
          const a = Math.atan2(y - p.cy, x - p.cx) + (p.rot || 0);
          if (Math.sin(a * 9) > 0.1) v = 215;
        }
        if (!p.noHub && d < p.r * 0.12) v = 200;           // 허브(슬리브 끝)
        g[y * W + x] = v;
      }
    }
  }
  return g;
}

const blackPlate = (cx, cy, extra = {}) => ({ cx, cy, r: 36, body: 28, letters: true, ...extra });
const storagePlate = (cx, cy) => ({ cx, cy, r: 30, body: 205, letters: false }); // 랙에 세워 둔 밝은 색 원판(안 움직임)

describe('원 검출', () => {
  it('검정 원판(흰 글자 링)도 찾고, 반지름은 글자 링이 아니라 바깥 테두리(±6%)', () => {
    const g = scene([blackPlate(80, 90)]);
    const c = detectCircles(g, W, H);
    const hit = c.find((q) => Math.hypot(q.cx - 80, q.cy - 90) < 5);
    expect(hit).toBeTruthy();
    expect(Math.abs(hit.r - 36) / 36).toBeLessThan(0.06);
  });
  it('반지름 지지도에서 가장 바깥의 뚜렷한 봉우리를 고른다', () => {
    const sup = new Float32Array(60);
    sup[24] = 0.5; sup[23] = 0.3; sup[25] = 0.3;   // 안쪽 링(더 진함)
    sup[36] = 0.3; sup[35] = 0.2; sup[37] = 0.2;   // 바깥 테두리(절반 이상)
    sup[50] = 0.1;                                  // 약한 잡음
    expect(Math.round(pickOuterRadius(sup, 10, 55).r)).toBe(36);
  });
  it('프레임별 재추정: 조금 움직인 원판을 소수점 위치로 다시 찾는다', () => {
    const g = scene([blackPlate(81.5, 97.25)]);
    const r = refineCircle(g, W, H, { cx: 80, cy: 90, r: 36 }, { search: 20, reRadius: true, reRadiusLo: 0.7, reRadiusHi: 1.45 });
    expect(Math.abs(r.cx - 81.5)).toBeLessThan(1.2);
    expect(Math.abs(r.cy - 97.25)).toBeLessThan(1.2);
  });
});

describe('추적·잠금', () => {
  // 바벨 원판이 위아래로 움직이고(벤치 1렙), 랙의 원판은 가만히 있다
  const frames = [];
  for (let i = 0; i <= 60; i++) {
    const y = 90 + 45 * (1 - Math.cos((i / 30) * Math.PI)) / 2;   // 90 → 135 → 90
    frames.push({ y, g: scene([blackPlate(85, y, { rot: i * 0.01 }), storagePlate(180, 200)], { seed: i + 3 }) });
  }
  it('움직이는 원판만 잠그고(랙 원판은 탈락), 위치를 따라간다', () => {
    const tr = createPlateTracker();
    let lockedAt = -1;
    const errs = [];
    frames.forEach((f, i) => {
      if (!tr.isLocked() && i % 2 === 0) tr.scan(f.g, W, H);
      const c = tr.update(f.g, W, H, i * 33);
      if (c?.locked && lockedAt < 0) lockedAt = i;
      if (c?.locked) errs.push(Math.abs(c.y * H - f.y));
    });
    expect(lockedAt).toBeGreaterThan(0);
    expect(lockedAt).toBeLessThan(20);
    const cur = tr.current();
    expect(Math.abs(cur.x * W - 85)).toBeLessThan(3);           // 랙 원판(180,200)이 아님
    expect(Math.max(...errs)).toBeLessThan(3);                  // 1px ≈ 0.6cm
    expect(Math.abs(cur.r - 36) / 36).toBeLessThan(0.06);       // 거리 기준(450mm)이 바깥 테두리에 걸림
    // 잠기기 전 기록도 남아 있어 첫 렙 앞부분을 잃지 않는다
    expect(tr.history(0)[0].ts).toBeLessThan(lockedAt * 33);
  });
  it('가만히 있는 원판만 있으면 잠그지 않는다', () => {
    const tr = createPlateTracker();
    for (let i = 0; i < 30; i++) {
      const g = scene([storagePlate(100, 100)], { seed: i + 50 });
      if (i % 2 === 0) tr.scan(g, W, H);
      tr.update(g, W, H, i * 33);
    }
    expect(tr.isLocked()).toBe(false);
    expect(tr.current()).toBeTruthy();    // 후보로는 보인다(흰 점선 고리)
  });
  it('눌러서 고르면 움직임 확인 없이 바로 잠긴다', () => {
    const tr = createPlateTracker();
    const g = scene([blackPlate(85, 90)]);
    const c = detectCircles(g, W, H)[0];
    expect(tr.forceLock(c)).toBe(true);
    expect(tr.update(g, W, H, 0).locked).toBe(true);
  });
  it('링 밝기 지문은 원판이 돌아가도 거의 같다', () => {
    const a = ringSignature(scene([blackPlate(85, 90, { rot: 0 })]), W, H, 85, 90, 36);
    const b = ringSignature(scene([blackPlate(85, 90, { rot: 0.4 })]), W, H, 85, 90, 36);
    a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(25));
  });
});

describe('잠금 오인·저fps 보정(2026-12-03 영상)', () => {
  const weak = (cx, cy) => ({ cx, cy, r: 38, body: 150, letters: false });   // 몸통처럼 대비가 약한 큰 원(먼저 움직임)
  it('약한 원이 먼저 움직여 잠겨도, 뚜렷한 원판이 움직이면 원판으로 갈아탄다', () => {
    const tr = createPlateTracker();
    let id = 0;
    for (let i = 0; i <= 70; i++) {
      const wy = 60 + 40 * Math.min(1, i / 16);                         // 약한 원: 처음부터 아래로 움직임
      const py = i < 24 ? 165 : 165 - 90 * Math.min(1, (i - 24) / 14);  // 원판: 24프레임부터 위로
      const g = scene([weak(110, wy), blackPlate(70, py, { rot: i * 0.02 })], { seed: i + 11 });
      if (!tr.isLocked() && i % 2 === 0) tr.scan(g, W, H);
      tr.update(g, W, H, i * 100);
      id = i;
    }
    const cur = tr.current();
    expect(tr.isLocked()).toBe(true);
    expect(Math.abs(cur.x * W - 70)).toBeLessThan(4);
    expect(Math.abs(cur.y * H - 75)).toBeLessThan(5);
    expect(id).toBe(70);
  });
  it('저fps(4fps 화면녹화처럼 한 프레임에 반지름 가까이 이동)에서도 원판을 놓치지 않고 따라간다', () => {
    const tr = createPlateTracker();
    let lost = 0, n = 0;
    for (let i = 0; i <= 40; i++) {
      const y = 150 - 80 * (1 - Math.cos((i / 20) * Math.PI)) / 2;     // 20프레임에 70px 오르내림(≈ 프레임당 최대 5px×… 가속 구간 큼)
      const g = scene([blackPlate(85, y, { rot: i * 0.3 }), storagePlate(180, 200)], { seed: i + 5 });
      if ((!tr.isLocked() || tr.current()?.lost) && i % 2 === 0) tr.scan(g, W, H);
      const c = tr.update(g, W, H, i * 250);
      if (c?.locked) { n += 1; if (c.lost) lost += 1; }
    }
    expect(n).toBeGreaterThan(20);
    expect(lost / n).toBeLessThan(0.15);
  });
});

describe('사람 기준 원판 찾기(2026-12-03 실제 영상: 머리·몸통 곡선·배경 원 오인)', () => {
  const ring = (cx, cy, r, extra = {}) => ({ cx, cy, r, body: 28, letters: true, ...extra });
  it('손목 근처·사람 키 비율에 맞고 정중앙 슬리브가 있는 원만 원판 후보', () => {
    // 손목(85,120) 근처 원판, 멀리 같은 크기 원판(랙), 손목 근처 작은 원(머리 크기), 손목 근처 슬리브 없는 큰 원(몸통 곡선)
    const g = scene([ring(85, 130, 36), ring(190, 60, 36), ring(115, 95, 12), ring(60, 200, 34, { noHub: true })], { seed: 7 });
    const cs = detectPlateNear(g, W, H, { anchors: [{ x: 85, y: 120 }], rMin: 26, rMax: 84 });
    expect(cs.length).toBeGreaterThan(0);
    expect(Math.abs(cs[0].cx - 85)).toBeLessThan(3);
    expect(Math.abs(cs[0].cy - 130)).toBeLessThan(3);
    expect(cs.every((c) => Math.hypot(c.cx - 190, c.cy - 60) > 20)).toBe(true);
  });
  it('슬리브 없는 원은 hubCheck 를 통과하지 못한다', () => {
    const g = scene([ring(85, 130, 36), ring(190, 140, 36, { noHub: true })], { seed: 9 });
    expect(HUB_OK(hubCheck(g, W, H, { cx: 85, cy: 130, r: 36 }))).toBe(true);
    expect(HUB_OK(hubCheck(g, W, H, { cx: 190, cy: 140, r: 36 }))).toBe(false);
  });
  it('손목 힌트로 잠그고 따라가며, 사람이 잠깐 안 잡혀도 이어 간다(저fps)', () => {
    const tr = createPlateTracker();
    let tracked = 0;
    for (let i = 0; i <= 40; i++) {
      const y = 170 - 90 * (1 - Math.cos((i / 20) * Math.PI)) / 2;
      const g = scene([ring(90, y, 36, { rot: i * 0.3 }), ring(190, 60, 36)], { seed: i + 21 });
      const noPose = i >= 18 && i <= 21;                       // 원판이 몸을 가려 사람 인식 끊김
      const hint = noPose ? { anchors: [], bodyPx: 0 } : { anchors: [{ x: 92, y: y - 25 }], bodyPx: 200 };
      const c = tr.update(g, W, H, i * 250, hint);
      if (c?.locked && !c.lost) { tracked += 1; expect(Math.abs(c.x * W - 90)).toBeLessThan(4); expect(Math.abs(c.y * H - y)).toBeLessThan(5); }
    }
    expect(tracked).toBeGreaterThan(34);
  });
  it('손목에서 멀어진 원을 잡고 있으면 풀고 손목 근처 원판을 다시 잡는다', () => {
    const tr = createPlateTracker();
    // 처음엔 랙 원판만 보이고 손목이 그 옆 → 잠긴 뒤, 손목이 다른 원판 쪽으로 가면 갈아탄다
    for (let i = 0; i < 6; i++) tr.update(scene([ring(190, 60, 36), ring(80, 190, 36)], { seed: i + 41 }), W, H, i * 200, { anchors: [{ x: 190, y: 55 }], bodyPx: 200 });
    expect(Math.abs(tr.current().x * W - 190)).toBeLessThan(4);
    for (let i = 6; i < 20; i++) tr.update(scene([ring(190, 60, 36), ring(80, 190, 36)], { seed: i + 41 }), W, H, i * 200, { anchors: [{ x: 82, y: 180 }], bodyPx: 200 });
    expect(Math.abs(tr.current().x * W - 80)).toBeLessThan(4);
  });
  it('화면을 누르면 누른 원판을 사람 키 범위로 찾는다(어두운 원판·슬리브 확인 없이)', () => {
    const g = scene([ring(120, 150, 40, { noHub: true })], { seed: 3 });
    const c = pickPlateAt(g, W, H, 125, 145, { rMin: 26, rMax: 84 });
    expect(c).not.toBeNull();
    expect(Math.abs(c.cx - 120)).toBeLessThan(4);
    expect(Math.abs(c.r - 40) / 40).toBeLessThan(0.15);
  });
  it('포즈 → 힌트: 손목 중점·코~발목 길이(px), 손목 없으면 빈 힌트', () => {
    const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5 }));
    lms[0] = { x: 0.5, y: 0.1 }; lms[27] = { x: 0.5, y: 0.9 }; lms[28] = { x: 0.5, y: 0.9 };
    lms[15] = { x: 0.4, y: 0.5 }; lms[16] = { x: 0.6, y: 0.5 };
    const hnt = plateHintFromPose(lms, 200, 300);
    expect(hnt.anchors[0]).toEqual({ x: 100, y: 150 });
    expect(hnt.bodyPx).toBeCloseTo(240, 5);
    expect(plateHintFromPose(null, 200, 300)).toEqual({ anchors: [], bodyPx: 0 });
  });
  it('VBT·1RM 은 사람 기준 힌트를 넘기고 포즈는 1명만 찾는다, 스켈레톤을 화면에 그린다', () => {
    const vbt = fs.readFileSync('src/ai-measure/menus/VbtMeasure.jsx', 'utf8');
    const orm = fs.readFileSync('src/ai-measure/menus/OneRMEstimate.jsx', 'utf8');
    const eng = fs.readFileSync('src/ai-measure/core/usePoseEngine.js', 'utf8');
    for (const s of [vbt, orm]) { expect(s).toContain('plateHintFromPose(rawLms, gf.w, gf.h)'); expect(s).toContain('maxPoses: 1'); expect(s).not.toContain('tr.scan('); }
    expect(vbt).toContain('pickPlateAt(');
    expect(vbt).toContain('drawLiveSkeleton(ctx');
    expect(eng).toContain('numPoses: maxPoses');
  });
});

describe('바 위치 출처 선택(한 세트 안에서 섞지 않음)', () => {
  const toMeasure = (p) => ({ x: p.x, y: p.y });
  it('원판이 확정되면 녹화 시작 이후 원판 기록을 처음부터 다시 넣는다(reset + 재생)', () => {
    const sel = createBarSourceSelector();
    sel.begin(1000);
    expect(sel.step(1033, { hasCandidates: true, wristBar: { x: 0.5, y: 0.5 }, wristRaw: { x: 0.5, y: 0.5 } }).waiting).toBe(true);
    const hist = [{ x: 0.4, y: 0.3, ts: 900 }, { x: 0.4, y: 0.32, ts: 1033 }, { x: 0.4, y: 0.35, ts: 1066 }];
    const lockArgs = { plateLocked: true, plateHistory: (since) => hist.filter((h) => h.ts >= since), toMeasure, hasCandidates: true };
    expect(sel.step(1066, lockArgs).reset).toBe(false);   // 잠금 직후엔 아직 확인 중(0.3초)
    const r = sel.step(1400, lockArgs);
    expect(r.reset).toBe(true);
    expect(r.points.map((p) => p.ts)).toEqual([1033, 1066]);   // 녹화 시작(1000) 전 기록은 제외
    expect(sel.source()).toBe('plate');
    expect(sel.step(1100, { plateLocked: true, plateBar: { x: 0.4, y: 0.36 }, plateRaw: { x: 0.4, y: 0.36 } }).points).toHaveLength(1);
    expect(sel.step(1133, { plateLocked: true, plateBar: null, wristBar: { x: 0.5, y: 0.5 } }).lost).toBe(true); // 원판을 놓친 프레임에 손목을 섞지 않음
  });
  it('원판 후보가 없으면 2초 뒤 손목으로(모아 둔 손목 기록 재생)', () => {
    const sel = createBarSourceSelector();
    sel.begin(0);
    for (let t = 33; t < 2000; t += 33) expect(sel.step(t, { hasCandidates: false, wristBar: { x: 0.5, y: 0.5 + t / 1e5 }, wristRaw: { x: 0.5, y: 0.5 } }).waiting).toBe(true);
    const r = sel.step(2010, { hasCandidates: false, wristBar: { x: 0.5, y: 0.52 }, wristRaw: { x: 0.5, y: 0.52 } });
    expect(r.reset).toBe(true);
    expect(r.points.length).toBeGreaterThan(50);
    expect(sel.source()).toBe('wrist');
  });
  it('후보는 있지만 6초가 지나도 확정이 안 되면 손목, 그 뒤 원판이 확정되면 원판으로 바꿔 다시 계산', () => {
    const sel = createBarSourceSelector();
    sel.begin(0);
    let r;
    for (let t = 33; t <= 6033; t += 33) r = sel.step(t, { hasCandidates: true, wristBar: { x: 0.5, y: 0.5 }, wristRaw: { x: 0.5, y: 0.5 } });
    expect(sel.source()).toBe('wrist');
    sel.step(7000, { plateLocked: true, plateHistory: () => [{ x: 0.4, y: 0.3, ts: 6900 }], toMeasure });
    r = sel.step(7400, { plateLocked: true, plateHistory: () => [{ x: 0.4, y: 0.3, ts: 6900 }], toMeasure });
    expect(r.reset).toBe(true);
    expect(sel.source()).toBe('plate');
  });
  it('스쳐 지나간 가짜 잠금(0.3초 미만)은 무시하고 손목을 유지한다', () => {
    const sel = createBarSourceSelector();
    sel.begin(0);
    for (let t = 33; t <= 6033; t += 33) sel.step(t, { hasCandidates: true, plateLocked: t > 6000 && t < 6100, wristBar: { x: 0.5, y: 0.5 }, wristRaw: { x: 0.5, y: 0.5 } });
    expect(sel.source()).toBe('wrist');
    sel.step(6100, { plateLocked: false, hasCandidates: true, wristBar: { x: 0.5, y: 0.5 }, wristRaw: { x: 0.5, y: 0.5 } });
    expect(sel.source()).toBe('wrist');
  });
  it('원판을 쓰다가 2.5초 넘게 못 잡으면 손목 기록 전체로 되돌아가고, 그 뒤 다시 잠가도 원판으로 안 바꾼다', () => {
    const sel = createBarSourceSelector();
    sel.begin(0);
    const w = (t) => ({ wristBar: { x: 0.5, y: 0.5 + t / 1e5 }, wristRaw: { x: 0.5, y: 0.5 + t / 1e5 } });
    const hist = [{ x: 0.3, y: 0.4, ts: 100 }];
    for (let t = 33; t <= 400; t += 33) sel.step(t, { hasCandidates: true, plateLocked: true, plateHistory: () => hist, toMeasure, ...w(t) });
    expect(sel.source()).toBe('plate');
    let r;
    for (let t = 433; t <= 2800; t += 33) { r = sel.step(t, { hasCandidates: true, plateLocked: false, plateBar: null, ...w(t) }); expect(r.lost).toBe(true); }
    r = sel.step(3000, { hasCandidates: true, plateLocked: false, plateBar: null, ...w(3000) });
    expect(r.reset).toBe(true);
    expect(r.points.length).toBeGreaterThan(50);   // 시작부터의 손목 기록 전체
    expect(sel.source()).toBe('wrist');
    expect(sel.demoted()).toBe(true);
    for (let t = 3033; t <= 4000; t += 33) sel.step(t, { hasCandidates: true, plateLocked: true, plateHistory: () => hist, toMeasure, ...w(t) });
    expect(sel.source()).toBe('wrist');
  });
});

describe('VbtMeasure 배선', () => {
  const src = fs.readFileSync('src/ai-measure/menus/VbtMeasure.jsx', 'utf8');
  it('매 프레임 축소 흑백 1장으로 원판 추적(원본 해상도 색 추적 제거 — 처리 7~8fps 원인)', () => {
    expect(src).toContain('grabGrayFrame(_video, grayRef.current, PLATE_FRAME_PX)');
    expect(src).not.toContain('createMultiTracker');
    expect(src).not.toContain('scanPlateDisc');
  });
  it('세트 시작 때 출처 선택을 초기화하고 결과에 출처를 남긴다', () => {
    expect(src).toContain('barSelRef.current.begin(performance.now())');
    expect(src).toContain("barSource: barSelRef.current.source()");
  });
});

describe('고속영상 정밀도 보조', () => {
  it('영위상 2차 평활: 240fps 위치 떨림이 순간속도를 부풀리지 않고, 실제 최고속도는 거의 그대로', () => {
    const rand = rng(7);
    const pts = [];
    for (let i = 0; i <= 480; i++) {   // 2초, 240fps, 진폭 0.2(화면 높이 비율), 주기 1초
      const ts = i * (1000 / 240);
      // 위치 떨림 ±0.001(높이 384px 기준 약 ±0.4px — 원판 추적의 서브픽셀 오차 수준)
      const y = 0.5 + 0.2 * Math.sin((2 * Math.PI * ts) / 1000) + (rand() - 0.5) * 0.002;
      pts.push({ x: 0.5, y, ts });
    }
    const peak = (arr) => {
      let m = 0;
      for (let i = 1; i < arr.length; i++) m = Math.max(m, Math.abs((arr[i].y - arr[i - 1].y) / ((arr[i].ts - arr[i - 1].ts) / 1000)));
      return m;
    };
    const truth = 0.2 * 2 * Math.PI;   // 1.257/s
    expect(peak(pts)).toBeGreaterThan(truth * 1.25);                   // 평활 전: 떨림 때문에 과대
    const sm = decimateTrack(smoothTrack(pts, { halfWindowMs: 25 }), 15);   // 화면과 같은 처리(±25ms 평활 → 15ms 솎기)
    expect(Math.abs(peak(sm) - truth) / truth).toBeLessThan(0.07);     // 평활 후: 실제와 7% 이내(여러 잡음에서 중앙 약 2%)
  });
  it('같은 프레임이 다시 잡히면 차이가 0에 가깝다(중복 프레임 걸러내기)', () => {
    const a = scene([blackPlate(85, 90)], { seed: 1, noise: 0 });
    const b = scene([blackPlate(85, 90)], { seed: 1, noise: 0 });
    const c = scene([blackPlate(85, 96)], { seed: 1, noise: 0 });
    expect(frameDiff(a, b)).toBeLessThan(0.35);
    expect(frameDiff(a, c)).toBeGreaterThan(0.35);
  });
  it('검정 원판 옆으로 랙 기둥이 지나가도 반지름(거리 기준)이 기둥 쪽으로 커지지 않는다', () => {
    const tr = createPlateTracker();
    for (let i = 0; i <= 90; i++) {
      const y = 90 + 50 * (1 - Math.cos((i / 30) * Math.PI)) / 2;   // 1.5렙
      const g = scene([blackPlate(85, y, { rot: i * 0.02 })], { seed: i + 11, upright: [36, 44] }); // 원판 중심에서 약 1.15r 떨어진 기둥
      if (!tr.isLocked() && i % 2 === 0) tr.scan(g, W, H);
      tr.update(g, W, H, i * 4.17);
    }
    expect(tr.isLocked()).toBe(true);
    expect(Math.abs(tr.radiusEstimate() - 36) / 36).toBeLessThan(0.06);
  });
});

describe('고속영상(LiftingUploadAnalysis) 배선', () => {
  const src = fs.readFileSync('src/ai-measure/menus/LiftingUploadAnalysis.jsx', 'utf8');
  it('색 탭 추적 대신 원판 추적, 사람 인식 실패 프레임까지 모든 프레임 사용', () => {
    expect(src).not.toContain('createMultiTracker');
    expect(src).toContain('createPlateTracker');
    expect(src).toContain('onAnyFrame');
  });
  it('중복 프레임 제거 → 영위상 평활 → 원판 지름(전체 추적 기준) 거리 기준', () => {
    expect(src).toContain('frameDiff(gf.gray, prevGray)');
    expect(src).toContain('decimateTrack(smoothTrack(rawTrack');
    expect(src).toContain("autoReferenceFromPlate((2 * rMed) / holder.h, { tag: 'track' })");
    expect(src).toContain('barSource');
  });
});
