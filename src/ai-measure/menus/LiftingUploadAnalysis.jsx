// ai-measure/menus/LiftingUploadAnalysis.jsx
// ════════════════════════════════════════════════════════════════════════
//  역도 / VBT 고속영상(슬로모) 업로드 분석.
//   · 점프 업로드와 동일한 엔진(analyzeUploadedVideo)·프리셋(CAPTURE_PRESETS).
//   · [2026-12-02 밤] 바벨 추적 = 원판(450mm) 원형 추적(plateTracker.js) — 실시간 VBT 와 같은 방식, 탭 불필요.
//       1) 첫 프레임에서 원판 후보를 찾아 고리로 보여 준다(원하면 눌러서 고정).
//       2) 모든 프레임(사람 인식 실패 프레임 포함)에서 원판을 따라가고, 움직이는 원판만 바벨 원판으로 확정.
//       3) 같은 프레임이 두 번 잡힌 것은 버리고(계단식 잡음), 시간 기준 영위상 2차 평활 후 속도를 낸다.
//       4) 거리 기준 = 추적한 전체 프레임의 원판 지름 중앙값(450mm). 원판을 못 잡으면 손목 중점으로 대신한다.
//   · 슬로모 배수(playbackRate)로 tMs 를 실제 시간축으로 보정 → 속도 정확.
//   · 고속영상이므로 peakVelocity 게이트 통과(실측). 실시간(30fps)에선 못 내던 값.
//   · 추적 데이터(궤적·속도)를 평가의 1차 근거로 삼는다(요구사항 7).
//
//  결과는 onComplete(report) 로 상위(Hub)에 전달 → 통합 리포트로 저장·표시.
// ════════════════════════════════════════════════════════════════════════
import { resolveBodyMetrics } from '../../services/bodyMetrics';
import React, { useState, useRef, useCallback } from 'react';
import { analyzeUploadedVideo, CAPTURE_PRESETS } from '../core/videoAnalyzer';
import { createPlateTracker, grabGrayFrame, detectCircles, drawPlateRing, frameDiff, smoothTrack, decimateTrack } from '../core/plateTracker';
import { autoReferenceFromPlate } from '../core/plateDisc';
import { personHeightRatio, barbellPoint } from '../core/barbell';
import { calcVBT } from '../core/performance';
import {
  computeBarVelocities, estimateMeanPower, vbtConfidence,
  buildLiftingPayload, exerciseLabel,
} from '../core/lifting';
import { countRepsFromSeries } from '../core/repCounter';
import {
  CALIBRATION_PRESETS, buildReferenceScale, ratioToCm,
  resolveDistanceScale, serializeDistanceScale,
} from '../core/calibration';
import { buildRepVelocityMetrics } from '../core/repVelocity';
import { buildLoadVelocityPoint } from '../core/loadVelocityProfile';
import { plateCmPerRatio, PLATE_CALIBRATION_TAGS } from '../core/plates';

// 고속영상은 시간이 걸려도 정확도가 우선 — 실시간(288px)보다 큰 그림으로 원판을 잰다(서브픽셀 정밀도↑)
const UPLOAD_FRAME_PX = 384;

