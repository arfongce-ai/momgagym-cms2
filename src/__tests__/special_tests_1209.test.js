// 2026-12-09 — AI분석 스페셜 테스트 탭: 데이터 · 부위 · 추천 3개 · 문진 연계 · S/O 기록 · 회차 비교 · 기존 측정 연계.
import { describe, it, expect } from 'vitest';
import { SPECIAL_TESTS } from '../ai-measure/core/specialTestData';
import {
  SPECIAL_REGIONS, REGION_QUESTIONS, STRUCTURE_OPTIONS, TEST_BY_ID, SENS_HIGH, SPEC_HIGH,
  purposeOf, filterSpecialTests, briefSteps, recommendSpecialTests, regionsFromIntake, prefillSubjective,
  buildSpecialRecord, compareSpecial, specialHistory, vasTrend, buildSpecialLinks, clampVas,
  hasRedFlag, emptySubjective, SPECIAL_KIND,
  hasHealthConsent, consentBlockReason, verifySavedSpecial,
} from '../ai-measure/core/specialTests';

const EXPECTED_COUNTS = { neck: 16, shoulder: 49, thoracic: 4, elbow: 17, wrist: 10, lumbar: 8, pelvis: 23, knee: 25, ankle: 14, nerve: 9, vestibular: 4 };

describe('스페셜 테스트 데이터', () => {
  it('11개 부위 179개이고 id 가 겹치지 않는다', () => {
    expect(SPECIAL_TESTS).toHaveLength(179);
    expect(new Set(SPECIAL_TESTS.map((t) => t.id)).size).toBe(179);
    Object.entries(EXPECTED_COUNTS).forEach(([r, n]) => {
      expect(SPECIAL_TESTS.filter((t) => t.region === r), r).toHaveLength(n);
    });
    expect(SPECIAL_REGIONS.map((r) => r.id).sort()).toEqual(Object.keys(EXPECTED_COUNTS).sort());
  });
  it('모든 검사에 이름·평가대상·시행 방법·양성 기준·구조 분류가 있다', () => {
    const structures = new Set(STRUCTURE_OPTIONS.map((o) => o.id));
    SPECIAL_TESTS.forEach((t) => {
      expect(t.ko && t.en && t.target && t.positive, t.id).toBeTruthy();
      expect(t.steps.length, t.id).toBeGreaterThan(0);
      expect(structures.has(t.st), `${t.id} ${t.st}`).toBe(true);
      expect(t.sens === null || Number.isFinite(t.sens), t.id).toBe(true);
      expect(t.spec === null || Number.isFinite(t.spec), t.id).toBe(true);
      expect(t.caution === undefined || ['refer', 'risk'].includes(t.caution), t.id).toBe(true);
    });
  });
  it('원문에서 옮기며 남은 이스케이프·한자 오타가 없다', () => {
    SPECIAL_TESTS.forEach((t) => {
      expect(`${t.ko}${t.positive}${t.steps.join('')}`, t.id).not.toMatch(/\\n|弧/);
    });
  });
  it('전정 검사는 모두 시행 주의, 선별·의뢰 검사는 caution 이 붙어 있다', () => {
    SPECIAL_TESTS.filter((t) => t.region === 'vestibular').forEach((t) => expect(t.caution, t.id).toBe('risk'));
    ['vertebral-artery', 'sharp-purser', 'alar-ligament'].forEach((id) => expect(TEST_BY_ID[id].caution).toBe('risk'));
    ['canadian-cspine', 'ottawa-ankle', 'homans-sign', 'bump-test', 'elbow-extension-test'].forEach((id) => expect(TEST_BY_ID[id].caution).toBe('refer'));
  });
});

