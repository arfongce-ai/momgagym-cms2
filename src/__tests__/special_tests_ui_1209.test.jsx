// 2026-12-09 — 스페셜 테스트 탭: 화면 첫 렌더 · A4 리포트 · registry/허브/이력/리포트/음성 배선.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import SpecialTestMeasure, { VasSlider } from '../ai-measure/menus/SpecialTestMeasure.jsx';
import SpecialTestReportSheet from '../components/report/SpecialTestReportSheet.jsx';
import { MEASURE_MENUS, MEASURE_GROUPS } from '../ai-measure/registry';
import { getMeasureHowTo } from '../ai-measure/core/measureHowTo';
import { menuGroupKey } from '../services/reportService';
import { describeEntry, mergeMeasureEntries, TYPE_LABEL } from '../services/measureHistoryService';
import { matchRuleBasedSubKind } from '../services/voiceCommandService';
import { buildSpecialRecord, specialHistoryMetrics, SPECIAL_KIND } from '../ai-measure/core/specialTests';
import { inferReportType } from '../ai-measure/core/unifiedReport';

const memberWithPain = {
  id: 'm1', name: '테스트', isVirtual: false,
  intake: { healthConsent: true, painNone: false, pain: [{ area: 'knee', side: 'L', level: 'moderate' }], painQuality: ['neuro'] },
};

const record = (over = {}) => buildSpecialRecord({
  regionId: 'knee',
  subjective: { side: 'L', onset: 'gradual', duration: '1to4w', course: 'same', night: 'no', neuro: 'no', aggravators: ['front_stairs'], vasNow: 4, vasWorst: 7, customQuestions: [{ q: '계단 내려갈 때 더 아픈가요?', a: 'yes', memo: '' }] },
  selectedIds: ['lachman', 'mcmurray'],
  resultsById: { lachman: { L: { result: 'neg' }, R: { result: 'neg' } }, mcmurray: { L: { result: 'pos', vas: 5 }, R: { result: 'neg' } } },
  recommendedIds: ['lachman', 'valgus-stress-knee', 'mcmurray'],
  startedAt: '2026-12-09T10:00:00.000Z', endedAt: '2026-12-09T10:10:00.000Z',
  ...over,
});

describe('스페셜 테스트 화면', () => {
  it('문진에 통증 부위가 있으면 그 부위가 먼저 나온다', () => {
    const html = renderToString(<SpecialTestMeasure member={memberWithPain} onSave={() => {}} />);
    expect(html).toContain('special-intake-knee');
    expect(html).toContain('special-intake-nerve'); // 저림(문진) → 신경 검사
    expect(html).toContain('special-region-knee');   // 직접 선택도 가능
    expect(html).not.toContain('special-no-intake');
  });
  it('건강정보 동의가 없거나 미등록·회원 미선택이면 사용을 막는다(부위 선택도 안 나옴)', () => {
    const noConsent = renderToString(<SpecialTestMeasure member={{ id: 'x', name: 'a', intake: { healthConsent: false, pain: [{ area: 'knee' }] } }} />);
    expect(noConsent).toContain('special-no-consent');
    expect(noConsent).toContain('동의하지 않았습니다');
    expect(noConsent).not.toContain('special-region-');
    expect(noConsent).not.toContain('special-intake-');
    const noIntake = renderToString(<SpecialTestMeasure member={{ id: 'y', name: 'b' }} />);
    expect(noIntake).toContain('special-no-consent');
    expect(noIntake).toContain('문진이 없어');
    const guest = renderToString(<SpecialTestMeasure member={{ isVirtual: true, name: '미등록회원', intake: { healthConsent: true } }} />);
    expect(guest).toContain('special-no-consent');
    expect(guest).not.toContain('special-region-');
    const noMember = renderToString(<SpecialTestMeasure />);
    expect(noMember).toContain('special-no-consent');
    expect(noMember).toContain('회원을 먼저 선택');
  });
  it('동의는 했지만 통증 부위가 없으면 부위를 직접 고를 수 있다', () => {
    const html = renderToString(<SpecialTestMeasure member={{ id: 'z', name: 'c', intake: { healthConsent: true, painNone: true, pain: [] } }} onSave={() => {}} />);
    expect(html).not.toContain('special-no-consent');
    expect(html).toContain('special-no-intake');
    expect(html).toContain('special-region-shoulder');
    expect(html).not.toContain('special-intake-');
  });
  it('화면 소스: 저장 확인·미저장 이탈 확인·1~3개 시행 인정 안내가 들어 있다', () => {
    const src = readFileSync('src/ai-measure/menus/SpecialTestMeasure.jsx', 'utf8');
    expect(src).toContain('verifySavedSpecial(');
    expect(src).toContain('special-verify-ok');
    expect(src).toContain('special-verify-fail');
    expect(src).toContain('special-leave-ask');
    expect(src).toContain('special-count-hint');
    expect(src).toContain('1개든 2~3개든 필요한 만큼만');
    expect(src).toContain('if (!consentOk)'); // 저장 직전에도 동의를 다시 확인
  });
  it('VAS 막대는 0~10 가로 막대이고 값이 없으면 미입력으로 보인다', () => {
    const empty = renderToString(<VasSlider value={null} onChange={() => {}} label="지금 통증 (VAS)" testId="v" />);
    expect(empty).toContain('type="range"');
    expect(empty).toContain('min="0"');
    expect(empty).toContain('max="10"');
    expect(empty).toContain('미입력');
    expect(empty).not.toContain('max="100"');
    const set = renderToString(<VasSlider value={3} onChange={() => {}} label="지금 통증 (VAS)" testId="v" />);
    expect(set).toContain('3 / 10');
    expect(set).toContain('지우기');
  });
});

