import React, { useState, useMemo, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Cell } from 'recharts';
import { buildProblemFocus } from '../core/crossMeasureContext';
import ProblemFocusPanel from './ProblemFocusPanel.jsx';
import PatternInsightPanel from './PatternInsightPanel.jsx';
import MomiAutoNote from '../../components/report/MomiAutoNote.jsx';
import MomiInsightPanel from '../../components/report/MomiInsightPanel.jsx';
import { aiStore } from '../../demoData';
import ReportActions from '../../components/report/ReportActions';
import { MetricCard, UnifiedReportCanvas, UnifiedReportHeader, UnifiedReportPage, UnifiedEmptyState } from '../../components/report/UnifiedReportPrimitives';
import { buildSummaryData } from '../core/unifiedReport';
import { computeChangeRow, summarizeChanges, reportDateOnly } from '../core/measurementComparison';
import ChangeSummaryPanel from '../../components/report/ChangeSummaryPanel.jsx';
import VideoCompareUpload from '../../components/report/VideoCompareUpload.jsx';
import { resolveGaitMode, GAIT_MODE_LABEL } from '../core/gaitMode';
import RunMechanicsCard from './RunMechanicsCard.jsx';
import GaitPhaseGuideCard from './GaitPhaseGuideCard.jsx';
import GaitTextbookEvalCard from './GaitTextbookEvalCard.jsx';
import ClinicalFlagCard, { buildClinicalFlags } from './ClinicalFlagCard.jsx';
// [측정 결과시트 공용화 2026-11-15] 점수 막대·먼저 볼 것·항목별 눈금(extractKeyMetrics 단일 소스)
import QuickResultSheet from '../../components/report/QuickResultSheet.jsx';

/*
 * SprintReportDashboard — 스프린트 & 아질리티 종합 리포트 (1장 대시보드)
 * ──────────────────────────────────────────────────────────────
 * GaitReportDashboard.jsx와 동일한 구조·컴포넌트 조합을 그대로 따른다
 * (헤더 → 문제 포커스 → 모미 자동노트/대화 → 지표 카드 → 차트/게이지 →
 * 전/후 변화 → 영상 비교 → 트레이너 코멘트 → 저장/공유 액션).
 * 점수·핵심지표는 unifiedReport.js의 buildSummaryData()가 sprint/agility에
 * 대해 이미 계산해 주는 값을 그대로 재사용한다(METRIC_DEFINITIONS.sprint —
 * 2026-09-05 결과리포트 연동 작업에서 추가) — Gait처럼 이 파일 안에서 정상범위를
 * 다시 정의하지 않는다.
 *
 * props:
 *   report          gait_reports 문서, kind==='sprint'|'agility' (필수)
 *   previousReport  직전 같은 testKey 기록 (선택 — SprintLiveAnalysis.jsx/
 *                   SprintUploadAnalysis.jsx의 previousReport 그대로 전달)
 *   videoBlob       측정 화면에서 녹화/업로드된 영상(화면 전용, 서버 저장 안 함)
 *   onComment       (text) => void 트레이너 코멘트 저장 콜백 (선택)
 *   onClose         () => void 닫기 (선택)
 */

// [전/후 변화 요약] GaitReportDashboard.jsx의 buildGaitChangeSummary와 동일한 역할.
// decelTime은 agility(5-0-5)에만 있는 지표라 값이 있을 때만 행을 만든다.
// [임상 플래그 추가 2026-09-14] SprintLiveAnalysis.jsx가 depth(근-원) 촬영모드 +
// 트레이너가 고른 정면/후면일 때만 report.metrics에 채워 넣는다(GaitRunningAnalysis.jsx와
// 동일한 계약 — ClinicalFlagCard.jsx의 buildClinicalFlag가 report.orientation과 함께 읽는다).
function normalizeClinicalMetrics(report) {
  const m = report?.metrics || {};
  return {
    pelvicDropAssessment: m.pelvicDropAssessment ?? null,
    kneeAlignment: m.kneeAlignment ?? null,
    stepWidthAssessment: m.stepWidthAssessment ?? null,
    scissoringAssessment: m.scissoringAssessment ?? null,
    crossoverAssessment: m.crossoverAssessment ?? null,
    armCrossAssessment: m.armCrossAssessment ?? null,
    toeAngleAssessment: m.toeAngleAssessment ?? null,
  };
}

// [보행 지표 2026-11-25] 왕복달리기에서 쌓은 보행 지표(케이던스 등)가 있는지 — 없으면 카드 숨김(구버전 기록).
const hasGaitMetrics = (r) => {
  const m = r?.metrics || {};
  return m.cadence != null || m.runMechanics != null || m.trunkLean?.avg != null || m.stancePct != null;
};
const fmt = (v, u = '') => (v == null || !Number.isFinite(Number(v)) ? '—' : `${Math.round(Number(v) * 10) / 10}${u}`);

