import { RunMechanicsTracker } from '../core/runMechanics';
import { GaitPhaseTracker } from '../core/gaitPhases';
import React, { useState, useEffect, useRef } from 'react';
import {
  GaitCycleTracker, jointAnglesFromPose, AngleAccumulator,
  pelvisRelativeFeet, cameraAngleQuality, detectOrientation, BiomechAccumulator,
  DynamicKneeAlignmentTracker
} from '../core/gaitBiomechanics';
import { boostedGain } from '../core/audioCue';
import { loadPoseLandmarker, detectPoseFrame, isPoseReady, closePoseLandmarker } from '../core/poseBackend';
import { openMainCameraStream, describeCameraError } from '../core/cameraSelect';
import { shareReportWithVideo } from '../core/reportShare';
import { pickRecorderMime, MEASURE_RECORD_FPS, createFrameGate, measureRecorderOptions } from '../core/recordSink';
import { tagMeasureVideo } from '../core/videoNaming';
import { drawGaugeHud } from '../core/recordingOverlay';
import { lockZoom, unlockZoom } from '../../utils/viewportLock';
import { isSkeletonEnabled } from '../core/skeletonPref';
import SkeletonToggleChip from './SkeletonToggleChip';
import { drawAnkleTrail } from '../core/trajectoryPref';
import TrajectoryToggleChip from './TrajectoryToggleChip';
import { useCameraRotation } from '../core/useCameraRotation';
import { rotateLandmarksNormalized } from '../core/recordAspect';
import GaugeHud from './GaugeHud';
import { drawGaitGuides } from '../core/gaitGuide';

// 캘리브레이션: 세이프존 + 인식 안정이 이만큼 유지되면 락
const CALIB_HOLD_MS = 800; // 사람이 잡히면 거의 즉시 인식(0.8초 안정화로 깜빡임만 방지)
const RECORD_FPS = MEASURE_RECORD_FPS; // [2026-12-11] 실시간 녹화 60fps 고정
// 화면비별 녹화 출력 해상도 (캔버스 합성 → 검은 영역 없이 꽉 채워 크롭)
const OUTPUT_SIZE = {
  '3/4': { width: 1080, height: 1440 },
  '1/1': { width: 1080, height: 1080 },
};
// 원본 비디오를 타겟 비율에 맞춰 중앙 크롭 (검은 여백 없음)
// rotationDeg: useCameraRotation 값과 동일한 값을 넘기면 회전 보정된 화면이 그대로 녹화된다.
function drawCover(ctx, video, width, height, rotationDeg = 0) {
  const sw0 = video.videoWidth, sh0 = video.videoHeight;
  if (!sw0 || !sh0) return false;
  const rot = (((Math.round((Number(rotationDeg) || 0) / 90) * 90) % 360) + 360) % 360;
  if (!rot) {
    const sr = sw0 / sh0, tr = width / height;
    let sx = 0, sy = 0, sw = sw0, sh = sh0;
    if (sr > tr) { sw = sh0 * tr; sx = (sw0 - sw) / 2; }
    else { sh = sw0 / tr; sy = (sh0 - sh) / 2; }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
    return true;
  }
  const swapped = rot === 90 || rot === 270;
  const tw = swapped ? height : width, th = swapped ? width : height;
  const sr = sw0 / sh0, tr = tw / th;
  let sx = 0, sy = 0, sw = sw0, sh = sh0;
  if (sr > tr) { sw = sh0 * tr; sx = (sw0 - sw) / 2; }
  else { sh = sw0 / tr; sy = (sh0 - sh) / 2; }
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(video, sx, sy, sw, sh, -tw / 2, -th / 2, tw, th);
  ctx.restore();
  return true;
}

// 대형 시인성 HUD: 케이던스(주지표)·입각/유각을 상단 좌/우 가장자리에 크게,
// 걸음 수는 보조 한 줄로 — 피사체(중앙)를 가리지 않는다. 녹화 영상에 그대로 번인.
function drawMetricOverlay(ctx, reportTimeMs, tracker, width, height) {
  const summary = tracker?.summary?.() || {};
  drawGaugeHud(ctx, width, height, {
    title: 'GAIT',
    recording: true,
    elapsedSec: Number.isFinite(reportTimeMs) ? reportTimeMs / 1000 : null,
    accent: '#22d3ee',
    gauge: { label: '케이던스', value: summary.averageCadenceSpm ?? null, unit: 'spm' },
    stats: [
      { label: '입각/유각', value: summary.stancePct != null ? `${summary.stancePct}/${summary.swingPct}` : null, unit: '%' },
      { label: '걸음 수', value: summary.totalSteps ?? 0 },
    ],
  });
}
// BlazePose 하반신 연결 (보행 분석 핵심 부위 중심)
const POSE_BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24], // 어깨~골반
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31], // 왼다리
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32], // 오른다리
];
// 검출된 포즈를 카메라 위에 스틱 피규어로 그린다. object-cover 비디오에 맞춰 좌표 보정.
function drawSkeleton(canvas, video, landmarks, locked) {
  if (!canvas || !video) return;
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, cw, ch);
  if (!landmarks) { canvas.__ankleTrail = null; return; }
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  // object-cover: 비디오를 캔버스에 꽉 채우며 크롭. 정규화 좌표를 화면 픽셀로 변환.
  const scale = Math.max(cw / vw, ch / vh);
  const dw = vw * scale, dh = vh * scale;
  const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
  const px = (p) => ox + p.x * dw;
  const py = (p) => oy + p.y * dh;

  // [발목 궤적 추가 2026-09-08] 스켈레톤 on/off와 완전히 독립된 오버레이라
  // 아래 isSkeletonEnabled() 이른 반환보다 먼저 그린다 — 스켈레톤을 꺼도
  // 궤적만 켜둘 수 있어야 한다(trajectoryPref.js 주석 참고).
  drawAnkleTrail(canvas, ctx, px, py, landmarks);

  if (!isSkeletonEnabled()) return; // OFF: 스켈레톤 미표시(추적·분석은 계속)
  const col = locked ? 'rgba(52,211,153,0.95)' : 'rgba(34,211,238,0.95)';
  // 뼈대
  ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (const [a, b] of POSE_BONES) {
    const pa = landmarks[a], pb = landmarks[b];
    if (!pa || !pb) continue;
    if ((pa.visibility != null && pa.visibility < 0.3) || (pb.visibility != null && pb.visibility < 0.3)) continue;
    ctx.beginPath(); ctx.moveTo(px(pa), py(pa)); ctx.lineTo(px(pb), py(pb)); ctx.stroke();
  }
  // 관절점
  ctx.fillStyle = locked ? 'rgba(52,211,153,1)' : 'rgba(255,255,255,0.95)';
  for (const i of [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
    const p = landmarks[i];
    if (!p || (p.visibility != null && p.visibility < 0.3)) continue;
    ctx.beginPath(); ctx.arc(px(p), py(p), 5, 0, Math.PI * 2); ctx.fill();
  }
}