describe('스페셜 테스트 A4 리포트', () => {
  it('S·O·VAS·직전 비교·연계가 모두 나온다', () => {
    const prev = record({
      subjective: { side: 'L', vasNow: 6, vasWorst: 8 },
      resultsById: { lachman: { L: { result: 'neg' }, R: { result: 'neg' } }, mcmurray: { L: { result: 'pos', vas: 7 }, R: { result: 'neg' } } },
      startedAt: '2026-11-25T10:00:00.000Z',
    });
    const cur = record({ links: [{ source: 'rom', label: 'ROM', text: 'ROM(2026-12-01)에서 왼쪽 가동범위 제한 판정' }] });
    const html = renderToString(<SpecialTestReportSheet report={cur} member={{ name: '테스트' }} previous={prev} history={[prev]} showActions={false} />);
    expect(html).toContain('SPECIAL TEST');
    expect(html).toContain('무릎');
    expect(html).toContain('special-report-vas');
    expect(html).toContain('special-report-subjective');
    expect(html).toContain('special-report-tests');
    expect(html).toContain('양성');
    expect(html).toContain('special-report-compare');
    expect(html).toContain('직전 대비');
    expect(html).toContain('가동범위 제한');
    expect(html).toContain('진단이 아닙니다');
  });
  it('의뢰·위험 표시 검사가 양성이면 경고 박스가 나온다', () => {
    const cur = buildSpecialRecord({
      regionId: 'neck', subjective: { night: 'yes' }, selectedIds: ['lhermitte'],
      resultsById: { lhermitte: { L: { result: 'pos' } } },
    });
    const html = renderToString(<SpecialTestReportSheet report={cur} member={{ name: '테스트' }} showActions={false} />);
    expect(html).toContain('special-report-alert');
    expect(html).toContain('의료기관');
  });
  it('빈 기록·부분 기록으로도 죽지 않는다', () => {
    [undefined, null, {}, { regionId: 'knee' }, { tests: [{ id: 'x', sides: {} }] }].forEach((r) => {
      expect(() => renderToString(<SpecialTestReportSheet report={r} showActions={false} />)).not.toThrow();
    });
  });
});