describe('평가대상·목적·필터·시행 방법 요약', () => {
  it('목적은 민감도 80 이상=선별, 특이도 90 이상=확인, 둘 다=선별+확인, 수치 없음=수치 없음', () => {
    expect(SENS_HIGH).toBe(80); expect(SPEC_HIGH).toBe(90);
    expect(purposeOf({ sens: 90, spec: 50 })).toBe('screen_out');
    expect(purposeOf({ sens: 50, spec: 95 })).toBe('confirm');
    expect(purposeOf({ sens: 91, spec: 97 })).toBe('both');
    expect(purposeOf({ sens: null, spec: null })).toBe('none');
    expect(purposeOf({ sens: 60, spec: 60 })).toBe('none');
    expect(purposeOf(TEST_BY_ID['biceps-load1'])).toBe('both');
    expect(purposeOf(TEST_BY_ID.sulcus)).toBe('none');
  });
  it('부위·평가대상·목적·검색어로 거른다', () => {
    const shoulder = filterSpecialTests({ region: 'shoulder' });
    expect(shoulder).toHaveLength(49);
    const slap = filterSpecialTests({ region: 'shoulder', structure: 'cartilage' });
    expect(slap.length).toBeGreaterThan(3);
    slap.forEach((t) => expect(t.st).toBe('cartilage'));
    filterSpecialTests({ region: 'knee', purpose: 'both' }).forEach((t) => expect(purposeOf(t)).toBe('both'));
    expect(filterSpecialTests({ query: 'lachman' }).map((t) => t.id)).toContain('lachman');
    expect(filterSpecialTests({ query: '라크만' }).map((t) => t.id)).toContain('lachman');
    expect(filterSpecialTests({})).toHaveLength(179);
  });
  it('시행 방법 요약은 영문 괄호를 지우고 원문 단계 수를 유지한다', () => {
    const t = TEST_BY_ID.spurling;
    const brief = briefSteps(t);
    expect(brief).toHaveLength(t.steps.length);
    brief.forEach((s) => expect(s).not.toMatch(/\([A-Za-z]/));
    expect(brief.join(' ').length).toBeLessThan(t.steps.join(' ').length);
  });
});

describe('부위별 추천 3개', () => {
  it('질문 칩·기본 세트의 id 는 모두 실제 검사이고, 같은 부위이며, 의뢰·위험 검사가 아니다', () => {
    Object.entries(REGION_QUESTIONS).forEach(([region, q]) => {
      const ids = [...q.base, ...q.chips.flatMap((c) => c.boost)];
      ids.forEach((id) => {
        const t = TEST_BY_ID[id];
        expect(t, `${region}:${id}`).toBeTruthy();
        expect(t.region, `${region}:${id}`).toBe(region);
        expect(t.caution, `${region}:${id}`).toBeUndefined();
      });
      if (region !== 'vestibular') expect(q.base.length, region).toBeGreaterThanOrEqual(3);
      expect(new Set(q.chips.map((c) => c.id)).size).toBe(q.chips.length);
    });
  });
  it('증상 선택이 없으면 부위마다 기본 세트 3개(전정은 추천 없음)', () => {
    SPECIAL_REGIONS.forEach((r) => {
      const rec = recommendSpecialTests({ regionId: r.id });
      expect(rec, r.id).toHaveLength(r.id === 'vestibular' ? 0 : 3);
      expect(rec.map((x) => x.id)).toEqual(REGION_QUESTIONS[r.id].base.slice(0, 3));
    });
  });
  it('선택한 증상이 추천을 바꾼다', () => {
    expect(recommendSpecialTests({ regionId: 'shoulder', aggravators: ['unstable'] }).map((x) => x.id)).toEqual(['apprehension', 'relocation', 'load-shift']);
    expect(recommendSpecialTests({ regionId: 'knee', aggravators: ['locking'] }).map((x) => x.id).sort()).toEqual(['eges-test', 'mcmurray', 'thessaly']);
    expect(recommendSpecialTests({ regionId: 'wrist', aggravators: ['thumb_side'] })[0].id).toBe('finkelstein');
    expect(recommendSpecialTests({ regionId: 'neck', aggravators: ['arm_up_numb'] }).map((x) => x.id)).toContain('roos-test');
  });
  it('추천은 항상 3개 이하이고 사유가 붙는다', () => {
    const rec = recommendSpecialTests({ regionId: 'shoulder', aggravators: ['overhead', 'unstable', 'catching'] });
    expect(rec).toHaveLength(3);
    rec.forEach((x) => expect(x.reasons.length).toBeGreaterThan(0));
    expect(recommendSpecialTests({ regionId: 'knee', aggravators: ['없는칩'] })).toHaveLength(3);
    expect(recommendSpecialTests({ regionId: '없는부위' })).toEqual([]);
  });
});

describe('신규등록 문진(통증 체크) 연계', () => {
  const member = (intake) => ({ id: 'm1', intake });
  it('건강정보 동의 + 통증 부위가 있을 때만 대상 부위가 열린다', () => {
    expect(regionsFromIntake(null)).toEqual([]);
    expect(regionsFromIntake(member({ healthConsent: false, pain: [{ area: 'knee', side: 'L', level: 'mild' }] }))).toEqual([]);
    expect(regionsFromIntake(member({ healthConsent: true, painNone: true, pain: [] }))).toEqual([]);
    const rows = regionsFromIntake(member({ healthConsent: true, pain: [{ area: 'knee', side: 'L', level: 'moderate' }] }));
    expect(rows).toEqual([{ regionId: 'knee', area: 'knee', side: 'L', level: 'moderate', levelLabel: '움직일 때' }]);
  });
  it('문진 통증 부위 하나가 여러 스페셜 부위로 열린다(목·어깨 → 목·어깨·흉추, 팔꿈치·손목 → 둘)', () => {
    const a = regionsFromIntake(member({ healthConsent: true, pain: [{ area: 'neck_shoulder', side: 'R', level: 'mild' }] })).map((r) => r.regionId);
    expect(a).toEqual(['neck', 'shoulder', 'thoracic']);
    const b = regionsFromIntake(member({ healthConsent: true, pain: [{ area: 'elbow_wrist', side: 'B', level: 'mild' }, { area: 'back_pelvis', side: 'L', level: 'severe' }] })).map((r) => r.regionId);
    expect(b).toEqual(['elbow', 'wrist', 'lumbar', 'pelvis']);
  });
  it('문진의 저림·힘 빠짐은 신경 부위를 같이 열고, 야간통·저림은 S 초기값에 채운다', () => {
    const m = member({ healthConsent: true, pain: [{ area: 'back_pelvis', side: 'L', level: 'moderate' }], painQuality: ['neuro'], painTiming: ['rest_night'] });
    const ids = regionsFromIntake(m).map((r) => r.regionId);
    expect(ids).toEqual(['lumbar', 'pelvis', 'nerve']);
    const s = prefillSubjective('lumbar', m);
    expect(s).toMatchObject({ regionId: 'lumbar', side: 'L', night: 'yes', neuro: 'yes' });
    expect(hasRedFlag(s)).toBe(true);
    expect(prefillSubjective('knee', m)).toEqual(emptySubjective('knee'));
  });
});

describe('S/O 기록(buildSpecialRecord)', () => {
  const sub = { side: 'R', onset: 'gradual', night: 'no', neuro: 'no', aggravators: ['overhead', '엉뚱한칩'], vasNow: 6.4, vasWorst: 14, customQuestions: [{ q: ' 야간에 팔이 저린가요? ', a: 'yes' }, { q: '   ', a: 'no' }] };
  const results = {
    'painful-arc': { L: { result: 'neg' }, R: { result: 'pos', vas: 7 } },
    'hawkins-kennedy': { R: { result: 'pain', vas: 4 } },
    'full-can': {},
    '없는검사': { R: { result: 'pos' } },
  };
  const rec = buildSpecialRecord({ regionId: 'shoulder', subjective: sub, selectedIds: ['painful-arc', 'hawkins-kennedy', 'full-can', '없는검사', 'painful-arc'], resultsById: results, recommendedIds: ['painful-arc', 'hawkins-kennedy', 'full-can', 'x'] });
  it('저장 형태와 값 정리', () => {
    expect(rec.kind).toBe(SPECIAL_KIND);
    expect(rec).toMatchObject({ regionId: 'shoulder', regionLabel: '어깨', version: 'special-v1' });
    expect(rec.subjective.vasNow).toBe(6);
    expect(rec.subjective.vasWorst).toBe(10); // 0~10 범위로 정리
    expect(rec.subjective.aggravators).toEqual(['overhead']);
    expect(rec.subjective.customQuestions).toEqual([{ q: '야간에 팔이 저린가요?', a: 'yes', memo: '' }]);
    expect(rec.recommendedIds).toEqual(['painful-arc', 'hawkins-kennedy', 'full-can']);
  });
  it('아무것도 체크하지 않은 검사·없는 검사·중복은 뺀다', () => {
    expect(rec.tests.map((t) => t.id)).toEqual(['painful-arc', 'hawkins-kennedy']);
    const arc = rec.tests[0];
    expect(arc.sides.L).toEqual({ result: 'neg', vas: null });
    expect(arc.sides.R).toEqual({ result: 'pos', vas: 7 });
    expect(arc.vasMax).toBe(7);
  });
  it('요약: 시행·양성·통증만 건수와 현재 VAS', () => {
    expect(rec.summary).toMatchObject({ testedCount: 3, positiveCount: 1, painOnlyCount: 1, unableCount: 0, vasNow: 6, vasWorst: 10, redFlag: false });
    expect(rec.summary.positives).toMatchObject([{ id: 'painful-arc', ko: TEST_BY_ID['painful-arc'].ko, side: 'R' }]);
  });
  it('결과가 없을 때 VAS 는 버리고, 의뢰 검사가 양성이면 의뢰 표시를 요약에 남긴다', () => {
    const r = buildSpecialRecord({ regionId: 'ankle', selectedIds: ['ottawa-ankle', 'talar-tilt'], resultsById: { 'ottawa-ankle': { L: { result: 'pos' } }, 'talar-tilt': { R: { vas: 5 } } } });
    expect(r.tests.map((t) => t.id)).toEqual(['ottawa-ankle']);
    expect(r.summary.referFlags).toEqual([{ id: 'ottawa-ankle', ko: TEST_BY_ID['ottawa-ankle'].ko, caution: 'refer' }]);
  });
  it('VAS 정리', () => {
    expect(clampVas('')).toBeNull(); expect(clampVas(null)).toBeNull(); expect(clampVas(-5)).toBe(0); expect(clampVas('3.6')).toBe(4); expect(clampVas(11)).toBe(10); expect(clampVas(100)).toBe(10); expect(clampVas(0)).toBe(0);
  });
});

describe('회차 비교', () => {
  const mk = (vasNow, vasWorst, tests) => buildSpecialRecord({
    regionId: 'knee', subjective: { vasNow, vasWorst }, selectedIds: Object.keys(tests), resultsById: tests,
  });
  const prev = mk(7, 9, { lachman: { L: { result: 'pos', vas: 6 } }, mcmurray: { L: { result: 'pain', vas: 4 } }, thessaly: { L: { result: 'neg' } }, 'patellar-tap': { L: { result: 'pos' } } });
  const cur = mk(4, 6, { lachman: { L: { result: 'neg' } }, mcmurray: { L: { result: 'pos', vas: 5 } }, thessaly: { L: { result: 'neg' } }, 'valgus-stress-knee': { L: { result: 'neg' } } });
  const cmp = compareSpecial(cur, prev);
  const by = (id) => cmp.rows.find((r) => r.id === id);
  it('같은 검사·같은 쪽끼리 호전/악화/변화 없음/새로/미시행', () => {
    expect(by('lachman')).toMatchObject({ change: 'improved', from: 'pos', to: 'neg' });
    expect(by('mcmurray')).toMatchObject({ change: 'worsened', from: 'pain', to: 'pos', vasDelta: 1 });
    expect(by('thessaly')).toMatchObject({ change: 'same' });
    expect(by('valgus-stress-knee')).toMatchObject({ change: 'new' });
    expect(by('patellar-tap')).toMatchObject({ change: 'dropped', from: 'pos', to: '' });
    expect(cmp.improved).toBe(1); expect(cmp.worsened).toBe(1);
  });
  it('통증 VAS 변화는 숫자 차이(음수=호전)로, 양성 건수 변화도 함께', () => {
    expect(cmp.vasNow).toEqual({ from: 7, to: 4, delta: -3 });
    expect(cmp.vasWorst.delta).toBe(-3);
    expect(cmp.positiveDelta).toBe(-1);
  });
  it('다른 부위끼리·기록이 없으면 비교하지 않는다', () => {
    expect(compareSpecial(cur, null)).toBeNull();
    expect(compareSpecial(cur, buildSpecialRecord({ regionId: 'ankle' }))).toBeNull();
  });
  it('이 회원의 스페셜 기록만 부위별 최신순으로 모으고 VAS 추이를 오래된 순으로 준다', () => {
    const sessions = [
      { id: 's1', menu: 'special', recordedAt: '2026-11-01', recordedAtFull: '2026-11-01T09:00:00Z', data: prev },
      { id: 's2', menu: 'special', recordedAt: '2026-12-01', recordedAtFull: '2026-12-01T09:00:00Z', data: cur },
      { id: 's3', menu: 'senior', recordedAt: '2026-12-02', data: { kind: 'senior_test' } },
      { id: 's4', menu: 'special', recordedAt: '2026-12-03', recordedAtFull: '2026-12-03T09:00:00Z', data: buildSpecialRecord({ regionId: 'ankle' }) },
    ];
    expect(specialHistory(sessions, 'knee').map((h) => h.sessionId)).toEqual(['s2', 's1']);
    expect(specialHistory(sessions).map((h) => h.sessionId)).toEqual(['s4', 's2', 's1']);
    expect(vasTrend(specialHistory(sessions, 'knee')).map((p) => p.vasNow)).toEqual([7, 4]);
  });
});

describe('기존 측정 연계(신체정보·자세·ROM)', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  it('신체정보 통증 NRS 는 최근 14일 값만, 환산 없이 참고로', () => {
    const fresh = buildSpecialLinks({ regionId: 'knee', bodyRecords: [{ recordedAt: '2026-12-05', painNrs: '6' }, { recordedAt: '2026-10-01', painNrs: '2' }], now });
    expect(fresh.find((l) => l.source === 'body').text).toContain('NRS 6/10');
    const stale = buildSpecialLinks({ regionId: 'knee', bodyRecords: [{ recordedAt: '2026-10-01', painNrs: '2' }], now });
    expect(stale.find((l) => l.source === 'body')).toBeUndefined();
    expect(buildSpecialLinks({ regionId: 'knee', bodyRecords: [{ recordedAt: '2026-12-08', painNrs: '' }], now }).find((l) => l.source === 'body')).toBeUndefined();
  });
  it('ROM 제한 판정이 증상 쪽과 같으면 match, 다르면 안내, 같은 관절의 최신만 쓴다', () => {
    const roms = [
      { joint: 'KNEE', measuredAt: '2026-11-01T00:00:00Z', diagnosis: { flags: ['right_restricted'] } },
      { joint: 'KNEE', measuredAt: '2026-12-01T00:00:00Z', diagnosis: { flags: ['left_restricted'] } },
      { joint: 'ANKLE', measuredAt: '2026-12-05T00:00:00Z', diagnosis: { flags: ['right_restricted'] } },
    ];
    const same = buildSpecialLinks({ regionId: 'knee', side: 'L', romReports: roms, now }).find((l) => l.source === 'rom');
    expect(same.tone).toBe('match'); expect(same.text).toContain('왼쪽'); expect(same.text).toContain('같은 쪽');
    const other = buildSpecialLinks({ regionId: 'knee', side: 'R', romReports: roms, now }).find((l) => l.source === 'rom');
    expect(other.tone).toBe('info'); expect(other.text).toContain('다른 쪽');
  });
  it('ROM 에서 못 쓰는 기록(데이터 부족·1년 초과)과 ROM 이 없는 부위는 연계하지 않는다', () => {
    const roms = [
      { joint: 'KNEE', measuredAt: '2026-12-01T00:00:00Z', diagnosis: { flags: ['insufficient_data'] } },
      { joint: 'KNEE', measuredAt: '2025-01-01T00:00:00Z', diagnosis: { flags: ['left_restricted'] } },
    ];
    expect(buildSpecialLinks({ regionId: 'knee', romReports: roms, now }).find((l) => l.source === 'rom')).toBeUndefined();
    expect(buildSpecialLinks({ regionId: 'wrist', romReports: [{ joint: 'ELBOW', measuredAt: '2026-12-01T00:00:00Z', diagnosis: { flags: [] } }], now }).find((l) => l.source === 'rom')).toBeUndefined();
  });
  it('자세 값은 부위에 맞는 지표만, 판정 없이 값으로', () => {
    const ctx = { frontal: { shoulderHeightDiffMm: -18, pelvisHeightDiffMm: 9, pelvisHigherSide: 'left' }, sagittal: { forwardHeadMm: 41, kyphosisProxyDeg: 38 } };
    const sh = buildSpecialLinks({ regionId: 'shoulder', postureContext: ctx, postureReport: { measuredAt: '2026-12-01' }, now }).find((l) => l.source === 'posture');
    expect(sh.text).toContain('어깨 높이차 18mm'); expect(sh.text).not.toContain('골반');
    const pv = buildSpecialLinks({ regionId: 'pelvis', postureContext: ctx, postureReport: { measuredAt: '2026-12-01' }, now }).find((l) => l.source === 'posture');
    expect(pv.text).toContain('골반 높이차 9mm(왼쪽이 높음)');
    expect(buildSpecialLinks({ regionId: 'ankle', postureContext: ctx, now }).find((l) => l.source === 'posture')).toBeUndefined();
  });
  it('영상 확인 안내는 항상 붙고 번호가 아니라 메뉴 이름으로 안내한다', () => {
    const l = buildSpecialLinks({ regionId: 'knee', now }).find((x) => x.source === 'imaging');
    expect(l.text).toContain('근골격계 영상 확인');
    expect(l.text).not.toMatch(/\d+번/);
  });
});

