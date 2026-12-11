// ai-measure/menus/RomMeasure.jsx
// ════════════════════════════════════════════════════════════════════════
//  ROM(관절 가동범위) 측정 — 자세·점프·보행 모듈과 동일한 UI/UX 언어를 따른다.
//   1) 설정 화면: 관절(고/슬/견/족) · 자세모드(서서/누워서/엎드려/앉아서) ·
//      측정 측(좌/우/양쪽) 선택. (Posture 의 면 선택 칩 패턴 재사용)
//   2) 측정 방식: 라이브 녹화(동작을 수행하며 각도 시계열 누적) 또는
//      슬로모 영상 업로드(120/240fps — videoAnalyzer 가 실제 시간축 보정).
//   3) 결과: RomReport(A4) + ReportActions(사진/리포트 저장 → 회원기록 저장).
//
//  측정 정직성: 동작은 '한 번 천천히 끝까지' 수행하라고 안내하고, 정상치 범위를
//  벗어난 값은 대표값 산출에서 제외하며, 데이터가 부족하면 진단을 보류한다.
// ════════════════════════════════════════════════════════════════════════
import { pickPreviousReport } from '../core/measurementComparison';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { todayYMD } from '../../utils/dates';
import { usePoseEngine } from '../core/usePoseEngine';
import { createSmoother } from '../core/smoothing';
import { RomAccumulator, jointAngleByMode, normalizePose, LM, symmetryIndex, viewSeparationRatio, ROM_VIEW_RATIO_MAX, ROM_VIEW_RATIO_MIN_FRONT } from '../core/bodyMechanics';
import { generateRomDiagnosis } from '../core/romClinical';
import { pickRecorderMime, MEASURE_RECORD_FPS, createFrameGate, measureRecorderOptions } from '../core/recordSink';
import { tagMeasureVideo } from '../core/videoNaming';
import { beepSuccess, primeAudio } from '../core/audioCue';
import CameraStage from './CameraStage.jsx';
import GaugeHud from './GaugeHud.jsx';
import RomReport from './RomReport.jsx';
import ReportActions from '../../components/report/ReportActions';
import { buildSummaryData } from '../core/unifiedReport';
import { aiStore } from '../../demoData';
import { dataUrlToFile } from '../core/reportShare';
import { useHardwareBack } from '../core/useHardwareBack';
import RomSensorGoniometer from './RomSensorGoniometer.jsx';
import { isSkeletonEnabled, useSkeletonOverlay } from '../core/skeletonPref';
import { drawGaugeHud } from '../core/recordingOverlay';
import { DEFAULT_ASPECT, outputSize, aspectLabel, drawVideoCover, coverTransform, rotateLandmarksNormalized } from '../core/recordAspect';
import { useCameraRotation } from '../core/useCameraRotation';

import { getMovementGuide, visibleMovements, displayPoseKey, romDisplayAngle, romRefRange, repCards, romFacingHint } from '../core/romMovementGuide';
import RomAngleBar from './RomAngleBar.jsx';
import RomRepChips from './RomRepChips.jsx';

const MAX_RECORD_MS = 60000;

const JOINTS = [
  { key: 'HIP', label: '고관절', short: '고관절' },
  { key: 'KNEE', label: '슬관절(무릎)', short: '무릎' },
  { key: 'SHOULDER', label: '견관절(어깨 올림)', short: '어깨' },
  { key: 'ANKLE', label: '족관절(발목)', short: '발목' },
  { key: 'ELBOW', label: '주관절(팔꿈치)', short: '팔꿈치' },
  { key: 'NECK', label: '경추(목)', short: '목' },
  { key: 'TRUNK', label: '몸통(등허리)', short: '몸통' },
];

// 관절별 허용 자세모드 (해부학적으로 의미 있는 조합만 노출).
const POSE_MODES_BY_JOINT = {
  HIP: [
    { key: 'STANDING', label: '서서 (기능적)', desc: '체중지지 상태의 기능적 굴곡' },
    { key: 'SUPINE', label: '누워서 (구조적)', desc: '보상 통제, 순수 고관절 굴곡' },
    { key: 'PRONE', label: '엎드려 (신전)', desc: '고관절 신전 가동범위' },
    { key: 'ABDUCTION', label: '서서 벌림', desc: '다리 옆으로 들어올림(고관절 벌림, 정면 촬영, 45° 안팎)' },
    { key: 'SUPINE_ABD', label: '누워서 벌림', desc: '교재 자세 — 바로 누워 다리를 옆으로(카메라를 몸 바로 위에서 아래로 향하게 고정, 45° 안팎)' },
  ],
  KNEE: [
    { key: 'STANDING', label: '서서', desc: '체중지지 굴곡' },
    { key: 'SUPINE', label: '누워서', desc: '보상 통제 굴곡' },
    { key: 'PRONE', label: '엎드려', desc: '무릎 굴곡(prone)' },
  ],
  SHOULDER: [
    { key: 'STANDING', label: '서서', desc: '팔 앞으로 들어올림(어깨 올림·굴곡, 옆모습 촬영)' },
    { key: 'SEATED', label: '앉아서', desc: '체간 안정 상태 굴곡(어깨 올림, 옆모습 촬영)' },
    { key: 'ABDUCTION', label: '서서 벌림', desc: '팔 옆으로 들어올림(어깨 올림·벌림, 정면 촬영)' },
  ],
  TRUNK: [
    { key: 'T_FLEXION', label: '몸통 숙이기', desc: '옆모습 촬영 · 서서 상체를 앞으로 숙임(무릎 펴기, 기준값 없음 — 각도만 기록)' },
    { key: 'T_EXTENSION', label: '몸통 젖히기', desc: '옆모습 촬영 · 손을 허리에 대고 뒤로 젖힘' },
    { key: 'T_LATERAL', label: '몸통 옆으로', desc: '정면 촬영 · 발 벌리고 서서 몸통을 옆으로 기울임(손은 허벅지 옆면 따라)' },
    { key: 'T_ROTATION', label: '몸통 돌리기', desc: '정면 촬영 · 시작 때 정면 1초 후 골반은 고정하고 어깨만 좌우로 돌림(근사값)' },
  ],
  NECK: [
    { key: 'FLEXION', label: '목 숙이기', desc: '옆모습 촬영 · 시작 때 정면 응시 1초 후 턱을 가슴 쪽으로(굴곡)' },
    { key: 'EXTENSION', label: '목 젖히기', desc: '옆모습 촬영 · 시작 때 정면 응시 1초 후 뒤로 젖힘(폄)' },
    { key: 'LATERAL', label: '목 옆으로', desc: '정면 촬영 · 귀를 어깨 쪽으로 기울임(어깨는 올리지 않기)' },
    { key: 'ROTATION', label: '목 돌리기', desc: '정면 촬영 · 몸통은 고정, 고개만 좌우로 돌림' },
  ],
  ANKLE: [
    { key: 'STANDING', label: '서서', desc: '배측굴곡' },
    { key: 'SEATED', label: '앉아서', desc: '배측굴곡' },
  ],
  // [2026-08-02 신규] 어깨와 동일하게 눕지 않고 서서/앉아서 능동 굴곡만 본다.
  ELBOW: [
    { key: 'STANDING', label: '서서', desc: '팔꿈치 능동 굴곡(손을 어깨쪽으로)' },
    { key: 'SEATED', label: '앉아서', desc: '체간 안정 상태 굴곡' },
  ],
};

const SIDES = [
  { key: 'left', label: '좌측' },
  { key: 'right', label: '우측' },
  { key: 'both', label: '양쪽' },
];

const BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];

