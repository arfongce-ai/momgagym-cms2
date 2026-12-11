import { normalizeSex } from '../core/cardioTest';
import { PAPS_GRADE_WORD, papsGradeOf, papsNormText } from '../core/papsNorms';
import { useEffect, useMemo, useState } from 'react';
import ReportActions from '../../components/report/ReportActions';
import { buildSummaryData } from '../core/unifiedReport';
import { computeJumpScore } from '../core/scoring';
import {
  UnifiedEmptyState,
  UnifiedReportCanvas,
  UnifiedReportHeader,
  UnifiedReportPage,
  UnifiedReportSection,
} from '../../components/report/UnifiedReportPrimitives';
import { buildProblemFocus } from '../core/crossMeasureContext';
import ProblemFocusPanel from './ProblemFocusPanel.jsx';
import PatternInsightPanel from './PatternInsightPanel.jsx';
import MomiAutoNote from '../../components/report/MomiAutoNote.jsx';
import MomiInsightPanel from '../../components/report/MomiInsightPanel.jsx';
import { aiStore } from '../../demoData';
import { estimateVerticalPowers, EUR_NORMS, BOSCO_GROUP_NORMS } from '../core/jumpPower';
import { COM_REASON_KO } from '../core/comTakeoff';
import { JUMP_SUBTYPES, LEG_LABEL, resolveJumpSubType } from '../core/jumpTypes';
// [SLJ 좌우 비대칭 2026-08-11] 순수 계산은 core/jumpBiomechanics.js에 —
// 여기(리포트 화면)는 aiStore에서 회원의 다른 리포트를 가져와 넘기기만 한다.
import { findSljAsymmetry, findHopAsymmetry } from '../core/jumpBiomechanics';
// [무릎·고관절 각도 그래프 2026-08-18]
import JumpAngleTimelineChart from '../../components/report/JumpAngleTimelineChart.jsx';
import JumpReplayGraph from '../../components/report/JumpReplayGraph.jsx';
import TrendChart from '../../components/report/TrendChart';
import { computeChangeRow, summarizeChanges, reportDateOnly } from '../core/measurementComparison';
import ChangeSummaryPanel from '../../components/report/ChangeSummaryPanel.jsx';
import VideoCompareUpload from '../../components/report/VideoCompareUpload.jsx';
// [측정 결과시트 공용화 2026-11-15] 점수 막대·먼저 볼 것·항목별 눈금(extractKeyMetrics 단일 소스)
import QuickResultSheet from '../../components/report/QuickResultSheet.jsx';

const rangeCenter = (r) => (r.good[0] + r.good[1]) / 2;

// [전/후 변화 요약 2026-08-31] 같은 세부 종류(CMJ/SJ/DJ/SLJ/RSI, SLJ는 같은 다리까지)의
// 직전 점프 측정 대비 핵심 지표 변화. previousReport는 호출 쪽(JumpAnalysisHub.jsx/
// Report.jsx)에서 이미 같은 종류로 걸러서 넘겨준다.
function buildJumpChangeSummary(report, biomech, previousReport, isRsi, isHorizontal) {
  if (!previousReport) return null;
  const pb = previousReport.biomech || {};
  const rows = [
    // [제자리멀리뛰기 추가 2026-09-16] SBJ(horizontal)는 heightCm이 아니라
    // distanceCm이 핵심 지표 — 비교 지표만 바꾸고 나머지(착지 각도 등)는 동일.
    isHorizontal
      ? computeChangeRow('이동 거리', previousReport.distanceCm, report.distanceCm, 'cm', 'higherBetter')
      : computeChangeRow('점프 높이', previousReport.heightCm, report.heightCm, 'cm', 'higherBetter'),
    computeChangeRow('상체 기울기 변화', pb.trunkLeanChange, biomech.trunkLeanChange, '°', 'lowerBetter'),
    computeChangeRow('골반 불균형', pb.pelvicImbalance, biomech.pelvicImbalance, '%', 'lowerBetter'),
    computeChangeRow('신전 궤적 정렬도', pb.extensionAlignment?.alignmentScore, biomech.extensionAlignment?.alignmentScore, '점', 'higherBetter'),
    computeChangeRow('착지 대칭', pb.footLandingSymmetry?.symmetryPct, biomech.footLandingSymmetry?.symmetryPct, '%', 'higherBetter'),
  ];
  if (isRsi) rows.push(computeChangeRow('RSI(반응탄성지수)', previousReport.rsi?.rsi, report.rsi?.rsi, '', 'higherBetter'));
  return summarizeChanges(rows, reportDateOnly(previousReport));
}

const RANGE = {
  trunk: { good: [0, 12], warn: [0, 20], unit: '°' },
  pelvis: { good: [0, 4], warn: [0, 7], unit: '%' },
  align: { good: [80, 100], warn: [60, 100], unit: '점' },
  // [SLJ 좌우 비대칭 2026-08-11] LSI(Limb Symmetry Index) — 스포츠의학에서
  // 흔히 쓰는 기준(예: ACL 재활 복귀 판정)을 그대로 따름: 90% 이상 정상,
  // 80~90% 주의, 80% 미만 개선 필요.
  lsi: { good: [90, 100], warn: [80, 100], unit: '%' },
  // [제자리멀리뛰기 추가 2026-09-16] 제자리멀리뛰기(SBJ) 등급 기준(cm) — 아직
  // 실측 데이터·확정 기준이 없어 일반 성인 참고치로 잠정 설정. 실사용 데이터가
  // 쌓이면(또는 대표님이 기준을 정하면) 여기 한 곳만 조정하면 된다.
};

function isRsiReport(report) {
  return report?.jumpType === 'reactive' || Boolean(report?.rsi);
}

// [제자리멀리뛰기 추가 2026-09-16] report.jumpType은 라이브/업로드 측정
// 컴포넌트가 그대로 채워 넘기는 필드('power'|'reactive'|'horizontal') —
// isRsiReport와 동일한 패턴.
function isHorizontalReport(report) {
  return report?.jumpType === 'horizontal';
}

function formatDate(value) {
  return String(value || '').slice(0, 10) || '-';
}

function metric(value, suffix = '') {
  return value == null || Number.isNaN(Number(value)) ? '-' : `${value}${suffix}`;
}

function status(value, range) {
  if (value == null || Number.isNaN(Number(value))) return { text: '미측정', color: 'text-slate-500 dark:text-slate-400', bar: 'bg-slate-300 dark:bg-slate-600' };
  if (value >= range.good[0] && value <= range.good[1]) return { text: '정상', color: 'text-emerald-700 dark:text-emerald-300', bar: 'bg-emerald-400' };
  if (value >= range.warn[0] && value <= range.warn[1]) return { text: '주의', color: 'text-amber-700 dark:text-amber-300', bar: 'bg-amber-400' };
  return { text: '개선 필요', color: 'text-red-700 dark:text-red-300', bar: 'bg-red-400' };
}

function scoreReport(report) { return computeJumpScore(report); }

