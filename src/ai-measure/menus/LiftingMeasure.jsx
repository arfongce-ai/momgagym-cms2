// ai-measure/menus/LiftingMeasure.jsx
// 메뉴 8: 역도 — 바벨 엔드캡(봉 끝) 탭 추적 + 수직 변위/추진시간 기록.
//  - [재설계] 카메라를 켜면 화면 전체를 덮는 풀스크린 오버레이로 띄우고,
//    가이드·컨트롤·결과를 모두 영상 위에 겹쳐 한 화면에서 측정→확인이 끝난다.
//  - 화면에서 엔드캡을 톡 누르면 그 색을 학습해 따라간다(원판이 손 가려도 OK).
//  - 옆에서 촬영 권장. cm 환산은 회원 키 기준(근사).
import { useRef, useState, useEffect, useCallback } from 'react';
import { usePoseEngine } from '../core/usePoseEngine';
import { personHeightRatio, barbellPoint, barTiltDeg, summarizeBarTilt } from '../core/barbell';
import { createMultiTracker } from '../core/endcapTracker';
import { detectView, viewStatusText } from '../core/cameraViewGuide';
import { assessFraming, FRAMING_PRESETS, MIN_CAMERA_DISTANCE_MM } from '../core/framingGuide';
import {
  detectPlatesFromVideo, suggestSidePlates, totalWeight, createPlateBlobTracker,
  plateCmPerRatio, PLATE_CALIBRATION_TAGS,
} from '../core/plates';
import { exerciseLabel as exerciseLabelLocal, snapWeight, stepWeight } from '../core/lifting';
import { fuseTrackingCandidates, summarizeCrossValidation } from '../core/trackFusion';
import { estimateBodyCOG, barCogHorizontalGap } from '../core/bodyCog';
import { pickRecorderMime } from '../core/recordSink';
import { drawLiftingDataHud, drawFadingBarPath } from '../core/recordingOverlay';
import { DEFAULT_ASPECT, outputSize, aspectLabel, drawVideoCover, coverMapPath, rotateLandmarksNormalized } from '../core/recordAspect';
import { useCameraRotation } from '../core/useCameraRotation';
import {
  CALIBRATION_PRESETS, buildReferenceScale, ratioToCm,
  resolveDistanceScale, serializeDistanceScale,
} from '../core/calibration';
import { BarbellAccumulator } from '../core/barbellBiomechanics';
import PlateWeightInput from './PlateWeightInput';
import FramingIntro from './FramingIntro';
import HeightField from './HeightField';
import CameraStage from './CameraStage';
import GaugeHud from './GaugeHud';
import { beepRep } from '../core/audioCue';
import LiftingResultSheet from './LiftingResultSheet';

const MAX_RECORDING_MS = 60000;

