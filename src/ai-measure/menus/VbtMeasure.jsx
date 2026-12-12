// ai-measure/menus/VbtMeasure.jsx
// 메뉴 7: VBT (속도 기반 트레이닝) — 관절 인식(양 손목 중점) 기반 자동 반복·속도 측정.
//  - [재설계] 카메라를 켜면 화면 전체를 덮는 풀스크린 오버레이로 전환.
//  - [2026-12-02] 바 위치 = 원판(450mm) 원형 추적(plateTracker.js). 원판이 안 잡히면 손목 중점.
//    원판이 자동으로 안 잡히면 화면에서 원판을 한 번 누르면 그 원판으로 고정한다.
//  - 측정 시작 → 한 렙 동작 → 종료 시: 수직 이동거리(키 환산 m) ÷ 시간 = 평균속도.
import { resolveBodyMetrics } from '../../services/bodyMetrics';
import { useRef, useState, useEffect, useCallback } from 'react';
import { usePoseEngine } from '../core/usePoseEngine';
import { personHeightRatio, bodyLengthRatio, barbellPoint, pushTrailPoint } from '../core/barbell';
import { getFrameAspect } from '../core/geometry';
import { velocityZone } from '../core/performance';
import {
  detectPlatesFromVideo, suggestSidePlates, totalWeight,
  plateCmPerRatio, PLATE_CALIBRATION_TAGS,
} from '../core/plates';
import { exerciseLabel as exerciseLabelLocal, snapWeight, stepWeight } from '../core/lifting';
import { pickRecorderMime, MEASURE_RECORD_FPS, createFrameGate, measureRecorderOptions, RECORD_POSE_GAP_MS } from '../core/recordSink';
import { tagMeasureVideo } from '../core/videoNaming';
import { drawLiftingDataHud } from '../core/recordingOverlay';
import { autoReferenceFromPlate } from '../core/plateDisc';
import { createPlateTracker, grabGrayFrame, createBarSourceSelector, drawPlateRing, plateHintFromPose, pickPlateAt } from '../core/plateTracker';
import { LEG_BONES, LEG_DOTS, ARM_BONES, ARM_DOTS } from '../core/drawPoseSkeleton';
import { isSkeletonEnabled } from '../core/skeletonPref';
import { createOneEuro, createRepTrail, drawSolidBarTrail } from '../core/barTrail';
import { fpsLevel, createFpsMeter } from '../core/fpsMeter';
import { resetCaptureSnapshots } from '../core/captureQuality';
import { isOlyType, analyzeOlyLift, pickSideJoints, betterSide, frontalRatio } from '../core/olyLiftAnalysis';
import { BARBELL_MODEL_TIER } from '../core/barbellLight';
import { DEFAULT_ASPECT, outputSize, aspectLabel, drawVideoCover, coverMapPath, rotateLandmarksNormalized } from '../core/recordAspect';
import { useCameraRotation } from '../core/useCameraRotation';
import { detectView, viewStatusText } from '../core/cameraViewGuide';
import { assessFraming, FRAMING_PRESETS, MIN_CAMERA_DISTANCE_MM } from '../core/framingGuide';
import {
  CALIBRATION_PRESETS, buildReferenceScale, ratioToCm,
  resolveDistanceScale, serializeDistanceScale, uprightHeightRatio, bodyHeightScale, scaleConfidence, NOSE_ANKLE_FRACTION,
} from '../core/calibration';
import { beepRep } from '../core/audioCue';
import { BarbellAccumulator, repGuardFor } from '../core/barbellBiomechanics';
import PlateWeightInput from './PlateWeightInput';
import FramingIntro from './FramingIntro';
import HeightField from './HeightField';
import CameraStage from './CameraStage';
import GaugeHud from './GaugeHud';
import LiftingResultSheet from './LiftingResultSheet';

const MAX_RECORDING_MS = 60000;
const ZONE_HEX = { blue: '#60a5fa', green: '#4ade80', yellow: '#facc15', orange: '#fb923c', red: '#f87171' };
const PLATE_FRAME_PX = 288;   // 원판 추적용 축소 흑백 이미지 긴 변(px) — 매 프레임 이 크기 1장만 읽는다
// 영상·화면에 함께 보여 줄 숫자 기준(속도 구간은 performance.js VBT_ZONES)
const VBT_LEGEND = '평균속도 = 바를 올리는 구간의 평균(m/s) · 저하 = 이 세트 가장 빠른 렙 대비 감소율\n속도 구간: 1.0↑ 파워 · 0.75~1.0 근력·파워 · 0.5~0.75 근비대·근력 · 0.5↓ 최대근력\n저하 10%↑ 주의 · 20%↑ 세트 종료 권장 · 수직이동 = 바가 위아래로 움직인 폭(cm)';

/** 화면 표시용 스켈레톤(원본 좌표 = 캔버스 좌표). 스켈레톤 끄기 설정이면 그리지 않는다. */
// [2026-12-12] 궤적 표시 필터 — 정규화 좌표/초. 이보다 빠른 이동은 튐으로 보고, 이 시간 이상 비면 선을 끊는다.
const TRAIL_MAX_SPEED = 1.2;
const TRAIL_GAP_MS = 700;

