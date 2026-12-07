// components/schedule/ClassCheckPopup.jsx
// 수업 후 출석 확인 직후에 뜨는 "수업 후 컨디션 체크" 팝업 (예시 · 10초 · 건너뛰기 가능).
//
//  · 기존 신체정보(body) 기록 스키마를 그대로 쓴다(fatigue·painNrs·conditionMemo) →
//    별도 저장소를 새로 만들지 않고, 맞춤 테스트 추천 엔진(memberTestRecommendation.js)이
//    다음 측정 때 이 값을 안전 판정(통증 4↑ 확인 / 7↑ 제한)에 그대로 반영한다.
//  · 수면·PRS(운동 '전' 회복 느낌)는 수업 전 값이라 여기서 묻지 않는다.
//  · 질환 진단이 아니라 자가 보고 기록이다.
import { useMemo, useState } from 'react';
import { store } from '../../demoData';
import { toYMD } from '../../utils/dates';
import { evaluateCondition, CONDITION_TUNING } from '../../ai-measure/core/conditionAssessment';
import { PAIN_AREA_OPTIONS } from '../../ai-measure/core/memberIntake';

const INTENSITY_OPTIONS = [
  { value: 'light', label: '가벼웠다' },
  { value: 'moderate', label: '적당했다' },
  { value: 'hard', label: '힘들었다' },
];
const NRS = Array.from({ length: 11 }, (_, i) => i);

/** 메모 문장: "불편 부위: 무릎 · 수업 강도 체감: 힘들었다 · (직접 입력)" */
export function buildClassCheckMemo({ areas = [], intensity = '', note = '' }) {
  const areaText = areas.map((a) => PAIN_AREA_OPTIONS.find((o) => o.value === a)?.label).filter(Boolean).join(', ');
  return [
    areaText ? `불편 부위: ${areaText}` : '',
    intensity ? `수업 강도 체감: ${INTENSITY_OPTIONS.find((o) => o.value === intensity)?.label}` : '',
    String(note || '').trim(),
  ].filter(Boolean).join(' · ');
}

/**
 * 기존 신체정보(body) 기록 스키마 그대로의 레코드를 만든다.
 * 키·몸무게·혈압은 null(체중 전용 조회 등은 null 을 건너뛴다), 수면·PRS 는 수업 '전' 값이라 null.
 */
export function buildClassCheckRecord({ condition, areas = [], intensity = '', scheduleId = null, now = new Date() }) {
  return {
    recordedAt: toYMD(now),
    recordedAtFull: now.toISOString(),
    height: null, weight: null, systolic: null, diastolic: null,
    note: '수업 후 체크',
    fatigue: condition.fatigue,
    painNrs: condition.painNrs,
    prs: null, sleepQuality: null, sleepHours: null,
    conditionMemo: condition.memo,
    conditionStatus: condition.status,
    source: 'class_check',
    classCheck: { scheduleId: scheduleId || null, areas, intensity: intensity || null },
  };
}

