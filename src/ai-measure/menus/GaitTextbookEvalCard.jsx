import React, { useEffect, useMemo, useState } from 'react';
import { buildTextbookEvaluation } from '../core/gaitTextbookEval';
import { normalizeGaitMetrics } from '../core/scoring';
import { buildGaitLinks, groupLinksByItem, trustByItem, LINK_KIND_LABEL } from '../core/gaitLinkContext';
import { muscleById } from '../core/muscleAtlas';
import { aiStore } from '../../demoData';
import MuscleAtlas from './MuscleAtlas';

// [교재 기반 직접 평가 2026-12-08] 측정값 → 《관찰을 통한 보행분석》 항목 평가.
// 보행·스프린트 리포트 공용. report 한 건만 받아 스스로 계산한다.
// [측정 연계 2026-12-08] memberId 가 있으면 같은 회원의 최신 자세·ROM 결과를 읽어(gaitLinkContext.js)
//  항목마다 "자세·ROM과 일치/재확인" 한 줄만 보여 주고, 자세한 근거는 접힌 영역에 둔다. 저장하는 값은 없다.
const LEVEL = {
  risk: { color: '#f87171', label: '유의미' },
  caution: { color: '#fbbf24', label: '주의' },
};
const TRUST_COLOR = { both: '#059669', rom_support: '#2563eb', dynamic_only: '#b45309', mismatch: '#dc2626', caution: '#64748b' };

export default function GaitTextbookEvalCard({ report, memberId = null }) {
  const m = useMemo(() => normalizeGaitMetrics(report), [report]);
  const ev = useMemo(() => buildTextbookEvaluation(m, report?.orientation), [m, report]);
  const [open, setOpen] = useState(null);
  const [atlasNo, setAtlasNo] = useState(null);
  const [ctx, setCtx] = useState({ posture: [], rom: [] });

  useEffect(() => {
    if (!memberId) return undefined;
    let alive = true;
    (async () => {
      try {
        const [posture, rom] = await Promise.all([
          aiStore.ensurePostureReports(memberId),
          aiStore.ensureRomReports(memberId),
        ]);
        if (alive) setCtx({ posture: posture || [], rom: rom || [] });
      } catch (e) {
        // 연계 자료를 못 읽어도 평가 자체는 그대로 보여 준다.
        console.warn('[GaitTextbookEvalCard] 연계 자료 로딩 건너뜀:', e?.code || e?.message);
      }
    })();
    return () => { alive = false; };
  }, [memberId]);

  const linkInfo = useMemo(
    () => buildGaitLinks({ items: ev.items, m, orientation: report?.orientation || null, postureReports: ctx.posture, romReports: ctx.rom }),
    [ev.items, m, report?.orientation, ctx.posture, ctx.rom],
  );
  const linksByItem = useMemo(() => groupLinksByItem(linkInfo.links), [linkInfo.links]);
  const trust = useMemo(() => trustByItem(linkInfo.links), [linkInfo.links]);

  return (
    <div data-testid="gait-textbook-eval" className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="text-xs font-black text-slate-800 dark:text-slate-100">교재 기준 평가 · 관찰을 통한 보행분석</div>
      <p className="mt-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">{ev.summary}</p>
      <div className="mt-2 space-y-2">
        {ev.items.map((it) => {
          const lv = LEVEL[it.level] || LEVEL.caution;
          const isOpen = open === it.key;
          const links = linksByItem[it.key] || [];
          const tr = trust[it.key];
          return (
            <div key={it.key} className="rounded-lg border px-3 py-2" style={{ background: `${lv.color}1a`, borderColor: lv.color }}>
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-black text-slate-800 dark:text-slate-100">{it.title}</span>
                <span className="shrink-0 text-[11px] font-black" style={{ color: lv.color }}>{lv.label}</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">{it.verdict}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">측정값: {it.measured}</p>
              {tr && <p data-testid="gait-trust" className="mt-0.5 text-[10px] font-bold" style={{ color: TRUST_COLOR[tr.kind] }}>{tr.text}</p>}
              <button type="button" onClick={() => setOpen(isOpen ? null : it.key)}
                className="mt-1 text-[10px] font-bold text-slate-600 underline dark:text-slate-300">
                {isOpen ? '접기' : '원인 후보 · 영향 · 확인 방법'}
              </button>
              {isOpen && (
                <div className="mt-1 text-[11px] text-slate-700 dark:text-slate-200">
                  {links.length > 0 && (
                    <div data-testid="gait-link-notes" className="mb-1">
                      <p className="font-bold">같은 회원의 다른 측정</p>
                      <ul className="ml-3 list-disc">{links.map((l) => <li key={l.text}>{LINK_KIND_LABEL[l.kind] || '연계'} · {l.text}</li>)}</ul>
                      <p data-testid="gait-link-sources" className="text-[10px] text-slate-500">
                        {[linkInfo.sources.posture && `자세 ${linkInfo.sources.posture.date}`, ...linkInfo.sources.rom.map((r) => `ROM ${r.label} ${r.date}`)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  )}
                  <p className="font-bold">교재상 원인 후보</p>
                  <ul className="ml-3 list-disc">{it.causes.map((t2) => <li key={t2}>{t2}</li>)}</ul>
                  <p className="mt-1 font-bold">영향</p>
                  <ul className="ml-3 list-disc">{it.effects.map((t2) => <li key={t2}>{t2}</li>)}</ul>
                  <p className="mt-1 font-bold">확인 방법</p>
                  <ul className="ml-3 list-disc">{it.check.map((t2) => <li key={t2}>{t2}</li>)}</ul>
                  <p className="mt-1 text-[10px] text-slate-500">출처: {it.ref}</p>
                  {it.atlas.length > 0 && (
                    <div className="mt-1">
                      {it.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <ul className="mt-2 space-y-0.5 text-[10px] text-slate-500">{ev.notEvaluated.map((t) => <li key={t}>· {t}</li>)}</ul>
      {atlasNo != null && <MuscleAtlas initialNo={atlasNo} onClose={() => setAtlasNo(null)} />}
    </div>
  );
}
