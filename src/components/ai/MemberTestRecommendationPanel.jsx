import { useEffect, useState } from 'react';
import { OVERRIDE_MAX_REASON, OVERRIDE_MIN_REASON, OVERRIDE_TTL_DAYS, normalizeReason } from '../../ai-measure/core/safetyOverride';

const SAFETY_LABEL = { allowed: '측정 가능', review: '확인 후 측정', blocked: '측정 제한' };
const SAFETY_CLASS = {
  allowed: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border-emerald-500/20',
  review: 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/20',
  blocked: 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/20',
};

export default function MemberTestRecommendationPanel({ member, result, loading = false, error = '', onSelect, onOverride, onClearOverride }) {
  const [showAll, setShowAll] = useState(false);
  // 사유 입력 후 해제(2026-12-07): onOverride 를 넘기는 화면에서만 버튼이 보인다.
  const [openId, setOpenId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [overrideMsg, setOverrideMsg] = useState('');

  useEffect(() => { setShowAll(false); setOpenId(''); setReason(''); setOverrideMsg(''); }, [member?.id]);

  const submitOverride = async (testId) => {
    const text = normalizeReason(reason);
    if (text.length < OVERRIDE_MIN_REASON) { setOverrideMsg(`해제 사유를 ${OVERRIDE_MIN_REASON}자 이상 적어 주세요.`); return; }
    setBusy(true); setOverrideMsg('');
    try {
      await onOverride(testId, text);
      setOpenId(''); setReason('');
    } catch (e) {
      setOverrideMsg(e?.message || '해제 기록을 저장하지 못했습니다.');
    } finally { setBusy(false); }
  };
  const cancelOverride = async (testId) => {
    setBusy(true); setOverrideMsg('');
    try { await onClearOverride?.(testId); }
    catch (e) { setOverrideMsg(e?.message || '해제를 취소하지 못했습니다.'); }
    finally { setBusy(false); }
  };

  if (!member) return null;
  return (
    <section id="section-recommendation" className="scroll-mt-14 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-300">회원별 추천 테스트</p>
          <h2 className="mt-1 font-black text-slate-900 dark:text-slate-100">{member.name}님 다음 측정 추천</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            최근 측정·운동 목적·연령·컨디션을 규칙으로 계산했습니다. 최종 진행 전 트레이너가 확인하세요.
          </p>
        </div>
        {result && (
          <span className="shrink-0 rounded-full border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] font-mono text-slate-500">
            {result.engineVersion}
          </span>
        )}
      </div>

      {loading && <p className="py-5 text-center text-sm text-slate-500">회원 측정 기록을 분석하는 중…</p>}
      {!loading && error && <p className="mt-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p>}

      {!loading && result && (
        <>
          {result.intakeSummary?.redFlag && (
            <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-800 dark:text-rose-200" data-testid="recommendation-redflag">
              <b>문진 Red Flag</b> · 부하 측정을 보류하고 전문의 확인을 우선하세요.
              <ul className="mt-1 space-y-0.5">{result.intakeSummary.redFlagReasons.map((reason) => <li key={reason}>• {reason}</li>)}</ul>
            </div>
          )}
          {result.intakeSummary && !result.intakeSummary.hasIntake && (
            <p className="mt-3 rounded-xl border border-slate-300 bg-slate-100/70 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300" data-testid="recommendation-no-intake">
              맞춤 측정 문진이 아직 없습니다. 회원관리 › 회원상세 › 기본정보의 <b>맞춤 측정 문진</b>에서 입력하면 추천과 안전 확인이 더 정확해집니다.
            </p>
          )}
          {result.intakeSummary?.hasIntake && !result.intakeSummary.healthConsent && (
            <p className="mt-3 rounded-xl border border-slate-300 bg-slate-100/70 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300" data-testid="recommendation-no-health">
              건강정보 동의가 없어 통증·부상 기반 안전 확인은 적용되지 않았습니다. (오늘 컨디션 기록 기준 안전 확인은 그대로 적용됩니다.)
            </p>
          )}
          {(result.safetySummary.latestPainNrs != null || result.safetySummary.latestFatigue != null) && (
            <div className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              최근 컨디션 기준
              {result.safetySummary.latestPainNrs != null ? ` · 통증 ${result.safetySummary.latestPainNrs}/10` : ''}
              {result.safetySummary.latestFatigue != null ? ` · 피로도 ${result.safetySummary.latestFatigue}/5` : ''}
            </div>
          )}

          <div className="mt-3 space-y-2">
            {result.recommendations.map((item, index) => (
              <button key={item.id} type="button" onClick={() => onSelect?.(item.id)}
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-emerald-500/50 active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-black text-white">{index + 1}</span>
                  <span className="flex-1 text-sm font-black text-slate-900 dark:text-slate-100">{item.title}</span>
                  <span className="text-xs font-black text-emerald-700 dark:text-emerald-300">{item.score}점</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${SAFETY_CLASS[item.safety]}`}>
                    {item.overridden ? '트레이너 해제 · 확인 후 측정' : SAFETY_LABEL[item.safety]}
                  </span>
                </div>
                <ul className="mt-2 space-y-1 pl-8 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {item.reasons.filter((reason) => !reason.includes('중복 우선순위')).slice(0, 2).map((reason) => <li key={reason}>• {reason}</li>)}
                  {item.safetyReasons.slice(0, 1).map((reason) => <li key={reason} className="text-amber-700 dark:text-amber-300">• {reason}</li>)}
                </ul>
                {item.details?.length > 0 && (
                  <div className="mt-2 ml-8 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5" data-testid={`recommendation-details-${item.id}`}>
                    <p className="text-[10px] font-black text-emerald-700 dark:text-emerald-300">세부 권장</p>
                    <ul className="mt-0.5 space-y-0.5 text-[11px] leading-relaxed text-slate-700 dark:text-slate-200">
                      {item.details.map((text) => <li key={text}>▸ {text}</li>)}
                    </ul>
                  </div>
                )}
              </button>
            ))}
          </div>

          {onOverride && result.candidates.some((item) => item.safety === 'blocked') && (
            <p className="mt-3 text-[11px] leading-snug text-slate-500 dark:text-slate-400" data-testid="override-hint">
              &lsquo;측정 제한&rsquo; {result.candidates.filter((item) => item.safety === 'blocked').length}개는 추천에서만 빠집니다(측정 화면은 열 수 있음). 필요하면 아래 전체 판정에서 사유를 남기고 해제하세요.
            </p>
          )}
          <button type="button" onClick={() => setShowAll((value) => !value)}
            className="mt-3 text-xs font-bold text-slate-600 underline decoration-slate-400 underline-offset-4 dark:text-slate-300">
            {showAll ? '전체 판정 접기' : '전체 테스트 판정 보기'}
          </button>

          {overrideMsg && openId === '' && <p className="mt-2 text-[11px] text-rose-700 dark:text-rose-300" data-testid="override-error-global">{overrideMsg}</p>}
          {showAll && (
            <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
              {result.candidates.map((item) => (
                <div key={item.id} className="border-b border-slate-200 px-3 py-2 text-xs last:border-b-0 dark:border-slate-800" data-testid={`candidate-${item.id}`}>
                  <div className="flex items-center gap-2">
                    <span className="flex-1 min-w-0 font-semibold text-slate-700 dark:text-slate-200">
                      {item.title}
                      {item.safety !== 'allowed' && item.safetyReasons[0] && (
                        <span className="mt-0.5 block text-[10px] font-normal leading-snug text-slate-500 dark:text-slate-400">{item.safetyReasons[0]}</span>
                      )}
                    </span>
                    <span className="font-mono text-slate-500">{item.score}점</span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${SAFETY_CLASS[item.safety]}`}>
                      {item.overridden ? '트레이너 해제' : SAFETY_LABEL[item.safety]}
                    </span>
                  </div>
                  {item.overridden && onClearOverride && (
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                      <span>{new Date(item.overridden.at).toLocaleDateString('ko-KR')} 해제 · {OVERRIDE_TTL_DAYS}일간 유효 · 문진 수정·심한 통증 기록 시 자동 해제 무효</span>
                      <button type="button" disabled={busy} onClick={() => cancelOverride(item.id)} data-testid={`override-cancel-${item.id}`}
                        className="shrink-0 font-bold underline underline-offset-2 disabled:opacity-50">해제 취소</button>
                    </div>
                  )}
                  {item.safety === 'blocked' && onOverride && openId !== item.id && (
                    <button type="button" onClick={() => { setOpenId(item.id); setReason(''); setOverrideMsg(''); }} data-testid={`override-open-${item.id}`}
                      className="mt-1 text-[11px] font-bold text-rose-700 underline underline-offset-2 dark:text-rose-300">사유 입력 후 해제</button>
                  )}
                  {item.safety === 'blocked' && onOverride && openId === item.id && (
                    <div className="mt-2 space-y-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 p-2" data-testid={`override-form-${item.id}`}>
                      <p className="text-[10px] leading-snug text-rose-800 dark:text-rose-200">
                        측정 제한 사유를 확인했고 트레이너 판단으로 진행하는 경우에만 해제하세요. 해제하면 &lsquo;확인 후 측정&rsquo;으로 낮춰 추천에 다시 포함되며, 사유·이름·시각이 회원 기록에 남습니다.
                      </p>
                      <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={OVERRIDE_MAX_REASON}
                        placeholder="예: 의사에게 운동 허가 확인함 (5자 이상)" data-testid={`override-reason-${item.id}`}
                        className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900" />
                      {overrideMsg && <p className="text-[10px] text-rose-700 dark:text-rose-300" data-testid="override-error">{overrideMsg}</p>}
                      <div className="flex gap-2">
                        <button type="button" disabled={busy} onClick={() => submitOverride(item.id)} data-testid={`override-save-${item.id}`}
                          className="flex-1 rounded-md bg-rose-600 py-1.5 text-[11px] font-black text-white disabled:opacity-50">{busy ? '저장 중…' : '해제 기록 남기기'}</button>
                        <button type="button" disabled={busy} onClick={() => { setOpenId(''); setOverrideMsg(''); }}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-[11px] font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">닫기</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
