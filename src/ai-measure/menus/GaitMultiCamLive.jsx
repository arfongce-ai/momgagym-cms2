import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  GaitCycleTracker, jointAnglesFromPose, AngleAccumulator,
  pelvisRelativeFeet, BiomechAccumulator, DynamicKneeAlignmentTracker,
} from '../core/gaitBiomechanics';
import { RunMechanicsTracker } from '../core/runMechanics';
import { createPoseSession } from '../core/poseBackend';
import {
  CAM_ROLES, CAM_ROLE_LABEL, listVideoInputs, assignDefaultRoles, loadSavedRoles, saveRoles,
  setRole, openCameraByDeviceId, applyShortExposure, fpsHint,
} from '../core/multiCamera';
import { readStreamFps } from '../core/cameraSelect';
import { FrameClock, attachFrameClock, createAnalysisScheduler, summarizeSync, SYNC_QUALITY_KO } from '../core/multiCamSync';
import { buildMultiCamMetrics } from '../core/multiCamMetrics';
import { createFpsMeter } from '../core/fpsMeter';
import { drawPoseSkeleton, ARM_BONES, ARM_DOTS, LEG_BONES, LEG_DOTS } from '../core/drawPoseSkeleton';
import { pickRecorderMime } from '../core/recordSink';
import { lockZoom, unlockZoom } from '../../utils/viewportLock';

// 3카메라 보행·러닝 실시간 분석 (옆·뒤·앞 USB 웹캠, 각 카메라는 따로 분석하고 한 리포트로 합친다).
// 기존 GaitRunningAnalysis(카메라 1대)는 그대로 두고, 같은 저장·리포트 흐름(onSaveToFirebase → onOpenSavedReport)을 재사용한다.
// 처리 fps 부담이 커서 화면에 카메라 fps·처리 fps를 항상 보여 준다(실측 없이 정확도를 단정하지 않기 위함).

const MAX_RECORD_SEC = 60;
const MIN_RECORD_SEC = 5;
const SEEN_MS = 1000;        // 이 시간 안에 사람이 잡혔으면 '인식 중'
const BUDGET_MS = 8;         // 한 화면 갱신당 포즈 추론에 쓰는 시간 상한(첫 추론은 항상 실행)
const MODEL_TIER = { side: 'full', back: 'lite', front: 'lite' }; // 접지·체공은 옆 정밀도가 중요

const emptyTrackers = () => ({
  cycle: new GaitCycleTracker(),
  angles: new AngleAccumulator(),
  biomech: new BiomechAccumulator(),
  runMech: new RunMechanicsTracker(),
  knee: new DynamicKneeAlignmentTracker(),
});

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);

