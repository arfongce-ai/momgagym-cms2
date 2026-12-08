// ai-measure/menus/GaitPhaseGuideCard.jsx
// [2026-11-30] 보행 8단계·3가지 과제·관찰 순서 안내(접힘). 계산 없음, 용어 안내만.
import React, { useState } from 'react';
import MuscleAtlas from './MuscleAtlas';
import { muscleById } from '../core/muscleAtlas';
import { GAIT_SPEED_BOOK, GAIT_SPEED_BY_AGE, GAIT_SPEED_BY_PACE, GAIT_SPEED_BOOK_UNREAD, GAIT_PHASES, GAIT_TASKS, GAIT_STANCE_SWING_NOTE, GAIT_TERMS, GAIT_SPEED_FORMULA, GAIT_TERMINAL_DETAIL, GAIT_OLD_TERMS, GAIT_SUPPORT_SPLIT, GAIT_SPEED_EFFECT, GAIT_OPPOSITE_LEG, GAIT_MICHAUD_EVENTS, GAIT_MICHAUD_PERIODS, GAIT_MICHAUD_FACTS, GAIT_JOINT_PATTERN, GAIT_TIMING_EXAMPLE, GAIT_METRIC_PHASE_MAP, GAIT_OBSERVE_ORDER, GAIT_REF_NOTE, GAIT_TEXTBOOKS, GAIT_MUSCLE_ATLAS_NOS, GAIT_PERRY_UNITS, GAIT_PERRY_FUNCTIONS, GAIT_PERRY_FUNCTIONS_NOTE, GAIT_PERRY_ROCKERS, GAIT_PERRY_SHOCK, GAIT_PERRY_STABILITY, GAIT_PERRY_ENERGY, GAIT_PERRY_SELECTIVE, GAIT_PERRY_UNREAD, GAIT_OBS_PHASE_TABLE, GAIT_OBS_SPEEDS, GAIT_OBS_PARAMS, GAIT_OBS_AGE, GAIT_OBS_COG, GAIT_OBS_UNREAD, GAIT_WHITTLE_GRF, GAIT_WHITTLE_MOMENT, GAIT_WHITTLE_ENERGY, GAIT_WHITTLE_SIX, GAIT_WHITTLE_START_STOP, GAIT_WHITTLE_AGE, GAIT_WHITTLE_UNREAD, GAIT_RUN_PHASES, GAIT_RUN_PHASES_NOTE, GAIT_RUN_MOTION, GAIT_RUN_MUSCLES, GAIT_RUN_PRESSURE, GAIT_RUN_PACE, GAIT_RUN_CLINICAL, GAIT_RUN_UNREAD, GAIT_NAP_CYCLE, GAIT_NAP_PHASES, GAIT_NAP_CONTRACTION, GAIT_NAP_MUSCLES, GAIT_NAP_GRF, GAIT_NAP_MOMENT, GAIT_NAP_DIAGONAL, GAIT_NAP_UNREAD, GAIT_PERRY_ANKLE_SRC, GAIT_PERRY_ANKLE_SUPPORT, GAIT_PERRY_ANKLE_SUPPORT_NOTE, GAIT_PERRY_ANKLE_JOINTS, GAIT_PERRY_ANKLE_ARCS, GAIT_PERRY_ANKLE_ARCS_NOTE, GAIT_PERRY_ANKLE_PHASES, GAIT_PERRY_ANKLE_TABLES, GAIT_PERRY_ANKLE_NOTES, GAIT_PERRY_ANKLE_UNREAD, GAIT_PERRY_ANKLE_ATLAS, GAIT_PERRY_ANKLE_ATLAS_NOTE, GAIT_PERRY_ANKLE_NOTES2, GAIT_PERRY_KNEE_SRC, GAIT_PERRY_KNEE_MOTION, GAIT_PERRY_KNEE_PHASES, GAIT_PERRY_KNEE_MUSCLES, GAIT_PERRY_KNEE_NOTES, GAIT_PERRY_KNEE_UNREAD, GAIT_PERRY_HIP_SRC, GAIT_PERRY_HIP_MOTION, GAIT_PERRY_HIP_PHASES, GAIT_PERRY_HIP_MUSCLES, GAIT_PERRY_HIP_FORCES, GAIT_PERRY_HIP_NOTES, GAIT_PERRY_HIP_UNREAD, GAIT_PERRY_TRUNK_SRC, GAIT_PERRY_TRUNK_MOTION, GAIT_PERRY_TRUNK_PHASES, GAIT_PERRY_TRUNK_MUSCLES, GAIT_PERRY_TRUNK_NOTES, GAIT_PERRY_TRUNK_UNREAD, GAIT_PERRY_TRUNK_FLAGS, GAIT_WHITTLE_METHOD_SRC, GAIT_WHITTLE_VISUAL, GAIT_WHITTLE_SETUP, GAIT_WHITTLE_VIDEO, GAIT_WHITTLE_VARIABLES, GAIT_WHITTLE_FORMULAS, GAIT_WHITTLE_EQUIPMENT, GAIT_WHITTLE_CLINICAL, GAIT_WHITTLE_METHOD_UNREAD, GAIT_WHITTLE_OBS_DIRECTION, GAIT_WHITTLE_OBS_NOTE, GAIT_OBSJ_SRC, GAIT_OBSJ_HOW, GAIT_OBSJ_PHASES, GAIT_OBSJ_JOINTS, GAIT_OBSJ_ATLAS, GAIT_OBSJ_UNREAD, GAIT_OBSC3_SRC, GAIT_OBSC3_USE, GAIT_OBSC3_STEPS, GAIT_OBSC3_FLOW, GAIT_OBSC3_RULES, GAIT_OBSC3_CAUSES, GAIT_OBSC3_EXAMPLES, GAIT_OBSC3_HINTS, GAIT_OBSC3_TESTS, GAIT_OBSC3_STANCE, GAIT_OBSC3_UNREAD, GAIT_OBSA_SRC, GAIT_OBSA_LIST, GAIT_OBSA_PF_BASIC, GAIT_OBSA_PF_PHASES, GAIT_OBSA_PF_CAUSES, GAIT_OBSA_DF, GAIT_OBSA_HINTS, GAIT_OBSA_ATLAS, GAIT_OBSA_DF2, GAIT_OBSA_DF_CAUSES, GAIT_OBSA_SUP_PRO, GAIT_OBSA_MISC, GAIT_OBSA_TOES, GAIT_OBSA_KNEE_PRE, GAIT_OBSA_UNREAD, GAIT_OBSK_SRC, GAIT_OBSK_LR, GAIT_OBSK_EXFLEX, GAIT_OBSK_WOBBLE, GAIT_OBSK_HYPER, GAIT_OBSK_VV, GAIT_OBSK_CONTRA, GAIT_OBSK_HIP_PRE, GAIT_OBSK_ATLAS, GAIT_OBSK_UNREAD, GAIT_OBSH_SRC, GAIT_OBSH_LIMIT, GAIT_OBSH_LIMIT_NOTES, GAIT_OBSH_EXCESS, GAIT_OBSH_EXCESS_NOTES, GAIT_OBSH_RETURN, GAIT_OBSH_RETURN_NOTES, GAIT_OBSH_IROT, GAIT_OBSH_EROT, GAIT_OBSH_ROT_NOTES, GAIT_OBSH_ADDUCT, GAIT_OBSH_ABDUCT, GAIT_OBSH_ADD_NOTES, GAIT_OBSH_PELVIS_PRE, GAIT_OBSH_ATLAS, GAIT_OBSH_UNREAD, GAIT_OBSP_SRC, GAIT_OBSP_DEF, GAIT_OBSP_ITEMS, GAIT_OBSP_NOTES, GAIT_OBSP_ATLAS, GAIT_OBSP_UNREAD, GAIT_OBST_SRC, GAIT_OBST_DEF, GAIT_OBST_ITEMS, GAIT_OBST_NOTES, GAIT_WHITTLE_T51_SRC, GAIT_WHITTLE_T51_HEAD, GAIT_WHITTLE_T51, GAIT_WHITTLE_T51_NOTE, GAIT_WHITTLE_T51_USE, GAIT_WHITTLE_T1_SRC, GAIT_WHITTLE_T1_FEMALE, GAIT_WHITTLE_T1_MALE, GAIT_WHITTLE_T1_CHILD, GAIT_WHITTLE_T1_COLS, GAIT_WHITTLE_T1_NOTE, } from '../core/gaitTextbookRef';

