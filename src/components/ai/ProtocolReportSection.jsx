import { useEffect, useMemo, useState } from 'react';
import { loadMeasureEntries } from '../../services/measureHistoryService';
import { buildProtocolReport } from '../../ai-measure/core/protocolAnalysis';
import { GOAL_LABEL } from '../../ai-measure/core/testProtocols';

// 결과리포트의 "목적별 조합" 섹션 (2026-12-07)
//  · 개별 측정 기록은 그대로 두고, 같은 회원의 기록을 목적별 조합으로 다시 묶어 보여 준다(새 저장 없음).
//  · 조합을 측정한 날마다 단계별 값과 교차 분석(EUR·좌우 지수·기준선 등)을 표시한다.

const TONE_CLASS = {
  ok: 'border-emerald-500/30 bg-emerald-500/5',
  caution: 'border-amber-500/40 bg-amber-500/10',
  info: 'border-slate-300/60 dark:border-slate-700 bg-slate-500/5',
};
const STATUS_TEXT = { today: '측정함', earlier: '이전 기록', none: '미측정' };

export function ProtocolReportView({ items = [], loading = false }) {
  const [open, setOpen] = useState('');
  if (loading && !items.length) return <p className="px-1 text-sm text-slate-500">조합 기록을 불러오는 중…</p>;
  if (!items.length) {
    return <p className="px-1 text-sm text-slate-500" data-testid="protocol-report-empty">아직 목적별 조합으로 묶이는 측정 기록이 없습니다. 측정 화면의 "목적별 측정 조합"에서 시작해 보세요.</p>;
  }
  return (
    <div className="space-y-2.5">
      {items.map(({ protocol, days, latest }) => (
        <article key={protocol.id} data-testid={`protocol-report-${protocol.id}`} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900/40 px-3 py-2.5">
          <button type="button" aria-expanded={open === protocol.id} onClick={() => setOpen((c) => (c === protocol.id ? '' : protocol.id))} className="w-full text-left">
            <p className="text-sm font-black text-slate-900 dark:text-slate-100">{protocol.title}</p>
            <p className="mt-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {`${protocol.goals.map((g) => GOAL_LABEL[g]).filter(Boolean).join(' · ')} · 최근 ${latest.day} · ${latest.doneToday}/${latest.total}개 측정${latest.complete ? ' (조합 완료)' : ''} · 측정한 날 ${days.length}일`}
            </p>
          </button>

          {/* 가장 최근 측정일 결과는 항상 보여 준다 */}
          <ul className="mt-2 space-y-1">
            {latest.steps.map((s) => (
              <li key={s.id} className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-200">{s.label}</span>
                <span className={s.status === 'today' ? 'font-black text-slate-900 dark:text-slate-100' : 'text-slate-400'}>
                  {s.status === 'today' ? (s.valueText || STATUS_TEXT.today) : STATUS_TEXT[s.status]}
                </span>
              </li>
            ))}
          </ul>
          {latest.findings.length > 0 && (
            <div className="mt-2 space-y-1.5">
              {latest.findings.map((f) => (
                <div key={f.id} className={`rounded-lg border px-2.5 py-2 ${TONE_CLASS[f.tone] || TONE_CLASS.info}`}>
                  <p className="text-xs font-black text-slate-900 dark:text-slate-100">{f.title}{f.value ? ` · ${f.value}` : ''}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">{f.text}</p>
                </div>
              ))}
            </div>
          )}

          {open === protocol.id && days.length > 1 && (
            <div className="mt-2.5 border-t border-slate-200 dark:border-slate-700 pt-2" data-testid={`protocol-report-history-${protocol.id}`}>
              <p className="text-[11px] font-black text-slate-600 dark:text-slate-300">이전 측정일</p>
              <ul className="mt-1 space-y-1.5">
                {days.slice(1).map((d) => (
                  <li key={d.day} className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                    <span className="font-black text-slate-800 dark:text-slate-100">{d.day}</span>
                    {` · ${d.doneToday}/${d.total}개`}
                    {d.steps.filter((s) => s.status === 'today' && s.valueText).map((s) => ` · ${s.label} ${s.valueText}`).join('')}
                    {d.findings.length > 0 && (
                      <span className="block text-slate-500 dark:text-slate-400">{d.findings.map((f) => `${f.title}${f.value ? ` ${f.value}` : ''}`).join(' / ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {open !== protocol.id && days.length > 1 && (
            <p className="mt-1.5 text-[11px] text-slate-400">{`눌러서 이전 측정일 ${days.length - 1}일 보기`}</p>
          )}
        </article>
      ))}
    </div>
  );
}

export default function ProtocolReportSection({ member, dataReady }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!member?.id) { setEntries([]); return undefined; }
    let alive = true;
    setLoading(true);
    loadMeasureEntries(member.id)
      .then((list) => { if (alive) setEntries(Array.isArray(list) ? list : []); })
      .catch(() => { if (alive) setEntries([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [member?.id, dataReady]);

  const items = useMemo(() => buildProtocolReport(entries, { member }), [entries, member]);
  if (!member) return null;
  return (
    <section id="section-protocols" className="scroll-mt-14 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 p-3">
      <div className="mb-3 px-1">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">목적별 조합 리포트</p>
        <p className="mt-1 text-sm font-semibold text-slate-500">개별 측정을 목적에 맞게 묶어, 측정한 날마다 함께 본 결과입니다.</p>
      </div>
      <ProtocolReportView items={items} loading={loading} />
    </section>
  );
}