describe('스페셜 테스트 배선', () => {
  it('registry: special 15번, 전용 묶음, 도구는 16~19번', () => {
    const m = Object.fromEntries(MEASURE_MENUS.map((x) => [x.id, x]));
    expect(m.special.no).toBe(15);
    expect(m.special.group).toBe('special');
    expect(m.special.status).toBe('ready');
    expect([m.compare.no, m.imaging.no, m.record.no, m.timer.no]).toEqual([16, 17, 18, 19]);
    expect(MEASURE_GROUPS.map((g) => g.id)).toContain('special');
    // 기존 번호(1~14)는 그대로
    expect(['body', 'posture', 'rom', 'gait', 'sprint', 'jump', 'broadjump', 'lifting', 'stance', 'squat', 'cardio', 'cardio_field', 'senior', 'paps'].map((id) => m[id].no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  });
  it('측정 방법 팝업 안내가 있다', () => {
    const h = getMeasureHowTo('special');
    expect(h.steps.length).toBeGreaterThanOrEqual(3);
    expect(h.note).toContain('진단이 아닙니다');
  });
  it('허브: 화면이 저장 상태를 직접 보여주므로 alert 없이 세션을 돌려주고 실패는 전파한다', () => {
    const s = readFileSync('src/ai-measure/AiMeasureHub.jsx', 'utf8');
    expect(s).toContain("const isSpecial = active.id === 'special' && data?.kind === 'special_test';");
    expect(s).toContain('if (isSpecial) return savedSession;');
    expect(s).toContain('if (isSpecial) throw e;');
    expect(s).toContain('|| isPaps || isSpecial)\n        ? sanitizeReportPayload');
  });
  it('저장은 기존 세션(menu:special)이고 통합 리포트·추천에는 섞이지 않는다(기존 테스트와 별개)', () => {
    expect(inferReportType({ menu: 'special', data: { kind: SPECIAL_KIND, regionId: 'knee' } })).toBe('general');
    const rec = readFileSync('src/ai-measure/core/memberTestRecommendation.js', 'utf8');
    expect(rec).not.toContain("'special'");
  });
  it('결과리포트 묶음은 부위별로 나뉜다', () => {
    expect(menuGroupKey({ menu: 'special', data: { kind: SPECIAL_KIND, regionId: 'knee' } })).toBe('special_knee');
    expect(menuGroupKey({ menu: 'special', data: { kind: SPECIAL_KIND, regionId: 'shoulder' } })).toBe('special_shoulder');
  });
  it('측정이력 목록: 종류 라벨·제목·핵심 값', () => {
    expect(TYPE_LABEL.special_test).toBe('스페셜 테스트');
    const data = record();
    const entries = mergeMeasureEntries({ sessions: [{ id: 's1', menu: 'special', menuTitle: '스페셜 테스트', recordedAt: '2026-12-09', recordedAtFull: '2026-12-09T10:10:00.000Z', data }] });
    expect(entries[0].type).toBe(SPECIAL_KIND);
    expect(entries[0].title).toBe('스페셜 테스트 · 무릎');
    const d = describeEntry(entries[0]);
    expect(d.metrics.map((x) => x.key)).toEqual(['vasNow', 'positive', 'vasWorst']);
    expect(specialHistoryMetrics(data).find((x) => x.key === 'positive').displayValue).toBe('1/4');
    expect(specialHistoryMetrics({})).toEqual([]);
  });
  it('결과리포트 화면·공유 캡처·추이가 스페셜 기록을 연다', () => {
    const r = readFileSync('src/pages/Report.jsx', 'utf8');
    expect(r).toContain("import SpecialTestReportSheet from '../components/report/SpecialTestReportSheet'");
    expect(r).toContain("item.session?.data?.kind === 'special_test'");
    expect(r).toContain("session.menu === 'special' && session.data?.kind === 'special_test'");
    expect(r).toContain("sessionViewer.session.menu === 'special'");
    expect(r).toContain("case 'special':");
  });
  it('음성: "스페셜 테스트 열어줘" 가 이 탭으로 간다', () => {
    expect(matchRuleBasedSubKind('ai_measure', '모미야 스페셜 테스트 열어줘')).toBe('special');
    expect(matchRuleBasedSubKind('ai_measure', '도수검사 하게 해줘')).toBe('special');
    expect(matchRuleBasedSubKind('ai_measure', '시니어 테스트 열어줘')).toBe('senior'); // 기존 동작 유지
    const fn = readFileSync('functions/api/voice-command.js', 'utf8');
    expect(fn).toContain("'paps', 'special']");
  });
});
