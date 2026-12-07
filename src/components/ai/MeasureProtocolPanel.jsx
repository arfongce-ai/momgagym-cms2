import { useMemo, useState } from 'react';
import {
  PROTOCOLS, GOAL_LABEL, EVIDENCE_LEVEL, evidenceOf, protocolsForGoals, protocolsHomedOn, testIndex,
} from '../../ai-measure/core/testProtocols';
import { evaluateProtocol } from '../../ai-measure/core/protocolAnalysis';

// 목적별 측정 조합 패널 (2026-12-07)
//  · 홈(mode='home'): [목적별 | 탭별 | 테스트별] 세 가지 보기로 조합을 고른다.
//  · 탭 안(mode='tab'): 이 탭의 조합을 얇게 보여 주고 다음 단계로 바로 간다.
//  · 진행 상태·교차 분석은 protocolAnalysis.evaluateProtocol 이 계산한다(이 파일은 그리기만).

const LEVEL_CLASS = {
  A: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
  B: 'text-sky-700 dark:text-sky-300 bg-sky-500/10 border-sky-500/20',
  C: 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-500/20',
};
const TONE_CLASS = {
  ok: 'border-emerald-500/30 bg-emerald-500/5',
  caution: 'border-amber-500/40 bg-amber-500/10',
  info: 'border-slate-300/60 dark:border-slate-700 bg-slate-500/5',
};
const STATUS_TEXT = { today: '오늘 완료', earlier: '이전 기록', none: '미측정' };
const STATUS_CLASS = {
  today: 'text-emerald-700 dark:text-emerald-300',
  earlier: 'text-slate-500 dark:text-slate-400',
  none: 'text-amber-700 dark:text-amber-300',
};

const VIEWS = [['goal', '목적별'], ['tab', '탭별'], ['test', '테스트별']];