function buildSprintChangeSummary(report, previousReport) {
  if (!previousReport) return null;
  const rows = [
    computeChangeRow('총 소요시간', previousReport.totalTimeMs, report.totalTimeMs, 'ms', 'lowerBetter'),
    computeChangeRow('최고속도', previousReport.peakVelocityMs, report.peakVelocityMs, 'm/s', 'higherBetter'),
    computeChangeRow('출발 반응(영상 기준)', previousReport.reactionTimeMs, report.reactionTimeMs, 'ms', 'lowerBetter'),
    computeChangeRow('최고속도(0.2초 평균)', previousReport.analysis?.peakVelocitySmoothMs, report.analysis?.peakVelocitySmoothMs, 'm/s', 'higherBetter'),
    computeChangeRow('최대 가속', previousReport.analysis?.maxAccelMs2, report.analysis?.maxAccelMs2, 'm/s²', 'higherBetter'),
    computeChangeRow('0~5m 기록', previousReport.analysis?.firstHalfMs, report.analysis?.firstHalfMs, 'ms', 'lowerBetter'),
    computeChangeRow('5~10m 기록', previousReport.analysis?.secondHalfMs, report.analysis?.secondHalfMs, 'ms', 'lowerBetter'),
    computeChangeRow('속도 유지율', previousReport.analysis?.speedMaintenancePct, report.analysis?.speedMaintenancePct, '%', 'higherBetter'),
    computeChangeRow('감속시간', previousReport.deceleration?.decelTimeMs, report.deceleration?.decelTimeMs, 'ms', 'lowerBetter'),
  ];
  return summarizeChanges(rows, reportDateOnly(previousReport));
}

