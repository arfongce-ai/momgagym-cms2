import React, { useMemo, useState } from 'react';
import { buildTextbookEvaluation } from '../core/gaitTextbookEval';
import { normalizeGaitMetrics } from '../core/scoring';
import { muscleById } from '../core/muscleAtlas';
import MuscleAtlas from './MuscleAtlas';

// [교재 기반 직접 평가 2026-12-08] 측정값 → 《관찰을 통한 보행분석》 항목 평가.
// 보행·스프린트 리포트 공용. report 한 건만 받아 스스로 계산한다(저장 필드 추가 없음).
const LEVEL = {
  risk: { color: '#f87171', label: '유의미' },
  caution: { color: '#fbbf24', label: '주의' },
};

export default function GaitTextbookEvalCard({ report }) {
  const ev = useMemo(() => buildTextbookEvaluation(normalizeGaitMetrics(report), report?.orientation), [report]);
  const [open, setOpen] = useState(null);
  const [atlasNo, setAtlasNo] = useState(null);
  return (
    <div data-testid="gait-textbook-eval" className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="text-xs font-black text-slate-800 dark:text-slate-100">교재 기준 평가 · 관찰을 통한 보행분석</div>
      <p className="mt-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">{ev.summary}</p>
      <div className="mt-2 space-y-2">
        {ev.items.map((it) => {
          const lv = LEVEL[it.level] || LEVEL.caution;
          const isOpen = open === it.key;
          return (
            <div key={it.key} className="rounded-lg border px-3 py-2" style={{ background: `${lv.color}1a`, borderColor: lv.color }}>
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-black text-slate-800 dark:text-slate-100">{it.title}</span>
                <span className="shrink-0 text-[11px] font-black" style={{ color: lv.color }}>{lv.label}</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">{it.verdict}</p>
              <p className="mt-0.5 text-[10px] text-slate-500">측정값: {it.measured}</p>
              <button type="button" onClick={() => setOpen(isOpen ? null : it.key)}
                className="mt-1 text-[10px] font-bold text-slate-600 underline dark:text-slate-300">
                {isOpen ? '접기' : '원인 후보 · 영향 · 확인 방법'}
              </button>
              {isOpen && (
                <div className="mt-1 text-[11px] text-slate-700 dark:text-slate-200">
                  <p className="font-bold">교재상 원인 후보</p>
                  <ul className="ml-3 list-disc">{it.causes.map((t) => <li key={t}>{t}</li>)}</ul>
                  <p className="mt-1 font-bold">영향</p>
                  <ul className="ml-3 list-disc">{it.effects.map((t) => <li key={t}>{t}</li>)}</ul>
                  <p className="mt-1 font-bold">확인 방법</p>
                  <ul className="ml-3 list-disc">{it.check.map((t) => <li key={t}>{t}</li>)}</ul>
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
