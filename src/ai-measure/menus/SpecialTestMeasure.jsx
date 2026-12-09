// ai-measure/menus/SpecialTestMeasure.jsx
// ════════════════════════════════════════════════════════════════════════
//  [스페셜 테스트 2026-12-09] 부위별 정형 도수검사 "체크" 기록. 실시간 녹화 없음.
//   · 대상 부위: 신규등록 문진에서 통증 체크한 부위(없으면 직접 선택).
//   · S(주관적 증상: 질문·VAS·위험 신호) → 추천 3개(+검색) → O(검사별 좌/우 체크 + VAS) → 연계·회차 비교 → 저장.
//   · 양성/음성은 트레이너가 체크한 값이다. 앱이 확정 판정하지 않고, 민감도·특이도는 점수에 쓰지 않는다.
//   · 저장은 기존 세션 저장(menu:'special', data.kind:'special_test')을 그대로 쓴다.
// ════════════════════════════════════════════════════════════════════════
import { useEffect, useMemo, useRef, useState } from 'react';
import { aiStore, store } from '../../demoData';
import { inputSignature } from '../core/resave';
import { useResave, ResaveBar } from './useResave.jsx';
import { extractPostureContext, pickLinkedPostureReport } from '../core/romPostureIntegration';
import {
  SPECIAL_REGIONS, regionLabel, STRUCTURE_OPTIONS, STRUCTURE_LABEL, PURPOSE_OPTIONS, PURPOSE_LABEL, purposeOf,
  getSpecialTest, filterSpecialTests, briefSteps, CAUTION_TEXT,
  SIDE_CHOICES, ONSET_OPTIONS, DURATION_OPTIONS, COURSE_OPTIONS, YESNO_OPTIONS,
  REGION_QUESTIONS, RED_FLAG_QUESTIONS, RED_FLAG_MESSAGE, prefillSubjective, regionsFromIntake, hasRedFlag,
  recommendSpecialTests, recommendMoreTests, combineSpecialInsights, pickRecentOtherRegions, RESULT_OPTIONS, SIDE_KEYS, SIDE_LABEL,
  buildSpecialRecord, vasReferral, suspectText, VAS_REFER_TEXT, VAS_REFER_AT, hasHealthConsent, consentBlockReason, verifySavedSpecial, specialHistory, compareSpecial, vasTrend, buildSpecialLinks, LINK_SOURCE_LABEL,
} from '../core/specialTests';
import SpecialTestReportSheet from '../../components/report/SpecialTestReportSheet';
import SpecialInsightList from '../../components/report/SpecialInsightList';

const INP = 'w-full rounded-lg border-2 border-slate-300 bg-white px-2 py-1.5 text-sm font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100';
const CARD = 'rounded-xl border-2 border-slate-200 p-2.5 dark:border-slate-700';
const ON = 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300';
const OFF = 'border-slate-300 dark:border-slate-600';
const RESULT_ON = {
  neg: 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  pain: 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  pos: 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300',
  unable: 'border-slate-500 bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100',
};
const INTAKE_AREA_LABEL = {
  neck_shoulder: '목·어깨', back_pelvis: '허리·골반', knee: '무릎', ankle_foot: '발목·발', elbow_wrist: '팔꿈치·손목', neuro: '저림·힘 빠짐',
};
const SIDE_KO = { L: '왼쪽', R: '오른쪽', B: '양쪽' };

