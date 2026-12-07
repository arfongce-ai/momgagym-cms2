import { useEffect, useMemo, useState } from 'react';
import {
  PROTOCOLS, GOAL_LABEL, protocolsForGoals, protocolsHomedOn, testIndex,
} from '../../ai-measure/core/testProtocols';
import { evaluateProtocol } from '../../ai-measure/core/protocolAnalysis';

// 목적별 측정 조합 패널 (2026-12-07)
//  · 홈(mode='home'): [목적별 | 탭별 | 테스트별] 세 가지 보기로 조합을 고른다.
//  · 탭 안(mode='tab'): 이 탭의 조합을 얇게 보여 주고 다음 단계로 바로 간다.
//  · 진행 상태·교차 분석은 protocolAnalysis.evaluateProtocol 이 계산한다(이 파일은 그리기만).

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
const MINE_VIEW = ['mine', '맞춤'];
const MINE_RECENT_MAX = 4;
const MINE_GOAL_MAX = 5;

function ProtocolCard({ protocol, result, expanded, onToggle, onStart, menuTitle, highlight = false }) {
  const done = result?.doneToday || 0;
  const total = protocol.steps.length;
  return (
    <article data-testid={`protocol-${protocol.id}`} className={`rounded-xl border px-3 py-2.5 ${highlight ? 'border-cyan-500/40 bg-cyan-500/5' : 'border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40'}`}>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="w-full text-left">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-sm font-black text-slate-900 dark:text-slate-100">{protocol.title}</span>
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

        </div>
      )}
    </article>
  );
}

function Chevron({ open }) {
  return <span aria-hidden="true" className="ml-2 text-xs font-black text-slate-400">{open ? '▾' : '▸'}</span>;
}

// 접었다 펼 수 있는 묶음(한 번에 하나만 펼침)
function Group({ id, title, count, openGroup, setOpenGroup, testId, children }) {
  const open = openGroup === id;
  return (
    <div data-testid={testId} className="rounded-xl border border-slate-200 dark:border-slate-700">
      <button type="button" aria-expanded={open} onClick={() => setOpenGroup(open ? '' : id)} className="flex w-full items-center justify-between px-3 py-2 text-left">
        <span className="text-xs font-black text-slate-800 dark:text-slate-100">{`${title} · ${count}개`}</span>
        <Chevron open={open} />
      </button>
      {open && <div className="space-y-2 px-2 pb-2">{children}</div>}
    </div>
  );
}

