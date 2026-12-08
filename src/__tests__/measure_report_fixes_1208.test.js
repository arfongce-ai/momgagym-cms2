// 2026-12-08 — 측정·리포트 개선: 스쿼트 2번 안내, 한발서기 자동 종료, ROM 촬영방향 표시,
// 카운트다운/횟수 소리, 리포트 이미지(A4) 분할·UI 제거·푸터 고정.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { romFacingHint } from '../ai-measure/core/romMovementGuide';
import { toLaymanMetric } from '../ai-measure/core/unifiedReport';
import { computeSafeBreaks, planCutPoints, isLightColor } from '../ai-measure/core/reportShare';

const read = (p) => readFileSync(p, 'utf8');

describe('스쿼트 촬영 안내', () => {
  it('정면·측면 각 2번(총 4번)으로 안내한다', () => {
    expect(read('src/ai-measure/core/measureHowTo.js')).toContain('정면에서 2번, 측면에서 2번(총 4번)');
    expect(read('src/ai-measure/CaptureGuideStrip.jsx')).toContain('정면 2번 + 측면 2번(총 4번)');
  });
});

describe('한발서기 자동 종료', () => {
  it('finished 단계가 되면 자동으로 제출·녹화 종료한다', () => {
    const src = read('src/ai-measure/menus/StanceLiveAnalysis.jsx');
    expect(src).toContain("uiPhase !== 'finished'");
    expect(src).toContain('finishRef.current()');
    expect(src).toContain("recording={started && uiPhase !== 'finished' && !finishing}");
  });
});

describe('ROM 촬영 방향 표시', () => {
  it('옆모습 한쪽 지정 → 어느 쪽 몸이 카메라 쪽인지 알려준다', () => {
    const h = romFacingHint('SHOULDER', 'STANDING', 'left');
    expect(h.view).toBe('SIDE');
    expect(h.title).toBe('옆모습 촬영');
    expect(h.detail).toContain('왼쪽 몸이 카메라 쪽');
    expect(romFacingHint('SHOULDER', 'STANDING', 'right').detail).toContain('오른쪽 몸이 카메라 쪽');
  });
  it('정면 촬영 자세는 정면 안내', () => {
    const h = romFacingHint('SHOULDER', 'ABDUCTION', 'right');
    expect(h.view).toBe('FRONT');
    expect(h.detail).toContain('오른쪽을 움직입니다');
  });
  it('위에서 촬영하는 자세는 TOP 안내', () => {
    expect(romFacingHint('HIP', 'SUPINE_ABD', 'left').view).toBe('TOP');
  });
  it('양쪽 측정은 단계별로 안내가 달라진다', () => {
    expect(romFacingHint('KNEE', 'STANDING', 'both', 'first').detail).toContain('먼저 측정할 쪽');
    expect(romFacingHint('KNEE', 'STANDING', 'both', 'second').detail).toContain('반대쪽');
  });
  it('모르는 관절은 null', () => {
    expect(romFacingHint('NOPE', 'X')).toBeNull();
  });
  it('화면에 표시한다', () => {
    expect(read('src/ai-measure/menus/RomMeasure.jsx')).toContain('rom-facing-hint');
  });
});

describe('카운트다운·횟수 소리', () => {
  it('CameraStage 가 카운트다운 숫자마다 틱, 끝나면 시작음을 낸다(끌 수 있음)', () => {
    const src = read('src/ai-measure/menus/CameraStage.jsx');
    expect(src).toContain('beepTick');
    expect(src).toContain('beepGo');
    expect(src).toContain('countdownSound = true');
  });
  it('횟수가 오를 때 소리: 시니어·리프팅·스쿼트·한발서기', () => {
    ['SeniorTestMeasure', 'LiftingMeasure', 'SquatLiveAnalysis', 'StanceLiveAnalysis'].forEach((f) => {
      expect(read(`src/ai-measure/menus/${f}.jsx`)).toContain('beepRep');
    });
  });
});

describe('리포트 이미지 분할', () => {
  it('덩어리 안쪽은 자를 위치에서 빠진다', () => {
    const obs = [{ top: 0, bottom: 100 }, { top: 110, bottom: 300 }, { top: 310, bottom: 400 }];
    const br = computeSafeBreaks(obs);
    expect(br).toContain(100); expect(br).toContain(110); expect(br).toContain(300);
    obs.forEach((o) => br.forEach((y) => expect(o.top + 2 < y && y < o.bottom - 2).toBe(false)));
  });
  it('내용이 한 장이면 자르지 않는다', () => {
    expect(planCutPoints(900, 1000, [300, 600])).toEqual([0, 900]);
    expect(planCutPoints(1030, 1000, [])).toEqual([0, 1030]); // 4% 이내 → 한 장에 맞춤
  });
  it('조금 넘치면 마지막 장에 꼬리만 남지 않고 고르게 나눈다', () => {
    const cuts = planCutPoints(1200, 1000, [150, 590, 610, 1000]);
    expect(cuts.length).toBe(3);
    const sizes = cuts.slice(1).map((c, i) => c - cuts[i]);
    expect(Math.min(...sizes)).toBeGreaterThan(400);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(1000);
    expect([590, 610]).toContain(cuts[1]); // 균등 위치(600)에 가까운 안전 위치
  });
  it('안전 위치가 없으면 균등 위치에서 자르되 한 장 높이를 넘지 않는다', () => {
    const cuts = planCutPoints(2500, 1000, []);
    expect(cuts.length).toBe(4);
    cuts.slice(1).forEach((c, i) => expect(c - cuts[i]).toBeLessThanOrEqual(1000 * 1.04 + 1));
  });
  it('배경 밝기 판별', () => {
    expect(isLightColor('rgb(255, 255, 255)')).toBe(true);
    expect(isLightColor('rgb(15, 23, 42)')).toBe(false);
    expect(isLightColor('#0f172a')).toBe(false);
  });
  it('조작 UI 제거·푸터 고정 훅이 있다', () => {
    const src = read('src/ai-measure/core/reportShare.js');
    expect(src).toContain('stripInteractiveUi');
    expect(src).toContain('data-report-footer');
    expect(read('src/components/report/UnifiedReportPrimitives.jsx')).toContain('data-report-footer');
  });
});

describe('리포트 값 표시 오류', () => {
  it('EUR·RSI·속도는 0.95 가 1 로 반올림되지 않는다', () => {
    expect(toLaymanMetric('eur', 0.95, { unit: '' }).displayValue).toBe('0.95');
    expect(toLaymanMetric('rsi', 1.87, { unit: '' }).displayValue).toBe('1.87');
    expect(toLaymanMetric('meanVelocity', 0.53, { unit: 'm/s' }).displayValue).toBe('0.53');
  });
  it('그 밖의 값은 기존처럼 소수 1자리', () => {
    expect(toLaymanMetric('jumpHeight', 31.46, { unit: 'cm' }).displayValue).toBe('31.5');
    expect(toLaymanMetric('x', 12, { unit: '' }).displayValue).toBe('12');
  });
  it('1분 회복이 음수면 경고, 착지 차이가 비정상으로 크면 경고를 단다', () => {
    expect(read('src/components/report/CardioReportSheet.jsx')).toContain('cardio-recovery-warn');
    expect(read('src/ai-measure/menus/CardioTestMeasure.jsx')).toContain('cardio-recovery-warn');
    expect(read('src/ai-measure/menus/JumpReportDashboard.jsx')).toContain('landing-diff-warn');
  });
});