describe('건강정보 동의 · 저장 확인 · 시행 개수', () => {
  it('건강정보 동의(healthConsent === true)한 등록 회원만 쓸 수 있다', () => {
    expect(hasHealthConsent({ id: 'a', intake: { healthConsent: true } })).toBe(true);
    expect(hasHealthConsent({ id: 'a', intake: { healthConsent: false } })).toBe(false);
    expect(hasHealthConsent({ id: 'a', intake: { healthConsent: 'true' } })).toBe(false);
    expect(hasHealthConsent({ id: 'a' })).toBe(false);
    expect(hasHealthConsent({ isVirtual: true, intake: { healthConsent: true } })).toBe(false);
    expect(hasHealthConsent(null)).toBe(false);
    expect(consentBlockReason({ id: 'a', intake: { healthConsent: true } })).toBe('');
    expect(consentBlockReason(null)).toContain('회원을 먼저');
    expect(consentBlockReason({ isVirtual: true })).toContain('미등록회원');
    expect(consentBlockReason({ id: 'a' })).toContain('문진이 없어');
    expect(consentBlockReason({ id: 'a', intake: { healthConsent: false } })).toContain('동의하지 않았습니다');
  });
  it('추천 3개 중 1개·2개만 시행해도 그대로 저장 기록이 된다(안 한 검사는 빠짐)', () => {
    const ids = ['lachman', 'valgus-stress-knee', 'mcmurray'];
    const one = buildSpecialRecord({ regionId: 'knee', selectedIds: ids, resultsById: { lachman: { L: { result: 'neg' } } }, recommendedIds: ids });
    expect(one.tests.map((t) => t.id)).toEqual(['lachman']);
    expect(one.summary.testedCount).toBe(1);
    const two = buildSpecialRecord({ regionId: 'knee', selectedIds: ids, resultsById: { lachman: { L: { result: 'neg' } }, mcmurray: { R: { result: 'pos', vas: 4 } } }, recommendedIds: ids });
    expect(two.tests.map((t) => t.id)).toEqual(['lachman', 'mcmurray']);
    expect(two.recommendedIds).toEqual(ids);
    const zero = buildSpecialRecord({ regionId: 'knee', selectedIds: ids, resultsById: {}, recommendedIds: ids });
    expect(zero.tests).toEqual([]);
  });
  it('저장 확인: 세션 id·종류·부위·건수가 맞아야 성공', () => {
    const rec = buildSpecialRecord({ regionId: 'knee', selectedIds: ['lachman', 'mcmurray'], resultsById: { lachman: { L: { result: 'neg' } }, mcmurray: { R: { result: 'pos', vas: 4 } } } });
    const sessions = [{ id: 's1', menu: 'special', data: rec }];
    expect(verifySavedSpecial(sessions, 's1', rec)).toEqual({ ok: true, reason: '', testedCount: 2, positiveCount: 1 });
    expect(verifySavedSpecial(sessions, '', rec).ok).toBe(false);
    expect(verifySavedSpecial(sessions, 's2', rec).reason).toContain('찾지 못');
    expect(verifySavedSpecial([{ id: 's1', menu: 'senior', data: { kind: 'senior_test' } }], 's1', rec).reason).toContain('종류');
    expect(verifySavedSpecial(sessions, 's1', { ...rec, regionId: 'ankle' }).reason).toContain('부위');
    expect(verifySavedSpecial(sessions, 's1', { ...rec, tests: [rec.tests[0]] }).reason).toContain('건수');
    expect(verifySavedSpecial(null, 's1').ok).toBe(false);
  });
});
