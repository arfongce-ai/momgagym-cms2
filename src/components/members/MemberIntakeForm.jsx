// components/members/MemberIntakeForm.jsx
// 회원 문진 입력 폼 — 신규등록(MemberRegister)과 회원상세(MemberDetail)가 같이 쓴다.
//  · 섹션 A(공통)는 동의 없이, 섹션 B(통증·부상·안전 스크리닝=건강정보)는 동의 체크 후에만 열린다.
//  · 값은 memberIntake.js 의 키 그대로(저장 시 normalizeIntake 가 한 번 더 정리).
import {
  GOAL_OPTIONS, WORK_PATTERN_OPTIONS, LEVEL_OPTIONS, SPORT_OPTIONS, MOVEMENT_OPTIONS,
  HABIT_OPTIONS, FOOTWEAR_OPTIONS, HAND_FOOT_OPTIONS, PAIN_AREA_OPTIONS, SIDE_OPTIONS,
  PAIN_LEVEL_OPTIONS, PAIN_TIMING_OPTIONS, PAIN_QUALITY_OPTIONS, HISTORY_OPTIONS,
  HISTORY_WINDOW_OPTIONS, HISTORY_CLEARED_OPTIONS, SCREENING_ITEMS, ageFromBirthDate,
} from '../../ai-measure/core/memberIntake';

