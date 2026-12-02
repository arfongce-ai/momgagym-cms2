// ai-measure/menus/BarbellLiftingHub.jsx
// ════════════════════════════════════════════════════════════════════════
//  바벨 리프팅 통합 탭 — 세 측정을 한 메뉴에서 유기적으로.
//   mode='vbt'     → VbtMeasure       (속도 기반 트레이닝 · 관절 인식 자동 반복)
//   mode='onerm'   → OneRMEstimate    (3대 운동 카메라 · 1RM 추정)
//   ※ 역도(궤적) 실시간 모드는 폐지 — 올림픽 리프트는 VBT(실시간/고속영상)로 측정.
//
//  설계(측정 정직성 · 근거기반):
//   - 상단에 [VBT/1RM] 모드 선택기를 두고, 1RM은 3대 운동 카메라로 바로 진입.
//   - 저장은 Hub 가 단일 책임으로 처리: 각 모듈의 onSave 페이로드를 표준
//     exerciseType + source + metrics 규약(buildLiftingPayload)으로 변환.
//   - peakVelocity 는 lifting.js 의 게이트로 고속영상에서만 채워진다.
//   - 별도 컬렉션을 새로 파지 않고 기존 'ai' + unifiedReport 흐름을 그대로 사용
//     (점프/보행/자세/ROM 과 동일) — 통합 리포트·카카오 공유·이력에 자연 합류.
//   - JumpAnalysisHub 패턴을 그대로 따른다(검증된 구조 재사용).
// ════════════════════════════════════════════════════════════════════════
import React, { useState, useCallback, useMemo, useRef, useLayoutEffect, useEffect } from 'react';
import VbtMeasure from './VbtMeasure';
import OneRMEstimate from './OneRMEstimate';
import LiftingUploadAnalysis from './LiftingUploadAnalysis';
import LiftingReportDashboard from './LiftingReportDashboard';
import MeasureRecordConfirm from '../components/MeasureRecordConfirm.jsx';
import { adjustOneRmReps } from '../core/oneRmRepAdjust';
import { useHardwareBack } from '../core/useHardwareBack';
import {
  exercisesForMode, lift1rmToExercise,
  vbtConfidence, estimateMeanPower, buildLiftingPayload, detectMeasurementOutlier, repEstimateConfidence,
} from '../core/lifting';
import { buildLoadVelocityPoint } from '../core/loadVelocityProfile';
import { aiStore } from '../../demoData';
import { resolveBodyMetrics } from '../../services/bodyMetrics';
import { recommendedViews } from '../core/cameraViewGuide';

const MODES = [
  ['vbt',     '⚡ VBT'],
  ['onerm',   '💪 1RM'],
];
const STRENGTH_EXERCISES = exercisesForMode('onerm');

