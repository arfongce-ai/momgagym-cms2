// ai-measure/menus/useResave.jsx
// [2026-12-02] 저장 뒤에 고친 입력(거리·횟수·메모)을 같은 기록에 다시 저장하는 공용 훅+버튼.
// 11·12번 심폐지구력(결과 화면 자동 저장), 시니어, PAPS 가 같이 쓴다.
import React, { useState, useCallback } from 'react';

export function useResave({ onUpdate, sig }) {
  const [sid, setSid] = useState(null);
  const [savedSig, setSavedSig] = useState(null);
  const [state, setState] = useState({ state: 'idle', error: '' });
  const markSaved = useCallback((session) => {
    setSid(session?.id || null); setSavedSig(sig); setState({ state: 'idle', error: '' });
  }, [sig]);
  const clear = useCallback(() => { setSid(null); setSavedSig(null); setState({ state: 'idle', error: '' }); }, []);
  const edited = Boolean(onUpdate && sid && savedSig != null && savedSig !== sig);
  const run = async (buildRecord, onDone) => {
    if (!onUpdate || !sid || state.state === 'saving') return;
    setState({ state: 'saving', error: '' });
    try {
      const record = buildRecord();
      await onUpdate(sid, record);
      setSavedSig(sig);
      setState({ state: 'done', error: '' });
      if (onDone) onDone(record);
    } catch (e) {
      setState({ state: 'error', error: e?.message || '다시 저장하지 못했습니다.' });
    }
  };
  return { edited, state, markSaved, clear, run, canResave: Boolean(onUpdate && sid) };
}

export function ResaveBar({ resave, onResave, testId = 'resave' }) {
  if (!resave) return null;
  const { edited, state } = resave;
  if (!edited && state.state !== 'done' && state.state !== 'error') return null;
  return (
    <div className="space-y-1" data-testid={`${testId}-bar`}>
      {edited && (
        <>
          <p className="text-xs font-bold text-amber-700 dark:text-amber-300">저장한 뒤 입력을 고쳤습니다. 아래 버튼을 눌러야 저장된 기록에 반영됩니다.</p>
          <button type="button" onClick={onResave} disabled={state.state === 'saving'} data-testid={`${testId}-btn`}
            className="w-full rounded-xl bg-amber-500 py-2.5 text-sm font-black text-slate-950 disabled:opacity-40">
            {state.state === 'saving' ? '반영 중…' : '수정한 내용 저장'}
          </button>
        </>
      )}
      {!edited && state.state === 'done' && <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400" data-testid={`${testId}-done`}>✓ 수정한 내용을 저장된 기록에 반영했습니다.</p>}
      {state.state === 'error' && <p className="text-xs font-bold text-red-600 dark:text-red-400">{state.error}</p>}
    </div>
  );
}