export default function LiftingUploadAnalysis({
  member, onBack, onComplete, mode = 'lifting', exerciseType,
}) {
  const [phase, setPhase] = useState('idle'); // idle | seeding | ready | analyzing | done | error
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [fileName, setFileName] = useState('');
  const [capture, setCapture] = useState('slowmo240');
  const [plateInfo, setPlateInfo] = useState({ count: 0, picked: false }); // 첫 프레임 원판 후보 수 / 눌러서 고정했는지
  const [referenceLengthCm, setReferenceLengthCm] = useState(CALIBRATION_PRESETS[0].lengthCm);
  const [referenceScale, setReferenceScale] = useState(null);
  const [calibrating, setCalibrating] = useState(false);
  const [calibrationPointCount, setCalibrationPointCount] = useState(0);

  const videoRef = useRef(null);
  const plateTrRef = useRef(createPlateTracker());
  const grayRef = useRef({});
  const overlayRef = useRef(null);   // 첫 프레임 원판 후보 고리(화면 표시용)
  const candsRef = useRef([]);
  const pickedRef = useRef(null);
  const calibrationPointsRef = useRef([]);
  const abortRef = useRef(null);
  const bodyRes = resolveBodyMetrics(member); // 회원 신체기록(body 탭) 포함
  const heightCm = bodyRes.height ? Number(bodyRes.height) : null;
  const weightKg = bodyRes.weight ? Number(bodyRes.weight) : null;

  const handleFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    setErrorMsg('');
    plateTrRef.current = createPlateTracker();
    candsRef.current = []; pickedRef.current = null;
    setPlateInfo({ count: 0, picked: false });
    calibrationPointsRef.current = [];
    setCalibrationPointCount(0);
    setCalibrating(false);
    setReferenceScale(null);
    const v = videoRef.current;
    if (v) {
      v.src = URL.createObjectURL(f);
      v.onloadeddata = () => {
        // 첫 프레임에 멈춰 세우고 원판 후보를 찾는다(자동). 원하면 눌러서 고정.
        v.addEventListener('seeked', () => detectFirstFrame(), { once: true });
        try { v.currentTime = 0.001; } catch (err) { /* noop */ }
        setPhase('seeding');
      };
    }
  };

  // 첫 프레임 원판 후보 고리 그리기(흰 점선=후보, 초록=눌러서 고정한 원판)
  const drawOverlay = () => {
    const v = videoRef.current, cv = overlayRef.current, gf = grayRef.current;
    if (!v || !cv || !v.videoWidth || !gf?.w) return;
    if (cv.width !== v.videoWidth || cv.height !== v.videoHeight) { cv.width = v.videoWidth; cv.height = v.videoHeight; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    const mk = (c, locked) => ({ x: c.cx / gf.w, y: c.cy / gf.h, rx: c.r / gf.w, ry: c.r / gf.h, locked, lost: false });
    if (pickedRef.current) drawPlateRing(ctx, cv.width, cv.height, mk(pickedRef.current, true));
    else candsRef.current.forEach((c) => drawPlateRing(ctx, cv.width, cv.height, mk(c, false)));
  };
  const detectFirstFrame = () => {
    const v = videoRef.current;
    const gf = v ? grabGrayFrame(v, grayRef.current, UPLOAD_FRAME_PX) : null;
    if (!gf) return;
    candsRef.current = detectCircles(gf.gray, gf.w, gf.h, { maxCandidates: 6 });
    setPlateInfo({ count: candsRef.current.length, picked: false });
    drawOverlay();
  };

  // 영상 첫 프레임에서 기준물 두 점(거리 보정, 선택).
  const addCalibrationPoint = useCallback((point) => {
    const next = [...calibrationPointsRef.current, point].slice(-2);
    calibrationPointsRef.current = next;
    setCalibrationPointCount(next.length);
    if (next.length < 2) return;

    const scale = buildReferenceScale(next, referenceLengthCm);
    if (!scale) {
      setErrorMsg('거리 보정 기준 길이를 다시 확인해 주세요.');
      calibrationPointsRef.current = [];
      setCalibrationPointCount(0);
      return;
    }
    setReferenceScale(scale);
    setCalibrating(false);
    setErrorMsg('');
  }, [referenceLengthCm]);

  const onTapVideo = (e) => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || phase !== 'seeding') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clientX = (e.touches?.[0]?.clientX ?? e.clientX) - rect.left;
    const clientY = (e.touches?.[0]?.clientY ?? e.clientY) - rect.top;
    const vAR = v.videoWidth / v.videoHeight;
    const bAR = rect.width / rect.height;
    let drawW = rect.width, drawH = rect.height, offX = 0, offY = 0;
    if (vAR > bAR) { drawH = rect.width / vAR; offY = (rect.height - drawH) / 2; }
    else { drawW = rect.height * vAR; offX = (rect.width - drawW) / 2; }
    const nx = (clientX - offX) / drawW;
    const ny = (clientY - offY) / drawH;
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
    if (calibrating) {
      addCalibrationPoint({ x: nx, y: ny });
      return;
    }
    // 누른 곳의 원판으로 고정(자동으로 다른 원판을 고를까 걱정될 때). 첫 프레임에서 다시 찾는다.
    const gf = grabGrayFrame(v, grayRef.current, UPLOAD_FRAME_PX);
    if (!gf) return;
    const cands = detectCircles(gf.gray, gf.w, gf.h, { maxCandidates: 6, minCoverage: 0.25, minPeak: 0.07 });
    const tx = nx * gf.w, ty = ny * gf.h;
    const hit = cands.filter((c) => Math.hypot(c.cx - tx, c.cy - ty) <= c.r * 1.15).sort((a, b) => b.r - a.r)[0];
    if (hit) {
      plateTrRef.current = createPlateTracker();
      plateTrRef.current.forceLock(hit);
      pickedRef.current = hit;
      setPlateInfo({ count: cands.length, picked: true });
      setErrorMsg('');
    } else {
      setErrorMsg('누른 곳에서 원판 테두리를 못 찾았습니다 — 원판 가운데를 눌러 주세요(안 눌러도 자동으로 찾습니다).');
    }
    candsRef.current = cands;
    drawOverlay();
  };

  const startAnalyze = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setPhase('analyzing'); setProgress(0); setErrorMsg('');

    // 눌러서 고정했으면 그 원판으로, 아니면 새로 시작(움직이는 원판을 자동으로 확정)
    if (!pickedRef.current) plateTrRef.current = createPlateTracker();
    const tr = plateTrRef.current;
    const holder = { };
    const phSamples = [];
    const wristPath = [];     // 원판을 끝내 못 잡았을 때 대신 쓸 손목 중점 {x,y,ts}
    let analyzedFrames = 0, distinctFrames = 0, dupFrames = 0, lostFrames = 0, trackedFrames = 0;
    let prevGray = null;
    const tsList = [];        // 서로 다른 프레임의 실제 시간축(ms)

    const abort = new AbortController();
    abortRef.current = abort;
    const preset = CAPTURE_PRESETS[capture] || CAPTURE_PRESETS.normal;

    try {
      const result = await analyzeUploadedVideo({
        video, signal: abort.signal,
        targetFps: preset.targetFps, playbackRate: preset.playbackRate,
        onProgress: setProgress,
        onAnyFrame: ({ landmarks, tMs, index }) => {
          analyzedFrames++;
          const gf = grabGrayFrame(video, holder, UPLOAD_FRAME_PX);
          if (!gf) return;
          // 같은 프레임이 다시 잡혔으면(seek 가 같은 장면) 버린다 — 계단식 궤적·순간속도 잡음 방지
          if (prevGray && frameDiff(gf.gray, prevGray) < 0.35) { dupFrames++; return; }
          prevGray = Float32Array.from(gf.gray);
          distinctFrames++;
          tsList.push(tMs);
          if (landmarks) {
            const ph = personHeightRatio(landmarks);   // 키 환산(원판을 못 잡았을 때만 쓰임)
            if (ph) phSamples.push(ph);
            const wb = barbellPoint(landmarks);
            if (wb) wristPath.push({ x: wb.x, y: wb.y, ts: tMs });
          }
          const cur = tr.current();
          if ((!tr.isLocked() || cur?.lost) && index % 3 === 0) {
            const wb = landmarks ? barbellPoint(landmarks) : null;
            tr.scan(gf.gray, gf.w, gf.h, wb ? { x: wb.x, y: wb.y } : null);
          }
          const c = tr.update(gf.gray, gf.w, gf.h, tMs);
          if (tr.isLocked()) { if (c && !c.lost) trackedFrames++; else lostFrames++; }
        },
      });

      if (result.aborted) { setPhase('ready'); return; }

      // 바 위치 출처: 원판(확정) 우선, 없으면 손목 중점
      const plateHist = tr.isLocked() ? tr.history(-Infinity) : [];
      const barSource = plateHist.length >= 10 ? 'plate' : (wristPath.length >= 10 ? 'wrist' : null);
      if (!barSource) {
        setErrorMsg('바벨 움직임을 추적하지 못했습니다. 옆에서 원판 전체가 보이게 찍은 영상으로 다시 시도하세요(원판을 눌러 지정할 수도 있습니다).');
        setPhase('error'); return;
      }
      const rawTrack = barSource === 'plate' ? plateHist : wristPath;
      // 프레임 간격의 중앙값 → 평활 창(±1.6프레임, 최소 ±25ms). 고속영상일수록 창이 촘촘해 최고속도가 덜 깎인다.
      const gaps = [];
      for (let i = 1; i < rawTrack.length; i++) gaps.push(rawTrack[i].ts - rawTrack[i - 1].ts);
      gaps.sort((p, q) => p - q);
      const medGap = gaps.length ? gaps[gaps.length >> 1] : 33;
      const smoothMs = Math.max(25, medGap * 1.6);
      // 평활 후 약 15ms 간격으로 솎아 속도를 낸다(240fps 이웃 프레임 차이는 미세 떨림이 최고속도를 부풀림)
      const track = decimateTrack(smoothTrack(rawTrack, { halfWindowMs: smoothMs }), 15);
      const rawPath = track.map((p) => ({ x: p.x, y: p.y, ts: p.ts }));
      const ys = rawPath.map((p) => p.y);
      const sum = {
        romRatio: Math.max(...ys) - Math.min(...ys),
        durationMs: rawPath[rawPath.length - 1].ts - rawPath[0].ts,
      };

      // 거리 기준: 직접 찍은 기준물 > 원판 지름(추적 전체 중앙값, 450mm) > 키 환산
      const phs = phSamples.filter(Boolean).sort((a, b) => a - b);
      const phMed = phs.length ? phs[Math.floor(phs.length / 2)] : null;
      const rMed = barSource === 'plate' ? tr.radiusEstimate() : null;
      const plateRef = rMed && holder.h ? autoReferenceFromPlate((2 * rMed) / holder.h, { tag: 'track' }) : null;
      const scale = resolveDistanceScale({ referenceScale: referenceScale || plateRef, personHeightRatio: phMed, heightCm });
      const romCm = ratioToCm(sum.romRatio, scale.cmPerRatio);

      // 실측 평균 fps(슬로모 보정 후 실제 시간축).
      let avgFps = null, fpsJitter = null;
      if (tsList.length > 2) {
        const sorted = [...tsList].sort((a, b) => a - b);
        const fg = [];
        for (let i = 1; i < sorted.length; i++) fg.push(sorted[i] - sorted[i - 1]);
        const meanGap = fg.reduce((s, x) => s + x, 0) / fg.length;
        // tsList 는 "서로 다른 프레임"의 실제 시간축(슬로모 보정 후) — 같은 프레임 중복을 빼고 잰 실제 fps
        avgFps = meanGap > 0 ? Math.round(1000 / meanGap) : null;
        const gStd = Math.sqrt(fg.reduce((s, x) => s + (x - meanGap) ** 2, 0) / fg.length);
        fpsJitter = meanGap > 0 ? Math.round((gStd / meanGap) * 100) : null;
      }

      // 속도 계산용 시계열(cm·실시간 ms). ratio→cm 환산 후 computeBarVelocities.
      const cmPerRatio = scale.cmPerRatio;
      let velo = { meanVelocity: null, peakVelocity: null, peakReason: 'no_data', romCm, durationSec: sum.durationMs / 1000 };
      if (cmPerRatio && rawPath.length >= 2) {
        const series = rawPath.map(s => ({ yCm: s.y * cmPerRatio, ts: s.ts }));
        // 고속영상이므로 source='upload' → peakVelocity 게이트 통과(실측).
        velo = computeBarVelocities(series, { source: 'upload', fps: avgFps || undefined });
        if (velo.romCm == null) velo.romCm = romCm;
      } else {
        // cm 환산 불가(키 없음 등) → 평균속도만 ratio 기반 근사, peak 는 미산출.
        const sec = sum.durationMs / 1000;
        velo.meanVelocity = romCm && sec ? Math.round((romCm / 100 / sec) * 100) / 100 : null;
      }

      const lostRatio = barSource === 'plate'
        ? (trackedFrames + lostFrames ? lostFrames / (trackedFrames + lostFrames) : null)
        : (distinctFrames ? 1 - wristPath.length / distinctFrames : null);
      const conf = vbtConfidence({
        isCalibrated: scale.isCalibrated, lostRatio,
        durationSec: velo.durationSec, source: 'upload', romCm: velo.romCm,
      });

      // VBT 모드면 존 판정 추가.
      let zone = null;
      if (mode === 'vbt' && velo.meanVelocity != null) {
        const vbt = calcVBT((velo.romCm || 0) / 100, velo.durationSec || 0);
        zone = vbt?.zone?.label || null;
      }

      // 렙 자동 카운트(추적 경로의 수직 위치 왕복).
      const reps = countRepsFromSeries(rawPath, { withPending: true });
      const repVelocity = buildRepVelocityMetrics(rawPath, {
        cmPerRatio,
        source: 'upload',
        fps: avgFps || undefined,
      });
      const loadVelocityPoint = buildLoadVelocityPoint({
        exerciseType,
        weight: weightKg,
        meanVelocity: repVelocity.summary.averageMeanVelocity ?? velo.meanVelocity,
        repVelocity,
        reps: repVelocity.summary.repCount || reps,
        source: 'upload',
      });

      const report = buildLiftingPayload({
        mode,
        exerciseType,
        source: 'upload',
        metrics: {
          meanVelocity: velo.meanVelocity,
          peakVelocity: velo.peakVelocity,
          peakReason: velo.peakReason,
          rangeOfMotion: velo.romCm,
          meanPower: estimateMeanPower(weightKg, velo.meanVelocity),
          velocityLoss: repVelocity.summary.velocityLossPct,
          confidenceScore: conf.score,
        },
        metadata: {
          weight: weightKg,
          isCalibrated: scale.isCalibrated,
          heightCm,
          calibration: serializeDistanceScale(scale),
          calibrationSource: scale.source,
          zone,
          reps: repVelocity.summary.repCount || reps,
          repVelocity,
          loadVelocityPoint,
          confidenceReasons: conf.reasons,
          barSource,                       // 'plate'(원판 원형 추적) | 'wrist'(손목 중점)
          plateRadiusPx: rMed != null ? Math.round(rMed * 10) / 10 : null,
          lostRatio: lostRatio != null ? Math.round(lostRatio * 100) / 100 : null,
        },
        extra: {
          durationSec: velo.durationSec,
          precision: {
            analyzedFrames,
            distinctFrames,                // 같은 프레임 중복을 뺀 실제 분석 프레임 수
            duplicateFrames: dupFrames,
            lostFrames,
            smoothingHalfWindowMs: Math.round(smoothMs),
            barSource,
            captureMode: capture,
            playbackRate: result.playbackRate,
            measuredAvgFps: avgFps,
            fpsJitterPct: fpsJitter,
            durationSec: Math.round((result.realDurationSec || 0) * 100) / 100,
            calibration: serializeDistanceScale(scale),
            calibrationSource: scale.source,
          },
          valid: !!sum,
        },
      });

      setPhase('done');
      if (typeof onComplete === 'function') await onComplete(report);
    } catch (err) {
      setErrorMsg('분석 중 오류가 발생했습니다: ' + (err?.message || err));
      setPhase('error');
    }
  }, [member, onComplete, capture, heightCm, weightKg, mode, exerciseType, referenceScale]);

  const cancel = () => { abortRef.current?.abort(); };

  const modeLabel = mode === 'vbt' ? 'VBT' : '역도';
  const exLabel = exerciseType ? exerciseLabel(exerciseType) : '';

  return (
    <div className="absolute inset-0 bg-slate-50 dark:bg-slate-950 flex flex-col" style={{ paddingTop: 'max(176px, calc(env(safe-area-inset-top) + 176px))' }}>
      <div className="flex-1 overflow-y-auto px-5 pb-6 flex flex-col items-center gap-4">
        {/* 미리보기/탭 영역 */}
        <div className="relative w-full max-w-md overflow-hidden rounded-xl bg-black aspect-[3/4]"
          onPointerDown={onTapVideo}>
          <video ref={videoRef} className="h-full w-full object-contain"
            playsInline muted controls={false} />
          {/* 첫 프레임 원판 후보 고리(흰 점선=후보, 초록=눌러서 고정) */}
          <canvas ref={overlayRef} className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${phase === 'seeding' ? '' : 'hidden'}`} />
          {phase === 'seeding' && (
            <div className="absolute inset-x-0 top-2 mx-auto w-fit max-w-[92%] rounded-full bg-amber-500/90 px-3 py-1 text-center text-[11px] font-black text-slate-950">
              {plateInfo.picked ? '원판 고정됨 ✓ (초록 고리)'
                : plateInfo.count ? `원판 후보 ${plateInfo.count}개 — 움직이는 원판을 자동으로 고릅니다 (눌러서 고정 가능)`
                : '원판 자동 인식 — 분석 중 움직이는 원판을 찾습니다 (원판을 눌러 지정 가능)'}
            </div>
          )}
          {phase === 'seeding' && (calibrating || referenceScale) && (
            <div className="absolute inset-x-0 top-10 mx-auto w-fit rounded-full bg-cyan-400/90 px-3 py-1 text-[11px] font-black text-slate-950">
              {calibrating ? `거리 보정 ${calibrationPointCount}/2` : '기준물 보정 완료'}
            </div>
          )}
          {phase === 'analyzing' && (
            <div className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/70 px-3 py-1 text-xs font-black text-amber-700 dark:text-amber-300 backdrop-blur">
              추적 분석 중 {progress}%
            </div>
          )}
        </div>

        {heightCm
          ? <p className="text-[11px] text-emerald-700 dark:text-emerald-400">회원 키 {heightCm}cm로 cm 환산·속도 보정</p>
          : <p className="text-[11px] text-amber-700 dark:text-amber-400">키 미입력 — 속도는 상대값으로만 표시됩니다</p>}

        {phase === 'idle' && (
          <>
            <p className="text-center text-sm text-slate-600 dark:text-slate-300 max-w-md">
              {modeLabel} {exLabel} · 옆에서 촬영한 고속영상(120/240fps)을 올리면 바벨 궤적과
              속도를 분석합니다. 슬로모 영상일수록 최고속도까지 정확합니다.
            </p>
            <label className="cursor-pointer rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-6 py-3 transition-colors">
              영상 파일 선택
              <input type="file" accept="video/*" onChange={handleFile} className="hidden" />
            </label>
          </>
        )}

        {fileName && phase !== 'idle' && <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-md">📁 {fileName}</p>}

        {phase === 'seeding' && (
          <div className="w-full max-w-md space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">촬영 모드(슬로모 배수)</label>
              <select value={capture} onChange={e => setCapture(e.target.value)}
                className="w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm">
                {Object.entries(CAPTURE_PRESETS).map(([k, p]) => (
                  <option key={k} value={k}>{p.label}</option>
                ))}
              </select>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900/70 border border-slate-300 dark:border-slate-700 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">기준 길이(cm)</label>
                <input
                  type="number"
                  min="5"
                  max="300"
                  step="0.5"
                  value={referenceLengthCm}
                  onChange={e => setReferenceLengthCm(Number(e.target.value) || 0)}
                  className="w-20 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 px-2 py-1.5 text-center text-sm font-mono text-white"
                />
              </div>
              <button
                onClick={() => {
                  calibrationPointsRef.current = [];
                  setCalibrationPointCount(0);
                  setCalibrating(v => !v);
                }}
                className={`w-full rounded-lg py-2 text-xs font-black ${calibrating ? 'bg-cyan-400 text-slate-950' : referenceScale ? 'bg-emerald-500 text-slate-950' : 'bg-slate-200 dark:bg-slate-700 text-white'}`}>
                {calibrating ? '영상에서 기준물 양끝 2점 터치' : referenceScale ? '기준물 보정 다시 하기' : '기준물 거리 보정'}
              </button>
            </div>
            <button onClick={startAnalyze}
              className="w-full rounded-xl bg-amber-500 text-slate-950 font-black py-3 active:scale-95 disabled:opacity-50">
              추적 분석 시작
            </button>
            <label className="block text-center cursor-pointer text-[11px] text-slate-500 dark:text-slate-400 underline">
              다른 영상 선택
              <input type="file" accept="video/*" onChange={handleFile} className="hidden" />
            </label>
          </div>
        )}

        {phase === 'analyzing' && (
          <div className="w-full max-w-md space-y-2">
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full bg-amber-500 transition-all" style={{ width: `${progress}%` }} />
            </div>
            <button onClick={cancel} className="w-full rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 text-sm">취소</button>
          </div>
        )}

        {phase === 'done' && <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">✓ 분석 완료 — 리포트로 이동합니다…</p>}

        {(phase === 'error' || errorMsg) && (
          <div className="w-full max-w-md space-y-2">
            <p className="text-center text-xs text-red-700 dark:text-red-400">{errorMsg}</p>
            <label className="block text-center cursor-pointer rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 text-sm">
              다른 영상 선택
              <input type="file" accept="video/*" onChange={handleFile} className="hidden" />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