function drawLiveSkeleton(ctx, w, h, lms) {
  if (!Array.isArray(lms) || !lms.length || !isSkeletonEnabled()) return;
  const ok = (p) => !!p && (p.visibility == null || p.visibility >= 0.3);
  const u = Math.max(w, h) / 100;
  ctx.save();
  ctx.strokeStyle = 'rgba(52,211,153,0.9)'; ctx.lineWidth = Math.max(2, u * 0.45); ctx.lineCap = 'round';
  [...LEG_BONES, ...ARM_BONES].forEach(([a, b]) => {
    if (!ok(lms[a]) || !ok(lms[b])) return;
    ctx.beginPath(); ctx.moveTo(lms[a].x * w, lms[a].y * h); ctx.lineTo(lms[b].x * w, lms[b].y * h); ctx.stroke();
  });
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  [...LEG_DOTS, ...ARM_DOTS, 0].forEach((i) => {
    if (!ok(lms[i])) return;
    ctx.beginPath(); ctx.arc(lms[i].x * w, lms[i].y * h, Math.max(3, u * 0.6), 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
}

/** 화면 표시용: 원판 추적 고리 + 거리 보정 점·선. 판정·속도 계산에는 관여하지 않는다. */
function drawVbtOverlays(ctx, w, h, plate, calib, refCm) {
  const u = Math.max(w, h) / 100; // 화면 크기에 비례한 단위
  if (Array.isArray(calib) && calib.length) {
    ctx.save();
    ctx.strokeStyle = '#22d3ee'; ctx.fillStyle = '#22d3ee'; ctx.lineWidth = Math.max(2, u * 0.35);
    calib.forEach((p) => { ctx.beginPath(); ctx.arc(p.x * w, p.y * h, u * 0.9, 0, Math.PI * 2); ctx.fill(); });
    if (calib.length === 2) {
      ctx.beginPath(); ctx.moveTo(calib[0].x * w, calib[0].y * h); ctx.lineTo(calib[1].x * w, calib[1].y * h); ctx.stroke();
      ctx.font = `bold ${Math.round(u * 2.6)}px sans-serif`;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = Math.max(3, u * 0.5);
      const label = `${refCm}cm`;
      const mx = (calib[0].x + calib[1].x) / 2 * w, my = (calib[0].y + calib[1].y) / 2 * h - u * 1.5;
      ctx.strokeText(label, mx, my); ctx.fillText(label, mx, my);
    }
    ctx.restore();
  }
  drawPlateRing(ctx, w, h, plate);
}

export default function VbtMeasure({ member, onSave, onBack, exerciseType, embedded = false, autoStartSignal = 0, topOffset = 0 }) {
  const canvasRef = useRef(null);
  // ── 다중 신호 융합(LiftingMeasure와 동일 구조 — 측정 정직성/신뢰성 일관화) ──
  //  fusedRef        = color/skeleton/plate 세 신호를 매 프레임 융합한 최종 궤적
  //                    (ROM·시간·속도는 전부 이 융합 궤적에서 산출 → 가려져도 안 끊김)
  const fusedRef = useRef(new BarbellAccumulator()); // 실시간 렙 분절·속도·궤적 엔진
  // [궤적 잔상 2026-11-24] 화면·녹화 영상에 그리는 바 궤적은 카메라 원본(raw) 좌표여야
  //  coverMapPath(회전 보정 포함)와 라이브 캔버스가 맞는다. fusedRef 는 회전 보정된 좌표라
  //  표시 전용 raw 궤적을 따로 둔다(판정·속도 계산에는 관여하지 않음).
  const trailRef = useRef([]);
  // [2026-12-02 밤] 원판 원형 추적 — 색 덩어리·슬리브 색 추적을 대체(랙의 원판 오인·처리 7fps 문제)
  const plateTrRef = useRef(createPlateTracker());   // 원판 후보 → 움직이는 원판 하나를 잠금
  const grayRef = useRef({});                        // 축소 흑백 프레임(재사용)
  const plateScaleTsRef = useRef(-1e9);
  const barSelRef = useRef(createBarSourceSelector()); // 세트마다 바 위치 출처(원판/손목) 하나로 고정
  const [plateState, setPlateState] = useState('search'); // search | candidate | locked
  const plateStateRef = useRef('search');
  const euroRef = useRef(createOneEuro());          // 속도 적응형 떨림 제거(궤적 표시용)
  const repTrailRef = useRef(createRepTrail());     // 렙이 끝날 때까지 궤적 유지
  const plateMarkRef = useRef(null);    // 화면 표시용 원판 고리(원본 좌표)
  const calibDrawRef = useRef([]);      // 거리 보정 점(원본 좌표) — 캔버스에 점·선으로 보여 준다
  const [calMsg, setCalMsg] = useState('');
  const [noticeOpen, setNoticeOpen] = useState(false); // 폰: 상단 안내 한 줄 → 눌러서 펼침
  const resetTrail = () => { trailStateRef.current = { skipped: 0 }; trailGateRef.current = []; repTrailRef.current.reset(); euroRef.current.reset(); trailRef.current = []; };
  const trailStateRef = useRef({ skipped: 0 });   // 손목 튐 걸러내는 게이트(pushTrailPoint)
  const trailGateRef = useRef([]);
  // 촬영 위치는 고르지 않고 자동 인식한다(5프레임 연속 같을 때만 바뀜). 저장 기록에도 인식값이 들어간다.
  const [viewText, setViewText] = useState('');
  const cameraViewRef = useRef(null);
  const viewVoteRef = useRef({ key: null, n: 0 });
  const viewWantRef = useRef('any');
  const olySamplesRef = useRef([]);   // 스내치·클린&저크 구간/각도 분석용 프레임 샘플
  const olySideRef = useRef(null);
  const olyAspectRef = useRef(1);
  const trailOnRef = useRef(true);
  const [trailOn, setTrailOn] = useState(true);
  // [2026-12-12 녹화 fps] 녹화 중에는 포즈 인식 사이에 쉬는 틈을 두어 합성 캔버스가 카메라 프레임마다 그려지게 한다.
  const poseGapRef = useRef(0);
  const recFpsMeterRef = useRef(createFpsMeter());
  const [recFps, setRecFps] = useState(null);
  const phRef = useRef(null);
  const phSamplesRef = useRef([]);
  const phAllRef = useRef([]);     // 선 키 비율용 장기 버퍼(스쿼트·데드리프트에서 앉은 값이 스케일을 키우지 않게 상위 분위수 사용)
  const referenceScaleRef = useRef(null);
  const phHistoryRef = useRef([]); // 최근 N프레임 원시값 — 실시간 스케일용 중앙값 평활(단일 프레임 튐 방지)
  const frameStatsRef = useRef({ total: 0, lost: 0, plate: 0 });
  const recordingRef = useRef(false);
  const framingRef = useRef({ level: 'bad', message: '' });
  const consumedAutoStartRef = useRef(0);
  const camOpenedOnceRef = useRef(false); // 최초 카메라 오픈 여부(첫 진입 로더용)
  const exerciseTypeRef = useRef(exerciseType); // [2026-11-23] 벤치는 상체 기준 인식(framingGuide upperOnly)
  exerciseTypeRef.current = exerciseType;
  useEffect(() => { phAllRef.current = []; phHistoryRef.current = []; }, [exerciseType]);
  const roiRef = useRef({ x: 0.06, y: 0.42, w: 0.30, h: 0.40 });
  const calibrationPointsRef = useRef([]);
  const countdownTimerRef = useRef(null);
  const maxRecordTimerRef = useRef(null);

  // ── 녹화(MediaRecorder) — 영상 위 궤적선 + 데이터HUD 번인. 영상은 트레이너 폰 저장.
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recordCanvasRef = useRef(null);
  const composeRafRef = useRef(null);
  const recordStreamRef = useRef(null);
  const recordStartRef = useRef(0);
  const liveHudRef = useRef({ romCm: null, meanVelocity: null });
  const [liveReps, setLiveReps] = useState(0);
  const [liveHud, setLiveHud] = useState(null); // 실시간 렙 속도/저하 HUD
  const videoBlobRef = useRef(null);
  const [videoBlob, setVideoBlob] = useState(null);

  const [recording, setRecording] = useState(false);
  const [aspect, setAspect] = useState(DEFAULT_ASPECT); // 인스타 비율(3:4 기본 / 1:1)
  const aspectRef = useRef(DEFAULT_ASPECT);
  const [countdown, setCountdown] = useState(null);
  useEffect(() => { aspectRef.current = aspect; }, [aspect]);
  const [result, setResult] = useState(null);
  const [heightCm, setHeightCm] = useState(resolveBodyMetrics(member).height || '');
  const [plate, setPlate] = useState({ barKg: 20, sidePlates: [] });
  const [dialWeight, setDialWeight] = useState(20);
  const [weightSource, setWeightSource] = useState('dial');
  const [detected, setDetected] = useState([]);
  const [framing, setFraming] = useState({ level: 'bad', message: '카메라 준비 중…' });
  const [, setExposureLock] = useState(false);
  const [referenceLengthCm, setReferenceLengthCm] = useState(CALIBRATION_PRESETS[0].lengthCm);
  const [referenceScale, setReferenceScale] = useState(null);
  referenceScaleRef.current = referenceScale;
  const [calibrating, setCalibrating] = useState(false);
  const [calibrationPointCount, setCalibrationPointCount] = useState(0);
  const [rotationDeg] = useCameraRotation();

  const handleResult = useCallback((rawLms, ts, _video) => {
    // [2026-12-02 밤] 원판 원형 추적(매 프레임, 축소 흑백 1장). 예전 "색 원판 덩어리 자동 지정"은 랙에 세워 둔
    //  노랑·초록 원판(안 움직임)을 골라 거리 기준·궤적이 틀어졌고, 원본 해상도 색 추적으로 처리가 7~8fps까지 떨어졌다.
    //  원판 중심 = 바 위치, 원판 지름 450mm = 거리 기준. 움직이는 원판만 바벨 원판으로 확정(잠금)한다.
    const tr = plateTrRef.current;
    let plate = null;
    let gf = null;
    if (_video) {
      gf = grabGrayFrame(_video, grayRef.current, PLATE_FRAME_PX);
      if (gf) {
        // [2026-12-03] 사람 기준: 손목 근처·사람 키에 맞는 크기·정중앙 슬리브가 있는 원만 원판(머리·몸통 곡선·배경 원 제외)
        plate = tr.update(gf.gray, gf.w, gf.h, ts, plateHintFromPose(rawLms, gf.w, gf.h));
      }
    }
    plateMarkRef.current = plate && gf
      ? { x: plate.x, y: plate.y, rx: plate.r / gf.w, ry: plate.r / gf.h, locked: plate.locked, lost: plate.lost }
      : null;
    const ps = plate?.locked ? 'locked' : plate ? 'candidate' : 'search';
    if (ps !== plateStateRef.current) { plateStateRef.current = ps; setPlateState(ps); }
    // 거리 기준: 확정된 원판 지름(최근 중앙값) = 450mm. 사용자가 두 점으로 직접 보정했으면 그쪽을 쓴다.
    // (키 환산과는 비교하지 않는다 — 원판은 카메라에 가깝고 몸통은 더 멀어 원래 30~40% 차이가 난다)
    if (plate?.locked && !plate.lost && gf && ts - plateScaleTsRef.current > 500) {
      plateScaleTsRef.current = ts;
      const swapped = rotationDeg === 90 || rotationDeg === 270;
      const ratioRot = (2 * plate.r) / (swapped ? gf.w : gf.h);
      const cur = referenceScaleRef.current;
      if (!cur || cur.auto) {
        const ref = autoReferenceFromPlate(ratioRot, { tag: 'track' });
        if (ref && (!cur || Math.abs(cur.cmPerRatio - ref.cmPerRatio) / cur.cmPerRatio > 0.02)) {
          referenceScaleRef.current = ref;
          setReferenceScale(ref);
          setCalMsg('');
        }
      }
    }
    const canvas = canvasRef.current;
    // [2026-12-09] 캔버스 크기를 영상 크기에 맞춘다 — video 와 canvas 가 같은 object-contain 이라 내부 크기가 다르면
    //   스켈레톤·원판 고리가 찌그러져 어긋난다(loadedmetadata 는 <video> 가 마운트되기 전에 등록돼 한 번도 안 불렸음).
    if (canvas && _video?.videoWidth && (canvas.width !== _video.videoWidth || canvas.height !== _video.videoHeight)) { canvas.width = _video.videoWidth; canvas.height = _video.videoHeight; }
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (trailOnRef.current && recordingRef.current) {
        drawSolidBarTrail(ctx, trailRef.current, canvas.width, canvas.height, { minWidthDivisor: canvas.width / 6 });
      }
      drawLiveSkeleton(ctx, canvas.width, canvas.height, rawLms);   // [2026-12-03] 사람 인식 확인용(화면만, 녹화 영상에는 안 남김)
      drawVbtOverlays(ctx, canvas.width, canvas.height, plateMarkRef.current, calibDrawRef.current, referenceLengthCm);
    }

    // [2026-08-02] 카메라 원본이 회전된 채로 들어오는 기종(키오스크) 보정 —
    // 바 속도(VBT의 핵심 지표)는 "수직" 변위 기반이라 회전 보정 없이는
    // 완전히 다른 축을 재게 된다. 이 화면은 라이브 스켈레톤 오버레이가
    // 없어(위 주석 참고) raw/보정 분리 없이 여기서 한 번만 보정하면 된다.
    const lms = rotateLandmarksNormalized(rawLms, rotationDeg);

    // 벤치(누운 자세)는 세로 차이가 아니라 코~발목 직선거리로 키 환산(수직이동 과대 방지).
    const ph = exerciseTypeRef.current === 'bench_press'
      ? (bodyLengthRatio(lms, getFrameAspect()) || personHeightRatio(lms))
      : personHeightRatio(lms);
    if (ph) {
      // 원시값을 그대로 스케일에 쓰면, 코·발목 랜드마크가 한 프레임만 튀어도
      // (정면 오버헤드 동작에서 바가 머리 근처를 지날 때 흔함) cmPerRatio가
      // 순간적으로 폭증해 ROM/속도가 비정상적으로 커 보이는 문제가 있었다.
      // 최근 프레임들의 중앙값을 실시간 스케일 기준으로 써서 단일 프레임 튐을 흡수한다.
      const hist = phHistoryRef.current;
      hist.push(ph);
      if (hist.length > 15) hist.shift();
      const sorted = [...hist].sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      const all = phAllRef.current;
      all.push(ph);
      if (all.length > 900) all.shift();
      // 벤치(누움)는 길이가 일정하니 중앙값, 그 외는 선 자세(상위 분위수) 기준
      phRef.current = exerciseTypeRef.current === 'bench_press' ? med : (uprightHeightRatio(all) || med);
      if (recordingRef.current) phSamplesRef.current.push(ph);
    }

    const fr = assessFraming(lms, { want: viewWantRef.current, minDistanceMm: MIN_CAMERA_DISTANCE_MM.vbt, upperOnly: exerciseTypeRef.current === 'bench_press' });
    if (fr.level !== framingRef.current.level || fr.message !== framingRef.current.message) {
      framingRef.current = fr;
      setFraming({ level: fr.level, message: fr.message });
    }
    {
      const dv = detectView(lms, _video?.videoWidth && _video?.videoHeight ? _video.videoWidth / _video.videoHeight : 1);
      const vote = viewVoteRef.current;
      if (dv && dv === vote.key) vote.n += 1; else { vote.key = dv; vote.n = 1; }
      if (vote.key && vote.n >= 5 && cameraViewRef.current !== vote.key) {
        cameraViewRef.current = vote.key;
        setViewText(viewStatusText(vote.key));
      }
    }

    // 바 위치: 원판이 확정돼 이번 프레임에 잡혔으면 원판 중심, 아니면 양 손목 중점(전신이 보일 때만 —
    // [렙 카운트 과민반응 2026-08-19] 세트 뒤 일어나 카메라를 볼 때 손목만 남아 가짜 렙이 잡히던 문제).
    const rawBar = barbellPoint(rawLms);
    const usePlate = !!plate && plate.locked && !plate.lost;
    const toMeasure = (p) => rotateLandmarksNormalized([{ x: p.x, y: p.y }], rotationDeg)[0];
    const wristBar = fr.fullBody ? barbellPoint(lms) : null;
    if (!recordingRef.current) return;

    // 한 세트 안에서는 출처를 섞지 않는다(createBarSourceSelector): 원판 확정 시 녹화 시작부터의 원판 기록으로 다시 계산.
    const step = barSelRef.current.step(ts, {
      plateLocked: tr.isLocked(),
      plateBar: usePlate ? toMeasure(plate) : null,
      plateRaw: usePlate ? { x: plate.x, y: plate.y } : null,
      plateHistory: (since) => tr.history(since),
      toMeasure,
      hasCandidates: tr.hasCandidates(),
      wristBar,
      wristRaw: wristBar ? rawBar : null,
      keepPlate: fusedRef.current.confirmedReps() > 0, // 원판으로 렙을 센 뒤에는 손목으로 되돌아가 숫자가 줄거나 가짜 렙이 붙지 않게
    });
    if (step.waiting) return;                 // 아직 출처 결정 전(원판 확정 대기) — 모아 뒀다가 결정되면 한꺼번에 넣는다
    frameStatsRef.current.total += 1;
    if (step.lost) { frameStatsRef.current.lost += 1; return; }
    if (usePlate) frameStatsRef.current.plate += 1;
    if (step.reset) {
      fusedRef.current.reset();
      resetTrail();
    }
    const H = Number(heightCm) || null;
    // referenceScaleRef: 이번 프레임에 원판 기준이 막 잡혔어도 바로 쓴다(state 는 다음 렌더에 바뀜 → 첫 렙 카드가 키 환산으로 굳는 것 방지)
    const scale = resolveDistanceScale({ referenceScale: referenceScaleRef.current, personHeightRatio: phRef.current, heightCm: H, heightFraction: NOSE_ANKLE_FRACTION });
    const lastTs = step.points.length ? step.points[step.points.length - 1].ts : ts;
    // [2026-12-12] 종목별 렙 보호 규칙(랙에서 빼는 동작·쉬는 중 몸 흔들림·세트 뒤 걸어 나감을 렙으로 세지 않음) + 거리 스케일
    fusedRef.current.configure({ cmPerRatio: scale.cmPerRatio, ...repGuardFor(exerciseTypeRef.current) });
    step.points.forEach(({ bar, ts, raw }) => {
      fusedRef.current.push(bar, ts);
      // 표시용 궤적: 다시 계산(재생)할 때는 마지막 1.2초만 그린다
      // [2026-12-12] 처리 fps 가 낮아도 빠른 정상 동작이 '튐'으로 걸러지지 않게 이동 허용량을 경과시간에 비례시키고(maxSpeed),
      //  순간이동·긴 공백 뒤에는 선을 이어 그리지 않고 끊는다(brk). 한 동작(렙)이 끝날 때만 새 궤적을 시작하도록 확정 렙 수를 넘긴다.
      if (raw && lastTs - ts <= 1200 && pushTrailPoint(trailGateRef.current, trailStateRef.current, raw, ts, { keepMs: 1000, maxSpeed: TRAIL_MAX_SPEED, gapMs: TRAIL_GAP_MS })) {
        if (trailStateRef.current.broke) euroRef.current.reset();
        const sm = euroRef.current.filter(raw, ts);
        if (sm) trailRef.current = repTrailRef.current.push(trailStateRef.current.broke ? { ...sm, brk: true } : sm, ts, fusedRef.current.confirmedReps());
      }
    });
    const bar = step.points.length ? step.points[step.points.length - 1].bar : null;
    if (bar && isOlyType(exerciseTypeRef.current)) {
      // [구간·각도 2026-11-24] 회전 보정된 좌표(lms)로 한쪽 관절을 샘플링한다.
      const vw = _video?.videoWidth, vh = _video?.videoHeight;
      const swapped = rotationDeg === 90 || rotationDeg === 270;
      const aspect = vw && vh ? (swapped ? vh / vw : vw / vh) : 1;
      olyAspectRef.current = aspect;
      if (!olySideRef.current) olySideRef.current = betterSide(lms);
      const j = pickSideJoints(lms, olySideRef.current);
      if (j) olySamplesRef.current.push({ ts, bar: { x: bar.x, y: bar.y }, j, frontal: frontalRatio(lms, aspect) });
    }
    // 실시간 렙 카운트 + 렙 속도/저하 — 엔진이 프레임마다 갱신.
    const lv = fusedRef.current.live(scale.cmPerRatio);
    setLiveReps(prev => { if (lv.reps > prev) beepRep(); return prev !== lv.reps ? lv.reps : prev; });
    setLiveHud(prev => {
      if (prev && prev.reps === lv.reps && prev.lastRepVelocity === lv.lastRepVelocity
        && prev.velocityLossPct === lv.velocityLossPct && prev.phase === lv.phase) return prev;
      return lv;
    });
    liveHudRef.current = {
      romCm: lv.romCm,
      meanVelocity: lv.lastRepVelocity ?? lv.bestRepVelocity ?? null,
      repList: lv.repList || null,
    };
  }, [heightCm, referenceScale, rotationDeg, referenceLengthCm]);

  const { videoRef, start, stop, status, error, lockCapture, unlockCapture, fps } = usePoseEngine({ onResult: handleResult, preferFps: 60, maxPoses: 1, modelTier: BARBELL_MODEL_TIER, light: true, minGapRef: poseGapRef });
  const fpsInfoRef = useRef(fps);
  fpsInfoRef.current = fps;
  // 녹화 중에만 인식 간격 확보 + 실제로 녹화 캔버스가 초당 몇 번 그려지는지 1초마다 읽어 화면에 보여 준다(60fps 적용 여부 확인용)
  useEffect(() => {
    poseGapRef.current = recording ? RECORD_POSE_GAP_MS : 0;
    if (!recording) { setRecFps(null); return undefined; }
    recFpsMeterRef.current.reset();
    const id = setInterval(() => setRecFps(recFpsMeterRef.current.fps()), 1000);
    return () => clearInterval(id);
  }, [recording]);
  // 거리 환산 신뢰도 — 1초마다 갱신(키·기준물·선 자세 표본 기준)
  const [liveConf, setLiveConf] = useState(null);
  useEffect(() => {
    const id = setInterval(() => {
      const H = Number(heightCm) || null;
      const all = phAllRef.current;
      const ph = exerciseType === 'bench_press' ? phRef.current : (uprightHeightRatio(all) || phRef.current);
      const scale = resolveDistanceScale({ referenceScale, personHeightRatio: ph, heightCm: H, heightFraction: NOSE_ANKLE_FRACTION });
      const c = scaleConfidence({ scale, referenceScale, bodyScale: bodyHeightScale(ph, H, NOSE_ANKLE_FRACTION), ratioSamples: all });
      setLiveConf((prev) => (prev && prev.pct === c.pct && prev.note === c.note ? prev : c));
    }, 1000);
    return () => clearInterval(id);
  }, [heightCm, referenceScale, exerciseType]);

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
    fusedRef.current.reset();
    resetTrail();
    olySamplesRef.current = [];
    olySideRef.current = null;
    calibrationPointsRef.current = [];
    calibDrawRef.current = [];
    setCalibrationPointCount(0);
    setCalibrating(false);
    setCalMsg('');
    setVideoBlob(null); videoBlobRef.current = null;
    camOpenedOnceRef.current = true;
    plateTrRef.current.reset();
    plateStateRef.current = 'search'; setPlateState('search');
    start();
  }, [start]);
  const closeCam = () => {
    clearCountdown(); clearMaxRecordTimer(); unlockCapture(); setExposureLock(false);
    stop(); recordingRef.current = false; setRecording(false); stopCompose();
    if (embedded) onBack?.(); // 허브 내부에선 준비 화면 대신 상위 메뉴로 복귀
  };

  const stopCompose = () => {
    if (composeRafRef.current) { cancelAnimationFrame(composeRafRef.current); composeRafRef.current = null; }
    if (recordStreamRef.current) { recordStreamRef.current.getTracks().forEach(t => t.stop()); recordStreamRef.current = null; }
  };

  const createRecordedStream = () => {
    const video = videoRef.current;
    const size = outputSize(aspectRef.current, true); // 인스타 비율 통일(3:4 / 1:1)
    const canvas = recordCanvasRef.current || document.createElement('canvas');
    canvas.width = size.width; canvas.height = size.height;
    recordCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    const frameGate = createFrameGate(MEASURE_RECORD_FPS); // [2026-12-11] 60fps 고정(120Hz 화면에서도 초당 60장)
    const draw = () => {
      // [2026-12-11] 녹화 60fps 고정 — 120Hz 화면에서도 초당 60장만 그려 원판 추적·포즈 인식이 밀리지 않게 한다
      if (!frameGate(performance.now())) { composeRafRef.current = requestAnimationFrame(draw); return; }
      if (recordingRef.current) recFpsMeterRef.current.tick(performance.now());
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawVideoCover(ctx, video, canvas.width, canvas.height, rotationDeg); // 검은 여백 없이 중앙 크롭(+회전 보정)
      if (trailOnRef.current && recordingRef.current && trailRef.current.length > 1) {
        const mapped = coverMapPath(trailRef.current, video, canvas.width, canvas.height, rotationDeg);
        drawSolidBarTrail(ctx, mapped, canvas.width, canvas.height, { minWidthDivisor: 110 });
      }
      const elapsedSec = recordingRef.current ? (performance.now() - recordStartRef.current) / 1000 : null;
      const mv = liveHudRef.current.meanVelocity;
      drawLiftingDataHud(ctx, canvas.width, canvas.height, {
        title: 'VBT',
        romCm: liveHudRef.current.romCm,
        meanVelocity: mv,
        repList: liveHudRef.current.repList,
        elapsedSec,
        recording: recordingRef.current,
        // [2026-12-02] 가운데(바 궤적)를 비우고 게이지는 우상단 작게, 숫자 기준은 한 줄로 영상에 함께 남긴다
        gaugePlacement: 'corner',
        zone: Number.isFinite(mv) ? velocityZone(mv) : null,
        legend: VBT_LEGEND,
      });
      composeRafRef.current = requestAnimationFrame(draw);
    };
    if (composeRafRef.current) cancelAnimationFrame(composeRafRef.current);
    draw();
    const canvasStream = canvas.captureStream ? canvas.captureStream(MEASURE_RECORD_FPS) : null;
    if (!canvasStream) return null;
    recordStreamRef.current = canvasStream;
    return canvasStream;
  };

  // [2026-09-22] handleSaveVideo(영상만 폰에 저장) 제거 — LiftingResultSheet.jsx
  // 참고. 영상은 저장 버튼을 누르면 리포트에 자동 포함된다.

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
  }, [applyPlateWeight, plate, videoRef]);

  useEffect(() => {
    if (!autoStartSignal || consumedAutoStartRef.current === autoStartSignal) return;
    consumedAutoStartRef.current = autoStartSignal;
    if (status === 'idle') startCam();
  }, [autoStartSignal, startCam, status]);

  const addCalibrationPoint = useCallback((point) => {
    // 이미 두 점이 있으면(보정 완료 뒤 다시 누름) 새로 시작한다.
    const prevPts = calibrationPointsRef.current.length >= 2 ? [] : calibrationPointsRef.current;
    const next = [...prevPts, point].slice(-2);
    calibrationPointsRef.current = next;
    calibDrawRef.current = next;
    setCalibrationPointCount(next.length);
    setCalMsg('');
    if (next.length < 2) return;

    // 두 점은 카메라 원본 좌표 → 속도·ROM 계산과 같은 (회전 보정된) 프레임으로 맞추고,
    // 가로 거리는 프레임 가로/세로비를 곱해 "화면 높이 = 1" 단위로 맞춘다(안 하면 가로 지름이 실제보다 크게 잡힘).
    const v = videoRef.current;
    const swapped = rotationDeg === 90 || rotationDeg === 270;
    const aspect = v?.videoWidth && v?.videoHeight ? (swapped ? v.videoHeight / v.videoWidth : v.videoWidth / v.videoHeight) : 1;
    const rp = rotateLandmarksNormalized(next, rotationDeg);
    const scale = buildReferenceScale(rp, referenceLengthCm, aspect);
    if (!scale) {
      setCalMsg('두 점이 너무 가깝거나 길이가 이상합니다. 원판 지름 양 끝을 눌러 주세요.');
      calibrationPointsRef.current = [];
      calibDrawRef.current = [];
      setCalibrationPointCount(0);
      return;
    }
    setReferenceScale(scale);
    setCalibrating(false);
    setCalMsg(`보정 완료 · ${referenceLengthCm}cm = 화면 높이의 ${Math.round(scale.referenceRatio * 100)}%`);
  }, [referenceLengthCm, rotationDeg, videoRef]);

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
    // 거리 보정 중이 아니면: 누른 곳의 원판으로 고정(자동 확정이 안 될 때) — 그 원판 테두리를 찾아 바로 잠근다.
    const gf = grayRef.current;
    if (!gf?.gray) return;
    const hit = pickPlateAt(gf.gray, gf.w, gf.h, nx * gf.w, ny * gf.h, plateTrRef.current.radiusRange());
    if (hit && plateTrRef.current.forceLock(hit)) {
      euroRef.current.reset();
      setCalMsg('누른 원판으로 고정했습니다');
    } else {
      setCalMsg('누른 곳에서 원판 테두리를 못 찾았습니다 — 원판 전체가 보이게 하고 원판 가운데를 눌러 주세요');
    }
  };

  // 세트 종료 시 융합 궤적·교차검증·COG 이격을 한 번에 계산하는 공통 헬퍼(LiftingMeasure와 동일 패턴).
  const computeResult = useCallback(() => {
    const fs = frameStatsRef.current;
    const lostRatio = fs.total ? fs.lost / fs.total : 1;
    const H = Number(heightCm) || null;
    const phs = phSamplesRef.current.filter(Boolean).sort((a, b) => a - b);
    const phMed = exerciseType === 'bench_press'
      ? (phs.length ? phs[Math.floor(phs.length / 2)] : phRef.current)
      : (uprightHeightRatio([...phAllRef.current, ...phs]) || phRef.current);
    const scale = resolveDistanceScale({ referenceScale, personHeightRatio: phMed, heightCm: H, heightFraction: NOSE_ANKLE_FRACTION });
    const bodyScale = bodyHeightScale(phMed, H, NOSE_ANKLE_FRACTION);
    const conf = scaleConfidence({ scale, referenceScale, bodyScale, ratioSamples: phAllRef.current });
    const sum = fusedRef.current.summary({ cmPerRatio: scale.cmPerRatio, source: 'live' });
    if (!sum || sum.valid === false) return null; // 정직성: 부족하면 결과를 내지 않음
    const cm = sum.romCm;
    if (!cm) return { error: 'no_height' };
    const distanceM = cm / 100;
    const timeSec = sum.durationSec;
    // 평균속도 = 렙 컨센트릭 평균(엔진) — 하강·정지 구간이 섞이지 않아 정확.
    const meanVelocity = sum.meanVelocity;
    if (!meanVelocity) return null;
    const repVelocity = sum.repVelocityCompat;
    const reps = sum.repCount;
    return {
      meanVelocity,
      zone: velocityZone(meanVelocity),
      distanceM: Math.round(distanceM * 1000) / 1000,
      timeSec: Math.round(timeSec * 100) / 100,
      romCm: cm,
      reps,
      repVelocity,
      velocityLoss: repVelocity.summary.velocityLossPct,
      peakVelocity: sum.peakVelocity,          // 실시간 평활 추정
      peakReason: sum.peakReason,
      barPath: sum.barPath,
      oly: isOlyType(exerciseType)
        ? analyzeOlyLift(olySamplesRef.current, { exerciseType, cmPerRatio: scale.cmPerRatio, aspect: olyAspectRef.current })
        : null,
      consistencyCvPct: sum.consistencyCvPct,
      calibration: serializeDistanceScale(scale),
      calibrationSource: scale.source,
      scaleConfidence: conf,
      isCalibrated: scale.isCalibrated,
      lostRatio,
      // [fps 확인 2026-12-02] 이 측정이 실제 몇 fps로 찍히고 처리됐는지, 바 위치를 어디서 얻었는지 기록
      captureFps: fpsInfoRef.current?.stream ?? null,
      processedFps: fpsInfoRef.current?.proc ?? null,
      barSourcePct: fs.total ? Math.round((fs.plate / fs.total) * 100) : 0,
      barSource: barSelRef.current.source(),   // 'plate'(원판 추적) | 'wrist'(손목 중점) | null
    };
  }, [heightCm, referenceScale, exerciseType]);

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
    if (res.error === 'no_height') { alert('키(cm)를 입력하고 전신이 보이게 측정하세요.'); return; }
    if (res.lostRatio > 0.4) {
      alert('바 위치 인식이 자주 끊겼습니다(인식 ' + Math.round((1 - res.lostRatio) * 100) + '%). 원판 전체(또는 전신·양팔)가 화면에 들어오게 다시 측정해 주세요.');
    }
    setResult(res);
    if (autoLimited) alert('최대 60초 녹화가 완료되었습니다.');
  };

  const toggleRecord = () => {
    if (countdown != null) return;
    if (!recording) {
      runStartCountdown(() => {
        resetCaptureSnapshots();   // [시작 사진 2026-12-03] 녹화 전 준비 장면(카메라가 랙을 보던 때 등)이 '시작' 사진이 되지 않게
        fusedRef.current.reset();
    resetTrail();
    olySamplesRef.current = [];
    olySideRef.current = null;
        phSamplesRef.current = [];
        phHistoryRef.current = [];
        frameStatsRef.current = { total: 0, lost: 0, plate: 0 };
        barSelRef.current.begin(performance.now());
        liveHudRef.current = { romCm: null, meanVelocity: null, repList: null };
        setLiveReps(0);
        setLiveHud(null);
        recordStartRef.current = performance.now();
        recordingRef.current = true;
        lockCapture().then(setExposureLock).catch(() => setExposureLock(false));
        setRecording(true);
        setResult(null);
        setVideoBlob(null); videoBlobRef.current = null;
        try {
          chunksRef.current = [];
          const stream = createRecordedStream();
          if (stream) {
            const mime = pickRecorderMime();
            const mr = new MediaRecorder(stream, measureRecorderOptions(mime, recordCanvasRef.current?.width, recordCanvasRef.current?.height));
            mediaRecorderRef.current = mr;
            mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
            mr.onstop = () => {
              stopCompose();
              const type = mr.mimeType || 'video/webm';
              const blob = tagMeasureVideo(new Blob(chunksRef.current, { type }), { id: 'lifting', test: 'vbt', sub: exerciseTypeRef.current });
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
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try { mediaRecorderRef.current.stop(); } catch (e) { stopCompose(); }
      } else {
        stopCompose();
      }
      const res = computeResult();
      if (!res) { alert('기록된 움직임이 부족합니다. 다시 측정하세요.'); return; }
      if (res.error === 'no_height') { alert('키(cm)를 입력·적용한 뒤, 사람 전신이 보이게 측정하세요.'); return; }
      if (res.lostRatio > 0.4) {
        alert('바 위치 인식이 자주 끊겼습니다(인식 ' + Math.round((1 - res.lostRatio) * 100) + '%). 원판 전체(또는 전신·양팔)가 화면에 들어오게 다시 측정해 주세요.');
      }
      setResult(res);
    }
  };

  // [자동 저장 2026-11-17] 결과가 나오면 한 번 자동 저장. 같은 결과는 버튼을 또 눌러도 중복 저장하지 않는다.
  const savedResultRef = useRef(null);
  const save = () => {
    if (!result) return;
    if (savedResultRef.current === result) return;
    savedResultRef.current = result;
    const weight = snapWeight(dialWeight) || totalWeight(plate.sidePlates, plate.barKg).total;
    onSave?.({
      type: 'vbt',
      exerciseType: exerciseType || null,
      cameraView: cameraViewRef.current,
      source: 'live',
      lostRatio: result.lostRatio ?? null,
      distance: result.distanceM,
      time: result.timeSec,
      romCm: result.romCm ?? null,
      meanVelocity: result.meanVelocity,
      peakVelocity: result.peakVelocity ?? null,   // 실시간 평활 추정(sg_ok일 때만)
      peakReason: result.peakReason ?? null,
      barPath: result.barPath ?? null,
      oly: result.oly ?? null,
      consistencyCvPct: result.consistencyCvPct ?? null,
      reps: result.reps ?? null,
      repVelocity: result.repVelocity ?? null,
      velocityLoss: result.velocityLoss ?? null,
      zone: result.zone?.label,
      heightCm: Number(heightCm) || null,
      isCalibrated: result.isCalibrated === true,
      calibration: result.calibration ?? null,
      calibrationSource: result.calibrationSource ?? result.calibration?.source ?? null,
      scaleConfidence: result.scaleConfidence ?? null,
      weight: weight || null,
      barKg: plate.barKg,
      sidePlates: plate.sidePlates,
      weightSource,
      captureFps: result.captureFps ?? null,
      processedFps: result.processedFps ?? null,
      barSourcePct: result.barSourcePct ?? null,
      barSource: result.barSource ?? null,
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

  // ───────── 풀스크린 카메라(측정 중) ─────────
  if (status !== 'idle') {
    const topBar = (
      <>

        {/* [폰 시인성 2026-12-02] 안내는 한 줄로 줄이고, 누르면 펼친다. 위치가 좋으면 짧게 "✓ 위치 좋음"만 보인다. */}
        {!(recording && framing.level === 'good') && (
          <button type="button" onClick={() => setNoticeOpen(v => !v)}
            className={`pointer-events-auto max-w-[62vw] sm:max-w-none rounded-full px-3 py-1 text-[11px] font-bold text-right ${noticeOpen ? 'whitespace-normal' : 'truncate'} ${framing.level === 'good' ? 'bg-emerald-500/85 text-slate-950' : framing.level === 'warn' ? 'bg-amber-500/85 text-slate-950' : 'bg-red-500/85 text-white'}`}>
            {framing.level === 'good' ? '✓ ' : '⚠ '}
            {framing.level === 'good' && !noticeOpen ? '위치 좋음' : framing.message}
            {viewText && (noticeOpen || framing.level !== 'good') ? <span className="hidden sm:inline">{` · ${viewText}`}</span> : null}
            {noticeOpen && viewText ? <span className="sm:hidden">{` · ${viewText}`}</span> : null}
          </button>
        )}
        {!heightCm && (
          <span className="rounded-full px-2.5 py-1 text-[10px] font-bold bg-amber-500/85 text-slate-950">
            키 미입력 — 속도 계산엔 키 필요
          </span>
        )}
        {/* 원판 추적 상태 — 화면 고리: 흰 점선=후보, 초록=바벨 원판 확정(추적 중) */}
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${plateState === 'locked' ? 'bg-emerald-500/85 text-slate-950' : plateState === 'candidate' ? 'bg-amber-400/90 text-slate-950' : 'bg-slate-700/90 text-white'}`}>
          {plateState === 'locked' ? '원판 추적 중 ✓ (초록 고리)'
            : plateState === 'candidate' ? '원판 찾음 — 바를 한 번 내렸다 올리면 자동 확정'
            : '원판 찾는 중… 원판 전체가 보이게 (안 잡히면 원판을 눌러 지정)'}
        </span>
        {/* 거리 기준 + 신뢰도(한 줄) */}
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${calibrating || calMsg ? 'bg-cyan-400/90 text-slate-950' : !liveConf ? 'bg-slate-700/90 text-white' : liveConf.level === 'high' ? 'bg-emerald-500/85 text-slate-950' : liveConf.level === 'mid' ? 'bg-amber-400/90 text-slate-950' : 'bg-rose-500/85 text-white'}`}
          title={liveConf?.note || ''}>
          {calibrating ? `거리 보정 ${calibrationPointCount}/2 — 원판 지름 양끝(${referenceLengthCm}cm${referenceLengthCm === 45 ? '=450mm 원판' : ''})`
            : calMsg || `거리: ${referenceScale ? (referenceScale.auto ? '원판 450mm 자동' : `기준물 ${referenceLengthCm}cm`) : '키 환산'}${liveConf ? ` · 신뢰도 ${liveConf.pct}%` : ''}`}
        </span>
        {fps && (fps.stream || fps.proc) ? (
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${fpsLevel(fps.stream, fps.proc) === 'good' ? 'bg-emerald-500/85 text-slate-950' : fpsLevel(fps.stream, fps.proc) === 'warn' ? 'bg-amber-500/85 text-slate-950' : 'bg-red-500/85 text-white'}`}>
            📷 카메라 {fps.stream ?? '?'}fps · 처리 {fps.proc ?? '…'}fps{recording ? ` · 녹화 ${recFps ?? '…'}fps` : ''}
          </span>
        ) : null}
        {recording && Number(liveHud?.romCm) > 100 && (
          <span className="rounded-full px-2.5 py-1 text-[10px] font-bold bg-red-500/85 text-white">
            ⚠ ROM {liveHud.romCm}cm — 거리 환산 이상, 거리 보정 확인
          </span>
        )}
        {/* 인스타 비율 토글(3:4 / 1:1) — 녹화 중엔 잠금 */}
        <div className="pointer-events-auto flex gap-0.5 rounded-full bg-black/55 backdrop-blur p-0.5 border border-white/10">
          {['3/4', '1/1'].map((r) => (
            <button key={r} onClick={() => !recording && setAspect(r)} disabled={recording}
              className={`rounded-full px-2 py-0.5 text-[10px] font-black transition-colors disabled:opacity-50 ${aspect === r ? 'bg-amber-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'}`}>
              {aspectLabel(r)}
            </button>
          ))}
        </div>
      </>
    );

    const controls = (
      <div className="flex items-center gap-2">
        <button onClick={toggleRecord}
          disabled={countdown != null}
          className={`px-6 h-14 rounded-2xl text-base font-black active:scale-95 shadow-xl disabled:opacity-60 transition-transform ${
            recording ? 'bg-gradient-to-r from-rose-500 to-red-500 text-white shadow-red-500/30'
            : 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-amber-500/30'}`}>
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
        {plateState !== 'locked' && !recording && (
          <div className="h-14 px-2 rounded-2xl text-[10px] font-bold leading-tight text-white/90 bg-white/[0.08] border border-white/15 backdrop-blur flex items-center text-center">
            안 잡히면<br />원판을 눌러 지정
          </div>
        )}
        {plateState === 'locked' && !recording && (
          <button
            onClick={() => { plateTrRef.current.reset(); euroRef.current.reset(); plateMarkRef.current = null; plateStateRef.current = 'search'; setPlateState('search'); setCalMsg(''); }}
            className="h-14 px-3 rounded-2xl text-[11px] font-black active:scale-95 backdrop-blur bg-amber-400 text-slate-950">
            🎯<span className="block text-[9px] mt-0.5">원판 다시 찾기</span>
          </button>
        )}
        <button
          onClick={() => { trailOnRef.current = !trailOnRef.current; setTrailOn(trailOnRef.current); }}
          className={`h-14 px-3 rounded-2xl text-[11px] font-black active:scale-95 backdrop-blur ${trailOn ? 'bg-cyan-400 text-slate-950' : 'bg-white/[0.08] border border-white/15 text-white'}`}>
          ✨<span className="block text-[9px] mt-0.5">{trailOn ? '궤적 켜짐' : '궤적 꺼짐'}</span>
        </button>
      </div>
    );

    return (
      <CameraStage
        videoRef={videoRef} canvasRef={canvasRef} status={status} error={error}
        onTapVideo={onTapVideo} onClose={closeCam} topBar={topBar} controls={controls}
        recording={recording} tappable={countdown == null}
        countdown={countdown}
        topOffset={topOffset}
        aspectFrame={aspect}
      >
        {/* 렙별 기록 카드 — RSI 점프별 HUD 처럼 렙마다 속도가 카드로 남는다.
            (m/s 평균속도 + ROM/저하율. 최신 렙은 시안 강조.) */}
        {recording && liveHud?.repList?.length > 0 && (
          <div className="mx-auto max-w-sm w-full overflow-x-auto pointer-events-none">
            <div className="flex gap-1.5 justify-end min-w-max px-1">
              {liveHud.repList.map((r, i) => {
                const latest = i === liveHud.repList.length - 1;
                return (
                  <div key={r.repNo}
                    className={`min-w-[54px] rounded-lg px-2 py-1.5 text-center backdrop-blur ${
                      latest ? 'bg-cyan-400/90 text-slate-950 shadow-lg shadow-cyan-400/30'
                             : 'bg-white/10 text-white border border-white/10'}`}>
                    <p className={`text-[10px] font-bold ${latest ? 'text-slate-900/70' : 'text-white/45'}`}>#{r.repNo}</p>
                    <p className="truncate font-mono text-base font-black leading-none">{r.meanVelocity ?? '–'}<span className="text-[9px] font-bold opacity-60"> m/s</span></p>
                    <p className={`truncate text-[10px] font-bold ${latest ? 'text-slate-900/70' : 'text-white/45'}`}>
                      {r.lossPct != null && r.lossPct > 0 ? `-${r.lossPct}%` : (r.romCm != null ? `${r.romCm}cm` : '–')}
                    </p>
                  </div>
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
            sub={Number.isFinite(liveHud?.lastRepVelocity) ? velocityZone(liveHud.lastRepVelocity)?.label : null}
            subColor={ZONE_HEX[velocityZone(liveHud?.lastRepVelocity ?? NaN)?.color]}
            note="평균속도 = 올리는 구간 평균 · LOSS = 이 세트 최고 렙 대비 저하(10%↑ 주의 · 20%↑ 세트 종료 권장) · ROM = 바 이동폭"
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
              <span>기준 길이(원판 지름 450mm = 45cm, 전 원판 동일)</span>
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
            mode="vbt" exerciseType={exerciseType} result={result} zone={result.zone}
            onSave={onSave ? save : null}
          />
        )}
      </CameraStage>
    );
  }

  // ───────── 카메라 자동 진입(허브 내부): 준비 화면을 거치지 않는다 ─────────
  //  autoStart effect 가 마운트 직후 카메라를 켠다. 최초 오픈 전까지만 로더를
  //  보여 깜빡임을 없앤다(닫은 뒤 idle 상태에서 로더에 갇히지 않도록).
  if (embedded && !camOpenedOnceRef.current) {
    return (
      <div className="fixed inset-0 z-[70] bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-3">
        <div className="w-10 h-10 rounded-full border-2 border-amber-400/40 border-t-amber-400 animate-spin" />
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">카메라를 켜는 중…</p>
      </div>
    );
  }

  // ───────── 준비 화면(카메라 꺼짐) · 독립 실행 시에만 ─────────
  return (
    <div className={`space-y-4 ${embedded ? 'pt-44 px-3 max-w-md mx-auto overflow-y-auto pb-8' : ''}`} style={embedded ? { height: '100dvh' } : undefined}>
      {!embedded && (
        <div className="flex items-center justify-between">
          <button onClick={onBack} className="measure-back">← 메뉴</button>
          <h2 className="measure-title">VBT · {exerciseType ? exerciseLabelLocal(exerciseType) : '속도기반'}</h2>
          <span className="w-12" />
        </div>
      )}

      {!embedded && (
        <HeightField value={heightCm} onChange={setHeightCm} member={member}
          hint="거리·속도 환산에 사용" />
      )}

      <FramingIntro preset={FRAMING_PRESETS.vbt} onStart={startCam} startLabel="📷 카메라 시작 (전체화면)" />

      <details className="rounded-xl bg-white dark:bg-slate-900/60 border border-slate-300 dark:border-slate-700">
        <summary className="cursor-pointer px-4 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 select-none">
          원판 무게 설정 (기록용) · 선택
        </summary>
        <div className="px-3 pb-3">
          <PlateWeightInput value={plate} onChange={next => applyPlateWeight(next, 'plate-manual')} getVideo={null} />
        </div>
      </details>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        ※ 카메라를 켜면 전체 화면으로 전환됩니다. 옆에서 촬영해야 바벨 수직 속도가 정확히 잡히며,
        한 번에 1렙만 측정하면 속도가 더 정확합니다. 카메라 한 대 추정이라 전용 엔코더보다
        정밀하진 않으며 평균속도 추세 파악용으로 적합합니다.
      </p>
    </div>
  );
}
