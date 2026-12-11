import React, { useState, useMemo, useEffect } from 'react';
import {
  RadarChart, PolarGrid, PolarAngleAxis, Radar, Legend,
  BarChart, Bar, XAxis, YAxis, Cell, ResponsiveContainer, Tooltip,
} from 'recharts';
import { buildProblemFocus } from '../core/crossMeasureContext';
import ProblemFocusPanel from './ProblemFocusPanel.jsx';
import PatternInsightPanel from './PatternInsightPanel.jsx';
import MomiAutoNote from '../../components/report/MomiAutoNote.jsx';
import MomiInsightPanel from '../../components/report/MomiInsightPanel.jsx';
import { aiStore } from '../../demoData';
import ReportActions from '../../components/report/ReportActions';
import { MetricCard, UnifiedReportCanvas, UnifiedReportHeader, UnifiedReportPage, UnifiedEmptyState } from '../../components/report/UnifiedReportPrimitives';
import { rangeToStatus } from '../core/unifiedReport';
import { extractKeyMetrics } from '../core/unifiedReport';
import { cadenceRangeFor, stanceRangeFor, verticalOscRangeFor, resolveGaitMode, GAIT_MODE_LABEL } from '../core/gaitMode';
import { buildSummaryData } from '../core/unifiedReport';
import { GAIT_RANGES, normalizeGaitMetrics as normalizeMetrics, computeGaitScore as computeScore } from '../core/scoring';
import { computeChangeRow, summarizeChanges, reportDateOnly } from '../core/measurementComparison';
import ChangeSummaryPanel from '../../components/report/ChangeSummaryPanel.jsx';
import VideoCompareUpload from '../../components/report/VideoCompareUpload.jsx';
import ClinicalFlagCard, { buildClinicalFlags } from './ClinicalFlagCard.jsx';
import RunMechanicsCard from './RunMechanicsCard.jsx';
import GaitPhaseGuideCard from './GaitPhaseGuideCard.jsx';
import GaitTextbookEvalCard from './GaitTextbookEvalCard.jsx';
import { phaseChangeRows } from '../core/gaitPhaseEval';
// [측정 결과시트 공용화 2026-11-15] 점수 막대·먼저 볼 것·항목별 눈금(extractKeyMetrics 단일 소스)
import QuickResultSheet from '../../components/report/QuickResultSheet.jsx';
import MuscleBodyMap from './MuscleBodyMap.jsx';

const rangeCenter = (r) => (r.good[0] + r.good[1]) / 2;

