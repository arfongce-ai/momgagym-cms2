// components/report/SpecialInsightList.jsx
// 스페셜 테스트 분석·평가(참고 소견) 목록 — 결과리포트(A4)와 측정 화면이 같은 모양으로 쓴다.
//  · insights = { findings, lowered, combos } (specialInsightsBase 의 결과). "~ 의심"은 확정 진단이 아니다.
import { INSIGHT_NOTE } from '../../ai-measure/core/specialInsightsBase';

const LEVEL_TONE = {
  strong: 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200',
  possible: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200',
  weak: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-600 dark:bg-slate-800/60 dark:text-slate-200',
};
const LEVEL_TAG = { strong: '의심 · 복수 양성', possible: '의심', weak: '참고' };

export default function SpecialInsightList({ insights, testIdPrefix = 'special-insight', showNote = true }) {
  const findings = Array.isArray(insights?.findings) ? insights.findings : [];
  const lowered = Array.isArray(insights?.lowered) ? insights.lowered : [];
  const combos = Array.isArray(insights?.combos) ? insights.combos : [];
  if (!findings.length && !lowered.length && !combos.length) return null;
  return (
    <div className="space-y-2 text-[12px]">
      {findings.length > 0 && (
        <ul className="space-y-1" data-testid={`${testIdPrefix}-findings`}>
          {findings.map((f) => (
            <li key={f.groupId} className={`rounded-lg border px-2 py-1 font-bold ${LEVEL_TONE[f.level] || LEVEL_TONE.weak}`}>
              <span className="mr-1 rounded bg-white/70 px-1 text-[10px] font-black dark:bg-black/30">{LEVEL_TAG[f.level] || '참고'}</span>{f.text}
            </li>
          ))}
        </ul>
      )}
      {lowered.length > 0 && (
        <ul className="space-y-0.5 font-semibold text-emerald-800 dark:text-emerald-300" data-testid={`${testIdPrefix}-lowered`}>
          {lowered.map((l) => <li key={l.groupId}>✓ {l.text}</li>)}
        </ul>
      )}
      {combos.length > 0 && (
        <div data-testid={`${testIdPrefix}-combos`}>
          <p className="mb-1 text-[11px] font-black text-slate-600 dark:text-slate-300">다른 검사와 종합</p>
          <ul className="space-y-1.5">
            {combos.map((c) => (
              <li key={c.id} className="rounded-lg border-2 border-sky-300 bg-sky-50 px-2 py-1.5 dark:border-sky-500/40 dark:bg-sky-500/10">
                <p className="font-black text-sky-900 dark:text-sky-200">{c.title}</p>
                <p className="font-semibold leading-relaxed text-slate-700 dark:text-slate-200">{c.text}</p>
                {c.sources?.length > 0 && <p className="text-[10px] font-semibold text-slate-500">근거: {c.sources.join(' + ')}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {showNote && <p className="text-[10px] font-semibold text-slate-500" data-testid={`${testIdPrefix}-note`}>{INSIGHT_NOTE}</p>}
    </div>
  );
}
