// 근육 경향 해부도 — 자세체형·보행(걸음) 리포트가 같이 쓴다. (2026-12-01 PostureResultSheet 에서 분리)
import React from 'react';
import { atlasByItem, fasciaForItems, FASCIA_NOTE, muscleById, muscleImageSrc, BODY_LABEL } from '../core/muscleAtlas';

function SectionTitle({ children, aside }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <p className="text-sm font-black text-slate-900 dark:text-white">{children}</p>
      {aside}
    </div>
  );
}

function Card({ children, className = '' }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 ${className}`}>
      {children}
    </section>
  );
}

function fmt(v) {
  if (v == null) return '-';
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

// ── ⑤ 근육 경향 해부도 (추정) ── 그림은 public/muscles (근육 도감 PNG), 목록·연결은 core/muscleAtlas.js
export default function MuscleBodyMap({ items }) {
  const groups = atlasByItem(items);
  const has = groups.length > 0;
  const fascia = fasciaForItems(items);
  // 부위·자세(항목)별로 묶어서 보여준다 — 한 항목의 긴장(빨강)·약화(파랑) 근육이 그 항목 아래에 같이 나온다.
  const tile = (no, kind, gk) => {
    const m = muscleById(no);
    if (!m) return null;
    return (
      <figure key={`${gk}${kind}${no}`} className="m-0 rounded-lg bg-white p-1 text-center ring-1 ring-slate-200 dark:ring-slate-300">
        <img src={muscleImageSrc(no, kind)} alt={`${m.name} ${kind === 'weak' ? '약화' : '긴장'}`} className="mx-auto block h-24 w-full object-contain" crossOrigin="anonymous" />
        <figcaption className={`text-[10px] font-black ${kind === 'weak' ? 'text-blue-700' : 'text-red-700'}`}>{m.name}</figcaption>
        <p className="px-0.5 text-[9px] leading-tight text-slate-500">{kind === 'weak' ? '강화하기' : '풀어주기'}</p>
      </figure>
    );
  };
  const names = (list) => list.map((no) => muscleById(no)?.name).filter(Boolean).join(', ');
  return (
    <Card>
      <SectionTitle aside={<span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">추정 · 측정값 아님</span>}>
        근육 경향 해부도
      </SectionTitle>
      {!has ? (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-200">기준이 있는 항목에서 주의·위험으로 나온 것이 없어 표시할 근육 경향이 없습니다.</p>
      ) : (
        <div className="space-y-4" data-testid="muscle-groups">
          {['upper', 'lower'].map((body) => {
            const list = groups.filter((g) => g.body === body);
            if (!list.length) return null; // 문제 없는 쪽(상체/하체)은 나오지 않는다
            return (
              <div key={body} data-testid={`muscle-body-${body}`}>
                <p className="mb-2 text-sm font-black text-slate-900 dark:text-white">{BODY_LABEL[body]}</p>
                <div className="space-y-4">
          {list.map((g) => (
            <div key={g.key} className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-700" data-testid={`muscle-group-${g.key}`}>
              <p className="mb-2 text-xs font-black text-slate-800 dark:text-slate-100">
                {g.region} · {g.label} {fmt(g.value)}{g.unit}{g.side ? `(${g.side} 높음)` : ''}
                <span className={`ml-1.5 ${g.level === 'risk' ? 'text-red-700' : 'text-amber-700'}`}>{g.level === 'risk' ? '위험' : '주의'}</span>
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.6fr_1fr]">
                <div className="grid grid-cols-3 gap-1.5">
                  {g.tight.map((no) => tile(no, 'tight', g.key))}
                  {g.weak.map((no) => tile(no, 'weak', g.key))}
                </div>
                <div className="space-y-2">
                  <div>
                    <p className="mb-0.5 text-xs font-black text-red-700 dark:text-red-300">빨강 · 긴장 쪽 (풀어주기)</p>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">{names(g.tight) || '해당 없음'}</p>
                  </div>
                  <div>
                    <p className="mb-0.5 text-xs font-black text-sky-700 dark:text-sky-300">파랑 · 약해지기 쉬운 쪽 (강화하기)</p>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">{names(g.weak) || '해당 없음'}</p>
                  </div>
                </div>
              </div>
            </div>
          ))}
                </div>
              </div>
            );
          })}
          <p className="text-[10px] leading-relaxed text-slate-500">이 분의 주의·위험 항목(위 근거)에서만 뽑은 경향입니다. 기준이 없는 항목은 근육에 연결하지 않습니다. 실제 근긴장은 트레이너 촉진으로 확인하세요.</p>
        </div>
      )}
      {fascia.length > 0 && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/40" data-testid="fascia-lines">
          <p className="mb-1.5 text-xs font-black text-slate-800 dark:text-slate-100">근막경선으로 보면 (같이 확인할 곳)</p>
          <ul className="space-y-2">
            {fascia.map((f) => (
              <li key={f.key} className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">
                <p className="font-bold">{f.trigger} → {f.line}</p>
                <p className="text-slate-500">{f.path}</p>
                <p>{f.why}</p>
                <p className="font-semibold text-sky-700 dark:text-sky-300">→ {f.check}</p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-500">{FASCIA_NOTE}</p>
        </div>
      )}
    </Card>
  );
}