// [전/후 변화 요약 2026-08-31] 직전 보행/러닝 측정(gait_reports, kind==='gait') 대비
// 핵심 지표 변화. 정상범위가 0이 아닌 특정 구간인 지표(케이던스·입각기 비율·
// 몸통기울기·수직진폭·보폭비율)는 "정상범위 중앙값에 가까워졌는지"로 판단하고,
// 골반 드롭(낮을수록 좋음)·무릎 대칭(높을수록 좋음)만 단순 방향으로 판단한다.
// [2026-09-22 버그수정] computeScore와 동일한 이유(§ computeScore 주석) —
// trunkLean/pelvicDrop은 촬영각에 따라 노이즈일 수 있어, 이번·직전 리포트
// 둘 다 그 지표가 유효한 각도로 찍혔을 때만 전/후 비교에 포함한다. 둘 중
// 하나라도 orientation을 모르면(구버전) 기존처럼 그냥 비교한다.
function buildGaitChangeSummary(m, previousReport, orientation) {
  if (!previousReport) return null;
  const pm = previousReport?.metrics || previousReport || {};
  const prevOrientation = previousReport?.orientation;
  const pelvicDropOk = (!orientation || orientation === 'back') && (!prevOrientation || prevOrientation === 'back');
  const trunkLeanOk = (!orientation || orientation === 'side') && (!prevOrientation || prevOrientation === 'side');
  // computeChangeRow는 값이 숫자가 아니면 null을 돌려주고 summarizeChanges가
  // null을 걸러내므로, 각도가 안 맞을 때는 값 대신 null을 넘기기만 하면 된다.
  const sameMode = resolveGaitMode(pm.cadence, pm.gaitMode) === resolveGaitMode(m.cadence, m.gaitMode);
  const rows = [
    // [2026-10] 걷기/달리기가 서로 다르면 케이던스·입각기 비교는 의미가 없어 제외한다.
    computeChangeRow('케이던스', sameMode ? pm.cadence : null, sameMode ? m.cadence : null, 'spm', 'closerTargetBetter', rangeCenter(cadenceRangeFor(m.cadence, m.gaitMode))),
    computeChangeRow('입각기 비율', sameMode && stanceRangeFor(m.cadence, m.gaitMode) ? pm.stancePct : null, sameMode && stanceRangeFor(m.cadence, m.gaitMode) ? m.stancePct : null, '%', 'closerTargetBetter', stanceRangeFor(m.cadence, m.gaitMode) ? rangeCenter(stanceRangeFor(m.cadence, m.gaitMode)) : undefined),
    computeChangeRow('몸통 기울기', trunkLeanOk ? pm.trunkLean?.avg : null, trunkLeanOk ? m.trunkLean?.avg : null, '°', 'closerTargetBetter', rangeCenter(RANGES.trunkLean)),
    computeChangeRow('골반 드롭', pelvicDropOk ? pm.pelvicDropAbs : null, pelvicDropOk ? m.pelvicDropAbs : null, '%', 'lowerBetter'),
    computeChangeRow('수직 진폭', sameMode ? pm.verticalOscillation : null, sameMode ? m.verticalOscillation : null, '%', 'closerTargetBetter', rangeCenter(verticalOscRangeFor(m.cadence, m.gaitMode))),
    computeChangeRow('무릎 대칭', pm.kneeSymmetry, m.kneeSymmetry, '%', 'higherBetter'),
    computeChangeRow('보폭 비율', pm.strideToHeight, m.strideToHeight, '×', 'closerTargetBetter', rangeCenter(RANGES.stride)),
    // [2026-11-23] 접지 시간(짧을수록 가벼움)·오버스트라이드(낮을수록 좋음) — 같은 걷기/달리기 모드일 때만 비교
    computeChangeRow('접지 시간', sameMode ? pm.runMechanics?.contact?.avgMs : null, sameMode ? m.runMechanics?.contact?.avgMs : null, 'ms', 'lowerBetter'),
    computeChangeRow('발 닿는 위치(앞)', pm.runMechanics?.overstride?.avgPct, m.runMechanics?.overstride?.avgPct, '%', 'lowerBetter'),
    // [2026-12-09] 걸음 단계별 각도(측면 촬영, 둘 다 단계 분석이 된 경우만)
    ...phaseChangeRows(pm.phaseAnalysis, m.phaseAnalysis),
  ];
  return summarizeChanges(rows, reportDateOnly(previousReport));
}

/*
 * GaitReportDashboard — 보행/러닝 종합 리포트 (1장 대시보드)
 * ──────────────────────────────────────────────────────────────
 * Firestore gait_reports 한 건(report)을 받아 한 화면에 정리해 보여준다.
 * report.metrics 안에 GaitRunningAnalysis 가 저장한 정량 지표가 들어 있고,
 * 구버전(아직 metrics 없는 데이터)도 깨지지 않도록 폴백을 둔다.
 *
 * props:
 *   report      gait_reports 문서 (필수)
 *   onComment   (text) => void   트레이너 코멘트 저장 콜백 (선택)
 *   onClose     () => void       닫기 (선택)
 * ──────────────────────────────────────────────────────────────
 * 이미지 저장 용이성을 위해 #gait-report-sheet 한 노드 안에 전부 담는다.
 * (html2canvas 등으로 이 노드만 캡처하면 1장 리포트가 그대로 나온다.)
 */