function MuscleChips({ items, onOpen }) {
  if (!items || !items.length) return null;
  return (
    <span>
      {items.map((m) => {
        const nos = Array.isArray(m.no) ? m.no : [m.no];
        return <button key={m.name} type="button" onClick={() => onOpen(nos[0])} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{m.name}{m.role ? ` · ${m.role}` : ''}</button>;
      })}
    </span>
  );
}

export default function GaitPhaseGuideCard() {
  const [atlasNo, setAtlasNo] = useState(null);
  return (
    <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4" data-testid="gait-phase-guide">
      <summary className="cursor-pointer text-sm font-black text-slate-900 dark:text-white">걸음 단계 읽는 법 (트레이너 참고)</summary>
      <div className="mt-3 space-y-3 text-[11px] leading-snug text-slate-700 dark:text-slate-300">
        {GAIT_TASKS.map((t) => (
          <div key={t.key}>
            <p className="font-black text-slate-900 dark:text-white">{t.name}</p>
            <ul className="mt-1 space-y-0.5">
              {t.phases.map((pk) => {
                const p = GAIT_PHASES.find((x) => x.key === pk);
                return <li key={pk}><b>{p.name}</b> <span className="text-slate-500">({p.from === p.to ? `${p.from}%` : `${p.from}~${p.to}%`})</span> — {p.hint}<br /><span className="text-slate-500">역할: {p.purpose} · 구간: {p.edge}</span></li>;
              })}
            </ul>
          </div>
        ))}
        <p className="text-[10px] text-slate-500">{GAIT_STANCE_SWING_NOTE}</p>
        <div>
          <p className="font-black text-slate-900 dark:text-white">양다리·한쪽 다리 지지 (책 정리)</p>
          <p className="mt-1">{GAIT_SUPPORT_SPLIT.map((x) => `${x.name} 약 ${x.pct}% (${x.phases})`).join(' · ')}</p>
          <p className="text-[10px] text-slate-500">{GAIT_SPEED_EFFECT}</p>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">관찰하는 다리 ↔ 반대쪽 다리</p>
          <ul className="mt-1 space-y-0.5">
            {GAIT_OPPOSITE_LEG.map((r) => <li key={r.obs}>{r.obs} ↔ {r.opp}</li>)}
          </ul>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">말기 단계에서 책이 말하는 모습</p>
          <p className="mt-1"><b>말기 입각기</b>: {GAIT_TERMINAL_DETAIL.tst.join(' · ')}</p>
          <p><b>말기 유각기</b>: {GAIT_TERMINAL_DETAIL.tsw.join(' · ')}</p>
          <p className="text-[10px] text-slate-500">{GAIT_TERMINAL_DETAIL.note} 판정 기준이 아니라 눈으로 볼 때의 참고입니다.</p>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">예전 용어 ↔ 지금 8단계</p>
          <p className="mt-1">{GAIT_OLD_TERMS.map((x) => `${x.old} → ${x.now}`).join(' / ')}</p>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">걸음 용어</p>
          <ul className="mt-1 space-y-0.5">
            {GAIT_TERMS.map((t) => <li key={t.name}><b>{t.name}</b> — {t.desc}</li>)}
          </ul>
          <p className="mt-1 text-[10px] text-slate-500">{GAIT_SPEED_FORMULA}</p>
          <p className="text-[10px] text-slate-500">책 예시: 디딤기 약 {GAIT_TIMING_EXAMPLE.stancePct}% · 흔들기 약 {GAIT_TIMING_EXAMPLE.swingPct}% · 겹버팀 각각 약 {GAIT_TIMING_EXAMPLE.doubleSupportEachPct}% ({GAIT_TIMING_EXAMPLE.note})</p>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">입각기를 3구간으로 보는 방식 (인간의 보행)</p>
          <p className="mt-1">{GAIT_MICHAUD_EVENTS.map((e) => `${e.name} ${e.cyclePct}%`).join(' → ')} → 다음 뒤꿈치 착지 100% (보행주기 대비)</p>
          <ul className="mt-1 space-y-0.5">
            {GAIT_MICHAUD_PERIODS.map((r) => <li key={r.key}><b>{r.name}</b> ({r.from}→{r.to}) — 걷기: 입각기의 {r.stancePctWalk} · 달리기: {r.stancePctRun}<br /><span className="text-slate-500">{r.hint}</span></li>)}
          </ul>
          <ul className="mt-1 space-y-0.5 text-[10px] text-slate-500">
            {GAIT_MICHAUD_FACTS.map((f) => <li key={f}>· {f}</li>)}
          </ul>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">걷는 동안 관절 움직임 모양 (책 그래프)</p>
          <ul className="mt-1 space-y-0.5">
            {GAIT_JOINT_PATTERN.map((j) => <li key={j.joint}><b>{j.joint}</b> — {j.shape}</li>)}
          </ul>
          <p className="text-[10px] text-slate-500">모양만 정리했고 숫자 기준은 아닙니다.</p>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">이 리포트의 수치는 어느 단계?</p>
          <ul className="mt-1 space-y-0.5">
            {GAIT_METRIC_PHASE_MAP.map((r) => <li key={r.metric}><b>{r.metric}</b> → {r.phases} · {r.note}</li>)}
          </ul>
        </div>
        <div>
          <p className="font-black text-slate-900 dark:text-white">눈으로 볼 때 순서 (발 → 위로)</p>
          <ul className="mt-1 space-y-0.5">
            {GAIT_OBSERVE_ORDER.map((r) => <li key={r.part}><b>{r.part}</b> — {r.look}</li>)}
          </ul>
        </div>
        <div data-testid="gait-perry-ch3">
          <p className="font-black text-slate-900 dark:text-white">걸음의 기본 기능 (Perry 3장)</p>
          <ul className="mt-1 space-y-0.5">
            {GAIT_PERRY_UNITS.map((u) => <li key={u.key}><b>{u.name}</b> — {u.desc}</li>)}
          </ul>
          <p className="mt-1">이동 단위의 4가지 기능: {GAIT_PERRY_FUNCTIONS.join(' · ')}</p>
          <p className="text-[10px] text-slate-500">{GAIT_PERRY_FUNCTIONS_NOTE}</p>
          <p className="mt-2 font-black text-slate-900 dark:text-white">발이 굴러가는 4가지 축 (락커)</p>
          <ul className="mt-1 space-y-1">
            {GAIT_PERRY_ROCKERS.map((r) => <li key={r.key}><b>{r.name}</b> <span className="text-slate-500">({r.when})</span> — {r.desc}<br /><MuscleChips items={r.muscles} onOpen={setAtlasNo} /></li>)}
          </ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">충격 흡수</p>
          <ul className="mt-1 space-y-1">
            {GAIT_PERRY_SHOCK.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}<br /><MuscleChips items={x.muscles} onOpen={setAtlasNo} /></li>)}
          </ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">서 있을 때·걸을 때 안정</p>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_STABILITY.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">에너지 보존</p>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_ENERGY.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">단계별 선택적 근 조절 (그림 3-36·3-37)</p>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_SELECTIVE.map((x) => <li key={x.when}><b>{x.when}</b> — {x.desc}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">{GAIT_PERRY_UNREAD}</p>
        </div>
        <div data-testid="gait-obs-ch2">
          <p className="font-black text-slate-900 dark:text-white">단계별 관절 각도·근 활동 (관찰을 통한 보행분석 표 2.8~2.15)</p>
          {GAIT_OBS_PHASE_TABLE.map((ph) => (
            <div key={ph.key} className="mt-1">
              <p><b>{ph.name}</b> <span className="text-slate-500">({ph.pct})</span></p>
              <ul className="space-y-0.5">
                {ph.rows.map((r) => <li key={r.joint}>{r.joint} —{r.value ? ` ${r.value}` : ''}{r.act ? ` · ${r.act}` : ''} <MuscleChips items={r.muscles} onOpen={setAtlasNo} /></li>)}
              </ul>
            </div>
          ))}
          <p className="mt-2 font-black text-slate-900 dark:text-white">보행속도 예시 (표 2.7)</p>
          <p className="mt-1">{GAIT_OBS_SPEEDS.map((x) => `${x.what} ${x.mpm}${x.kmh ? ` (${x.kmh})` : ''}`).join(' / ')}</p>
          <p className="mt-2 font-black text-slate-900 dark:text-white">보행 파라미터</p>
          <ul className="mt-1 space-y-0.5">{GAIT_OBS_PARAMS.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <ul className="mt-1 space-y-0.5">{GAIT_OBS_AGE.map((x) => <li key={x.who}><b>{x.who}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">몸통(패신저) 움직임과 보행의 결정요인</p>
          <ul className="mt-1 space-y-0.5">{GAIT_OBS_COG.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">책 서술이며 판정 기준이 아닙니다. {GAIT_OBS_UNREAD}</p>
        </div>
        <div data-testid="gait-run-ch18">
          <p className="font-black text-slate-900 dark:text-white">달리기 (Perry 18장)</p>
          <p className="mt-1">{GAIT_RUN_PHASES.map((p) => `${p.name} — ${p.desc}`).join(' / ')}</p>
          <p className="text-[10px] text-slate-500">{GAIT_RUN_PHASES_NOTE}</p>
          <ul className="mt-1 space-y-0.5">{GAIT_RUN_MOTION.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">단계별 근 조절</p>
          <ul className="mt-1 space-y-1">{GAIT_RUN_MUSCLES.map((x) => <li key={x.when}><b>{x.when}</b> — {x.desc}<br /><MuscleChips items={x.muscles} onOpen={setAtlasNo} /></li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">발의 압력</p>
          <ul className="mt-1 space-y-0.5">{GAIT_RUN_PRESSURE.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">속도의 효과</p>
          <ul className="mt-1 space-y-0.5">{GAIT_RUN_PACE.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">임상적 의미</p>
          <ul className="mt-1 space-y-0.5">{GAIT_RUN_CLINICAL.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">책 서술이며 판정 기준이 아닙니다. {GAIT_RUN_UNREAD}</p>
        </div>
        <div data-testid="gait-whittle-p52">
          <p className="font-black text-slate-900 dark:text-white">지면반발력·에너지·보행의 6요소 (휘틀 p.52~66)</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_GRF.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_MOMENT.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_ENERGY.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">보행의 6요소(Saunders)</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_SIX.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">보행 개시와 정지</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_START_STOP.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">나이에 따른 보행</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_AGE.map((x) => <li key={x.who}><b>{x.who}</b> — {x.desc}</li>)}</ul>
          <div data-testid="gait-whittle-t1" className="mt-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
            <p className="font-black text-slate-900 dark:text-white">표 1 보행변수의 정상 범위</p>
            <p className="text-[10px] text-slate-500">{GAIT_WHITTLE_T1_SRC}</p>
            {[['여자', GAIT_WHITTLE_T1_FEMALE], ['남자', GAIT_WHITTLE_T1_MALE]].map(([label, rows]) => (
              <div key={label} className="mt-1 overflow-x-auto">
                <p className="font-bold">{label} (연령 년)</p>
                <table className="w-full text-[10px]">
                  <thead><tr><th className="text-left">연령</th>{GAIT_WHITTLE_T1_COLS.map((c) => <th key={c} className="text-left">{c}</th>)}</tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}–{r[2]}</td><td>{r[3].toFixed(2)}–{r[4].toFixed(2)}</td><td>{r[5].toFixed(2)}–{r[6].toFixed(2)}</td><td>{r[7].toFixed(2)}–{r[8].toFixed(2)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            ))}
            <details className="mt-1">
              <summary className="cursor-pointer font-bold">아동(1~12세)</summary>
              <table className="w-full text-[10px]">
                <thead><tr><th className="text-left">연령</th>{GAIT_WHITTLE_T1_COLS.map((c) => <th key={c} className="text-left">{c}</th>)}</tr></thead>
                <tbody>{GAIT_WHITTLE_T1_CHILD.map((r) => (
                  <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}–{r[2]}</td><td>{r[3].toFixed(2)}–{r[4].toFixed(2)}</td><td>{r[5].toFixed(2)}–{r[6].toFixed(2)}</td><td>{r[7].toFixed(2)}–{r[8].toFixed(2)}</td></tr>
                ))}</tbody>
              </table>
            </details>
            <p className="mt-1 text-[10px] text-slate-500">{GAIT_WHITTLE_T1_NOTE}</p>
          </div>
          <p className="mt-1 text-[10px] text-slate-500">책 서술이며 판정 기준이 아닙니다. {GAIT_WHITTLE_UNREAD}</p>
        </div>
        <div data-testid="gait-napier-run">
          <p className="font-black text-slate-900 dark:text-white">달리기의 과학 (p.14~15, 18~19, 46~49)</p>
          <ul className="mt-1 space-y-0.5">{GAIT_NAP_CYCLE.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">4개 단계</p>
          <ul className="mt-1 space-y-0.5">{GAIT_NAP_PHASES.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">근육 수축의 종류</p>
          <ul className="mt-1 space-y-0.5">{GAIT_NAP_CONTRACTION.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <ul className="mt-1 space-y-1">{GAIT_NAP_MUSCLES.map((x) => <li key={x.when}><b>{x.when}</b> — {x.desc}<br /><MuscleChips items={x.muscles} onOpen={setAtlasNo} /></li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">지면반력과 에너지</p>
          <ul className="mt-1 space-y-0.5">{GAIT_NAP_GRF.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">모멘트</p>
          <ul className="mt-1 space-y-0.5">{GAIT_NAP_MOMENT.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">대각선 탄성 지지</p>
          <ul className="mt-1 space-y-0.5">{GAIT_NAP_DIAGONAL.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">책 서술이며 판정 기준이 아닙니다. {GAIT_NAP_UNREAD}</p>
        </div>
        <div data-testid="gait-speed-book">
          <p className="font-black text-slate-900 dark:text-white">{GAIT_SPEED_BOOK.title}</p>
          <ul className="mt-1 space-y-0.5">{GAIT_SPEED_BOOK.desc.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 rounded-lg bg-slate-50 p-2 text-[11px] dark:bg-slate-800">{GAIT_SPEED_BOOK.formula}</p>
          <ul className="mt-1 space-y-0.5">{GAIT_SPEED_BOOK.notes.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-black text-slate-900 dark:text-white">성별·나이별 평균 보행 속도 (km/h, 95% 범위)</p>
          <p className="text-[10px] text-slate-500">{GAIT_SPEED_BY_AGE.scope} · {GAIT_SPEED_BY_AGE.source}</p>
          <table className="mt-1 w-full text-[11px]">
            <thead><tr className="text-left"><th>나이</th><th>남성</th><th>여성</th></tr></thead>
            <tbody>{GAIT_SPEED_BY_AGE.rows.map((r) => (
              <tr key={r.age}><td className="font-bold">{r.age}</td>
                <td>{r.m.kmh} ({r.m.kmhCi[0]}-{r.m.kmhCi[1]})</td>
                <td>{r.w.kmh} ({r.w.kmhCi[0]}-{r.w.kmhCi[1]})</td></tr>
            ))}</tbody>
          </table>
          <p className="mt-1">{GAIT_SPEED_BY_AGE.note}</p>
          <p className="mt-2 font-black text-slate-900 dark:text-white">걷는 강도별 평균</p>
          <p className="text-[10px] text-slate-500">{GAIT_SPEED_BY_PACE.scope} · {GAIT_SPEED_BY_PACE.source}</p>
          <ul className="mt-1 space-y-0.5">{GAIT_SPEED_BY_PACE.paces.map((x) => (
            <li key={x.pace}><b>{x.pace}</b> — {x.kmh} km/h ({x.n}명){x.cadence ? ` · 케이던스 ${x.cadence}` : ''}{x.mets ? ` · ${x.mets} METs` : ''}{x.hrmax ? ` · %HRmax ${x.hrmax}` : ''}{x.vo2 ? ` · 산소 소모량 ${x.vo2} ml/kg/min` : ''}</li>
          ))}</ul>
          <p className="mt-1 font-bold">성별 차이(책 정리)</p>
          <ul className="mt-0.5 space-y-0.5">{GAIT_SPEED_BY_PACE.sex.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">건강한 사람의 평균 참고값이며 개인 판정 기준이 아닙니다. {GAIT_SPEED_BOOK_UNREAD}</p>
        </div>
        <div data-testid="gait-perry-ankle">
          <p className="font-black text-slate-900 dark:text-white">발목관절-발 복합체 <span className="text-[10px] font-normal text-slate-500">{GAIT_PERRY_ANKLE_SRC}</span></p>
          <p className="mt-1">{GAIT_PERRY_ANKLE_SUPPORT_NOTE}</p>
          <ul className="mt-0.5 space-y-0.5">{GAIT_PERRY_ANKLE_SUPPORT.map((x) => <li key={x.term}>· <b>{x.term}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-bold">관절</p>
          <ul className="mt-0.5 space-y-0.5">{GAIT_PERRY_ANKLE_JOINTS.map((x) => <li key={x.name}>· <b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-bold">발목 동작 4개 호</p>
          <ul className="mt-0.5 space-y-0.5">{GAIT_PERRY_ANKLE_ARCS.map((x) => <li key={x.arc}>· <b>{x.arc}</b> ({x.phase}) — {x.desc}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">{GAIT_PERRY_ANKLE_ARCS_NOTE}</p>
          <p className="mt-2 font-bold">시기별 발목 동작·기능</p>
          <div className="mt-1 overflow-x-auto"><table className="w-full text-[11px]"><thead><tr className="text-left text-slate-500"><th className="pr-2">시기</th><th className="pr-2">주기</th><th className="pr-2">동작</th><th className="pr-2">기능</th><th>주요 근육</th></tr></thead>
            <tbody>{GAIT_PERRY_ANKLE_PHASES.map((x) => (
              <tr key={x.phase} className="border-t border-slate-100 dark:border-slate-800 align-top"><td className="pr-2 font-bold">{x.phase}</td><td className="pr-2">{x.gc}</td><td className="pr-2">{x.motion}</td><td className="pr-2">{x.fn}</td><td>{x.muscles}</td></tr>
            ))}</tbody></table></div>
          <p className="mt-2 font-bold">근육 횡단면적·모멘트 팔 (책 표)</p>
          {GAIT_PERRY_ANKLE_TABLES.map((t) => (
            <div key={t.id} className="mt-1">
              <p className="text-[11px] font-bold">{t.id} {t.title}</p>
              <ul className="space-y-0.5">{t.rows.map((r) => <li key={r.name}>· {r.name} — 단면적 {r.cm2} cm² · 모멘트 팔 {r.arm == null ? (r.armNote || '-') : `${r.arm} cm`}{GAIT_PERRY_ANKLE_ATLAS[r.name] && muscleById(GAIT_PERRY_ANKLE_ATLAS[r.name]) ? <button type="button" onClick={() => setAtlasNo(GAIT_PERRY_ANKLE_ATLAS[r.name])} className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">도감</button> : null}</li>)}</ul>
            </div>
          ))}
          <ul className="mt-1 space-y-0.5">{[...GAIT_PERRY_ANKLE_NOTES, ...GAIT_PERRY_ANKLE_NOTES2].map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">{GAIT_PERRY_ANKLE_ATLAS_NOTE}</p>
          <p className="mt-1 text-[10px] text-slate-500">건강한 사람 기준의 책 값이며 개인 판정 기준이 아닙니다. {GAIT_PERRY_ANKLE_UNREAD}</p>
        </div>
        <div data-testid="gait-perry-knee">
          <p className="font-black text-slate-900 dark:text-white">무릎관절 <span className="text-[10px] font-normal text-slate-500">{GAIT_PERRY_KNEE_SRC}</span></p>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_KNEE_MOTION.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-bold">시기별 무릎 동작·기능</p>
          <div className="mt-1 overflow-x-auto"><table className="w-full text-[11px]"><thead><tr className="text-left text-slate-500"><th className="pr-2">시기</th><th className="pr-2">주기</th><th className="pr-2">동작</th><th className="pr-2">기능</th><th>주요 근육</th></tr></thead>
            <tbody>{GAIT_PERRY_KNEE_PHASES.map((x) => (
              <tr key={x.phase} className="border-t border-slate-100 dark:border-slate-800 align-top"><td className="pr-2 font-bold">{x.phase}</td><td className="pr-2">{x.gc}</td><td className="pr-2">{x.motion}</td><td className="pr-2">{x.fn}</td><td>{x.muscles}</td></tr>
            ))}</tbody></table></div>
          <p className="mt-2 font-bold">무릎에 쓰이는 근육</p>
          <ul className="mt-0.5 space-y-1">{GAIT_PERRY_KNEE_MUSCLES.map((m) => (
            <li key={m.name}>· <b>{m.name}</b> — {m.role}{' '}
              {m.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </li>
          ))}</ul>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_KNEE_NOTES.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">건강한 사람 기준의 책 서술이며 개인 판정 기준이 아닙니다. {GAIT_PERRY_KNEE_UNREAD}</p>
        </div>
        <div data-testid="gait-perry-hip">
          <p className="font-black text-slate-900 dark:text-white">엉덩관절 <span className="text-[10px] font-normal text-slate-500">{GAIT_PERRY_HIP_SRC}</span></p>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_HIP_MOTION.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-bold">시기별 넙다리 각도·기능</p>
          <div className="mt-1 overflow-x-auto"><table className="w-full text-[11px]"><thead><tr className="text-left text-slate-500"><th className="pr-2">시기</th><th className="pr-2">주기</th><th className="pr-2">넙다리</th><th className="pr-2">기능</th><th>주요 근육</th></tr></thead>
            <tbody>{GAIT_PERRY_HIP_PHASES.map((x) => (
              <tr key={x.phase} className="border-t border-slate-100 dark:border-slate-800 align-top"><td className="pr-2 font-bold">{x.phase}</td><td className="pr-2">{x.gc}</td><td className="pr-2">{x.thigh}</td><td className="pr-2">{x.fn}</td><td>{x.muscles}</td></tr>
            ))}</tbody></table></div>
          <p className="mt-2 font-bold">엉덩관절에 쓰이는 근육</p>
          <ul className="mt-0.5 space-y-1">{GAIT_PERRY_HIP_MUSCLES.map((m) => (
            <li key={m.name}>· <b>{m.name}</b> — {m.role}{' '}
              {m.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </li>
          ))}</ul>
          <p className="mt-2 font-bold">힘(모멘트)</p>
          <ul className="mt-0.5 space-y-0.5">{GAIT_PERRY_HIP_FORCES.map((t) => <li key={t}>· {t}</li>)}</ul>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_HIP_NOTES.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">건강한 사람 기준의 책 서술이며 개인 판정 기준이 아닙니다. {GAIT_PERRY_HIP_UNREAD}</p>
        </div>
        <div data-testid="gait-perry-trunk">
          <p className="font-black text-slate-900 dark:text-white">머리·체간·골반 <span className="text-[10px] font-normal text-slate-500">{GAIT_PERRY_TRUNK_SRC}</span></p>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_TRUNK_MOTION.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-bold">시기별 골반·체간 움직임</p>
          <div className="mt-1 overflow-x-auto"><table className="w-full text-[11px]"><thead><tr className="text-left text-slate-500"><th className="pr-2">시기</th><th className="pr-2">주기</th><th className="pr-2">움직임</th><th>참고</th></tr></thead>
            <tbody>{GAIT_PERRY_TRUNK_PHASES.map((x) => (
              <tr key={x.phase} className="border-t border-slate-100 dark:border-slate-800 align-top"><td className="pr-2 font-bold">{x.phase}</td><td className="pr-2">{x.gc}</td><td className="pr-2">{x.move}</td><td>{x.note}</td></tr>
            ))}</tbody></table></div>
          <p className="mt-2 font-bold">체간·골반에 쓰이는 근육</p>
          <ul className="mt-0.5 space-y-1">{GAIT_PERRY_TRUNK_MUSCLES.map((m) => (
            <li key={m.name}>· <b>{m.name}</b> — {m.role}{' '}
              {m.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </li>
          ))}</ul>
          <ul className="mt-1 space-y-0.5">{GAIT_PERRY_TRUNK_NOTES.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-1 text-[10px] text-slate-500">건강한 사람 기준의 책 서술이며 개인 판정 기준이 아닙니다. {GAIT_PERRY_TRUNK_UNREAD} {GAIT_PERRY_TRUNK_FLAGS.join(' ')}</p>
        </div>
        <div data-testid="gait-whittle-method">
          <p className="font-black text-slate-900 dark:text-white">보행 측정·평가 방법 <span className="text-[10px] font-normal text-slate-500">{GAIT_WHITTLE_METHOD_SRC}</span></p>
          <p className="mt-2 font-bold">눈으로 보는 분석</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_VISUAL.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-bold">비정상 보행별 관찰 방향</p>
          <p className="text-[10px] text-slate-500">{GAIT_WHITTLE_OBS_NOTE}</p>
          <ul className="mt-1 grid grid-cols-1 gap-0.5 sm:grid-cols-2">{GAIT_WHITTLE_OBS_DIRECTION.map((x) => <li key={x.name}>· {x.name} — <b>{x.dir}</b></li>)}</ul>
          <p className="mt-2 font-bold">측정 환경</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_SETUP.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-bold">영상 기록</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_VIDEO.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-bold">시간·공간 변수</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_VARIABLES.map((t) => <li key={t}>· {t}</li>)}</ul>
          <p className="mt-2 font-bold">계산 공식</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_FORMULAS.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-bold">측정 장비</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_EQUIPMENT.map((x) => <li key={x.name}><b>{x.name}</b> — {x.desc}</li>)}</ul>
          <p className="mt-2 font-bold">임상 적용</p>
          <ul className="mt-1 space-y-0.5">{GAIT_WHITTLE_CLINICAL.map((t) => <li key={t}>· {t}</li>)}</ul>
          <div data-testid="gait-whittle-t51" className="mt-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
            <p className="font-black text-slate-900 dark:text-white">표 5-1 일반적인 비정상 보행, 가능한 원인 및 입증을 위해 필요한 근거</p>
            <p className="text-[10px] text-slate-500">{GAIT_WHITTLE_T51_SRC}</p>
            <p className="text-[10px] text-slate-500">열 머리글(책 인쇄 그대로): {GAIT_WHITTLE_T51_HEAD.gait} / {GAIT_WHITTLE_T51_HEAD.cause} / {GAIT_WHITTLE_T51_HEAD.proof}</p>
            {GAIT_WHITTLE_T51.map((row) => (
              <div key={row.gait} className="mt-1 rounded border border-slate-100 p-1.5 dark:border-slate-800">
                <p className="font-bold">{row.gait}</p>
                <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300">가능한 원인</p>
                <ul className="ml-3 list-disc">{row.causes.map((t) => <li key={t}>{t}</li>)}</ul>
                <p className="text-[10px] font-bold text-slate-600 dark:text-slate-300">입증 근거(근전도·모멘트)</p>
                <ul className="ml-3 list-disc">{row.proofs.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <p className="mt-1 text-[10px] text-slate-500">{GAIT_WHITTLE_T51_NOTE}</p>
            <p className="text-[10px] text-slate-500">{GAIT_WHITTLE_T51_USE}</p>
          </div>
          <p className="mt-1 text-[10px] text-slate-500">책 서술이며 개인 판정 기준이 아닙니다. {GAIT_WHITTLE_METHOD_UNREAD}</p>
        </div>
        <div data-testid="gait-obs-joints" className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] dark:border-slate-700">
          <div className="font-bold">관절별 보행 구간 정리</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBSJ_SRC}</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBSJ_HOW}</div>
          {Object.entries(GAIT_OBSJ_JOINTS).map(([k, j]) => (
            <details key={k} className="mt-1">
              <summary className="cursor-pointer font-bold">{j.name} ({j.pages})</summary>
              <ul className="ml-3 list-disc">
                {j.rows.map((r) => (
                  <li key={k + r.gc}>
                    <b>{r.gc}</b> {r.rom}{r.moment !== '-' ? ' / 모멘트: ' + r.moment : ''}{r.muscle !== '-' ? ' / 근육: ' + r.muscle : ''}{r.fs !== '-' ? ' / 의미: ' + r.fs : ''}
                  </li>
                ))}
              </ul>
            </details>
          ))}
          <div className="mt-1 text-[10px] text-slate-500">구간: {GAIT_OBSJ_PHASES.join(' · ')}</div>
          {GAIT_OBSJ_ATLAS.map((g) => (
            <div key={g.name} className="mt-1">
              <span className="mr-1 text-[10px] font-bold">{g.name}</span>
              {g.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </div>
          ))}
          <div className="mt-1 text-[10px] text-slate-500">{GAIT_OBSJ_UNREAD}</div>
        </div>
        <div data-testid="gait-obs-ch3" className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] dark:border-slate-700">
          <div className="font-bold">관찰 보행분석 진행 순서 · 힌트 {GAIT_OBSC3_HINTS.length}개</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBSC3_SRC}</div>
          <ul className="mt-1 space-y-0.5">{GAIT_OBSC3_USE.map((t) => <li key={t}>· {t}</li>)}</ul>
          <details className="mt-1"><summary className="cursor-pointer font-bold">3단계 문제해결</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSC3_STEPS.map((x) => <li key={x.no}><b>{x.no}. {x.name}</b> — {x.note}</li>)}</ul>
            <ol className="ml-4 mt-1 list-decimal">{GAIT_OBSC3_FLOW.map((t) => <li key={t}>{t}</li>)}</ol>
            <ul className="ml-3 mt-1 list-disc">{GAIT_OBSC3_RULES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">원인 5개 범주 · 예시</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSC3_CAUSES.map((x) => <li key={x.name}><b>{x.name}</b> — {x.note}</li>)}</ul>
            <ul className="ml-3 mt-1 list-disc">{GAIT_OBSC3_EXAMPLES.map((x) => <li key={x.title}><b>{x.title}</b> — {x.body}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">힌트 {GAIT_OBSC3_HINTS.length}개</summary>
            <ol className="ml-4 list-decimal">{GAIT_OBSC3_HINTS.map((h) => <li key={h.no}><b>{h.name}</b> — {h.body}</li>)}</ol>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">검사 · 한쪽 다리 지지 체크</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSC3_TESTS.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="mt-1 font-bold">{GAIT_OBSC3_STANCE.title}</p>
            <p>{GAIT_OBSC3_STANCE.note}</p>
            <ul className="ml-3 list-disc">{GAIT_OBSC3_STANCE.items.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <div className="mt-1 text-[10px] text-slate-500">{GAIT_OBSC3_UNREAD}</div>
        </div>
        <div data-testid="gait-obs-ankle" className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] dark:border-slate-700">
          <div className="font-bold">족관절·발가락 비정상 운동 12가지</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBSA_SRC}</div>
          <details className="mt-1"><summary className="cursor-pointer font-bold">12가지 정의</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSA_LIST.map((x) => <li key={x.name}><b>{x.name}</b> — {x.body}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과도한 저굴: 보행 단계별 영향</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSA_PF_BASIC.map((t) => <li key={t}>{t}</li>)}</ul>
            {GAIT_OBSA_PF_PHASES.map((g) => (
              <div key={g.phase} className="mt-1"><p className="font-bold">{g.phase}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과도한 저굴: 원인</summary>
            {GAIT_OBSA_PF_CAUSES.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과도한 배굴: 단계별 영향</summary>
            <ul className="ml-3 list-disc">{[...GAIT_OBSA_DF, ...GAIT_OBSA_DF2].map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과도한 배굴: 원인</summary>
            {GAIT_OBSA_DF_CAUSES.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과도한 회외(내반) · 회내(외반)</summary>
            {GAIT_OBSA_SUP_PRO.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">발꿈치 · 발가락 끌기 · 반대측 발돋움</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSA_MISC.map((x) => <li key={x.name}><b>{x.name}</b> — 원인: {x.cause} 영향: {x.effect}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">발가락 3가지 비정상 운동 (5.2)</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSA_TOES.map((x) => <li key={x.name}><b>{x.name}</b> — 원인: {x.cause}{x.effect ? ' 영향: ' + x.effect : ''}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">슬관절 7가지 (5.3 시작)</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSA_KNEE_PRE.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">임상 힌트 · 주목</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSA_HINTS.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          {GAIT_OBSA_ATLAS.map((g) => (
            <div key={g.name} className="mt-1">
              <span className="mr-1 text-[10px] font-bold">{g.name}</span>
              {g.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </div>
          ))}
          <div className="mt-1 text-[10px] text-slate-500">{GAIT_OBSA_UNREAD}</div>
        </div>
        <div data-testid="gait-obs-knee" className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] dark:border-slate-700">
          <div className="font-bold">슬관절 7가지 비정상 운동 (5.3) · 고관절 시작 (5.4)</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBSK_SRC}</div>
          <details className="mt-1"><summary className="cursor-pointer font-bold">굴곡제한 (5.3.1)</summary>
            {GAIT_OBSK_LR.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과도한 굴곡 (5.3.2)</summary>
            {GAIT_OBSK_EXFLEX.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">동요 (5.3.3)</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSK_WOBBLE.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과신전·급격한 신전 (5.3.4)</summary>
            {GAIT_OBSK_HYPER.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">외반·내반 (5.3.5)</summary>
            {GAIT_OBSK_VV.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">반대측 슬관절 굴곡 (5.3.6)</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSK_CONTRA.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">고관절 7가지 시작 (5.4)</summary>
            <ul className="ml-3 list-disc">{GAIT_OBSK_HIP_PRE.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          {GAIT_OBSK_ATLAS.map((g) => (
            <div key={g.name} className="mt-1">
              <span className="mr-1 text-[10px] font-bold">{g.name}</span>
              {g.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </div>
          ))}
          <div className="mt-1 text-[10px] text-slate-500">{GAIT_OBSK_UNREAD}</div>
        </div>
        <div data-testid="gait-obs-hip" className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] dark:border-slate-700">
          <div className="font-bold">고관절 7가지 비정상 운동 (5.4) · 골반 시작 (5.5)</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBSH_SRC}</div>
          <details className="mt-1"><summary className="cursor-pointer font-bold">굴곡제한 (5.4.1)</summary>
            {GAIT_OBSH_LIMIT.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <ul className="mt-1 ml-3 list-disc">{GAIT_OBSH_LIMIT_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">과도한 굴곡 (5.4.2)</summary>
            {GAIT_OBSH_EXCESS.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <ul className="mt-1 ml-3 list-disc">{GAIT_OBSH_EXCESS_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">되돌림 움직임 (5.4.3)</summary>
            {GAIT_OBSH_RETURN.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <ul className="mt-1 ml-3 list-disc">{GAIT_OBSH_RETURN_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">내회전·외회전 (5.4.4~5.4.5)</summary>
            {GAIT_OBSH_IROT.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            {GAIT_OBSH_EROT.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <ul className="mt-1 ml-3 list-disc">{GAIT_OBSH_ROT_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">내전·외전 (5.4.6~5.4.7)</summary>
            {GAIT_OBSH_ADDUCT.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            {GAIT_OBSH_ABDUCT.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <ul className="mt-1 ml-3 list-disc">{GAIT_OBSH_ADD_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">골반 비정상 운동 시작 (5.5, p.167)</summary>
            {GAIT_OBSH_PELVIS_PRE.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          {GAIT_OBSH_ATLAS.map((g) => (
            <div key={g.name} className="mt-1">
              <span className="mr-1 text-[10px] font-bold">{g.name}</span>
              {g.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </div>
          ))}
          <div className="mt-1 text-[10px] text-slate-500">{GAIT_OBSH_UNREAD}</div>
        </div>
        <div data-testid="gait-obs-pelvis" className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] dark:border-slate-700">
          <div className="font-bold">골반 9가지 비정상 운동 (5.5)</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBSP_SRC}</div>
          <details className="mt-1"><summary className="cursor-pointer font-bold">정의 (p.167~168, 앞 3가지는 고관절 섹션 아래)</summary>
            {GAIT_OBSP_DEF.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">원인·영향 (5.5.1~5.5.9)</summary>
            {GAIT_OBSP_ITEMS.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <ul className="mt-1 ml-3 list-disc">{GAIT_OBSP_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
          {GAIT_OBSP_ATLAS.map((g) => (
            <div key={g.name} className="mt-1">
              <span className="mr-1 text-[10px] font-bold">{g.name}</span>
              {g.atlas.map((no) => { const a = muscleById(no); return a ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{a.name} 도감</button> : null; })}
            </div>
          ))}
          <div className="mt-1 text-[10px] text-slate-500">{GAIT_OBSP_UNREAD}</div>
        </div>
        <div data-testid="gait-obs-trunk" className="mt-2 rounded-lg border border-slate-200 p-2 text-[11px] dark:border-slate-700">
          <div className="font-bold">체간 5가지 비정상 운동 (5.6)</div>
          <div className="text-[10px] text-slate-500">{GAIT_OBST_SRC}</div>
          <details className="mt-1"><summary className="cursor-pointer font-bold">정의 (p.173~174)</summary>
            {GAIT_OBST_DEF.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
          </details>
          <details className="mt-1"><summary className="cursor-pointer font-bold">원인·영향 (5.6.1~5.6.5)</summary>
            {GAIT_OBST_ITEMS.map((g) => (
              <div key={g.name} className="mt-1"><p className="font-bold">{g.name}</p>
                <ul className="ml-3 list-disc">{g.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
            ))}
            <ul className="mt-1 ml-3 list-disc">{GAIT_OBST_NOTES.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
        </div>
        <div data-testid="gait-muscle-links">
          <p className="font-black text-slate-900 dark:text-white">걸음에 쓰이는 근육 (근육 도감 연결)</p>
          {GAIT_MUSCLE_ATLAS_NOS.map((g) => (
            <p key={g.group} className="mt-1"><b>{g.group}</b>{' '}
              {g.nos.map((no) => { const m = muscleById(no); return m ? <button key={no} type="button" onClick={() => setAtlasNo(no)} className="mr-1 mt-0.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{m.name}</button> : null; })}
            </p>
          ))}
          <p className="mt-1 text-[10px] text-slate-500">자세 체형의 근육 경향 그림과 같은 도감입니다.</p>
        </div>
        <p className="text-[10px] text-slate-500">{GAIT_REF_NOTE}<br />참고 교재: {GAIT_TEXTBOOKS.join(' · ')}</p>
      </div>
      {atlasNo != null && <MuscleAtlas initialNo={atlasNo} onClose={() => setAtlasNo(null)} />}
    </details>
  );
}