const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// 선택지 한 칸. 복수 선택은 네모 체크박스, 하나만 고르는 문항(single)은 동그라미 라디오 모양으로 보여
// 어두운 화면에서도 "눌렀는지"가 한눈에 보이게 한다. (aria-pressed 는 그대로 유지)
function Chip({ on, onClick, children, tone = 'amber', testId, single = false }) {
  const rose = tone === 'rose';
  const onCls = rose
    ? 'border-rose-500 bg-rose-50 dark:bg-rose-500/20 text-rose-900 dark:text-rose-50'
    : 'border-amber-500 bg-amber-50 dark:bg-amber-500/20 text-slate-900 dark:text-amber-50';
  const offCls = 'border-slate-300 dark:border-slate-500 bg-white dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 hover:border-slate-500 dark:hover:border-slate-300';
  const markOn = rose ? 'bg-rose-500 border-rose-500' : 'bg-amber-500 border-amber-500';
  return (
    <button type="button" aria-pressed={on} data-testid={testId} onClick={onClick}
      className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg border-2 text-[13px] leading-snug text-left transition-colors active:scale-[0.98] ${on ? `${onCls} font-semibold` : `${offCls} font-medium`}`}>
      <span aria-hidden="true"
        className={`shrink-0 w-[18px] h-[18px] border-2 flex items-center justify-center ${single ? 'rounded-full' : 'rounded-[5px]'} ${on ? markOn : 'border-slate-400 dark:border-slate-300 bg-transparent'}`}>
        {on && (single
          ? <span className="w-2 h-2 rounded-full bg-slate-950" />
          : <svg viewBox="0 0 12 12" className="w-3 h-3" fill="none" stroke="#020617" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.5l2.5 2.5 4.5-5.5" /></svg>)}
      </span>
      <span>{children}</span>
    </button>
  );
}

function Q({ no, title, hint, children, inline = false }) {
  return (
    <div className="space-y-2">
      <p className="text-[15px] font-bold text-slate-900 dark:text-white">{no}. {title}</p>
      {hint && <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{hint}</p>}
      <div className={inline ? 'flex flex-wrap gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-2'}>{children}</div>
    </div>
  );
}

export default function MemberIntakeForm({ value, onChange, gender, birthDate }) {
  const v = value;
  const set = (patch) => onChange({ ...v, ...patch });
  const age = ageFromBirthDate(birthDate);
  const hasSport = v.sports.length > 0 && !v.sports.includes('none');
  const painOf = (area) => v.pain.find((p) => p.area === area);

  const togglePainArea = (area) => {
    if (painOf(area)) set({ pain: v.pain.filter((p) => p.area !== area) });
    else set({ painNone: false, pain: [...v.pain, { area, side: '', level: '' }] });
  };
  const patchPain = (area, patch) => set({ pain: v.pain.map((p) => (p.area === area ? { ...p, ...patch } : p)) });

  const toggleHistory = (type) => {
    if (v.history.find((h) => h.type === type)) set({ history: v.history.filter((h) => h.type !== type) });
    else set({ historyNone: false, history: [...v.history, { type, window: '', cleared: 'na' }] });
  };
  const patchHistory = (type, patch) => set({ history: v.history.map((h) => (h.type === type ? { ...h, ...patch } : h)) });

  const screeningItems = SCREENING_ITEMS.filter((it) => (!it.femaleOnly || gender === 'female' || !gender) && (!it.minAge || (age != null && age >= it.minAge)));

  return (
    <div className="space-y-5" data-testid="member-intake-form">
      {/* ── A. 공통 ─────────────────────────────── */}
      <Q no={1} title="방문 목적 (복수 선택)">
        {GOAL_OPTIONS.map((o) => <Chip key={o.value} testId={`intake-goal-${o.value}`} on={v.goal.includes(o.value)} onClick={() => set({ goal: toggle(v.goal, o.value) })}>{o.label}</Chip>)}
      </Q>
      <Q no={2} title="하루 중 가장 오래 취하는 자세·작업 패턴 (복수 선택)">
        {WORK_PATTERN_OPTIONS.map((o) => <Chip key={o.value} on={v.workPattern.includes(o.value)}
          onClick={() => set({ workPattern: o.value === 'none' ? (v.workPattern.includes('none') ? [] : ['none']) : toggle(v.workPattern.filter((x) => x !== 'none'), o.value) })}>{o.label}</Chip>)}
      </Q>
      <Q no={3} title="현재 활동 수준 (하나만 선택)">
        {LEVEL_OPTIONS.map((o) => <Chip key={o.value} single on={v.level === o.value} onClick={() => set({ level: v.level === o.value ? '' : o.value })}>{o.label}</Chip>)}
      </Q>
      <Q no={4} title="주로 하는 운동·종목 (복수 선택)">
        {SPORT_OPTIONS.map((o) => <Chip key={o.value} on={v.sports.includes(o.value)}
          onClick={() => {
            const sports = o.value === 'none' ? (v.sports.includes('none') ? [] : ['none']) : toggle(v.sports.filter((x) => x !== 'none'), o.value);
            set({ sports, movement: sports.length && !sports.includes('none') ? v.movement : [] });
          }}>{o.label}</Chip>)}
      </Q>
      {hasSport && (
        <Q no={5} title="종목 내 주된 움직임 (복수 선택)">
          {MOVEMENT_OPTIONS.map((o) => <Chip key={o.value} on={v.movement.includes(o.value)} onClick={() => set({ movement: toggle(v.movement, o.value) })}>{o.label}</Chip>)}
        </Q>
      )}
      <div className="space-y-2">
        <p className="text-[15px] font-bold text-slate-900 dark:text-white">6. 주로 쓰는 쪽 (잘 모르면 '모름')</p>
        {[['hand', '손'], ['foot', '발 (공을 찰 때 쓰는 발)']].map(([key, label]) => (
          <div key={key} className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 w-28">{label}</span>
            {HAND_FOOT_OPTIONS.map((o) => <Chip key={o.value} single on={v.dominant[key] === o.value}
              onClick={() => set({ dominant: { ...v.dominant, [key]: v.dominant[key] === o.value ? '' : o.value } })}>{o.label}</Chip>)}
          </div>
        ))}
      </div>
      <Q no={7} title="평소 자세·생활 습관, 신발 (복수 선택)">
        {HABIT_OPTIONS.map((o) => <Chip key={o.value} on={v.habits.includes(o.value)} onClick={() => set({ habits: toggle(v.habits, o.value) })}>{o.label}</Chip>)}
        {FOOTWEAR_OPTIONS.map((o) => <Chip key={o.value} on={v.footwear.includes(o.value)} onClick={() => set({ footwear: toggle(v.footwear, o.value) })}>{o.label}</Chip>)}
      </Q>

      {/* ── B. 건강정보 (별도 동의) ───────────────── */}
      <div className="rounded-2xl border border-slate-300 dark:border-slate-700 p-3 space-y-4">
        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input type="checkbox" data-testid="intake-health-consent" checked={!!v.healthConsent} className="mt-0.5 w-5 h-5 accent-amber-500 shrink-0"
            onChange={(e) => set({ healthConsent: e.target.checked, healthConsentAt: e.target.checked ? (v.healthConsentAt || new Date().toISOString()) : null })} />
          <span className="text-sm text-slate-900 dark:text-white">
            <b>[선택] 건강정보 수집·이용 동의</b>
            <span className="block text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              통증·부상·수술 이력과 운동 안전 확인 답변을 <b>측정 종목 선택과 안전 확인에만</b> 사용합니다. 동의하지 않아도 등록·수업·측정은 가능하며, 동의하지 않으면 아래 문항은 수집하지 않습니다. 언제든 회원상세에서 철회(삭제)할 수 있습니다.
            </span>
          </span>
        </label>

        {age != null && age < 14 && (
          <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5" data-testid="intake-minor-note">
            만 14세 미만입니다. 건강정보 동의는 보호자(법정대리인)가 확인한 뒤 체크해 주세요.
          </p>
        )}

        {v.healthConsent && (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-[15px] font-bold text-slate-900 dark:text-white">8. 현재 통증·불편한 부위 (복수 선택)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Chip on={v.painNone} testId="intake-pain-none" onClick={() => set({ painNone: !v.painNone, pain: [] })}>없음 (양호)</Chip>
                {PAIN_AREA_OPTIONS.map((o) => <Chip key={o.value} testId={`intake-pain-${o.value}`} on={!!painOf(o.value)} onClick={() => togglePainArea(o.value)}>{o.label}</Chip>)}
              </div>
              {v.pain.map((p) => (
                <div key={p.area} className="rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{PAIN_AREA_OPTIONS.find((o) => o.value === p.area)?.label}</p>
                  <div className="flex flex-wrap gap-2">{SIDE_OPTIONS.map((o) => <Chip key={o.value} single on={p.side === o.value} onClick={() => patchPain(p.area, { side: o.value })}>{o.label}</Chip>)}</div>
                  <div className="grid grid-cols-1 gap-2">{PAIN_LEVEL_OPTIONS.map((o) => <Chip key={o.value} single tone={o.value === 'severe' ? 'rose' : 'amber'} testId={`intake-level-${p.area}-${o.value}`} on={p.level === o.value} onClick={() => patchPain(p.area, { level: o.value })}>{o.label}</Chip>)}</div>
                </div>
              ))}
            </div>

            {v.pain.length > 0 && (
              <>
                <Q no={9} title="언제 가장 불편한가요? (복수 선택)">
                  {PAIN_TIMING_OPTIONS.map((o) => <Chip key={o.value} tone={o.value === 'rest_night' ? 'rose' : 'amber'} on={v.painTiming.includes(o.value)} onClick={() => set({ painTiming: toggle(v.painTiming, o.value) })}>{o.label}{o.value === 'rest_night' ? ' (주의)' : ''}</Chip>)}
                </Q>
                <Q no={10} title="어떤 느낌으로 아픈가요? (복수 선택)">
                  {PAIN_QUALITY_OPTIONS.map((o) => <Chip key={o.value} tone={o.value === 'neuro' ? 'rose' : 'amber'} on={v.painQuality.includes(o.value)} onClick={() => set({ painQuality: toggle(v.painQuality, o.value) })}>{o.label}{o.value === 'neuro' ? ' (주의)' : ''}</Chip>)}
                </Q>
              </>
            )}

            <div className="space-y-2">
              <p className="text-[15px] font-bold text-slate-900 dark:text-white">11. 과거 주요 부상·수술 이력 (복수 선택)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Chip on={v.historyNone} testId="intake-history-none" onClick={() => set({ historyNone: !v.historyNone, history: [] })}>없음</Chip>
                {HISTORY_OPTIONS.map((o) => <Chip key={o.value} on={!!v.history.find((h) => h.type === o.value)} onClick={() => toggleHistory(o.value)}>{o.label}</Chip>)}
              </div>
              {v.history.map((h) => (
                <div key={h.type} className="rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 p-3 space-y-2.5">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{HISTORY_OPTIONS.find((o) => o.value === h.type)?.label}</p>
                  <div className="flex flex-wrap gap-2">{HISTORY_WINDOW_OPTIONS.map((o) => <Chip key={o.value} single on={h.window === o.value} onClick={() => patchHistory(h.type, { window: o.value })}>{o.label}</Chip>)}</div>
                  <div className="flex flex-wrap gap-2">{HISTORY_CLEARED_OPTIONS.map((o) => <Chip key={o.value} single on={h.cleared === o.value} onClick={() => patchHistory(h.type, { cleared: o.value })}>{o.label}</Chip>)}</div>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-[15px] font-bold text-slate-900 dark:text-white">12. 운동 안전 확인 (예 / 아니오)</p>
              {screeningItems.map((it) => (
                <div key={it.key} className="flex items-center gap-2">
                  <span className="flex-1 text-[13px] text-slate-800 dark:text-slate-100 leading-relaxed">{it.label}</span>
                  <Chip single on={v.screening?.[it.key] === true} tone="rose" onClick={() => set({ screening: { ...v.screening, [it.key]: true } })}>예</Chip>
                  <Chip single on={v.screening?.[it.key] === false} onClick={() => set({ screening: { ...v.screening, [it.key]: false } })}>아니오</Chip>
                </div>
              ))}
              <p className="text-xs text-slate-600 dark:text-slate-300">질환명은 저장하지 않고 예/아니오만 저장합니다. '예'가 있으면 고강도 측정 전에 트레이너 확인 안내가 표시됩니다.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