export default function MeasureProtocolPanel({
  member = null, entries = [], loading = false, goals = [], mode = 'home', tabId = '', menus = [], onStart,
  now = undefined, machineId = '', defaultOpen = false,
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [viewPref, setViewPref] = useState('');
  const [openId, setOpenId] = useState('');
  const [openTest, setOpenTest] = useState('');
  const [openGroup, setOpenGroup] = useState('');
  const [moreMine, setMoreMine] = useState(false);
  const menuTitle = (id) => menus.find((m) => m.id === id)?.title || id;

  // 회원이 바뀌면 보기·펼침을 처음 상태로(다른 회원 화면이 그대로 남지 않게)
  useEffect(() => { setViewPref(''); setOpenId(''); setOpenGroup(''); setMoreMine(false); }, [member?.id]);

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

  // ── 탭 안: 이 탭의 조합만 얇게(접힘이 기본) ─────────────────────────
  if (mode === 'tab') {
    const home = protocolsHomedOn(tabId);
    const others = PROTOCOLS.filter((p) => !home.includes(p) && p.steps.some((s) => s.tab === tabId));
    // 심폐 탭: 지금 고른 장비의 조합만 보여 준다(로잉 2000m 조합이 스키 1000m 화면에 뜨는 혼동 방지).
    const forMachine = (p) => !machineId || p.steps.some((x) => x.tab === tabId && x.type === 'cardio_test' && String(x.keys?.[0] || '').startsWith(`${machineId}:`));
    const list = [...home, ...others].filter(forMachine);
    if (!list.length) return null;
    const title = `${machineId ? '이 장비의 측정 조합' : '이 탭의 측정 조합'} · ${list.length}개${loading ? ' (기록 확인 중…)' : ''}`;
    return (
      <section data-testid="protocol-tab-strip" className="mb-3 rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-3">
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left">
          <span className="text-xs font-black text-cyan-800 dark:text-cyan-200">{title}</span>
          <Chevron open={open} />
        </button>
        {open && <div className="mt-2 space-y-2">{list.map((p) => card(p, { menuTitle: p.tab === tabId ? '' : menuTitle(p.tab) }))}</div>}
      </section>
    );
  }

  // ── 홈 ───────────────────────────────────────────────────────────────
  // 맞춤: 최근 측정한 조합 + 문진 목적에 맞는 조합 (회원을 골랐을 때만)
  const recent = member ? PROTOCOLS
    .map((p) => {
      const r = results.get(p.id);
      const last = (r?.steps || []).map((x) => x.lastDate || '').sort().pop() || '';
      return { p, last, any: (r?.steps || []).some((x) => x.status !== 'none') };
    })
    .filter((x) => x.any)
    .sort((a, b) => b.last.localeCompare(a.last))
    .slice(0, MINE_RECENT_MAX)
    .map((x) => x.p) : [];
  const goalMatches = member ? protocolsForGoals(goals).filter((p) => !recent.includes(p)) : [];
  const mineCount = recent.length + goalMatches.length;
  const views = member ? [MINE_VIEW, ...VIEWS] : VIEWS;
  const defaultView = member && mineCount > 0 ? 'mine' : 'tab';
  const view = views.some(([k]) => k === viewPref) ? viewPref : defaultView;
  const summary = member
    ? (mineCount > 0 ? `이 회원 맞춤 ${mineCount}개` : '맞춤 없음 — 문진 목적·측정 기록이 없습니다')
    : `전체 ${PROTOCOLS.length}개`;

  let body = null;
  if (view === 'mine') {
    const shownGoal = moreMine ? goalMatches : goalMatches.slice(0, MINE_GOAL_MAX);
    body = (
      <div className="space-y-3" data-testid="protocol-mine">
        {recent.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-black text-slate-700 dark:text-slate-200">최근 측정한 조합</p>
            {recent.map((p) => card(p, { menuTitle: menuTitle(p.tab) }))}
          </div>
        )}
        {goalMatches.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-black text-slate-700 dark:text-slate-200">
              {`문진 목적에 맞는 조합 · ${goals.map((g) => GOAL_LABEL[g]).filter(Boolean).join(', ')}`}
            </p>
            {shownGoal.map((p) => card(p, { menuTitle: menuTitle(p.tab), highlight: true }))}
            {goalMatches.length > MINE_GOAL_MAX && (
              <button type="button" onClick={() => setMoreMine((v) => !v)} className="text-[11px] font-black text-cyan-700 dark:text-cyan-300 underline">
                {moreMine ? '접기' : `더 보기 (${goalMatches.length - MINE_GOAL_MAX}개)`}
              </button>
            )}
          </div>
        )}
        {mineCount === 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400" data-testid="protocol-mine-empty">
            이 회원은 문진 목적과 조합 측정 기록이 아직 없어 맞춤 조합을 만들 수 없습니다. 위의 목적별·탭별·테스트별에서 직접 고르세요.
          </p>
        )}
      </div>
    );
  } else if (view === 'goal') {
    body = Object.keys(GOAL_LABEL).sort((a, b) => Number(goals.includes(b)) - Number(goals.includes(a))).map((g) => {
      const list = PROTOCOLS.filter((p) => p.goals.includes(g));
      if (!list.length) return null;
      return (
        <Group key={g} id={`goal-${g}`} testId={`protocol-goal-${g}`} openGroup={openGroup} setOpenGroup={setOpenGroup} count={list.length}
          title={`${GOAL_LABEL[g]}${goals.includes(g) ? ' (이 회원의 목적)' : ''}`}>
          {list.map((p) => card(p, { menuTitle: menuTitle(p.tab), highlight: goals.includes(g) }))}
        </Group>
      );
    });
  } else if (view === 'tab') {
    const tabs = [...new Set(PROTOCOLS.map((p) => p.tab))];
    body = tabs.map((t) => (
      <Group key={t} id={`tab-${t}`} testId={`protocol-tab-${t}`} openGroup={openGroup} setOpenGroup={setOpenGroup}
        title={menuTitle(t)} count={protocolsHomedOn(t).length}>
        {protocolsHomedOn(t).map((p) => card(p))}
      </Group>
    ));
  } else {
    const idx = testIndex();
    const tabs = [...new Set(idx.map((t) => t.tab))];
    body = tabs.map((t) => (
      <Group key={t} id={`test-${t}`} testId={`protocol-testgroup-${t}`} openGroup={openGroup} setOpenGroup={setOpenGroup}
        title={menuTitle(t)} count={idx.filter((x) => x.tab === t).length}>
        {idx.filter((x) => x.tab === t).map((test) => (
          <div key={test.id} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 px-3 py-2">
            <button type="button" aria-expanded={openTest === test.id} onClick={() => setOpenTest((c) => (c === test.id ? '' : test.id))} className="w-full text-left">
              <span className="text-xs font-black text-slate-900 dark:text-slate-100">{test.label}</span>
              <span className="ml-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">{`조합 ${test.protocols.length}개`}</span>
            </button>
            {openTest === test.id && (
              <ul className="mt-1.5 space-y-1.5">
                {test.protocols.map(({ protocol, companions }) => (
                  <li key={protocol.id} className="rounded-lg bg-slate-500/5 px-2 py-1.5">
                    <p className="text-[11px] font-black text-slate-800 dark:text-slate-100">{protocol.title}</p>
                    {companions.length > 0 && <p className="text-[11px] text-slate-500 dark:text-slate-400">함께 재기: {companions.join(' → ')}</p>}
                    <button type="button" onClick={() => { setViewPref('tab'); setOpenGroup(`tab-${protocol.tab}`); setOpenId(protocol.id); }}
                      className="mt-1 text-[11px] font-black text-cyan-700 dark:text-cyan-300 underline">이 조합 열기</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </Group>
    ));
  }

  return (
    <section data-testid="protocol-panel" className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-900/30 p-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-left" data-testid="protocol-panel-toggle">
        <span className="min-w-0">
          <span className="block text-sm font-black text-slate-900 dark:text-slate-100">목적별 측정 조합</span>
          <span className="block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            {`${summary}${loading && member ? ' · 기록 확인 중…' : ''}${!open ? ' · 눌러서 펼치기' : ''}`}
          </span>
        </span>
        <Chevron open={open} />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            테스트 하나로는 알 수 없는 것을 2~4개를 묶어 같은 날 재고 비교합니다.
            {!member ? ' 회원을 선택하면 맞춤 조합과 오늘 진행 상태가 표시됩니다.' : ''}
          </p>
          <div role="tablist" className={`grid gap-1 rounded-xl bg-slate-500/10 p-1 ${views.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            {views.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => { setViewPref(k); setOpenGroup(''); }}
                className={`rounded-lg py-1.5 text-xs font-black ${view === k ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow' : 'text-slate-500 dark:text-slate-400'}`}>
                {label}
              </button>
            ))}
          </div>
          <div className="space-y-2">{body}</div>
        </div>
      )}
    </section>
  );
}