function normalizeBiomech(report) {
  const biomech = report?.biomech || {};
  return {
    view: biomech.view || report?.videoMetrics?.detectedView || 'unknown',
    landingKneeAngle: biomech.landingKneeAngle,
    // [무릎·고관절 각도 그래프 2026-08-18]
    landingHipAngle: biomech.landingHipAngle,
    trunkLeanChange: biomech.trunkLeanChange,
    pelvicImbalance: biomech.pelvicImbalance,
    extensionAlignment: biomech.extensionAlignment || {},
    footLandingSymmetry: biomech.footLandingSymmetry || {},
    timeline: Array.isArray(biomech.timeline) ? biomech.timeline : [],
  };
}

function JumpReportDashboardInner({ report, onClose, onComment, member, previousReport }) {
  const [message, setMessage] = useState('');
  const [comment, setComment] = useState(report?.trainerComment || '');
  const biomech = useMemo(() => normalizeBiomech(report), [report]);
  const score = useMemo(() => scoreReport(report), [report, biomech]);
  const isRsi = isRsiReport(report);
  // [제자리멀리뛰기 추가 2026-09-16]
  const isHorizontal = isHorizontalReport(report);
  // [전/후 변화 요약 2026-08-31] previousReport는 호출 쪽(JumpAnalysisHub.jsx의
  // 라이브 흐름, Report.jsx의 이력 뷰어)에서 이미 같은 세부 종류(jumpSubType,
  // SLJ는 leg까지)로 걸러서 넘겨준다 — 여기서는 지표만 비교하면 된다.
  const changeSummary = useMemo(
    () => buildJumpChangeSummary(report, biomech, previousReport, isRsi, isHorizontal),
    [report, biomech, previousReport, isRsi, isHorizontal],
  );
  // [전/후 변화 요약 2026-08-31] 영상은 저장하지 않는 정책 그대로 유지 —
  // 라이브 측정 직후라면 report.videoBlob(메모리 전용, Firestore 저장 X)을
  // "현재" 영상으로 바로 쓰고, "이전" 영상은 트레이너가 그 자리에서 업로드.
  const [currentVideoUrl, setCurrentVideoUrl] = useState(null);
  useEffect(() => {
    if (!report?.videoBlob) { setCurrentVideoUrl(null); return undefined; }
    const url = URL.createObjectURL(report.videoBlob);
    setCurrentVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [report?.videoBlob]);
  // [2026-08-10] 세부 종류(CMJ/SJ/DJ/SLJ/RSI) — isRsi는 엔진(파워/반응) 선택에만
  // 계속 쓰고(PowerSection/RsiSection 어느 걸 렌더할지는 그대로), 화면에 보이는
  // 이름표(reportName/reportCode/saveName)만 이 세분화된 라벨로 바꾼다.
  const jumpSubType = resolveJumpSubType(report);
  const subMeta = JUMP_SUBTYPES[jumpSubType];
  const resolvedMember = member || report?.member || null;
  const memberName = resolvedMember?.name || '가상회원';
  const date = formatDate(report?.createdAt || report?.measuredAt);
  // [SLJ 좌우 비대칭 2026-08-11, 한발멀리뛰기 추가로 일반화 2026-09-16]
  // 어느 다리를 쟀는지 리포트 이름에 바로 보이게 — SLJ뿐 아니라 singleLeg인
  // 종류(한발멀리뛰기 정면/안쪽/바깥쪽) 전부 해당.
  const legLabel = subMeta.singleLeg && report?.leg ? LEG_LABEL[report.leg] : null;
  const reportName = `${subMeta.label} 평가표${legLabel ? ` · ${legLabel}` : ''}`;
  const reportCode = `${subMeta.code} JUMP`;
  const viewLabel = biomech.view === 'side' ? '측면' : biomech.view === 'back' || biomech.view === 'front' ? '정면' : '미확인';
  const saveName = `${memberName}_${subMeta.code}`;
  const problemFocus = useMemo(() => report?.problem_focus || buildProblemFocus('jump', report), [report]);

  // [SLJ 좌우 비대칭 2026-08-11] 이 회원의 반대쪽 다리 SLJ 최신 기록을 찾아
  // 비교한다. 가상회원(isVirtual)은 실제 저장된 회원 문서가 아니라 이력
  // 조회가 의미 없으므로 건너뛴다. aiStore.ensureGaitReports는 회원별
  // 지연로딩 + 캐시라 이 화면을 여러 번 여닫아도 매번 새로 안 읽는다.
  const [asymmetry, setAsymmetry] = useState(null);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (jumpSubType !== 'slj' || !report?.leg || report?.heightCm == null
        || !resolvedMember?.id || resolvedMember?.isVirtual) {
        setAsymmetry(null);
        return;
      }
      try {
        const reports = await aiStore.ensureGaitReports(resolvedMember.id);
        if (cancelled) return;
        setAsymmetry(findSljAsymmetry({ reports, currentReport: report }));
      } catch (e) {
        if (!cancelled) setAsymmetry(null);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [jumpSubType, report?.id, report?.leg, report?.heightCm, resolvedMember?.id, resolvedMember?.isVirtual]);

  // [한발멀리뛰기 추가 2026-09-16] 위 SLJ 블록과 동일한 패턴 — 다만 비교
  // 지표가 heightCm이 아니라 distanceCm이고, 같은 "방향"(정면/안쪽/바깥쪽)
  // 끼리만 비교해야 의미가 있어(findHopAsymmetry가 subType까지 맞춰 찾음)
  // SLJ 블록을 그대로 재사용하지 않고 별도로 둔다.
  const [hopAsymmetry, setHopAsymmetry] = useState(null);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      const isHopSubType = subMeta.singleLeg && subMeta.engine === 'horizontal';
      if (!isHopSubType || !report?.leg || report?.distanceCm == null
        || !resolvedMember?.id || resolvedMember?.isVirtual) {
        setHopAsymmetry(null);
        return;
      }
      try {
        const reports = await aiStore.ensureGaitReports(resolvedMember.id);
        if (cancelled) return;
        setHopAsymmetry(findHopAsymmetry({ reports, currentReport: report, subType: jumpSubType }));
      } catch (e) {
        if (!cancelled) setHopAsymmetry(null);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [jumpSubType, report?.id, report?.leg, report?.distanceCm, resolvedMember?.id, resolvedMember?.isVirtual]);

  // [2026-12-02] onComment 를 넘기는 곳이 없어 코멘트 칸 자체가 안 보였다. 없으면 gait_reports 에 직접 저장한다.
  const canSaveComment = Boolean(onComment || (report?.id && resolvedMember?.id));
  const saveComment = async () => {
    try {
      if (onComment) await onComment(comment);
      else await aiStore.updateGaitReport(resolvedMember.id, report.id, { trainerComment: comment });
      setMessage('코멘트를 저장했습니다.');
    } catch (e) {
      setMessage(e?.message || '코멘트를 저장하지 못했습니다.');
    }
    setTimeout(() => setMessage(''), 1600);
  };

  if (!report) {
    return <UnifiedEmptyState onClose={onClose}>리포트 데이터가 없습니다.</UnifiedEmptyState>;
  }

  return (
    <UnifiedReportCanvas className="flex flex-col items-center gap-3 font-sans">
      <div className="w-full max-w-[794px] flex items-center justify-between">
        <button onClick={onClose} className="text-slate-600 dark:text-slate-300 font-bold text-sm">← 닫기</button>
        {message && <span className="text-xs text-emerald-700 dark:text-emerald-400">{message}</span>}
      </div>

      <div id="jump-report-sheet" className="w-full flex flex-col items-center gap-4">
        <ReportPage>
          <ReportHeader
            code={reportCode}
            type={isRsi ? 'RSI' : isHorizontal ? 'DISTANCE' : 'POWER'}
            title={memberName}
            subtitle={`${date} · ${reportName}`}
            score={score}
            invalid={report.valid === false}
            member={resolvedMember}
          />
          <QuickResultSheet report={report} reportType="jump" score={score} previousReport={previousReport} />

          <ProblemFocusPanel focus={problemFocus} context={report.cross_measure_context} />
<PatternInsightPanel measure="jump" report={report} />
          {/* [Axis3 확장 2026-08-08] MomiAutoNote — PostureReport.jsx와 동일 패턴.
              gait_reports 컬렉션을 gait와 공유하므로 updateGaitReport를 그대로 쓴다. */}
          <MomiAutoNote kind="jump" report={report} member={resolvedMember}
            onSaved={(patch) => aiStore.updateGaitReport(resolvedMember?.id, report.id, patch)} />
          {/* [Axis4 확장 2026-08-08] MomiAutoNote와 별개로, 필요하면 트레이너가
              직접 물어보고 후속 질문까지 이어갈 수 있는 대화창. */}
          <MomiInsightPanel kind="jump" report={report} member={resolvedMember} />

          {/* [2026-11-16] 이상 데이터도 기록으로 남기므로, 무효여도 저장된 숫자를 숨기지 않고 안내만 위에 붙인다. */}
          {report.valid === false && <InvalidBlock report={report} />}
          {(
            <>
              <Section title="① 성능 및 파워" subtitle={isHorizontal ? '수평 이동거리 기반 · 핵심 지표' : '비행시간 기반 · 핵심 지표'}>
                {/* [제자리멀리뛰기 추가 2026-09-16] SBJ는 수직 점프와 달리
                    도약속도/최대파워를 계산하지 않는다(항상 null) — 그 칸 대신
                    이동거리 카드만 보여준다. */}
                {isHorizontal ? (
                  <div className="grid grid-cols-2 gap-2">
                    <StatCard label="이동 거리" value={metric(report.distanceCm)} unit="cm" />
                    <StatCard label="체공 시간" value={metric(report.flightTimeMs)} unit="ms" />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <StatCard label="점프 높이" value={metric(report.heightCm)} unit="cm" />
                    <StatCard label="체공 시간" value={metric(report.flightTimeMs)} unit="ms" />
                    <StatCard label="도약 속도" value={metric(report.takeoffVelocity)} unit="m/s" />
                    <StatCard label="최대 파워" value={metric(report.peakPower)} unit="W" />
                  </div>
                )}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <SmallInfo label="측정 방향" value={`${viewLabel} 촬영`} />
                  <SmallInfo label="신체 정보" value={`${metric(report.calibHeightCm, 'cm')} · ${metric(report.bodyWeight, 'kg')}`} />
                </div>
                {report.crossCheck?.heightCrossCm != null && (
                  <Notice
                    tone={report.crossCheck.agree ? 'good' : 'bad'}
                    text={`교차검증 ${report.crossCheck.heightCrossCm}cm · ${report.crossCheck.agree ? '일치' : '불일치'} (${report.crossCheck.deltaPct}%)`}
                  />
                )}
              </Section>

              {jumpSubType === 'slj' && <AsymmetrySection asymmetry={asymmetry} report={report} />}
              {/* [한발멀리뛰기 추가 2026-09-16] SLJ와 동일한 컴포넌트 재사용 — 이
                  컴포넌트는 report.leg/createdAt만 읽고 asymmetry.leftValue·
                  rightValue(이미 distanceCm 기준으로 계산됨)를 그대로 보여주므로
                  손댈 필요 없다. */}
              {subMeta.singleLeg && subMeta.engine === 'horizontal' && (
                <AsymmetrySection asymmetry={hopAsymmetry} report={report} subTypeCode={subMeta.code} />
              )}

              {isHorizontal && jumpSubType === 'sbj' && <PapsLongJumpGrade report={report} member={resolvedMember} />}
              {isRsi ? <RsiSection report={report} /> : isHorizontal ? <DistanceSection report={report} subMeta={subMeta} /> : report.jumpSubType === 'bosco' ? <BoscoSection report={report} /> : <PowerSection report={report} />}
            </>
          )}
        </ReportPage>

        <ReportPage interpretationSummary={buildSummaryData(report, { reportType: 'jump' })}>
          <ReportHeader
            code={reportCode}
            type={isRsi ? 'RSI' : isHorizontal ? 'DISTANCE' : 'POWER'}
            title={memberName}
            subtitle={`${date} · 자세/대칭/해석`}
            score={score}
            invalid={report.valid === false}
            compact
            member={resolvedMember}
          />

          <Section title="② 자세 및 기술" subtitle={viewLabel === '측면' ? '측면뷰 · 활성' : '측면뷰 권장'}>
            <div className="space-y-4">
              <BarMetric label="상체 기울기 변화" value={biomech.trunkLeanChange} range={RANGE.trunk} max={35} />
              <BarMetric label="신전 궤적 정렬도" value={biomech.extensionAlignment?.alignmentScore} range={RANGE.align} max={100} />
            </div>
            {/* [무릎·고관절 각도 그래프 2026-08-18] 고관절 각도는 아직 검증된
                정상범위 근거가 없어(무릎처럼 good/warn 임계를 함부로 정하지
                않음 — 측정 정직성) 등급 배지 없이 값만 참고용으로 보여준다. */}
            {/* [2026-10] 착지 무릎 각도: 검증된 정상범위(절단값)가 없어 등급 없이 값만 보여준다.
                근거: Krosshaug 2016(AJSM) — 최대 무릎 굴곡이 작을수록 위험이 높았지만 개인 선별 기준으로는 쓸 수 없음. */}
            {biomech.landingKneeAngle != null && (
              <div className="mt-3">
                <SmallInfo label="착지 무릎 각도 (참고 · 작을수록 깊이 굽힘)" value={`${biomech.landingKneeAngle}°`} />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">정상범위 기준이 없어 등급을 매기지 않습니다. 회차별 변화로 참고하세요.</p>
              </div>
            )}
            {biomech.landingHipAngle != null && (
              <div className="mt-3">
                <SmallInfo label="착지 고관절 각도 (참고)" value={`${biomech.landingHipAngle}°`} />
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              자세와 각도 지표는 측면 촬영에서 가장 정확합니다. 정면 촬영은 점프 높이와 좌우 대칭성 확인에 더 적합합니다.
            </p>
            {/* [무릎·고관절 각도 그래프 2026-08-18] 이번 점프(준비→도약→착지) 동안
                무릎·고관절 각도가 어떻게 변했는지 시간축 그래프로. */}
            {biomech.timeline.length > 1 && (
              <div className="mt-4">
                <JumpAngleTimelineChart timeline={biomech.timeline} />
              </div>
            )}
            {/* [점프 리플레이 그래프 2026-08-20] videoBlob이 있으면(라이브 측정)
                녹화 영상 재생과 동기화된 무게중심 높이 곡선을, 없으면(고속영상
                업로드 흐름) 정적 곡선만 보여준다 — 컴포넌트 안에서 자동 분기. */}
            {biomech.timeline.length > 1 && (
              <div className="mt-4">
                <JumpReplayGraph videoBlob={report.videoBlob || null} timeline={biomech.timeline} />
              </div>
            )}
          </Section>

          <Section title="③ 대칭성 및 안정성" subtitle="정면뷰 권장 · 착지 대칭">
            <div className="space-y-4">
              <BarMetric label="골반 불균형" value={biomech.pelvicImbalance} range={RANGE.pelvis} max={12} lowerIsBetter />
              {/* [2026-10] 착지 대칭은 두 발 착지 위치 차이 기반 자체 점수라 검증된 기준이 없어 등급 없이 값만 표시 */}
              <SmallInfo label="착지 대칭 (참고)" value={biomech.footLandingSymmetry?.symmetryPct != null ? `${biomech.footLandingSymmetry.symmetryPct}%` : '—'} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <SmallInfo label="좌우 차이" value={metric(biomech.footLandingSymmetry?.lateralDiffPct, '%')} />
              <SmallInfo label="앞뒤 차이" value={metric(biomech.footLandingSymmetry?.anteroposteriorDiffPct, '%')} />
            </div>
            {Number(biomech.footLandingSymmetry?.primaryDiffPct) >= 25 && (
              <p className="mt-2 text-[11px] leading-snug text-amber-700 dark:text-amber-300" data-testid="landing-diff-warn">
                두 발 착지 위치 차이가 비정상적으로 큽니다(몸 길이의 25% 이상). 실제 착지 차이보다 촬영 방향이나 전신 인식 문제일 수 있어, 참고만 하고 정면에서 전신이 보이게 다시 찍어 확인해 주세요.
              </p>
            )}
          </Section>

          <Section title="④ 평가 요약" subtitle={isRsi ? '반응 탄성 중심' : isHorizontal ? '수평 도약력 중심' : '파워 생산 중심'}>
            <SummaryNotes isRsi={isRsi} isHorizontal={isHorizontal} isSingleLegHorizontal={isHorizontal && subMeta.singleLeg} report={report} biomech={biomech} />
          </Section>

          {changeSummary && (
            <div className="mt-4">
              <ChangeSummaryPanel summary={changeSummary} />
            </div>
          )}
          <div className="mt-4">
            <VideoCompareUpload currentVideoUrl={currentVideoUrl} title="전/후 영상 비교" />
          </div>

          <Section title="영상 분석의 한계">
            <ul className="list-disc pl-4 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 space-y-1">
              <li>좌우 체중 분산은 카메라 영상만으로 직접 측정하지 않습니다. 정확한 하중 분산은 지면반력판이 필요합니다.</li>
              <li>정면 촬영은 점프 높이와 좌우 대칭 분석에 적합하고, 측면 촬영은 자세 각도 분석에 적합합니다.</li>
              <li>모든 값은 같은 방식으로 반복 측정했을 때 상대 비교와 추세 관찰에 가장 의미가 있습니다.</li>
            </ul>
          </Section>

          {canSaveComment && (
            <Section title="트레이너 코멘트">
              <textarea
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                className="w-full h-20 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 resize-none focus:outline-none focus:border-amber-400"
                placeholder="회원에게 전달할 코멘트를 입력하세요."
              />
              <button onClick={saveComment} className="mt-2 rounded-lg bg-slate-200 dark:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-900 dark:text-white">
                코멘트 저장
              </button>
            </Section>
          )}
        </ReportPage>
      </div>

      <div className="w-full max-w-[794px] sticky bottom-0 bg-slate-50 dark:bg-slate-950 pt-2 pb-[max(8px,env(safe-area-inset-bottom))]">
        <ReportActions
          reportNodeId="jump-report-sheet"
          videoBlob={report.videoBlob || null}
          baseName={saveName}
          videoName={isHorizontal ? { id: 'broadjump', test: 'broadjump' } : { id: 'jump', test: 'jump', sub: jumpSubType }}
          onMessage={setMessage}
          simpleSummary={buildSummaryData(report, { reportType: 'jump' })}
          simpleMember={member}
        />
      </div>
    </UnifiedReportCanvas>
  );
}

function ReportPage({ children, interpretationSummary = null }) {
  return (
    <UnifiedReportPage className="mx-auto overflow-hidden" interpretationSummary={interpretationSummary} interpretationType="jump">
      {children}
    </UnifiedReportPage>
  );
}

function ReportHeader({ code, type, title, subtitle, score, invalid, compact = false, member }) {
  return (
    <UnifiedReportHeader
      eyebrow={code}
      badge={type}
      title={title}
      subtitle={subtitle}
      score={invalid ? null : score}
      status={invalid ? 'risk' : undefined}
      compact={compact}
      member={member}
    />
  );
}

function Section({ title, subtitle, children }) {
  return (
    <UnifiedReportSection title={title} subtitle={subtitle} className="mb-5">
      {children}
    </UnifiedReportSection>
  );
}

function StatCard({ label, value, unit, range }) {
  const numeric = Number(value);
  const st = range ? status(Number.isFinite(numeric) ? numeric : null, range) : null;
  const valueText = String(value ?? '-');
  const valueSize = valueText.length >= 5 ? 'text-[1.25rem]' : valueText.length >= 4 ? 'text-[1.45rem]' : 'text-[1.75rem]';
  return (
    <div className="min-w-0 rounded-xl bg-slate-100 dark:bg-slate-800 px-2.5 py-3 text-center">
      <p className="min-h-[2rem] break-keep text-[10px] font-bold leading-tight text-slate-500 sm:text-[11px]">{label}</p>
      <p className={`mt-2 break-all font-mono ${valueSize} font-black leading-none tracking-normal tabular-nums ${st?.color || 'text-slate-800 dark:text-slate-100'}`}>{valueText}</p>
      <p className="mt-1 text-[11px] font-bold leading-tight text-slate-500">{unit}</p>
      {st && <p className={`mt-1 text-[10px] font-black ${st.color}`}>{st.text}</p>}
    </div>
  );
}

function SmallInfo({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-3 py-2">
      <p className="text-[10px] font-bold text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-black text-slate-800 dark:text-slate-100">{value}</p>
    </div>
  );
}

function Notice({ tone, text }) {
  const cls = tone === 'good' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-red-700 dark:text-red-300';
  return <div className={`mt-3 rounded-lg px-3 py-2 text-xs font-black ${cls}`}>{text}</div>;
}

// [SLJ 좌우 비대칭 2026-08-11] 반대쪽 다리 최신 기록과의 LSI 비교. 아직
// 반대쪽을 안 쟀으면(asymmetry === null) 비교 대신 "반대쪽도 재면 비교가
// 뜬다"는 안내만 보여준다 — 데이터가 없다고 섹션 자체를 숨기면 트레이너가
// "이 기능이 있는지"조차 모를 수 있어서, 항상 보여주되 상태에 맞게 안내한다.
// [한발멀리뛰기 추가 2026-09-16] subTypeCode: 안내 문구에 쓸 종류 코드
// (SLJ 호출부는 안 넘겨서 기존 기본값 'SLJ' 그대로, 한발멀리뛰기 호출부는
// subMeta.code를 넘겨 정확한 코드를 안내한다).
function AsymmetrySection({ asymmetry, report, subTypeCode = 'SLJ' }) {
  const thisLeg = report?.leg;
  const thisLabel = LEG_LABEL[thisLeg] || '이번';
  if (!asymmetry) {
    return (
      <Section title="③ 좌우 비대칭 비교" subtitle="LSI · 반대쪽 다리와 비교">
        <div className="rounded-xl bg-slate-100/60 dark:bg-slate-800/60 p-4 text-center">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {LEG_LABEL[thisLeg === 'left' ? 'right' : 'left']} 기록이 아직 없어요.
          </p>
          <p className="mt-1 text-[11px] text-slate-500">반대쪽 다리도 {subTypeCode}로 측정하면 좌우 비대칭(LSI)이 여기 표시됩니다.</p>
        </div>
      </Section>
    );
  }
  const st = status(asymmetry.lsiPct, RANGE.lsi);
  const weakerLabel = LEG_LABEL[asymmetry.weakerSide];
  return (
    <Section title="③ 좌우 비대칭 비교" subtitle={`LSI · ${formatDate(asymmetry.otherReportDate)} 반대쪽 기록과 비교`}>
      <div className="grid grid-cols-3 gap-2">
        <StatCard label={LEG_LABEL.left} value={metric(asymmetry.leftValue)} unit="cm" />
        <StatCard label={LEG_LABEL.right} value={metric(asymmetry.rightValue)} unit="cm" />
        <StatCard label="대칭지수(LSI)" value={metric(asymmetry.lsiPct)} unit="%" range={RANGE.lsi} />
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
        LSI(대칭지수)는 약한 쪽 ÷ 강한 쪽 × 100으로, 100%면 완전 대칭입니다. 통상 90% 이상을 정상 범위로 봅니다.
        {' '}현재 <b className="text-slate-700 dark:text-slate-200">{weakerLabel}</b>이(가) 상대적으로 약합니다
        {st.text === '개선 필요' ? ' — 편측 강화 운동을 우선 고려하세요.' : '.'}
      </p>
      <p className="mt-1 text-[11px] text-slate-500">
        이번 {thisLabel} 측정({formatDate(report?.createdAt || report?.measuredAt)})과 반대쪽의 가장 최근 기록을 비교한 값입니다 — 같은 날 측정이 아닐 수 있습니다.
      </p>
    </Section>
  );
}

function PowerSection({ report }) {
  const relativePower = report.bodyWeight && report.peakPower ? (report.peakPower / report.bodyWeight).toFixed(1) : null;
  const heightRatio = report.calibHeightCm && report.heightCm ? ((report.heightCm / report.calibHeightCm) * 100).toFixed(1) : null;
  // [2026-11-24] 추정식별 참고 파워(Haff & Dumke 12장). 힘판 실측이 아니라 점프 높이·체중(·신장)으로 계산한 추정값.
  const est = estimateVerticalPowers({ heightCm: report.heightCm, massKg: report.bodyWeight, bodyHeightCm: report.calibHeightCm });
  const hasEst = est.sayerPeak != null || est.johnsonPeak != null;
  // [다회차 측정 2026-08-11] report.trials는 2회 이상 측정했을 때만 존재한다
  // (jumpBiomechanics.js combineJumpTrials — 1회만 하면 아예 안 붙임). 그래서
  // 이 블록은 예전에 1회만 측정해 저장된 리포트에는 자연스럽게 안 보인다.
  const trials = Array.isArray(report.trials) ? report.trials : null;
  return (
    <Section title="파워 점프 해석" subtitle="폭발적 힘 · 최고 파워">
      <div className="grid grid-cols-3 gap-2">
        <SmallInfo label="상대 파워" value={relativePower ? `${relativePower} W/kg` : '-'} />
        <SmallInfo label="신장 대비 점프" value={heightRatio ? `${heightRatio}%` : '-'} />
        <SmallInfo label="권장 촬영" value="정면" />
      </div>
      {hasEst && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <SmallInfo label="최대 파워(Sayer)" value={est.sayerPeak != null ? `${est.sayerPeak} W` : '-'} />
          <SmallInfo label="최대 파워(Johnson)" value={est.johnsonPeak != null ? `${est.johnsonPeak} W` : '-'} />
          <SmallInfo label="평균 파워(Johnson)" value={est.johnsonAverage != null ? `${est.johnsonAverage} W` : '-'} />
        </div>
      )}
      {hasEst && (
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          점프 높이와 체중(·신장)으로 계산한 참고 추정값이며, 힘판으로 잰 실측 파워가 아닙니다. 식마다 값이 달라 같은 식끼리만 비교하세요.
        </p>
      )}
      {report.jumpSubType === 'cmj' && report.comTakeoff && (
        <div className="mt-3 rounded-xl border border-violet-500/25 bg-white dark:bg-slate-900/55 p-3" data-testid="com-takeoff-block">
          <div className="flex items-center justify-between">
            <p className="text-xs font-black text-violet-700 dark:text-violet-300">도약 속도 교차 확인 · 참고</p>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${report.comTakeoff.confidence === 'ok' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/20 text-amber-800 dark:text-amber-200'}`}>
              {report.comTakeoff.confidence === 'ok' ? '두 방식 일치' : '신뢰 낮음'}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <SmallInfo label="영상 속도" value={`${report.comTakeoff.velocity} m/s`} />
            <SmallInfo label="체공시간 속도" value={`${report.comTakeoff.flightVelocity} m/s`} />
            <SmallInfo label="차이" value={`${report.comTakeoff.gapPct}%`} />
          </div>
          {(report.comTakeoff.reasons || []).map((r) => (
            <p key={r} className="mt-1 text-[11px] leading-snug text-amber-800 dark:text-amber-200">· {COM_REASON_KO[r] || r}</p>
          ))}
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            점프 높이의 기준은 체공 시간입니다. 영상 속도는 이륙 직전 골반 움직임으로 구한 참고값이며, 단일 폰 영상 연구에서 실제보다 약간 높게 나오는 경향이 보고되었습니다. 힘판 실측이 아닙니다.
          </p>
        </div>
      )}
      {report.eur != null ? (
        <div className="mt-3 rounded-xl border border-sky-500/25 bg-white dark:bg-slate-900/55 p-3" data-testid="eur-block">
          <p className="text-xs font-black text-sky-700 dark:text-sky-300">반동 활용 비율(EUR) · 참고</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            <SmallInfo label="EUR" value={`${report.eur}`} />
            <SmallInfo label="CMJ 높이" value={report.eurRef?.cmjHeightCm != null ? `${report.eurRef.cmjHeightCm} cm` : '-'} />
            <SmallInfo label="SJ 높이" value={report.eurRef?.sjHeightCm != null ? `${report.eurRef.sjHeightCm} cm` : '-'} />
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            같은 날 측정한 반동점프(CMJ) 높이 ÷ 스쿼트점프(SJ) 높이입니다. 교재 규준은 종목별 선수 집단(예: 비훈련자 남자 평균 {EUR_NORMS.find((n) => n.sport === '비훈련자')?.men?.mean})이라
            일반 회원은 등급 없이 같은 회원의 회차 변화로 보세요. 힘판 실측이 아니라 높이 비율입니다.
          </p>
        </div>
      ) : (report.jumpSubType === 'cmj' || report.jumpSubType === 'sj') ? (
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400" data-testid="eur-hint">
          같은 날 {report.jumpSubType === 'cmj' ? 'SJ(스쿼트점프)' : 'CMJ(반동점프)'}도 측정해 저장하면 반동 활용 비율(EUR)이 계산됩니다.
        </p>
      ) : null}
      <p className="mt-3 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
        파워 점프는 최고 점프 높이, 도약 속도, 최대 파워를 중심으로 폭발적인 힘 생산 능력을 평가합니다.
        정면 촬영에서는 좌우 착지 대칭과 점프 높이 추적이 더 안정적입니다.
      </p>
      {trials && trials.length > 1 && (
        <div className="mt-3 rounded-xl border border-amber-500/20 bg-white dark:bg-slate-900/55 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-black text-amber-700 dark:text-amber-300">회차별 기록 ({trials.length}회 평균)</p>
          </div>
          <div className={`grid gap-1 ${trials.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {trials.map((t, i) => (
              <div key={i} className="rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-2 py-2 text-center">
                <p className="text-[10px] font-bold text-slate-500">{i + 1}차</p>
                <p className="text-sm font-mono font-black text-slate-900 dark:text-slate-100">{metric(t.heightCm)}cm</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

// [연속점프 추가 2026-11-24] 60초 연속 반동점프(보스코 파워지구력). 폰 영상 체공시간 합계로 계산한 참고값이다.
function BoscoSection({ report }) {
  const b = report.bosco;
  if (!b) {
    return (
      <Section title="연속점프 60초" subtitle="파워지구력">
        <Notice tone="warn" text="연속점프 요약이 저장되지 않았습니다. 다시 측정해 주세요." />
      </Section>
    );
  }
  return (
    <Section title="연속점프 60초" subtitle="파워지구력 · 체중당 기계적 파워">
      <div className="grid grid-cols-3 gap-2" data-testid="bosco-main">
        <SmallInfo label="파워(60초)" value={b.powerWPerKg != null ? `${b.powerWPerKg} W/kg` : '-'} />
        <SmallInfo label="점프 수" value={`${b.jumps}회`} />
        <SmallInfo label="총 체공시간" value={`${b.flightTotalSec}초`} />
      </div>
      {!b.complete && (
        <p className="mt-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200" data-testid="bosco-incomplete">
          측정 시간이 60초에 못 미쳐(약 {b.elapsedSec}초) 60초 파워는 계산하지 않았습니다. 15초·30초 구간 값만 아래에 표시합니다.
        </p>
      )}
      {b.powerWPerKg != null && b.percentile != null && (
        <p className="mt-2 text-xs font-bold text-slate-700 dark:text-slate-200">
          교재 규준(Maud &amp; Foster 2005) {b.sexUsed === 'female' ? '여자' : '남자'} 기준 약 {b.percentile}백분위 구간 · 참고
        </p>
      )}
      {b.powerWPerKg != null && b.percentileBelow && (
        <p className="mt-2 text-xs font-bold text-slate-700 dark:text-slate-200">교재 규준의 5백분위 값보다 낮은 구간입니다 · 참고</p>
      )}
      {b.powerWPerKg != null && b.percentile == null && !b.percentileBelow && (
        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">회원 성별 정보가 없어 규준 비교는 표시하지 않았습니다.</p>
      )}
      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="w-full text-center text-xs" data-testid="bosco-intervals">
          <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            <tr><th className="py-1.5">구간</th><th>점프 수</th><th>총 체공(초)</th><th>파워(W/kg)</th></tr>
          </thead>
          <tbody>
            {(b.intervals || []).map((it) => (
              <tr key={it.sec} className="border-t border-slate-200 dark:border-slate-700">
                <td className="py-1.5 font-bold">{it.sec}초</td>
                <td>{it.jumps}</td>
                <td>{it.flightTotalSec}</td>
                <td>{it.powerWPerKg != null ? it.powerWPerKg : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
        <summary className="cursor-pointer font-bold">교재 집단 평균(표 12.8) 보기</summary>
        <ul className="mt-1 space-y-0.5">
          {BOSCO_GROUP_NORMS.map((g) => (
            <li key={g.group}>{g.group}: 파워 {g.power.mean}±{g.power.sd} W/kg{g.jumps ? ` · 60초 ${g.jumps.mean}±${g.jumps.sd}회` : ''}</li>
          ))}
        </ul>
      </details>
      <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        체공시간 합계로 계산한 교재 공식 값(g²·Tf·60 ÷ [4·n·(60−Tf)])입니다. 폰 영상으로 60초 연속 점프의 체공시간을 얼마나 정확히 재는지는 검증된 자료를 확인하지 못해 참고값으로만 보세요.
        규준은 선수·청소년 집단이라 일반 회원은 같은 회원의 회차 변화로 읽는 것이 좋습니다.
      </p>
    </Section>
  );
}

// [제자리멀리뛰기 추가 2026-09-16, 한발멀리뛰기 추가로 확장] PowerSection과
// 동일 패턴 — heightCm 대신 distanceCm(수평 이동거리)을 중심으로 해석 문구·
// 회차별 기록을 보여준다. subMeta를 넘기면(한발멀리뛰기 3종) 종류별 제목·
// 권장 촬영 방향·설명 문구를 그에 맞게 바꾼다 — 안 넘기면(SBJ) 기존 그대로.
function DistanceSection({ report, subMeta = null }) {
  const distanceRatio = report.calibHeightCm && report.distanceCm
    ? ((report.distanceCm / report.calibHeightCm) * 100).toFixed(1)
    : null;
  const trials = Array.isArray(report.trials) ? report.trials : null;
  const isSingleLeg = Boolean(subMeta?.singleLeg);
  const viewLabel = subMeta?.view === 'front' ? '정면' : '측면';
  const title = isSingleLeg ? `${subMeta.label} 해석` : '제자리멀리뛰기 해석';
  const hops = Number(subMeta?.hops) > 1 ? Number(subMeta.hops) : 0;
  const splits = Array.isArray(report.hopSplitsCm) && report.hopSplitsCm.length > 1 ? report.hopSplitsCm : null;
  const desc = hops
    ? `${subMeta.label}은 한쪽 다리로 ${hops}번 연속 도약해 출발선에서 마지막 착지까지의 총거리를 봅니다. 좌우 다리의 총거리 차이(LSI)로 재활 복귀·좌우 균형을 확인하고, 도약마다의 구간 거리로 후반 힘 유지력을 봅니다. 출발선부터 마지막 착지까지 화면에 모두 들어와야 정확합니다.`
    : isSingleLeg
    ? `한발멀리뛰기는 한쪽 다리로만 도약·착지해 하체의 좌우 개별 순발력과 착지 안정성을 평가합니다. ${viewLabel} 촬영에서 출발선과 착지 지점이 화면에 모두 들어와야 정확하게 측정됩니다.`
    : '제자리멀리뛰기는 출발선에서 착지 지점까지의 수평 이동거리로 하체의 순발력·폭발적 파워를 평가합니다. 측면 촬영에서 출발선과 착지 지점이 화면에 모두 들어와야 정확하게 측정됩니다.';
  return (
    <Section title={title} subtitle="수평 도약력 · 하체 파워">
      <div className="grid grid-cols-2 gap-2">
        <SmallInfo label="신장 대비 이동거리" value={distanceRatio ? `${distanceRatio}%` : '-'} />
        <SmallInfo label="권장 촬영" value={viewLabel} />
      </div>
      <p className="mt-3 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
        {desc}
      </p>
      {splits && (
        <div className="mt-3 rounded-xl border border-amber-500/20 bg-white dark:bg-slate-900/55 p-3">
          <p className="mb-2 text-xs font-black text-amber-700 dark:text-amber-300">도약별 구간 거리</p>
          <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${splits.length}, minmax(0, 1fr))` }}>
            {splits.map((d, i) => (
              <div key={i} className="rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-2 py-2 text-center">
                <p className="text-[10px] font-bold text-slate-500">{i + 1}번째</p>
                <p className="text-sm font-mono font-black text-slate-900 dark:text-slate-100">{metric(d)}cm</p>
              </div>
            ))}
          </div>
        </div>
      )}
      {trials && trials.length > 1 && (
        <div className="mt-3 rounded-xl border border-amber-500/20 bg-white dark:bg-slate-900/55 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-black text-amber-700 dark:text-amber-300">회차별 기록 ({trials.length}회 평균)</p>
          </div>
          <div className={`grid gap-1 ${trials.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {trials.map((t, i) => (
              <div key={i} className="rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-2 py-2 text-center">
                <p className="text-[10px] font-bold text-slate-500">{i + 1}차</p>
                <p className="text-sm font-mono font-black text-slate-900 dark:text-slate-100">{metric(t.distanceCm)}cm</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

function RsiSection({ report }) {
  const rsi = report.rsi || {};
  // [다회차 측정 2026-08-11] PowerSection과 동일 원칙 — 2회 이상일 때만.
  const trials = Array.isArray(report.trials) ? report.trials : null;
  return (
    <Section title="반응 탄성 (RSI)" subtitle="체공 ÷ 접지 · 무단위">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="RSI" value={metric(rsi.rsi)} unit={rsi.grade?.label || ''} />
        <StatCard label="접지 시간" value={metric(rsi.contactTimeMs)} unit="ms" />
        <StatCard label="후속 체공" value={metric(rsi.flightTimeMs)} unit="ms" />
        <StatCard label="평균 RSI" value={metric(rsi.rsiMean)} unit={`${rsi.cycles || 0}회`} />
      </div>
      {/* [DJ 박스높이 2026-08-11] 트레이너가 record 단계에서 직접 입력했을
          때만 표시(참고용 — 카메라 측정값이 아니므로 StatCard/점수엔 안 씀). */}
      {report.boxHeightCm != null && (
        <div className="mt-3">
          <SmallInfo label="박스 높이 (트레이너 입력)" value={`${report.boxHeightCm}cm`} />
        </div>
      )}
      {trials && trials.length > 1 && (
        <div className="mt-3 rounded-xl border border-amber-500/20 bg-white dark:bg-slate-900/55 p-3">
          <p className="mb-2 text-xs font-black text-amber-700 dark:text-amber-300">회차별 기록 ({trials.length}회 평균)</p>
          <div className={`grid gap-1 ${trials.length >= 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {trials.map((t, i) => (
              <div key={i} className="rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-2 py-2 text-center">
                <p className="text-[10px] font-bold text-slate-500">{i + 1}차</p>
                <p className="text-sm font-mono font-black text-slate-900 dark:text-slate-100">RSI {metric(t.rsi)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      {Array.isArray(rsi.perCycle) && rsi.perCycle.length > 0 && (
        <div className="mt-3 rounded-xl border border-emerald-500/20 bg-white dark:bg-slate-900/55 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-black text-emerald-700 dark:text-emerald-300">점프별 RSI 데이터</p>
            <p className="text-[10px] font-bold text-slate-500">{rsi.perCycle.length} cycles</p>
          </div>
          <div className="space-y-1">
            {rsi.perCycle.map((cycle, index) => (
              <div key={index} className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100/70 dark:bg-slate-800/70 px-2 py-2 text-center sm:grid-cols-5">
                <Mini label={`#${index + 1}`} value={metric(cycle.rsi)} />
                <Mini label="접지" value={metric(cycle.contactMs, 'ms')} />
                <Mini label="체공" value={metric(cycle.flightMs, 'ms')} />
                <Mini label="높이" value={metric(cycle.heightCm, 'cm')} />
                <Mini label="RSI(높이)" value={metric(cycle.rsiHeight)} />
              </div>
            ))}
          </div>
          {/* [지면반력 대체 지표 2026-08-18] 접지시간(GCT)은 힘(N) 자체가 아니라
              시간이지만, 카메라로 직접 잴 수 없는 지면반력 대신 사이클마다
              반발 효율이 어떻게 변하는지 보는 보조 지표로 그래프화한다. */}
          {rsi.perCycle.length > 1 && (
            <div className="mt-3">
              <TrendChart
                title="접지시간(GCT) — 사이클별"
                unit="ms"
                points={rsi.perCycle.map((c, i) => ({ date: `${i + 1}차`, value: c.contactMs }))
                  .filter((p) => p.value != null)}
                color="#38bdf8"
                width={320}
                height={140}
              />
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
        RSI는 체공시간을 접지시간으로 나눈 값입니다. 접지시간이 짧고 체공시간이 길수록 반응 탄성 효율이 높습니다.
        안정적인 평가를 위해 최소 3회 이상의 연속 점프를 기준으로 봅니다.
      </p>
    </Section>
  );
}

function Mini({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="break-keep text-[9px] font-bold leading-tight text-slate-500">{label}</p>
      <p className="break-all font-mono text-[11px] font-black leading-tight tracking-normal text-slate-800 dark:text-slate-100">{value}</p>
    </div>
  );
}

function BarMetric({ label, value, range, max, lowerIsBetter = false }) {
  const st = status(value, range);
  const pct = value == null ? 0 : Math.min(100, Math.max(0, (Number(value) / max) * 100));
  const display = value == null ? '-' : `${value}${range.unit}`;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-sm font-bold text-slate-600 dark:text-slate-300">{label}</span>
        <span className={`text-sm font-black ${st.color}`}>{display} · {lowerIsBetter && value != null ? (st.text === '정상' ? '낮음' : st.text) : st.text}</span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div className={`h-full rounded-full ${st.bar}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function SummaryNotes({ isRsi, isHorizontal, isSingleLegHorizontal = false, report, biomech }) {
  const notes = [];
  if (isRsi) {
    notes.push('RSI는 반응 속도와 탄성 사용 능력을 보는 지표입니다.');
    notes.push(`현재 RSI ${metric(report.rsi?.rsi)} · 접지 ${metric(report.rsi?.contactTimeMs, 'ms')} · 체공 ${metric(report.rsi?.flightTimeMs, 'ms')}`);
    notes.push('접지시간이 길게 나오면 발목-무릎-고관절의 빠른 반발 훈련을 우선 추천합니다.');
  } else if (isHorizontal) {
    // [제자리멀리뛰기 추가 2026-09-16, 한발멀리뛰기 추가로 문구 분기]
    notes.push(isSingleLegHorizontal
      ? '한발멀리뛰기는 한쪽 다리만의 수평 방향 순발력과 착지 안정성을 보는 지표입니다.'
      : '제자리멀리뛰기는 수평 방향 순발력과 하체 폭발적 파워를 보는 지표입니다.');
    notes.push(`현재 이동 거리 ${metric(report.distanceCm, 'cm')} · 체공 시간 ${metric(report.flightTimeMs, 'ms')}`);
    notes.push(isSingleLegHorizontal
      ? '좌우 다리 이동 거리 차이가 크면(비대칭 비교 참고) 편측 강화 운동을 우선 고려하세요.'
      : '이동 거리가 낮으면 하체 근력, 팔 스윙, 착지 시 무릎 완충 패턴을 함께 확인합니다.');
  } else {
    notes.push('파워 점프는 폭발적 힘과 도약 능력을 보는 지표입니다.');
    notes.push(`현재 점프 높이 ${metric(report.heightCm, 'cm')} · 최대 파워 ${metric(report.peakPower, 'W')}`);
    notes.push('점프 높이와 파워가 낮으면 하체 근력, 팔 스윙, 착지 후 재도약 패턴을 함께 확인합니다.');
  }
  if (biomech.footLandingSymmetry?.symmetryPct != null) {
    notes.push(`착지 대칭 ${biomech.footLandingSymmetry.symmetryPct}%로 좌우 착지 습관을 함께 확인합니다.`);
  }
  return (
    <ul className="list-disc pl-4 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400 space-y-1">
      {notes.map((note, index) => <li key={index}>{note}</li>)}
    </ul>
  );
}

function InvalidBlock({ report }) {
  const reason = report.reason === 'need_more_cycles'
    ? 'RSI는 최소 3회 이상의 연속 점프가 필요합니다.'
    : report.reason === 'no_jump'
      ? '점프 동작을 감지하지 못했습니다.'
      : '측정값이 불안정합니다. 아래 숫자는 참고용이며, 카메라 각도와 기준선을 확인해주세요.';
  return (
    <Section title="참고용 기록 · 확인 필요">
      <div className="rounded-xl bg-red-500/10 p-5 text-center">
        <p className="text-4xl">⚠️</p>
        <p className="mt-2 text-lg font-black text-red-700 dark:text-red-300">{reason}</p>
      </div>
    </Section>
  );
}

// [안전장치 2026-11-16] 리포트 데이터가 아직 없거나(null) 불러오기 실패한 상태로 열려도
// 화면 전체가 죽지 않고 안내 문구를 보여준다. (훅 규칙 때문에 바깥 껍데기에서 먼저 걸러낸다)
export default function JumpReportDashboard(props) {
  if (!props?.report) return <UnifiedEmptyState onClose={props?.onClose}>리포트 데이터가 없습니다.</UnifiedEmptyState>;
  return <JumpReportDashboardInner {...props} />;
}

// [PAPS 제자리멀리뛰기 등급 2026-11-25] SBJ 이동거리를 초3~고3 학년·성별 기준(core/papsNorms.js)으로 1~5등급 환산.
// 학년은 회원 등록정보(grade)에서 가져오고 없으면 이 카드에서 고른다(저장은 하지 않고 화면 표시만).
// 무효 기록·한발멀리뛰기 등 다른 종류에는 쓰지 않는다. 기준표는 학교건강검사규칙 별표 4.
function PapsLongJumpGrade({ report, member }) {
  const [pick, setPick] = useState('');
  const sex = normalizeSex(member?.sex || member?.gender);
  const grade = member?.grade || pick;
  const dist = report?.valid === false ? null : report?.distanceCm;
  const g = papsGradeOf('standlong', dist, { sex, grade });
  const norm = papsNormText('standlong', sex, grade, 'cm');
  return (
    <div className="mt-3 rounded-xl border-2 border-slate-300 bg-slate-50 p-3 text-slate-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100" data-testid="paps-longjump-grade">
      <p className="text-xs font-black">PAPS 제자리멀리뛰기 등급</p>
      {g ? (
        <>
          <p className="mt-1 text-lg font-black">{grade} {sex === 'male' ? '남' : '여'} · {g}등급 ({PAPS_GRADE_WORD[g]})</p>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500">{norm} · 학교건강검사규칙 별표 4</p>
        </>
      ) : (
        <>
          <p className="mt-1 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
            {dist == null ? '유효한 이동거리가 있어야 등급을 냅니다.'
              : !sex ? '회원 등록정보에 성별이 있어야 등급을 냅니다.'
                : !['초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'].includes(grade) ? '등급표는 초3~고3만 있습니다. 해당 학년이면 아래에서 고르세요.' : ''}
          </p>
          {!member?.grade && (
            <select className="mt-1 rounded-lg border-2 border-slate-300 bg-white px-2 py-1 text-xs font-bold dark:border-slate-600 dark:bg-slate-900" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">학년 선택</option>
              {['초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3'].map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          )}
        </>
      )}
    </div>
  );
}
