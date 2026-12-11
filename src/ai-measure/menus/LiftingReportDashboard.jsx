// ai-measure/menus/LiftingReportDashboard.jsx
// ════════════════════════════════════════════════════════════════════════
//  바벨 리프팅(역도/VBT/1RM) 측정 리포트 — A4·다크모드.
//   · 통합 리포트 프리미티브(UnifiedReportPage/Header/Section)를 재사용해
//     다른 측정(점프·보행 등)과 동일한 A4 출력 포맷·다크 테마를 유지.
//   · 종목·목적별 해석은 buildLiftingInterpretation(순수 함수)에서 생성.
//     - VBT:  평균/최고속도 → 트레이닝 존(구간) 목적
//     - 1RM:  추정 무게 → 강도(%)·훈련무게·도전 차수
//     - 역도: 궤적·속도·가동범위
//   · 데이터는 측정 페이로드에서만 도출(추적 데이터 우선). 값 없으면 생략.
// ════════════════════════════════════════════════════════════════════════
import { useMemo, useState, useEffect } from 'react';
import ReportActions from '../../components/report/ReportActions';
import { buildSummaryData } from '../core/unifiedReport';
import {
  UnifiedEmptyState, UnifiedReportCanvas, UnifiedReportHeader, UnifiedReportPage, UnifiedReportSection,
} from '../../components/report/UnifiedReportPrimitives';
import { buildLiftingInterpretation, exerciseLabel, VBT_ZONE_PURPOSE, vbtZonePurpose } from '../core/lifting';
import { generateLiftingDiagnosis, GRADE_LABEL } from '../core/barbellClinical';
import { buildVbtPlainSummary } from '../core/vbtPlainSummary';
import { trainingPrescription, weightByRepsTable, loadIncreaseText } from '../core/oneRMTables';
import MomiAutoNote from '../../components/report/MomiAutoNote.jsx';
import MomiInsightPanel from '../../components/report/MomiInsightPanel.jsx';
import { aiStore } from '../../demoData';
import { computeChangeRow, summarizeChanges, reportDateOnly } from '../core/measurementComparison';
import ChangeSummaryPanel from '../../components/report/ChangeSummaryPanel.jsx';
import VideoCompareUpload from '../../components/report/VideoCompareUpload.jsx';
// [측정 결과시트 공용화 2026-11-15] 점수 막대·먼저 볼 것·항목별 눈금(extractKeyMetrics 단일 소스)
import QuickResultSheet from '../../components/report/QuickResultSheet.jsx';
import OlyLiftSection from '../../components/report/OlyLiftSection.jsx';

// [전/후 변화 요약 2026-08-31] previousReport는 BarbellLiftingHub.jsx(라이브
// 직후)/Report.jsx(이력 뷰어)가 이미 같은 종목·같은 모드(mode+exerciseType)로
// 걸러 넘겨준 세션의 data다 — 다른 운동·다른 측정 방식과 비교하면 의미가
// 없어서 이 조건까지 맞춰 넘어온 걸 그대로 신뢰한다.
function buildLiftingChangeSummary(report, previousReport) {
  if (!previousReport) return null;
  const m = report.metrics || {};
  const pm = previousReport.metrics || {};
  const mode = report.mode || 'vbt';
  const rows = mode === 'onerm'
    ? [computeChangeRow('추정 1RM', pm.oneRM, m.oneRM, 'kg', 'higherBetter')]
    : [
      computeChangeRow('평균속도', pm.meanVelocity, m.meanVelocity, 'm/s', 'higherBetter'),
      computeChangeRow('최고속도', pm.peakVelocity, m.peakVelocity, 'm/s', 'higherBetter'),
      computeChangeRow('속도저하', pm.velocityLoss, m.velocityLoss, '%', 'lowerBetter'),
    ];
  return summarizeChanges(rows, reportDateOnly(previousReport));
}

function fmt(v, unit = '') {
  return v == null || Number.isNaN(Number(v)) ? '—' : `${v}${unit}`;
}

const MODE_TITLE = { lifting: '역도 궤적 분석', vbt: 'VBT 속도 분석', onerm: '1RM 추정' };

