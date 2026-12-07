// ai-measure/menus/JumpAnalysisHub.jsx
// ════════════════════════════════════════════════════════════════════════
//  점프 측정 진입점 — 세 가지 방식을 한 메뉴에서.
//   mode='upload' → JumpUploadAnalysis    (고속영상, 가장 정확 · 권장)
//   mode='live'   → JumpPrecisionAnalysis  (실시간 카메라, 빠른 확인용)
//   mode='manual' → JumpManualMeasure      (체공시간 직접 입력 · 점프매트 등)
//  저장은 Hub 가 단일 책임으로 처리(중복 저장 방지).
//  상단 ⓘ 버튼으로 측정 방법 안내(가이드)를 띄운다.
// ════════════════════════════════════════════════════════════════════════
import { pickPreviousReport } from '../core/measurementComparison';
import React, { useState, useCallback, useEffect } from 'react';
import JumpPrecisionAnalysis from './JumpPrecisionAnalysis';
import JumpUploadAnalysis from './JumpUploadAnalysis';
import { MEASURE_POINTS } from '../core/jumpBiomechanics';
import JumpReportDashboard from './JumpReportDashboard';
import { calcJump } from '../core/performance';
import { attachEur } from '../core/eurPairing';
import { combineJumpTrials, MULTI_TRIAL_JUMP_SUBTYPES, MAX_JUMP_TRIALS } from '../core/jumpBiomechanics';
import { useHardwareBack } from '../core/useHardwareBack';
import MeasureRecordConfirm from '../components/MeasureRecordConfirm.jsx';
import { JUMP_SUBTYPES, JUMP_SUBTYPE_ORDER, LEG_LABEL, engineOf } from '../core/jumpTypes';
import { aiStore } from '../../demoData';