// 정상범위 정의 — 색/판정에 공통 사용
const RANGES = GAIT_RANGES;

// 값이 정상/주의/이상 중 어디인지 → 색
const statusColor = (v, r) => {
  if (v == null || Number.isNaN(v)) return '#64748b';        // slate-500 (데이터 없음)
  if (v >= r.good[0] && v <= r.good[1]) return '#34d399';     // emerald-400 정상
  if (v >= r.warn[0] && v <= r.warn[1]) return '#fbbf24';     // amber-400 주의
  return '#f87171';                                          // red-400 이상
};
const statusText = (v, r) => {
  if (v == null || Number.isNaN(v)) return '—';
  if (v >= r.good[0] && v <= r.good[1]) return '정상';
  if (v >= r.warn[0] && v <= r.warn[1]) return '주의';
  return '이상';
};
function GaitReportDashboardInner({ report, onComment, onClose, videoBlob, member, previousReport }) {
  const m = useMemo(() => normalizeMetrics(report), [report]);
  const muscleItems = useMemo(() => gaitMuscleItems(report), [report]);
  const score = useMemo(() => computeScore(m, report?.orientation), [m, report?.orientation]);
  const [comment, setComment] = useState(report?.trainerComment || '');
  const [saved, setSaved] = useState(false);
  const changeSummary = useMemo(() => buildGaitChangeSummary(m, previousReport, report?.orientation), [m, previousReport, report?.orientation]);
  const clinicalFlags = useMemo(() => buildClinicalFlags(m, report?.orientation), [m, report?.orientation]);
  // [2026-09-22 버그수정] computeScore와 동일한 이유로 골반드롭/몸통기울기
  // 게이지·박스 표시에도 같은 각도 게이팅을 적용(§ computeScore 주석 참고).
  const pelvicDropDisplayOk = !report?.orientation || report.orientation === 'back';
  const trunkLeanDisplayOk = !report?.orientation || report.orientation === 'side';

  // 측정 직후 화면에서만 넘어오는 videoBlob(메모리 상 녹화본)을 재생 가능한
  // object URL로 변환 — 저장된 이력 화면(Report.jsx)에서는 videoBlob이 없으므로
  // VideoCompareUpload가 알아서 업로드 2칸 모드로 대체된다.
  const [currentVideoUrl, setCurrentVideoUrl] = useState(null);
  useEffect(() => {
    if (!videoBlob) { setCurrentVideoUrl(null); return undefined; }
    const url = URL.createObjectURL(videoBlob);
    setCurrentVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoBlob]);

  const resolvedMember = member || report?.member || null;
  const memberName = resolvedMember?.name || '회원';
  const dateStr = (report?.createdAt || report?.measuredAt || '').slice(0, 10) || '—';
  const problemFocus = useMemo(() => report?.problem_focus || buildProblemFocus('gait', report), [report]);

  // 중단 좌측: 좌/우 무릎·골반·발목 비교 (Kinematic 레이더)
  // 무릎=BiomechAccumulator 좌우, 고관절/발목=angles(AngleAccumulator) 좌우.
  // [2026-08-27] 이전엔 angles(hip/ankle)가 좌측 landmark만 누적해 이 두 축이
  // 항상 좌=우로 복제되어(실제 비대칭이 있어도 항상 대칭으로) 표시됐다 —
  // AngleAccumulator가 좌우를 각각 누적하도록 고쳐(gaitBiomechanics.js) 이제
  // 실제 좌/우 값을 쓴다. 구버전 리포트(각도 데이터에 left/right 없음)는
  // ?? 0 폴백으로 0으로 표시된다(재측정 전까지는 정상적인 동작).
  const kf = m.kneeFlexion;
  const radarData = [
    { axis: '무릎 굽힘', left: kf.left?.min ?? 0, right: kf.right?.min ?? 0 },
    { axis: '무릎 신전', left: kf.left?.max ?? 0, right: kf.right?.max ?? 0 },
    { axis: '고관절 ROM', left: m.angles?.hip?.left?.rom ?? 0, right: m.angles?.hip?.right?.rom ?? 0 },
    { axis: '발목 ROM', left: m.angles?.ankle?.left?.rom ?? 0, right: m.angles?.ankle?.right?.rom ?? 0 },
    { axis: '무릎 평균', left: kf.left?.avg ?? 0, right: kf.right?.avg ?? 0 },
  ];

  // 중단 우측: Symmetry 게이지용
  const symBars = [
    { key: 'pelvicDrop', name: '골반 드롭', value: pelvicDropDisplayOk ? m.pelvicDropAbs : null, range: RANGES.pelvicDrop, max: 12 },
    { key: 'verticalOsc', name: '수직 진폭', value: m.verticalOscillation, range: verticalOscRangeFor(m.cadence, m.gaitMode), max: 12 },
    { key: 'kneeSym', name: '무릎 대칭', value: m.kneeSymmetry, range: RANGES.kneeSym, max: 100 },
  ];

  // [2026-12-02] 코멘트 저장 버튼이 어디서도 연결되지 않아(onComment 미전달) 항상 비활성이었다.
  //  onComment 가 없으면 보행 리포트(gait_reports)에 trainerComment 로 직접 저장한다.
  const canSaveComment = typeof onComment === 'function' || Boolean(report?.id && resolvedMember?.id);
  const [commentError, setCommentError] = useState('');
  const handleSaveComment = async () => {
    setCommentError('');
    try {
      if (typeof onComment === 'function') await onComment(comment);
      else await aiStore.updateGaitReport(resolvedMember.id, report.id, { trainerComment: comment });
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      setCommentError(e?.message || '코멘트를 저장하지 못했습니다.');
    }
  };

  return (
    <UnifiedReportCanvas>
      <UnifiedReportPage id="gait-report-sheet" className="mx-auto" interpretationSummary={buildSummaryData(report, { reportType: 'gait' })} interpretationType="gait">
        {/* ── 헤더 ── */}
        <UnifiedReportHeader
          eyebrow="GAIT & RUNNING REPORT"
          badge="GAIT"
          title={memberName}
          subtitle={dateStr}
          score={score}
          onClose={onClose}
          compact
          member={resolvedMember}
        />
        <QuickResultSheet report={report} reportType="gait" score={score} previousReport={previousReport} after={<MuscleBodyMap items={muscleItems} />} />

        {/* ── 본문: 4분할 ── */}
        <div className="grid gap-3">
          <ProblemFocusPanel focus={problemFocus} context={report?.cross_measure_context} />
<PatternInsightPanel measure="gait" report={report} />
          {clinicalFlags.map((f) => <ClinicalFlagCard key={f.key} flag={f} />)}
          {/* [2026-11-23] 접지·체공·오버스트라이드·팔 스윙 + 쉬운 말 피드백 */}
          <RunMechanicsCard metrics={m} orientation={report?.orientation || null} />
          <GaitTextbookEvalCard report={report} memberId={resolvedMember?.id} />
          <GaitPhaseGuideCard />
          {/* [Axis3 확장 2026-08-08] MomiAutoNote — PostureReport.jsx와 동일 패턴.
              gait_reports 컬렉션을 jump와 공유하므로 updateGaitReport를 그대로 쓴다. */}
          <MomiAutoNote kind="gait" report={report} member={resolvedMember}
            onSaved={(patch) => aiStore.updateGaitReport(resolvedMember?.id, report.id, patch)} />
          {/* [Axis4 확장 2026-08-08] MomiAutoNote와 별개로, 필요하면 트레이너가
              직접 물어보고 후속 질문까지 이어갈 수 있는 대화창. */}
          <MomiInsightPanel kind="gait" report={report} member={resolvedMember} />

          {/* ① 상단 요약 */}
          <section className="grid grid-cols-4 gap-2.5">
            <MetricCard metric={{ key:'cadence', label:'분당 걸음수', displayValue:m.cadence, unit:'spm',
              description:`${GAIT_MODE_LABEL[resolveGaitMode(m.cadence, m.gaitMode)] || '달리기'} 기준 ${cadenceRangeFor(m.cadence, m.gaitMode).good[0]}~${cadenceRangeFor(m.cadence, m.gaitMode).good[1]}${cadenceCheckText(m)}`,
              status: rangeToStatus(m.cadence, cadenceRangeFor(m.cadence, m.gaitMode)) }} />
            <MetricCard metric={{ key:'stance', label:'땅 딛는 · 뜨는 비율', displayValue: m.stancePct != null ? `${m.stancePct}/${m.swingPct}` : '—', unit:'%',
              description: stanceRangeFor(m.cadence, m.gaitMode) ? `걷기 기준 ${stanceRangeFor(m.cadence, m.gaitMode).good[0]}~${stanceRangeFor(m.cadence, m.gaitMode).good[1]}%` : '발 높이 변화로 잰 근사값 · 기준 없음(참고값)',
              status: rangeToStatus(m.stancePct, stanceRangeFor(m.cadence, m.gaitMode)) }} />
            <MetricCard metric={{ key:'steps', label:'총 스텝', displayValue:m.totalSteps, unit:'회',
              description:'측정 구간 누적' }} />
            <ScoreStat score={score} />
          </section>

          {/* ②③ 중단: 좌 Kinematic / 우 Symmetry */}
          <section className="grid h-[280px] grid-cols-2 gap-3">
            {/* ② Kinematic 레이더 */}
            <Panel title="관절 각도 비교" subtitle="좌 · 우 비교">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="72%"
                  margin={{ top: 8, right: 18, bottom: 8, left: 18 }}>
                  <PolarGrid stroke="#334155" />
                  <PolarAngleAxis dataKey="axis" tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 700 }} />
                  <Radar name="좌측" dataKey="left" stroke="#34d399" fill="#34d399" fillOpacity={0.32} />
                  <Radar name="우측" dataKey="right" stroke="#fbbf24" fill="#fbbf24" fillOpacity={0.28} />
                  <Legend iconSize={9} wrapperStyle={{ fontSize: 10, color: '#cbd5e1' }} />
                  <Tooltip contentStyle={tooltipStyle} />
                </RadarChart>
              </ResponsiveContainer>
              <p className="px-2 pb-1 text-[10px] text-slate-500 text-center">
                무릎 굽힘=값 작을수록 깊게 굽힘 · 좌우 형태가 겹칠수록 대칭적
              </p>
            </Panel>

            {/* ③ Symmetry 게이지 */}
            <Panel title="좌우 균형 지표" subtitle="균형 점검">
              <div className="flex flex-col justify-center gap-3 px-3 py-2 h-full">
                {symBars.map((b) => (
                  <GaugeRow key={b.key}
                    name={b.name} value={b.value} unit={b.range.unit}
                    range={b.range} max={b.max} />
                ))}
                <div className="mt-1 rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-3 py-2">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">몸통 전방 기울기</span>
                    <span style={{ color: statusColor(trunkLeanDisplayOk ? m.trunkLean?.avg : null, RANGES.trunkLean) }} className="font-black">
                      {trunkLeanDisplayOk && m.trunkLean?.avg != null ? `${m.trunkLean.avg}°` : '—'} · {statusText(trunkLeanDisplayOk ? m.trunkLean?.avg : null, RANGES.trunkLean)}
                    </span>
                  </div>
                  <p className="text-[9px] text-slate-500 mt-0.5">정상 {RANGES.trunkLean.good[0]}~{RANGES.trunkLean.good[1]}°</p>
                </div>
              </div>
            </Panel>
          </section>

          {/* [전/후 변화 요약] 같은 종류(보행)의 직전 측정 대비 변화 */}
          {changeSummary && <ChangeSummaryPanel summary={changeSummary} />}

          {/* [전/후 영상 비교 · 즉석 업로드] */}
          <VideoCompareUpload currentVideoUrl={currentVideoUrl} title="전/후 영상 비교" />

          {/* ④ 하단: Spatial + 코멘트 */}
          <section className="grid h-[180px] grid-cols-[1fr_1.4fr] gap-3">
            <Panel title="보폭 비율" subtitle="걸음 크기">
              <div className="flex flex-col items-center justify-center h-full py-2">
                <div className="text-4xl font-black"
                  style={{ color: statusColor(m.strideToHeight, RANGES.stride) }}>
                  {m.strideToHeight != null && Number.isFinite(Number(m.strideToHeight)) ? Number(m.strideToHeight).toFixed(2) : '—'}<span className="text-base text-slate-500 dark:text-slate-400 ml-1">×</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">보폭 / 신장 비율</p>
                <p className="text-[10px] mt-0.5"
                  style={{ color: statusColor(m.strideToHeight, RANGES.stride) }}>
                  정상 {RANGES.stride.good[0]}~{RANGES.stride.good[1]}× · {statusText(m.strideToHeight, RANGES.stride)}
                </p>
              </div>
            </Panel>

            <Panel title="트레이너 코멘트" subtitle="기록">
              <div className="flex flex-col h-full p-2.5 gap-2">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="자세 교정 포인트, 다음 측정까지의 과제 등을 적어주세요."
                  className="flex-1 w-full resize-none rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs p-2.5 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
                />
                <div className="flex items-center justify-between">
                  {!canSaveComment && (
                    <span className="text-[10px] text-slate-500">저장 후 코멘트를 남길 수 있습니다</span>
                  )}
                  {commentError && <span className="text-[10px] font-bold text-red-600" data-testid="gait-comment-error">{commentError}</span>}
                  <button onClick={handleSaveComment} disabled={!canSaveComment} data-testid="gait-comment-save"
                    className="self-end ml-auto rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-black px-4 py-1.5 transition-colors">
                    {saved ? '✓ 저장됨' : '코멘트 저장'}
                  </button>
                </div>
              </div>
            </Panel>
          </section>
        </div>
      </UnifiedReportPage>

      {/* 결과 리포트 화면 내 저장 액션 (캡처 노드 #gait-report-sheet 바깥) */}
      <div className="w-full max-w-[794px] mt-3">
        <ReportActions
          reportNodeId="gait-report-sheet"
          videoBlob={videoBlob || report?.videoBlob || null}
          baseName={`${memberName}_보행`}
          videoName={{ id: 'gait', test: 'gait' }}
          simpleSummary={buildSummaryData(report, { reportType: 'gait' })}
          simpleMember={member}
        />
      </div>
    </UnifiedReportCanvas>
  );
}