/** 한 줄 선택 버튼(단일 선택). 같은 값을 다시 누르면 해제. */
function Choice({ options, value, onChange, testId }) {
  return (
    <div className="flex flex-wrap gap-1" data-testid={testId}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(value === o.value ? '' : o.value)}
          data-testid={testId ? `${testId}-${o.value}` : undefined} aria-pressed={value === o.value}
          className={`rounded-lg border-2 px-2.5 py-1.5 text-xs font-black ${value === o.value ? ON : OFF}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** VAS 가로 막대(0~10, 1점 단위). 값이 null 이면 '미입력'이고, 막대를 만지면 입력된다. */
export function VasSlider({ value, onChange, label, testId }) {
  const has = value != null;
  const v = has ? value : 0;
  return (
    <div data-testid={testId} className="space-y-0.5">
      <div className="flex items-center justify-between text-[11px] font-black">
        <span>{label}</span>
        <span className="font-mono">{has ? `${v} / 10` : '미입력'}</span>
      </div>
      <input
        type="range" min="0" max="10" step="1" value={v} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        onClick={(e) => { if (!has) onChange(Number(e.currentTarget.value)); }}
        data-testid={testId ? `${testId}-range` : undefined}
        className={`h-2 w-full cursor-pointer accent-rose-500 ${has ? '' : 'opacity-40'}`}
      />
      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
        <span>0 통증 없음</span>
        {has && <button type="button" onClick={() => onChange(null)} className="rounded border border-slate-300 px-1.5 text-[10px] font-bold dark:border-slate-600" data-testid={testId ? `${testId}-clear` : undefined}>지우기</button>}
        <span>10 최악</span>
      </div>
    </div>
  );
}

function CautionBanner({ caution }) {
  if (!caution) return null;
  return (
    <p className="rounded-lg border border-rose-300 bg-rose-50 p-1.5 text-[11px] font-bold text-rose-800 dark:bg-rose-500/10 dark:text-rose-300" data-testid="special-caution">
      ⚠ {CAUTION_TEXT[caution]}
    </p>
  );
}

function TestCard({ test, tag, symptomSide, results, onResult, onRemove }) {
  const steps = briefSteps(test);
  const hasNums = Number.isFinite(test.sens) || Number.isFinite(test.spec);
  return (
    <div className={CARD} data-testid={`special-test-${test.id}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black leading-tight">{test.ko}{tag && <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-slate-950">{tag}</span>}</p>
          <p className="text-[10px] font-semibold text-slate-500">{test.en} · {test.target}</p>
          {SIDE_KEYS.some((k) => results?.[k]?.result === 'pos') && suspectText(test) && (
            <p className="text-[11px] font-black text-rose-700 dark:text-rose-300" data-testid={`special-suspect-${test.id}`}>양성 → {suspectText(test)}</p>
          )}
          <p className="mt-0.5 flex flex-wrap gap-1 text-[10px] font-bold">
            {test.st && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">{STRUCTURE_LABEL[test.st]}</span>}
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">{PURPOSE_LABEL[purposeOf(test)]}</span>
          </p>
        </div>
        <button type="button" onClick={onRemove} className="rounded border border-slate-300 px-2 py-0.5 text-[10px] font-bold dark:border-slate-600" data-testid={`special-remove-${test.id}`}>뺌</button>
      </div>
      <CautionBanner caution={test.caution} />
      <details className="mt-1.5">
        <summary className="cursor-pointer text-[11px] font-black text-amber-700 dark:text-amber-300">시행 방법 요약</summary>
        <ol className="ml-4 mt-1 list-decimal space-y-0.5 text-[11px] font-semibold leading-snug">
          {steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
        {test.positive && <p className="mt-1 text-[11px] font-bold"><span className="text-rose-700 dark:text-rose-300">양성 기준</span> {test.positive}</p>}
        {hasNums && (
          <p className="mt-1 text-[10px] font-semibold text-slate-500">
            가이드 참고 수치(원문 논문 대조 전): 민감도 {Number.isFinite(test.sens) ? `${test.sens}%` : '-'} · 특이도 {Number.isFinite(test.spec) ? `${test.spec}%` : '-'} — 점수·판정에는 쓰지 않습니다.
          </p>
        )}
      </details>
      <div className="mt-2 space-y-2">
        {SIDE_KEYS.map((k) => {
          const cur = results?.[k] || {};
          return (
            <div key={k} className="rounded-lg bg-slate-50 p-1.5 dark:bg-slate-800/60" data-testid={`special-side-${test.id}-${k}`}>
              <p className="mb-1 text-[11px] font-black">{SIDE_LABEL[k]}{symptomSide === k || symptomSide === 'B' ? <span className="ml-1 text-amber-700 dark:text-amber-300">(증상 쪽)</span> : ''}</p>
              <div className="grid grid-cols-4 gap-1">
                {RESULT_OPTIONS.map((o) => (
                  <button key={o.value} type="button" aria-pressed={cur.result === o.value}
                    onClick={() => onResult(k, cur.result === o.value ? { result: '', vas: null } : { result: o.value, ...(o.value === 'neg' || o.value === 'unable' ? { vas: null } : {}) })}
                    data-testid={`special-r-${test.id}-${k}-${o.value}`}
                    className={`rounded-lg border-2 py-1.5 text-xs font-black ${cur.result === o.value ? RESULT_ON[o.value] : OFF}`}>
                    {o.label}
                  </button>
                ))}
              </div>
              {(cur.result === 'pain' || cur.result === 'pos') && (
                <div className="mt-1.5"><VasSlider value={cur.vas ?? null} onChange={(vas) => onResult(k, { vas })} label="검사 중 통증" testId={`special-vas-${test.id}-${k}`} /></div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function SpecialTestMeasure({ onBack, member = null, onSave = null, onViewInReport = null, onUpdate = null }) {
  const memberLabel = member ? (member.isVirtual ? '미등록회원' : `${member.name || '회원'} 회원`) : '';
  const intakeRows = useMemo(() => regionsFromIntake(member), [member]);

  const [regionId, setRegionId] = useState('');
  const [intakeRow, setIntakeRow] = useState(null);
  const [sub, setSub] = useState(() => prefillSubjective('', null));
  const [selectedIds, setSelectedIds] = useState([]);
  const [touched, setTouched] = useState(false); // 트레이너가 검사 목록을 직접 고쳤으면 추천이 바뀌어도 덮어쓰지 않는다
  const [results, setResults] = useState({});
  const [note, setNote] = useState('');
  const [customQ, setCustomQ] = useState('');
  const [filters, setFilters] = useState({ region: '', structure: '', purpose: '', query: '' });
  const startedAtRef = useRef(null);
  const endedAtRef = useRef(null);

  const [saveState, setSaveState] = useState({ state: 'idle', error: '' });
  const [savedRecord, setSavedRecord] = useState(null);
  const [savedSessionId, setSavedSessionId] = useState('');
  const [verify, setVerify] = useState(null); // 저장 직후 확인 결과 {ok, reason, testedCount, positiveCount}
  const [leaveAsk, setLeaveAsk] = useState(''); // 저장 안 한 채 나가려 할 때의 확인('back'|'new'|'menu')
  const consentOk = hasHealthConsent(member);

  // 같은 회원의 기존 기록(회차 비교·연계). 미등록회원은 이력이 없다.
  const [ctx, setCtx] = useState({ sessions: [], posture: [], rom: [] });
  useEffect(() => {
    if (!member?.id || member.isVirtual || !regionId) { setCtx({ sessions: [], posture: [], rom: [] }); return undefined; }
    let cancelled = false;
    Promise.all([aiStore.ensureSessions(member.id), aiStore.ensurePostureReports(member.id), aiStore.ensureRomReports(member.id)])
      .then(([sessions, posture, rom]) => { if (!cancelled) setCtx({ sessions: sessions || [], posture: posture || [], rom: rom || [] }); })
      .catch(() => { if (!cancelled) setCtx({ sessions: aiStore.getSessions(member.id) || [], posture: [], rom: [] }); });
    return () => { cancelled = true; };
  }, [member?.id, member?.isVirtual, regionId]);

  const history = useMemo(() => specialHistory(ctx.sessions, regionId), [ctx.sessions, regionId]);
  const previous = useMemo(() => history.find((h) => h.sessionId !== savedSessionId) || null, [history, savedSessionId]);

  const recs = useMemo(() => recommendSpecialTests({ regionId, aggravators: sub.aggravators }), [regionId, sub.aggravators]);
  const questions = REGION_QUESTIONS[regionId] || { base: [], chips: [] };

  // 연계(참고 문구)와 종합 소견이 같은 자세·신체정보 값을 쓴다.
  const linkSrc = useMemo(() => {
    let postureReport = null; let postureContext = null;
    try { postureReport = pickLinkedPostureReport(ctx.posture); postureContext = postureReport ? extractPostureContext(postureReport) : null; } catch { /* 자세 연계 생략 */ }
    let bodyRecords = [];
    try { bodyRecords = member?.id && !member.isVirtual ? (store.getBodyRecords?.(member.id) || []) : []; } catch { bodyRecords = []; }
    return { postureReport, postureContext, bodyRecords };
  }, [ctx.posture, member]);
  const links = useMemo(() => {
    if (!regionId) return [];
    return buildSpecialLinks({
      regionId, side: sub.side === 'L' || sub.side === 'R' ? sub.side : '',
      bodyRecords: linkSrc.bodyRecords, postureContext: linkSrc.postureContext, postureReport: linkSrc.postureReport, romReports: ctx.rom,
    });
  }, [regionId, sub.side, linkSrc, ctx.rom]);

  // 분석·평가: 체크한 검사 → 부위 안 소견, + 같은 회원의 다른 부위 스페셜 테스트·ROM 과 결합 소견(저장 기록에 함께 남긴다).
  const baseDraft = useMemo(() => (regionId ? buildSpecialRecord({
    regionId, subjective: sub, selectedIds, resultsById: results, recommendedIds: recs.map((r) => r.id),
    links, trainerNote: note, intakeRow, startedAt: startedAtRef.current, endedAt: null,
  }) : null), [regionId, sub, selectedIds, results, recs, links, note, intakeRow]);
  const combos = useMemo(() => {
    if (!baseDraft || baseDraft.tests.length === 0) return [];
    try {
      return combineSpecialInsights({
        current: baseDraft, others: pickRecentOtherRegions(ctx.sessions, regionId), romReports: ctx.rom,
        postureContext: linkSrc.postureContext, postureDate: linkSrc.postureReport ? String(linkSrc.postureReport.measuredAt || linkSrc.postureReport.createdAt || '').slice(0, 10) : '',
        bodyRecords: linkSrc.bodyRecords,
      });
    } catch { return []; }
  }, [baseDraft, ctx.sessions, ctx.rom, regionId, linkSrc]);
  const draft = useMemo(() => (baseDraft ? buildSpecialRecord({
    regionId, subjective: sub, selectedIds, resultsById: results, recommendedIds: recs.map((r) => r.id),
    links, trainerNote: note, intakeRow, startedAt: startedAtRef.current, endedAt: null, combos,
  }) : null), [baseDraft, combos, regionId, sub, selectedIds, results, recs, links, note, intakeRow]);
  // ① 음성이 2개 이상이면 추가 검사 추천
  const more = useMemo(() => recommendMoreTests({ regionId, aggravators: sub.aggravators, tests: draft?.tests || [], selectedIds }), [regionId, sub.aggravators, draft, selectedIds]);
  const liveCompare = useMemo(() => (draft && previous ? compareSpecial(draft, previous.data) : null), [draft, previous]);
  const trend = useMemo(() => vasTrend(history), [history]);
  // VAS 5 이상(지금 통증·검사 중 통증) → '전문의 진료 권장'
  const vasRef = useMemo(() => vasReferral({ tests: draft?.tests || [], subjective: sub }), [draft, sub]);

  const pickRegion = (id, row = null) => {
    startedAtRef.current = new Date().toISOString();
    endedAtRef.current = null;
    const base = prefillSubjective(id, member);
    setRegionId(id); setIntakeRow(row); setSub(base);
    setSelectedIds(recommendSpecialTests({ regionId: id, aggravators: [] }).map((r) => r.id));
    setTouched(false); setResults({}); setNote(''); setCustomQ('');
    setFilters({ region: id, structure: '', purpose: '', query: '' });
    setSaveState({ state: 'idle', error: '' }); setSavedRecord(null); setSavedSessionId(''); setVerify(null); setLeaveAsk(''); resave.clear();
  };
  const backToPick = () => { setRegionId(''); setIntakeRow(null); setSelectedIds([]); setResults({}); setSavedRecord(null); setSavedSessionId(''); setSaveState({ state: 'idle', error: '' }); setVerify(null); setLeaveAsk(''); resave.clear(); };

  const setSubField = (patch) => setSub((s) => ({ ...s, ...patch }));
  const toggleAggravator = (id) => {
    const next = sub.aggravators.includes(id) ? sub.aggravators.filter((x) => x !== id) : [...sub.aggravators, id];
    setSubField({ aggravators: next });
    if (!touched) setSelectedIds(recommendSpecialTests({ regionId, aggravators: next }).map((r) => r.id));
  };
  const addCustom = () => {
    const q = customQ.trim();
    if (!q || sub.customQuestions.length >= 8) return;
    setSubField({ customQuestions: [...sub.customQuestions, { q: q.slice(0, 80), a: '', memo: '' }] });
    setCustomQ('');
  };
  const patchCustom = (i, patch) => setSubField({ customQuestions: sub.customQuestions.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const dropCustom = (i) => setSubField({ customQuestions: sub.customQuestions.filter((_, j) => j !== i) });

  const addTest = (id) => { setTouched(true); setSelectedIds((l) => (l.includes(id) ? l : [...l, id])); };
  const removeTest = (id) => {
    setTouched(true);
    setSelectedIds((l) => l.filter((x) => x !== id));
    setResults((r) => { const n = { ...r }; delete n[id]; return n; });
  };
  const setResult = (id, side, patch) => setResults((r) => ({ ...r, [id]: { ...(r[id] || {}), [side]: { ...((r[id] || {})[side] || {}), ...patch } } }));
  const useRecommended = () => { setTouched(false); setSelectedIds(recs.map((r) => r.id)); };

  const browse = useMemo(() => filterSpecialTests(filters), [filters]);
  const recTag = (id) => (recs.some((r) => r.id === id) ? '추천' : '');

  // 저장 · 재저장
  const makeRecord = () => buildSpecialRecord({
    regionId, subjective: sub, selectedIds, resultsById: results, recommendedIds: recs.map((r) => r.id),
    links, trainerNote: note, intakeRow, startedAt: startedAtRef.current, endedAt: endedAtRef.current || new Date().toISOString(), combos,
  });
  const resave = useResave({ onUpdate, sig: inputSignature(sub, results, selectedIds, note) });
  const doResave = () => resave.run(makeRecord, (record) => setSavedRecord(record));
  const hasInput = !!draft && (draft.tests.length > 0 || draft.subjective.vasNow != null || draft.subjective.vasWorst != null);

  const save = async () => {
    if (!onSave || !member || saveState.state === 'saving' || saveState.state === 'saved') return;
    if (!consentOk) { setSaveState({ state: 'error', error: consentBlockReason(member) }); return; }
    setSaveState({ state: 'saving', error: '' });
    endedAtRef.current = new Date().toISOString();
    const record = makeRecord();
    try {
      const session = await onSave(record);
      setSavedRecord(record);
      setSavedSessionId(session?.id || '');
      resave.markSaved(session);
      const nowSessions = member?.id ? (aiStore.getSessions(member.id) || []) : [];
      if (member?.id) setCtx((c) => ({ ...c, sessions: nowSessions.length ? nowSessions : c.sessions }));
      setVerify(verifySavedSpecial(nowSessions, session?.id || '', record));
      setSaveState({ state: 'saved', error: '' });
    } catch (e) {
      setSaveState({ state: 'error', error: e?.message || '저장에 실패했습니다.' });
    }
  };

  const unsaved = !!regionId && hasInput && saveState.state !== 'saved';
  // 저장 안 한 기록이 있으면 나가기 전에 한 번 확인한다(저장유무 확인).
  const guardedLeave = (kind, go) => { if (unsaved && saveState.state !== 'saving') { setLeaveAsk(kind); return; } go(); };
  const doneCount = draft ? draft.tests.length : 0;

  const redFlag = hasRedFlag(sub);
  const symptomSide = sub.side;

  // 건강정보 수집·이용 동의(신규등록 문진, 선택)를 한 등록 회원만 쓸 수 있다.
  if (!consentOk) {
    return (
      <div className="mx-auto max-w-lg space-y-3 p-3 text-slate-900 dark:text-slate-100" data-testid="special-measure">
        <div className="flex items-center gap-2">
          {onBack && <button type="button" onClick={onBack} className="rounded-lg border-2 border-slate-300 px-3 py-1.5 text-sm font-bold dark:border-slate-600" data-testid="special-back">← 메뉴</button>}
          <h2 className="text-base font-black">스페셜 테스트</h2>
          {memberLabel && <span className="ml-auto text-xs font-bold text-slate-500">{memberLabel}</span>}
        </div>
        <div className="space-y-1.5 rounded-xl border-2 border-amber-400 bg-amber-50 p-3 text-xs font-bold leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-testid="special-no-consent">
          <p className="text-sm font-black">건강정보 동의가 있어야 사용할 수 있습니다</p>
          <p>{consentBlockReason(member)}</p>
          <p className="font-semibold">스페셜 테스트는 통증·건강 상태를 다루므로, 신규등록 문진의 <b>[선택] 건강정보 수집·이용 동의</b>를 한 등록 회원에게만 쓸 수 있습니다. 회원 상세에서 문진을 작성·수정하고 동의를 받은 뒤 다시 열어 주세요.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-3 p-3 text-slate-900 dark:text-slate-100" data-testid="special-measure">
      <div className="flex items-center gap-2">
        {onBack && <button type="button" onClick={regionId ? (saveState.state !== 'saving' ? () => guardedLeave('back', backToPick) : undefined) : onBack} className="rounded-lg border-2 border-slate-300 px-3 py-1.5 text-sm font-bold dark:border-slate-600" data-testid="special-back">{regionId ? '← 부위' : '← 메뉴'}</button>}
        <h2 className="text-base font-black">스페셜 테스트{regionId ? ` · ${regionLabel(regionId)}` : ''}</h2>
        {memberLabel && <span className="ml-auto text-xs font-bold text-slate-500">{memberLabel}</span>}
      </div>

      {!regionId && (
        <div className="space-y-3" data-testid="special-pick">
          <p className="rounded-lg bg-slate-50 p-2 text-[11px] font-semibold leading-relaxed dark:bg-slate-800/70">
            부위별 정형 도수검사를 <b>체크</b>로 기록합니다(녹화 없음). 양성·음성은 트레이너가 체크한 값이며 진단이 아닙니다. 같은 방법으로 다시 했을 때의 변화를 보는 데 가장 쓸모가 있습니다.
          </p>
          {intakeRows.length > 0 ? (
            <div className={CARD}>
              <p className="mb-1 text-xs font-black">신규등록 문진에서 통증 체크한 부위</p>
              <div className="grid grid-cols-1 gap-1.5">
                {intakeRows.map((r) => (
                  <button key={r.regionId} type="button" onClick={() => pickRegion(r.regionId, r)} data-testid={`special-intake-${r.regionId}`}
                    className="flex items-center justify-between rounded-xl border-2 border-amber-400 bg-amber-50 px-3 py-2.5 text-left text-sm font-black text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                    <span>{regionLabel(r.regionId)}</span>
                    <span className="text-[11px] font-bold">{INTAKE_AREA_LABEL[r.area] || ''}{r.side ? ` · ${SIDE_KO[r.side] || ''}` : ''}{r.levelLabel ? ` · ${r.levelLabel}` : ''}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <p className="rounded-lg border border-slate-300 p-2 text-[11px] font-bold text-slate-600 dark:border-slate-600 dark:text-slate-300" data-testid="special-no-intake">
              {member && !member.isVirtual
                ? '신규등록 문진에 통증 체크한 부위가 없습니다. 아래에서 부위를 직접 고르세요.'
                : '문진 정보가 없습니다. 아래에서 부위를 직접 고르세요.'}
            </p>
          )}
          <details open={intakeRows.length === 0} className={CARD}>
            <summary className="cursor-pointer text-xs font-black">{intakeRows.length ? '다른 부위 직접 선택' : '부위 선택'}</summary>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {SPECIAL_REGIONS.map((r) => (
                <button key={r.id} type="button" onClick={() => pickRegion(r.id, null)} data-testid={`special-region-${r.id}`}
                  className={`rounded-xl border-2 px-2 py-2 text-xs font-black ${OFF}`}>{r.label}</button>
              ))}
            </div>
          </details>
        </div>
      )}

      {regionId && (
        <div className="space-y-3">
          {intakeRow && <p className="text-[11px] font-bold text-slate-500">문진: {INTAKE_AREA_LABEL[intakeRow.area] || ''}{intakeRow.side ? ` · ${SIDE_KO[intakeRow.side] || ''}` : ''}{intakeRow.levelLabel ? ` · ${intakeRow.levelLabel}` : ''}</p>}
          {redFlag && <p className="rounded-xl border-2 border-rose-400 bg-rose-50 p-2 text-xs font-black text-rose-800 dark:bg-rose-500/10 dark:text-rose-300" data-testid="special-redflag">⚠ {RED_FLAG_MESSAGE}</p>}

          {/* S */}
          <section className={`${CARD} space-y-2.5`} data-testid="special-subjective">
            <p className="text-sm font-black">S · 주관적 증상 <span className="text-[11px] font-bold text-slate-500">회원에게 물어보고 체크</span></p>
            <div><p className="mb-1 text-[11px] font-black">아픈 쪽</p><Choice options={SIDE_CHOICES} value={sub.side} onChange={(v) => setSubField({ side: v })} testId="special-side" /></div>
            <div><p className="mb-1 text-[11px] font-black">어떻게 시작됐나</p><Choice options={ONSET_OPTIONS} value={sub.onset} onChange={(v) => setSubField({ onset: v })} testId="special-onset" /></div>
            <div><p className="mb-1 text-[11px] font-black">얼마나 됐나</p><Choice options={DURATION_OPTIONS} value={sub.duration} onChange={(v) => setSubField({ duration: v })} testId="special-duration" /></div>
            <div><p className="mb-1 text-[11px] font-black">요즘 경과</p><Choice options={COURSE_OPTIONS} value={sub.course} onChange={(v) => setSubField({ course: v })} testId="special-course" /></div>
            {questions.chips.length > 0 && (
              <div>
                <p className="mb-1 text-[11px] font-black">이 부위 증상 (해당되면 모두 체크 → 추천 검사가 바뀝니다)</p>
                <div className="flex flex-wrap gap-1" data-testid="special-chips">
                  {questions.chips.map((c) => (
                    <button key={c.id} type="button" aria-pressed={sub.aggravators.includes(c.id)} onClick={() => toggleAggravator(c.id)} data-testid={`special-chip-${c.id}`}
                      className={`rounded-lg border-2 px-2 py-1 text-left text-[11px] font-bold ${sub.aggravators.includes(c.id) ? ON : OFF}`}>{c.label}</button>
                  ))}
                </div>
              </div>
            )}
            {RED_FLAG_QUESTIONS.map((q) => (
              <div key={q.key}><p className="mb-1 text-[11px] font-black">{q.label}</p><Choice options={YESNO_OPTIONS} value={sub[q.key]} onChange={(v) => setSubField({ [q.key]: v })} testId={`special-${q.key}`} /></div>
            ))}
            <div className="space-y-2 rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
              <VasSlider value={sub.vasNow} onChange={(v) => setSubField({ vasNow: v })} label="지금 통증 (VAS)" testId="special-vas-now" />
              <VasSlider value={sub.vasWorst} onChange={(v) => setSubField({ vasWorst: v })} label="최근 가장 심할 때 (VAS)" testId="special-vas-worst" />
              {vasRef.vasNow !== null && vasRef.vasNow >= VAS_REFER_AT && (
                <p className="text-[11px] font-black text-rose-700 dark:text-rose-300" data-testid="special-vas-now-refer">⚠ 지금 통증 {vasRef.vasNow}/10 — {VAS_REFER_TEXT}</p>
              )}
            </div>
            <div>
              <p className="mb-1 text-[11px] font-black">추가 질문 (필요할 때 직접 만들기)</p>
              {sub.customQuestions.map((c, i) => (
                <div key={i} className="mb-1.5 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700" data-testid={`special-custom-${i}`}>
                  <div className="flex items-start gap-1"><p className="flex-1 text-[11px] font-bold">{c.q}</p><button type="button" onClick={() => dropCustom(i)} className="rounded border border-slate-300 px-1.5 text-[10px] font-bold dark:border-slate-600">삭제</button></div>
                  <Choice options={YESNO_OPTIONS} value={c.a} onChange={(v) => patchCustom(i, { a: v })} />
                  <input className={`${INP} mt-1`} placeholder="메모(선택)" value={c.memo} maxLength={120} onChange={(e) => patchCustom(i, { memo: e.target.value })} />
                </div>
              ))}
              {sub.customQuestions.length < 8 && (
                <div className="flex gap-1">
                  <input className={INP} placeholder="예: 운동 중 소리가 나나요?" value={customQ} maxLength={80} onChange={(e) => setCustomQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} data-testid="special-custom-input" />
                  <button type="button" onClick={addCustom} disabled={!customQ.trim()} className="shrink-0 rounded-lg bg-slate-800 px-3 text-xs font-black text-white disabled:opacity-40 dark:bg-slate-200 dark:text-slate-900" data-testid="special-custom-add">추가</button>
                </div>
              )}
            </div>
            <label className="block text-[11px] font-black">메모<textarea className={INP} rows={2} maxLength={300} value={sub.note} onChange={(e) => setSubField({ note: e.target.value })} /></label>
          </section>

          {/* 추천 + 선택 */}
          <section className="space-y-2" data-testid="special-selection">
            <div className="flex items-center gap-2">
              <p className="text-sm font-black">O · 검사 체크</p>
              {touched && recs.length > 0 && <button type="button" onClick={useRecommended} className="ml-auto rounded-lg border-2 border-amber-400 px-2 py-1 text-[11px] font-black text-amber-700 dark:text-amber-300" data-testid="special-use-rec">추천 {recs.length}개로 되돌리기</button>}
            </div>
            {recs.length === 0 && (
              <p className="rounded-lg bg-slate-50 p-2 text-[11px] font-semibold dark:bg-slate-800/70" data-testid="special-no-rec">
                이 부위는 시행에 주의가 필요한 검사만 있어 자동 추천하지 않습니다. 어지럼·신경 증상이 있으면 의료기관 확인이 먼저입니다. 필요하면 아래 '검사 더 찾기'에서 직접 고르세요.
              </p>
            )}
            {recs.length > 0 && (
              <p className="text-[11px] font-semibold text-slate-500" data-testid="special-rec-why">
                추천 {recs.length}개: {recs.map((r) => `${getSpecialTest(r.id)?.ko}(${r.reasons[0] || ''})`).join(' · ')}
              </p>
            )}
            <p className="text-[11px] font-semibold text-slate-500" data-testid="special-count-hint">
              추천은 보통 3개지만 <b>1개든 2~3개든 필요한 만큼만</b> 시행하면 됩니다. 모두 할 필요 없고, 체크하지 않은 검사는 저장되지 않습니다.
              {selectedIds.length > 0 && <> 지금 <b data-testid="special-count">{doneCount}</b>개 체크 / 담은 검사 {selectedIds.length}개.</>}
            </p>
            {vasRef.refer && (
              <div className="rounded-xl border-2 border-rose-400 bg-rose-50 p-2 text-xs font-black text-rose-800 dark:bg-rose-500/10 dark:text-rose-300" data-testid="special-vas-refer">
                ⚠ {vasRef.reasons.map((r) => `${r.label} VAS ${r.value}/10`).join(' · ')} — {VAS_REFER_TEXT}
                <span className="block text-[10px] font-semibold">VAS {VAS_REFER_AT} 이상이면 센터 검사만으로 판단하지 말고 의료기관(전문의) 확인을 안내하세요.</span>
              </div>
            )}
            {more.triggered && (more.extra.length > 0 || more.related.length > 0) && (
              <div className="space-y-1.5 rounded-xl border-2 border-sky-300 bg-sky-50 p-2 dark:border-sky-500/40 dark:bg-sky-500/10" data-testid="special-extra">
                <p className="text-xs font-black text-sky-900 dark:text-sky-200">음성 {more.negativeCount}개 — 다른 검사도 권합니다 <span className="font-semibold">(필요한 것만 담으세요)</span></p>
                {more.extra.map((x) => {
                  const t = getSpecialTest(x.id);
                  if (!t) return null;
                  return (
                    <div key={x.id} className="flex items-start gap-2 rounded-lg bg-white/70 p-1.5 dark:bg-slate-900/40" data-testid={`special-extra-${x.id}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-black">{t.ko}</p>
                        <p className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">{t.target}</p>
                        <p className="text-[10px] font-semibold text-sky-800 dark:text-sky-300">{x.reasons.join(' · ')}</p>
                      </div>
                      <button type="button" onClick={() => addTest(x.id)} className="shrink-0 rounded-lg bg-sky-600 px-2 py-1 text-[11px] font-black text-white" data-testid={`special-extra-add-${x.id}`}>담기</button>
                    </div>
                  );
                })}
                {more.extra.length === 0 && <p className="text-[11px] font-semibold text-slate-600">이 부위에서 더 권할 검사는 없습니다.</p>}
                {more.related.length > 0 && (
                  <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200" data-testid="special-related">
                    다른 부위도 확인: {more.related.map((r) => `${regionLabel(r.id)}(${r.why})`).join(' · ')}
                  </p>
                )}
              </div>
            )}
            {selectedIds.length === 0 && <p className="text-[11px] font-bold text-slate-500">선택된 검사가 없습니다.</p>}
            {selectedIds.map((id) => {
              const t = getSpecialTest(id);
              if (!t) return null;
              return <TestCard key={id} test={t} tag={recTag(id)} symptomSide={symptomSide} results={results[id]} onResult={(side, patch) => setResult(id, side, patch)} onRemove={() => removeTest(id)} />;
            })}

            <details className={CARD} data-testid="special-browse">
              <summary className="cursor-pointer text-xs font-black">검사 더 찾기 (부위·평가대상·목적별)</summary>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                <label>부위
                  <select className={INP} value={filters.region} onChange={(e) => setFilters({ ...filters, region: e.target.value })} data-testid="special-f-region">
                    <option value="">전체</option>{SPECIAL_REGIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                  </select>
                </label>
                <label>평가 대상
                  <select className={INP} value={filters.structure} onChange={(e) => setFilters({ ...filters, structure: e.target.value })} data-testid="special-f-structure">
                    <option value="">전체</option>{STRUCTURE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </label>
                <label>목적
                  <select className={INP} value={filters.purpose} onChange={(e) => setFilters({ ...filters, purpose: e.target.value })} data-testid="special-f-purpose">
                    <option value="">전체</option>{PURPOSE_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </label>
              </div>
              <input className={`${INP} mt-1.5`} placeholder="검사 이름 검색" value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} data-testid="special-f-query" />
              <p className="mt-1 text-[10px] font-semibold text-slate-500">목적은 가이드의 민감도·특이도 참고 수치로 나눈 어림 분류입니다(선별용=민감도 높음, 확인용=특이도 높음). 결과 {browse.length}개{browse.length > 30 ? ' (앞 30개만 표시)' : ''}</p>
              <ul className="mt-1 max-h-72 space-y-1 overflow-y-auto" data-testid="special-browse-list">
                {browse.slice(0, 30).map((t) => {
                  const has = selectedIds.includes(t.id);
                  return (
                    <li key={t.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-1.5 dark:border-slate-700">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-black">{t.ko}{t.caution ? ' ⚠' : ''}</p>
                        <p className="truncate text-[10px] font-semibold text-slate-500">{regionLabel(t.region)} · {t.st ? STRUCTURE_LABEL[t.st] : '-'} · {PURPOSE_LABEL[purposeOf(t)]}</p>
                      </div>
                      <button type="button" disabled={has} onClick={() => addTest(t.id)} data-testid={`special-add-${t.id}`}
                        className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-black text-white disabled:opacity-40 dark:bg-slate-200 dark:text-slate-900">{has ? '담김' : '담기'}</button>
                    </li>
                  );
                })}
              </ul>
            </details>
          </section>

          {/* 연계 · 비교 */}
          {draft?.insights && (draft.insights.findings.length + draft.insights.lowered.length + draft.insights.combos.length > 0) && (
            <section className={CARD} data-testid="special-insights">
              <p className="mb-1 text-xs font-black">분석·평가 (참고)</p>
              <SpecialInsightList insights={draft.insights} testIdPrefix="special-insight" />
            </section>
          )}
          {links.length > 0 && (
            <section className={CARD} data-testid="special-links">
              <p className="mb-1 text-xs font-black">기존 측정 연계 <span className="font-semibold text-slate-500">참고용</span></p>
              <ul className="space-y-1 text-[11px] font-semibold leading-snug">
                {links.map((l, i) => <li key={`${l.source}${i}`}><b>{LINK_SOURCE_LABEL[l.source] || l.label}</b> · {l.text}</li>)}
              </ul>
            </section>
          )}
          {(previous || trend.length > 1) && (
            <section className={CARD} data-testid="special-compare">
              <p className="mb-1 text-xs font-black">회차 비교 {previous ? `· 직전 ${previous.date || ''}` : ''}</p>
              {liveCompare ? (
                <div className="space-y-0.5 text-[11px] font-semibold">
                  {Number.isFinite(liveCompare.vasNow.delta) && <p>지금 통증 VAS {liveCompare.vasNow.from} → {liveCompare.vasNow.to} ({liveCompare.vasNow.delta > 0 ? '+' : ''}{liveCompare.vasNow.delta})</p>}
                  <p>호전 {liveCompare.improved}건 · 악화 {liveCompare.worsened}건 (같은 검사·같은 쪽끼리)</p>
                </div>
              ) : <p className="text-[11px] font-semibold text-slate-500">검사를 체크하면 직전 회차와 비교합니다.</p>}
              {trend.length > 1 && <p className="mt-1 text-[11px] font-semibold text-slate-500" data-testid="special-trend">VAS 추이: {trend.map((t) => `${(t.date || '').slice(5)} ${t.vasNow}`).join(' → ')}</p>}
            </section>
          )}

          <label className="block text-[11px] font-black">트레이너 메모<textarea className={INP} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="special-note" /></label>

          {saveState.state === 'saved' && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">✓ {memberLabel} 측정 이력에 저장했습니다.</p>
              {verify?.ok && (
                <p className="rounded-lg bg-emerald-50 p-1.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300" data-testid="special-verify-ok">
                  저장 확인됨 · 검사 {verify.testedCount}건(양성 {verify.positiveCount}건) · {regionLabel(regionId)}
                </p>
              )}
              {verify && !verify.ok && (
                <p className="rounded-lg border border-amber-400 bg-amber-50 p-1.5 text-[11px] font-bold text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" data-testid="special-verify-fail">
                  ⚠ 저장 확인을 못 했습니다 — {verify.reason} 결과리포트·측정 이력에서 기록이 보이는지 확인해 주세요.
                </p>
              )}
              {onViewInReport && !member?.isVirtual && (
                <button type="button" onClick={onViewInReport} data-testid="special-view-report"
                  className="w-full rounded-xl border-2 border-amber-400 bg-amber-50 py-2.5 text-sm font-black text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">결과리포트에서 저장된 기록 보기 →</button>
              )}
              <ResaveBar resave={resave} onResave={doResave} testId="special-resave" />
            </div>
          )}
          {saveState.error && <p className="text-xs font-bold text-red-600 dark:text-red-400" data-testid="special-save-error">저장되지 않았습니다. {saveState.error}</p>}
          {unsaved && !leaveAsk && <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300" data-testid="special-unsaved">아직 저장하지 않았습니다 — 체크한 {doneCount}개 검사는 저장해야 기록에 남습니다.</p>}
          {leaveAsk && (
            <div className="space-y-1.5 rounded-xl border-2 border-rose-400 bg-rose-50 p-2 dark:bg-rose-500/10" data-testid="special-leave-ask">
              <p className="text-xs font-black text-rose-800 dark:text-rose-300">저장하지 않은 기록이 있습니다. 저장하지 않고 나갈까요?</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setLeaveAsk('')} className="rounded-lg border-2 border-slate-300 py-2 text-xs font-black dark:border-slate-600" data-testid="special-leave-stay">계속 작성</button>
                <button type="button" onClick={backToPick} className="rounded-lg bg-rose-600 py-2 text-xs font-black text-white" data-testid="special-leave-go">저장 안 하고 나가기</button>
              </div>
            </div>
          )}
          {!member && <p className="text-[11px] font-bold text-slate-500">저장하려면 허브에서 회원을 선택하거나 미등록회원 정보를 입력하세요.</p>}
          {!hasInput && saveState.state !== 'saved' && <p className="text-[11px] font-semibold text-slate-500" data-testid="special-empty-hint">검사를 한 가지 이상 체크하거나 통증 VAS를 입력하면 저장할 수 있습니다.</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => guardedLeave('new', backToPick)} disabled={saveState.state === 'saving'} className="rounded-xl border-2 border-slate-300 py-3 text-sm font-bold dark:border-slate-600" data-testid="special-new">
              {saveState.state === 'saved' || !member ? '다른 부위 / 새 기록' : '버리고 부위 다시 선택'}
            </button>
            {member && onSave && saveState.state !== 'saved' ? (
              <button type="button" onClick={save} disabled={saveState.state === 'saving' || !hasInput} data-testid="special-save" className="rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 disabled:opacity-40">
                {saveState.state === 'saving' ? '저장 중…' : saveState.state === 'error' ? '다시 저장' : `${memberLabel} 기록에 저장`}
              </button>
            ) : <span />}
          </div>

          {saveState.state === 'saved' && savedRecord && (
            <div className="pt-2">
              <SpecialTestReportSheet report={savedRecord} member={member} previous={previous?.data || null}
                history={history.map((h) => ({ ...h.data, startedAt: h.data?.startedAt || h.at }))} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