export default function LiftingMeasure({ member, onSave, onBack, exerciseType, embedded = false, autoStartSignal = 0, topOffset = 0 }) {
  // 촬영 위치는 고르지 않고 자동 인식한다(5프레임 연속 같을 때만 바뀜). 저장 기록에도 인식값이 들어간다.
  const [viewText, setViewText] = useState('');
  const cameraViewRef = useRef(null);
  const viewVoteRef = useRef({ key: null, n: 0 });
  const viewWantRef = useRef('any');
  const canvasRef = useRef(null);
  const capRef = useRef(createMultiTracker());
  // ── 다중 신호 융합 ──
  //  capRef       = 사용자가 탭한 색(엔드캡/원판) 추적(UI 점 개수/신뢰도 표시 겸용)
  //  plateTrackerRef = 원판 색 블롭 연속 추적(색 인식 후 자동 시드)
  //  fusedRef     = color/skeleton/plate 세 신호를 매 프레임 융합해 실시간
  //                 생체역학 엔진(BarbellAccumulator)에 넣는다. 렙 분절·속도·
  //                 궤적(드리프트/효율)이 매 프레임 실시간으로 산출된다.
  const plateTrackerRef = useRef(createPlateBlobTracker());
  const fusedRef = useRef(new BarbellAccumulator());
  // [2026-08-02] fusedRef.path()는 라이브 궤적 표시 + 녹화 합성(coverMapPath가
  // 자체적으로 회전 보정) 두 곳에서 원본(raw) 좌표를 그대로 기대하므로 건드릴
  // 수 없다. 반면 속도·렙 판정(.live()/.summary())은 y축 기준 계산이라 회전
  // 보정이 필요하다 — 그래서 판정 전용으로 같은 시퀀스를 보정된 좌표로 다시
  // 받는 두 번째 누적기를 둔다(둘 다 reset 지점을 함께 리셋).
  const judgeAccRef = useRef(new BarbellAccumulator());
  const crossValFramesRef = useRef([]);     // 세트 동안 프레임별 융합 소스/일치도 로그
  const cogRef = useRef({ available: false, point: null });   // 최신 COG(측면 촬영시만)
  const barTiltSamplesRef = useRef([]);     // 세트 동안 바(양 손목선) 기울기(deg) 샘플
  const barCogGapSamplesRef = useRef([]);   // 세트 동안 바-COG 수평 이격(cm) 샘플
  const phRef = useRef(null);
  const phSamplesRef = useRef([]);
  const frameStatsRef = useRef({ total: 0, lost: 0 });
  const recordingRef = useRef(false);
  // [2026-09-04 추가] 궤적/잔상효과 on-off — 기본값 켜짐(기존 동작 유지).
  // 라이브 캔버스(handleResult, 매 프레임)와 녹화 합성 루프(createRecordedStream,
  // RAF) 둘 다 state가 아니라 ref를 참조하므로(recordingRef와 동일 패턴) 리렌더
  // 없이 즉시 반영된다.
  const trailOnRef = useRef(true);
  const [trailOn, setTrailOn] = useState(true);
  const seededRef = useRef(false);
  const framingRef = useRef({ level: 'bad', message: '' });
  const consumedAutoStartRef = useRef(0);
  const roiRef = useRef({ x: 0.06, y: 0.42, w: 0.30, h: 0.40 });
  const calibrationPointsRef = useRef([]);
  const countdownTimerRef = useRef(null);
  const maxRecordTimerRef = useRef(null);

  // ── 녹화(MediaRecorder) — 영상 위에 바벨 궤적선 + 데이터HUD를 합성해 번인.
  //    측정 데이터와 영상 blob 모두 저장 버튼 하나로 Firestore 리포트에 함께
  //    저장된다(다른 측정 종목과 동일, 2026-09-22 통일).
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recordCanvasRef = useRef(null);     // 합성용 오프스크린 캔버스
  const composeRafRef = useRef(null);        // 합성 루프
  const recordStreamRef = useRef(null);      // 캔버스 captureStream
  const recordStartRef = useRef(0);          // 녹화 시작 시각(ms)
  const liveHudRef = useRef({ romCm: null, meanVelocity: null }); // 번인용 실시간 값
  const [liveReps, setLiveReps] = useState(0);
  const [liveHud, setLiveHud] = useState(null); // 실시간 렙/속도/저하 HUD
  const videoBlobRef = useRef(null);
  const [videoBlob, setVideoBlob] = useState(null);

  const [recording, setRecording] = useState(false);
  const [aspect, setAspect] = useState(DEFAULT_ASPECT);
  const aspectRef = useRef(DEFAULT_ASPECT);
  const [countdown, setCountdown] = useState(null);
  useEffect(() => { aspectRef.current = aspect; }, [aspect]);
  const [seedHintSignal, setSeedHintSignal] = useState(0);
  const [seeded, setSeeded] = useState(false);
  const [ptCount, setPtCount] = useState(0);
  const [activePts, setActivePts] = useState(0);
  const [result, setResult] = useState(null);
  const [heightCm, setHeightCm] = useState(member?.height || '');
  const [plate, setPlate] = useState({ barKg: 20, sidePlates: [] });
  const [dialWeight, setDialWeight] = useState(20);
  const [weightSource, setWeightSource] = useState('dial');
  const [detected, setDetected] = useState([]);
  const [framing, setFraming] = useState({ level: 'bad', message: '카메라 준비 중…' });
  const [cogActive, setCogActive] = useState(false);   // 측면 인식으로 COG 산출 중인지(칩)
  const [, setExposureLock] = useState(false);
  const [referenceLengthCm, setReferenceLengthCm] = useState(CALIBRATION_PRESETS[0].lengthCm);
  const [referenceScale, setReferenceScale] = useState(null);
  const [calibrating, setCalibrating] = useState(false);
  const [calibrationPointCount, setCalibrationPointCount] = useState(0);
  const [rotationDeg] = useCameraRotation();

  const handleResult = useCallback((lms, ts, video) => {
    const canvas = canvasRef.current;
    if (!canvas || !video) return;
    // [2026-12-09] 캔버스 크기를 영상 크기에 맞춘다 — video 와 canvas 가 같은 object-contain 이라 내부 크기가 다르면
    //   스켈레톤·원판 고리가 찌그러져 어긋난다(loadedmetadata 는 <video> 가 마운트되기 전에 등록돼 한 번도 안 불렸음).
    if (canvas && video?.videoWidth && (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight)) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
    const cw = canvas.width, ch = canvas.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);

    const ph = personHeightRatio(lms);
    if (ph) {
      phRef.current = ph;
      if (recordingRef.current) phSamplesRef.current.push(ph);
    }

    const fr = assessFraming(lms, { want: viewWantRef.current, minDistanceMm: MIN_CAMERA_DISTANCE_MM.lifting });
    if (fr.level !== framingRef.current.level || fr.message !== framingRef.current.message) {
      framingRef.current = fr;
      setFraming({ level: fr.level, message: fr.message });
    }
    {
      const dv = detectView(lms, video?.videoWidth && video?.videoHeight ? video.videoWidth / video.videoHeight : 1);
      const vote = viewVoteRef.current;
      if (dv && dv === vote.key) vote.n += 1; else { vote.key = dv; vote.n = 1; }
      if (vote.key && vote.n >= 5 && cameraViewRef.current !== vote.key) {
        cameraViewRef.current = vote.key;
        setViewText(viewStatusText(vote.key));
      }
    }

    // ── 전신 무게중심(COG) 자동 인식 — 측면 촬영일 때만 ──
    // (아래 마커 표시는 원본(raw) 좌표계 그대로 — video와 canvas가 CameraStage의
    // 같은 CSS 회전 래퍼를 공유해 이중 보정하면 안 된다.)
    const cog = estimateBodyCOG(lms, fr.orientation);
    cogRef.current = cog;
    setCogActive(prev => (prev !== cog.available ? cog.available : prev));

    // [2026-08-02] 카메라 원본이 회전된 채로 들어오는 기종(키오스크) 보정 —
    // 바-COG 수평 이격(barCogHorizontalGap)은 "좌우" 축을 가정하는 판정이라
    // 회전 보정된 좌표가 필요하다. 색상/원판색 트래킹은 픽셀 기반이라 그대로
    // 두고(융합 로직 내부 일관성 유지), 판정에 들어가기 직전(최종 융합 지점·
    // COG)에서만 보정한다.
    const correctedLms = rotateLandmarksNormalized(lms, rotationDeg);
    const correctedFr = assessFraming(correctedLms, { want: viewWantRef.current, minDistanceMm: MIN_CAMERA_DISTANCE_MM.lifting });
    const correctedCog = estimateBodyCOG(correctedLms, correctedFr.orientation);

    const r = roiRef.current;
    ctx.save();
    ctx.strokeStyle = 'rgba(245,158,11,0.95)';
    ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
    ctx.strokeRect(r.x * cw, r.y * ch, r.w * cw, r.h * ch);
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(245,158,11,0.95)';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('원판 색 인식', r.x * cw + 6, r.y * ch - 8);
    ctx.restore();

    // COG 마커(측면 인식시에만 그려짐 — 정면/불명확하면 자동으로 사라짐).
    if (cog.available && cog.point) {
      ctx.save();
      ctx.fillStyle = 'rgba(217,70,239,0.9)';
      ctx.beginPath(); ctx.arc(cog.point.x * cw, cog.point.y * ch, 9, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(cog.point.x * cw, cog.point.y * ch, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(217,70,239,0.95)';
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText('COG', cog.point.x * cw + 12, cog.point.y * ch + 4);
      ctx.restore();
    }

    const cap = capRef.current;
    const skeletonPoint = barbellPoint(lms);
    const plateColorPoint = plateTrackerRef.current.isSeeded() ? plateTrackerRef.current.update(video) : null;

    if (cap.isSeeded()) {
      const p = cap.update(video);
      const colorActive = cap.activeCount();
      // 세 신호(색/스켈레톤/원판색) 융합 — 한 신호가 가려져도 궤적이 끊기지 않는다.
      const fused = fuseTrackingCandidates({ colorPoint: p, colorActive, skeletonPoint, plateColorPoint });

      if (fused.point && recordingRef.current) {
        // fusedRef: 라이브 궤적 표시·녹화 합성용 — 원본(raw) 좌표 그대로 유지.
        fusedRef.current.push(fused.point, ts);
        // judgeAccRef: 속도·렙 판정용 — 회전 보정된 좌표로 같은 시퀀스를 별도 누적.
        const correctedFusedPoint = rotateLandmarksNormalized([fused.point], rotationDeg)[0];
        judgeAccRef.current.push(correctedFusedPoint, ts);
        crossValFramesRef.current.push({ source: fused.source, agreement: fused.agreement, usedFallback: fused.usedFallback });
        // 정면·후면(어깨 간격이 넓은 'front' 판정) 촬영에서만 기울기 표본을 쌓는다 — 측면은 손목이 겹쳐 의미 없음
        if (correctedFr.orientation === 'front') { const tilt = barTiltDeg(correctedLms); if (tilt != null) barTiltSamplesRef.current.push(tilt); }
        // 바-COG 수평 이격(측면 인식시에만) — 정직성: COG 없으면 샘플을 남기지 않는다.
        if (correctedCog.available && correctedCog.point) {
          const gapRatio = barCogHorizontalGap(correctedFusedPoint, correctedCog.point);
          const scale = resolveDistanceScale({
            referenceScale,
            personHeightRatio: phRef.current,
            heightCm: Number(heightCm) || null,
          });
          const gapCm = ratioToCm(gapRatio, scale.cmPerRatio);
          barCogGapSamplesRef.current.push({ gapRatio, gapCm });
        }
      }
      if (colorActive !== activePts) setActivePts(colorActive);
      if (recordingRef.current) {
        frameStatsRef.current.total += 1;
        if (colorActive === 0) frameStatsRef.current.lost += 1;
        // 실시간 생체역학: 렙 카운트 + 렙 속도/저하 — 엔진이 프레임마다 갱신.
        const H = Number(heightCm) || null;
        const scale = resolveDistanceScale({ referenceScale, personHeightRatio: phRef.current, heightCm: H });
        const lv = judgeAccRef.current.live(scale.cmPerRatio);
        setLiveReps(prev => { if (lv.reps > prev) beepRep(); return prev !== lv.reps ? lv.reps : prev; }); // [2026-12-08] 렙이 오를 때 소리(VBT·1RM과 동일)
        setLiveHud(prev => {
          if (prev && prev.reps === lv.reps && prev.lastRepVelocity === lv.lastRepVelocity
            && prev.velocityLossPct === lv.velocityLossPct && prev.phase === lv.phase) return prev;
          return lv;
        });
        liveHudRef.current = {
          romCm: lv.romCm,
          meanVelocity: lv.lastRepVelocity ?? lv.bestRepVelocity ?? null,
          repList: lv.repList || null, // 렙별 카드 — 녹화 영상 하단에도 번인
        };
      }

      const path = fusedRef.current.path();
      // [2026-09-04 추가] 궤적선을 "잔상효과"(최근 궤적만 밝고, 오래된 궤적은
      // 점점 흐려지다 사라짐)로 표시 — 실측 좌표(fusedRef.path())는 그대로,
      // 그리는 방식만 drawFadingBarPath로 교체(판정 로직 영향 없음).
      ctx.save();
      if (trailOnRef.current) drawFadingBarPath(ctx, path, cw, ch, ts, { fadeMs: 900, minWidthDivisor: cw / 6 });
      cap.points().forEach(pt => {
        if (!pt.ema) return;
        ctx.fillStyle = pt.alive ? 'rgba(16,185,129,0.95)' : 'rgba(148,163,184,0.6)';
        ctx.beginPath(); ctx.arc(pt.ema.x * cw, pt.ema.y * ch, 11, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath(); ctx.arc(pt.ema.x * cw, pt.ema.y * ch, 11, 0, Math.PI * 2); ctx.stroke();
      });
      if (fused.point) {
        // 색 추적 살아있으면 주황. 스켈레톤/원판색으로 대체된 프레임은 붉은 테두리로
        // 방식이 바뀌었음을 드러낸다(측정 정직성 — 정밀도 다른 방법을 똑같이 보이면 안 됨).
        ctx.fillStyle = fused.usedFallback ? '#fb923c' : '#f59e0b';
        ctx.beginPath(); ctx.arc(fused.point.x * cw, fused.point.y * ch, 16, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = fused.usedFallback ? '#ef4444' : '#fff';
        ctx.beginPath(); ctx.arc(fused.point.x * cw, fused.point.y * ch, 16, 0, Math.PI * 2); ctx.stroke();
        // 바-COG 연결선(측면 인식 + 기록 중일 때만) — 이격이 눈으로 보이게.
        if (cog.available && cog.point && recordingRef.current) {
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(217,70,239,0.6)';
          ctx.beginPath();
          ctx.moveTo(fused.point.x * cw, fused.point.y * ch);
          ctx.lineTo(cog.point.x * cw, fused.point.y * ch);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
      ctx.restore();
    }
  }, [activePts, heightCm, referenceScale, rotationDeg]);

  const { videoRef, start, stop, status, error, lockCapture, unlockCapture } = usePoseEngine({ onResult: handleResult, preferFps: 60 });

  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
  }, []);

  const clearMaxRecordTimer = useCallback(() => {
    if (maxRecordTimerRef.current) {
      clearTimeout(maxRecordTimerRef.current);
      maxRecordTimerRef.current = null;
    }
  }, []);

  const runStartCountdown = useCallback((onDone) => {
    if (countdownTimerRef.current) return;
    let next = 3;
    setCountdown(next);
    countdownTimerRef.current = setInterval(() => {
      next -= 1;
      if (next <= 0) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdown(null);
        onDone?.();
      } else {
        setCountdown(next);
      }
    }, 1000);
  }, []);

  const syncCanvas = useCallback(() => {
    const v = videoRef.current, c = canvasRef.current;
    if (v && c && v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.addEventListener('loadedmetadata', syncCanvas);
    return () => {
      if (v) v.removeEventListener('loadedmetadata', syncCanvas);
      clearCountdown();
      clearMaxRecordTimer();
      unlockCapture();
      stop();
      stopCompose();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try { mediaRecorderRef.current.stop(); } catch (e) { /* noop */ }
      }
    };
  }, [clearCountdown, clearMaxRecordTimer, syncCanvas, stop, unlockCapture]);

  const startCam = useCallback(() => {
    setResult(null);
    seededRef.current = false; setSeeded(false);
    setPtCount(0); setActivePts(0);
    capRef.current.clear();
    plateTrackerRef.current.clear();
    fusedRef.current.reset();
    judgeAccRef.current.reset();
    crossValFramesRef.current = [];
    barCogGapSamplesRef.current = [];
    barTiltSamplesRef.current = [];
    calibrationPointsRef.current = [];
    setCalibrationPointCount(0);
    setCalibrating(false);
    cogRef.current = { available: false, point: null };
    setVideoBlob(null); videoBlobRef.current = null;
    start();
  }, [start]);
  const closeCam = () => {
    clearCountdown();
    clearMaxRecordTimer();
    unlockCapture();
    setExposureLock(false);
    stop();
    recordingRef.current = false;
    setRecording(false);
    stopCompose();
  };

  const applyPlateWeight = useCallback((next, source = 'plate-manual') => {
    const normalized = { barKg: next?.barKg ?? 20, sidePlates: next?.sidePlates ?? [] };
    setPlate(normalized);
    setDialWeight(totalWeight(normalized.sidePlates, normalized.barKg).total);
    setWeightSource(source);
  }, []);

  const scanPlateColors = useCallback(() => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) { alert('카메라가 아직 준비되지 않았습니다.'); return; }
    const { dominant, roi: detectedRoi } = detectPlatesFromVideo(v, roiRef.current);
    if (!dominant.length) { alert('원판 색을 찾지 못했습니다. 원판이 박스 안에 잘 보이게 한 뒤 다시 시도하세요.'); return; }
    if (detectedRoi) roiRef.current = detectedRoi;
    setDetected(dominant);
    applyPlateWeight({ ...plate, sidePlates: suggestSidePlates(dominant) }, 'plate-color');
    // 원판 색을 인식하면 그 색을 매 프레임 계속 추적하는 블롭 트래커도 시드
    // — 색/스켈레톤 추적과 융합되는 3번째 신호가 된다.
    const top = dominant[0];
    const roi = detectedRoi || roiRef.current;
    if (top?.tag) plateTrackerRef.current.seed(top.tag, roi.x + roi.w / 2, roi.y + roi.h / 2);
  }, [applyPlateWeight, plate, videoRef]);

  useEffect(() => {
    if (!autoStartSignal || consumedAutoStartRef.current === autoStartSignal) return;
    consumedAutoStartRef.current = autoStartSignal;
    if (status === 'idle') startCam();
  }, [autoStartSignal, startCam, status]);

  // 합성 루프/스트림 정리.
  const stopCompose = () => {
    if (composeRafRef.current) { cancelAnimationFrame(composeRafRef.current); composeRafRef.current = null; }
    if (recordStreamRef.current) { recordStreamRef.current.getTracks().forEach(t => t.stop()); recordStreamRef.current = null; }
  };

  // 녹화용 합성 스트림: 카메라 영상 + 바벨 궤적선 + 데이터HUD 를 오프스크린
  // 캔버스에 매 프레임 그려 captureStream 으로 뽑는다(RomMeasure 와 동일 구조).
  const createRecordedStream = () => {
    const video = videoRef.current;
    const size = outputSize(aspectRef.current); // 인스타 비율 통일
    const canvas = recordCanvasRef.current || document.createElement('canvas');
    canvas.width = size.width; canvas.height = size.height;
    recordCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    const draw = () => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawVideoCover(ctx, video, canvas.width, canvas.height, rotationDeg);
      // 실제 추적 궤적선(장식 아님) — 카메라 원본 정규화 좌표를 cover 크롭 좌표로 매핑.
      // [2026-09-04 추가] 라이브 화면과 동일하게 잔상효과로 표시. coverMapPath는
      // {x,y}만 반환하므로(회귀 방지를 위해 coverMapPath 자체는 손대지 않음),
      // 원본 배열과 같은 순서·길이인 점을 이용해 ts만 다시 붙여준다.
      if (trailOnRef.current) {
        const mappedLivePath = coverMapPath(fusedRef.current.path(), video, canvas.width, canvas.height, rotationDeg);
        const mappedLivePathWithTs = mappedLivePath.map((p, i) => ({ x: p.x, y: p.y, ts: fusedRef.current.path()[i]?.ts }));
        drawFadingBarPath(ctx, mappedLivePathWithTs, canvas.width, canvas.height, performance.now(), { fadeMs: 900 });
      }
      // 데이터-only HUD: 수직이동(cm) · 평균속도 · 경과시간.
      const elapsedSec = recordingRef.current ? (performance.now() - recordStartRef.current) / 1000 : null;
      drawLiftingDataHud(ctx, canvas.width, canvas.height, {
        title: 'LIFT',
        romCm: liveHudRef.current.romCm,
        meanVelocity: liveHudRef.current.meanVelocity,
        repList: liveHudRef.current.repList,
        elapsedSec,
        recording: recordingRef.current,
      });
      composeRafRef.current = requestAnimationFrame(draw);
    };
    if (composeRafRef.current) cancelAnimationFrame(composeRafRef.current);
    draw();
    const canvasStream = canvas.captureStream ? canvas.captureStream(30) : null;
    if (!canvasStream) return null;
    recordStreamRef.current = canvasStream;
    return canvasStream;
  };

  const addCalibrationPoint = useCallback((point) => {
    const next = [...calibrationPointsRef.current, point].slice(-2);
    calibrationPointsRef.current = next;
    setCalibrationPointCount(next.length);
    if (next.length < 2) return;

    const scale = buildReferenceScale(next, referenceLengthCm);
    if (!scale) {
      alert('거리 보정 기준 길이를 다시 확인해 주세요.');
      calibrationPointsRef.current = [];
      setCalibrationPointCount(0);
      return;
    }
    setReferenceScale(scale);
    setCalibrating(false);
  }, [referenceLengthCm]);

  const onTapVideo = (e) => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || status !== 'running') return;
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
    const ok = capRef.current.seed(v, nx, ny);
    if (ok) {
      seededRef.current = true; setSeeded(true);
      setPtCount(capRef.current.pointCount());
    }
  };

  // 세트 종료 시 실시간 엔진 요약·교차검증·COG 이격을 한 번에 계산하는 공통 헬퍼.
  const computeResult = useCallback(() => {
    const fs = frameStatsRef.current;
    const lostRatio = fs.total ? fs.lost / fs.total : 1;
    const H = Number(heightCm) || null;
    const phs = phSamplesRef.current.filter(Boolean).sort((a, b) => a - b);
    const phMed = phs.length ? phs[Math.floor(phs.length / 2)] : phRef.current;
    const scale = resolveDistanceScale({ referenceScale, personHeightRatio: phMed, heightCm: H });
    const sum = judgeAccRef.current.summary({ cmPerRatio: scale.cmPerRatio, source: 'live' });
    if (!sum || sum.valid === false) return null; // 정직성: 부족하면 결과 자체를 내지 않음
    const cm = sum.romCm;
    const sec = sum.durationSec;
    const velocity = sum.meanVelocity;
    const repVelocity = sum.repVelocityCompat;
    const reps = sum.repCount;
    const crossVal = summarizeCrossValidation(crossValFramesRef.current);
    const gaps = barCogGapSamplesRef.current;
    let cogGap = null;
    if (gaps.length) {
      const cmVals = gaps.map(g => g.gapCm).filter(v => Number.isFinite(v)).sort((a, b) => a - b);
      const ratioVals = gaps.map(g => g.gapRatio).filter(v => Number.isFinite(v)).sort((a, b) => a - b);
      const medCm = cmVals.length ? cmVals[Math.floor(cmVals.length / 2)] : null;
      const medRatio = ratioVals.length ? ratioVals[Math.floor(ratioVals.length / 2)] : null;
      const maxCm = cmVals.length ? cmVals[cmVals.length - 1] : null;
      cogGap = {
        available: cogRef.current?.available === true,
        medianCm: medCm != null ? Math.round(medCm * 10) / 10 : null,
        maxCm: maxCm != null ? Math.round(maxCm * 10) / 10 : null,
        medianRatio: medRatio != null ? Math.round(medRatio * 1000) / 1000 : null,
        samples: gaps.length,
      };
    }
    return {
      romRatio: sum.romRatio,
      samples: sum.samples,
      durationMs: sum.durationMs,
      romCm: cm,
      sec,
      velocity,
      reps,
      repVelocity,
      velocityLoss: repVelocity.summary.velocityLossPct,
      peakVelocity: sum.peakVelocity,          // 실시간 평활 추정(엔진 산출)
      peakReason: sum.peakReason,              // 'sg_ok' | 'insufficient_samples' | 'no_calibration'
      barPath: sum.barPath,                    // { maxDriftCm, avgEfficiency }
      consistencyCvPct: sum.consistencyCvPct,
      calibration: serializeDistanceScale(scale),
      calibrationSource: scale.source,
      isCalibrated: scale.isCalibrated,
      lostRatio,
      crossValidation: crossVal,
      cogGap,
      barTilt: summarizeBarTilt(barTiltSamplesRef.current),
    };
  }, [heightCm, referenceScale]);

  const finishRecord = (autoLimited = false) => {
    if (!recordingRef.current) return;
    clearMaxRecordTimer();
    recordingRef.current = false;
    unlockCapture();
    setExposureLock(false);
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try { mediaRecorderRef.current.stop(); } catch (e) { stopCompose(); }
    } else {
      stopCompose();
    }
    const res = computeResult();
    if (!res) { alert('기록된 움직임이 부족합니다. 다시 측정하세요.'); return; }
    if (res.lostRatio > 0.4) {
      alert('추적이 자주 끊겼습니다(인식 ' + Math.round((1 - res.lostRatio) * 100) + '%). 끝이 보이는 지점을 2~3곳 눌러 다시 측정하면 정확합니다.');
    }
    setResult(res);
    if (autoLimited) alert('최대 60초 녹화가 완료되었습니다.');
  };

  const toggleRecord = () => {
    if (!seededRef.current) { setSeedHintSignal(v => v + 1); return; }
    if (countdown != null) return;
    if (!recording) {
      runStartCountdown(() => {
        capRef.current.reset();
        fusedRef.current.reset();
        judgeAccRef.current.reset();
        crossValFramesRef.current = [];
        barCogGapSamplesRef.current = [];
    barTiltSamplesRef.current = [];
        phSamplesRef.current = [];
        frameStatsRef.current = { total: 0, lost: 0 };
        liveHudRef.current = { romCm: null, meanVelocity: null };
        setLiveReps(0);
        setLiveHud(null);
        recordStartRef.current = performance.now();
        recordingRef.current = true;
        lockCapture().then(setExposureLock).catch(() => setExposureLock(false));
        setRecording(true);
        setResult(null);
        setVideoBlob(null); videoBlobRef.current = null;
        // MediaRecorder 시작(지원 시). 미지원이면 측정만 진행(영상 없음).
        try {
          chunksRef.current = [];
          const stream = createRecordedStream();
          if (stream) {
            const mime = pickRecorderMime();
            const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
            mediaRecorderRef.current = mr;
            mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
            mr.onstop = () => {
              stopCompose();
              const type = mr.mimeType || 'video/webm';
              const blob = new Blob(chunksRef.current, { type });
              videoBlobRef.current = blob;
              setVideoBlob(blob);
            };
            // 타임슬라이스로 청크를 나눠 받으면(특히 mp4) Blob 이어붙이기 과정에서
            // 실제 녹화 시간보다 재생 가능한 길이가 짧아지는 문제가 생긴다.
            // stop() 시 한 번에 완전한 Blob을 받도록 타임슬라이스 없이 시작한다.
            mr.start();
          }
        } catch (e) { mediaRecorderRef.current = null; }
        clearMaxRecordTimer();
        maxRecordTimerRef.current = setTimeout(() => finishRecord(true), MAX_RECORDING_MS);
      });
    } else {
      clearMaxRecordTimer();
      recordingRef.current = false;
      unlockCapture();
      setExposureLock(false);
      setRecording(false);
      // 레코더 종료 → onstop 에서 blob 확정.
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try { mediaRecorderRef.current.stop(); } catch (e) { stopCompose(); }
      } else {
        stopCompose();
      }
      const res = computeResult();
      if (!res) { alert('기록된 움직임이 부족합니다. 다시 측정하세요.'); return; }
      if (res.lostRatio > 0.4) {
        alert('추적이 자주 끊겼습니다(인식 ' + Math.round((1 - res.lostRatio) * 100) + '%). 더 잘 보이는 지점을 2~3곳 눌러 다시 측정하면 정확합니다.');
      }
      setResult(res);
    }
  };

  // [2026-09-22] handleSaveVideo(영상만 폰에 저장) 제거 — LiftingResultSheet.jsx
  // 참고. 영상은 저장 버튼을 누르면 리포트에 자동 포함된다.

  // [자동 저장 2026-11-17] 결과가 나오면 한 번 자동 저장. 같은 결과는 버튼을 또 눌러도 중복 저장하지 않는다.
  const savedResultRef = useRef(null);
  const save = () => {
    if (!result) return;
    if (savedResultRef.current === result) return;
    savedResultRef.current = result;
    const weight = snapWeight(dialWeight) || totalWeight(plate.sidePlates, plate.barKg).total;
    onSave?.({
      type: 'lifting',
      exerciseType: exerciseType || null,
      source: 'live',
      lostRatio: result.lostRatio ?? null,   // 추적 손실률 → confidenceScore 산정에 사용
      romRatio: result.romRatio,
      romCm: result.romCm,
      durationSec: result.sec,
      meanVelocity: result.velocity,
      peakVelocity: result.peakVelocity ?? null,   // 실시간 평활 추정(sg_ok일 때만 값 존재)
      peakReason: result.peakReason ?? null,
      barPath: result.barPath ?? null,             // 궤적 드리프트/효율(역도 평가 근거)
      consistencyCvPct: result.consistencyCvPct ?? null,
      reps: result.reps ?? null,
      repVelocity: result.repVelocity ?? null,
      velocityLoss: result.velocityLoss ?? null,
      heightCm: Number(heightCm) || null,
      isCalibrated: result.isCalibrated === true,
      calibration: result.calibration ?? null,
      calibrationSource: result.calibrationSource ?? result.calibration?.source ?? null,
      weight: weight || null,
      barKg: plate.barKg,
      sidePlates: plate.sidePlates,
      weightSource,
      crossValidation: result.crossValidation ?? null,  // 다중 신호 교차검증 요약
      cogGap: result.cogGap ?? null,                     // 바-COG 수평 이격(측면시)
      barTilt: result.barTilt ?? null,                   // 바(양 손목선) 기울기 — 표시·데이터 축적용
      videoBlob: videoBlobRef.current || videoBlob || null,
    });
  };
  // [2026-11-17] 녹화 영상(Blob)은 stop() 뒤 onstop에서 조금 늦게 만들어진다. 결과가 나오자마자 저장하면 영상 없이 저장되므로
  //  녹화 중이었다면 영상이 준비될 때까지 기다렸다가 저장한다(최대 4초, 그래도 기록은 남김).
  useEffect(() => {
    if (!result || !onSave) return undefined;
    const waitingForVideo = Boolean(mediaRecorderRef.current) && !videoBlobRef.current && !videoBlob;
    if (!waitingForVideo) { save(); return undefined; }
    const t = setTimeout(() => save(), 4000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, videoBlob]);

  // ────────── 풀스크린 카메라(측정 중) ──────────
  if (status !== 'idle') {
    const topBar = (
      <>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <span className="bg-black/65 rounded-full px-2.5 py-1 text-[10px] text-cyan-700 dark:text-cyan-300 font-bold">
            {ptCount === 0
              ? '바벨 끝·원판을 눌러 추적점 지정 또는 색 인식'
              : recording
                ? `추적점 ${activePts}/${ptCount} 인식 중`
                : `추적점 ${ptCount}개 · 색 인식 또는 측정 시작`}
          </span>
          {ptCount > 0 && (
            <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${activePts >= 2 ? 'bg-emerald-500/85 text-slate-950' : activePts === 1 ? 'bg-amber-500/85 text-slate-950' : 'bg-red-500/85 text-white'}`}>
              신뢰도 {activePts >= 2 ? '높음' : activePts === 1 ? '보통' : '낮음'}
            </span>
          )}
        </div>
        <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${framing.level === 'good' ? 'bg-emerald-500/85 text-slate-950' : framing.level === 'warn' ? 'bg-amber-500/85 text-slate-950' : 'bg-red-500/85 text-white'}`}>
          {framing.level === 'good' ? '✓ ' : '⚠ '}{framing.message}{viewText ? ` · ${viewText}` : ''}
        </span>
        {cogActive && (
          <span className="rounded-full px-2.5 py-1 text-[10px] font-bold bg-fuchsia-500/85 text-white">
            ⦿ 무게중심(COG) 자동 인식 중
          </span>
        )}
        {!heightCm && (
          <span className="rounded-full px-2.5 py-1 text-[10px] font-bold bg-amber-500/85 text-slate-950">
            키 미입력 — 닫고 입력하면 cm·속도 정확
          </span>
        )}
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${referenceScale ? 'bg-emerald-500/85 text-slate-950' : 'bg-slate-200/90 dark:bg-slate-700/90 text-slate-700 dark:text-slate-200'}`}>
          {calibrating ? `거리 보정 ${calibrationPointCount}/2` : referenceScale ? '기준물 보정' : '키 보정'}
        </span>
      </>
    );

    const controls = (
      <div className="flex items-center gap-2">
        <button onClick={toggleRecord}
          disabled={countdown != null}
          className={`px-6 h-14 rounded-2xl text-base font-black active:scale-95 shadow-xl disabled:opacity-60 transition-transform ${
            recording ? 'bg-gradient-to-r from-rose-500 to-red-500 text-white shadow-red-500/30'
            : seeded ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-amber-500/30'
            : 'bg-white/10 border border-white/15 text-slate-600 dark:text-slate-300'}`}>
          {recording ? '■ 측정 종료' : countdown != null ? '시작 대기' : '● 측정 시작'}
        </button>
        <button onClick={scanPlateColors}
          className="h-14 px-3 rounded-2xl text-[11px] font-black bg-white/[0.08] border border-white/15 text-white active:scale-95 backdrop-blur">
          🎨<span className="block text-[9px] mt-0.5">색 인식</span>
        </button>
        <button
          onClick={() => {
            calibrationPointsRef.current = [];
            setCalibrationPointCount(0);
            setCalibrating(v => !v);
          }}
          disabled={recording || countdown != null}
          className={`h-14 px-3 rounded-2xl text-[11px] font-black active:scale-95 disabled:opacity-50 backdrop-blur ${calibrating ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.08] border border-white/15 text-white'}`}>
          📐<span className="block text-[9px] mt-0.5">{calibrating ? '보정점' : '거리 보정'}</span>
        </button>
        <button
          onClick={() => {
            trailOnRef.current = !trailOnRef.current;
            setTrailOn(trailOnRef.current);
          }}
          className={`h-14 px-3 rounded-2xl text-[11px] font-black active:scale-95 backdrop-blur ${trailOn ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.08] border border-white/15 text-white'}`}>
          ✨<span className="block text-[9px] mt-0.5">{trailOn ? '잔상 켜짐' : '잔상 꺼짐'}</span>
        </button>
      </div>
    );

    return (
      <CameraStage
        videoRef={videoRef} canvasRef={canvasRef} status={status} error={error}
        onTapVideo={onTapVideo} onClose={closeCam} topBar={topBar} controls={controls}
        recording={recording} tappable={countdown == null}
        seedHint={ptCount === 0 && !recording} hintSignal={seedHintSignal} countdown={countdown}
        topOffset={topOffset}
        aspectFrame={aspect}
      >
        {recording && liveHud?.repList?.length > 0 && (
          <div className="mx-auto max-w-sm w-full overflow-x-auto pointer-events-none">
            <div className="flex gap-1.5 justify-end min-w-max px-1">
              {liveHud.repList.map((r, i) => {
                const latest = i === liveHud.repList.length - 1;
                return (
                  <span key={r.repNo}
                    className={`rounded-xl px-2 py-1 font-mono text-[11px] font-black backdrop-blur ${
                      latest ? 'bg-cyan-400/90 text-slate-950 shadow-lg shadow-cyan-400/30' : 'bg-black/50 text-slate-700 dark:text-slate-200 border border-white/10'}`}>
                    {r.repNo}<span className="opacity-60 text-[9px]">회</span> {r.meanVelocity ?? '–'}
                  </span>
                );
              })}
            </div>
          </div>
        )}
        {recording && (
          <GaugeHud
            label="평균속도"
            value={liveHud?.lastRepVelocity ?? null}
            unit="m/s" decimals={2}
            arc min={0} max={1.5} accent="#22d3ee"
            stats={[
              { label: 'REP', value: liveReps },
              { label: 'BEST', value: liveHud?.bestRepVelocity ?? null, unit: 'm/s' },
              { label: 'ROM', value: liveHud?.romCm ?? null, unit: 'cm' },
              {
                label: 'LOSS', value: liveHud?.velocityLossPct ?? null, unit: '%',
                tone: liveHud?.velocityLossPct == null ? 'text-white'
                  : liveHud.velocityLossPct > 20 ? 'text-red-700 dark:text-red-300'
                  : liveHud.velocityLossPct > 10 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300',
              },
            ]}
          />
        )}
        {!recording && (
          <div className="mx-auto max-w-xs w-full rounded-xl bg-black/55 backdrop-blur border border-white/10 p-2">
            <div className="flex items-center justify-center gap-1.5">
              <button onClick={() => { setDialWeight(w => stepWeight(w, -10)); setWeightSource('dial'); }}
                className="w-9 h-9 rounded-lg bg-white/10 text-slate-800 dark:text-slate-100 font-black text-[11px] active:scale-90">−5</button>
              <button onClick={() => { setDialWeight(w => stepWeight(w, -1)); setWeightSource('dial'); }}
                className="w-9 h-9 rounded-lg bg-white/10 text-slate-800 dark:text-slate-100 font-black active:scale-90">−</button>
              <div className="min-w-[72px] text-center">
                <p className="font-mono font-black text-2xl text-white leading-none">{snapWeight(dialWeight)}</p>
                <p className="text-[8px] text-slate-500 dark:text-slate-400">kg</p>
              </div>
              <button onClick={() => { setDialWeight(w => stepWeight(w, +1)); setWeightSource('dial'); }}
                className="w-9 h-9 rounded-lg bg-amber-500 text-slate-950 font-black active:scale-90">+</button>
              <button onClick={() => { setDialWeight(w => stepWeight(w, +10)); setWeightSource('dial'); }}
                className="w-9 h-9 rounded-lg bg-amber-500 text-slate-950 font-black text-[11px] active:scale-90">+5</button>
            </div>
            <div className="mt-1.5 flex items-center justify-center gap-2 text-[9px] text-slate-500 dark:text-slate-400">
              <span>{weightSource === 'plate-color' ? '원판 색 인식 반영' : '수동 무게'}</span>
              {detected.length > 0 && <span className="text-cyan-700 dark:text-cyan-300">{detected.map(d => d.label).join(', ')}</span>}
            </div>
            <div className="mt-2 flex items-center justify-center gap-2 text-[10px] text-slate-600 dark:text-slate-300">
              <span>기준 길이</span>
              <input
                type="number"
                min="5"
                max="300"
                step="0.5"
                value={referenceLengthCm}
                onChange={e => setReferenceLengthCm(Number(e.target.value) || 0)}
                className="w-16 rounded bg-black/35 border border-white/10 px-2 py-1 text-center font-mono text-white"
              />
              <span>cm</span>
            </div>
          </div>
        )}
        {result && (
          <LiftingResultSheet
            mode="lifting" exerciseType={exerciseType} result={result} zone={null}
            onSave={onSave ? save : null}
          />
        )}
      </CameraStage>
    );
  }

  // ────────── 준비 화면(카메라 꺼짐) ──────────
  return (
    <div className={`space-y-4 ${embedded ? 'pt-44 px-3 max-w-md mx-auto overflow-y-auto pb-8' : ''}`} style={embedded ? { height: '100dvh' } : undefined}>
      {/* 임베드(허브) 모드에서는 상단 허브 오버레이가 뒤로가기·종목을 담당하므로 자체 헤더 숨김 */}
      {!embedded && (
        <div className="flex items-center justify-between">
          <button onClick={onBack} className="measure-back">← 메뉴</button>
          <h2 className="measure-title">역도 · {exerciseType ? exerciseLabelLocal(exerciseType) : '바벨 추적'}</h2>
          <span className="w-12" />
        </div>
      )}

      {/* 키는 허브 선등록·회원정보에서 확보되므로 임베드 모드에선 숨김(중복 제거) */}
      {!embedded && (
        <HeightField value={heightCm} onChange={setHeightCm} member={member}
          hint="cm·속도 환산에 사용" />
      )}

      {/* 카메라 시작을 최상단으로(요구사항: 카메라 우선) */}
      <FramingIntro preset={FRAMING_PRESETS.lifting} onStart={startCam} startLabel="📷 카메라 시작 (전체화면)" />

      <p className="text-[11px] text-slate-500 leading-relaxed">
        ※ 카메라를 켜면 전체 화면으로 전환됩니다. 바벨 끝·원판 등 잘 보이는 곳을 2~3군데 눌러
        추적점을 지정하면, 한 점이 가려지거나 튀어도 나머지 점으로 보완해 오차를 줄입니다.
        반복은 바벨 움직임으로 자동 카운트됩니다.
      </p>

      {/* 원판 무게(기록용) — 접이식 */}
      <details className="rounded-xl bg-white dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 select-none">
          원판 무게 설정 (기록용) · 선택
        </summary>
        <div className="px-3 pb-3">
          <PlateWeightInput value={plate} onChange={next => applyPlateWeight(next, 'plate-manual')} getVideo={null} />
        </div>
      </details>
    </div>
  );
}