/* ───────── 하위 컴포넌트 ───────── */

const tooltipStyle = {
  background: '#1e293b', border: '1px solid #334155',
  borderRadius: 8, color: '#e2e8f0', fontSize: 11,
};

function Panel({ title, subtitle, children }) {
  return (
    <div className="rounded-xl bg-slate-100/40 dark:bg-slate-800/40 ring-1 ring-slate-700/50 flex flex-col min-h-0 overflow-hidden">
      <div className="px-3 pt-2 pb-1 flex items-baseline justify-between">
        <h3 className="text-xs font-black text-slate-700 dark:text-slate-200">{title}</h3>
        <span className="text-[9px] font-bold tracking-wider text-slate-500 uppercase">{subtitle}</span>
      </div>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}

function ScoreStat({ score }) {
  if (score == null) {
    return (
      <div className="rounded-xl px-3 py-2.5 flex flex-col items-center justify-center border-2 border-slate-500/40" style={{ background: 'rgba(15,23,42,0.7)' }}>
        <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">종합 점수</p>
        <p className="text-lg font-black leading-none mt-1 text-slate-400">점수 없음</p>
        <p className="text-[9px] text-slate-500 mt-0.5">판정 지표 부족</p>
      </div>
    );
  }
  const color = score >= 80 ? '#34d399' : score >= 60 ? '#fbbf24' : '#f87171';
  return (
    <div className="rounded-xl px-3 py-2.5 flex flex-col items-center justify-center border-2"
      style={{ background: 'rgba(15,23,42,0.7)', borderColor: color }}>
      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">종합 점수</p>
      <p className="text-3xl font-black leading-none mt-0.5" style={{ color }}>{score}</p>
      <p className="text-[9px] text-slate-500 mt-0.5">/ 100</p>
    </div>
  );
}

// 한 줄 게이지: 값 위치를 정상범위 밴드 위에 표시
function GaugeRow({ name, value, unit, range, max }) {
  const v = (value == null || Number.isNaN(value)) ? null : value;
  const pct = v == null ? 0 : Math.max(0, Math.min(100, (v / max) * 100));
  const goodL = (range.good[0] / max) * 100;
  const goodW = ((range.good[1] - range.good[0]) / max) * 100;
  const color = statusColor(v, range);
  return (
    <div>
      <div className="flex justify-between items-baseline mb-1">
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{name}</span>
        <span className="text-[11px] font-black tabular-nums" style={{ color }}>
          {v ?? '—'}{v != null ? unit : ''} · {statusText(v, range)}
        </span>
      </div>
      <div className="relative h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-700/70 overflow-hidden">
        {/* 정상범위 밴드 */}
        <div className="absolute top-0 h-full bg-emerald-500/25"
          style={{ left: `${goodL}%`, width: `${goodW}%` }} />
        {/* 실제 값 막대 */}
        <div className="absolute top-0 left-0 h-full rounded-full"
          style={{ width: `${pct}%`, background: color }} />
      </div>
      <p className="text-[9px] text-slate-500 mt-0.5">
        정상 {range.good[0]}~{range.good[1]}{unit}
      </p>
    </div>
  );
}

// [안전장치 2026-11-16] 리포트 데이터가 아직 없거나(null) 불러오기 실패한 상태로 열려도
// 화면 전체가 죽지 않고 안내 문구를 보여준다. (훅 규칙 때문에 바깥 껍데기에서 먼저 걸러낸다)
// [2026-12-01] 분당 걸음수 확인용 문구: 걸음 수 기준·주기 기준 값과 구간(초). 없으면 빈 문자열(구버전 리포트).
export function cadenceCheckText(m) {
  if (!m || (m.stepCountCadenceSpm == null && m.frequencyCadenceSpm == null)) return '';
  const parts = [];
  if (m.stepCountCadenceSpm != null) parts.push(`걸음수 기준 ${m.stepCountCadenceSpm}`);
  if (m.frequencyCadenceSpm != null) parts.push(`주기 기준 ${m.frequencyCadenceSpm}`);
  if (m.stepSpanSec != null) parts.push(`구간 ${m.stepSpanSec}초`);
  return ` · 확인용: ${parts.join(' / ')}${m.cadenceSource === 'frequency' ? ' (주기 값 사용)' : ''}`;
}

// [2026-12-01] 근육 경향 해부도용 항목: 주의·위험으로 판정된 지표만 (status → level)
export function gaitMuscleItems(report) {
  let list = [];
  try { list = extractKeyMetrics(report || {}, 'gait'); } catch { list = []; }
  return list
    .filter((x) => x && x.value != null && (x.status === 'risk' || x.status === 'caution'))
    .map((x) => ({ key: x.key, label: x.label, value: x.value, unit: x.unit || '', side: null, level: x.status }));
}

export default function GaitReportDashboard(props) {
  if (!props?.report) return <UnifiedEmptyState onClose={props?.onClose}>리포트 데이터가 없습니다.</UnifiedEmptyState>;
  return <GaitReportDashboardInner {...props} />;
}