function Chip({ on, onClick, children, testId, tone = 'amber' }) {
  const onCls = tone === 'rose'
    ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-300'
    : 'bg-amber-500/20 border-amber-500/60 text-amber-800 dark:text-amber-300';
  return (
    <button type="button" aria-pressed={on} data-testid={testId} onClick={onClick}
      className={`min-w-[2.5rem] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors active:scale-95
        ${on ? onCls : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>
      {children}
    </button>
  );
}

export default function ClassCheckPopup({ target, onClose }) {
  const [areas, setAreas] = useState([]);
  const [noDiscomfort, setNoDiscomfort] = useState(false);
  const [pain, setPain] = useState('');
  const [fatigue, setFatigue] = useState('');
  const [intensity, setIntensity] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const memo = buildClassCheckMemo({ areas, intensity, note });

  const condition = useMemo(() => evaluateCondition({ fatigue, painNrs: pain, memo }), [fatigue, pain, memo]);
  const nothing = !condition.valid;

  const save = async () => {
    if (nothing) { onClose(); return; }
    setSaving(true); setError('');
    try {
      await store.addBodyRecord(target.memberId, buildClassCheckRecord({ condition, areas, intensity, scheduleId: target.scheduleId, now: new Date() }));
      onClose(true);
    } catch (e) {
      setError('저장에 실패했습니다. 네트워크 확인 후 다시 시도하세요. (건너뛰어도 출석 처리는 이미 완료되었습니다)');
    } finally { setSaving(false); }
  };

  const warn = condition.valid && condition.status !== 'normal';

  return (
    <div className="fixed inset-0 z-[80] bg-black/60 flex items-end sm:items-center justify-center sm:p-4" data-testid="class-check-popup" role="dialog" aria-modal="true">
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 space-y-4">
        <div>
          <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">✓ 출석 처리 완료</p>
          <h3 className="font-black text-base mt-0.5">{target.memberName}님 수업 후 컨디션 체크</h3>
          <p className="text-[11px] text-slate-500 mt-1">10초면 됩니다. 모르면 건너뛰어도 되고, 입력한 값은 다음 맞춤 테스트 추천과 안전 확인에 쓰입니다.</p>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold">1. 수업 중·후 불편했던 부위 (복수 선택)</p>
          <div className="flex flex-wrap gap-2">
            <Chip on={noDiscomfort} testId="classcheck-none" onClick={() => { setNoDiscomfort(!noDiscomfort); setAreas([]); }}>없음</Chip>
            {PAIN_AREA_OPTIONS.map((o) => (
              <Chip key={o.value} on={areas.includes(o.value)} testId={`classcheck-area-${o.value}`}
                onClick={() => { setNoDiscomfort(false); setAreas(areas.includes(o.value) ? areas.filter((a) => a !== o.value) : [...areas, o.value]); }}>{o.label}</Chip>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold">2. 지금 통증 강도 <span className="font-normal text-slate-500 text-xs">(0 없음 ~ 10 극심)</span></p>
          <div className="flex flex-wrap gap-1.5">
            {NRS.map((n) => (
              <Chip key={n} testId={`classcheck-pain-${n}`} tone={n >= CONDITION_TUNING.painRiskAt ? 'rose' : 'amber'}
                on={pain === String(n)} onClick={() => setPain(pain === String(n) ? '' : String(n))}>{n}</Chip>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold">3. 지금 피로도 <span className="font-normal text-slate-500 text-xs">(1 거의 없음 ~ 5 매우 힘듦)</span></p>
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <Chip key={n} testId={`classcheck-fatigue-${n}`} on={fatigue === String(n)} onClick={() => setFatigue(fatigue === String(n) ? '' : String(n))}>{n}</Chip>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-bold">4. 오늘 수업 강도는 어땠나요?</p>
          <div className="flex gap-2">
            {INTENSITY_OPTIONS.map((o) => <Chip key={o.value} on={intensity === o.value} onClick={() => setIntensity(intensity === o.value ? '' : o.value)}>{o.label}</Chip>)}
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-sm font-bold">5. 다음 수업 전달 메모 <span className="font-normal text-slate-500 text-xs">(선택)</span></p>
          <input value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} placeholder="예: 스쿼트 때 오른쪽 무릎이 살짝 시큰"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm" />
        </div>

        {warn && (
          <p className="text-[11px] rounded-lg px-3 py-2 bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300" data-testid="classcheck-warn">
            {condition.status === 'risk'
              ? `통증 ${CONDITION_TUNING.painRiskAt}점 이상: 다음 측정에서 점프·바벨·스프린트 등 고강도 측정이 '측정 제한'으로 표시됩니다.`
              : '주의 수준: 다음 측정에서 고강도 측정이 \'확인 후 측정\'으로 표시됩니다.'}
          </p>
        )}
        {error && <p className="text-xs text-red-700 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">{error}</p>}

        <div className="flex gap-3">
          <button type="button" onClick={() => onClose(false)} data-testid="classcheck-skip" className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold">건너뛰기</button>
          <button type="button" onClick={save} disabled={saving} data-testid="classcheck-save"
            className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-sm disabled:opacity-50">
            {saving ? '저장 중…' : nothing ? '확인' : '저장'}
          </button>
        </div>
      </div>
    </div>
  );
}