// [제자리멀리뛰기(SBJ) 탭 분리 2026-09-16, 한발멀리뛰기 추가로 일반화 2026-09-16]
// allowedSubTypes: 넘기면(예: ['sbj','shjf','shjm','shjl']) 세부종류 선택 칩을
// 그 부분집합으로만 제한한다 — registry.js의 '제자리멀리뛰기' 탭이 이 컴포넌트를
// 그대로 재사용하면서 쓴다(BROAD_JUMP_SUBTYPES). 1개짜리 배열을 넘기면 예전
// fixedSubType처럼 선택 칩 자체가 숨겨진다(고를 게 하나뿐이므로). 안 넘기면
// (undefined, 기존 '점프 & RSI' 탭) 기존 9종 전체 선택 UI가 100% 그대로 동작한다.
export default function JumpAnalysisHub({ member, onBack, onSave, onSaveToFirebase, onMemberHeightChange, onViewInReport, allowedSubTypes = null, initialSubType = null, initialLeg = null }) {
  const save = onSaveToFirebase || onSave;
  // 요구사항 7: 실시간 → 고속영상 순서, 실시간이 기본
  const [mode, setMode] = useState('live');
  // [2026-08-10 확장] 세부 종류(CMJ/SJ/DJ/SLJ/RSI/SBJ/한발멀리뛰기×3) 선택. 기존
  // jumpType('power'|'reactive'|'horizontal')은 아래 파생값으로 그대로 계산해서
  // JumpPrecisionAnalysis·JumpUploadAnalysis 등 하위 컴포넌트의 기존 분기는 손대지
  // 않는다 — 새 종류는 어차피 이 중 하나의 엔진을 그대로 재사용하기 때문(jumpTypes.js 참고).
  const subTypeOrder = allowedSubTypes || JUMP_SUBTYPE_ORDER;
  const [jumpSubType, setJumpSubType] = useState(subTypeOrder[0] || 'cmj');
  const jumpType = engineOf(jumpSubType); // 파생값 — 'power' | 'reactive'
  // SLJ(한발 점프) 전용 — 테스트할 다리. 다른 종류에서는 쓰이지 않는다.
  const [leg, setLeg] = useState('left');
  // [측정 조합 2026-12-07] 조합 패널에서 단계를 눌러 들어오면 그 세부 종류(·다리)로 시작한다(허용 목록 밖이면 무시).
  // 허브가 key 로 다시 마운트하므로 마운트 시 1회만 적용한다.
  useEffect(() => {
    if (initialSubType && subTypeOrder.includes(initialSubType)) setJumpSubType(initialSubType);
    if (initialLeg === 'left' || initialLeg === 'right') setLeg(initialLeg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // [2026-11-17] 제자리멀리뛰기 측정 부위(발목 기본·뒤꿈치·발끝·골반·어깨) — 대표님 요청.
  const [measurePoint, setMeasurePoint] = useState('toeheel'); // 표준 기록법(출발 발끝 → 착지 뒤꿈치)을 기본으로
  // [DJ 박스높이 수동입력 2026-08-11] DJ 전용 — 카메라로는 박스 높이 자체를
  // 잴 수 없어서(위 jumpTypes.js dj.guideBody 참고) 트레이너가 직접 입력한다.
  // leg와 동일한 패턴: measure 단계가 아니라 확인(record) 단계에서 물어보고
  // (측정 방식 3종 모두 공통으로 거치는 지점이라 Hub 한 곳에서만 처리하면
  // 됨), persist()에서 report에 실어 저장한다. 순수 참고값이라 리포트
  // 점수·유효성 판정에는 전혀 관여하지 않는다.
  const [boxHeightCm, setBoxHeightCm] = useState('');
  // [다회차 측정 2026-08-11] CMJ·SJ·DJ·SLJ는 1차~3차까지 반복 측정 후 평균낸다
  // (jumpBiomechanics.js combineJumpTrials 참고). trials는 "저장 전, 현재
  // 진행 중인 회차들"만 담는 임시 배열 — 최종 저장(평균)이 끝나면 매번 비운다.
  const [trials, setTrials] = useState([]);
  // SLJ 전용: 이번 세션에서 먼저 끝낸 다리('left'|'right'). 아직 아무 다리도
  // 안 끝냈으면 null — 그 상태에서 한쪽을 끝내야만 "반대쪽도?" 프롬프트가 뜬다
  // (반대쪽까지 다 끝낸 뒤엔 더 안 물어봄).
  const [sljFirstLegDone, setSljFirstLegDone] = useState(null);
  const [view, setView] = useState('measure'); // measure | record | trial_done | slj_other_leg | report
  const [report, setReport] = useState(null);
  const [pending, setPending] = useState(null);   // 측정완료~확인 사이의 리포트 데이터
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [showGuide, setShowGuide] = useState(false);
  // [전/후 변화 요약 2026-08-31] 저장된 report가 뜨면 같은 회원의 직전 "같은
  // 세부 종류" 점프 기록(gait_reports는 보행과 공유하므로 kind==='jump'만,
  // 세부 종류(jumpSubType)까지 같아야 의미 있는 비교 — SLJ는 같은 다리까지
  // 맞아야 함, 그리고 방금 저장된 이 report 자신은 제외)을 하나 불러온다.
  const [previousReport, setPreviousReport] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (!report || !member?.id || member?.isVirtual) { setPreviousReport(null); return undefined; }
    (async () => {
      try {
        const list = await aiStore.ensureGaitReports(member.id);
        if (cancelled) return;
        const reportSubType = report.jumpSubType || jumpSubType;
        // [한발멀리뛰기 추가 2026-09-16] SLJ뿐 아니라 singleLeg인 종류는 전부
        // 같은 다리끼리만 "직전 기록"으로 비교해야 의미가 있다(왼발 기록을
        // 오른발과 비교하면 변화 요약이 왜곡됨).
        const isSingleLegSubType = Boolean(JUMP_SUBTYPES[reportSubType]?.singleLeg);
        // [2026-11-17] 멀리뛰기는 측정 부위·거리 기준(바닥 마크/키 환산)이 같은 기록끼리만 비교한다.
        setPreviousReport(pickPreviousReport(list, report, {
          match: (r) => r.kind === 'jump'
            && (r.jumpSubType || 'cmj') === reportSubType
            && (!isSingleLegSubType || r.leg === report.leg)
            && (r.measurePoint || 'feet') === (report.measurePoint || 'feet')
            && (r.distanceBasis || 'height') === (report.distanceBasis || 'height'),
        }));
      } catch (e) {
        if (!cancelled) setPreviousReport(null);
      }
    })();
    return () => { cancelled = true; };
  }, [report, member?.id, member?.isVirtual, jumpSubType]);

  // 실제 저장(확인 시). 유효 측정만 서버 저장하고, 결과는 항상 리포트로 확인.
  // [2026-08-10] jumpSubType/leg는 하위 컴포넌트가 이미 report에 채워 보내지만,
  // 혹시 누락되는 경로가 있어도 여기서 한 번 더 보정한다(안전망 — 이중 처리라도
  // 값이 같으면 무해하고, 리포트에 세부 종류가 아예 안 남는 것보다 안전하다).
  // [다회차 측정 2026-08-11] 예전엔 이 함수가 저장 직후 곧바로 setView('report')
  // 까지 했는데, 이제 "저장 후 다음이 report인지, trial_done/slj_other_leg
  // 프롬프트인지"가 갈리므로 view 전환은 호출부(confirmRecord/finishTrials)로
  // 옮기고 여기는 "저장까지만" 책임진다.
  const persist = useCallback(async (reportData, record = {}) => {
    const withRecord = {
      ...reportData,
      jumpSubType: reportData.jumpSubType || jumpSubType,
      // [한발멀리뛰기 추가 2026-09-16] SLJ만 하드코딩하면 다른 singleLeg
      // 종류(한발멀리뛰기 정면/안쪽/바깥쪽)의 다리 정보가 안전망에서 누락된다.
      ...(JUMP_SUBTYPES[jumpSubType].singleLeg ? { leg: reportData.leg || leg } : {}),
      // [DJ 박스높이 2026-08-11] 숫자로 뭔가 입력됐을 때만 필드를 채운다 —
      // 빈 문자열이면 아예 필드를 안 만들어서(undefined) "0cm로 측정했다"는
      // 것과 "안 적었다"를 리포트에서 구분할 수 있게 한다.
      ...(jumpSubType === 'dj' && boxHeightCm !== '' && Number(boxHeightCm) > 0
        ? { boxHeightCm: Number(boxHeightCm) }
        : {}),
      note: record.note || reportData.note || '',
    };
    // [2026-11-24] 영상 이륙속도(골반 기반) 참고값은 CMJ 연구 근거만 있어 CMJ에서만 남긴다.
    if (withRecord.jumpSubType !== 'cmj' && 'comTakeoff' in withRecord) delete withRecord.comTakeoff;
    // [2026-11-24] 같은 날 CMJ·SJ 짝이 있으면 EUR(높이 기준)을 리포트에 같이 저장한다(통합 분석·연구 내보내기에서 쓴다).
    //  짝을 못 찾거나 조회가 실패해도 저장은 그대로 진행한다.
    if ((withRecord.jumpSubType === 'cmj' || withRecord.jumpSubType === 'sj') && member?.id && !member?.isVirtual) {
      try {
        const list = await aiStore.ensureGaitReports(member.id);
        Object.assign(withRecord, attachEur(withRecord, list));
      } catch (e) { /* EUR 은 부가 정보 — 조회 실패는 무시 */ }
    }
    let saved = withRecord;
    setSaveState('saving');
    // [2026-11-16] 이상 데이터여도 일단 기록 — 무효면 needsReview 표시만 붙여 저장
    if (typeof save === 'function') {
      if (withRecord.valid !== true) withRecord.needsReview = true;
      try {
        // [SLJ 다리 자동전환 2026-08-19] 라이브 측정 결과에는 녹화 오버레이
        // videoBlob이 실려올 수 있다(JumpPrecisionAnalysis.jsx — 이제 onComplete로
        // 이 persist()까지 직접 넘어온다). Firestore는 Blob을 저장할 수 없으므로
        // 저장 페이로드에서만 제외한다 — 화면 표시용 withRecord/saved(및 report
        // 상태)에는 그대로 남겨서 "동영상 저장" 버튼은 계속 동작한다.
        const { videoBlob: _vb, ...persistable } = withRecord;
        const res = await save(persistable);
        if (res && typeof res === 'object') saved = { ...withRecord, ...res };
        setSaveState('saved');
      } catch (e) {
        // 저장 실패 — report로 넘어가면 성공한 것으로 착각하고 기록이 유실된다.
        // null 을 돌려줘 호출부(confirmRecord/finishTrials)가 record 화면에 남게 한다.
        setSaveState('error');
        return null;
      }
    } else { setSaveState('saved'); }
    setReport(saved);
    return saved;
  }, [save, jumpSubType, leg, boxHeightCm]);

  // [다회차 측정 2026-08-11] 누적된 회차(trials)를 평균 내서 최종 저장하고,
  // 다음 화면을 결정한다 — SLJ는 "이번 세션에서 처음 끝낸 다리"라면 곧바로
  // report로 안 가고 "반대쪽 다리도 측정할까요?" 프롬프트를 먼저 보여준다
  // (요청하신 "왼쪽 후 오른쪽으로 안 넘어감" 문제를 여기서 해결 — 반대쪽까지
  // 마치고 나면(sljFirstLegDone이 이미 채워져 있으면) 더 안 물어보고 바로
  // report). 반대쪽 리포트를 열면 이미 만들어둔 findSljAsymmetry()가 방금
  // 막 저장된 첫 다리 기록을 자동으로 찾아 비교해준다(따로 손 안 댐).
  const finishTrials = useCallback(async (trialsArr) => {
    const combined = combineJumpTrials(trialsArr, jumpType);
    if (!combined) return;
    const saved = await persist(combined, {});
    if (!saved) return; // 저장 실패 — 회차를 비우거나 report 로 넘어가지 않는다
    setTrials([]);
    setPending(null);
    // [한발멀리뛰기 추가 2026-09-16] 위 SLJ 조건은 기존 테스트가 문자열
    // 그대로 검증하므로 손대지 않고, 다른 singleLeg 종류(한발멀리뛰기
    // 정면/안쪽/바깥쪽)에도 "반대쪽 다리도?" 프롬프트가 뜨게 별도 분기로 추가한다.
    if (jumpSubType === 'slj' && sljFirstLegDone === null) {
      setSljFirstLegDone(leg);
      setView('slj_other_leg');
    } else if (JUMP_SUBTYPES[jumpSubType].singleLeg && jumpSubType !== 'slj' && sljFirstLegDone === null) {
      setSljFirstLegDone(leg);
      setView('slj_other_leg');
    } else {
      setView('report');
    }
  }, [persist, jumpType, jumpSubType, leg, sljFirstLegDone]);

  // 측정 완료(업로드/수동) → 기록·확인 단계로 (즉시 저장하지 않음)
  const handleComplete = useCallback((reportData) => {
    setPending(reportData);
    setSaveState('idle');
    setView('record');
  }, []);

  // [다회차 측정 2026-08-11] RSI(자기 안에서 이미 여러 사이클 평균 냄)는
  // 예전처럼 1회 확인=바로 저장. CMJ·SJ·DJ·SLJ는 이 회차를 trials에 쌓아두고,
  // 3회 차기 전까진 저장하지 않는다(중간에 그만둬도 "여기서 마치기"로 그때까지
  // 쌓인 회차만으로 평균 가능 — trial_done 화면 참고).
  const confirmRecord = useCallback(async (record) => {
    if (!pending) return;
    const withNote = { ...pending, note: record.note || pending.note || '' };

    if (!MULTI_TRIAL_JUMP_SUBTYPES.includes(jumpSubType)) {
      const saved = await persist(withNote, record);
      if (saved) setView('report');
      return;
    }

    const newTrials = [...trials, withNote];
    if (newTrials.length < MAX_JUMP_TRIALS) {
      setTrials(newTrials);
      setPending(null);
      setView('trial_done');
    } else {
      await finishTrials(newTrials);
    }
  }, [pending, trials, jumpSubType, persist, finishTrials]);

  // [다회차 측정 2026-08-11] "여기서 마치기"(3회 다 안 채우고 지금까지 회차만
  // 저장) 전용 — trial_done/slj_other_leg 화면 양쪽에서 쓴다.
  const finishNow = useCallback(() => {
    finishTrials(trials);
  }, [finishTrials, trials]);

  const backToMeasure = () => {
    setView('measure'); setReport(null); setPending(null); setSaveState('idle');
    setTrials([]); setSljFirstLegDone(null);
  };
  // [항목 2] 폰 뒤로가기: 리포트/기록 화면이면 측정 화면으로 한 단계만 복귀.
  useHardwareBack(
    (view === 'report' && !!report) || view === 'record' || view === 'trial_done' || view === 'slj_other_leg',
    backToMeasure
  );
  const openLiveReport = useCallback((reportData) => {
    // 라이브도 통일 흐름: 측정완료 → 기록·확인 → 저장 → 리포트
    setPending(reportData);
    setSaveState('idle');
    setView('record');
  }, []);

  if (view === 'record' && pending) {
    // [SLJ 다리 자동전환 2026-08-19] 이전엔 j.jumpHeight/j.flightTime/j.rsi(숫자)
    // 필드를 찾았는데, 실제 라이브·업로드 리포트(JumpPrecisionAnalysis.jsx·
    // JumpUploadAnalysis.jsx finishMeasure/runAnalysis)는 heightCm/flightTimeMs/
    // rsi.rsi(객체) 필드를 쓴다 — 이름이 안 맞아 이 확인 화면에 지표가 하나도
    // 안 뜨고 있었다(라이브가 이 화면을 안 거쳐서 그동안 드러나지 않았을 뿐,
    // 원래도 업로드/수동입력 경로에서 비어 있었을 것). 실제 필드명으로 맞춘다.
    const j = pending.metrics || pending;
    const rows = [];
    if (j.heightCm != null) rows.push({ label: '점프 높이', value: `${j.heightCm}cm` });
    // [제자리멀리뛰기 추가 2026-09-16] SBJ는 heightCm이 아니라 distanceCm.
    if (j.distanceCm != null) rows.push({ label: j.hops > 1 ? `총 거리 (${j.hops}연속)` : '이동 거리', value: `${j.distanceCm}cm` });
    // [트리플·크로스오버 홉 2026-11-24] 도약마다의 구간 거리와, 도약 수가 모자랄 때의 안내.
    if (Array.isArray(j.hopSplitsCm) && j.hopSplitsCm.length > 1) rows.push({ label: '도약별 거리', value: `${j.hopSplitsCm.join(' / ')}cm` });
    if (j.hops > 1 && j.reason === 'few_hops') rows.push({ label: '확인 필요', value: `${j.hops}번 중 ${j.hopsDetected ?? 0}번만 인식됨` });
    if (j.hops > 1 && j.reason === 'not_forward') rows.push({ label: '확인 필요', value: '앞으로 나아가지 않은 도약이 있음' });
    if (j.rsi?.rsi != null) rows.push({ label: 'RSI', value: j.rsi.rsi });
    if (j.flightTimeMs != null) rows.push({ label: '체공시간', value: `${j.flightTimeMs}ms` });
    if (j.rsi?.contactTimeMs != null) rows.push({ label: '접지시간', value: `${j.rsi.contactTimeMs}ms` });
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ height: '100dvh' }}>
        <div className="max-w-md mx-auto p-4 space-y-3">
          {/* [DJ 박스높이 수동입력 2026-08-11] 측정 방식(실시간/고속영상) 무관하게
              여기 한 곳에서만 물어본다 — 3가지 방식 다 이 record 단계로 모이므로
              (Hub 단일 저장 지점) 각 하위 컴포넌트를 안 건드려도 된다. */}
          {jumpSubType === 'dj' && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
              <p className="text-xs font-black text-slate-600 dark:text-slate-300">
                박스 높이 (cm) <span className="text-slate-500 font-normal normal-case">— 참고용, 카메라로는 측정 안 됨 · 선택</span>
              </p>
              <input type="number" inputMode="decimal" step="1" min="0" value={boxHeightCm}
                onChange={(e) => setBoxHeightCm(e.target.value)} placeholder="예: 30"
                className="w-full rounded-lg border border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:border-amber-500" />
            </div>
          )}
          <MeasureRecordConfirm
            title={MULTI_TRIAL_JUMP_SUBTYPES.includes(jumpSubType)
              ? `수직 점프 (${trials.length + 1}/${MAX_JUMP_TRIALS}차)`
              : '수직 점프'}
            summaryRows={rows}
            noteMode
            onConfirm={confirmRecord}
            onBack={backToMeasure}
            saving={saveState === 'saving'}
            saved={saveState === 'saved'}
            error={saveState === 'error'}
          />
        </div>
      </div>
    );
  }

  if (view === 'trial_done') {
    // 방금 막 확정된 회차(trials의 마지막)를 요약으로 보여준다.
    const last = trials[trials.length - 1] || {};
    const isReactive = jumpType === 'reactive';
    // [제자리멀리뛰기 추가 2026-09-16] SBJ(horizontal)는 heightCm이 아니라 distanceCm.
    const isHorizontal = jumpType === 'horizontal';
    const doneCount = trials.length;
    const nextCount = doneCount + 1;
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center gap-5">
        <div>
          <p className="text-emerald-600 dark:text-emerald-400 font-black text-sm mb-1">{doneCount}차 측정 완료</p>
          <p className="text-4xl font-black text-slate-900 dark:text-white">
            {isReactive ? `RSI ${last.rsi?.rsi ?? '—'}`
              : isHorizontal ? `${last.distanceCm ?? '—'}cm`
              : `${last.heightCm ?? '—'}cm`}
          </p>
          <p className="text-slate-500 text-sm mt-2">
            {JUMP_SUBTYPES[jumpSubType].code}{JUMP_SUBTYPES[jumpSubType].singleLeg ? ` · ${LEG_LABEL[leg]}` : ''} · 총 {MAX_JUMP_TRIALS}회 중 {doneCount}회 완료
          </p>
        </div>
        <div className="w-full max-w-xs space-y-2.5">
          <button onClick={() => setView('measure')}
            className="w-full rounded-xl bg-amber-500 text-slate-950 font-black py-3.5 active:scale-95">
            {nextCount}차 측정하기
          </button>
          <button onClick={finishNow}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold py-3 active:scale-95">
            여기서 마치기 ({doneCount}회 평균으로 저장)
          </button>
        </div>
      </div>
    );
  }

  if (view === 'slj_other_leg') {
    const doneLeg = sljFirstLegDone;
    const otherLeg = doneLeg === 'left' ? 'right' : 'left';
    // [한발멀리뛰기 추가 2026-09-16] SLJ(수직)는 heightCm, 한발멀리뛰기(수평)는
    // distanceCm — 이 화면은 두 엔진 모두에서 뜰 수 있으므로 값도 맞춰 고른다.
    const displayValue = jumpType === 'horizontal' ? report?.distanceCm : report?.heightCm;
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-center gap-5">
        <div>
          <p className="text-emerald-600 dark:text-emerald-400 font-black text-sm mb-1">{LEG_LABEL[doneLeg]} 측정 완료</p>
          <p className="text-4xl font-black text-slate-900 dark:text-white">{displayValue ?? '—'}cm</p>
          <p className="text-slate-500 text-sm mt-2">{report?.trials?.length || 1}회 평균</p>
        </div>
        <div className="w-full max-w-xs space-y-2.5">
          <button
            onClick={() => { setLeg(otherLeg); setView('measure'); }}
            className="w-full rounded-xl bg-indigo-500 text-white font-black py-3.5 active:scale-95">
            {LEG_LABEL[otherLeg]}도 측정하기
          </button>
          <button onClick={() => setView('report')}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold py-3 active:scale-95">
            여기서 마치기(한쪽만 저장)
          </button>
        </div>
      </div>
    );
  }

  if (view === 'report' && report) {
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 overflow-y-auto" style={{ height: '100dvh' }}>
        <JumpReportDashboard report={report} onClose={onBack} member={member} previousReport={previousReport} />
        {/* [리포트 통합 2026-08-09] GaitAnalysisHub.jsx와 동일 패턴. */}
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
          <button onClick={backToMeasure} className="rounded-lg bg-slate-200 dark:bg-slate-700 text-white font-bold text-sm px-6 py-2">← 다시 측정</button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950" style={{ height: '100dvh' }}>
      {view === 'measure' && (
        <>
          {/* 점프 세부 종류(CMJ/SJ/DJ/SLJ/RSI) + 측정 방식(실시간/고속영상) + 도움말 */}
          <div className="absolute top-[max(8px,calc(env(safe-area-inset-top)+8px))] inset-x-0 z-[86] flex flex-col items-center gap-1.5 px-3 pointer-events-none">
            {/* 점프 세부 종류 — allowedSubTypes가 1개짜리면(예: 예전 SBJ 전용
                고정) 선택 칩 자체를 숨긴다(고를 게 없음). 여러 개면(예:
                제자리멀리뛰기 탭의 SBJ+한발멀리뛰기 3방향) 그 부분집합만 보여준다. */}
            {subTypeOrder.length > 1 && (
              <div className="pointer-events-auto flex gap-1 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10 shadow-lg max-w-full overflow-x-auto">
                {subTypeOrder.map((k) => (
                  <button key={k} onClick={() => setJumpSubType(k)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black transition-colors whitespace-nowrap ${
                      jumpSubType === k ? 'bg-emerald-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                    {JUMP_SUBTYPES[k].chipLabel}
                  </button>
                ))}
              </div>
            )}
            {/* SLJ(한발 점프) 전용 — 테스트할 다리 선택 */}
            {JUMP_SUBTYPES[jumpSubType].singleLeg && (
              <div className="pointer-events-auto flex gap-1 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10 shadow-lg">
                {[['left', LEG_LABEL.left], ['right', LEG_LABEL.right]].map(([k, label]) => (
                  <button key={k} onClick={() => setLeg(k)}
                    className={`rounded-full px-3 py-1 text-xs font-black transition-colors ${
                      leg === k ? 'bg-indigo-500 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                    {label}
                  </button>
                ))}
              </div>
            )}
            {/* [2026-11-17] 멀리뛰기 측정 부위 선택 — 어느 부위의 이동거리를 잴지 */}
            {jumpType === 'horizontal' && (
              <div className="pointer-events-auto flex flex-wrap justify-center gap-1 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10 shadow-lg">
                {Object.entries(MEASURE_POINTS).map(([k, def]) => (
                  <button key={k} onClick={() => setMeasurePoint(k)}
                    className={`rounded-full px-2.5 py-1 text-xs font-black transition-colors ${
                      measurePoint === k ? 'bg-sky-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                    {def.label}
                  </button>
                ))}
              </div>
            )}
            {/* 측정 방식 + 도움말 */}
            <div className="flex items-center gap-2">
              <div className="pointer-events-auto flex gap-1 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10 shadow-lg">
                {[['live', '🔴 실시간'], ['upload', '📁 고속영상']].map(([k, label]) => (
                  <button key={k} onClick={() => setMode(k)}
                    className={`rounded-full px-3.5 py-1 text-xs font-black transition-colors ${
                      mode === k ? 'bg-amber-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <button onClick={() => setShowGuide(true)}
                className="pointer-events-auto h-8 w-8 shrink-0 rounded-full bg-black/55 backdrop-blur border border-white/10 text-white font-black shadow-lg">
                ⓘ
              </button>
            </div>
            <p className={`pointer-events-none text-[10px] font-bold bg-black/55 backdrop-blur rounded-full px-3 py-0.5 border ${
              jumpType === 'reactive' ? 'text-emerald-700 dark:text-emerald-300 border-emerald-500/30' : 'text-amber-700 dark:text-amber-300 border-amber-500/30'}`}>
              {JUMP_SUBTYPES[jumpSubType].tip}
            </p>
            {/* [다회차 측정 2026-08-11] 이미 몇 회차를 쌓아둔 채 다시 측정 중이면
                (trial_done에서 "N차 측정하기"를 눌러 여기로 돌아온 경우) 맥락을
                잃지 않게 진행 상황을 계속 보여준다. */}
            {MULTI_TRIAL_JUMP_SUBTYPES.includes(jumpSubType) && trials.length > 0 && (
              <p className="pointer-events-none text-[11px] font-black bg-indigo-500/90 text-white rounded-full px-3 py-1">
                {trials.length + 1}/{MAX_JUMP_TRIALS}차 측정 중
              </p>
            )}
          </div>

          {showGuide && <JumpGuide mode={mode} jumpSubType={jumpSubType} subTypeOrder={subTypeOrder} onClose={() => setShowGuide(false)} />}
        </>
      )}

      {mode === 'live' && (
        <JumpPrecisionAnalysis member={member} onBack={onBack} onSaveToFirebase={save}
          onMemberHeightChange={onMemberHeightChange}
          jumpType={jumpType}
          jumpSubType={jumpSubType}
          leg={JUMP_SUBTYPES[jumpSubType].singleLeg ? leg : null}
          measurePoint={measurePoint}
          onOpenSavedReport={openLiveReport}
          onManualComplete={handleComplete}
          // [SLJ 다리 자동전환 2026-08-19] 라이브 카메라로 감지된 점프도 이제
          // JumpUploadAnalysis(고속영상)와 동일하게 onComplete로 Hub에 넘긴다 —
          // 기록확인·다회차평균·SLJ "반대쪽 다리도 측정할까요?" 프롬프트가
          // 라이브 경로에도 똑같이 걸리게 하기 위함(기존엔 라이브만 이걸 건너뛰고
          // Firestore에 직접 개별 저장해서 왼쪽→오른쪽 자동전환이 라이브에서
          // 동작하지 않았다).
          onComplete={handleComplete} />
      )}
      {mode === 'upload' && (
        <JumpUploadAnalysis member={member} onBack={onBack} onComplete={handleComplete}
          jumpType={jumpType}
          jumpSubType={jumpSubType}
          leg={JUMP_SUBTYPES[jumpSubType].singleLeg ? leg : null}
          measurePoint={measurePoint}
          onMemberHeightChange={onMemberHeightChange} />
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════
//  수동 측정 — 체공시간 직접 입력 (점프매트, 외부 타이머, 슬로모 수동 카운트 등)
//  자동(카메라/영상) 측정과 동일한 저장 페이로드를 만들어 통합 리포트로 보낸다.
// ════════════════════════════════════════════════════════════════════════
function JumpManualMeasure({ member, onBack, onComplete, onOpenGuide }) {
  const [flight, setFlight] = useState('');
  const [weight, setWeight] = useState(member?.weight ? String(member.weight) : '');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const ft = Number(flight);
    if (!ft || ft <= 0 || ft > 1.5) {
      alert('체공 시간을 초 단위로 정확히 입력하세요. (예: 0.50)');
      return;
    }
    const r = calcJump(ft, weight ? Number(weight) : null);
    if (!r) { alert('계산에 실패했습니다. 입력값을 확인하세요.'); return; }
    setSaving(true);
    const report = {
      valid: true,
      reason: 'ok',
      source: 'manual',
      jumps: 1,
      flightTimeSec: ft,
      flightTimeMs: Math.round(ft * 1000),
      heightCm: r.heightCm,
      takeoffVelocity: r.takeoffVelocity,
      peakPower: r.peakPower,
      bodyWeight: weight ? Number(weight) : null,
      // 수동은 단일 측정이라 교차검증 없음(표시만 — null)
      crossCheck: { heightCrossCm: null, deltaPct: null, agree: null },
      calibHeightCm: member?.height || null,
      member: { id: member?.id || null, name: member?.name || null },
      measuredAt: new Date().toISOString(),
    };
    await onComplete?.(report);
    setSaving(false);
  };

  return (
    <div className="absolute inset-0 bg-slate-50 dark:bg-slate-950 flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 mt-[max(44px,calc(env(safe-area-inset-top)+44px))]">
        <button onClick={onBack} className="text-slate-600 dark:text-slate-300 font-bold text-sm">← 뒤로</button>
        <h2 className="text-white font-black">수동 입력</h2>
        <button onClick={onOpenGuide} className="text-amber-700 dark:text-amber-400 text-sm font-bold">측정법 ⓘ</button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-1.5">체공 시간 (초)</label>
            <input type="number" inputMode="decimal" step="0.01" value={flight}
              onChange={e => setFlight(e.target.value)} placeholder="0.50"
              className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-base font-mono focus:outline-none focus:border-amber-500" />
            <p className="text-[11px] text-slate-500 mt-1.5">점프매트·앱 타이머·슬로모 프레임 수로 잰 발이 떠 있던 시간</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-widest mb-1.5">
              체중 (kg) <span className="text-slate-600 normal-case">— 파워 계산 시</span>
            </label>
            <input type="number" inputMode="numeric" step="0.1" value={weight}
              onChange={e => setWeight(e.target.value)} placeholder="70"
              className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2.5 text-base font-mono focus:outline-none focus:border-amber-500" />
          </div>
        </div>

        <button onClick={submit} disabled={saving}
          className="w-full rounded-xl bg-amber-500 text-slate-950 font-black py-3.5 active:scale-95 disabled:opacity-60">
          {saving ? '저장 중...' : '점프 분석'}
        </button>

        <p className="text-[11px] text-slate-500 leading-relaxed">
          ※ 높이는 체공시간 기반 추정(h = g·t²/8), 이륙속도 v = g·t/2, 최고파워는
          Sayers 공식(체중 입력 시) 추정값입니다. 카메라가 어려운 환경에서 점프매트
          등으로 잰 체공시간을 입력해 같은 방식으로 기록할 수 있습니다.
        </p>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════
//  측정 방법 안내 (가이드 시트)
// ════════════════════════════════════════════════════════════════════════
function JumpGuide({ mode, jumpSubType, subTypeOrder = JUMP_SUBTYPE_ORDER, onClose }) {
  const meta = JUMP_SUBTYPES[jumpSubType];
  const isReactive = meta.engine === 'reactive';
  // [한발멀리뛰기 추가 2026-09-16] 이 탭에서 실제로 고를 수 있는 종류만
  // 한눈에 보여준다(제자리멀리뛰기 탭이면 4개, 점프&RSI 탭이면 9개 전부).
  const gridCols = subTypeOrder.length <= 4 ? 'grid-cols-4' : subTypeOrder.length <= 6 ? 'grid-cols-6' : 'grid-cols-9';
  return (
    <div className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center"
      onClick={onClose}>
      <div className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto bg-white dark:bg-slate-900 border-t sm:border border-slate-300 dark:border-slate-700 rounded-t-3xl sm:rounded-3xl p-5 space-y-4"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-white font-black text-lg">점프 측정 방법</h3>
          <button onClick={onClose} className="text-slate-500 dark:text-slate-400 font-bold text-sm">닫기 ✕</button>
        </div>

        {/* 이 탭에서 고를 수 있는 종류 한눈에 — 현재 선택된 종류만 강조 */}
        <div className={`grid ${gridCols} gap-1`}>
          {subTypeOrder.map((k) => (
            <div key={k} className={`rounded-lg p-1.5 text-center border ${
              k === jumpSubType ? 'bg-emerald-500/10 border-emerald-500/40' : 'bg-slate-100/60 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700'}`}>
              <p className="text-white font-black text-[11px]">{JUMP_SUBTYPES[k].code}</p>
            </div>
          ))}
        </div>

        <GuideSection title={meta.guideTitle} emoji={meta.chipLabel.split(' ')[0]} highlight={isReactive}>
          {meta.guideBody}
          {jumpSubType === 'rsi' && (
            <>
              <br /><br />
              <span className="text-amber-700 dark:text-amber-300">※ 접지 시간은 ‘착지 → 다시 뜀’ 사이로 측정하므로
              <b className="text-white"> 1~2회만으로는 RSI 변동성을 볼 수 없습니다.</b> 최소 3회 이상 연속으로 뛰세요.
              그리고 <b className="text-white">기본 추천은 측면 촬영</b>입니다 — 정면·후면 영상은 접지시간 신뢰도가 낮아 측정하지 않습니다.</span>
            </>
          )}
          {jumpSubType === 'dj' && (
            <>
              <br /><br />
              <span className="text-amber-700 dark:text-amber-300">※ 이 앱은 카메라로 박스 높이를 측정하지 못합니다 — 접지시간·RSI만 기록되고
              박스 높이 자체는 참고용으로만 별도 메모하세요. <b className="text-white">기본 추천은 측면 촬영</b>이며,
              착지 순간부터 재도약까지 <b className="text-white">한 세트(2회 접지구간)</b>만 있으면 측정됩니다.</span>
            </>
          )}
        </GuideSection>

        {isReactive && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3">
            <p className="text-emerald-700 dark:text-emerald-300 text-xs font-bold mb-1">⏱ 접지시간 정확도</p>
            <p className="text-slate-600 dark:text-slate-300 text-[11px] leading-relaxed">
              접지 시간은 보통 0.15~0.25초로 매우 짧습니다. 일반 카메라(30fps)는 한 프레임이
              0.033초라 오차가 큽니다. <b className="text-white">240fps 고속영상(슬로우 모션)</b>으로
              찍어 ‘고속영상’ 탭에 올리면 가장 정확합니다. 실시간으로 측정하면 정확도 경고가
              표시될 수 있습니다.
            </p>
          </div>
        )}

        <GuideSection title="① 고속영상 (가장 정확 · 권장)" emoji="📁" highlight>
          갤럭시 카메라 → <b className="text-white">더보기 → 슬로우 모션</b>(슈퍼 슬로우 아님)으로
          240fps 촬영. <b className="text-white">{meta.code}는 {meta.view === 'side' ? '측면' : '정면'} 촬영을 추천</b>합니다.
          삼각대로 골반 높이에 고정하고 전신이 다 들어오게 찍으세요.
          점프 전 1초 이상 똑바로 선 뒤 점프 →
          영상을 ‘고속영상’ 탭에서 업로드하고 촬영 모드(240fps)를 고르면 끝.
        </GuideSection>

        <GuideSection title="② 실시간 카메라 (빠른 확인용)" emoji="🔴">
          앱에서 바로 촬영해 즉시 측정합니다. 폰 카메라가 보통 30fps라
          <b className="text-white"> 고속영상보다 정확도가 낮습니다.</b> {meta.code}는{' '}
          <b className="text-white">{meta.view === 'side' ? '측면' : '정면'}</b>에서,
          카메라를 골반 높이로 고정하고 전신이 보이게 한 뒤, 초록 보정선에 발을 맞춰 선 다음
          점프하세요. 정확한 기록은 고속영상을 권장합니다.
        </GuideSection>

        <GuideSection title="③ 수동 입력" emoji="✍️">
          점프매트·외부 타이머로 잰 체공시간(초)을 직접 입력합니다. 카메라가 어려운
          환경에서 쓰며, 체중을 입력하면 최고파워까지 계산됩니다.
        </GuideSection>

        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
          <p className="text-amber-700 dark:text-amber-300 text-xs font-bold mb-1">💡 정확도 팁</p>
          <p className="text-slate-600 dark:text-slate-300 text-[11px] leading-relaxed">{meta.tip}</p>
        </div>
      </div>
    </div>
  );
}

function GuideSection({ title, emoji, highlight, children }) {
  return (
    <div className={`rounded-xl p-3 ${highlight ? 'bg-emerald-500/10 border border-emerald-500/25' : 'bg-slate-100/60 dark:bg-slate-800/60'}`}>
      <p className="text-white font-bold text-sm mb-1">{emoji} {title}</p>
      <p className="text-slate-600 dark:text-slate-300 text-[11px] leading-relaxed">{children}</p>
    </div>
  );
}