export default function LiftingReportDashboard({ report, onClose, member, previousReport }) {
  const interp = useMemo(() => buildLiftingInterpretation(report || {}), [report]);
  const diag = useMemo(() => generateLiftingDiagnosis(report || {}, {}), [report]);
  const plain = useMemo(() => ((report?.mode || '') === 'vbt' || (report?.mode || '') === 'lifting' ? buildVbtPlainSummary(report || {}) : null), [report]);
  const changeSummary = useMemo(() => buildLiftingChangeSummary(report || {}, previousReport), [report, previousReport]);
  // [전/후 변화 요약 2026-08-31] 영상은 저장하지 않는 정책 그대로 — 라이브
  // 측정 직후라면 report.videoBlob(메모리 전용)을 "현재" 영상으로 쓰고,
  // "이전" 영상은 트레이너가 그 자리에서 업로드.
  const [currentVideoUrl, setCurrentVideoUrl] = useState(null);
  useEffect(() => {
    if (!report?.videoBlob) { setCurrentVideoUrl(null); return undefined; }
    const url = URL.createObjectURL(report.videoBlob);
    setCurrentVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [report?.videoBlob]);

  if (!report) return <UnifiedEmptyState onClose={onClose} />;

  const resolvedMember = member || report.member || null;

  const mode = report.mode || 'vbt';
  const m = report.metrics || {};
  const meta = report.metadata || {};
  const exLabel = exerciseLabel(report.exerciseType);
  const conf = Number(m.confidenceScore);
  const confPct = Number.isFinite(conf) ? Math.round(conf * 100) : null;
  const precision = report.precision || {};
  const measuredZone = mode === 'vbt' ? vbtZonePurpose(m.meanVelocity) : null;
  const estimateStats = meta.estimateStats || {};
  const estimateRange = meta.confidenceInterval || estimateStats.confidenceInterval || null;

  // 핵심 수치 타일(모드별).
  const tiles = [];
  if (report.outlierWarning?.isOutlier) {
    tiles.push({ label: '측정값 확인', value: '확인 필요' });
  }
  if (mode === 'onerm') {
    tiles.push({ label: '추정 1RM', value: fmt(m.oneRM, 'kg'), accent: true });
    tiles.push({ label: '입력', value: `${fmt(meta.weight, 'kg')}×${fmt(meta.reps, '회')}` });
    if (meta.attemptNo) tiles.push({ label: '도전 차수', value: `${meta.attemptNo}차` });
    if (meta.bestOneRM) tiles.push({ label: '세션 최고', value: fmt(meta.bestOneRM, 'kg') });
    if (estimateStats.spreadKg != null) tiles.push({ label: '공식 편차', value: `${estimateStats.spreadKg}kg` });
    if (estimateRange?.low != null) tiles.push({ label: '참고 범위', value: `${estimateRange.low}~${estimateRange.high}kg` });
  } else {
    tiles.push({ label: '평균속도', value: fmt(m.meanVelocity, ' m/s'), accent: true });
    tiles.push({ label: m.peakReason === 'sg_ok' ? '최고속도(평활)' : '최고속도', value: m.peakVelocity != null ? fmt(m.peakVelocity, ' m/s') : '샘플/고속영상 필요' });
    if (report.barPath?.maxDriftCm != null || meta.barPath?.maxDriftCm != null) {
      const bp = report.barPath || meta.barPath;
      tiles.push({ label: '바 수평 이탈', value: fmt(bp.maxDriftCm, ' cm') });
    }
    tiles.push({ label: '가동범위', value: fmt(m.rangeOfMotion, ' cm') });
    if (meta.reps != null) tiles.push({ label: '반복', value: fmt(meta.reps, '회') });
    if (m.velocityLoss != null) tiles.push({ label: '속도저하', value: fmt(m.velocityLoss, '%') });
    if (meta.loadVelocityPoint?.loadKg != null && meta.loadVelocityPoint?.meanVelocity != null) {
      tiles.push({
        label: '프로필 기준점',
        value: `${meta.loadVelocityPoint.loadKg}kg / ${meta.loadVelocityPoint.meanVelocity}m/s`,
      });
    }
    if (m.meanPower != null || m.peakPower != null) tiles.push({ label: '파워(근사)', value: fmt(m.meanPower ?? m.peakPower, ' W') });
  }

  const tone = confPct == null ? 'text-slate-500 dark:text-slate-400'
    : confPct >= 70 ? 'text-emerald-700 dark:text-emerald-300'
    : confPct >= 50 ? 'text-amber-700 dark:text-amber-300' : 'text-red-700 dark:text-red-300';

  return (
    <UnifiedReportCanvas>
      <div className="mx-auto mb-3 flex w-full max-w-[794px] items-center justify-between">
        <ReportActions
          reportNodeId="lifting-report"
          baseName={`바벨리프팅_${exLabel}`}
          videoName={{ id: 'lifting', test: mode === 'onerm' ? '1rm' : mode, sub: report.exerciseType }}
          videoBlob={report.videoBlob || null}
          simpleSummary={buildSummaryData(report)}
          simpleMember={member}
        />
        <button onClick={onClose} className="rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-900 dark:text-white font-bold text-sm px-4 py-2">닫기</button>
      </div>
      <UnifiedReportPage id="lifting-report" className="mx-auto" interpretationSummary={buildSummaryData(report)}>
          <UnifiedReportHeader
            title={`${MODE_TITLE[mode] || '바벨 리프팅'} · ${exLabel}`}
            subtitle={interp.headline}
            measuredAt={report.recordedAt}
            member={resolvedMember}
          />
          <QuickResultSheet report={report} previousReport={previousReport} />

          {/* [Axis3 확장 2026-08-08] MomiAutoNote — PostureReport.jsx와 동일 패턴.
              VBT/1RM은 전용 컬렉션 없이 세션(ai)에 저장되므로 updateSession을 쓴다. */}
          <MomiAutoNote kind="lifting" report={report} member={resolvedMember}
            onSaved={(patch) => aiStore.updateSession(resolvedMember?.id, report.id, patch)} />
          {/* [Axis4 확장 2026-08-08] MomiAutoNote와 별개로, 필요하면 트레이너가
              직접 물어보고 후속 질문까지 이어갈 수 있는 대화창. */}
          <MomiInsightPanel kind="lifting" report={report} member={resolvedMember} />

          {/* 핵심 수치 */}
          <UnifiedReportSection title="핵심 수치">
            <div className="grid grid-cols-2 gap-2">
              {tiles.map((t, i) => (
                <div key={i} className={`rounded-xl p-3 border ${t.accent ? 'bg-amber-500/10 border-amber-500/35' : 'bg-slate-100/60 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700'}`}>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 uppercase tracking-widest">{t.label}</p>
                  <p className={`font-mono font-black text-2xl ${t.accent ? 'text-amber-700 dark:text-amber-300' : 'text-slate-800 dark:text-slate-100'}`}>{t.value}</p>
                </div>
              ))}
            </div>
          </UnifiedReportSection>

          {/* 스내치·클린&저크 구간/자세 각도(참고값) — 올림픽 리프트만 값이 있다 */}
          <OlyLiftSection oly={report.oly || meta.oly || null} />

          {/* 쉬운 해석: 그래서 뭐가 어떻고, 뭘 하면 되는지 */}
          {plain && (plain.meaning || plain.good.length > 0 || plain.lack.length > 0) && (
            <UnifiedReportSection title="쉬운 해석" subtitle="그래서 어떻게 하라는 거야?">
              <div className="space-y-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 p-3" data-testid="vbt-plain">
                <p className="text-[13px] font-black text-slate-900 dark:text-slate-50">{plain.headline}</p>
                {plain.meaning && <p className="text-[12px] text-slate-700 dark:text-slate-200 leading-snug"><b>이 숫자의 뜻</b> · {plain.meaning}</p>}
                {plain.good.length > 0 && <div><p className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">잘한 점</p>{plain.good.map((t, i) => <p key={i} className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">✔ {t}</p>)}</div>}
                {plain.lack.length > 0 && <div><p className="text-[11px] font-black text-red-700 dark:text-red-300">부족한 점</p>{plain.lack.map((t, i) => <p key={i} className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">⚠ {t}</p>)}</div>}
                {plain.todo.length > 0 && <div><p className="text-[11px] font-black text-sky-700 dark:text-sky-300">다음에 할 일</p>{plain.todo.map((t, i) => <p key={i} className="text-[11px] text-slate-700 dark:text-slate-200 leading-snug">{i + 1}. {t}</p>)}</div>}
              </div>
            </UnifiedReportSection>
          )}

          {/* AI 자동 평가 */}
          {diag && diag.grade !== 'insufficient' && (
            <UnifiedReportSection title="AI 자동 평가" subtitle={GRADE_LABEL[diag.grade]}>
              <div className="rounded-xl bg-slate-100/50 dark:bg-slate-800/50 p-3 space-y-1.5">
                <p className="text-[12px] font-black text-slate-800 dark:text-slate-100">{diag.headline}</p>
                {diag.details.map((d, i) => (
                  <p key={i} className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">· {d}</p>
                ))}
              </div>
            </UnifiedReportSection>
          )}

          {/* 목적별 해석 */}
          {interp.lines.length > 0 && (
            <UnifiedReportSection title="측정 해석" subtitle="목표·목적 기준">
              <div className="space-y-2">
                {interp.lines.map((ln, i) => (
                  <div key={i} className="flex gap-3 rounded-xl bg-slate-100/50 dark:bg-slate-800/50 p-3">
                    <span className="shrink-0 text-[11px] font-black text-amber-700 dark:text-amber-400 w-20">{ln.label}</span>
                    <span className="text-[12px] text-slate-700 dark:text-slate-200 leading-snug">{ln.text}</span>
                  </div>
                ))}
              </div>
            </UnifiedReportSection>
          )}

          {/* [2026-11-17] 1RM 훈련 부하 처방 — 교재 표 17.7(반복↔%1RM)·17.9(목표별 부하)·17.10(증량 폭) */}
          {mode === 'onerm' && Number(m.oneRM) > 0 && (
            <UnifiedReportSection title="훈련 부하 처방" subtitle={`추정 1RM ${m.oneRM}kg 기준 · 교재 표 17.7·17.9`}>
              <div className="space-y-1.5" data-testid="onerm-prescription">
                {trainingPrescription(m.oneRM).map((g) => (
                  <div key={g.key} className="rounded-xl bg-slate-100/50 dark:bg-slate-800/50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black text-slate-800 dark:text-slate-100">{g.label}</span>
                      <span className="font-mono text-[12px] font-black text-amber-700 dark:text-amber-300">{g.kgText}</span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">{g.pctText} · {g.repsText}{g.note ? ` · ${g.note}` : ''}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[10px]">
                {weightByRepsTable(m.oneRM).filter((r) => [1, 3, 5, 6, 8, 10, 12, 15].includes(r.reps)).map((r) => (
                  <div key={r.reps} className="rounded-lg bg-slate-100/50 dark:bg-slate-800/50 py-1">
                    <p className="text-slate-500">{r.reps}회 ({r.pct}%)</p>
                    <p className="font-mono font-bold text-slate-700 dark:text-slate-200">{r.kg}kg</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                무게를 올릴 때는 5~10회×3세트 기준으로 상체 {loadIncreaseText('weak', 'upper')}·하체 {loadIncreaseText('weak', 'lower')}(훈련이 부족한 경우),
                상체 {loadIncreaseText('strong', 'upper')}·하체 {loadIncreaseText('strong', 'lower')}(잘 훈련된 경우)씩 늘리고, 목표 반복 횟수는 유지합니다.
                추정 1RM은 공식 추정값이라 실제 최대 시도와 다를 수 있습니다.
              </p>
            </UnifiedReportSection>
          )}

          {mode === 'vbt' && (
            <UnifiedReportSection title="속도 구간별 훈련 목적" subtitle="평균속도 기준">
              <div className="space-y-1.5">
                {VBT_ZONE_PURPOSE.map((z, i) => {
                  const active = measuredZone && measuredZone.label === z.label;
                  const range = `${z.min}${z.max === Infinity ? '+' : `~${z.max}`} m/s`;
                  return (
                    <div key={i} className={`rounded-xl border p-2.5 ${active ? 'bg-amber-500/10 border-amber-500/40' : 'bg-slate-100/45 dark:bg-slate-800/45 border-slate-300 dark:border-slate-700'}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[11px] font-black ${active ? 'text-amber-700 dark:text-amber-300' : 'text-slate-700 dark:text-slate-200'}`}>{z.label}</span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{range}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-300">{z.purpose}</p>
                    </div>
                  );
                })}
              </div>
            </UnifiedReportSection>
          )}

          {/* 신뢰도·정밀도 */}
          <UnifiedReportSection title="측정 신뢰도">
            <div className="flex items-center justify-between rounded-xl bg-slate-100/60 dark:bg-slate-800/60 p-3">
              <span className="text-[12px] text-slate-600 dark:text-slate-300">측정 신뢰도</span>
              <span className={`font-mono font-black text-lg ${tone}`}>{confPct != null ? `${confPct}%` : '—'}</span>
            </div>
            {(precision.measuredAvgFps || report.source === 'upload') && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-slate-100/40 dark:bg-slate-800/40 p-2">
                  <p className="text-slate-500">분석 프레임</p>
                  <p className="font-mono font-bold text-slate-700 dark:text-slate-200">{fmt(precision.analyzedFrames)}</p>
                </div>
                <div className="rounded-lg bg-slate-100/40 dark:bg-slate-800/40 p-2">
                  <p className="text-slate-500">실측 평균 fps</p>
                  <p className="font-mono font-bold text-slate-700 dark:text-slate-200">{fmt(precision.measuredAvgFps)}</p>
                </div>
              </div>
            )}
            {(report.cogGap?.available || report.barTilt || report.crossValidation?.totalFrames > 0) && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                {report.cogGap?.available && (
                  <div className="rounded-lg bg-fuchsia-500/10 border border-fuchsia-500/30 p-2">
                    <p className="text-fuchsia-700 dark:text-fuchsia-300">바-무게중심 이격</p>
                    <p className="font-mono font-bold text-fuchsia-100">
                      {report.cogGap.medianCm != null ? `${report.cogGap.medianCm}cm` : fmt(report.cogGap.medianRatio)}
                      {report.cogGap.maxCm != null && <span className="text-[9px] text-fuchsia-700 dark:text-fuchsia-300/70"> · 최대 {report.cogGap.maxCm}cm</span>}
                    </p>
                  </div>
                )}
                {report.barTilt && (
                  <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-2">
                    <p className="text-amber-700 dark:text-amber-300">바 기울기(참고)</p>
                    <p className="font-mono font-bold text-amber-900 dark:text-amber-100">
                      평균 {report.barTilt.meanAbsDeg}°
                      <span className="text-[9px] text-amber-700 dark:text-amber-300/70"> · 최대 {report.barTilt.maxAbsDeg}°</span>
                    </p>
                  </div>
                )}
                {report.crossValidation?.totalFrames > 0 && (
                  <div className="rounded-lg bg-cyan-500/10 border border-cyan-500/30 p-2">
                    <p className="text-cyan-700 dark:text-cyan-300">교차검증(신호 일치)</p>
                    <p className="font-mono font-bold text-cyan-100">
                      {report.crossValidation.avgAgreement != null ? `${Math.round(report.crossValidation.avgAgreement * 100)}%` : '—'}
                      {report.crossValidation.assistRatio > 0 && (
                        <span className="text-[9px] text-cyan-700 dark:text-cyan-300/70"> · 보완 {Math.round(report.crossValidation.assistRatio * 100)}%</span>
                      )}
                    </p>
                  </div>
                )}
              </div>
            )}
          </UnifiedReportSection>

          {changeSummary && <ChangeSummaryPanel summary={changeSummary} />}
          <VideoCompareUpload currentVideoUrl={currentVideoUrl} title="전/후 영상 비교" />

          {/* 주의(정직성) */}
          {interp.cautions.length > 0 && (
            <UnifiedReportSection title="참고·주의">
              <ul className="space-y-1.5">
                {interp.cautions.map((c, i) => (
                  <li key={i} className="flex gap-2 text-[11px] text-amber-700 dark:text-amber-300/90">
                    <span>⚠</span><span className="leading-snug">{c}</span>
                  </li>
                ))}
              </ul>
            </UnifiedReportSection>
          )}

          <p className="mt-4 text-center text-[10px] text-slate-600">
            ※ 카메라 한 대 추정은 전용 엔코더·포스플레이트보다 정밀하지 않으며, 동일 조건의 추세 파악에 적합합니다.
          </p>
        </UnifiedReportPage>
    </UnifiedReportCanvas>
  );
}
