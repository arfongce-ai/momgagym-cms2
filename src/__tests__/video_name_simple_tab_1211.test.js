// [2026-12-11] ① 측정 영상 파일명 YYMMDD-HHmm-번호-측정명-세부N ② 모든 저장 경로 적용 ③ 쉬운 버전 공유 정리
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  MEASURE_MENU_NO, buildMeasureVideoBase, tagMeasureVideo, measureVideoFileName, _resetVideoTakeCounts,
} from '../ai-measure/core/videoNaming';
import { hasDistinctSimpleReport } from '../components/report/sessionShare';

const read = (p) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const at = new Date(2026, 11, 11, 21, 18, 30);

describe('영상 파일명 규칙', () => {
  beforeEach(() => _resetVideoTakeCounts());

  it('예시 그대로: 261211-2118-08-vbt-squat1', () => {
    expect(buildMeasureVideoBase({ id: 'lifting', test: 'vbt', sub: 'squat', at })).toBe('261211-2118-08-vbt-squat1');
  });

  it('같은 날 같은 측정·세부면 회차가 올라가고, 세부가 다르면 따로 센다', () => {
    expect(buildMeasureVideoBase({ id: 'lifting', test: 'vbt', sub: 'squat', at })).toMatch(/-vbt-squat1$/);
    expect(buildMeasureVideoBase({ id: 'lifting', test: 'vbt', sub: 'squat', at })).toMatch(/-vbt-squat2$/);
    expect(buildMeasureVideoBase({ id: 'lifting', test: 'vbt', sub: 'deadlift', at })).toMatch(/-vbt-deadlift1$/);
    const nextDay = new Date(2026, 11, 12, 9, 5);
    expect(buildMeasureVideoBase({ id: 'lifting', test: 'vbt', sub: 'squat', at: nextDay })).toBe('261212-0905-08-vbt-squat1');
  });

  it('세부가 없으면 측정명 뒤에 바로 회차, 세부의 기호는 뺀다', () => {
    expect(buildMeasureVideoBase({ id: 'squat', test: 'ohs', at })).toBe('261211-2118-10-ohs1');
    expect(buildMeasureVideoBase({ id: 'lifting', test: '1rm', sub: 'bench_press', at })).toBe('261211-2118-08-1rm-benchpress1');
  });

  it('녹화 때 붙인 이름은 몇 번 저장해도 같다(회차가 또 오르지 않음)', () => {
    const blob = new Blob(['x'], { type: 'video/mp4' });
    tagMeasureVideo(blob, { id: 'rom', test: 'rom', sub: 'SHOULDER', at });
    const a = measureVideoFileName(blob, { id: 'gait', test: 'gait' });
    const b = measureVideoFileName(blob);
    expect(a).toBe('261211-2118-03-rom-shoulder1.mp4');
    expect(b).toBe(a);
  });

  it('메뉴 번호가 registry.js 와 같다', () => {
    const src = read('ai-measure/registry.js');
    for (const [id, no] of Object.entries(MEASURE_MENU_NO)) {
      expect(src).toMatch(new RegExp(`id: '${id}',\\s*\\n\\s*no: ${no},`));
    }
  });
});

describe('모든 측정 영상 저장 경로가 새 이름을 쓴다', () => {
  const tagged = {
    'ai-measure/menus/RomMeasure.jsx': "id: 'rom'",
    'ai-measure/menus/GaitRunningAnalysis.jsx': "id: 'gait'",
    'ai-measure/menus/SprintLiveAnalysis.jsx': "id: 'sprint'",
    'ai-measure/menus/JumpPrecisionAnalysis.jsx': "id: 'broadjump'",
    'ai-measure/menus/VbtMeasure.jsx': "test: 'vbt'",
    'ai-measure/menus/OneRMEstimate.jsx': "test: '1rm'",
    'ai-measure/menus/StanceLiveAnalysis.jsx': "id: 'stance'",
    'ai-measure/menus/SquatLiveAnalysis.jsx': "id: 'squat'",
  };
  for (const [f, ctx] of Object.entries(tagged)) {
    it(`${f} 녹화 종료 시 이름표`, () => {
      const s = read(f);
      expect(s).toMatch(/tagMeasureVideo\(new Blob\(/);
      expect(s).toContain(ctx);
    });
  }
  it('리포트 저장·공유·폰 저장·일반녹화·비교 영상', () => {
    expect(read('components/report/ReportActions.jsx')).toMatch(/measureVideoFileName\(videoBlob/);
    expect(read('components/report/ReportActions.jsx')).not.toMatch(/_동영상\./);
    expect(read('ai-measure/core/reportShare.js')).toMatch(/measureVideoFileName\(videoBlob/);
    expect(read('ai-measure/core/recordSink.js')).toMatch(/measureVideoFileName\(blob, meta\.video/);
    expect(read('ai-measure/menus/RecordMeasure.jsx')).toMatch(/measureVideoFileName\(blob, \{ id: 'record'/);
    expect(read('ai-measure/menus/OverlayCompare.jsx')).toMatch(/measureVideoFileName\(blob, \{ id: 'compare'/);
    expect(read('ai-measure/menus/CardioTestMeasure.jsx')).toMatch(/video: \{ id: venue === 'field' \? 'cardio_field' : 'cardio'/);
    expect(read('ai-measure/menus/PapsTestMeasure.jsx')).toMatch(/video: \{ id: 'paps'/);
  });
});

describe('쉬운 버전 공유는 상세 리포트와 다를 때만', () => {
  const session = (menu, data) => ({ source: 'session', report: data, session: { menu, data } });
  it('11·12 심폐, 13 시니어, 14 PAPS, 15 스페셜 테스트는 없음', () => {
    expect(hasDistinctSimpleReport(session('cardio', { kind: 'cardio_test' }))).toBe(false);
    expect(hasDistinctSimpleReport(session('senior', { kind: 'senior_test' }))).toBe(false);
    expect(hasDistinctSimpleReport(session('paps', { kind: 'paps_test' }))).toBe(false);
    expect(hasDistinctSimpleReport(session('special', { kind: 'special_test' }))).toBe(false);
  });
  it('요약만으로 그리는 세션(신체정보 등)도 없음', () => {
    expect(hasDistinctSimpleReport(session('body', { weight: 70 }))).toBe(false);
  });
  it('전용 대시보드가 있는 자세·ROM·보행/점프·바벨은 유지', () => {
    expect(hasDistinctSimpleReport({ source: 'posture' })).toBe(true);
    expect(hasDistinctSimpleReport({ source: 'rom' })).toBe(true);
    expect(hasDistinctSimpleReport({ source: 'saved-report' })).toBe(true);
    expect(hasDistinctSimpleReport({ source: 'lifting' })).toBe(true);
    expect(hasDistinctSimpleReport(session('lifting', { mode: 'vbt', metrics: { meanVelocity: 0.5 } }))).toBe(true);
  });
  it('Report.jsx 카드가 이 판정으로 버튼을 숨긴다', () => {
    const s = read('pages/Report.jsx');
    expect(s).toMatch(/const showSimple = hasDistinctSimpleReport\(item\);/);
    expect(s).toMatch(/\{showSimple && \(/);
  });
});