function SprintReportDashboardInner({ report, previousReport, onComment, onClose, videoBlob, member }) {
  const kind = report?.kind === 'agility' ? 'agility' : 'sprint';
  const summary = useMemo(() => buildSummaryData(report, { reportType: 'sprint' }), [report]);
  // [2026-11-17] 판정 근거 부족(status unknown)이면 0점(위험색) 대신 '점수 없음'
  const hasScore = summary.status !== 'unknown';
  const [comment, setComment] = useState(report?.trainerComment || '');
  const [saved, setSaved] = useState(false);
  const changeSummary = useMemo(() => buildSprintChangeSummary(report, previousReport), [report, previousReport]);
  const clinicalM = useMemo(() => normalizeClinicalMetrics(report), [report]);
  const clinicalFlags = useMemo(() => buildClinicalFlags(clinicalM, report?.orientation), [clinicalM, report?.orientation]);

  // 측정 직후 화면에서만 넘어오는 videoBlob(메모리 상 녹화본/업로드 원본)을
  // 재생 가능한 object URL로 변환 — GaitReportDashboard.jsx와 동일 패턴.
  // 저장된 이력 화면(Report.jsx)에서 다시 열 때는 videoBlob이 없으므로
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
  const problemFocus = useMemo(() => report?.problem_focus || buildProblemFocus(kind, report), [report, kind]);

  const splitData = useMemo(() => Object.entries(report?.splits || {})
    .map(([distance, ms]) => ({ distance, seconds: Math.round((ms / 1000) * 100) / 100 })), [report]);

  const handleSaveComment = () => {
    if (typeof onComment === 'function') onComment(comment);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  };

  return (
    <UnifiedReportCanvas>
      <UnifiedReportPage id="sprint-report-sheet" className="mx-auto" interpretationSummary={summary} interpretationType="sprint">
        {/* ── 헤더 ── */}
        <UnifiedReportHeader
          eyebrow={kind === 'agility' ? 'AGILITY REPORT' : 'SPRINT REPORT'}
          badge="SPD"
          title={memberName}
          subtitle={`${dateStr} · ${report?.testLabel || ''}`}
          score={hasScore ? summary.overallScore : null}
          onClose={onClose}
          compact
          member={resolvedMember}
        />
        <QuickResultSheet report={report} reportType="sprint" score={hasScore ? summary.overallScore : null} previousReport={previousReport} />

        <div className="grid gap-3">
          <ProblemFocusPanel focus={problemFocus} context={report?.cross_measure_context} />
<PatternInsightPanel measure="sprint" report={report} />
          {clinicalFlags.map((f) => <ClinicalFlagCard key={f.key} flag={f} />)}
          <GaitTextbookEvalCard report={report} memberId={resolvedMember?.id} />
          <GaitPhaseGuideCard />
          {/* gait_reports 컬렉션을 gait/jump와 공유하므로 updateGaitReport를 그대로 쓴다. */}
          <MomiAutoNote kind={kind} report={report} member={resolvedMember}
            onSaved={(patch) => aiStore.updateGaitReport(resolvedMember?.id, report.id, patch)} />
          <MomiInsightPanel kind={kind} report={report} member={resolvedMember} />

          {/* ① 상단 요약 — buildSummaryData가 만든 keyMetrics(반응속도·기록·속도·감속) 그대로 카드화 */}
          <section className="grid grid-cols-4 gap-2.5">
            {summary.keyMetrics.slice(0, 3).map((m) => <MetricCard key={m.key} metric={m} />)}
            <ScoreStat score={hasScore ? summary.overallScore : null} />
          </section>

          {/* ②③ 중단: 좌 구간기록 차트 / 우 방향전환·감속 요약 */}
          <section className="grid h-[240px] grid-cols-2 gap-3">
            <Panel title="구간 기록" subtitle={report?.testLabel || '구간별'}>
              {splitData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={splitData} margin={{ top: 12, right: 18, bottom: 8, left: 8 }}>
                    <XAxis dataKey="distance" tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 700 }} />
                    <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} unit="s" />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}초`, '기록']} />
                    <Bar dataKey="seconds" radius={[6, 6, 0, 0]}>
                      {splitData.map((_, i) => <Cell key={i} fill="#f59e0b" />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">구간기록 없음</div>
              )}
            </Panel>

            <Panel title="방향전환 · 감속" subtitle="아질리티">
              <div className="flex flex-col justify-center gap-3 px-3 py-2 h-full">
                {kind === 'agility' ? (
                  <>
                    <StatRow label="방향전환 횟수" value={report?.turnCount != null ? `${report.turnCount}회` : '—'} />
                    <StatRow label="감속·제동 시간" value={report?.deceleration?.decelTimeMs != null ? `${report.deceleration.decelTimeMs}ms` : '—'} />
                    <StatRow label="감속 거리" value={report?.deceleration?.decelDistanceM != null ? `${report.deceleration.decelDistanceM}m` : '—'} />
                  </>
                ) : (
                  <p className="text-center text-xs text-slate-500">직선 스프린트 종목이라 방향전환 지표가 없습니다.</p>
                )}
                {report?.analysis && (
                  <>
                    <StatRow label="최고속도(0.2초 평균)" value={report.analysis.peakVelocitySmoothMs != null ? `${report.analysis.peakVelocitySmoothMs} m/s` : '—'} />
                    <StatRow label="최대 가속" value={report.analysis.maxAccelMs2 != null ? `${report.analysis.maxAccelMs2} m/s²` : '—'} />
                    {kind !== 'agility' && (
                      <>
                        <StatRow label="0~5m / 5~10m" value={report.analysis.firstHalfMs != null && report.analysis.secondHalfMs != null ? `${report.analysis.firstHalfMs} / ${report.analysis.secondHalfMs} ms` : '—'} />
                        <StatRow label="속도 유지율(마지막 2m)" value={report.analysis.speedMaintenancePct != null ? `${report.analysis.speedMaintenancePct}%` : '—'} />
                        {report.horizontalPower && (
                          <StatRow label="수평 파워 0~5m / 0~10m (참고)" value={`${report.horizontalPower.p5 ?? '—'} / ${report.horizontalPower.p10 ?? '—'} kg·m/s (체중 ${report.horizontalPower.massKg}kg)`} />
                        )}
                      </>
                    )}
                    {kind === 'agility' && report.analysis.legs?.length > 0 && (
                      <StatRow label="구간별 시간" value={report.analysis.legs.map((l) => `${(l.timeMs / 1000).toFixed(2)}s`).join(' · ')} />
                    )}
                  </>
                )}
                <p className="text-[10px] text-slate-500">출발 반응·시간은 영상 프레임(약 33ms) 단위입니다. 같은 기기·같은 설정으로 찍은 회차끼리 비교해 주세요.</p>
                <div className="mt-1 rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-3 py-2">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">평균 속도</span>
                    <span className="font-black">{report?.avgVelocityMs != null ? `${report.avgVelocityMs.toFixed(1)} m/s` : '—'}</span>
                  </div>
                </div>
              </div>
            </Panel>
          </section>

          {changeSummary && <ChangeSummaryPanel summary={changeSummary} />}

          {hasGaitMetrics(report) && (
            <div className="grid gap-3">
              <Panel title="보행 지표 (참고)" subtitle={`${GAIT_MODE_LABEL[resolveGaitMode(report.metrics.cadence, report.metrics.gaitMode)] || '구분 없음'} 기준 · 왕복 포함`}>
                <div className="flex flex-col gap-1.5 px-3 py-2">
                  <StatRow label="케이던스" value={fmt(report.metrics.cadence, ' SPM')} />
                  <StatRow label="입각 / 유각" value={`${fmt(report.metrics.stancePct, '%')} / ${fmt(report.metrics.swingPct, '%')}`} />
                  <StatRow label="몸통 기울기(평균)" value={fmt(report.metrics.trunkLean?.avg, '°')} />
                  <StatRow label="무릎 최대 굽힘 좌 / 우" value={`${fmt(report.metrics.kneeFlexion?.leftMaxFlex, '°')} / ${fmt(report.metrics.kneeFlexion?.rightMaxFlex, '°')}`} />
                  <StatRow label="좌우 무릎 대칭" value={fmt(report.metrics.kneeSymmetry, '%')} />
                  <StatRow label="보폭/신장" value={report.metrics.strideToHeight != null ? `${Number(report.metrics.strideToHeight).toFixed(2)}×` : '—'} />
                  <p className="text-[10px] text-slate-500">방향전환·감속 구간이 섞여 있어 트레드밀 보행보다 오차가 큽니다. 같은 촬영 각도로 회차끼리 비교해 주세요.</p>
                </div>
              </Panel>
              {report.metrics.runMechanics && <RunMechanicsCard metrics={report.metrics} orientation={report?.orientation || null} />}
            </div>
          )}

          <VideoCompareUpload currentVideoUrl={currentVideoUrl} title="측정 영상" />

          {/* ④ 하단: 메모 + 트레이너 코멘트 */}
          <section className="grid h-[180px] grid-cols-[1fr_1.4fr] gap-3">
            <Panel title="측정 메모" subtitle="기록">
              <div className="flex h-full items-center justify-center px-3 py-2 text-center text-xs text-slate-500">
                {report?.note || '남긴 메모가 없습니다.'}
              </div>
            </Panel>

            <Panel title="트레이너 코멘트" subtitle="기록">
              <div className="flex flex-col h-full p-2.5 gap-2">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="스타트 반응, 방향전환 시 무릎 안정성, 다음 측정까지의 과제 등을 적어주세요."
                  className="flex-1 w-full resize-none rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs p-2.5 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/60"
                />
                <div className="flex items-center justify-between">
                  {typeof onComment !== 'function' && (
                    <span className="text-[10px] text-slate-500">저장 후 코멘트를 남길 수 있습니다</span>
                  )}
                  <button onClick={handleSaveComment} disabled={typeof onComment !== 'function'}
                    className="self-end ml-auto rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-black px-4 py-1.5 transition-colors">
                    {saved ? '✓ 저장됨' : '코멘트 저장'}
                  </button>
                </div>
              </div>
            </Panel>
          </section>
        </div>
      </UnifiedReportPage>

      <div className="w-full max-w-[794px] mt-3">
        <ReportActions
          reportNodeId="sprint-report-sheet"
          videoBlob={videoBlob || report?.videoBlob || null}
          baseName={`${memberName}_스프린트`}
          videoName={{ id: 'sprint', test: 'sprint', sub: report?.testKey }}
          simpleSummary={summary}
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
  const s = score;
  const color = s >= 80 ? '#34d399' : s >= 60 ? '#fbbf24' : '#f87171';
  return (
    <div className="rounded-xl px-3 py-2.5 flex flex-col items-center justify-center border-2"
      style={{ background: 'rgba(15,23,42,0.7)', borderColor: color }}>
      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-bold">종합 점수</p>
      <p className="text-3xl font-black leading-none mt-0.5" style={{ color }}>{s}</p>
      <p className="text-[9px] text-slate-500 mt-0.5">/ 100</p>
    </div>
  );
}

function StatRow({ label, value }) {
  return (
    <div className="flex justify-between items-baseline">
      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{label}</span>
      <span className="text-[11px] font-black tabular-nums text-slate-800 dark:text-slate-100">{value}</span>
    </div>
  );
}

// [안전장치 2026-11-16] 리포트 데이터가 아직 없거나(null) 불러오기 실패한 상태로 열려도
// 화면 전체가 죽지 않고 안내 문구를 보여준다. (훅 규칙 때문에 바깥 껍데기에서 먼저 걸러낸다)
export default function SprintReportDashboard(props) {
  if (!props?.report) return <UnifiedEmptyState onClose={props?.onClose}>리포트 데이터가 없습니다.</UnifiedEmptyState>;
  return <SprintReportDashboardInner {...props} />;
}