export default function RomMeasure({ member, onSave, onBack, onViewInReport }) {
  // 설정
  const [joint, setJoint] = useState('HIP');
  const [poseMode, setPoseMode] = useState('STANDING');
  const [side, setSide] = useState('both');
  const [mode, setMode] = useState('select'); // select | live | upload | manual(사진) | sensor(센서)

  // 라이브
  const canvasRef = useRef(null);
  const smootherRef = useRef(createSmoother(0.3));
  const accRef = useRef(null);
  const latestLandmarksRef = useRef(null);
  const latestVideoRef = useRef(null);
  const recordingRef = useRef(false);
  const startTsRef = useRef(0);
  const [recording, setRecording] = useState(false);
  const [aspect, setAspect] = useState(DEFAULT_ASPECT);
  const aspectRef = useRef(DEFAULT_ASPECT);
  useEffect(() => { aspectRef.current = aspect; }, [aspect]);
  const [liveAngle, setLiveAngle] = useState({ left: null, right: null });
  // 촬영 중 횟수별 최고각(실시간). 영상 HUD·라이브 화면이 같이 쓴다. 0.6초마다 갱신.
  const liveRepsRef = useRef({ left: [], right: [] });
  const liveRepsAtRef = useRef(0);
  const [liveReps, setLiveReps] = useState({ left: [], right: [] });
  const [elapsed, setElapsed] = useState(0);
  const [guide, setGuide] = useState('관절이 보이게 서서, 녹화 버튼을 누른 뒤 같은 동작을 3~5회 천천히 끝까지 수행하세요.');
  // [2611] 옆모습 정렬 — 2D 각도는 카메라가 동작면과 수직일 때만 정확하다.
  //  어깨폭/몸통길이 비율(EMA)로 정면 쪽으로 돌아섰는지 실시간 안내한다(경고만, 촬영은 막지 않음).
  const [viewState, setViewState] = useState('unknown'); // unknown | ok | bad
  const viewEmaRef = useRef(null);
  const viewStateRef = useRef('unknown');

  // ── [2026-08-18 요청] 촬영 3-2-1 카운트다운 + 양쪽(건측→환측) 방향전환 ──
  //  · SLST(StanceLiveAnalysis.jsx)와 동일한 "버튼 → 3-2-1 → 시작" 패턴을 그대로
  //    가져온다(카운트다운은 CameraStage의 기존 countdown prop을 그대로 씀).
  //  · side==='both'일 때만 의미 있는 2단계 흐름 — 녹화는 처음부터 끝까지 하나로
  //    이어지는 연속 촬영(MediaRecorder 재시작 없음)이라 저장되는 영상도, ROM
  //    누적기(accRef)도 자동으로 "합쳐진" 하나의 결과가 된다(별도 병합 로직 불필요).
  //  · SUPINE/PRONE(누워서/엎드려)에서는 방향전환이 선택사항 — 버튼은 뜨지만
  //    강제하지 않는다(관절이 한 번에 다 보이면 그냥 "측정 종료"로 끝내면 됨).
  const [countdown, setCountdown] = useState(null);
  const countdownTimerRef = useRef(null);
  const [direction, setDirection] = useState(null); // null | 'first' | 'second' (side==='both'에서만 사용)
  const [switching, setSwitching] = useState(false); // 방향전환 카운트다운 진행 중
  const directionPausedRef = useRef(false); // 전환 카운트다운 동안 ROM 각도 누적만 잠시 멈춤(녹화 자체는 계속)
  const [skeletonOn] = useSkeletonOverlay(); // 화면에 "스켈레톤 꺼짐 = ROM 인식 중지" 배너를 띄우기 위한 반응형 조회

  // ── 녹화(MediaRecorder) — 보행/점프와 동일하게 스켈레톤 오버레이를 합성한
  //    영상 blob 을 만들어 결과 리포트에 첨부(저장·공유)한다. ROM 은 정지 촬영이
  //    아니라 '동작 구간 전체'를 녹화해 회차별로 동작을 되돌려 볼 수 있어야 한다.
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const recordedBlobRef = useRef(null);
  const recordCanvasRef = useRef(null);     // 합성용 오프스크린 캔버스
  const composeRafRef = useRef(null);        // 합성 루프
  const composeIntervalRef = useRef(null);
  const maxRecordTimerRef = useRef(null);
  const recordStreamRef = useRef(null);      // 캔버스 captureStream
  const previewUrlRef = useRef(null);        // blob URL (해제 관리)
  const [previewUrl, setPreviewUrl] = useState(''); // 리포트 영상 미리보기 src
  const [videoBlob, setVideoBlob] = useState(null); // ReportActions 영상 저장용

  // 결과
  const [report, setReport] = useState(null);
  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [saveState, setSaveState] = useState('idle');
  const [actionMsg, setActionMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  // [전/후 변화 요약 2026-08-31] 측정이 끝나면 같은 관절·자세의 직전 ROM 측정
  // 기록을 하나 불러와 리포트의 "이전 측정 대비 변화" 계산에 쓴다. 관절·자세가
  // 다른 과거 기록은 비교 의미가 없으므로 joint/poseMode가 같은 것만 고른다.
  const [previousReport, setPreviousReport] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (!report || !member?.id || member?.isVirtual) { setPreviousReport(null); return undefined; }
    (async () => {
      try {
        const list = await aiStore.ensureRomReports(member.id);
        if (cancelled) return;
        setPreviousReport(pickPreviousReport(list, report, { match: (r) => r.joint === report.joint && r.poseMode === report.poseMode }));
      } catch (e) {
        if (!cancelled) setPreviousReport(null);
      }
    })();
    return () => { cancelled = true; };
  }, [report, member?.id, member?.isVirtual]);

  // 관절을 바꾸면 그 관절의 첫 허용 자세모드로 보정.
  useEffect(() => {
    const allowed = POSE_MODES_BY_JOINT[joint] || [];
    if (!allowed.some((m) => m.key === poseMode)) setPoseMode(allowed[0]?.key || 'STANDING');
  }, [joint, poseMode]);

  const jointName = JOINTS.find((j) => j.key === joint)?.label || joint;

  // ── [항목 2] 폰 뒤로가기 연동 ──
  // 하위 화면(결과/라이브/업로드/각도기)에서 폰 뒤로가기 = '한 단계'만 뒤로.
  //  결과 → 설정 / 라이브·업로드·각도기 → 설정 / 설정 → (허브가 처리)
  const inSubView = !!report || mode !== 'select';
  const goBackOneStep = () => {
    if (report) { resetAll(); return; }
    if (mode !== 'select') {
      // 라이브 녹화 중이었으면 상태도 함께 정리(카메라 정지는 mode 이펙트 cleanup 이 처리)
      recordingRef.current = false;
      setRecording(false);
      setElapsed(0);
      accRef.current = null;
      setDirection(null);
      setSwitching(false);
      directionPausedRef.current = false;
      setMode('select');
      return;
    }
    onBack?.();
  };
  useHardwareBack(inSubView, goBackOneStep);

  const [rotationDeg] = useCameraRotation();

  // ── 라이브 프레임 콜백 ──
  const handlePose = useCallback((landmarks, ts, video) => {
    latestVideoRef.current = video || latestVideoRef.current;
    const smoothed = landmarks ? smootherRef.current(landmarks) : smootherRef.current(null);
    latestLandmarksRef.current = smoothed || latestLandmarksRef.current;
    // 라이브 스켈레톤 오버레이는 CameraStage의 video와 같은 CSS 회전 래퍼
    // 안에 있어 원본(raw) 좌표를 그대로 써야 한다(이중 회전 방지).
    drawSkeleton(canvasRef.current, video, smoothed, side, joint, poseMode);

    if (!smoothed) return;

    // [2026-08-02] 카메라 원본이 회전된 채로 들어오는 기종(키오스크) 보정 —
    // 각도 판정(accRef 누적·라이브 각도 표시)은 "위/아래" 기준 계산이 섞여
    // 있어 회전 보정된 좌표를 써야 한다.
    const corrected = rotateLandmarksNormalized(smoothed, rotationDeg);
    {
      const vr = viewSeparationRatio(normalizePose(corrected) || corrected);
      if (vr != null) {
        viewEmaRef.current = viewEmaRef.current == null ? vr : 0.8 * viewEmaRef.current + 0.2 * vr;
        const e = viewEmaRef.current;
        // 히스테리시스 ±0.05 — 경계에서 안내가 깜빡이지 않게
        const front = poseMode === 'ABDUCTION' || poseMode === 'SUPINE_ABD' || poseMode === 'LATERAL' || poseMode === 'ROTATION' || poseMode === 'T_LATERAL' || poseMode === 'T_ROTATION'; // 벌림은 정면/위에서 촬영 — 판정 방향 반대
        const next = front
          ? (viewStateRef.current === 'bad'
              ? (e > ROM_VIEW_RATIO_MIN_FRONT + 0.05 ? 'ok' : 'bad')
              : (e < ROM_VIEW_RATIO_MIN_FRONT - 0.05 ? 'bad' : 'ok'))
          : (viewStateRef.current === 'bad'
              ? (e < ROM_VIEW_RATIO_MAX - 0.05 ? 'ok' : 'bad')
              : (e > ROM_VIEW_RATIO_MAX + 0.05 ? 'bad' : 'ok'));
        if (next !== viewStateRef.current) { viewStateRef.current = next; setViewState(next); }
      }
    }
    if (recordingRef.current && accRef.current) {
      const tMs = ts - startTsRef.current;
      setElapsed(Math.round(tMs / 100) / 10); // 경과시간은 스켈레톤/방향전환과 무관하게 계속 표시.
      // [2026-08-18 요청] 스켈레톤이 꺼져 있으면 ROM 인식(각도 누적)도 함께
      // 멈춘다 — 화면에서 관절이 제대로 잡히는지 확인할 수 없는 채로 데이터만
      // 쌓이는 걸 막기 위함(측정 정직성). skeletonPref.js의 일반 원칙("OFF는
      // 화면 표시만 끄고 데이터는 그대로")과 달리 ROM은 의도적 예외.
      // 방향전환 카운트다운 중(directionPausedRef)에도 동일하게 누적을 쉰다 —
      // 몸을 돌리는 과도기 동작이 ROM 각도로 잘못 기록되지 않게.
      if (!isSkeletonEnabled() || directionPausedRef.current) {
        setLiveAngle({ left: null, right: null });
      } else {
        accRef.current.push(corrected, tMs);
        if (ts - liveRepsAtRef.current > 600) {
          liveRepsAtRef.current = ts;
          try {
            const st = accRef.current.summary()?.stability;
            const next = { left: st?.left?.rep_peaks || [], right: st?.right?.rep_peaks || [] };
            liveRepsRef.current = next; setLiveReps(next);
          } catch (e) { /* 표시용 — 실패해도 측정은 계속 */ }
        }
        // 라이브 각도 표시(정규화 후 현재 프레임)
        const norm = normalizePose(corrected) || corrected;
        const L = jointAngleByMode(norm, joint, 'left', poseMode).angle;
        const R = jointAngleByMode(norm, joint, 'right', poseMode).angle;
        setLiveAngle({ left: L, right: R });
      }
    }
    else if (!recordingRef.current && corrected) {
      // 촬영 시작 전에도 현재 각도를 보여준다(자세 잡기·기준 비교용). 누적·저장은 하지 않는다.
      const norm = normalizePose(corrected) || corrected;
      setLiveAngle({
        left: jointAngleByMode(norm, joint, 'left', poseMode).angle,
        right: jointAngleByMode(norm, joint, 'right', poseMode).angle,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joint, poseMode, side, rotationDeg]);

  const { videoRef, start, stop, status, error } = usePoseEngine({ onResult: handlePose, modelTier: 'heavy', preferFps: 60 }); // [정밀 모델 2026-11-16] 정지·느린 동작 측정은 heavy(GPU 전용, CPU면 full 자동)

  useEffect(() => {
    if (mode !== 'live') return undefined;
    const timer = setTimeout(() => start(videoRef.current), 80);
    return () => {
      clearTimeout(timer);
      stop();
      if (composeRafRef.current) { cancelAnimationFrame(composeRafRef.current); composeRafRef.current = null; }
      if (composeIntervalRef.current) { clearInterval(composeIntervalRef.current); composeIntervalRef.current = null; }
      if (maxRecordTimerRef.current) { clearTimeout(maxRecordTimerRef.current); maxRecordTimerRef.current = null; }
      if (recordStreamRef.current) { recordStreamRef.current.getTracks().forEach((t) => t.stop()); recordStreamRef.current = null; }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try { mediaRecorderRef.current.stop(); } catch (e) { /* noop */ }
      }
      if (countdownTimerRef.current) { clearInterval(countdownTimerRef.current); countdownTimerRef.current = null; }
      setCountdown(null);
      setDirection(null);
      setSwitching(false);
      directionPausedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // 녹화용 합성 스트림: 카메라 영상 + 스켈레톤 오버레이를 캔버스에 매 프레임
  // 그려 captureStream 으로 뽑는다(보행 createRecordedStream 과 동일 구조).
  const createRecordedStream = () => {
    const video = videoRef.current;
    const size = outputSize(aspectRef.current); // 인스타 비율 통일(3:4 / 1:1)
    const canvas = recordCanvasRef.current || document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    recordCanvasRef.current = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    const frameGate = createFrameGate(MEASURE_RECORD_FPS); // [2026-12-11] 60fps 고정(120Hz 화면에서도 초당 60장)
    const draw = () => {
      if (!frameGate(performance.now())) return;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawVideoCover(ctx, video, canvas.width, canvas.height, rotationDeg); // 검은 여백 없이 중앙 크롭(+회전 보정)
      const cover = coverTransform(video, canvas.width, canvas.height, rotationDeg); // 스켈레톤 좌표 정렬용
      // 스켈레톤(측정 측 강조) + 좌우 각도 HUD 를 영상 위에 베이크.
      drawSkeletonToRecord(ctx, latestLandmarksRef.current, side, joint, poseMode, canvas.width, canvas.height, cover);
      drawRomHud(ctx, latestLandmarksRef.current, joint, poseMode, canvas.width, canvas.height,
        (performance.now() - startTsRef.current) / 1000, side, liveRepsRef.current);
    };
    const rafLoop = () => { draw(); composeRafRef.current = requestAnimationFrame(rafLoop); };
    if (composeRafRef.current) cancelAnimationFrame(composeRafRef.current);
    rafLoop();
    if (composeIntervalRef.current) clearInterval(composeIntervalRef.current);
    composeIntervalRef.current = setInterval(draw, 66);
    const canvasStream = canvas.captureStream ? canvas.captureStream(MEASURE_RECORD_FPS) : null;
    if (!canvasStream) return null;
    recordStreamRef.current = canvasStream;
    return canvasStream;
  };

  // [2026-09-10] 촬영 전 설정 화면에서 관절/자세를 고른다(라이브 화면 HUD
  // 정리 — 촬영 중에는 스켈레톤/궤적/게이지만 남기고 구성 버튼은 옮김).
  const chooseJoint = (nextJoint) => {
    setJoint(nextJoint);
    const allowed = POSE_MODES_BY_JOINT[nextJoint] || [];
    if (!allowed.some((m) => m.key === poseMode)) {
      setPoseMode(allowed[0]?.key || 'STANDING');
    }
    setLiveAngle({ left: null, right: null });
    accRef.current = null;
    const nm = JOINTS.find((j) => j.key === nextJoint)?.label || nextJoint;
    setGuide(`${nm} 위치로 변경했습니다. 관절이 보이게 선 뒤 녹화를 시작하세요.`);
  };

  const choosePose = (nextPose) => {
    setPoseMode(nextPose);
    setLiveAngle({ left: null, right: null });
    accRef.current = null;
    viewEmaRef.current = null; viewStateRef.current = 'unknown'; setViewState('unknown'); // 정렬 판정 방향이 달라지므로 초기화
  };

  // SLST(StanceLiveAnalysis.jsx)와 동일한 "버튼 → 3-2-1 → 시작" 패턴(UI 통일성).
  const clearCountdown = useCallback(() => {
    if (countdownTimerRef.current) { clearInterval(countdownTimerRef.current); countdownTimerRef.current = null; }
    setCountdown(null);
  }, []);

  const runStartCountdown = useCallback((onDone) => {
    if (countdownTimerRef.current) return; // 이미 카운트다운 중이면 중복 방지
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

  // 촬영 버튼 클릭 → 3-2-1 카운트다운 → 실제 녹화 시작(beginRecord).
  const startMeasurement = () => {
    if (countdownTimerRef.current) return;
    runStartCountdown(() => beginRecord());
  };

  // [양쪽(건측→환측) 방향전환] 녹화를 멈추지 않은 채로 재카운트다운만 띄운다 —
  // MediaRecorder·경과시간은 계속 흐르고(그래서 영상이 저절로 하나로 이어짐),
  // 카운트다운이 끝날 때까지만 ROM 각도 누적을 쉰다(directionPausedRef).
  const switchDirection = () => {
    if (!recordingRef.current || side !== 'both' || direction !== 'first' || switching) return;
    if (countdownTimerRef.current) return;
    setSwitching(true);
    directionPausedRef.current = true;
    setGuide('반대 방향(환측)으로 돌아서 준비하세요. 카운트다운이 끝나면 이어서 녹화됩니다.');
    runStartCountdown(() => {
      directionPausedRef.current = false;
      setSwitching(false);
      setDirection('second');
      setGuide('이어서 환측 동작을 3~5회 천천히 끝까지 수행한 뒤 "측정 종료"를 눌러주세요.');
      // 시작음은 CameraStage 카운트다운 종료 시 한 번만 난다(중복 방지).
    });
  };

  const beginRecord = () => {
    primeAudio();
    accRef.current = new RomAccumulator({ joint, poseMode });
    liveRepsRef.current = { left: [], right: [] }; liveRepsAtRef.current = 0; setLiveReps({ left: [], right: [] });
    startTsRef.current = performance.now();
    chunksRef.current = [];
    recordedBlobRef.current = null;
    setVideoBlob(null);
    setErrorMsg(''); // 새 시도 시작 — 이전 시도의 녹화 실패 메시지가 남아있지 않게 초기화.
    // side==='both'면 "① 건측 → ② 환측" 2단계 흐름 시작(방향전환은 선택사항으로도 씀).
    setDirection(side === 'both' ? 'first' : null);
    setSwitching(false);
    directionPausedRef.current = false;
    if (previewUrlRef.current) { URL.revokeObjectURL(previewUrlRef.current); previewUrlRef.current = null; }
    setPreviewUrl('');

    // MediaRecorder 시작 (지원 시). 미지원 환경이면 분석만 진행(영상 없음).
    try {
      // [2026-08-03] 로컬 mp4-우선 배열 대신 공용 pickRecorderMime()을 쓴다 —
      // 코덱까지 명시해야 크로미움에서 mp4가 실제로 잡힌다(recordSink.js 참고).
      const selectedMime = pickRecorderMime();
      const stream = createRecordedStream();
      if (stream) {
        const mr = new MediaRecorder(stream, measureRecorderOptions(selectedMime, recordCanvasRef.current?.width, recordCanvasRef.current?.height));
        mediaRecorderRef.current = mr;
        mr.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
        mr.onstop = () => {
          if (composeRafRef.current) { cancelAnimationFrame(composeRafRef.current); composeRafRef.current = null; }
          if (composeIntervalRef.current) { clearInterval(composeIntervalRef.current); composeIntervalRef.current = null; }
          if (recordStreamRef.current) { recordStreamRef.current.getTracks().forEach((t) => t.stop()); recordStreamRef.current = null; }
          const type = mr.mimeType || 'video/webm';
          const blob = tagMeasureVideo(new Blob(chunksRef.current, { type }), { id: 'rom', test: 'rom', sub: joint });
          recordedBlobRef.current = blob;
          const url = URL.createObjectURL(blob);
          if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
          previewUrlRef.current = url;
          setPreviewUrl(url);
          setVideoBlob(blob);
          finalizeReport(url);
        };
        mr.start();
      }
    } catch (e) {
      mediaRecorderRef.current = null;
      // [버그 수정 2026-08-08] 예전엔 여기서 조용히 null만 세팅해서, 녹화가 아예
      // 시작 안 됐는데도 사용자는 그걸 알 방법이 없었다(측정은 정상 진행되고
      // 리포트도 나오지만 영상만 소리 없이 빠짐). errorMsg는 있었는데 실제로
      // 어디서도 set/렌더 안 되던 죽은 state였다 — 여기가 그 용도에 맞는 지점.
      setErrorMsg('영상 녹화를 시작하지 못했어요. 측정은 계속 진행되지만 영상은 저장되지 않습니다.');
    }

    recordingRef.current = true;
    setRecording(true);
    setElapsed(0);
    if (maxRecordTimerRef.current) clearTimeout(maxRecordTimerRef.current);
    maxRecordTimerRef.current = setTimeout(() => {
      if (recordingRef.current) finishRecord();
    }, MAX_RECORD_MS);
    setGuide(side === 'both'
      ? '① 건측(먼저 측정할 쪽) 동작을 3~5회 천천히 수행하세요. 방향을 바꾸려면 "방향 전환"을 눌러주세요.'
      : '동작을 3~5회, 천천히 최대 지점까지 수행하고 돌아오세요. (반복하면 결과가 더 일정합니다)');
  };

  const finishRecord = () => {
    if (maxRecordTimerRef.current) { clearTimeout(maxRecordTimerRef.current); maxRecordTimerRef.current = null; }
    clearCountdown();
    setSwitching(false);
    directionPausedRef.current = false;
    recordingRef.current = false;
    setRecording(false);
    const acc = accRef.current;
    if (!acc) return;
    const summary = acc.summary();
    if (!summary.valid) {
      setGuide('측정 프레임이 부족합니다. 관절이 보이게 하고 동작을 다시 수행해 주세요.');
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try { mediaRecorderRef.current.stop(); } catch (e) { /* noop */ }
      }
      return;
    }
    beepSuccess();
    const snap = captureVideoSnapshot(latestVideoRef.current, rotationDeg);
    setSnapshotUrl(snap);
    pendingSnapRef.current = snap;
    pendingSummaryRef.current = summary;
    // MediaRecorder 가 있으면 onstop 에서 영상 URL 과 함께 리포트를 확정한다.
    // 없으면(미지원) 즉시 영상 없이 리포트를 만든다.
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try { mediaRecorderRef.current.stop(); } catch (e) { finalizeReport(''); }
    } else {
      finalizeReport('');
    }
    stop();
  };

  // 녹화 종료(또는 미지원) 후 리포트 확정. snap/summary 는 finishRecord 에서 보관.
  const pendingSnapRef = useRef('');
  const pendingSummaryRef = useRef(null);
  const finalizeReport = (videoUrl) => {
    const summary = pendingSummaryRef.current;
    if (!summary) return;
    const r = buildAndSetReport(summary, 'live', pendingSnapRef.current, videoUrl);
    // 측정이 끝나면 '저장하시겠습니까?' 팝업(허브 공통)이 바로 뜨도록 저장을 시도한다.
    // '저장 안 함'을 고르면 리포트 화면의 저장 버튼으로 나중에 저장할 수 있다.
    if (r && member) persistReport(r);
  };

  // ── 업로드 ──
  const buildAndSetReport = (summary, captureMode, snap, videoUrl = '', extra = {}) => {
    const diagnosis = generateRomDiagnosis(summary, { joint, poseMode });
    const r = {
      kind: 'rom',
      member: member ? { id: member.id, name: member.name } : null,
      memberId: member?.id || null,
      memberName: member?.name || '',
      recordedAt: todayYMD(),
      measuredAt: new Date().toISOString(),
      isVirtualMember: member?.isVirtual === true,
      linkedPostureReportId: '',
      basic_info: {
        memberId: member?.id || '',
        trainerId: '',
        createdAt: new Date(),
        linkedPostureReportId: '',
      },
      // test_configuration (스키마)
      joint,
      poseMode,
      side,
      viewAngle: (poseMode === 'ABDUCTION' || poseMode === 'LATERAL' || poseMode === 'ROTATION' || poseMode === 'T_LATERAL' || poseMode === 'T_ROTATION') ? 'FRONT' : poseMode === 'SUPINE_ABD' ? 'TOP' : 'SIDE',
      captureMode,
      // evaluation_result + raw_time_series_data (스키마)
      summary,
      diagnosis,
      snapshotUrl: snap || '',
      previewVideoUrl: videoUrl || '', // 화면 전용(저장 제외) — 녹화 영상 미리보기
      hasVideo: !!videoUrl,
      // 회차별 비교용 키
      pairKey: member?.id ? `${member.id}_rom_${joint}_${poseMode}` : `rom_${joint}_${poseMode}`,
      ...extra,
    };
    setReport(r);
    setSaveState('idle');
    return r;
  };

  // 리포트 payload 를 직접 저장(자동 저장용). report state 를 기다리지 않고
  // 방금 만든 리포트를 바로 Firestore 로 넘긴다.
  const persistReport = async (r) => {
    if (!member) { setActionMsg('회원이 선택되지 않아 기록 저장은 건너뜁니다.'); return; }
    if (!r) return;
    setSaveState('saving');
    try {
      const { snapshotUrl: _snap, previewVideoUrl: _pv, ...payload } = r;
      await onSave?.(payload);
      setSaveState('saved');
    } catch (e) {
      setSaveState('error');
    }
  };

  // ── 센서 각도기 측정 완료 → 기존 ROM 리포트/저장 파이프라인에 합류 ──
  //  results = { left?: {side, angle, recordedAt}, right?: {...} }
  //  · 좌우 비대칭: 카메라 측정과 동일한 symmetryIndex 공식으로 자동 산출.
  //  · Firestore: 기존 rom 리포트 스키마에 measureType/sensor_records/
  //    confidenceScore 를 추가해 통합 저장(허브 handleSave → addRomReport).
  const handleSensorComplete = (results, meta = {}) => {
    // 좌/우 구분 없이 단일 측정. { single: { angle, recordedAt } }
    const A = results?.single?.angle ?? null;
    const recordedAtIso = results?.single?.recordedAt || new Date().toISOString();
    const movement = meta.movement || '';
    // 신뢰도: 0점 흔들림·유지 편차·폰 비틀림·수동 확정 여부로 산출(고정 1.0 아님). 값이 없으면 보수적 0.8.
    const sensorConf = typeof meta.quality?.confidence === 'number' ? meta.quality.confidence : 0.8;
    const sensorQuality = meta.quality ? { ...meta.quality } : null;
    const summary = {
      valid: A != null,
      joint,
      poseMode,
      movement, // 수기 기록한 세부 움직임
      max_rom: A,             // 단일 가동각
      left_max_rom: A,        // 리포트/차트 호환(단일값을 대표값으로)
      right_max_rom: null,
      symmetry_index_score: null, // 단일 측정이라 좌우 비대칭 없음
      compensation: {}, // 센서 측정은 골반/체간 보상 추정 불가(카메라 전용) — 비워둠(정직성)
    };
    const memberId = member?.id || '';
    const sensorRecords = A == null ? [] : [{
      memberId,
      measureType: 'sensor_goniometer',
      jointName: joint.toLowerCase(),
      movement,
      angle: A,
      recordedAt: recordedAtIso,
      confidenceScore: sensorConf, // 하드웨어 기울기 + 측정 품질(0점 흔들림·비틀림·유지 편차) 반영
      quality: sensorQuality,
    }];
    // 회차 비교 키: 같은 관절·자세·움직임끼리 묶는다(수기 움직임 라벨 반영).
    const movementSlug = movement ? `_${movement.replace(/\s+/g, '').slice(0, 24)}` : '';
    const pairKey = memberId
      ? `${memberId}_rom_${joint}_${poseMode}${movementSlug}`
      : `rom_${joint}_${poseMode}${movementSlug}`;
    const r = buildAndSetReport(summary, 'sensor', '', '', {
      measureType: 'sensor_goniometer',
      movement,
      sensor_records: sensorRecords,
      confidenceScore: sensorConf,
      pairKey,
      // 허브가 저장 성공 후 회원 신체기록에 ROM 요약을 남기도록 하는 힌트
      romBodySummary: {
        joint,
        poseMode,
        movement,
        angle: A,
        unit: 'deg',
        measureType: 'sensor_goniometer',
        confidenceScore: sensorConf,
      },
    });
    // 확인 즉시 데이터 자동 저장(회원 측정이력·ROM리포트·신체기록 요약).
    // 저장 후 리포트 화면이 떠 '기록 확인'이 가능하다.
    persistReport(r);
  };

  const handleSave = async () => {
    if (!member) { setActionMsg('회원이 선택되지 않아 기록 저장은 건너뜁니다.'); return; }
    if (!report) return;
    setSaveState('saving');
    try {
      const { snapshotUrl: _snap, previewVideoUrl: _pv, ...payload } = report; // ObjectURL 은 저장 제외
      await onSave?.(payload);
      setSaveState('saved');
    } catch (e) {
      setSaveState('error');
    }
  };

  const resetAll = () => {
    setReport(null);
    setSnapshotUrl('');
    setSaveState('idle');
    setActionMsg('');
    setErrorMsg('');
    accRef.current = null;
    recordingRef.current = false;
    setRecording(false);
    setDirection(null);
    setSwitching(false);
    directionPausedRef.current = false;
    if (previewUrlRef.current) { URL.revokeObjectURL(previewUrlRef.current); previewUrlRef.current = null; }
    setPreviewUrl('');
    setVideoBlob(null);
    recordedBlobRef.current = null;
    chunksRef.current = [];
    pendingSummaryRef.current = null;
    pendingSnapRef.current = '';
    setMode('select');
  };

  // ════════════════ 결과 화면 ════════════════
  if (report) {
    let snapFile = null;
    if (report.snapshotUrl) {
      try { snapFile = dataUrlToFile(report.snapshotUrl, `몸가짐_${member?.name || '회원'}_ROM_${joint}.jpg`); } catch (e) { snapFile = null; }
    }
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button onClick={onBack} className="measure-back">← 메뉴</button>
          <h2 className="measure-title">ROM 가동범위</h2>
          <button onClick={resetAll} className="measure-back">다시 측정</button>
        </div>

        <div className="overflow-x-auto">
          <RomReport report={{ ...report, snapshotUrl: report.snapshotUrl }} member={member} previousReport={previousReport} />
        </div>

        {/* 녹화 영상 미리보기 — 리포트 캡처 노드(#rom-report-sheet) 바깥에 둔다
            (html2canvas 는 video 를 캡처하지 못하므로). 동작 전 구간을 되돌려 본다. */}
        {report.previewVideoUrl && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <p className="mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">측정 녹화 영상 (스켈레톤·각도 오버레이)</p>
            <video
              src={report.previewVideoUrl}
              className="w-full rounded-xl bg-black"
              controls playsInline loop muted
              style={{ maxHeight: 360 }}
            />
          </div>
        )}

        <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-950/95 p-3">
          <ReportActions
            reportNodeId="rom-report-sheet"
            videoBlob={videoBlob}
            imageFiles={snapFile ? [snapFile] : null}
            imageButtonLabel="📸 캡처 저장"
            baseName={`${member?.name || '회원'}_ROM`}
            reportButtonLabel={saveState === 'saved' ? '✓ 리포트 저장됨' : '🖼 리포트 저장'}
            onAfterReportSave={handleSave}
            onMessage={setActionMsg}
            simpleSummary={buildSummaryData(report, { reportType: 'rom' })}
            simpleMember={member}
          />
          {actionMsg && <p className="text-center text-xs text-slate-500 dark:text-slate-400">{actionMsg}</p>}
          {saveState === 'saved' && <p className="text-center text-xs font-bold text-emerald-700 dark:text-emerald-400">회원 기록에 저장되었습니다.</p>}
          {saveState === 'error' && <p className="text-center text-xs text-red-700 dark:text-red-400">저장 실패. ‘리포트 저장’을 다시 눌러 주세요.</p>}
          {errorMsg && <p className="text-center text-xs text-red-700 dark:text-red-400">{errorMsg}</p>}
          {/* [리포트 통합 2026-08-09] PostureMeasure.jsx와 동일 패턴 — 강제 이동 아님. */}
          {saveState === 'saved' && !member?.isVirtual && typeof onViewInReport === 'function' && (
            <button
              onClick={onViewInReport}
              className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold text-sm py-2.5"
            >
              📊 결과리포트에서 보기
            </button>
          )}
        </div>
      </div>
    );
  }

  // ════════════════ 고니오메타(폰 밀착 센서) 화면 ════════════════
  if (mode === 'sensor') {
    return (
      <RomSensorGoniometer
        jointName={jointName}
        jointKey={joint}
        poseMode={poseMode}
        onBack={() => setMode('select')}
        onComplete={handleSensorComplete}
      />
    );
  }

  // ════════════════ 라이브 화면 ════════════════
  if (mode === 'live') {
    return (
      <CameraStage
        videoRef={videoRef}
        canvasRef={canvasRef}
        status={status}
        error={error}
        onClose={onBack}
        tappable={false}
        showSkeletonToggle
        recording={recording}
        recordingLabel={`측정 중 ${elapsed}s`}
        aspectFrame={aspect}
        countdown={countdown}
        topBar={
          <div className="w-full text-right">
            <p className="text-sm font-black text-white">ROM · {jointName}</p>
            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
              {member?.name || '회원 미선택'} · {POSE_LABEL[poseMode]} · {side === 'both' ? '양쪽' : side === 'left' ? '좌측' : '우측'}
            </p>
            {/* [2026-08-18] 양쪽 측정은 건측→환측 2단계 흐름 — 지금 몇 단계인지 표시 */}
            {side === 'both' && direction && (
              <p className="text-[11px] font-black">
                <span className={direction === 'first' ? 'text-amber-700 dark:text-amber-300' : 'text-slate-500'}>① 건측</span>
                <span className="mx-1 text-slate-500">→</span>
                <span className={direction === 'second' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}>② 환측</span>
                {switching && <span className="ml-1 text-slate-500">· 방향 전환 중…</span>}
              </p>
            )}
            <div className="mt-1 flex justify-end gap-0.5">
              {['3/4', '1/1'].map((r) => (
                <button key={r} onClick={() => !recording && setAspect(r)} disabled={recording}
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black transition-colors disabled:opacity-50 ${aspect === r ? 'bg-amber-500 text-slate-950' : 'bg-black/45 text-slate-600 dark:text-slate-300'}`}>
                  {aspectLabel(r)}
                </button>
              ))}
            </div>
          </div>
        }
        controls={
          !recording ? (
            <button onClick={startMeasurement} disabled={status !== 'running' || countdown != null}
              className="h-20 w-20 rounded-full border-4 border-white bg-red-500 text-xs font-black text-white shadow-lg disabled:bg-slate-300 dark:disabled:bg-slate-600 disabled:text-slate-600 dark:disabled:text-slate-300">
              녹화<br />시작
            </button>
          ) : (
            <>
              {/* [2026-08-18] 양쪽 측정 1단계(건측)에서만 노출 — 눌러야 2단계(환측)로
                  넘어간다. SUPINE/PRONE 등에서는 강제가 아니라 그냥 "측정 종료"로
                  바로 끝내도 된다(req: 방향전환은 선택사항). */}
              {side === 'both' && direction === 'first' && !switching && (
                <button onClick={switchDirection}
                  className="h-14 rounded-full border-2 border-amber-300 bg-amber-400/90 px-4 text-xs font-black text-slate-950 shadow-lg active:scale-95">
                  방향 전환 →
                </button>
              )}
              <button onClick={finishRecord} disabled={switching}
                className="h-20 w-20 rounded-full border-4 border-white bg-white dark:bg-slate-900 text-xs font-black text-amber-700 dark:text-amber-300 shadow-lg disabled:opacity-40">
                ■<br />종료
              </button>
            </>
          )
        }
      >
        <div className="mx-auto max-w-md space-y-2">
          {/* [2026-09-10] 관절·자세 구성 버튼은 촬영 전 설정 화면으로 이동 —
              촬영 화면에는 스켈레톤·궤적·게이지 HUD만 남긴다. */}
          {/* [2026-08-18 요청] 스켈레톤 OFF면 ROM 인식도 함께 멈춘다는 걸 명확히 안내 */}
          {/* [2026-12-08] 어느 방향으로 서서 촬영해야 하는지(옆모습/정면/위) + 측정 쪽을 항상 표시 */}
          {(() => {
            const hint = romFacingHint(joint, displayPoseKey(joint, poseMode), side, direction);
            if (!hint) return null;
            return (
              <div data-testid="rom-facing-hint" className="rounded-xl border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-center text-xs font-black text-white">
                <span className="mr-1">{hint.icon}</span>{hint.title} · <span className="font-bold text-sky-200">{hint.detail}</span>
              </div>
            );
          })()}
          {viewState === 'bad' && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-center text-xs font-bold text-amber-700 dark:text-amber-300">
              {poseMode === 'SUPINE_ABD'
                ? '카메라가 몸 바로 위를 향하지 않아요 — 폰을 몸 위에서 아래로 곧게 향하게 고정해 주세요 (각도가 실제보다 작게 나올 수 있습니다)'
                : (poseMode === 'ABDUCTION' || poseMode === 'LATERAL' || poseMode === 'ROTATION' || poseMode === 'T_LATERAL' || poseMode === 'T_ROTATION')
                ? '몸이 옆으로 돌아 있어요 — 카메라를 정면으로 보고 서 주세요 (각도가 실제보다 작게 나올 수 있습니다)'
                : '몸이 정면 쪽으로 돌아 있어요 — 카메라를 향해 옆으로 서 주세요 (각도가 실제보다 작게 나올 수 있습니다)'}
            </div>
          )}
          {viewState === 'ok' && !recording && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-center text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              {poseMode === 'SUPINE_ABD' ? '위에서 촬영 정렬 확인됨' : (poseMode === 'ABDUCTION' || poseMode === 'LATERAL' || poseMode === 'ROTATION' || poseMode === 'T_LATERAL' || poseMode === 'T_ROTATION') ? '정면 정렬 확인됨' : '옆모습 정렬 확인됨'}
            </div>
          )}
          {recording && !skeletonOn && (
            <div className="rounded-xl border border-red-400/40 bg-red-500/15 px-3 py-2 text-center text-xs font-bold text-red-700 dark:text-red-300">
              스켈레톤이 꺼져 있어 ROM 인식이 일시 중지됐어요. 스켈레톤을 켜면 다시 측정됩니다.
            </div>
          )}
          {(() => {
            const L = romDisplayAngle(joint, liveAngle.left), R = romDisplayAngle(joint, liveAngle.right);
            const primary = side === 'left' ? L : side === 'right' ? R
              : (L != null && R != null ? Math.max(L, R) : (L ?? R));
            return (
              <>
                <GaugeHud
                  label="가동범위"
                  value={primary == null ? null : Math.round(primary)}
                  unit="°"
                  accent="#38bdf8"
                  stats={[
                    { label: '좌측', value: L == null ? null : Math.round(L), unit: '°', tone: side === 'right' ? 'text-slate-500' : 'text-white' },
                    { label: '우측', value: R == null ? null : Math.round(R), unit: '°', tone: side === 'left' ? 'text-slate-500' : 'text-white' },
                  ]}
                />
                {recording && <RomRepChips peaks={pickRepSide(liveReps, side)} />}
                <RomAngleBar value={primary} refRange={romRefRange(joint, poseMode)} label="" />
              </>
            );
          })()}
          <div className="rounded-2xl border border-white/10 bg-black/55 px-4 py-3 text-center text-sm font-bold text-white backdrop-blur">
            <span className="text-amber-700 dark:text-amber-300">{jointName}</span> · {guide}
          </div>
        </div>
      </CameraStage>
    );
  }

  // ════════════════ 설정/시작 화면 ════════════════
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="measure-back">← 메뉴</button>
        <h2 className="measure-title">ROM 관절 가동범위</h2>
        <span className="w-12" />
      </div>

      {/* [2026-09-10] 관절·자세 구성은 촬영 전 이 화면에서 고른다 — 촬영
          화면은 스켈레톤·궤적·게이지 HUD만 남기고 구성 버튼은 여기로 이동. */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <p className="mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">① 어느 관절을 잴까요?</p>
        <div className="flex flex-wrap gap-1.5">
          {JOINTS.map((j) => (
            <button key={j.key} type="button" onClick={() => chooseJoint(j.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-black transition ${
                joint === j.key ? 'border-amber-400 bg-amber-400 text-slate-950' : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}>
              {j.short}
            </button>
          ))}
        </div>
        <p className="mt-3 mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">② 어떤 움직임을 잴까요?</p>
        <div className="flex flex-wrap gap-1.5">
          {visibleMovements(joint, (POSE_MODES_BY_JOINT[joint] || []).map((m) => m.key)).map((k) => (
            <button key={k} type="button" onClick={() => choosePose(k)}
              className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                displayPoseKey(joint, poseMode) === k ? 'border-emerald-400 bg-emerald-400 text-slate-950' : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}>
              {getMovementGuide(joint, k)?.tab || k}
            </button>
          ))}
        </div>
        {(() => {
          const g = getMovementGuide(joint, displayPoseKey(joint, poseMode));
          if (!g) return null;
          return (
            <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2" data-testid="rom-movement-card">
              <p className="text-sm font-black text-emerald-800 dark:text-emerald-200">{g.measures}</p>
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">📷 {g.view} · 자세: {g.posture}{g.why ? ` (${g.why})` : ''}</p>
              <ol className="list-decimal pl-5 text-xs text-slate-700 dark:text-slate-200 space-y-0.5">
                {g.steps.map((t, i) => <li key={i}>{t}</li>)}
                <li>{g.reps}</li>
              </ol>
              <p className="text-[11px] text-slate-500">{g.norm}</p>
            </div>
          );
        })()}
      </div>

      {/* 측정 측 */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <p className="mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">③ 어느 쪽을 잴까요?</p>
        <div className="flex gap-2">
          {SIDES.map((s) => (
            <button key={s.key} type="button" onClick={() => setSide(s.key)}
              className={`flex-1 rounded-lg border py-2 text-sm font-black ${
                side === s.key ? 'border-amber-400 bg-amber-400 text-slate-950' : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* 측정 방식 시작 */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">④ 측정 방식을 선택하세요</p>
        <button onClick={() => setMode('live')}
          className="w-full rounded-xl bg-amber-500 px-4 py-4 text-left active:scale-[0.99] transition">
          <p className="text-base font-black text-slate-950">라이브 측정 (권장) <span className="text-[10px] font-bold text-slate-900/60 align-middle">카메라 분석</span></p>
          <p className="mt-0.5 text-xs font-bold text-slate-900/80">카메라 앞에서 같은 동작을 3~5회 천천히 반복 → 최대 가동범위 자동 산출.</p>
        </button>
        <button onClick={() => setMode('sensor')}
          className="w-full rounded-xl border border-emerald-500/50 bg-emerald-500/10 px-4 py-4 text-left active:scale-[0.99] transition">
          <p className="text-base font-black text-emerald-800 dark:text-emerald-200">고니오메타 <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400/70 align-middle">카메라 불필요 · 폰 밀착 센서</span></p>
          <p className="mt-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300/80">폰을 관절 부위에 밀착 → 기울기 센서로 가동각 측정 · 좌우 비대칭 자동 산출.</p>
        </button>
      </div>
    </div>
  );
}

const POSE_LABEL = { STANDING: '서서', SUPINE: '누워서', PRONE: '엎드려', SEATED: '앉아서', ABDUCTION: '서서 벌림(정면)', SUPINE_ABD: '누워서 벌림(위에서 촬영)', FLEXION: '목 숙이기(옆모습)', EXTENSION: '목 젖히기(옆모습)', LATERAL: '목 옆으로(정면)', ROTATION: '목 돌리기(정면)', T_FLEXION: '몸통 숙이기(옆모습)', T_EXTENSION: '몸통 젖히기(옆모습)', T_LATERAL: '몸통 옆으로(정면)', T_ROTATION: '몸통 돌리기(정면)' };

// ── 스켈레톤 드로잉 (측정 측 강조) ──
function drawSkeleton(canvas, video, landmarks, side, joint, poseMode) {
  if (!canvas || !video) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  if (!landmarks) return;
  if (!isSkeletonEnabled()) return; // OFF: 캔버스만 비우고 오버레이 미표시(추적은 계속)
  const mapper = objectContainMapper(video, width, height);

  // 측정 측 관절 인덱스(강조용)
  const leftIdx = new Set([11, 13, 15, 23, 25, 27, 29, 31]);
  const rightIdx = new Set([12, 14, 16, 24, 26, 28, 30, 32]);

  ctx.lineWidth = 2.25;
  ctx.lineCap = 'round';
  BONES.forEach(([a, b]) => {
    const pa = landmarks[a]; const pb = landmarks[b];
    if (!vis(pa) || !vis(pb)) return;
    const onLeft = leftIdx.has(a) && leftIdx.has(b);
    const onRight = rightIdx.has(a) && rightIdx.has(b);
    let active = true;
    if (side === 'left') active = onLeft || (!onRight);
    else if (side === 'right') active = onRight || (!onLeft);
    ctx.strokeStyle = active ? 'rgba(52,211,153,0.9)' : 'rgba(148,163,184,0.35)';
    ctx.beginPath();
    ctx.moveTo(mapper.x(pa), mapper.y(pa));
    ctx.lineTo(mapper.x(pb), mapper.y(pb));
    ctx.stroke();
  });

  [11, 12, 13, 14, 23, 24, 25, 26, 27, 28].forEach((i) => {
    const p = landmarks[i];
    if (!vis(p)) return;
    const isL = leftIdx.has(i); const isR = rightIdx.has(i);
    let active = true;
    if (side === 'left') active = isL;
    else if (side === 'right') active = isR;
    ctx.fillStyle = active ? 'rgba(251,191,36,0.95)' : 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.arc(mapper.x(p), mapper.y(p), active ? 4.5 : 3, 0, Math.PI * 2);
    ctx.fill();
  });

  drawMeasuredJointOverlay(ctx, landmarks, side, joint, poseMode, width, height, mapper);
}

function vis(p, threshold = 0.35) {
  return !!p && Number.isFinite(p.x) && (p.visibility == null || p.visibility >= threshold);
}

function objectContainMapper(video, width, height) {
  const vw = video?.videoWidth || width;
  const vh = video?.videoHeight || height;
  const scale = Math.min(width / vw, height / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  const ox = (width - drawW) / 2;
  const oy = (height - drawH) / 2;
  return { x: (p) => ox + p.x * drawW, y: (p) => oy + p.y * drawH };
}

function captureVideoSnapshot(video, rotationDeg = 0) {
  if (!video?.videoWidth || !video?.videoHeight) return '';
  const swapped = rotationDeg === 90 || rotationDeg === 270;
  const canvas = document.createElement('canvas');
  // [2026-08-02] 회전 보정: 90/270에서는 저장될 사진의 가로/세로가 원본과 반대.
  canvas.width = swapped ? video.videoHeight : video.videoWidth;
  canvas.height = swapped ? video.videoWidth : video.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!drawVideoCover(ctx, video, canvas.width, canvas.height, rotationDeg)) return '';
  return canvas.toDataURL('image/jpeg', 0.82);
}

// ── 녹화 합성용: 스켈레톤을 '캔버스 전체(가득 채움)' 좌표로 직접 그린다.
//   record 캔버스는 영상을 edge-to-edge 로 그리므로 정규화 좌표(0~1)에
//   width/height 만 곱하면 된다(레터박스 보정 불필요).
function drawSkeletonToRecord(ctx, landmarks, side, joint, poseMode, width, height, cover = null) {
  if (!landmarks) return;
  if (!isSkeletonEnabled()) return; // OFF: 녹화 영상도 스켈레톤 없이 원본+HUD만
  const X = cover?.X || ((p) => p.x * width);
  const Y = cover?.Y || ((p) => p.y * height);
  const leftIdx = new Set([11, 13, 15, 23, 25, 27, 29, 31]);
  const rightIdx = new Set([12, 14, 16, 24, 26, 28, 30, 32]);
  ctx.lineWidth = Math.max(2, width / 280);
  ctx.lineCap = 'round';
  RECORD_BONES.forEach(([a, b]) => {
    const pa = landmarks[a]; const pb = landmarks[b];
    if (!vis(pa) || !vis(pb)) return;
    const onLeft = leftIdx.has(a) && leftIdx.has(b);
    const onRight = rightIdx.has(a) && rightIdx.has(b);
    let active = true;
    if (side === 'left') active = onLeft || (!onRight);
    else if (side === 'right') active = onRight || (!onLeft);
    ctx.strokeStyle = active ? 'rgba(52,211,153,0.92)' : 'rgba(148,163,184,0.4)';
    ctx.beginPath();
    ctx.moveTo(X(pa), Y(pa));
    ctx.lineTo(X(pb), Y(pb));
    ctx.stroke();
  });
  [11, 12, 13, 14, 23, 24, 25, 26, 27, 28].forEach((i) => {
    const p = landmarks[i];
    if (!vis(p)) return;
    ctx.fillStyle = 'rgba(251,191,36,0.95)';
    ctx.beginPath();
    ctx.arc(X(p), Y(p), Math.max(3, width / 180), 0, Math.PI * 2);
    ctx.fill();
  });

  drawMeasuredJointOverlay(ctx, landmarks, side, joint, poseMode, width, height, { x: X, y: Y }, true);
}

function drawMeasuredJointOverlay(ctx, landmarks, side, joint, poseMode, width, height, mapper, strong = false) {
  if (!landmarks || !joint) return;
  const norm = normalizePose(landmarks) || landmarks;
  const sides = side === 'both' ? ['left', 'right'] : [side === 'right' ? 'right' : 'left'];
  sides.forEach((targetSide) => {
    const geometry = romOverlayGeometry(landmarks, targetSide, joint, poseMode, mapper, width, height);
    if (!geometry) return;
    const angle = jointAngleByMode(norm, joint, targetSide, poseMode).angle;
    drawAngleBadge(ctx, geometry, {
      label: `${targetSide === 'left' ? 'L' : 'R'} ${angle == null ? '--' : Math.round(angle)}°`,
      color: targetSide === 'left' ? '#38bdf8' : '#f59e0b',
      strong,
    });
  });
}

function romOverlayGeometry(landmarks, side, joint, poseMode, mapper, width, height) {
  const S = side === 'left' ? 'LEFT' : 'RIGHT';
  const p = (name) => {
    const lm = landmarks?.[LM[`${S}_${name}`]];
    return vis(lm) ? { x: mapper.x(lm), y: mapper.y(lm) } : null;
  };
  const hip = p('HIP');
  const knee = p('KNEE');
  const ankle = p('ANKLE');
  const shoulder = p('SHOULDER');
  const elbow = p('ELBOW');
  const wrist = p('WRIST');
  const foot = p('FOOT_INDEX');
  const refLen = Math.max(42, Math.min(width, height) * 0.16);
  // 기준선 표시점: STANDING/SEATED는 화면상 '위쪽'(중력수직선, 실제 계산과 일치).
  // 그 외(SUPINE/PRONE)는 몸통 축(trunkRef→v)을 v 너머로 연장한 점 — 화면 고정
  // 방향이 아니라 실제 계산 기준선(어깨↔고관절)과 항상 일치하도록 한다
  // (2026-08-01: 각도 계산을 몸통 축 기준으로 바꾼 것과 오버레이 표시를 통일).
  const refPoint = (v, trunkRef) => {
    if (!v) return null;
    if (poseMode === 'STANDING' || poseMode === 'SEATED' || poseMode === 'ABDUCTION') return { x: v.x, y: v.y - refLen };
    if (trunkRef) {
      const dx = v.x - trunkRef.x;
      const dy = v.y - trunkRef.y;
      const len = Math.hypot(dx, dy) || 1;
      return { x: v.x + (dx / len) * refLen, y: v.y + (dy / len) * refLen };
    }
    return { x: v.x + refLen, y: v.y }; // 폴백(반대쪽 몸통 랜드마크 미검출 시)
  };
  if (joint === 'HIP' && hip && knee) return { a: refPoint(hip, shoulder), b: hip, c: knee };
  if (joint === 'KNEE' && hip && knee && ankle) return { a: hip, b: knee, c: ankle };
  if (joint === 'SHOULDER' && shoulder && elbow) return { a: refPoint(shoulder, hip), b: shoulder, c: elbow };
  if (joint === 'ANKLE' && knee && ankle && foot) return { a: knee, b: ankle, c: foot };
  if (joint === 'ELBOW' && shoulder && elbow && wrist) return { a: shoulder, b: elbow, c: wrist };
  if (joint === 'TRUNK' && hip && shoulder) return { a: { x: hip.x, y: hip.y - refLen }, b: hip, c: shoulder };
  if (joint === 'NECK') {
    const ear = p('EAR'); const nose = landmarks?.[LM.NOSE];
    const n = vis(nose) ? { x: mapper.x(nose), y: mapper.y(nose) } : null;
    if (ear && n) return { a: { x: ear.x + refLen, y: ear.y }, b: ear, c: n };
  }
  return null;
}

function drawAngleBadge(ctx, geometry, { label, color, strong }) {
  const { a, b, c } = geometry;
  if (!a || !b || !c) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strong ? 5 : 3;
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = strong ? 10 : 5;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y);
  ctx.stroke();

  const va = Math.atan2(a.y - b.y, a.x - b.x);
  const vc = Math.atan2(c.y - b.y, c.x - b.x);
  const radius = strong ? 34 : 24;
  ctx.beginPath();
  ctx.arc(b.x, b.y, radius, va, vc, Math.abs(vc - va) > Math.PI);
  ctx.stroke();

  const labelX = b.x + Math.cos((va + vc) / 2) * (radius + 12);
  const labelY = b.y + Math.sin((va + vc) / 2) * (radius + 12);
  const fs = strong ? 22 : 15;
  ctx.font = `800 ${fs}px sans-serif`;
  const w = ctx.measureText(label).width + 18;
  const h = fs + 12;
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(15,23,42,0.84)';
  roundRect(ctx, labelX - w / 2, labelY - h / 2, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, labelX, labelY + 1);
  ctx.restore();
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

// ── 녹화 합성용 HUD: 좌/우 현재 각도를 대형 카드로, 경과시간을 칩으로 베이크. ──
//  · 피사체(중앙)를 가리지 않도록 상단 좌/우 가장자리 배치, 수치는 크게(시인성).
//  · 측정하지 않는 쪽은 강조 해제(라벨만 회색) — 핵심 정보 위주.
function drawRomHud(ctx, landmarks, joint, poseMode, width, height, elapsedSec, side = 'both', reps = null) {
  const norm = normalizePose(landmarks) || landmarks;
  const L = norm ? romDisplayAngle(joint, jointAngleByMode(norm, joint, 'left', poseMode).angle) : null;
  const R = norm ? romDisplayAngle(joint, jointAngleByMode(norm, joint, 'right', poseMode).angle) : null;
  // 게이지 주값 = 측정 측(좌/우/양쪽이면 큰 각도). 각도 게이지는 0~180°.
  const primary = side === 'left' ? L : side === 'right' ? R
    : (L != null && R != null ? Math.max(L, R) : (L ?? R));
  drawGaugeHud(ctx, width, height, {
    title: 'ROM',
    recording: true,
    elapsedSec: Number.isFinite(elapsedSec) ? elapsedSec : 0,
    accent: '#38bdf8',
    gauge: { label: '가동범위', value: primary == null ? null : Math.round(primary), unit: '°' },
    cards: repCards(pickRepSide(reps, side)),
    stats: [
      { label: '좌측', value: L == null ? null : Math.round(L), unit: '°' },
      { label: '우측', value: R == null ? null : Math.round(R), unit: '°' },
    ],
  });
}

// 표시할 쪽의 횟수별 최고각 목록(양쪽이면 반복이 더 많이 잡힌 쪽).
function pickRepSide(reps, side) {
  if (!reps) return [];
  if (side === 'left') return reps.left || [];
  if (side === 'right') return reps.right || [];
  return (reps.right || []).length > (reps.left || []).length ? reps.right : (reps.left || []);
}

const RECORD_BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];
