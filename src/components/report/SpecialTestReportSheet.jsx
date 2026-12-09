// components/report/SpecialTestReportSheet.jsx
// ════════════════════════════════════════════════════════════════════════
//  스페셜 테스트(정형 도수검사 체크) 결과 리포트 — A4 한 장.
//   · 측정 직후(SpecialTestMeasure)와 결과리포트(Report.jsx)에서 같은 모양으로 쓴다.
//   · 저장된 값만 그린다: S(주관적 증상) · O(검사 체크) · VAS · 연계 · 직전 회차 대비 변화.
//   · 양성/음성은 트레이너가 체크한 값이며 진단이 아니다. 민감도·특이도는 점수에 쓰지 않는다.
// ════════════════════════════════════════════════════════════════════════
import {
  UnifiedReportCanvas, UnifiedReportHeader, UnifiedReportPage, UnifiedReportSection,
} from './UnifiedReportPrimitives';
import ReportActions from './ReportActions';
import SpecialInsightList from './SpecialInsightList';
import { analyzeSpecialTests, testStatus } from '../../ai-measure/core/specialInsightsBase';
import {
  ONSET_OPTIONS, DURATION_OPTIONS, COURSE_OPTIONS, YESNO_OPTIONS, SIDE_CHOICES, RESULT_LABEL, SIDE_LABEL,
  CAUTION_TEXT, RED_FLAG_MESSAGE, STRUCTURE_LABEL, LINK_SOURCE_LABEL, SPECIAL_KIND,
  compareSpecial, optionLabel, aggravatorLabels, recordDate, summarizeSpecial, vasReferral, suspectText, VAS_REFER_TEXT,
} from '../../ai-measure/core/specialTestsBase';

const RESULT_TONE = {
  neg: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  pain: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  pos: 'bg-rose-500/15 text-rose-800 dark:text-rose-300',
  unable: 'bg-slate-300/50 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200',
};
const CHANGE_TONE = { improved: 'text-emerald-700 dark:text-emerald-300', worsened: 'text-rose-700 dark:text-rose-300', same: 'text-slate-500', new: 'text-sky-700 dark:text-sky-300', dropped: 'text-slate-400' };

function Cell({ side }) {
  if (!side?.result) return <span className="text-slate-400">-</span>;
  return (
    <span className={`inline-block rounded-md px-1.5 py-0.5 text-[11px] font-black ${RESULT_TONE[side.result] || ''}`}>
      {RESULT_LABEL[side.result]}{Number.isFinite(side.vas) ? ` · ${side.vas}` : ''}
    </span>
  );
}

function VasTile({ label, value, delta }) {
  return (
    <div className="rounded-xl border border-slate-300 bg-slate-100/60 p-3 dark:border-slate-700 dark:bg-slate-800/60">
      <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 font-mono text-2xl font-black leading-none text-slate-800 dark:text-slate-100">
        {Number.isFinite(value) ? value : '-'}<span className="ml-1 text-xs font-bold text-slate-500">/ 10</span>
      </p>
      {Number.isFinite(delta) && (
        <p className={`mt-1 text-[11px] font-black ${delta < 0 ? 'text-emerald-700 dark:text-emerald-300' : delta > 0 ? 'text-rose-700 dark:text-rose-300' : 'text-slate-500'}`}>
          직전 대비 {delta > 0 ? '+' : ''}{delta}{delta < 0 ? ' (덜 아픔)' : delta > 0 ? ' (더 아픔)' : ''}
        </p>
      )}
    </div>
  );
}