export default function BarbellLiftingHub({ member, onBack, onSave, onSaveToFirebase, onMemberHeightChange, onViewInReport }) {
  const save = onSaveToFirebase || onSave;
  const [mode, setMode] = useState('vbt');
  // 공통 종목 — 모드 전환 시 해당 모드에서 유효하면 유지, 아니면 첫 항목으로.
  const [exerciseType, setExerciseType] = useState(() => exercisesForMode('vbt')[0]?.key || 'squat');
  const [showGuide, setShowGuide] = useState(false);
  const [vbtCameraStartSignal, setVbtCameraStartSignal] = useState(1); // 마운트 즉시 카메라
  const [oneRmCameraStartSignal, setOneRmCameraStartSignal] = useState(0);
  // 측정 방식 — 역도/VBT만. 'live'(실시간 추적) | 'upload'(고속영상 슬로모 분석).
  const [captureMode, setCaptureMode] = useState('live');
  // 측정 완료 후 표시할 리포트.
  const [report, setReport] = useState(null);
  // 흐름: measure(탭 선택+측정) → record(기록·확인) → report
  const [view, setView] = useState('measure'); // measure | record | report
  const [pending, setPending] = useState(null);
  const [saveState, setSaveState] = useState('idle');
  // 폰 뒤로가기: report/record 면 측정 화면으로 한 단계만 복귀.
  useHardwareBack(!!report || view === 'record', () => {
    setReport(null); setPending(null); setView('measure');
  });
  const sessionHistoryRef = useRef(null);
  // [전/후 변화 요약 2026-08-31] 저장된 report가 뜨면 같은 회원의 직전 "같은
  // 종목·같은 측정 모드"(mode+exerciseType 둘 다 같아야 의미 있는 비교 —
  // VBT 스쿼트와 1RM 벤치프레스를 섞어 비교하면 무의미) 리프팅 세션을 하나
  // 불러온다. 전용 컬렉션 없이 세션(menu:'lifting')에 저장되므로
  // aiStore.ensureSessions 사용(JumpAnalysisHub.jsx의 jumpSubType 매칭과 동일 발상).
  const [previousReport, setPreviousReport] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (!report || !member?.id || member?.isVirtual) { setPreviousReport(null); return undefined; }
    (async () => {
      try {
        const list = await aiStore.ensureSessions(member.id);
        if (cancelled) return;
        const matching = (list || []).filter((s) => s.menu === 'lifting' && s.id !== report.id
          && s.data?.mode === report.mode && s.data?.exerciseType === report.exerciseType);
        const sorted = matching.sort((a, b) => String(b.recordedAtFull || b.recordedAt || '')
          .localeCompare(String(a.recordedAtFull || a.recordedAt || '')));
        setPreviousReport(sorted[0]?.data || null);
      } catch (e) {
        if (!cancelled) setPreviousReport(null);
      }
    })();
    return () => { cancelled = true; };
  }, [report, member?.id, member?.isVirtual]);

  // ── 오버레이 겹침 수정 ──
  //  상단 모드/종목/촬영방식 선택 바의 실제 렌더 높이를 측정해 자식 카메라
  //  스테이지에 topOffset 으로 내려주면, CameraStage 의 ✕닫기·안내칩 줄이 그
  //  아래로 밀려 겹치지 않는다.
  const hubBarRef = useRef(null);
  const [hubBarHeight, setHubBarHeight] = useState(0);
  useLayoutEffect(() => {
    const el = hubBarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect?.height;
      if (typeof h === 'number') setHubBarHeight(Math.ceil(h));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, showGuide]);
  const camTopOffset = hubBarHeight ? hubBarHeight + 6 : 0;

  // ── 회원 신체정보 연동(요구사항 4) ──
  //  키·몸무게는 회원 신체정보에서 자동 연동. 미등록(키 없음)이면 점프&RSI 처럼
  //  첫 화면에서 키·몸무게를 먼저 받고, 이후 카메라/측정으로 진입한다.
  // [신체정보 연동 수정 2026-11-24] member.height/weight 만 보면 회원 신체기록(body 탭)에
  //  있는 최신 키·체중을 놓쳐 측정 탭마다 재입력을 요구했다 → 공용 resolveBodyMetrics 사용.
  const initBody = resolveBodyMetrics(member);
  const [bodyHeight, setBodyHeight] = useState(initBody.height);
  const [bodyWeight, setBodyWeight] = useState(initBody.weight);
  // 등록 회원이고 키가 있으면 게이트 통과. 미등록이거나 키 없으면 선등록 화면.
  const [needBody, setNeedBody] = useState(!initBody.height);
  const [heightInput, setHeightInput] = useState(initBody.height ? String(initBody.height) : '');
  const [weightInput, setWeightInput] = useState(initBody.weight ? String(initBody.weight) : '');
  // 회원이 바뀌거나 신체정보가 뒤늦게 채워지면(회원 지정 후 진입) 다시 연동한다.
  //  사용자가 이 화면에서 직접 입력·적용한 값은 같은 회원인 동안 덮어쓰지 않는다.
  const bodyOwnerRef = useRef(member?.id ?? null);
  useEffect(() => {
    const ownerChanged = bodyOwnerRef.current !== (member?.id ?? null);
    bodyOwnerRef.current = member?.id ?? null;
    const r = resolveBodyMetrics(member);
    if (ownerChanged) {
      setBodyHeight(r.height); setBodyWeight(r.weight);
      setHeightInput(r.height ? String(r.height) : ''); setWeightInput(r.weight ? String(r.weight) : '');
      setNeedBody(!r.height);
    } else {
      setBodyHeight((h) => h ?? r.height);
      setBodyWeight((w) => w ?? r.weight);
      if (r.height) { setNeedBody(false); setHeightInput((v) => v || String(r.height)); setWeightInput((v) => v || (r.weight ? String(r.weight) : '')); }
    }
  }, [member?.id, member?.height, member?.weight]);
  const [bodyError, setBodyError] = useState('');

  // 각 측정 모듈에 내려줄, 신체정보가 보강된 member 객체.
  const memberWithBody = useMemo(() => ({
    ...(member || {}),
    height: bodyHeight ?? member?.height ?? null,
    weight: bodyWeight ?? member?.weight ?? null,
  }), [member, bodyHeight, bodyWeight]);

  const applyBody = useCallback(() => {
    const h = Number(heightInput);
    const w = weightInput ? Number(weightInput) : null;
    if (!h || h < 100 || h > 230) { setBodyError('키를 100~230cm 범위로 입력하세요.'); return; }
    if (w != null && (w < 25 || w > 250)) { setBodyError('몸무게를 25~250kg 범위로 입력하세요.'); return; }
    setBodyHeight(h);
    setBodyWeight(w);
    setBodyError('');
    onMemberHeightChange?.(h);
    setNeedBody(false);
  }, [heightInput, weightInput, onMemberHeightChange]);

  const modeExercises = useMemo(() => {
    if (mode === 'onerm') return STRENGTH_EXERCISES;
    return exercisesForMode(mode);
  }, [mode]);

  const switchMode = useCallback((next) => {
    setMode(next);
    const nextExercises = next === 'onerm' ? STRENGTH_EXERCISES : exercisesForMode(next);
    const valid = nextExercises.some(e => e.key === exerciseType);
    if (!valid) setExerciseType(nextExercises[0]?.key || 'squat');
    // 상단 탭 선택 시 실시간 카메라로 바로 진입한다.
    if (next === 'vbt') {
      setCaptureMode('live');
      setVbtCameraStartSignal(v => v + 1);
    }
    if (next === 'onerm') {
      setCaptureMode('live');
      setOneRmCameraStartSignal(v => v + 1);
    }
  }, [exerciseType]);

  const [viewTip, setViewTip] = useState(null); // 종목을 고르면 권장 촬영 위치 팝업
  const selectExercise = useCallback((nextExercise) => {
    setExerciseType(nextExercise);
    setViewTip(nextExercise);
  }, []);

  // 측정완료 → 기록·확인 단계로 스테이징(즉시 저장하지 않음). 확인 시 실제 저장.
  const saveAndReport = useCallback((payload, reportExtras = {}, rawOneRm = null) => {
    setPending({ payload, reportExtras, rawOneRm });
    setSaveState('idle');
    setView('record');
    return payload;
  }, []);

  // 확인 시 실제 저장 + 리포트
  const persist = useCallback(async (record = {}) => {
    if (!pending) return;
    const base = record.note ? { ...pending.payload, note: record.note } : pending.payload;
    const outlierWarning = detectMeasurementOutlier(base, sessionHistoryRef.current);
    const nextPayload = outlierWarning.isOutlier ? { ...base, outlierWarning } : base;
    let saved = nextPayload;
    setSaveState('saving');
    try {
      const res = await save?.(nextPayload);
      // handleSave 는 저장된 세션({id, menu, data, ...})을 돌려준다. 리포트는 평평한
      //  페이로드(mode/metrics) 형태를 기대하므로, 세션이면 data 를 펼쳐 병합하고
      //  저장 id 만 취한다(리포트 식별·공유 일관성).
      if (res && typeof res === 'object') {
        const flat = res.data && typeof res.data === 'object' ? res.data : res;
        saved = { ...nextPayload, ...flat, id: res.id ?? flat.id ?? nextPayload.id };
      }
    } catch (e) {
      // 저장(Firestore 쓰기)이 실패했는데도 그대로 리포트 화면으로 넘어가면,
      // 사용자는 측정이 정상 기록된 것으로 착각하고 이 기록은 다시는 볼 수
      // 없게 유실된다("측정 후 기록이 안 됨 · 결과리포트에도 없음" 버그의
      // 원인) — 여기서 멈추고 record 화면(MeasureRecordConfirm)에 남아
      // error 배너 + 재시도 가능한 '확인 · 저장' 버튼을 보여준다.
      setSaveState('error');
      return;
    }
    setSaveState('saved');
    sessionHistoryRef.current = saved;
    setReport({ ...saved, ...pending.reportExtras });
    setView('report');
  }, [pending, save]);

  // 고속영상 분석은 이미 완성된 표준 페이로드를 넘겨주므로 그대로 저장+리포트.
  const handleUploadComplete = useCallback(async (rep) => {
    return saveAndReport(rep);
  }, [saveAndReport]);

  // ── 저장 래퍼: 각 모듈의 raw 페이로드 → 표준 페이로드로 변환 후 상위 저장 ──
  const handleSaveVbt = useCallback(async (raw) => {
    // VbtMeasure raw: { type:'vbt', distance, time, meanVelocity, zone,
    //                   heightCm, weight, barKg, sidePlates, source? }
    const source = raw?.source || 'live';
    const loadVelocityPoint = buildLoadVelocityPoint({
      exerciseType,
      weight: raw?.weight,
      meanVelocity: raw?.repVelocity?.summary?.averageMeanVelocity ?? raw?.meanVelocity,
      repVelocity: raw?.repVelocity,
      reps: raw?.reps,
      source,
    });
    const conf = vbtConfidence({
      isCalibrated: raw?.isCalibrated === true || !!raw?.heightCm,
      lostRatio: raw?.lostRatio,
      durationSec: raw?.time,
      source,
      romCm: raw?.romCm,
      crossValidation: raw?.crossValidation || null,   // 다중 신호 교차검증 → 신뢰도 반영(역도와 동일)
    });
    const payload = buildLiftingPayload({
      mode: 'vbt',
      exerciseType,
      source,
      metrics: {
        meanVelocity: raw?.meanVelocity ?? null,
        peakVelocity: raw?.peakVelocity ?? null,
        peakReason: raw?.peakReason ?? (source === 'upload' ? 'ok' : 'live_fps_too_low'),
        rangeOfMotion: raw?.romCm ?? null,
        meanPower: estimateMeanPower(raw?.weight, raw?.meanVelocity),
        velocityLoss: raw?.velocityLoss ?? raw?.repVelocity?.summary?.velocityLossPct ?? null,
        confidenceScore: conf.score,
      },
      metadata: {
        weight: raw?.weight ?? null,
        isCalibrated: raw?.isCalibrated === true || !!raw?.heightCm,
        heightCm: raw?.heightCm ?? null,
        calibration: raw?.calibration ?? null,
        calibrationSource: raw?.calibrationSource ?? raw?.calibration?.source ?? null,
        reps: raw?.reps ?? null,
        repVelocity: raw?.repVelocity ?? null,
        loadVelocityPoint,
        zone: raw?.zone ?? null,
        weightSource: raw?.weightSource ?? null,
        distanceM: raw?.distance ?? null,
        timeSec: raw?.time ?? null,
        barKg: raw?.barKg ?? null,
        sidePlates: raw?.sidePlates ?? null,
        confidenceReasons: conf.reasons,
      },
      extra: {
        crossValidation: raw?.crossValidation ?? null,   // 교차검증 요약 보존(역도와 동일)
        cogGap: raw?.cogGap ?? null,                       // 바-COG 이격(측면시)
        barTilt: raw?.barTilt ?? null,                     // 바 기울기(표시·데이터 축적용)
        barPath: raw?.barPath ?? null,                     // 궤적 드리프트/효율(엔진)
        oly: raw?.oly ?? null,                             // 스내치·클린&저크 구간/자세 각도(참고값)
        consistencyCvPct: raw?.consistencyCvPct ?? null,   // 렙 일관성(CV%)
      },
    });
    return saveAndReport(payload, { videoBlob: raw?.videoBlob ?? null });
  }, [exerciseType, saveAndReport]);

  const buildOneRmPayload = useCallback((raw) => {
    // OneRMEstimate raw: { lift, liftLabel, weight, reps, oneRM, epley, brzycki,
    //   formulas, estimateStats, barKg, sidePlates, weightSource, attemptNo, attempts, bestOneRM }
    // 1RM은 내부 lift('bench')를 표준 exerciseType('bench_press')로 매핑해 저장.
    const exType = lift1rmToExercise(raw?.lift) || exerciseType;
    const r = Number(raw?.reps) || 0;
    // 반복수 기반 신뢰도(근거): 1~6 높음, 7~10 보통, 그 이상 낮음.
    const spreadPct = Number(raw?.formulaSpreadPct ?? raw?.estimateStats?.spreadPct);
    let conf = r >= 1 && r <= 6 ? 0.9 : r <= 10 ? 0.75 : 0.55;
    if (Number.isFinite(spreadPct) && spreadPct > 10) conf -= spreadPct > 15 ? 0.20 : 0.10;
    conf = Math.max(0.35, Math.round(conf * 100) / 100);
    const payload = buildLiftingPayload({
      mode: 'onerm',
      exerciseType: exType,
      source: 'manual',  // 1RM은 무게·반복 입력 기반(영상 보조). 항상 manual 산출.
      metrics: {
        oneRM: raw?.oneRM ?? null,
        confidenceScore: conf,
      },
      metadata: {
        weight: raw?.weight ?? null,
        isCalibrated: raw?.weightSource === 'manual' || raw?.weightSource === 'dial',
        reps: raw?.reps ?? null,
        repsAuto: raw?.repsAuto ?? null,            // 카메라가 처음 센 횟수(원본)
        repsAdjusted: raw?.repsAdjusted === true,   // 측정자가 횟수를 고쳤는지
        weightSource: raw?.weightSource ?? null,
        estimateStats: raw?.estimateStats ?? null,
        confidenceInterval: raw?.confidenceInterval ?? null,
        formulaSpreadKg: raw?.formulaSpreadKg ?? null,
        formulaSpreadPct: raw?.formulaSpreadPct ?? null,
        barKg: raw?.barKg ?? null,
        sidePlates: raw?.sidePlates ?? null,
        attemptNo: raw?.attemptNo ?? null,        // 이번이 몇 차 도전인지
        bestOneRM: raw?.bestOneRM ?? null,        // 누적 최고 1RM
        bestAttemptNo: raw?.bestAttemptNo ?? null,
        velocityCheck: raw?.velocityCheck ?? null,          // 속도 기반 e1RM 교차검증
        measuredMeanVelocity: raw?.measuredMeanVelocity ?? null,
      },
      extra: {
        epley: raw?.epley ?? null,
        brzycki: raw?.brzycki ?? null,
        formulas: raw?.formulas ?? null,
        attempts: raw?.attempts ?? null,          // 전체 도전 기록(리포트용)
      },
    });
    return payload;
  }, [exerciseType]);

  const handleSaveOneRm = useCallback(async (raw) => {
    const withAuto = { ...raw, repsAuto: raw?.repsAuto ?? raw?.reps ?? null };
    return saveAndReport(buildOneRmPayload(withAuto), { videoBlob: raw?.videoBlob ?? null }, withAuto);
  }, [buildOneRmPayload, saveAndReport]);

  // [1RM 반복 횟수 보정 2026-11-25] 기록 확인 단계에서 횟수를 고치면 1RM·도전 기록을 다시 계산한다.
  const adjustPendingReps = useCallback((nextReps) => {
    setPending((cur) => {
      if (!cur?.rawOneRm) return cur;
      const adj = adjustOneRmReps(cur.rawOneRm, nextReps);
      return { ...cur, rawOneRm: adj, payload: buildOneRmPayload(adj) };
    });
  }, [buildOneRmPayload]);

  // ── 신체정보 선등록 게이트(미등록·키 없음) — 점프&RSI 패턴 ──
  if (needBody) {
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 flex flex-col" style={{ height: '100dvh' }}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <button onClick={onBack} className="text-slate-600 dark:text-slate-300 font-bold text-sm">← 뒤로</button>
          <h2 className="text-white font-black">바벨 리프팅</h2>
          <div className="w-12" />
        </div>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-amber-500/30 rounded-2xl p-5 space-y-4">
            <div className="text-center space-y-1">
              <p className="text-3xl">📏</p>
              <p className="text-white font-black">키와 몸무게를 입력하세요</p>
              <p className="text-slate-500 dark:text-slate-400 text-xs">바벨 cm 환산·속도·파워 계산에 사용됩니다. 입력 후 바로 측정으로 들어갑니다.</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-slate-500">키</span>
                <div className="flex items-center gap-2">
                  <input type="number" inputMode="numeric" value={heightInput}
                    onChange={e => setHeightInput(e.target.value)} placeholder="170"
                    className="min-w-0 flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-amber-500" />
                  <span className="text-slate-500 dark:text-slate-400 text-xs font-bold">cm</span>
                </div>
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-bold text-slate-500">몸무게(선택)</span>
                <div className="flex items-center gap-2">
                  <input type="number" inputMode="decimal" value={weightInput}
                    onChange={e => setWeightInput(e.target.value)} placeholder="70"
                    className="min-w-0 flex-1 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-sm font-mono focus:outline-none focus:border-amber-500" />
                  <span className="text-slate-500 dark:text-slate-400 text-xs font-bold">kg</span>
                </div>
              </label>
            </div>
            <button onClick={applyBody}
              className="w-full h-13 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black py-3.5 active:scale-[0.98] shadow-xl shadow-amber-500/25">
              입력하고 시작하기 →
            </button>
            {bodyError && <p className="text-center text-xs text-red-700 dark:text-red-400">{bodyError}</p>}
          </div>
        </div>
      </div>
    );
  }

  // ── 측정완료 → 기록·확인 단계 ──
  if (view === 'record' && pending) {
    const p = pending.payload || {};
    const metrics = p.metrics || {};
    const metadata = p.metadata || {};
    const rows = [];
    if (metrics.oneRM != null) rows.push({ label: '1RM(추정)', value: `${metrics.oneRM}kg` });
    if (metrics.meanVelocity != null) rows.push({ label: '평균속도', value: `${metrics.meanVelocity}m/s` });
    if (metrics.rangeOfMotion != null) rows.push({ label: 'ROM', value: `${metrics.rangeOfMotion}cm` });
    if (metadata.weight != null) rows.push({ label: '중량', value: `${metadata.weight}kg` });
    if (metadata.reps != null) rows.push({ label: '반복', value: `${metadata.reps}회` });
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ height: '100dvh' }}>
        <div className="max-w-md mx-auto p-4">
          {pending.rawOneRm && (
            <div className="mb-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3" data-testid="onerm-rep-adjust">
              <p className="text-xs font-black text-amber-800 dark:text-amber-300">반복 횟수 확인 · 수정</p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">카메라가 마지막 횟수를 잘못 셌다면 여기서 고치세요. 1RM이 다시 계산됩니다.</p>
              <div className="mt-2 flex items-center gap-3">
                <button type="button" onClick={() => adjustPendingReps((Number(pending.rawOneRm.reps) || 1) - 1)} data-testid="onerm-rep-minus"
                  className="h-12 w-12 rounded-xl bg-slate-200 text-xl font-black text-slate-700 active:scale-90 dark:bg-slate-700 dark:text-slate-200">−</button>
                <p className="flex-1 text-center font-mono text-3xl font-black text-slate-800 dark:text-slate-100" data-testid="onerm-rep-value">{pending.rawOneRm.reps}<span className="text-base text-slate-500"> 회</span></p>
                <button type="button" onClick={() => adjustPendingReps((Number(pending.rawOneRm.reps) || 0) + 1)} data-testid="onerm-rep-plus"
                  className="h-12 w-12 rounded-xl bg-amber-500 text-xl font-black text-slate-950 active:scale-90">+</button>
              </div>
              {pending.rawOneRm.repsAdjusted && (
                <p className="mt-1 text-[11px] font-bold text-amber-700 dark:text-amber-300">자동 카운트 {pending.rawOneRm.repsAuto}회 → 수정 {pending.rawOneRm.reps}회 (두 값 모두 저장)</p>
              )}
              <p className="mt-1 text-[11px] font-bold text-slate-500">{repEstimateConfidence(pending.rawOneRm.reps).note}</p>
            </div>
          )}
          <MeasureRecordConfirm
            title="바벨 리프팅"
            summaryRows={rows}
            noteMode
            onConfirm={persist}
            onBack={() => { setPending(null); setView('measure'); }}
            saving={saveState === 'saving'}
            saved={saveState === 'saved'}
            error={saveState === 'error'}
          />
        </div>
      </div>
    );
  }

  // ── 측정 완료 리포트 ──
  if (report) {
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ height: '100dvh' }}>
        <LiftingReportDashboard report={report} onClose={onBack} member={member} previousReport={previousReport} />
        {/* [리포트 통합 2026-08-09] GaitAnalysisHub.jsx/JumpAnalysisHub.jsx와 동일 패턴. */}
        {!member?.isVirtual && typeof onViewInReport === 'function' && (
          <div className="mx-auto w-full max-w-[794px] px-4 pb-3">
            <button
              onClick={onViewInReport}
              className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-sm py-2.5"
            >
              📊 결과리포트에서 보기
            </button>
          </div>
        )}
        <div className="sticky bottom-0 z-10 flex justify-center p-3 bg-white dark:bg-slate-900/90 backdrop-blur border-t border-slate-200 dark:border-slate-800">
          <button onClick={() => { setReport(null); setPending(null); setView('landing'); }} className="rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-sm px-8 py-2.5 active:scale-95">← 다시 측정</button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950" style={{ height: '100dvh' }}>
      {/* ── 상단 모드·종목 선택기(오버레이) ── */}
      <div ref={hubBarRef} className="absolute top-[max(8px,calc(env(safe-area-inset-top)+8px))] inset-x-0 z-[86] flex flex-col items-center gap-1.5 px-3 pointer-events-none">
        {/* 모드 선택 */}
        <div className="pointer-events-auto flex gap-1 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10 shadow-lg">
          {MODES.map(([k, label]) => (
            <button key={k} onClick={() => switchMode(k)}
              className={`rounded-full px-3.5 py-1 text-xs font-black transition-colors ${
                mode === k ? 'bg-amber-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
              {label}
            </button>
          ))}
        </div>
        {/* 종목 선택 + 도움말 */}
        <div className="flex items-center gap-1.5 w-full max-w-[100vw] px-1">
          <div className="pointer-events-auto flex max-w-[calc(100vw-4rem)] gap-0.5 overflow-x-auto rounded-full bg-black/55 backdrop-blur p-1 border border-white/10 shadow-lg min-w-0 flex-1">
            {modeExercises.map(e => (
              <button key={e.key} onClick={() => selectExercise(e.key)}
                className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-black transition-colors ${
                exerciseType === e.key ? 'bg-emerald-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                {e.label}
              </button>
            ))}
          </div>
          <button onClick={() => setShowGuide(true)}
            className="pointer-events-auto h-8 w-8 shrink-0 rounded-full bg-black/55 backdrop-blur border border-white/10 text-white font-black shadow-lg">
            ⓘ
          </button>
        </div>
        {/* 측정 방식 — 역도/VBT만(실시간 추적 / 고속영상 슬로모 분석) */}
        {mode !== 'onerm' && (
          <div className="pointer-events-auto flex gap-1 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10 shadow-lg">
            {[['live', '🔴 실시간'], ['upload', '📁 고속영상']].map(([k, label]) => (
              <button key={k} onClick={() => setCaptureMode(k)}
                className={`rounded-full px-3 py-1 text-[11px] font-black transition-colors ${
                  captureMode === k ? 'bg-amber-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                {label}
              </button>
            ))}
          </div>
        )}
        <p className="pointer-events-none hidden sm:block text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-black/55 backdrop-blur rounded-full px-3 py-0.5 border border-amber-500/30">
          {mode === 'onerm'
            ? '1RM 실시간 카메라 · 반복 자동 인식 · 스쿼트/데드리프트/벤치프레스'
            : '측면 촬영 권장 · 반복 자동 인식 · 고속영상(120/240fps)이면 최고속도까지 산출'}
        </p>
      </div>

      {showGuide && <LiftingGuide mode={mode} onClose={() => setShowGuide(false)} />}
      {viewTip && (() => {
        const { views, why } = recommendedViews(viewTip);
        const label = modeExercises.find((e) => e.key === viewTip)?.label || '';
        return (
          <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" data-testid="view-tip">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 p-5 shadow-2xl ring-1 ring-slate-300 dark:ring-slate-700 space-y-3">
              <p className="text-center text-base font-black text-slate-900 dark:text-slate-100">📷 {label} 촬영 위치</p>
              <p className="text-[12px] text-slate-600 dark:text-slate-300 leading-snug">{why}</p>
              <ul className="space-y-1.5">
                {views.slice(0, 2).map((v) => (
                  <li key={v.key} className="rounded-xl bg-slate-100 dark:bg-slate-800 p-2.5 text-[12px] text-slate-700 dark:text-slate-200 leading-snug">
                    <b>{v.icon} {v.label}{v.recommended ? ' (권장)' : ''}</b>
                    <br />{v.sees}
                    <br /><span className="text-slate-500">📍 {v.place}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-slate-500">위치는 고르지 않아도 카메라가 자동으로 알아보고 화면 위에 알려 줍니다.</p>
              <button type="button" onClick={() => setViewTip(null)} className="w-full rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950" data-testid="view-tip-ok">확인</button>
            </div>
          </div>
        );
      })()}

      {/* ── 측정 모드 본체 ── */}
      {mode === 'vbt' && captureMode === 'live' && (
        <VbtMeasure member={memberWithBody} onBack={onBack} onSave={handleSaveVbt}
          onMemberHeightChange={onMemberHeightChange}
          exerciseType={exerciseType} embedded autoStartSignal={vbtCameraStartSignal} topOffset={camTopOffset} />
      )}
      {mode !== 'onerm' && captureMode === 'upload' && (
        <LiftingUploadAnalysis member={memberWithBody} onBack={onBack}
          onComplete={handleUploadComplete} mode={mode} exerciseType={exerciseType} />
      )}
      {mode === 'onerm' && (
        <OneRMEstimate member={memberWithBody} onBack={onBack} onSave={handleSaveOneRm}
          exerciseType={exerciseType} embedded autoStartSignal={oneRmCameraStartSignal} topOffset={camTopOffset} />
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════
//  측정 방법 안내 (가이드 시트)
// ════════════════════════════════════════════════════════════════════════
function LiftingGuide({ mode, onClose }) {
  return (
    <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}>
      <div className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto bg-white dark:bg-slate-900 border-t sm:border border-slate-300 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-white font-black text-lg">바벨 리프팅 측정 방법</h3>
          <button onClick={onClose} className="text-slate-500 dark:text-slate-400 font-bold text-sm">닫기 ✕</button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {[['vbt', '⚡ VBT', '속도 기반 존 판정'], ['onerm', '💪 1RM', '실시간 카메라']].map(([k, t, d]) => (
            <div key={k} className={`rounded-xl p-2.5 border ${mode === k ? 'bg-amber-500/10 border-amber-500/40' : 'bg-slate-100/60 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700'}`}>
              <p className="text-white font-bold text-[11px] mb-0.5">{t}</p>
              <p className="text-slate-600 dark:text-slate-300 text-[10px] leading-snug">{d}</p>
            </div>
          ))}
        </div>

        {mode === 'onerm' ? (
          <GuideSection title="1RM 추정" emoji="💪" highlight>
            무게와 반복 횟수를 입력하면 검증된 7개 공식(Epley·Brzycki 등)의 평균으로
            최대 1회 무게를 추정합니다. <b className="text-white">무게 직접 입력이 가장 확실</b>하며,
            원판 색 인식은 보조입니다. <b className="text-white">1~10회에서 정확도가 가장 높습니다.</b>
            수집된 무게-속도(Velocity-Load) 데이터가 쌓이면 대시보드로 추세를 봅니다.
          </GuideSection>
        ) : (
          <>
            <GuideSection title="자동 반복 인식 촬영" emoji="📹" highlight>
              <b className="text-white">옆에서 전신이 보이게</b> 삼각대로 고정 촬영하세요.
              추적점 지정 없이 <b className="text-white">측정 시작만 누르면 반복이 자동 인식</b>됩니다
              (관절 인식 기반 — 손이 바를 잡고 있으면 됩니다).
              키를 입력하면 화면비율→cm 환산과 속도 정확도가 올라갑니다(신장 기준 정규화).
            </GuideSection>
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
              <p className="text-emerald-700 dark:text-emerald-300 text-xs font-bold mb-1">⏱ 고속영상과 최고속도</p>
              <p className="text-slate-600 dark:text-slate-300 text-[11px] leading-relaxed">
                실시간(보통 30fps)에서는 <b className="text-white">평균속도</b>만 신뢰할 수 있습니다.
                순간 <b className="text-white">최고속도(peak)는 120/240fps 고속영상</b>에서만 산출되며,
                그 외에는 정확도를 위해 표시하지 않습니다(근거기반 정직성).
              </p>
            </div>
          </>
        )}

        <p className="text-[11px] text-slate-500 leading-relaxed">
          ※ 카메라 한 대 추정은 전용 엔코더/포스플레이트보다 정밀하진 않으며, 동일 조건에서의
          <b className="text-slate-600 dark:text-slate-300"> 추세 파악</b>에 적합합니다. 신뢰도 점수가 낮게 표시되면
          조명·각도·키 입력·촬영 방향을 점검하세요.
        </p>
      </div>
    </div>
  );
}

function GuideSection({ title, emoji, highlight, children }) {
  return (
    <div className={`rounded-xl p-3 ${highlight ? 'bg-amber-500/10 border border-amber-500/25' : 'bg-slate-100/60 dark:bg-slate-800/60'}`}>
      <p className="text-white font-bold text-sm mb-1">{emoji} {title}</p>
      <p className="text-slate-600 dark:text-slate-300 text-[11px] leading-relaxed">{children}</p>
    </div>
  );
}