export default function GaitMultiCamLive({ member, onBack, onSaveToFirebase, onSave, onOpenSavedReport, onActiveChange }) {
  const saveToFirebase = onSaveToFirebase || onSave;
  const [stage, setStage] = useState('setup'); // setup | live | recording | preview
  const [devices, setDevices] = useState([]);
  const [roles, setRoles] = useState({ side: null, back: null, front: null });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState({}); // role → {camFps, procFps, jitter, seen}
  const [recSec, setRecSec] = useState(0);
  const [gaitMode, setGaitMode] = useState('auto'); // auto | walk | run
  const [saveState, setSaveState] = useState('idle');
  const [result, setResult] = useState(null); // { reportData, blobs, manifest }
  const [shutterMsg, setShutterMsg] = useState('');

  const videoEls = useRef({});
  const canvasEls = useRef({});
  const streams = useRef({});
  const sessions = useRef({});
  const clocks = useRef({});
  const recClocks = useRef({});
  const latest = useRef({});
  const detachers = useRef({});
  const procMeters = useRef({});
  const lastSeen = useRef({});
  const trackers = useRef({});
  const recorders = useRef({});
  const chunks = useRef({});
  const scheduler = useRef(createAnalysisScheduler());
  const rafRef = useRef(null);
  const stageRef = useRef('setup');
  const recStartRef = useRef(0);
  const chipsAtRef = useRef(0);
  const savedKeyRef = useRef(null);
  const finishingRef = useRef(false);
  const gaitModeRef = useRef('auto');
  gaitModeRef.current = gaitMode;
  stageRef.current = stage;

  // 카메라 목록 + 저장된 역할 복원
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const list = await listVideoInputs();
        if (dead) return;
        setDevices(list);
        setRoles(assignDefaultRoles(list, loadSavedRoles()));
        if (!list.length) setErr('연결된 카메라가 없습니다. USB 웹캠을 연결한 뒤 다시 열어 주세요.');
      } catch (e) { if (!dead) setErr(e?.message || '카메라 목록을 읽지 못했습니다.'); }
    })();
    return () => { dead = true; };
  }, []);

  useEffect(() => { lockZoom(); return () => unlockZoom(); }, []);
  // 촬영 중에는 허브의 모드 전환 버튼을 숨겨(화면 전환으로 녹화가 끊기는 것 방지)
  useEffect(() => {
    onActiveChange?.(stage === 'live' || stage === 'recording');
    return () => onActiveChange?.(false);
  }, [stage, onActiveChange]);

  const chooseRole = (role, deviceId) => {
    const next = setRole(roles, role, deviceId || null);
    setRoles(next); saveRoles(next);
  };

  const activeRoles = CAM_ROLES.filter((r) => roles[r]);

  // ── 분석 루프: 한 번에 한 카메라씩, 새 프레임이 있는 카메라 중 우선순위가 높은 쪽 ──
  const handleLandmarks = useCallback((role, lm, ts) => {
    const video = videoEls.current[role];
    try {
      drawPoseSkeleton(canvasEls.current[role], video, lm, !!lm,
        role === 'back' || role === 'front' ? { bones: [...LEG_BONES, ...ARM_BONES], dots: [...LEG_DOTS, ...ARM_DOTS] } : undefined);
    } catch (e) { /* 그리기 실패는 무시 */ }
    if (lm) lastSeen.current[role] = performance.now();
    if (stageRef.current === 'recording' && lm) {
      const t = trackers.current[role];
      if (t) {
        t.cycle.push(pelvisRelativeFeet(lm), ts);
        t.angles.push(jointAnglesFromPose(lm));
        t.biomech.push(lm);
        if (role === 'side') t.runMech.push(lm, ts);
        if (role === 'front') t.knee.push(lm);
      }
    }
  }, []);

  const startLoop = useCallback(() => {
    const loop = () => {
      const t0 = performance.now();
      let ran = 0;
      while (true) {
        const now = performance.now();
        const role = scheduler.current.next(now, latest.current);
        if (!role) break;
        const lat = latest.current[role];
        const sess = sessions.current[role];
        const video = videoEls.current[role];
        scheduler.current.done(role, now, lat.counter);
        if (sess && video) {
          let lm = null;
          try { lm = sess.detect(video, lat.ts)?.landmarks || null; } catch (e) { lm = null; }
          procMeters.current[role]?.tick(performance.now());
          handleLandmarks(role, lm, lat.ts);
        }
        ran += 1;
        if (performance.now() - t0 > BUDGET_MS || ran >= 3) break;
      }
      const now = performance.now();
      if (now - chipsAtRef.current > 400) {
        chipsAtRef.current = now;
        const next = {};
        for (const r of CAM_ROLES) {
          if (!streams.current[r]) continue;
          next[r] = {
            camFps: clocks.current[r]?.fps() ?? readStreamFps(streams.current[r]),
            procFps: procMeters.current[r]?.fps() ?? null,
            jitter: clocks.current[r]?.jitterMs() ?? null,
            seen: now - (lastSeen.current[r] || 0) < SEEN_MS,
          };
        }
        setChips(next);
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(loop);
  }, [handleLandmarks]);

  const stopAll = useCallback(() => {
    if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    Object.values(detachers.current).forEach((d) => { try { d(); } catch (e) { /* noop */ } });
    detachers.current = {};
    Object.values(recorders.current).forEach((r) => { try { if (r?.state === 'recording') r.stop(); } catch (e) { /* noop */ } });
    Object.values(sessions.current).forEach((s) => { try { s?.close?.(); } catch (e) { /* noop */ } });
    sessions.current = {};
    Object.values(streams.current).forEach((s) => { try { s?.getTracks?.().forEach((t) => t.stop()); } catch (e) { /* noop */ } });
    streams.current = {};
  }, []);

  useEffect(() => () => stopAll(), [stopAll]);

  const start = async () => {
    if (!roles.side && !roles.back && !roles.front) { setErr('카메라를 한 대 이상 지정해 주세요.'); return; }
    setErr(''); setBusy(true);
    try {
      scheduler.current = createAnalysisScheduler();
      for (const role of activeRoles) {
        const stream = await openCameraByDeviceId(roles[role], { preferFps: 60 });
        streams.current[role] = stream;
        clocks.current[role] = new FrameClock();
        recClocks.current[role] = new FrameClock();
        latest.current[role] = { counter: 0, ts: 0 };
        procMeters.current[role] = createFpsMeter({ windowMs: 1000 });
      }
      setStage('live'); // 화면(video 요소)이 그려진 뒤 연결
      await new Promise((r) => setTimeout(r, 60));
      for (const role of activeRoles) {
        const video = videoEls.current[role];
        if (!video) continue;
        video.srcObject = streams.current[role];
        try { await video.play(); } catch (e) { /* 자동재생 정책 */ }
        const proxy = {
          push: (ts) => {
            const ok = clocks.current[role].push(ts);
            if (ok && stageRef.current === 'recording') recClocks.current[role].push(ts);
            return ok;
          },
        };
        detachers.current[role] = attachFrameClock(video, proxy, latest.current[role]);
      }
      // 포즈 엔진은 카메라마다 따로(타임스탬프 단조 증가 때문) — 첫 로딩은 시간이 걸릴 수 있다.
      await Promise.all(activeRoles.map(async (role) => {
        sessions.current[role] = await createPoseSession({ modelTier: MODEL_TIER[role] });
      }));
      startLoop();
    } catch (e) {
      stopAll();
      setStage('setup');
      setErr(e?.message || '카메라를 시작하지 못했습니다.');
    } finally { setBusy(false); }
  };

  const quickShutter = async () => {
    const out = [];
    for (const role of activeRoles) {
      const r = await applyShortExposure(streams.current[role], 8);
      out.push(`${CAM_ROLE_LABEL[role]} ${r.applied ? '적용' : '미지원'}`);
    }
    setShutterMsg(`빠른 셔터: ${out.join(' · ')} (어두워지면 조명을 밝혀 주세요)`);
  };

  // ── 녹화 ──
  const startRecording = () => {
    if (!Object.values(chips).some((c) => c.seen)) { setErr('사람이 한 카메라 이상에서 인식된 뒤에 시작해 주세요.'); return; }
    setErr('');
    for (const role of activeRoles) {
      trackers.current[role] = emptyTrackers();
      recClocks.current[role] = new FrameClock();
      chunks.current[role] = [];
      const mime = pickRecorderMime();
      try {
        const rec = new MediaRecorder(streams.current[role], { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 3_000_000 });
        rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.current[role].push(e.data); };
        recorders.current[role] = rec;
        rec.__mime = mime || rec.mimeType || 'video/webm';
        rec.start();
      } catch (e) { recorders.current[role] = null; }
    }
    finishingRef.current = false;
    recStartRef.current = performance.now();
    setRecSec(0);
    setStage('recording');
  };

  useEffect(() => {
    if (stage !== 'recording') return undefined;
    const t = setInterval(() => setRecSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [stage]);

  const stopRecording = useCallback(async () => {
    if (stageRef.current !== 'recording' || finishingRef.current) return;
    finishingRef.current = true;
    const stops = activeRoles.map((role) => new Promise((res) => {
      const rec = recorders.current[role];
      if (!rec || rec.state === 'inactive') { res(); return; }
      rec.onstop = () => res();
      try { rec.stop(); } catch (e) { res(); }
    }));
    await Promise.all(stops);

    const blobs = {};
    for (const role of activeRoles) {
      const rec = recorders.current[role];
      if (rec && chunks.current[role]?.length) blobs[role] = new Blob(chunks.current[role], { type: rec.__mime });
    }
    const T = trackers.current;
    const summaries = {};
    for (const role of activeRoles) {
      const t = T[role]; if (!t) continue;
      summaries[role] = {
        cycle: t.cycle.summary(),
        angles: t.angles.summary(),
        biomech: t.biomech.summary(),
        runMech: role === 'side' ? t.runMech.summary({ orientation: 'side' }) : null,
        kneeAlignment: role === 'front' ? t.knee.summary() : null,
      };
    }
    const sel = gaitModeRef.current === 'auto' ? null : gaitModeRef.current;
    const { metrics, cycleFrom, views } = buildMultiCamMetrics({
      side: summaries.side || null,
      back: summaries.back || null,
      front: summaries.front ? { ...summaries.front, kneeAlignment: summaries.front.kneeAlignment } : null,
      gaitMode: sel,
    });
    const sync = summarizeSync(recClocks.current, roles.side ? 'side' : (roles.back ? 'back' : 'front'));
    const startedAt = new Date(Date.now() - (performance.now() - recStartRef.current)).toISOString();
    const files = {};
    const camInfo = {};
    for (const role of activeRoles) {
      files[role] = `${member?.id || 'member'}_3cam_${role}_${stamp()}.${(recorders.current[role]?.__mime || '').includes('mp4') ? 'mp4' : 'webm'}`;
      camInfo[role] = { file: files[role], ...(sync.cameras?.[role] || {}), modelTier: MODEL_TIER[role] };
    }
    const multiCam = { version: 1, startedAt, durationSec: Math.round((performance.now() - recStartRef.current) / 100) / 10, views, cycleFrom, sync: { quality: sync.quality, maxOffsetMs: sync.maxOffsetMs, ref: sync.ref }, cameras: camInfo };

    const reportData = {
      cadence: metrics.cadence,
      cadenceSource: metrics.cadenceSource, stepCountCadenceSpm: metrics.stepCountCadenceSpm, frequencyCadenceSpm: metrics.frequencyCadenceSpm, stepSpanSec: metrics.stepSpanSec,
      stancePct: metrics.stancePct, swingPct: metrics.swingPct, totalSteps: metrics.totalSteps,
      valid: metrics.valid, signalAmp: metrics.signalAmp, angles: metrics.angles,
      aspect: '3/4', source: 'live',
      orientation: 'multi', // 3카메라 합산 — 리포트의 방향별 게이팅이 'multi'를 모두 허용한다
      member: { id: member?.id || null, name: member?.name || null },
      measuredAt: new Date().toISOString(),
      metrics,
      multiCam,
    };
    setResult({ reportData, blobs, manifest: { member: member?.id || null, ...multiCam } });
    setStage('preview');
  }, [activeRoles, member?.id, member?.name, roles.side, roles.back]);

  // 자동 종료(최대 길이)
  useEffect(() => {
    if (stage === 'recording' && recSec >= MAX_RECORD_SEC) stopRecording();
  }, [recSec, stage, stopRecording]);

  const handleStopTap = () => {
    if (recSec < MIN_RECORD_SEC) { setErr(`최소 ${MIN_RECORD_SEC}초 이상 측정해야 합니다.`); setTimeout(() => setErr(''), 2000); return; }
    stopRecording();
  };

  // 자동 저장 → 기록·확인 → 리포트 (기존 4번과 같은 흐름)
  useEffect(() => {
    if (stage !== 'preview' || !result?.reportData || typeof saveToFirebase !== 'function') return;
    const r = result.reportData;
    if (savedKeyRef.current === r.measuredAt) return;
    savedKeyRef.current = r.measuredAt;
    (async () => {
      setSaveState('saving');
      try {
        const res = await saveToFirebase(r.valid === true ? r : { ...r, needsReview: true });
        setSaveState('saved');
        const first = result.blobs.side || result.blobs.back || result.blobs.front || null;
        onOpenSavedReport?.(res && typeof res === 'object' ? { ...r, ...res } : r, first);
      } catch (e) { setSaveState('error'); }
    })();
  }, [stage, result, saveToFirebase, onOpenSavedReport]);

  const saveVideos = () => {
    if (!result) return;
    for (const role of Object.keys(result.blobs)) downloadBlob(result.blobs[role], result.reportData.multiCam.cameras[role].file);
    downloadBlob(new Blob([JSON.stringify(result.manifest, null, 2)], { type: 'application/json' }), `${member?.id || 'member'}_3cam_${stamp()}_sync.json`);
  };

  const again = () => {
    savedKeyRef.current = null; setResult(null); setSaveState('idle'); setErr('');
    setStage('live');
  };

  // ── 화면 ──
  const camTile = (role, big) => {
    const c = chips[role];
    const hint = fpsHint(c?.camFps, c?.procFps);
    return (
      <div key={role} className={`relative bg-black rounded-lg overflow-hidden ${big ? 'row-span-2' : ''}`}>
        <video ref={(el) => { videoEls.current[role] = el; }} className="absolute inset-0 w-full h-full object-contain" playsInline muted autoPlay />
        <canvas ref={(el) => { canvasEls.current[role] = el; }} className="absolute inset-0 w-full h-full pointer-events-none" />
        <div className="absolute top-1 left-1 flex flex-wrap gap-1 text-[10px] font-black">
          <span className="rounded bg-black/60 text-white px-1.5 py-0.5">{CAM_ROLE_LABEL[role]}</span>
          <span className={`rounded px-1.5 py-0.5 ${c?.seen ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'}`}>{c?.seen ? '인식' : '사람 없음'}</span>
          <span className={`rounded px-1.5 py-0.5 ${(c?.camFps ?? 0) >= 50 ? 'bg-slate-900/70 text-emerald-300' : 'bg-slate-900/70 text-amber-300'}`}>
            카메라 {c?.camFps ?? '—'}fps
          </span>
          <span className="rounded bg-slate-900/70 text-cyan-300 px-1.5 py-0.5">분석 {c?.procFps ?? '—'}fps</span>
        </div>
        {hint && <p className="absolute bottom-1 inset-x-1 rounded bg-black/70 text-amber-200 text-[10px] font-bold px-2 py-1">{hint}</p>}
      </div>
    );
  };

  if (stage === 'setup') {
    return (
      <div className="fixed inset-0 z-[80] bg-slate-50 dark:bg-slate-950 overflow-y-auto p-4" style={{ height: '100dvh', paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
        <button onClick={onBack} className="measure-back">← 뒤로</button>
        <h2 className="mt-16 text-lg font-black text-slate-900 dark:text-white">3카메라 보행·러닝 (옆 · 뒤 · 앞)</h2>
        <p className="text-xs text-slate-500 mt-1">트레드밀 기준으로 카메라를 방향별로 지정하세요. 쓰지 않는 방향은 '사용 안 함'으로 두면 됩니다.</p>
        <div className="mt-4 space-y-3">
          {CAM_ROLES.map((role) => (
            <label key={role} className="block">
              <span className="text-xs font-black text-slate-700 dark:text-slate-200">{CAM_ROLE_LABEL[role]} 카메라{role === 'side' ? ' (접지·체공·몸통·무릎)' : role === 'back' ? ' (골반·보행폭)' : ' (무릎 정렬)'}</span>
              <select value={roles[role] || ''} onChange={(e) => chooseRole(role, e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm p-2">
                <option value="">사용 안 함</option>
                {devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="mt-3 flex gap-1 text-[11px] font-black">
          {[['auto', '걷기/달리기 자동'], ['walk', '걷기'], ['run', '달리기']].map(([k, label]) => (
            <button key={k} onClick={() => setGaitMode(k)} className={`rounded-full px-3 py-1 ${gaitMode === k ? 'bg-cyan-400 text-slate-950' : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>{label}</button>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-500 leading-relaxed">
          USB 웹캠 3대는 서로 다른 USB 포트(가능하면 PC 뒷면)에 나눠 꽂아 주세요. 허브 하나에 몰리면 프레임이 떨어질 수 있어요.
          시작하면 카메라별 '카메라 fps / 분석 fps'가 화면에 표시됩니다.
        </p>
        {err && <p className="mt-3 text-xs font-bold text-red-500">{err}</p>}
        <button disabled={busy || !devices.length} onClick={start}
          className="mt-5 w-full rounded-xl bg-amber-500 disabled:opacity-40 text-slate-950 font-black py-3">
          {busy ? '카메라·분석 엔진 준비 중…' : '시작'}
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950 flex flex-col" style={{ height: '100dvh' }}>
      <div className="px-3 pt-[max(10px,env(safe-area-inset-top))] pb-2 flex items-center gap-2">
        <button onClick={() => { stopAll(); onBack?.(); }} className="measure-back">← 뒤로</button>
        {stage === 'live' && (
          <button onClick={quickShutter} className="rounded-full bg-black/55 border border-white/25 text-white text-[10px] font-bold px-2.5 py-1">빠른 셔터</button>
        )}
        {stage === 'recording' && <span className="ml-auto text-sm font-black text-red-400">● {recSec}s</span>}
      </div>
      {shutterMsg && stage === 'live' && <p className="px-3 text-[10px] text-amber-200">{shutterMsg}</p>}
      {err && <p className="px-3 text-xs font-bold text-red-400">{err}</p>}

      {(stage === 'live' || stage === 'recording') && (
        <div className="flex-1 min-h-0 p-2 grid gap-2" style={{ gridTemplateColumns: activeRoles.length > 1 ? '2fr 1fr' : '1fr', gridTemplateRows: activeRoles.length > 2 ? '1fr 1fr' : '1fr' }}>
          {activeRoles.map((role, i) => camTile(role, i === 0 && activeRoles.length > 2))}
        </div>
      )}

      {stage === 'preview' && (
        <div className="flex-1 overflow-y-auto p-4 pt-12 text-slate-100">
          <p className="text-sm font-black">측정 완료 — {saveState === 'saving' ? '저장 중…' : saveState === 'saved' ? '저장됨' : saveState === 'error' ? '저장 실패(아래에서 다시 시도)' : ''}</p>
          {result && (
            <>
              <p className="mt-2 text-xs text-slate-300">동기 품질: {SYNC_QUALITY_KO[result.reportData.multiCam.sync.quality] || '확인 불가'}
                {result.reportData.multiCam.sync.maxOffsetMs != null ? ` (최대 ${result.reportData.multiCam.sync.maxOffsetMs}ms)` : ''}</p>
              <ul className="mt-2 text-xs text-slate-300 space-y-1">
                {Object.entries(result.reportData.multiCam.cameras).map(([role, c]) => (
                  <li key={role}>{CAM_ROLE_LABEL[role]}: {c.frames}프레임 · {c.fps ?? '—'}fps · 간격 흔들림 {c.jitterMs ?? '—'}ms</li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={saveVideos} className="rounded-lg bg-slate-700 text-white text-xs font-black px-3 py-2">영상 3개 + 동기 정보 저장(PC)</button>
                <button onClick={again} className="rounded-lg bg-amber-500 text-slate-950 text-xs font-black px-3 py-2">다시 측정</button>
                {saveState === 'error' && (
                  <button onClick={() => { savedKeyRef.current = null; setSaveState('idle'); setResult({ ...result }); }} className="rounded-lg bg-red-500 text-white text-xs font-black px-3 py-2">저장 다시 시도</button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {(stage === 'live' || stage === 'recording') && (
        <div className="p-3 pb-[max(12px,env(safe-area-inset-bottom))] flex justify-center">
          {stage === 'live'
            ? <button onClick={startRecording} className="rounded-full bg-red-500 text-white font-black px-8 py-3">● 3대 동시 녹화·분석 시작</button>
            : <button onClick={handleStopTap} className="rounded-full bg-white text-slate-950 font-black px-8 py-3">■ 종료</button>}
        </div>
      )}
    </div>
  );
}