export default function SpecialTestReportSheet({ report, member, previous = null, history = [], onMessage, showActions = true, reportNodeId = 'special-report-sheet' }) {
  const p = report && typeof report === 'object' ? report : {};
  const sub = p.subjective || {};
  const tests = Array.isArray(p.tests) ? p.tests : [];
  const summary = p.summary || summarizeSpecial(tests, sub);
  const memberName = member?.name || p.member?.name || '회원';
  const prev = previous && previous.kind === SPECIAL_KIND && previous.regionId === p.regionId ? previous : null;
  const cmp = prev ? compareSpecial(p, prev) : null;
  const rows = (history || []).filter((h) => h && h.kind === SPECIAL_KIND && h.regionId === p.regionId).slice(0, 8);
  const aggravators = aggravatorLabels(p.regionId, sub.aggravators);
  const links = Array.isArray(p.links) ? p.links : [];
  const vasRef = vasReferral({ tests, subjective: sub, summary });
  // 분석·평가: 저장 당시 값이 있으면 그대로(결합 소견 포함), 이전 기록은 체크값으로 다시 계산한다.
  const insights = p.insights || { ...analyzeSpecialTests(tests), combos: [] };
  const hasInsight = (insights.findings?.length || 0) + (insights.lowered?.length || 0) + (insights.combos?.length || 0) > 0;
  const customs = Array.isArray(sub.customQuestions) ? sub.customQuestions : [];

  return (
    <div>
      <UnifiedReportCanvas>
        <UnifiedReportPage id={reportNodeId} className="mx-auto">
          <UnifiedReportHeader
            badge="SPECIAL TEST"
            title={`스페셜 테스트 · ${p.regionLabel || ''}`.trim()}
            subtitle={`${memberName} · ${recordDate(p) || '-'}`}
            score={null}
            member={member || p.member || null}
          />

          {(summary.redFlag || summary.referFlags?.length > 0 || vasRef.refer) && (
            <div className="mb-4 rounded-xl border-2 border-rose-400 bg-rose-50 p-3 text-[12px] font-bold text-rose-800 dark:bg-rose-500/10 dark:text-rose-300" data-testid="special-report-alert">
              {vasRef.refer && <p data-testid="special-report-vas-refer">⚠ {vasRef.reasons.map((r) => `${r.label} VAS ${r.value}/10`).join(' · ')} — {VAS_REFER_TEXT}</p>}
              {summary.redFlag && <p>⚠ {RED_FLAG_MESSAGE}</p>}
              {summary.referFlags?.map((f) => <p key={f.id}>⚠ {f.ko} 양성 — {CAUTION_TEXT[f.caution]}</p>)}
            </div>
          )}

          <UnifiedReportSection title="통증 VAS" subtitle="0 통증 없음 ~ 10 상상할 수 있는 최악 (점)" className="mb-4">
            <div className="grid grid-cols-3 gap-2" data-testid="special-report-vas">
              <VasTile label="지금 통증" value={summary.vasNow} delta={cmp?.vasNow?.delta} />
              <VasTile label="최근 가장 심할 때" value={summary.vasWorst} delta={cmp?.vasWorst?.delta} />
              <div className="rounded-xl border border-slate-300 bg-slate-100/60 p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">검사 결과</p>
                <p className="mt-2 text-sm font-black text-slate-800 dark:text-slate-100">시행 {summary.testedCount} · 양성 {summary.positiveCount}</p>
                <p className="text-[11px] font-bold text-slate-500">통증만 {summary.painOnlyCount} · 시행불가 {summary.unableCount}</p>
              </div>
            </div>
          </UnifiedReportSection>

          <UnifiedReportSection title="S · 주관적 증상" subtitle="회원이 말한 내용" className="mb-4">
            <ul className="space-y-1 text-[12px] font-semibold text-slate-700 dark:text-slate-200" data-testid="special-report-subjective">
              <li>증상 쪽: {optionLabel(SIDE_CHOICES, sub.side) || '-'} · 시작: {optionLabel(ONSET_OPTIONS, sub.onset) || '-'} · 기간: {optionLabel(DURATION_OPTIONS, sub.duration) || '-'} · 경과: {optionLabel(COURSE_OPTIONS, sub.course) || '-'}</li>
              {aggravators.length > 0 && <li>아픈 때·증상: {aggravators.join(' / ')}</li>}
              <li>밤·휴식 시 통증: {optionLabel(YESNO_OPTIONS, sub.night) || '-'} · 저림·힘 빠짐: {optionLabel(YESNO_OPTIONS, sub.neuro) || '-'}</li>
              {customs.map((c) => <li key={c.q}>{c.q} → {optionLabel(YESNO_OPTIONS, c.a) || '-'}{c.memo ? ` (${c.memo})` : ''}</li>)}
              {sub.note && <li>메모: {sub.note}</li>}
            </ul>
          </UnifiedReportSection>

          <UnifiedReportSection title="O · 검사 체크" subtitle="트레이너가 체크한 값 · 칸 안 숫자는 검사 중 통증 VAS" className="mb-4">
            {tests.length === 0 ? (
              <p className="text-[12px] font-semibold text-slate-500">이번에 체크한 검사가 없습니다.</p>
            ) : (
              <table className="w-full text-[12px]" data-testid="special-report-tests">
                <thead><tr className="text-left text-slate-500"><th className="py-1">검사</th><th>{SIDE_LABEL.L}</th><th>{SIDE_LABEL.R}</th></tr></thead>
                <tbody>
                  {tests.map((t) => (
                    <tr key={t.id} className="border-t border-slate-200 align-top dark:border-slate-700">
                      <td className="py-1 pr-2">
                        <span className="font-black">{t.ko}</span>
                        <span className="block text-[10px] font-semibold text-slate-500">{t.target}{t.st ? ` · ${STRUCTURE_LABEL[t.st] || ''}` : ''}</span>
                        {testStatus(t) === 'pos' && suspectText(t) && <span className="block text-[10px] font-black text-rose-700 dark:text-rose-300" data-testid={`special-report-suspect-${t.id}`}>→ {suspectText(t)}</span>}
                      </td>
                      <td className="py-1"><Cell side={t.sides?.L} /></td>
                      <td className="py-1"><Cell side={t.sides?.R} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </UnifiedReportSection>

          {hasInsight && (
            <UnifiedReportSection title="분석·평가 (참고)" subtitle="체크한 검사 결과를 묶어 본 소견 · 확정 진단 아님" className="mb-4">
              <div data-testid="special-report-insights"><SpecialInsightList insights={insights} testIdPrefix="special-report-insight" /></div>
            </UnifiedReportSection>
          )}

          {cmp && (
            <UnifiedReportSection title="직전 회차와 비교" subtitle={`${recordDate(prev) || '이전'} 대비 · 같은 검사·같은 쪽끼리`} className="mb-4">
              <p className="mb-1 text-[12px] font-bold text-slate-700 dark:text-slate-200" data-testid="special-report-compare">
                호전 {cmp.improved}건 · 악화 {cmp.worsened}건{Number.isFinite(cmp.positiveDelta) ? ` · 양성 ${cmp.positiveDelta > 0 ? '+' : ''}${cmp.positiveDelta}건` : ''}
              </p>
              <ul className="space-y-0.5 text-[12px]">
                {cmp.rows.map((r) => (
                  <li key={`${r.id}${r.side}`} className={`font-semibold ${CHANGE_TONE[r.change]}`}>
                    {r.ko}({SIDE_LABEL[r.side]}): {r.from ? RESULT_LABEL[r.from] : '-'} → {r.to ? RESULT_LABEL[r.to] : '-'} · {r.changeLabel}
                    {Number.isFinite(r.vasDelta) ? ` (검사 중 VAS ${r.vasDelta > 0 ? '+' : ''}${r.vasDelta})` : ''}
                  </li>
                ))}
              </ul>
            </UnifiedReportSection>
          )}

          {links.length > 0 && (
            <UnifiedReportSection title="기존 측정 연계" subtitle="참고용 · 새 판정 아님" className="mb-4">
              <ul className="space-y-1 text-[12px] font-semibold text-slate-700 dark:text-slate-200">
                {links.map((l, i) => <li key={`${l.source}${i}`}><b>{LINK_SOURCE_LABEL[l.source] || l.label}</b> · {l.text}</li>)}
              </ul>
            </UnifiedReportSection>
          )}

          {rows.length > 0 && (
            <UnifiedReportSection title="회차 추이" subtitle="같은 부위, 최근순" className="mb-4">
              <table className="w-full text-[12px]">
                <thead><tr className="text-left text-slate-500"><th className="py-1">날짜</th><th>지금 VAS</th><th>양성</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.startedAt || i}`} className="border-t border-slate-200 dark:border-slate-700">
                      <td className="py-1 font-mono">{recordDate(r) || '-'}</td>
                      <td className="font-mono">{Number.isFinite(r.summary?.vasNow) ? r.summary.vasNow : '-'}</td>
                      <td className="font-mono">{r.summary?.positiveCount ?? '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </UnifiedReportSection>
          )}

          {p.trainerNote && (
            <UnifiedReportSection title="트레이너 메모" subtitle="확인 사항" className="mb-2">
              <p className="break-keep text-[12px] font-semibold text-slate-700 dark:text-slate-200">{p.trainerNote}</p>
            </UnifiedReportSection>
          )}

          <p className="mt-6 border-t border-slate-200 pt-3 text-[10px] font-bold text-slate-600 dark:border-slate-800">
            몸가짐운동센터 · 스페셜 테스트 · 양성/음성은 트레이너가 체크한 값이며 진단이 아닙니다. 같은 방법으로 반복했을 때의 변화 비교에 가장 의미가 있고, 위험 신호가 있으면 의료기관 확인을 권합니다.
          </p>
        </UnifiedReportPage>
      </UnifiedReportCanvas>
      {showActions && (
        <div className="mt-3 print:hidden">
          <ReportActions reportNodeId={reportNodeId} baseName={`${memberName}_스페셜테스트`} onMessage={onMessage} />
        </div>
      )}
    </div>
  );
}