function LevelBadge({ level }) {
  const info = EVIDENCE_LEVEL[level] || EVIDENCE_LEVEL.C;
  return (
    <span title={info.hint} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-black ${LEVEL_CLASS[level] || LEVEL_CLASS.C}`}>
      {`근거 ${info.key} · ${info.label}`}
    </span>
  );
}

function ProtocolCard({ protocol, result, expanded, onToggle, onStart, menuTitle, highlight = false }) {
  const done = result?.doneToday || 0;
  const total = protocol.steps.length;
  const ev = expanded ? evidenceOf(protocol) : [];
  return (
    <article data-testid={`protocol-${protocol.id}`} className={`rounded-xl border px-3 py-2.5 ${highlight ? 'border-cyan-500/40 bg-cyan-500/5' : 'border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40'}`}>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="w-full text-left">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-black text-slate-900 dark:text-slate-100">{protocol.title}</span>
          <LevelBadge level={protocol.level} />
        </div>
        <p className="mt-0.5 text-xs leading-snug text-slate-600 dark:text-slate-300">{protocol.summary}</p>
        <p className="mt-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
          {`${menuTitle ? `${menuTitle} · ` : ''}오늘 ${done}/${total}${result?.next && !result.complete ? ` · 다음: ${result.next.label}` : ''}${result?.complete ? ' · 오늘 조합 완료' : ''}`}
        </p>
      </button>

      {expanded && (
        <div className="mt-2 space-y-2.5">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">대상: {protocol.who}</p>
          <ol className="space-y-1.5">
            {(result?.steps || protocol.steps).map((s, i) => (
              <li key={s.id} className="flex items-start gap-2 rounded-lg bg-slate-500/5 px-2 py-1.5">
                <span className="mt-0.5 text-[11px] font-black text-slate-400">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">{s.label}</p>
                  <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">{s.tip}</p>
                  <p className={`text-[11px] font-black ${STATUS_CLASS[s.status || 'none']}`}>
                    {STATUS_TEXT[s.status || 'none']}{s.status === 'earlier' && s.lastDate ? ` (${s.lastDate})` : ''}
                  </p>
                </div>
                {onStart && (
                  <button type="button" onClick={() => onStart(protocol, s)} data-testid={`protocol-start-${protocol.id}-${s.id}`}
                    className="shrink-0 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-[11px] font-black text-white active:scale-95">
                    {s.status === 'today' ? '다시 측정' : '측정'}
                  </button>
                )}
              </li>
            ))}
          </ol>

          {result?.findings?.length > 0 && (
            <div className="space-y-1.5" data-testid={`protocol-findings-${protocol.id}`}>
              <p className="text-[11px] font-black text-slate-700 dark:text-slate-200">조합 분석</p>
              {result.findings.map((f) => (
                <div key={f.id} className={`rounded-lg border px-2.5 py-2 ${TONE_CLASS[f.tone] || TONE_CLASS.info}`}>
                  <p className="text-xs font-black text-slate-900 dark:text-slate-100">{f.title}{f.value ? ` · ${f.value}` : ''}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600 dark:text-slate-300">{f.text}</p>
                </div>
              ))}
            </div>
          )}

          {protocol.cautions?.length > 0 && (
            <ul className="space-y-0.5">
              {protocol.cautions.map((c) => <li key={c} className="text-[11px] leading-snug text-amber-800 dark:text-amber-200">⚠ {c}</li>)}
            </ul>
          )}

          <details className="rounded-lg bg-slate-500/5 px-2.5 py-1.5">
            <summary className="cursor-pointer text-[11px] font-black text-slate-600 dark:text-slate-300">근거 {ev.length}건 보기</summary>
            <ul className="mt-1.5 space-y-1.5">
              {ev.map((e) => (
                <li key={e.id} className="text-[11px] leading-snug text-slate-600 dark:text-slate-300">
                  <LevelBadge level={e.level} />
                  <span className="ml-1 font-bold">{e.cite}</span>
                  <span className="block text-slate-500 dark:text-slate-400">확인한 내용: {e.supports}</span>
                  <span className="block text-slate-500 dark:text-slate-400">한계: {e.limits}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </article>
  );
}

export default function MeasureProtocolPanel({
  member = null, entries = [], loading = false, goals = [], mode = 'home', tabId = '', menus = [], onStart,
  now = undefined,
}) {
  const [view, setView] = useState(goals.length ? 'goal' : 'tab');
  const [openId, setOpenId] = useState('');
  const [openTest, setOpenTest] = useState('');
  const menuTitle = (id) => menus.find((m) => m.id === id)?.title || id;

  const results = useMemo(() => {
    const out = new Map();
    PROTOCOLS.forEach((p) => out.set(p.id, evaluateProtocol(p, entries, { member, now })));
    return out;
  }, [entries, member, now]);

  const toggle = (id) => setOpenId((cur) => (cur === id ? '' : id));
  const card = (p, extra = {}) => (
    <ProtocolCard key={p.id} protocol={p} result={results.get(p.id)} expanded={openId === p.id} onToggle={() => toggle(p.id)}
      onStart={onStart} {...extra} />
  );

  // ── 탭 안: 이 탭의 조합만 얇게 ──────────────────────────────────────
  if (mode === 'tab') {
    const home = protocolsHomedOn(tabId);
    const others = PROTOCOLS.filter((p) => !home.includes(p) && p.steps.some((s) => s.tab === tabId));
    const list = [...home, ...others];
    if (!list.length) return null;
    return (
      <section data-testid="protocol-tab-strip" className="mb-3 space-y-2 rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-3">
        <p className="text-xs font-black text-cyan-800 dark:text-cyan-200">이 탭의 측정 조합 {loading ? '(기록 확인 중…)' : ''}</p>
        {list.map((p) => card(p, { menuTitle: p.tab === tabId ? '' : menuTitle(p.tab) }))}
      </section>
    );
  }

  // ── 홈 ───────────────────────────────────────────────────────────────
  const mine = protocolsForGoals(goals);
  let body = null;
  if (view === 'goal') {
    body = Object.keys(GOAL_LABEL).sort((a, b) => Number(goals.includes(b)) - Number(goals.includes(a))).map((g) => {
      const list = PROTOCOLS.filter((p) => p.goals.includes(g));
      if (!list.length) return null;
      return (
        <div key={g} className="space-y-2" data-testid={`protocol-goal-${g}`}>
          <p className="text-xs font-black text-slate-700 dark:text-slate-200">
            {GOAL_LABEL[g]}{goals.includes(g) ? ' · 이 회원의 목적' : ''}
          </p>
          {list.map((p) => card(p, { menuTitle: menuTitle(p.tab), highlight: goals.includes(g) }))}
        </div>
      );
    });
  } else if (view === 'tab') {
    const tabs = [...new Set(PROTOCOLS.map((p) => p.tab))];
    body = tabs.map((t) => (
      <div key={t} className="space-y-2" data-testid={`protocol-tab-${t}`}>
        <p className="text-xs font-black text-slate-700 dark:text-slate-200">{menuTitle(t)}</p>
        {protocolsHomedOn(t).map((p) => card(p))}
      </div>
    ));
  } else {
    const idx = testIndex();
    const tabs = [...new Set(idx.map((t) => t.tab))];
    body = tabs.map((t) => (
      <div key={t} className="space-y-1.5" data-testid={`protocol-testgroup-${t}`}>
        <p className="text-xs font-black text-slate-700 dark:text-slate-200">{menuTitle(t)}</p>
        {idx.filter((x) => x.tab === t).map((test) => (
          <div key={test.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 px-3 py-2">
            <button type="button" aria-expanded={openTest === test.id} onClick={() => setOpenTest((c) => (c === test.id ? '' : test.id))} className="w-full text-left">
              <span className="text-xs font-black text-slate-900 dark:text-slate-100">{test.label}</span>
              <span className="ml-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">조합 {test.protocols.length}개</span>
            </button>
            {openTest === test.id && (
              <ul className="mt-1.5 space-y-1.5">
                {test.protocols.map(({ protocol, companions }) => (
                  <li key={protocol.id} className="rounded-lg bg-slate-500/5 px-2 py-1.5">
                    <p className="text-[11px] font-black text-slate-800 dark:text-slate-100">{protocol.title} <LevelBadge level={protocol.level} /></p>
                    {companions.length > 0 && <p className="text-[11px] text-slate-500 dark:text-slate-400">함께 재기: {companions.join(' → ')}</p>}
                    <button type="button" onClick={() => { setView('tab'); setOpenId(protocol.id); }}
                      className="mt-1 text-[11px] font-black text-cyan-700 dark:text-cyan-300 underline">이 조합 열기</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    ));
  }

  return (
    <section data-testid="protocol-panel" className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/30 p-3">
      <div>
        <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">목적별 측정 조합</h2>
        <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
          테스트 하나로는 알 수 없는 것을 2~4개를 묶어 같은 날 재고 비교합니다. 근거 등급(A 교재·공식 / B 연구 / C 현장 설계)을 함께 표시합니다.
          {mine.length > 0 ? ` 문진 목적에 맞는 조합 ${mine.length}개가 강조됩니다.` : ''}
          {!member ? ' 회원을 선택하면 오늘 진행 상태와 분석이 표시됩니다.' : loading ? ' 기록 확인 중…' : ''}
        </p>
      </div>
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-500/10 p-1">
        {VIEWS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
            className={`rounded-lg py-1.5 text-xs font-black ${view === k ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow' : 'text-slate-500 dark:text-slate-400'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-4">{body}</div>
    </section>
  );
}