// 피사체가 중앙 세이프존(상하좌우 15% 여백) 안에 있는지
function isInSafeZone(lm) {
  if (!Array.isArray(lm)) return false;
  // 골반·무릎·발목 중 충분수가 세이프존 안에 있으면 OK.
  // 발(아래쪽)이 박스 하단을 살짝 넘는 건 흔하므로, '하나라도 벗어나면 실패'가
  // 아니라 '안에 든 개수'로 판정해 jitter·경계 걸침에 관대하게 한다.
  let inside = 0, seen = 0;
  for (const i of [23, 24, 25, 26, 27, 28]) {
    const p = lm[i];
    if (!p || (p.visibility != null && p.visibility < 0.3)) continue;
    seen += 1;
    // 좌우는 여유 있게(0.1~0.9), 상단만 0.12, 하단은 거의 끝까지(0.98) 허용
    if (p.x >= 0.10 && p.x <= 0.90 && p.y >= 0.12 && p.y <= 0.98) inside += 1;
  }
  // 관절이 충분히 보이고(>=3), 그중 다수(>=3)가 존 안에 있으면 통과
  return seen >= 3 && inside >= 3;
}

const GAIT_MAX_RECORD_SEC = 60;

export default function GaitRunningAnalysis({ member, onBack, onSaveToFirebase, onSave, onOpenSavedReport }) {
  const saveToFirebase = onSaveToFirebase || onSave;

  const [view, setView] = useState('camera');
  const [isReady, setIsReady] = useState(false);   // 캘리브레이션 락
  const [recordingTime, setRecordingTime] = useState(0);
  const [warningMsg, setWarningMsg] = useState('');
  // 카메라 획득 자체가 실패했는지 — true 면 경고 옆에 '다시 시도'를 노출한다.
  const [cameraFailed, setCameraFailed] = useState(false);
  const [reportData, setReportData] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(''); // 녹화 영상 blob URL (state라야 비디오에 반영됨)
  const [saveState, setSaveState] = useState('idle'); // idle|saving|saved|error  회차 저장 상태
  const [shareMsg, setShareMsg] = useState('');
  const [poseLoaded, setPoseLoaded] = useState(false); // MediaPipe 준비 여부
  const [aspect, setAspect] = useState('3/4'); // 3/4 | 1/1
  const [orientation, setOrientation] = useState('unknown'); // side | back | front | unknown
  const orientationRef = useRef(null); // 히스테리시스용 직전 판정
  // [정면뷰 선택 2026-09-14] 측면/후면은 어깨·골반 너비 비율로 자동판별되지만,
  // 정면은 2D 관절좌표만으로는 후면과 기하학적으로 구분이 안 된다(gaitBiomechanics.js
  // detectOrientation 주석 참고) — 그래서 정면은 자동판별에 넣지 않고, 트레이너가
  // 촬영 전에 직접 고르는 수동 선택지로 추가한다. 'auto'면 기존 측면/후면
  // 자동판별을 그대로 쓰고, 'side'/'back'/'front'를 고르면 그 값으로 고정한다.
  const [viewMode, setViewMode] = useState('auto'); // auto | side | back | front
  // [2026-11-25] 측정 전 걷기/달리기 구분 — auto(케이던스로 자동) | walk | run. 고르면 기준·비교가 그 구분을 따른다.
  const [gaitModeSel, setGaitModeSel] = useState('auto');
  const gaitModeSelRef = useRef('auto');
  useEffect(() => { gaitModeSelRef.current = gaitModeSel; }, [gaitModeSel]);
  const viewModeRef = useRef('auto');
  useEffect(() => { viewModeRef.current = viewMode; }, [viewMode]);
  // 컴팩트 도구 (초시계/메트로놈)
  const [toolsOpen, setToolsOpen] = useState(false);
  const [toolTab, setToolTab] = useState('stopwatch');
  const [swElapsed, setSwElapsed] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [bpm, setBpm] = useState(160);
  const [metroPlaying, setMetroPlaying] = useState(false);
  const [liveMetrics, setLiveMetrics] = useState({ cadence: null, stancePct: null, swingPct: null, totalSteps: 0 });

  const armingSinceRef = useRef(null); // 안정 인식 시작 시각(ms)
  const lastTsRef = useRef(0);         // detectForVideo 타임스탬프 단조증가 보장
  const lostFramesRef = useRef(0);     // 캘리브레이션 jitter 관용 카운터
  const isReadyRef = useRef(false);    // 스켈레톤 색상용 (락 상태 미러)
  const aspectRef = useRef('3/4');
  const composeRafRef = useRef(null);  // 캔버스 합성 루프
  const recordCanvasRef = useRef(null);
  const recordStreamRef = useRef(null);
  const recordingStartedAtRef = useRef(0);
  const autoSavedRef = useRef(null); // 자동 저장 중복 방지 (저장한 measuredAt 기록)
  const swBaseRef = useRef(0);
  const swStartedAtRef = useRef(0);
  const swRafRef = useRef(null);
  const metroCtxRef = useRef(null);
  const metroTimerRef = useRef(null);
  const metroNextNoteRef = useRef(0);
  const metroBeatRef = useRef(0);
  const metricsLastUiRef = useRef(0);

  const videoRef = useRef(null);
  const skeletonCanvasRef = useRef(null);
  const [rotationDeg, cycleRotation] = useCameraRotation();
  // [2026-08-02] loop()가 requestAnimationFrame으로 자기 자신을 재귀호출하는
  // 단일 클로저라, rotationDeg를 직접 참조하면 회전 버튼을 눌러도 반영 안 됨
  // (JumpPrecisionAnalysis.jsx의 rotationDegRef와 동일 패턴).
  const rotationDegRef = useRef(0);
  useEffect(() => { rotationDegRef.current = rotationDeg; }, [rotationDeg]);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const recordedBlobRef = useRef(null);
  const reqFrameRef = useRef(null);
  const viewRef = useRef('camera');
  const previewUrlRef = useRef(null);

  // 데이터 파이프라인 인스턴스
  const trackerRef = useRef(new GaitCycleTracker());
  const angleAccRef = useRef(new AngleAccumulator());
  // [2026-08-27] "보행·러닝 관절 각도가 리포트에 제대로 반영되는지" 확인 과정에서
  // 발견: 업로드 분석(GaitUploadAnalysis.jsx)은 처음부터 BiomechAccumulator를
  // 써서 무릎 좌우 굽힘·몸통 기울기·골반 드롭·수직 진폭·무릎 대칭·보폭 비율을
  // 리포트에 저장하는데, 실시간(라이브) 화면인 이 파일은 애초에 이 누적기를
  // import조차 하지 않아 해당 지표들이 전부 빠진 채 저장되고 있었다(기본값이
  // 라이브 모드라 실제로는 대부분의 측정에 영향). 업로드 경로와 동일하게 추가.
  const biomechAccRef = useRef(new BiomechAccumulator());
  // [동적 무릎 정렬 2026-09-14] 정면뷰 전용 — 측면/후면에선 좌우 무릎이
  // 겹쳐 보여 폭 계산 자체가 신뢰 불가하므로 녹화 루프에서 orientation
  // === 'front'일 때만 push한다(아래 startVisionPipeline 참고).
  const kneeAlignAccRef = useRef(new DynamicKneeAlignmentTracker());
  const runMechRef = useRef(new RunMechanicsTracker()); // [2026-11-23] 접지·체공·오버스트라이드·팔 스윙
  const phaseRef = useRef(new GaitPhaseTracker()); // [2026-12-09] 걸음 8단계별 각도(측면 촬영만)

  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => { aspectRef.current = aspect; }, [aspect]);
  useEffect(() => { isReadyRef.current = isReady; }, [isReady]);

  useEffect(() => {
    if (!swRunning) return undefined;
    swStartedAtRef.current = performance.now();
    const tick = () => {
      setSwElapsed(swBaseRef.current + (performance.now() - swStartedAtRef.current));
      swRafRef.current = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      if (swRafRef.current) cancelAnimationFrame(swRafRef.current);
      swRafRef.current = null;
      swBaseRef.current += performance.now() - swStartedAtRef.current;
    };
  }, [swRunning]);

  const resetStopwatch = () => {
    if (swRafRef.current) cancelAnimationFrame(swRafRef.current);
    swRafRef.current = null;
    swBaseRef.current = 0;
    swStartedAtRef.current = performance.now();
    setSwElapsed(0);
    setSwRunning(false);
  };

  useEffect(() => {
    if (metroTimerRef.current) {
      clearInterval(metroTimerRef.current);
      metroTimerRef.current = null;
    }
    if (!metroPlaying) return undefined;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return undefined;
    if (!metroCtxRef.current) metroCtxRef.current = new AudioCtor();
    const ctx = metroCtxRef.current;
    if (ctx.state === 'suspended') ctx.resume();
    metroNextNoteRef.current = ctx.currentTime + 0.05;
    metroBeatRef.current = 0;
    metroTimerRef.current = setInterval(() => {
      const secondsPerBeat = 60 / Math.max(40, Math.min(220, bpm));
      while (metroNextNoteRef.current < ctx.currentTime + 0.1) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const downBeat = metroBeatRef.current % 4 === 0;
        osc.frequency.value = downBeat ? 1500 : 980;
        gain.gain.setValueAtTime(boostedGain(downBeat ? 0.45 : 0.24), metroNextNoteRef.current);
        gain.gain.exponentialRampToValueAtTime(0.001, metroNextNoteRef.current + 0.055);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(metroNextNoteRef.current);
        osc.stop(metroNextNoteRef.current + 0.055);
        metroNextNoteRef.current += secondsPerBeat;
        metroBeatRef.current += 1;
      }
    }, 25);
    return () => {
      if (metroTimerRef.current) clearInterval(metroTimerRef.current);
      metroTimerRef.current = null;
    };
  }, [metroPlaying, bpm]);

  // 카메라 생명주기 분리: camera 진입 시 켜고, preview 갈 때만 끔.
  // recording 중에는 스트림을 절대 건드리지 않는다(녹화 끊김 방지).
  useEffect(() => {
    if (view === 'camera' && !streamRef.current) {
      startCamera();
    } else if (view === 'preview') {
      stopCamera();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const startCamera = async () => {
    setWarningMsg('');
    setCameraFailed(false);
    try {
      // 단발성 getUserMedia 대신 공통 헬퍼 사용: exact deviceId → environment
      // 1080p → 720p → 단순 environment → 임의 카메라 순으로 재시도한다.
      const stream = await openMainCameraStream({ audio: false, preferFps: 60 });
      streamRef.current = stream;
      // ref.current 를 지역 변수로 한 번만 캡처(언마운트 중 null 대비, usePoseEngine 동일).
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        if (!video.videoWidth) {
          await new Promise((res) => {
            let done = false;
            const finish = () => { if (!done) { done = true; res(); } };
            video.addEventListener('loadedmetadata', finish, { once: true });
            setTimeout(finish, 1500); // 안전장치
          });
        }
        try { await video.play(); } catch (e) { /* 자동재생 정책 */ }
      }
      // MediaPipe PoseLandmarker 를 CDN 런타임 로드(1회). GPU 실패 시 CPU 자동 폴백.
      loadPoseLandmarker({ numPoses: 1, modelTier: 'full' })
        .then(() => setPoseLoaded(true))
        .catch((e) => { setPoseLoaded(false); setWarningMsg(e?.message || 'AI 분석 모듈 로드 실패'); });
      startVisionPipeline();
    } catch (err) {
      // 실제 원인에 맞는 메시지 + 재시도 버튼(cameraFailed) 노출.
      setCameraFailed(true);
      setWarningMsg(describeCameraError(err));
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null; // 중요: null 로 비워야 '다시 찍기' 시 카메라가 재시작됨
    }
    if (reqFrameRef.current) { cancelAnimationFrame(reqFrameRef.current); reqFrameRef.current = null; }
    if (composeRafRef.current) { cancelAnimationFrame(composeRafRef.current); composeRafRef.current = null; }
    if (recordStreamRef.current) { recordStreamRef.current.getTracks().forEach(t => t.stop()); recordStreamRef.current = null; }
  };

  // 실제 데이터 추출 루프: MediaPipe 추론 → 캘리브레이션 + 녹화 중 누적
  const startVisionPipeline = () => {
    if (reqFrameRef.current) cancelAnimationFrame(reqFrameRef.current); // 중복 루프 방지
    // setState 과호출 방지용 직전값 캐시 (60fps 매프레임 setState → 발열·렌더폭주 차단)
    let lastReady = null, lastWarn = null;
    const setReadyOnce = (v) => { if (v !== lastReady) { lastReady = v; setIsReady(v); } };
    const setWarnOnce = (v) => { if (v !== lastWarn) { lastWarn = v; setWarningMsg(v); } };
    let lastOri = null;
    const setOrientationOnce = (v) => { if (v !== lastOri) { lastOri = v; setOrientation(v); } };
    const loop = () => {
      const video = videoRef.current;
      // 타임스탬프 단조증가 보장 (detectForVideo 는 같은 값 2회 시 예외)
      let ts = performance.now();
      if (ts <= lastTsRef.current) ts = lastTsRef.current + 1;
      lastTsRef.current = ts;

      let landmarks = null;
      try {
        const res = detectPoseFrame(video, ts); // 백엔드 미준비면 null
        landmarks = res?.landmarks || null;
      } catch (e) { landmarks = null; }

      // 스켈레톤 시각화 (검출 여부를 눈으로 확인 — 인식 신뢰성). 라이브 오버레이는
      // CameraStage와 같은 CSS 회전 래퍼를 공유하므로 원본(raw) 좌표를 그대로 쓴다.
      try { drawSkeleton(skeletonCanvasRef.current, video, landmarks, isReadyRef.current); } catch (e) { /* noop */ }

      // [정면뷰 선택 2026-09-14] 세이프존 + 캘리브레이션 진행률 가이드 오버레이.
      // 녹화 중에는 화면을 가리지 않도록 끈다. drawSkeleton이 매 프레임 캔버스를
      // 지우고 다시 그리므로, 같은 캔버스 컨텍스트에 이어서 그려도 잔상이 남지 않는다.
      try {
        const guideCanvas = skeletonCanvasRef.current;
        if (guideCanvas && viewRef.current !== 'recording') {
          const gCtx = guideCanvas.getContext('2d');
          const heldMs = armingSinceRef.current != null ? Math.max(0, ts - armingSinceRef.current) : 0;
          drawGaitGuides(gCtx, guideCanvas.width, guideCanvas.height, {
            view: orientationRef.current || 'side',
            locked: isReadyRef.current,
            armingPct: Math.min(1, heldMs / CALIB_HOLD_MS),
          });
        }
      } catch (e) { /* noop */ }

      // [2026-08-02] 카메라 원본이 회전된 채로 들어오는 기종(키오스크) 보정 —
      // 판정(보폭·관절각·좌우뷰 판별·카메라 각도·세이프존)은 전부 회전 보정된
      // 좌표를 써야 "위/아래·좌/우" 가정이 이 카메라에서도 정확하다.
      const corrected = landmarks ? rotateLandmarksNormalized(landmarks, rotationDegRef.current) : null;

      if (corrected) {
        if (viewRef.current === 'recording') {
          // 녹화 중: 분석 누적 (화면엔 수치 미표시)
          trackerRef.current.push(pelvisRelativeFeet(corrected), ts);
          angleAccRef.current.push(jointAnglesFromPose(corrected));
          biomechAccRef.current.push(corrected);
          runMechRef.current.push(corrected, ts);
          if (orientationRef.current === 'side') phaseRef.current.push(corrected, ts);
          // 정면뷰로 촬영 중일 때만 동적 무릎 정렬(외반/내반)을 누적한다 —
          // 측면/후면은 좌우 무릎이 겹쳐 보여 폭 기반 판정이 무의미하다.
          if (orientationRef.current === 'front') kneeAlignAccRef.current.push(corrected);
          if (ts - metricsLastUiRef.current > 250) {
            metricsLastUiRef.current = ts;
            const s = trackerRef.current.summary();
            setLiveMetrics({
              cadence: s.averageCadenceSpm ?? null,
              stancePct: s.stancePct ?? null,
              swingPct: s.swingPct ?? null,
              totalSteps: s.totalSteps ?? 0,
              signalAmp: s.signalAmp ?? null,
            });
          }
        } else {
          // 방향 판별 (측면/후면) — 히스테리시스로 경계 떨림 방지.
          // unknown 이면 직전 판정을 유지해 잠깐 인식 실패 시 깜빡임을 막는다.
          // [정면뷰 선택 2026-09-14] 수동으로 뷰를 고른 경우(viewMode !== 'auto')엔
          // 자동판별 대신 그 값을 그대로 쓴다 — 정면/후면은 2D 좌표만으론 자동
          // 구분이 안 되므로(detectOrientation 주석 참고) 트레이너 선택에 맡긴다.
          if (viewModeRef.current !== 'auto') {
            orientationRef.current = viewModeRef.current;
            setOrientationOnce(viewModeRef.current);
          } else {
            const ori = detectOrientation(corrected, orientationRef.current);
            if (ori.view !== 'unknown') { orientationRef.current = ori.view; setOrientationOnce(ori.view); }
          }
          // 캘리브레이션: 앵글 품질 + 세이프존이 유지되면 락.
          // 후면/정면뷰는 어깨가 넓어 high_angle 오판이 잦으므로 앵글 검사를 완화한다.
          const q = cameraAngleQuality(corrected);
          const angleOk = (orientationRef.current === 'back' || orientationRef.current === 'front') ? true : q.ok;
          const inZone = isInSafeZone(corrected);
          if (angleOk && inZone) {
            lostFramesRef.current = 0;
            if (armingSinceRef.current == null) armingSinceRef.current = ts;
            const held = ts - armingSinceRef.current;
            setReadyOnce(held >= CALIB_HOLD_MS);
            setWarnOnce(held >= CALIB_HOLD_MS ? '' : `자세 안정화 중... ${Math.min(99, Math.round(held / CALIB_HOLD_MS * 100))}%`);
          } else {
            // jitter 관용: 조건이 잠깐(최대 8프레임≈0.13s) 빠져도 타이머 유지
            lostFramesRef.current += 1;
            if (lostFramesRef.current > 8) {
              armingSinceRef.current = null;
              setReadyOnce(false);
              setWarnOnce(!angleOk ? '카메라를 골반 높이로 내려주세요'
                : '피사체를 가운데 박스 안에 맞춰주세요');
            }
          }
        }
      } else if (viewRef.current !== 'recording') {
        // 포즈 미검출 또는 백엔드 미연결
        armingSinceRef.current = null;
        lostFramesRef.current = 0;
        setReadyOnce(false);
        // isPoseReady() 는 모듈 전역값이라 stale 클로저 영향을 받지 않는다.
        setWarnOnce(isPoseReady()
          ? '사람 전신(머리~발)이 화면에 들어오게 해주세요'
          : 'AI 분석 모듈 로딩 중...');
      }

      reqFrameRef.current = requestAnimationFrame(loop);
    };
    loop();
  };

  // 녹화 타이머 (1초 단위 경과)
  useEffect(() => {
    if (view !== 'recording') { setRecordingTime(0); return undefined; }
    const timer = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [view]);

  // [2026-11-23] 15초 → 60초 (분석 표본 부족 — 대표님 요청). 다른 측정(스쿼트·한발서기·ROM)의 최대 녹화와 동일.
  // 자동 종료는 메모리 오버플로우 방지 — updater 부수효과 대신 별도 effect
  useEffect(() => {
    if (view === 'recording' && recordingTime >= GAIT_MAX_RECORD_SEC) stopRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recordingTime, view]);

  // 캔버스 합성 녹화 스트림: 원본 비디오를 선택 비율로 크롭해 그린 캔버스를 녹화.
  // → 저장 영상이 항상 3:4 또는 1:1 로, 검은 여백 없이 꽉 차게 나온다.
  const createRecordedStream = () => {
    const video = videoRef.current;
    const canvas = recordCanvasRef.current || document.createElement('canvas');
    const size = OUTPUT_SIZE[aspectRef.current] || OUTPUT_SIZE['3/4'];
    canvas.width = size.width;
    canvas.height = size.height;
    recordCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    const frameGate = createFrameGate(MEASURE_RECORD_FPS); // [2026-12-11] 60fps 고정(120Hz 화면에서도 초당 60장)
    const draw = () => {
      if (!frameGate(performance.now())) { composeRafRef.current = requestAnimationFrame(draw); return; }
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawCover(ctx, video, canvas.width, canvas.height, rotationDeg);
      drawMetricOverlay(
        ctx,
        performance.now() - recordingStartedAtRef.current,
        trackerRef.current,
        canvas.width,
        canvas.height
      );
      composeRafRef.current = requestAnimationFrame(draw);
    };
    if (composeRafRef.current) cancelAnimationFrame(composeRafRef.current);
    draw();
    const canvasStream = canvas.captureStream ? canvas.captureStream(RECORD_FPS) : null;
    if (!canvasStream) return streamRef.current; // 폴백: 원본 스트림
    const mixed = new MediaStream();
    canvasStream.getVideoTracks().forEach((t) => mixed.addTrack(t));
    streamRef.current?.getAudioTracks().forEach((t) => mixed.addTrack(t));
    recordStreamRef.current = mixed;
    return mixed;
  };

  const startRecording = () => {
    if (!isReady) return;
    chunksRef.current = [];
    trackerRef.current = new GaitCycleTracker(); // 녹화 시작 시 파이프라인 초기화
    angleAccRef.current = new AngleAccumulator();
    biomechAccRef.current = new BiomechAccumulator();
    kneeAlignAccRef.current = new DynamicKneeAlignmentTracker();
    runMechRef.current = new RunMechanicsTracker();
    phaseRef.current = new GaitPhaseTracker();
    armingSinceRef.current = null;
    recordingStartedAtRef.current = performance.now();
    // 이전 측정의 저장/공유 상태 리셋 (재녹화 시 저장 버튼이 막히지 않도록)
    setSaveState('idle');
    setShareMsg('');
    setReportData(null);
    setLiveMetrics({ cadence: null, stancePct: null, swingPct: null, totalSteps: 0 });
    autoSavedRef.current = null;

    // [2026-08-03] 로컬 mp4-우선 배열 대신 공용 pickRecorderMime()을 쓴다 —
    // 코덱까지 명시해야 크로미움에서 mp4가 실제로 잡힌다(recordSink.js 참고).
    let selectedMime = pickRecorderMime();

    const recordingStream = createRecordedStream(); // 캔버스 합성 스트림
    mediaRecorderRef.current = new MediaRecorder(recordingStream, measureRecorderOptions(selectedMime, recordCanvasRef.current?.width, recordCanvasRef.current?.height));
    mediaRecorderRef.current.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
    mediaRecorderRef.current.onstop = () => {
      if (composeRafRef.current) { cancelAnimationFrame(composeRafRef.current); composeRafRef.current = null; }
      if (recordStreamRef.current) { recordStreamRef.current.getTracks().forEach(t => t.stop()); recordStreamRef.current = null; }
      recordedBlobRef.current = tagMeasureVideo(new Blob(chunksRef.current, { type: selectedMime }), { id: 'gait', test: 'gait', sub: gaitModeSelRef.current === 'auto' ? '' : gaitModeSelRef.current });

      // blob URL 을 즉시 생성해 state 로 넣는다(비디오 src 반영). 이전 URL 은 해제.
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(recordedBlobRef.current);
      previewUrlRef.current = url;
      setPreviewUrl(url);

      // 녹화 종료 시 실제 누적된 분석 데이터를 리포트로 설정 (하드코딩 아님)
      const cycleSummary = trackerRef.current.summary();
      const angleSummary = angleAccRef.current.summary();
      // [2026-08-27] 업로드 분석과 동일하게 BiomechAccumulator 요약을 포함시켜
      // GaitReportDashboard.jsx가 report.metrics에서 읽는 trunkLean/kneeFlexion/
      // pelvicDrop/pelvicDropAbs/verticalOscillation/kneeSymmetry/strideToHeight가
      // 라이브 측정에서도 실제 값으로 채워지도록 한다(전에는 전부 빠져 있었음).
      const biomech = biomechAccRef.current.summary();
      // [정면뷰 지표 2026-09-14] 정면으로 촬영했을 때만 의미 있는 값이라
      // orientationRef.current === 'front'였을 때만 채우고, 아니면 null로
      // 남겨 화면(GaitReportDashboard.jsx)이 "측정 안 됨"과 "정상"을 구분하게 한다.
      const kneeAlignment = orientationRef.current === 'front'
        ? kneeAlignAccRef.current.summary()
        : null;
      const metrics = {
        cadence: cycleSummary.averageCadenceSpm,
        cadenceSource: cycleSummary.cadenceSource, stepCountCadenceSpm: cycleSummary.stepCountCadenceSpm, frequencyCadenceSpm: cycleSummary.frequencyCadenceSpm, stepSpanSec: cycleSummary.stepSpanSec,
        stancePct: cycleSummary.stancePct,
        swingPct: cycleSummary.swingPct,
        totalSteps: cycleSummary.totalSteps,
        signalAmp: cycleSummary.signalAmp,
        valid: cycleSummary.valid,
        angles: angleSummary,
        trunkLean: biomech.trunkLean,
        kneeFlexion: biomech.kneeFlexion,
        pelvicDrop: biomech.pelvicDrop,
        pelvicDropAbs: biomech.pelvicDropAbs,
        // 후면뷰 전용 — pelvicDrop 정의 자체가 orientation과 무관하게 항상
        // 계산되므로, 정면/측면 촬영본에서는 화면에서 무시할 것(주석은
        // gaitBiomechanics.js의 pelvicDropAssessment 정의부 참고).
        pelvicDropAssessment: biomech.pelvicDropAssessment,
        // 정면뷰 전용 — 위 kneeAlignment 참고.
        kneeAlignment,
        // [광각/실조성 보행 2026-09-14] 후면·정면뷰 전용 — 측면에서는 같은
        // 원시값(ankleSpread)이 strideToHeight(보폭 길이) 의미라 여기서 걸러낸다
        // (gaitBiomechanics.js의 stepWidthAssessment 정의부 참고).
        stepWidthAssessment: (orientationRef.current === 'back' || orientationRef.current === 'front')
          ? biomech.stepWidthAssessment
          : null,
        // [가위걸음 2026-09-14] 후면·정면뷰 전용 — stepWidthAssessment와 동일한
        // 게이팅 원칙(gaitBiomechanics.js의 scissoringAssessment 정의부 참고).
        scissoringAssessment: (orientationRef.current === 'back' || orientationRef.current === 'front')
          ? biomech.scissoringAssessment
          : null,
        // [교차보행(Crossover gait) 2026-09-14] 후면·정면뷰 전용 — scissoringAssessment와
        // 동일한 게이팅 원칙(gaitBiomechanics.js의 crossoverAssessment 정의부 참고).
        crossoverAssessment: (orientationRef.current === 'back' || orientationRef.current === 'front')
          ? biomech.crossoverAssessment
          : null,
        // [팔 크로스바디 스윙 2026-09-14] 후면·정면뷰 전용 — crossoverAssessment와
        // 동일한 게이팅 원칙(gaitBiomechanics.js의 armCrossAssessment 정의부 참고).
        armCrossAssessment: (orientationRef.current === 'back' || orientationRef.current === 'front')
          ? biomech.armCrossAssessment
          : null,
        // [발 진행각(Toe-out/Toe-in) 2026-09-14] 후면·정면뷰 전용 — armCrossAssessment와
        // 동일한 게이팅 원칙(gaitBiomechanics.js의 toeAngleAssessment 정의부 참고).
        toeAngleAssessment: (orientationRef.current === 'back' || orientationRef.current === 'front')
          ? biomech.toeAngleAssessment
          : null,
        // [체간 시상면 기울기 2026-09-14] 측면뷰 전용 — 후면/정면에서는 어깨-골반
        // 벡터의 x성분이 거의 변하지 않아 의미 없다(gaitBiomechanics.js의
        // trunkLeanAssessment 정의부 참고). 보행(Gait)에만 적용.
        trunkLeanAssessment: orientationRef.current === 'side'
          ? biomech.trunkLeanAssessment
          : null,
        // [보폭 비대칭 2026-09-14] 측면뷰 전용 — trunkLeanAssessment와 동일한
        // 게이팅 원칙(gaitBiomechanics.js의 strideLengthAssessment 정의부 참고).
        // biomech(BiomechAccumulator)가 아니라 cycleSummary(GaitCycleTracker)에서 온다.
        strideLengthAssessment: orientationRef.current === 'side'
          ? cycleSummary.strideLengthAssessment
          : null,
        verticalOscillation: biomech.verticalOscillation,
        kneeSymmetry: biomech.kneeSymmetry,
        strideToHeight: biomech.strideToHeight,
        gaitMode: gaitModeSelRef.current === 'auto' ? null : gaitModeSelRef.current,
        // [2026-11-23] 달리기 분석 보강 — 접지·체공 시간, 오버스트라이드(측면), 팔 스윙(측면)
        runMechanics: runMechRef.current.summary({ orientation: orientationRef.current || null }),
        // [2026-12-09] 걸음 단계별 각도·정상 대비 편위 후보 — 측면 촬영만(그 외는 null = 측정 안 됨)
        phaseAnalysis: orientationRef.current === 'side'
          ? phaseRef.current.summary({ orientation: 'side', mode: gaitModeSelRef.current })
          : null,
      };

      setReportData({
        cadence: cycleSummary.averageCadenceSpm,
        cadenceSource: cycleSummary.cadenceSource, stepCountCadenceSpm: cycleSummary.stepCountCadenceSpm, frequencyCadenceSpm: cycleSummary.frequencyCadenceSpm, stepSpanSec: cycleSummary.stepSpanSec,
        stancePct: cycleSummary.stancePct,
        swingPct: cycleSummary.swingPct,
        totalSteps: cycleSummary.totalSteps,
        valid: cycleSummary.valid,
        signalAmp: cycleSummary.signalAmp,
        angles: angleSummary,
        aspect: aspectRef.current,
        source: 'live', // 업로드 분석과 동일하게 출처 기록(업로드는 'upload')
        // [2026-09-22 버그수정] 이 필드가 누락돼 있어 GaitReportDashboard가
        // report?.orientation으로 읽는 값이 항상 undefined였다 — 그 결과
        // ClinicalFlagCard.buildClinicalFlags()의 모든 분기(orientation==='back'|
        // 'front'|'side' 매칭)가 항상 거짓이 되어, 실제로 후면뷰에서 골반 낙하가
        // 잡히든 정면뷰에서 무릎 외반이 잡히든 저장된 리포트에는 임상 플래그가
        // 단 한 번도 뜨지 않았다(SprintLiveAnalysis.jsx는 이미 이 필드를 저장하고
        // 있어 문제 없었음 — 같은 패턴으로 맞춤).
        orientation: orientationRef.current || null,
        member: { id: member?.id || null, name: member?.name || null },
        measuredAt: new Date().toISOString(),
        metrics,
      });
      setView('preview');
    };

    // 타임슬라이스로 청크를 나눠 받으면(특히 mp4) Blob 이어붙이기 과정에서
    // 실제 녹화 시간보다 재생 가능한 길이가 짧아지는 문제가 생긴다.
    // stop() 시 한 번에 완전한 Blob을 받도록 타임슬라이스 없이 시작한다.
    mediaRecorderRef.current.start();
    setView('recording');
  };

  const handleStopAttempt = () => {
    if (recordingTime < 5) {
      setWarningMsg('최소 5초 이상 측정해야 합니다.');
      setTimeout(() => setWarningMsg(''), 2000);
      return;
    }
    stopRecording();
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  // 리포트(JPG) + 영상 함께 공유/기기 저장. 데이터 저장과 독립.
  // 동영상만 저장/공유 (오버레이 합성된 녹화본).
  const handleShareVideo = async () => {
    const blob = recordedBlobRef.current || null;
    if (!blob) { setShareMsg('저장할 영상이 없습니다.'); return; }
    setShareMsg('영상 준비 중...');
    try {
      const res = await shareReportWithVideo(null, blob, {
        baseName: `${member?.name || '회원'}_보행분석`,
        title: '보행 분석 영상',
      });
      setShareMsg(res.msg);
    } catch (e) { setShareMsg('영상 저장 실패 — 다시 시도하세요'); }
  };

  // 리포트 화면 A4 JPG 저장과 회차 데이터 수동저장은 '결과 리포트' 화면(ReportActions)과
  // 자동 저장(useEffect)으로 일원화되어 여기서는 제거되었다.

  // 자동 저장: 유효 측정(valid)인 리포트가 생성되면 1회 자동으로 서버 저장.
  // - 무효 측정(누워있음/정지)은 자동 저장하지 않음 → 서버에 쓰레기 데이터 방지.
  // - measuredAt 으로 측정당 1회만 (중복/재렌더 저장 차단).
  // - 실패하면 saveState='error' 가 되어 수동 재시도 버튼이 노출된다.
  useEffect(() => {
    if (view !== 'preview' || !reportData) return;
    // [2026-11-16] 무효여도 기록은 남긴다 (needsReview 표시)
    if (typeof saveToFirebase !== 'function') return;
    if (autoSavedRef.current === reportData.measuredAt) return; // 이미 저장(시도)함
    autoSavedRef.current = reportData.measuredAt;
    (async () => {
      setSaveState('saving');
      try {
        const res = await saveToFirebase(reportData.valid === true ? reportData : { ...reportData, needsReview: true });
        setSaveState('saved');
        // [2026-11-17] 저장이 끝나면 '측정 리포트' 패널에서 멈추지 않고 바로 기록·확인 → 결과 리포트로 넘어간다
        //  (다른 측정과 동일 흐름). 저장에 실패하면 이 패널에 남아 재시도할 수 있다. 저장된 id를 같이 넘겨 중복 저장을 막는다.
        onOpenSavedReport?.(res && typeof res === 'object' ? { ...reportData, ...res } : reportData, recordedBlobRef.current || null);
      } catch (e) {
        setSaveState('error'); // 실패 시 수동 버튼으로 재시도 가능
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, reportData]);

  // 다시 찍기 등으로 preview 를 벗어날 때 blob URL 정리
  useEffect(() => {
    if (view !== 'preview' && previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
      setPreviewUrl('');
    }
  }, [view]);

  useEffect(() => () => {
    stopCamera();
    if (swRafRef.current) cancelAnimationFrame(swRafRef.current);
    if (metroTimerRef.current) clearInterval(metroTimerRef.current);
    if (metroCtxRef.current) {
      try { metroCtxRef.current.close(); } catch (e) { /* noop */ }
    }
    // [2026-07-30] 되돌림: 화면 간 포즈 모델 공유 캐시가 인식 실패(광범위 회귀)를
    // 유발한 것으로 추정되어, 나갈 때마다 모델을 다시 닫는 원래 방식으로 복원.
    closePoseLandmarker();
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 카메라 측정 화면: 확대 잠금 (언마운트 시 복원)
  useEffect(() => { lockZoom(); return () => unlockZoom(); }, []);

  return (
    <div
      className="fixed inset-0 z-[80] w-screen bg-slate-50 dark:bg-slate-950 overflow-hidden flex flex-col font-sans"
      style={{ height: '100dvh' }}
    >
      {(view === 'camera' || view === 'recording') && (
        <>
          <div className={rotationDeg ? '' : 'absolute inset-0 w-full h-full'} style={rotationDeg ? {
            position: 'absolute', top: '50%', left: '50%',
            width: (rotationDeg === 90 || rotationDeg === 270) ? '100vh' : '100%',
            height: (rotationDeg === 90 || rotationDeg === 270) ? '100vw' : '100%',
            transform: `translate(-50%, -50%) rotate(${rotationDeg}deg)`,
          } : undefined}>
            <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted autoPlay />
            {/* 검출된 포즈 스켈레톤 오버레이 (인식 확인용) */}
            <canvas ref={skeletonCanvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
          </div>
          {/* (장식성 HUD 오버레이 제거 — 스켈레톤 + 프레임만 남김) */}
          {/* 세이프 존 가이드 (상하좌우 15% 여백) — 캘리브레이션 시 녹색 */}
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-[15%]">
            <div className={`w-full h-full border-4 rounded-lg transition-colors ${isReady ? 'border-green-500/70' : 'border-white/30'}`} />
          </div>
          <div className="absolute top-0 z-20 w-full px-4 pb-4 flex justify-between items-start bg-gradient-to-b from-black/60 to-transparent"
            style={{ paddingTop: 'calc(env(safe-area-inset-top) + 16px)' }}>
            {/* [2026-08-05] safe-area-inset-top 미반영 — 노치·다이내믹 아일랜드
                폰에서 이 줄이 시스템 상태바 밑에 깔리던 문제(Jump와 동일 수정). */}
            <div className="flex flex-col items-start gap-1.5">
              <button onClick={onBack} className="measure-back">← 뒤로</button>
              <button onClick={cycleRotation}
                className="rounded-full bg-black/55 border border-white/25 text-white text-[10px] font-bold px-2.5 py-1 active:scale-95">
                ↻ 화면 회전{rotationDeg ? ` ${rotationDeg}°` : ''}
              </button>
              <SkeletonToggleChip />
              <TrajectoryToggleChip />
              {/* [정면뷰 선택 2026-09-14] 측면/후면 자동판별 + 정면 수동선택.
                  녹화 전(camera 화면)에만 노출 — 녹화 중 전환은 지표 기준이
                  바뀌어 혼란을 주므로 막는다. */}
              {view === 'camera' && (
                <div className="flex gap-0.5 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10">
                  {[['auto', '자동'], ['walk', '걷기'], ['run', '달리기']].map(([k, label]) => (
                    <button key={k} onClick={() => setGaitModeSel(k)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black transition-colors ${
                        gaitModeSel === k ? 'bg-cyan-400 text-slate-950' : 'text-slate-300'
                      }`}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {view === 'camera' && (
                <div className="flex gap-0.5 rounded-full bg-black/55 backdrop-blur p-1 border border-white/10">
                  {[['auto', '자동'], ['side', '측면'], ['back', '후면'], ['front', '정면']].map(([k, label]) => (
                    <button key={k} onClick={() => setViewMode(k)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black transition-colors ${
                        viewMode === k ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
                      }`}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="text-center">
              <h1 className="measure-title">보행 & 런닝 분석</h1>
              {view === 'camera' && (
                <p className="text-sm font-bold text-amber-700 dark:text-amber-400 mt-1 drop-shadow-md">
                  {poseLoaded ? '일정한 속도로 뛸 때 시작하세요' : 'AI 분석 모듈 준비 중...'}
                </p>
              )}
              {/* 측면/후면/정면 뷰 표시 (자동판별 또는 수동선택) */}
              {poseLoaded && orientation !== 'unknown' && (
                <span className={`inline-block mt-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                  orientation === 'side' ? 'bg-emerald-500/90 text-slate-950'
                    : orientation === 'front' ? 'bg-amber-500/90 text-slate-950'
                    : 'bg-sky-500/90 text-white'
                }`}>
                  {orientation === 'side' ? '◧ 측면뷰 (관절 각도 분석)'
                    : orientation === 'front' ? '⬒ 정면뷰 (좌우 정렬 분석)'
                    : '⬓ 후면뷰 (좌우 대칭 분석)'}
                </span>
              )}
              {warningMsg && (
                <p className="text-sm font-bold text-red-700 dark:text-red-400 mt-1 bg-black/50 px-2 py-1 rounded inline-flex items-center gap-2">
                  <span>{warningMsg}</span>
                  {cameraFailed && (
                    <button onClick={startCamera} className="rounded-full bg-white text-red-600 px-2 py-0.5 text-[11px] font-black active:scale-95">
                      다시 시도
                    </button>
                  )}
                </p>
              )}
            </div>
            {/* 화면비 선택 (녹화 전에만) */}
            {view === 'camera' ? (
              <div className="flex gap-1 rounded-xl bg-black/55 p-1 backdrop-blur">
                {['3/4', '1/1'].map((r) => (
                  <button key={r} onClick={() => setAspect(r)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-black ${aspect === r ? 'bg-amber-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
                    {r === '3/4' ? '3:4' : '1:1'}
                  </button>
                ))}
              </div>
            ) : <div className="w-10" />}
          </div>
          {/* 작동하는 컴팩트 도구 (초시계/메트로놈) — 좌측 하단 */}
          <CompactTools
            open={toolsOpen} onToggleOpen={() => setToolsOpen(v => !v)}
            tab={toolTab} onTab={setToolTab}
            bpm={bpm} onBpm={setBpm} metroPlaying={metroPlaying} onMetroPlaying={setMetroPlaying}
            swElapsed={swElapsed} swRunning={swRunning} onSwRunning={setSwRunning} onSwReset={resetStopwatch}
            liftForGauge={view === 'recording'}
          />
          <div className="absolute bottom-0 z-20 w-full p-6 bg-gradient-to-t from-black/80 to-transparent flex flex-col items-center gap-4">
            {view === 'recording' && (
              <GaugeHud
                label="케이던스"
                value={liveMetrics.cadence ?? null}
                unit="spm"
                accent="#22d3ee"
                stats={[
                  { label: '입각/유각', value: liveMetrics.stancePct != null ? `${liveMetrics.stancePct}/${liveMetrics.swingPct}` : null, unit: '%' },
                  { label: '걸음', value: liveMetrics.totalSteps ?? 0 },
                ]}
              />
            )}
            {view === 'recording' && (
              <div className="w-full max-w-md h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-1000 ${recordingTime >= 5 ? 'bg-green-500' : 'bg-orange-500'}`}
                  style={{ width: `${Math.min(100, (recordingTime / GAIT_MAX_RECORD_SEC) * 100)}%` }}
                />
              </div>
            )}
            {view === 'camera' ? (
              <button onClick={startRecording} disabled={!isReady} className={`w-20 h-20 rounded-full border-4 transition-all ${isReady ? 'border-green-500 bg-red-500' : 'border-slate-500 bg-slate-300 dark:bg-slate-600'}`} />
            ) : (
              <button onClick={handleStopAttempt} className="w-20 h-20 rounded-full bg-slate-200 flex items-center justify-center text-red-600 text-3xl pb-2">■</button>
            )}
          </div>
        </>
      )}

      {view === 'preview' && (
        <div className="absolute inset-0 flex flex-col md:flex-row bg-white dark:bg-slate-900">
          <div className="relative flex-1 md:flex-[2] bg-black flex items-center justify-center overflow-hidden">
            {/* 저장 비율(3:4 또는 1:1)에 맞춘 컨테이너 → 검은 여백은 위아래에만 생기고 좌우엔 없음 */}
            <div
              className="relative max-h-full max-w-full"
              style={{ aspectRatio: (reportData?.aspect || '3/4').replace('/', ' / '), height: '100%' }}
            >
              <video src={previewUrl || ''} className="w-full h-full object-cover" controls playsInline autoPlay loop muted />
            </div>
            <div className="absolute top-4 left-4 bg-black/60 p-3 rounded-lg backdrop-blur-md">
              {reportData?.valid === false ? (
                <>
                  <p className="text-red-700 dark:text-red-400 font-bold">⚠ 측정 무효</p>
                  <p className="text-white text-xs">보행 동작이 감지되지 않았습니다</p>
                </>
              ) : (
                <>
                  <p className="text-amber-700 dark:text-amber-400 font-bold">SPM: {reportData?.cadence}</p>
                  <p className="text-white text-sm">입각기: {reportData?.stancePct != null ? `${reportData.stancePct}%` : '—'} | 유각기: {reportData?.swingPct != null ? `${reportData.swingPct}%` : '—'}</p>
                </>
              )}
            </div>
            <button onClick={() => setView('camera')} className="absolute top-4 right-4 bg-white/20 text-white px-4 py-2 rounded-lg backdrop-blur-md font-bold">✕ 다시 찍기</button>
          </div>
          <div id="gait-live-report-sheet" className="flex-1 bg-slate-100 dark:bg-slate-800 p-6 overflow-y-auto">
            <h2 className="text-2xl font-black text-white mb-6">측정 리포트</h2>
            <div className="grid grid-cols-2 gap-4 mb-6">
              <div className="bg-slate-200 dark:bg-slate-700 p-4 rounded-xl">
                <p className="text-slate-500 dark:text-slate-400 text-sm">평균 케이던스</p>
                <p className="text-2xl font-bold text-white">{reportData?.cadence} <span className="text-sm">SPM</span></p>
              </div>
              <div className="bg-slate-200 dark:bg-slate-700 p-4 rounded-xl">
                <p className="text-slate-500 dark:text-slate-400 text-sm">비율 (Stance/Swing)</p>
                <p className="text-2xl font-bold text-white">{reportData?.stancePct != null ? `${reportData.stancePct}% / ${reportData.swingPct}%` : '—'}</p>
              </div>
            </div>
            <div className="bg-slate-200 dark:bg-slate-700 p-4 rounded-xl mb-6">
              <h3 className="text-slate-600 dark:text-slate-300 font-bold mb-3">관절 가동 범위 (ROM)</h3>
              <div className="space-y-2">
                <div className="flex justify-between text-white"><span className="text-slate-500 dark:text-slate-400">고관절</span> <span>{reportData?.angles?.hip?.rom ?? 0}°</span></div>
                <div className="flex justify-between text-white"><span className="text-slate-500 dark:text-slate-400">무릎</span> <span>{reportData?.angles?.knee?.rom ?? 0}°</span></div>
                <div className="flex justify-between text-white"><span className="text-slate-500 dark:text-slate-400">발목</span> <span>{reportData?.angles?.ankle?.rom ?? 0}°</span></div>
              </div>
            </div>
            <div className="space-y-2">
              {/* '리포트 저장'은 즉석 캡처 대신 '결과 리포트' 화면으로 이동한다.
                  결과 리포트 안에서 리포트 저장(A4)·동영상 저장을 제공한다.
                  유효 측정은 백그라운드에서 이미 자동 저장됨(useEffect) → 별도 회차기록 버튼 제거. */}
              <button
                onClick={() => onOpenSavedReport?.(reportData, recordedBlobRef.current || null)}
                className="w-full rounded-xl bg-amber-500 text-slate-950 font-black py-3.5 text-sm active:scale-95">
                📄 결과 리포트 보기
              </button>
              <button onClick={handleShareVideo} className="w-full rounded-xl border border-slate-400 dark:border-slate-600 bg-slate-200 dark:bg-slate-700 text-white font-bold py-3 text-sm active:scale-95">
                📹 동영상 저장
              </button>
              {shareMsg && <p className="text-center text-xs text-emerald-700 dark:text-emerald-400">{shareMsg}</p>}
              {reportData?.valid !== true && (
                <p className="text-center text-xs text-amber-700 dark:text-amber-400">인식이 불안정해 ‘확인 필요’ 표시로 저장되었습니다. 필요하면 다시 측정해 주세요.</p>
              )}
              <p className="text-center text-[11px] text-slate-500">영상은 기기에, 회차 기록(정량 데이터)은 서버에 자동 저장됩니다.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── 작동하는 컴팩트 도구 (좌측 하단) ─────────
   [2026-08-05] recording=true일 때만 GaugeHud(케이던스 게이지, 약 340px)가
   같은 하단 바에 함께 뜬다. 도구가 열려 있으면 이 패널이 그 위로 겹쳐
   보였다 — liftForGauge로 녹화 중에는 기준 위치를 게이지 높이만큼 올린다. */
function CompactTools({ open, onToggleOpen, tab, onTab, bpm, onBpm, metroPlaying, onMetroPlaying, swElapsed, swRunning, onSwRunning, onSwReset, liftForGauge = false }) {
  const baseOffset = liftForGauge ? 340 : 96;
  return (
    <div className="absolute z-20 w-[170px]" style={{ left: 12, bottom: `max(${baseOffset}px, calc(env(safe-area-inset-bottom) + ${baseOffset}px))` }}>
      {open && (
        <div className="mb-2 rounded-2xl bg-black/55 backdrop-blur border border-white/10 p-2 text-white shadow-lg">
          <div className="mb-2 flex gap-1 rounded-full bg-black/30 p-0.5">
            {[['stopwatch', '초시계'], ['metronome', '메트로놈']].map(([k, label]) => (
              <button key={k} onClick={() => onTab(k)}
                className={`flex-1 rounded-full px-2 py-1 text-[10px] font-bold ${tab === k ? 'bg-amber-500/90 text-slate-950' : 'text-white/70'}`}>{label}</button>
            ))}
          </div>
          {tab === 'metronome'
            ? <CompactMetronome bpm={bpm} playing={metroPlaying} onBpm={onBpm} onPlaying={onMetroPlaying} />
            : <CompactStopwatch elapsed={swElapsed} running={swRunning} onRunning={onSwRunning} onReset={onSwReset} />}
        </div>
      )}
      <button onClick={onToggleOpen} className="flex items-center gap-2 rounded-full bg-black/55 backdrop-blur border border-white/10 px-3 py-1.5 text-white shadow-lg">
        <span className={`h-2 w-2 rounded-full ${(metroPlaying || swRunning) ? 'bg-amber-400 animate-pulse' : 'bg-white/40'}`} />
        <span className="font-mono text-xs font-bold text-amber-700 dark:text-amber-300">{tab === 'metronome' ? `${bpm} BPM` : fmtSw(swElapsed)}</span>
        <span className="text-[10px] text-white/50">{open ? '▾' : '▴'}</span>
      </button>
    </div>
  );
}

function fmtSw(ms) {
  const s = Math.floor(ms / 1000), cs = Math.floor((ms % 1000) / 10);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function CompactStopwatch({ elapsed, running, onRunning, onReset }) {
  const toggle = () => onRunning(!running);
  return (
    <div className="flex items-center gap-1">
      <div className="flex-1 rounded-lg bg-black/25 py-1.5 text-center font-mono text-base font-black tabular-nums text-amber-700 dark:text-amber-300">{fmtSw(elapsed)}</div>
      <button onClick={toggle} className={`h-9 w-12 rounded-lg text-[11px] font-black ${running ? 'bg-white/20 text-white' : 'bg-amber-500/90 text-slate-950'}`}>{running ? '정지' : '시작'}</button>
      <button onClick={onReset} className="h-9 w-10 rounded-lg border border-white/15 text-[11px] font-bold text-white/75">리셋</button>
    </div>
  );
}

function CompactMetronome({ bpm, playing, onBpm, onPlaying }) {
  return (
    <div className="flex items-center gap-1">
      <button onClick={() => onBpm(Math.max(40, bpm - 5))} className="h-9 w-8 rounded-lg border border-white/15 text-xs font-black text-white/75">-</button>
      <div className="flex-1 rounded-lg bg-black/25 py-1.5 text-center font-mono text-lg font-black text-amber-700 dark:text-amber-300">{bpm}</div>
      <button onClick={() => onBpm(Math.min(220, bpm + 5))} className="h-9 w-8 rounded-lg border border-white/15 text-xs font-black text-white/75">+</button>
      <button onClick={() => onPlaying(!playing)} className={`h-9 w-12 rounded-lg text-[11px] font-black ${playing ? 'bg-white/20 text-white' : 'bg-amber-500/90 text-slate-950'}`}>{playing ? '정지' : '시작'}</button>
    </div>
  );
}
