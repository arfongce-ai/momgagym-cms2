import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveBodyMetrics } from '../../services/bodyMetrics';
import { pickPreviousReport } from '../core/measurementComparison';
import { todayYMD } from '../../utils/dates';
import { usePoseEngine } from '../core/usePoseEngine';
import { createSmoother } from '../core/smoothing';
import { analyzePostureFromLandmarks, classifyPostureAgeGroup, medianLandmarks, detectPostureView, aspectCorrectLandmarks, sidePoseInfo, shoulderTrunkRatio, PostureViewVoter, sanitizeBackLandmarks, mergePostureViews } from '../core/postureMath';
import { beepTick, beepGo, beepSuccess, primeAudio } from '../core/audioCue';
import CameraStage from './CameraStage.jsx';
import PostureReport from './PostureReport.jsx';
import ReportActions from '../../components/report/ReportActions';
import { buildSummaryData } from '../core/unifiedReport';
import { drawPostureSnapshotOverlay } from '../core/postureOverlay';
import { useHardwareBack } from '../core/useHardwareBack';
import { isSkeletonEnabled } from '../core/skeletonPref';
import { useCameraRotation } from '../core/useCameraRotation';
import { rotateLandmarksNormalized, drawVideoCover } from '../core/recordAspect';
import { aiStore } from '../../demoData';
import { AUTO_CAPTURE, isBodyStill, createHoldTimer } from '../core/postureAutoCapture';

const VIEW_STEPS = [
  { key: 'front', label: '정면', short: '앞' },
  { key: 'left', label: '좌측면', short: '왼쪽' },
  { key: 'back', label: '후면', short: '뒤' },
  { key: 'right', label: '우측면', short: '오른쪽' },
];

const BONES = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];

// 캡처 직전 이 시간(ms) 동안 모인 프레임을 좌표별 중앙값으로 결합해 떨림 제거.
// 시간 기반이라 카메라 fps 와 무관하게 동작한다(30fps≈15장, 60fps≈30장).
const CAPTURE_WINDOW_MS = 500;
const CAPTURE_MIN_FRAMES = 3;

export default function PostureMeasure({ member, onSave, onBack, onViewInReport }) {
  const canvasRef = useRef(null);
  const latestLandmarksRef = useRef(null);
  const latestVideoRef = useRef(null);
  const smootherRef = useRef(createSmoother(0.28));
  // 캡처 직전 N프레임 버퍼: [{ landmarks, ts }] 시간순. CAPTURE_WINDOW_MS 보다
  // 오래된 프레임은 버린다(슬라이딩 윈도우). 캡처 시 중앙값 결합에 사용.
  const frameBufferRef = useRef([]);
  // 자동 촬영용: 현재 프레임의 방향(면) 안정 판정 누적기 + 진행 제어 ref
  const viewVoterRef = useRef(new PostureViewVoter({ window: 20 }));
  const autoCountdownRef = useRef(null);   // 카운트다운 인터벌
  const autoBusyRef = useRef(false);       // 카운트다운/캡처 진행 중 재트리거 방지
  const activeViewKeyRef = useRef('front'); // 콜백에서 최신 목표 면 참조
  const captureModeRef = useRef('select');  // 콜백에서 최신 모드 참조
  const activeStepLabelRef = useRef('정면'); // 수동 모드 가이드 문구용
  // [2026-08-02] 카메라 원본이 회전된 채로 들어오는 기종(키오스크 등) 보정용.
  // handlePose가 useCallback([]) 고정 함수라 상태 대신 ref로 최신값을 참조한다
  // (JumpPrecisionAnalysis.jsx의 rotationDegRef와 동일 패턴).
  const [rotationDeg] = useCameraRotation();
  const rotationDegRef = useRef(0);
  useEffect(() => { rotationDegRef.current = rotationDeg; }, [rotationDeg]);

  // 촬영 방식: 'select'(시작 전 모드 선택) → 'auto' | 'manual'
  const [captureMode, setCaptureMode] = useState('select'); // select | auto | manual
  const [started, setStarted] = useState(false);             // 카메라 측정 진입 여부
  const [detectedView, setDetectedView] = useState('unknown'); // 자동 모드 현재 인식 면
  const [autoCountdown, setAutoCountdown] = useState(null);    // 3,2,1 표시

  const [selectedViews, setSelectedViews] = useState(() => ({
    front: true,
    right: true,
    back: true,
    left: true,
  }));
  const [activeViewKey, setActiveViewKey] = useState('front');
  const [captures, setCaptures] = useState({});
  const capturesRef = useRef({});
  useEffect(() => { capturesRef.current = captures; }, [captures]);
  const [report, setReport] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  // [전/후 변화 요약 2026-08-31] 측정이 끝나면 같은 회원의 직전 자세 측정 기록을
  // 하나 불러와 리포트의 "이전 측정 대비 변화" 계산에 쓴다. 미등록회원(isVirtual)은
  // 애초에 posture_reports에 이력이 안 쌓이므로 조회하지 않는다.
  const [previousReport, setPreviousReport] = useState(null);
  useEffect(() => {
    let cancelled = false;
    if (!report || !member?.id || member?.isVirtual) { setPreviousReport(null); return undefined; }
    (async () => {
      try {
        const list = await aiStore.ensurePostureReports(member.id);
        if (cancelled) return;
        setPreviousReport(pickPreviousReport(list, report));
      } catch (e) {
        if (!cancelled) setPreviousReport(null);
      }
    })();
    return () => { cancelled = true; };
  }, [report, member?.id, member?.isVirtual]);
  const [saveState, setSaveState] = useState('idle');
  const [actionMsg, setActionMsg] = useState('');
  const [guide, setGuide] = useState('정면으로 서서 전신이 화면 안에 들어오게 맞춰주세요.');
  // 수동 면 고정(view lock): 켜면 자동 면 판정을 신뢰하지 않고, 사용자가 선택한
  // 면을 그대로 사용해 '전신이 보이고 + 잠시 멈추면' 촬영한다(측면 미인식 우회).
  const [lockView, setLockView] = useState(false);
  const lockViewRef = useRef(false);
  useEffect(() => { lockViewRef.current = lockView; }, [lockView]);
  const holdStartRef = useRef(0); // 면 고정 시 '멈춤 유지' 시작 시각
  // [자동측정 카운트 늦추기 2026-11-16] 멈춤 확인용 1.2초 움직임 버퍼 · 목표 면 2초 연속 유지 타이머 ·
  //  면 촬영 후 돌아서는 시간(이 시각 전까지 판정 쉼)
  const motionBufRef = useRef([]);
  const viewHoldRef = useRef(createHoldTimer(AUTO_CAPTURE.stableHoldMs));
  const turnUntilRef = useRef(0);

  const selectedSteps = useMemo(
    () => VIEW_STEPS.filter((step) => selectedViews[step.key]),
    [selectedViews],
  );
  const selectedStepsRef = useRef(selectedSteps);
  useEffect(() => { selectedStepsRef.current = selectedSteps; }, [selectedSteps]);
  const activeStep = selectedSteps.find((step) => step.key === activeViewKey) || selectedSteps[0] || VIEW_STEPS[0];
  const activeIndex = Math.max(0, selectedSteps.findIndex((step) => step.key === activeStep.key));
  useEffect(() => { activeViewKeyRef.current = activeStep.key; }, [activeStep.key]);
  useEffect(() => { activeStepLabelRef.current = activeStep.label; }, [activeStep.label]);
  useEffect(() => { captureModeRef.current = captureMode; }, [captureMode]);

  const bodyInfo = useMemo(() => ({
    heightCm: Number(member?.height || member?.heightCm || resolveBodyMetrics(member).height) || null,
    actualAge: getAge(member?.birthDate) || Number(member?.age) || null,
  }), [member]);
  const bodyInfoRef = useRef(bodyInfo);
  useEffect(() => { bodyInfoRef.current = bodyInfo; }, [bodyInfo]);

  useEffect(() => {
    if (!selectedSteps.length) {
      setSelectedViews((prev) => ({ ...prev, front: true }));
      setActiveViewKey('front');
      return;
    }
    if (!selectedViews[activeViewKey]) setActiveViewKey(selectedSteps[0].key);
  }, [activeViewKey, selectedSteps, selectedViews]);

  const handlePose = useCallback((landmarks, ts, video) => {
    latestVideoRef.current = video || latestVideoRef.current;
    const smoothed = landmarks ? smootherRef.current(landmarks) : smootherRef.current(null);
    // 라이브 스켈레톤 오버레이(canvasRef)는 CameraStage의 video와 같은 CSS 회전
    // 래퍼 안에 있어(video+canvas가 한 덩어리로 시각적으로 돌아감) 원본(raw)
    // 좌표를 그대로 써야 한다 — 여기서 회전 보정하면 이중 회전이 된다.
    drawSkeleton(canvasRef.current, video, smoothed, activeViewKeyRef.current);
    // 그 외(뷰 판정·캡처·분석)는 전부 회전 보정된 좌표를 써야 "위/아래·좌/우"를
    // 가정하는 계산(목 기울기, 거북목 등)이 이 카메라에서도 정확하다.
    const corrected = smoothed ? rotateLandmarksNormalized(smoothed, rotationDegRef.current) : null;
    latestLandmarksRef.current = corrected || latestLandmarksRef.current;

    if (!corrected) {
      setGuide('전신이 보이도록 한 걸음 뒤로 이동해 주세요.');
      frameBufferRef.current = [];
      viewVoterRef.current.reset();
      return;
    }
    // 옆모습은 반대쪽 어깨·골반·무릎·발목이 몸에 가려지는 게 정상 → 측면 목표일 땐 한쪽만 보여도 통과
    const sideTargetNow = activeViewKeyRef.current === 'left' || activeViewKeyRef.current === 'right';
    if (!(sideTargetNow ? isOneSideBodyVisible(corrected) : isFullBodyVisible(corrected))) {
      setGuide('어깨, 골반, 무릎, 발목이 모두 보이게 화면을 맞춰주세요.');
      frameBufferRef.current = [];
      viewVoterRef.current.reset();
      holdStartRef.current = 0; // 면 고정 hold 타이머 리셋
      motionBufRef.current = [];
      viewHoldRef.current.reset();
      return;
    }
    const mbuf = motionBufRef.current;
    mbuf.push({ landmarks: corrected, ts });
    while (mbuf.length && mbuf[0].ts < ts - 1200) mbuf.shift();
    // 안정적으로 전신이 잡힌 프레임만 시간순 버퍼에 누적(슬라이딩 윈도우).
    const buf = frameBufferRef.current;
    buf.push({ landmarks: corrected, ts });
    const cutoff = ts - CAPTURE_WINDOW_MS;
    while (buf.length && buf[0].ts < cutoff) buf.shift();
    // (측정 중 점수/CoG 패널 제거 → 매 프레임 분석 계산 중단. 결과는 촬영 시 1회 산출)

    // ── 자동 촬영 모드: 목표 면 인식 → 안정되면 카운트다운 트리거 ──
    if (captureModeRef.current === 'auto') {
      const target = activeViewKeyRef.current;
      // 회전 후 화면 비율(폭/높이) — 가로 웹캠(PC 키오스크)은 x 편차를 폰 기준으로 환산해 판정
      const vid = latestVideoRef.current;
      const rotQ = ((rotationDegRef.current % 360) + 360) % 360;
      const rawAspect = vid?.videoWidth && vid?.videoHeight ? vid.videoWidth / vid.videoHeight : null;
      const frameAspect = rawAspect ? ((rotQ === 90 || rotQ === 270) ? 1 / rawAspect : rawAspect) : null;
      const det = detectPostureView(aspectCorrectLandmarks(corrected, frameAspect));
      // [측면 인식 2026-11-16] 좌/우측면은 '코가 어느 쪽을 보느냐'로만 갈려 사용자가 어느 방향을 보고 서든
      //  목표(예: 좌측면)와 어긋나 영원히 인식 안 되던 문제. 목표가 측면이면 좌/우 어느 쪽이든 '측면'으로 센다.
      const isSideTarget = target === 'left' || target === 'right';
      // [3차] 측면 목표는 너그러운 실제 비율 판정(isSideLikePose)도 함께 인정한다.
      // [4차] 정면(또는 후면)을 이미 찍었으면 그때 어깨폭을 기준으로 '얼마나 좁아졌나'도 본다.
      const baseCap = capturesRef.current?.front || capturesRef.current?.back;
      const frontRatio = baseCap?.landmarks ? shoulderTrunkRatio(baseCap.landmarks, frameAspect) : null;
      const sideInfo = isSideTarget ? sidePoseInfo(corrected, frameAspect, frontRatio) : null;
      const sideSeen = det.view === 'left' || det.view === 'right' || !!sideInfo?.side;
      const seenView = isSideTarget && sideSeen ? target : det.view;
      viewVoterRef.current.push(seenView);
      if (ts % 120 < 18) setDetectedView(seenView);
      if (autoBusyRef.current) return; // 카운트다운/캡처 중이면 가이드 유지
      const targetLabel = VIEW_STEPS.find((s) => s.key === target)?.label || target;
      // 면 촬영 직후: 돌아설 시간 동안 판정하지 않는다(돌아서는 도중 카운트 방지)
      if (ts < turnUntilRef.current) {
        setGuide(`다음은 ${targetLabel} — 천천히 돌아서 주세요 (${Math.ceil((turnUntilRef.current - ts) / 1000)}초)`);
        viewVoterRef.current.reset();
        viewHoldRef.current.reset();
        holdStartRef.current = 0;
        return;
      }
      const still = isBodyStill(motionBufRef.current, ts);

      // ▸ 수동 면 고정(view lock): 자동 판정을 신뢰하지 않고, 선택한 면으로 강제 진행.
      //   전신이 보이는 상태로 0.8초 멈춰 있으면 촬영(흔들림 방지용 hold-still만 검사).
      if (lockViewRef.current) {
        if (!still) { holdStartRef.current = 0; setGuide(`${targetLabel} 면 고정 — 움직임을 멈춰 주세요`); return; }
        if (!holdStartRef.current) holdStartRef.current = ts;
        const heldMs = ts - holdStartRef.current;
        const HOLD_MS = AUTO_CAPTURE.lockHoldMs; // 1.5→2.5s + 멈춤 확인(2026-11-16)
        if (heldMs >= HOLD_MS) {
          setGuide(`${targetLabel} (면 고정) — 측정을 시작합니다.`);
          holdStartRef.current = 0;
          startAutoCountdown();
        } else {
          setGuide(`${targetLabel} 면 고정 — 자세를 유지하세요 (${Math.ceil((HOLD_MS - heldMs) / 100) / 10}s)`);
        }
        return;
      }

      // [항목 3] 측면(left/right)은 판정이 더 자주 흔들리므로 안정 요건을 살짝 완화해
      // '측면 인식이 잘 안 되어 촬영이 안 넘어가는' 문제를 줄이되, 촬영이 너무 빨리
      // 시작되지 않도록 최소 프레임 수를 늘려 '멈춤 확인' 시간을 확보한다.
      const stableOpts = isSideTarget
        ? { minRatio: 0.62, minFrames: 12 }
        : { minRatio: 0.7, minFrames: 14 };
      const viewOk = viewVoterRef.current.isStable(target, stableOpts);
      // 목표 면 + 멈춤이 2초 연속 유지될 때만 카운트 시작
      const hold = viewHoldRef.current.update(viewOk && still, ts);
      if (hold.ready) {
        viewHoldRef.current.reset();
        setGuide(`${targetLabel} 확인 완료 — 측정을 시작합니다.`);
        startAutoCountdown();
      } else if (viewOk && !still) {
        setGuide(`${targetLabel} 인식됨 — 움직임을 멈춰 주세요`);
      } else if (viewOk) {
        setGuide(`${targetLabel} 확인 중 — 자세를 유지하세요 (${(hold.remainMs / 1000).toFixed(1)}초)`);
      } else {
        const seen = VIEW_STEPS.find((s) => s.key === seenView)?.label || '자세 확인 중';
        // 측면이 안 잡힐 때는 판정 수치를 같이 보여 준다(현장 원인 확인용): 어깨폭 비율 / 정면 때 비율 / 화면 비율
        const dbg = sideInfo ? ` · 어깨폭 ${sideInfo.ratio ?? '-'}${frontRatio ? `/정면 ${Math.round(frontRatio * 100) / 100}` : ''} · 화면 ${frameAspect ? Math.round(frameAspect * 100) / 100 : '-'}` : '';
        setGuide(`${targetLabel}으로 서 주세요. (현재 인식: ${seen}${dbg})`);
      }
    } else {
      setGuide(`${activeStepLabelRef.current} 자세가 인식되었습니다. 2초간 멈춘 뒤 측정하세요.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const { videoRef, start, stop, status, error } = usePoseEngine({ onResult: handlePose, modelTier: 'heavy' }); // [정밀 모델 2026-11-16] 정지·느린 동작 측정은 heavy(GPU 전용, CPU면 full 자동)

  useEffect(() => {
    if (!started) return undefined;
    const timer = setTimeout(() => start(videoRef.current), 80);
    return () => {
      clearTimeout(timer);
      stop();
      if (autoCountdownRef.current) { clearInterval(autoCountdownRef.current); autoCountdownRef.current = null; }
      Object.values(capturesRef.current).forEach((capture) => {
        if (capture?.snapshotUrl) URL.revokeObjectURL(capture.snapshotUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started]);

  const toggleView = (key) => {
    setSelectedViews((prev) => {
      const enabledCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && enabledCount <= 1) return prev;
      const next = { ...prev, [key]: !prev[key] };
      if (!next[activeViewKey]) {
        const first = VIEW_STEPS.find((step) => next[step.key]);
        if (first) setActiveViewKey(first.key);
      }
      return next;
    });
  };

  // 실제 캡처 + 다음 면으로 진행. ref 기반이라 수동 버튼/자동 카운트다운 양쪽에서 안전.
  // 반환: true=다음 면 남음, false=마지막 면(리포트 생성됨), null=캡처 실패
  const performCapture = useCallback(() => {
    const live = latestLandmarksRef.current;
    // 측면 촬영은 반대쪽 관절이 가려지는 게 정상 → 한쪽만 보여도 촬영 허용(수동 촬영 포함)
    const sideStepNow = activeViewKeyRef.current === 'left' || activeViewKeyRef.current === 'right';
    const bodyOk = (lm) => (sideStepNow ? isOneSideBodyVisible(lm) : isFullBodyVisible(lm));
    // [일단 기록 2026-11-16] 관절이 일부 가려져도 촬영은 진행하고, 리포트에 '확인 필요' 표시만 남긴다.
    //  (예전엔 여기서 촬영을 거부해 측면이 인식돼도 끝내 찍히지 않았다)
    if (!live) {
      setGuide('사람이 화면에 잡히지 않았습니다. 카메라 앞에 서 주세요.');
      return null;
    }
    const partialBody = !bodyOk(live);
    const steps = selectedStepsRef.current;
    const stepKey = activeViewKeyRef.current;
    const step = steps.find((s) => s.key === stepKey) || VIEW_STEPS.find((s) => s.key === stepKey);
    if (!step) return null;
    const idx = Math.max(0, steps.findIndex((s) => s.key === stepKey));

    // 캡처 직전 윈도우의 프레임들을 좌표별 중앙값으로 결합해 순간 떨림을 제거.
    const buffered = frameBufferRef.current.map((f) => f.landmarks);
    const combined =
      buffered.length >= CAPTURE_MIN_FRAMES ? medianLandmarks(buffered) : live;
    const rawLandmarks = combined && bodyOk(combined) ? combined : live;
    // 후면 측정: 코·눈은 추정값이라 제거하고 분석/저장 (귀만 유지)
    const landmarks = step.key === 'back' ? sanitizeBackLandmarks(rawLandmarks) : rawLandmarks;

    const snapshotUrl = captureVideoSnapshot(latestVideoRef.current, rotationDegRef.current);
    // [썸네일 저장 2026-11-25] 기록에 남길 작은 사진(저장 후 다시 열어도 스켈레톤 시트·Before/After에 사진이 보이게).
    const thumbUrl = captureVideoSnapshot(latestVideoRef.current, rotationDegRef.current, 240, 0.55);
    const bi = bodyInfoRef.current;
    let analysis = null;
    try {
      analysis = analyzePostureFromLandmarks(landmarks, { heightCm: bi.heightCm, actualAge: bi.actualAge });
    } catch (err) {
      console.error('[posture] 분석 실패(기록은 남김)', err); // 분석이 실패해도 촬영·기록은 진행(확인 필요 표시)
    }
    const prevCaptures = capturesRef.current;
    if (prevCaptures[step.key]?.snapshotUrl) URL.revokeObjectURL(prevCaptures[step.key].snapshotUrl);
    const nextCaptures = {
      ...prevCaptures,
      [step.key]: {
        view: step.key,
        label: step.label,
        landmarks,
        analysis,
        snapshotUrl,
        thumbUrl,
        needsReview: partialBody || !analysis, // 일부 관절 미검출·분석 불가 → 기록은 남기되 확인 필요
        capturedAt: new Date().toISOString(),
      },
    };
    capturesRef.current = nextCaptures;
    setCaptures(nextCaptures);

    const nextStep = steps[idx + 1];
    if (nextStep) {
      setActiveViewKey(nextStep.key);
      activeViewKeyRef.current = nextStep.key;
      smootherRef.current = createSmoother(0.28);
      latestLandmarksRef.current = null;
      frameBufferRef.current = [];
      viewVoterRef.current.reset();
      setDetectedView('unknown');
      setGuide(`${nextStep.label} 측정으로 이동합니다. 자세를 바꿔주세요.`);
      return true;
    }

    const finalReport = buildReport({
      member,
      bodyInfo: bi,
      captures: nextCaptures,
      selectedSteps: steps,
    });
    setPreviewUrl(finalReport.localPreviewUrl || '');
    setReport(finalReport);
    setSaveState('idle');
    stop();
    return false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [member, stop]);

  // 수동 측정 버튼
  const handleCapture = () => { performCapture(); };

  // 자동 모드에서 면 인식이 안 될 때 사용하는 '강제 촬영' 버튼.
  // 자동 카운트다운/인식 판정을 건너뛰고 현재 활성 면으로 즉시 촬영한다.
  // 측정 정직성: 전신이 안정적으로 보이지 않으면 촬영을 거부하고 안내한다.
  const handleForceCapture = () => {
    if (autoCountdown != null) return; // 카운트다운 진행 중에는 무시
    // 진행 중이던 자동 카운트다운/타이머 정리
    if (autoCountdownRef.current) { clearInterval(autoCountdownRef.current); autoCountdownRef.current = null; }
    setAutoCountdown(null);
    autoBusyRef.current = false;
    holdStartRef.current = 0;
    const live = latestLandmarksRef.current;
    if (!live) {
      setGuide('사람이 화면에 잡히지 않았습니다. 카메라 앞에 서 주세요.');
      return;
    }
    primeAudio();
    beepGo();
    const more = performCapture();
    if (more !== null) beepSuccess();
    // 다음 면이 있으면 자동 진행이 곧바로 재트리거되지 않도록 잠깐 텀을 둔다.
    if (more) {
      turnUntilRef.current = performance.now() + AUTO_CAPTURE.turnPauseMs;
      viewVoterRef.current.reset();
      viewHoldRef.current.reset();
      motionBufRef.current = [];
    }
  };

  // 자동 모드: 목표 면 안정 인식 → 3초 카운트다운(큰 숫자 + 소리) → 캡처 + 성공음 → 다음 면.
  const startAutoCountdown = () => {
    if (autoBusyRef.current) return;
    autoBusyRef.current = true;
    primeAudio();
    let n = 3;
    setAutoCountdown(n);
    beepTick();
    if (autoCountdownRef.current) clearInterval(autoCountdownRef.current);
    autoCountdownRef.current = setInterval(() => {
      n -= 1;
      if (n > 0) {
        setAutoCountdown(n);
        beepTick();
        return;
      }
      // 0 → 캡처
      clearInterval(autoCountdownRef.current);
      autoCountdownRef.current = null;
      setAutoCountdown(null);
      try {
        // 카운트다운 동안 자세가 흐트러졌으면 재시도(측정 정직성: 잘못된 캡처 방지)
        // 단일 프레임 대신 '안정 다수결(voter)'로 판정 — 측면 임계 구간에서 한 프레임만
        // 튀어도 촬영이 거부되던 문제 방지.
        const live = latestLandmarksRef.current;
        const target = activeViewKeyRef.current;
        // 면 고정 시에는 자동 면 판정을 검사하지 않고, 전신이 보이는지만 확인.
        const stillStable = lockViewRef.current
          ? true
          : viewVoterRef.current.isStable(target, { minRatio: 0.6, minFrames: 6 });
        // [일단 기록 2026-11-16] 카운트다운이 끝나면 무조건 촬영한다. 예전엔 여기서 '양쪽 관절 모두 보임'을
        //  다시 요구해, 옆모습(반대쪽이 가려짐)은 인식돼도 '자세가 흐트러졌습니다'만 반복되고 찍히지 않았다.
        if (!live) {
          setGuide('사람이 화면에 잡히지 않았습니다 — 다시 맞춰주세요.');
          viewVoterRef.current.reset();
          autoBusyRef.current = false;
          return;
        }
        void stillStable;
        beepGo();
        const more = performCapture();
        if (more === null) { autoBusyRef.current = false; return; }
        beepSuccess();
        // 다음 면이 있으면 잠깐 텀을 두고 자동 진행 재개(자세 변경 시간 확보)
        if (more) {
          // 다음 면으로 돌아설 시간 확보(1.5s 고정 텀 → 3초 판정 쉼 + 2초 연속 확인)
          turnUntilRef.current = performance.now() + AUTO_CAPTURE.turnPauseMs;
          viewVoterRef.current.reset();
          viewHoldRef.current.reset();
          motionBufRef.current = [];
          autoBusyRef.current = false;
        } else {
          autoBusyRef.current = false;
        }
      } catch (err) {
        // [2026-11-17] 촬영 처리 중 예외가 나면 카운트다운 뒤 아무 일도 안 일어나던(우측면) 문제 방지:
        //  상태를 풀고 안내를 보여 주며 같은 면에서 다시 인식·촬영할 수 있게 한다.
        console.error('[posture] 자동 촬영 처리 실패', err);
        setGuide('촬영 처리 중 오류가 났습니다 — 자세를 유지하면 다시 시도합니다. (계속되면 아래 강제 촬영)');
        viewVoterRef.current.reset();
        viewHoldRef.current.reset();
        holdStartRef.current = 0;
        autoBusyRef.current = false;
      }
    }, 1200); // 카운트다운 간격(1.0→1.2s): 숫자가 너무 빨리 지나가던 문제 완화
  };

  const handleRetake = () => {
    Object.values(capturesRef.current).forEach((capture) => {
      if (capture?.snapshotUrl) URL.revokeObjectURL(capture.snapshotUrl);
    });
    setCaptures({});
    capturesRef.current = {};
    setPreviewUrl('');
    setReport(null);
    setSaveState('idle');
    smootherRef.current = createSmoother(0.28);
    latestLandmarksRef.current = null;
    frameBufferRef.current = [];
    viewVoterRef.current.reset();
    setDetectedView('unknown');
    setAutoCountdown(null);
    autoBusyRef.current = false;
    if (autoCountdownRef.current) { clearInterval(autoCountdownRef.current); autoCountdownRef.current = null; }
    const first = selectedStepsRef.current[0]?.key || 'front';
    setActiveViewKey(first);
    activeViewKeyRef.current = first;
    setTimeout(() => start(videoRef.current), 80);
  };

  // ── [항목 2] 폰 뒤로가기 연동 ──
  // 하위 화면에서 폰 뒤로가기 = '한 단계'만 뒤로.
  //  결과(report) → 촬영 방식 선택 / 측정 중(started) → 촬영 방식 선택 / 선택 화면 → (허브가 처리)
  const inSubView = !!report || started;
  const goBackOneStep = () => {
    // 공통 정리(카메라·타이머·URL) — 촬영 방식 선택 화면으로 복귀
    Object.values(capturesRef.current).forEach((capture) => {
      if (capture?.snapshotUrl) URL.revokeObjectURL(capture.snapshotUrl);
    });
    setCaptures({});
    capturesRef.current = {};
    setPreviewUrl('');
    setReport(null);
    setSaveState('idle');
    smootherRef.current = createSmoother(0.28);
    latestLandmarksRef.current = null;
    frameBufferRef.current = [];
    viewVoterRef.current.reset();
    setDetectedView('unknown');
    setAutoCountdown(null);
    autoBusyRef.current = false;
    if (autoCountdownRef.current) { clearInterval(autoCountdownRef.current); autoCountdownRef.current = null; }
    setStarted(false); // started=false 가 되면 useEffect cleanup 이 카메라를 stop() 한다.
  };
  useHardwareBack(inSubView, goBackOneStep);

  const handleSave = async () => {
    if (!member) {
      setActionMsg('회원이 선택되지 않아 기록 저장은 건너뜁니다.');
      return;
    }
    if (!report) return;
    setSaveState('saving');
    try {
      const { localPreviewUrl, perViewSnapshots, ...savePayload } = report;
      await onSave?.(savePayload);
      setSaveState('saved');
    } catch (event) {
      setSaveState('error');
    }
  };

  // [자동 저장 2026-11-17] 결과 리포트가 나오면 회원 기록에 한 번 자동 저장(버튼을 안 눌러 기록이 사라지던 문제).
  //  실패하면 saveState='error' 로 남아 기존 저장 버튼으로 다시 저장할 수 있다.
  const autoSavedReportRef = useRef(null);
  useEffect(() => {
    if (!report) { autoSavedReportRef.current = null; return; }
    if (!member || !onSave || autoSavedReportRef.current === report.measuredAt) return;
    autoSavedReportRef.current = report.measuredAt;
    handleSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report]);

  if (report) {
    const snapSnapshots = (report.perViewSnapshots || []).filter((s) => s.snapshotUrl);
    const snapCount = snapSnapshots.length;
    const buildSnapFiles = () => buildPostureSnapshotFiles(snapSnapshots, member);

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button onClick={onBack} className="measure-back">← 메뉴</button>
          <h2 className="measure-title">자세·체형 측정</h2>
          <button onClick={handleRetake} className="measure-back">다시 측정</button>
        </div>

        <PostureReport
          report={report}
          member={member}
          currentLandmarks={report.rawLandmarks}
          currentImageUrl={previewUrl}
          heightCm={bodyInfo.heightCm}
          actualAge={bodyInfo.actualAge}
          perViewSnapshots={report.perViewSnapshots}
          previousReport={previousReport}
        />

        <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-950/95 p-3">
          {/* '리포트 저장'을 누르면 A4 JPG 저장 + 회원 기록 자동 저장 (탭 불필요) */}
          <ReportActions
            reportNodeId="posture-report-sheet"
            imageFiles={buildSnapFiles}
            imageButtonLabel={`📸 사진 저장 (${snapCount}장)`}
            baseName={`${member?.name || '회원'}_자세`}
            reportButtonLabel={saveState === 'saved' ? '✓ 리포트 저장됨' : '🖼 리포트 저장'}
            onAfterReportSave={handleSave}
            onMessage={setActionMsg}
            simpleSummary={buildSummaryData(report, { reportType: 'posture' })}
            simpleMember={member}
          />
          {actionMsg && <p className="text-center text-xs text-slate-500 dark:text-slate-400">{actionMsg}</p>}
          {saveState === 'saving' && (
            <p className="text-center text-xs font-bold text-amber-700 dark:text-amber-400" data-testid="posture-saving">
              저장 확인 중… ‘저장하시겠습니까?’ 창에서 ‘저장’을 눌러 주세요. 창이 안 보이면 ‘리포트 저장’을 눌러 주세요.
            </p>
          )}
          {saveState === 'saved' && (
            <p className="text-center text-xs font-bold text-emerald-700 dark:text-emerald-400">회원 기록에 저장되었습니다.</p>
          )}
          {saveState === 'error' && (
            <p className="text-center text-xs text-red-700 dark:text-red-400">회원 기록 저장 실패. ‘리포트 저장’을 다시 눌러 주세요.</p>
          )}
          {/* [리포트 통합 2026-08-09] 저장 완료 후에만 노출 — 강제 이동이 아니라
              선택지. 미등록회원은 결과리포트 화면의 회원 목록에 없어서 지원 안 함
              (AiMeasureHub.viewInReport가 이미 그 경우 무시하지만, 애초에 눌러도
              소용없는 버튼을 보여주지 않는다). */}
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

  // 측정 시작 전: 자동/수동 선택 화면
  const beginMeasure = (mode) => {
    // 자동 모드: 4면 전부 순서대로(front→left→back→right). 수동: 현재 선택된 면 유지.
    const order = ['front', 'left', 'back', 'right'];
    let firstKey = 'front';
    if (mode === 'auto') {
      setSelectedViews({ front: true, right: true, back: true, left: true });
    }
    // 첫 활성 면 = 선택된 면 중 order 순서상 가장 앞
    const enabled = mode === 'auto'
      ? { front: true, right: true, back: true, left: true }
      : selectedViews;
    firstKey = order.find((k) => enabled[k]) || 'front';
    setActiveViewKey(firstKey);
    activeViewKeyRef.current = firstKey;
    captureModeRef.current = mode;
    setCaptureMode(mode);
    viewVoterRef.current.reset();
    setDetectedView('unknown');
    setGuide(mode === 'auto'
      ? '카메라 앞에 서면 면을 자동 인식해 촬영합니다. 먼저 정면으로 서 주세요.'
      : '면을 맞춘 뒤 측정 버튼을 눌러 촬영하세요.');
    primeAudio();
    setStarted(true);
  };

  if (!started) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <button onClick={onBack} className="measure-back">← 메뉴</button>
          <h2 className="measure-title">자세·체형 측정</h2>
          <span className="w-12" />
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">촬영 방식을 선택하세요</p>
          <button
            onClick={() => beginMeasure('auto')}
            className="w-full rounded-xl bg-amber-500 px-4 py-4 text-left active:scale-[0.99] transition">
            <p className="text-base font-black text-slate-950">자동 촬영 (권장)</p>
            <p className="mt-0.5 text-xs font-bold text-slate-900/80">
              정면 → 왼쪽 → 후면 → 오른쪽 순서. 면이 인식되면 3초 후 자동 촬영됩니다.
            </p>
          </button>
          <button
            onClick={() => beginMeasure('manual')}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-4 py-4 text-left active:scale-[0.99] transition">
            <p className="text-base font-black text-white">수동 촬영</p>
            <p className="mt-0.5 text-xs font-bold text-slate-500 dark:text-slate-400">
              원하는 면만 골라 직접 버튼으로 촬영합니다.
            </p>
          </button>
        </div>

        {/* 수동 모드용 면 선택 (자동은 4면 고정) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="mb-2 text-xs font-bold text-slate-500 dark:text-slate-400">수동 촬영 시 측정할 면</p>
          <div className="flex flex-wrap gap-2">
            {VIEW_STEPS.map((step) => {
              const selected = !!selectedViews[step.key];
              return (
                <button
                  key={step.key}
                  type="button"
                  onClick={() => toggleView(step.key)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-black ${
                    selected
                      ? 'border-amber-400 bg-amber-400 text-slate-950'
                      : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {selected ? '✓ ' : ''}{step.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            ※ 최소 1개 면은 선택되어야 합니다. 자동 촬영은 4면 모두 진행합니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
    <CameraStage
      videoRef={videoRef}
      canvasRef={canvasRef}
      status={status}
      error={error}
      onClose={onBack}
      tappable={false}
      topBar={
        <div className="w-full text-right">
          <p className="text-sm font-black text-white">자세·체형 측정</p>
          <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
            {member?.name || '회원 미선택'} · {bodyInfo.heightCm ? `${bodyInfo.heightCm}cm` : '키 미입력'} · {bodyInfo.actualAge ? `${bodyInfo.actualAge}세` : '나이 미입력'}
          </p>
          <div className="mt-2 flex flex-wrap justify-end gap-1">
            {VIEW_STEPS.map((step) => {
              const selected = !!selectedViews[step.key];
              const captured = !!captures[step.key];
              const active = activeStep.key === step.key;
              return (
                <button
                  key={step.key}
                  type="button"
                  onClick={() => toggleView(step.key)}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-black ${
                    active
                      ? 'border-amber-300 bg-amber-400 text-slate-950'
                      : selected
                      ? 'border-white/25 bg-black/45 text-white'
                      : 'border-white/10 bg-black/20 text-white/35'
                  }`}
                >
                  {captured ? '✓ ' : ''}{step.short}
                </button>
              );
            })}
          </div>
          {!bodyInfo.heightCm && <p className="mt-1 text-[10px] text-red-700 dark:text-red-300">신체정보에서 키를 입력하면 mm 편차 정확도가 올라갑니다.</p>}
        </div>
      }
      controls={
        captureMode === 'auto' ? (
          // 자동 인식이 안 될 때를 대비한 '강제 촬영' 버튼.
          // 카운트다운 중이 아니고 전신이 보이면, 누르는 즉시 현재 면을 강제로 촬영한다.
          <button
            type="button"
            onClick={handleForceCapture}
            disabled={autoCountdown != null}
            className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-amber-300/70 bg-black/55 backdrop-blur active:scale-95 transition disabled:opacity-60"
          >
            {autoCountdown != null ? (
              <span className="font-black text-amber-700 dark:text-amber-300 leading-none" style={{ fontSize: '2.6rem' }}>
                {autoCountdown}
              </span>
            ) : (
              <span className="text-[10px] font-black text-white text-center leading-tight whitespace-pre-line">
                {`강제촬영\n${activeStep.short}`}
              </span>
            )}
          </button>
        ) : (
          <button
            onClick={handleCapture}
            disabled={status !== 'running' || !isFullBodyVisible(latestLandmarksRef.current)}
            className="h-20 w-20 rounded-full border-4 border-white bg-amber-500 text-xs font-black text-slate-950 shadow-lg disabled:bg-slate-300 dark:disabled:bg-slate-600 disabled:text-slate-600 dark:disabled:text-slate-300"
          >
            {activeStep.short}
            <br />
            측정
          </button>
        )
      }
    >
      <>
      <div className="mx-auto max-w-md space-y-2">
        <div className="flex justify-center gap-1">
          {selectedSteps.map((step, index) => (
            <span
              key={step.key}
              className={`h-2 rounded-full transition-all ${
                captures[step.key] ? 'w-6 bg-emerald-400' : index === activeIndex ? 'w-6 bg-amber-400' : 'w-2 bg-white/30'
              }`}
            />
          ))}
        </div>
        {/* 측정 중에는 점수·체형나이·CoG 를 노출하지 않는다(촬영 후 결과·리포트에서만 확인). */}
        {captureMode === 'auto' && (
          <div className="flex flex-col items-center gap-1.5">
            <span className={`rounded-full px-3 py-1 text-[11px] font-black ${
              lockView
                ? 'bg-amber-400 text-slate-950'
                : detectedView === activeStep.key
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-black/55 text-white/80 border border-white/15'
            }`}>
              {lockView
                ? `면 고정: ${activeStep.label}`
                : `인식: ${VIEW_STEPS.find((s) => s.key === detectedView)?.label || '—'}${detectedView === activeStep.key ? ' ✓' : ''}`}
            </span>
            <button
              type="button"
              onClick={() => { setLockView((v) => !v); holdStartRef.current = 0; viewVoterRef.current.reset(); }}
              className={`rounded-full px-3 py-1 text-[11px] font-bold border transition-colors ${
                lockView
                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                  : 'bg-black/40 border-white/20 text-white/70 hover:border-amber-400/50'
              }`}>
              {lockView ? '✓ 선택한 면으로 강제 촬영 중 (해제)' : '인식이 안 되면 → 선택한 면으로 강제 촬영'}
            </button>
          </div>
        )}
        <div className="rounded-2xl border border-white/10 bg-black/55 px-4 py-3 text-center text-sm font-bold text-white backdrop-blur">
          <span className="text-amber-700 dark:text-amber-300">{activeStep.label}</span> · {guide}
        </div>
      </div>

      {/* 자동 촬영 3초 카운트다운 — 화면 중앙 큰 숫자 */}
      {autoCountdown != null && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center">
          <div className="flex h-44 w-44 items-center justify-center rounded-full bg-black/55 backdrop-blur-sm ring-4 ring-amber-300/80 animate-pulse">
            <span className="font-black text-amber-700 dark:text-amber-300 leading-none" style={{ fontSize: '7rem' }}>
              {autoCountdown}
            </span>
          </div>
        </div>
      )}
      </>
    </CameraStage>
    </>
  );
}

function LiveMetric({ label, value, tone = 'amber' }) {
  const toneClass = {
    emerald: 'text-emerald-700 dark:text-emerald-300 border-emerald-400/30',
    amber: 'text-amber-700 dark:text-amber-300 border-amber-400/30',
    red: 'text-red-700 dark:text-red-300 border-red-400/30',
  }[tone] || 'text-amber-700 dark:text-amber-300 border-amber-400/30';
  return (
    <div className={`rounded-xl border bg-black/55 px-2 py-2 text-center backdrop-blur ${toneClass}`}>
      <p className="text-[10px] font-bold text-white/60">{label}</p>
      <p className="mt-0.5 text-base font-black tabular-nums">{value}</p>
    </div>
  );
}

function buildReport({ member, bodyInfo, captures, selectedSteps }) {
  const primaryCapture = captures.front || selectedSteps.map((step) => captures[step.key]).find(Boolean);
  const perView = {};
  selectedSteps.forEach((step) => {
    const capture = captures[step.key];
    if (!capture) return;
    perView[step.key] = {
      label: step.label,
      capturedAt: capture.capturedAt,
      landmarks: capture.landmarks,
      analysis: capture.analysis,
      snapshotUrl: capture.snapshotUrl || '',
      thumbUrl: capture.thumbUrl || '',
    };
  });

  // 화면 표시용 면별 스냅샷(사진+스켈레톤 점검용). snapshotUrl 은 로컬 ObjectURL 이라
  // 저장 페이로드(savePayload)에서는 제외된다(localPreviewUrl 와 동일 처리).
  const perViewSnapshots = selectedSteps
    .map((step) => {
      const capture = captures[step.key];
      if (!capture) return null;
      return { key: step.key, label: step.label, snapshotUrl: capture.snapshotUrl || '', thumbUrl: capture.thumbUrl || '', landmarks: capture.landmarks, analysis: capture.analysis };
    })
    .filter(Boolean);

  // [버그 수정 2026-09-22] 여러 면을 찍어도 헤드라인 점수/체형나이/findings가
  // 대표 1개 면(front)만 반영해 "일괄적으로 나온다"는 문제 — 캡처된 모든 면을
  // 합쳐 시상면(측면)·관상면(정면) 지표를 각각 맞는 면에서 가져온 헤드라인을 쓴다.
  const perViewAnalysisMap = Object.fromEntries(Object.entries(perView).map(([key, value]) => [key, value.analysis]));
  const mergedAnalysis = mergePostureViews(perViewAnalysisMap, { actualAge: bodyInfo.actualAge }) || primaryCapture?.analysis;

  return {
    kind: 'posture',
    member: member ? { id: member.id, name: member.name } : null,
    memberId: member?.id || null,
    memberName: member?.name || '',
    measurementRound: 1,
    pairKey: member?.id ? `${member.id}_posture` : 'posture_unassigned',
    phase: 'multi_view',
    measuredAt: new Date().toISOString(),
    recordedAt: todayYMD(),
    heightCm: bodyInfo.heightCm,
    actualAge: bodyInfo.actualAge,
    sex: member?.sex || member?.gender || null,
    birthDate: member?.birthDate || null,
    isVirtualMember: member?.isVirtual === true,
    ageGroup: classifyPostureAgeGroup(bodyInfo.actualAge),
    view: primaryCapture?.view || 'front',
    viewsMeasured: selectedSteps.map((step) => step.key),
    imageUrl: '',
    image_urls: { front: '', side_left: '', side_right: '', back: '', current: { front: '', side_left: '', side_right: '', back: '' }, before: {} },
    rawLandmarks: primaryCapture?.landmarks || [],
    needsReview: selectedSteps.some((step) => captures[step.key]?.needsReview) || undefined,
    reviewViews: selectedSteps.filter((step) => captures[step.key]?.needsReview).map((step) => step.key),
    viewLandmarks: Object.fromEntries(Object.entries(perView).map(([key, value]) => [key, value.landmarks])),
    perViewAnalysis: perViewAnalysisMap,
    viewThumbs: Object.fromEntries(Object.entries(perView).filter(([, v]) => v.thumbUrl).map(([k, v]) => [k, v.thumbUrl])),
    perViewSnapshots, // 화면 전용 (저장 시 제외)
    analysis: mergedAnalysis,
    postureScore: mergedAnalysis?.score ?? null,
    bodyAge: mergedAnalysis?.bodyAge ?? null,
    summaryComment: mergedAnalysis?.summaryComment || '',
    comparison: {},
    localPreviewUrl: primaryCapture?.snapshotUrl || '',
  };
}

function drawSkeleton(canvas, video, landmarks, viewKey) {
  if (!canvas || !video) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  if (!landmarks) return;
  if (!isSkeletonEnabled()) return; // OFF: 오버레이 미표시(자세 분석 계산은 계속)

  const mapper = objectContainMapper(video, width, height);
  ctx.strokeStyle = 'rgba(52,211,153,0.88)';
  ctx.lineWidth = 2.25;
  ctx.lineCap = 'round';
  BONES.forEach(([a, b]) => {
    const pa = landmarks[a];
    const pb = landmarks[b];
    if (!isVisible(pa) || !isVisible(pb)) return;
    ctx.beginPath();
    ctx.moveTo(mapper.x(pa), mapper.y(pa));
    ctx.lineTo(mapper.x(pb), mapper.y(pb));
    ctx.stroke();
  });

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  [11, 12, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32].forEach((index) => {
    const point = landmarks[index];
    if (!isVisible(point)) return;
    ctx.beginPath();
    ctx.arc(mapper.x(point), mapper.y(point), 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // ── 정면/후면: 양 발목 중점 수직 중심선 ──
  if (viewKey === 'front' || viewKey === 'back') {
    drawAnkleMidCenterLine(ctx, landmarks, mapper);
    drawFrontalImbalanceMarkers(ctx, landmarks, mapper);
  }
  // ── 정면: 눈·코·귀 위치 + 머리 기울기(roll)/회전(yaw) ──
  if (viewKey === 'front') {
    drawFrontHeadAlignment(ctx, landmarks, mapper);
  }
  // ── 후면: 귀만 사용(코·눈은 추정값이라 제거), 양 귀로 머리 기울기 ──
  if (viewKey === 'back') {
    drawBackHeadAlignment(ctx, landmarks, mapper);
  }

  // ── 측면(좌/우) 전용: 관절 정렬 기준선 + 거북목 기울기선 + 발목 중심선 ──
  if (viewKey === 'left' || viewKey === 'right') {
    drawSideReferenceLines(ctx, landmarks, mapper, viewKey);
  }
}

// 정면/후면 좌우 불균형 마커(라이브): 어깨·골반 높이차 원, 무릎 외반/내반 화살표.
// 측정 중에는 mm 환산 분석을 돌리지 않으므로(측정 정직성: 결과는 촬영 시 1회),
// 화면 좌표(normalized y) 차이로만 임계 판정해 가벼운 시각 피드백을 준다.
function drawFrontalImbalanceMarkers(ctx, lm, mapper) {
  const drawArrowL = (fromX, fromY, toX, toY, color) => {
    ctx.save();
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(fromX, fromY); ctx.lineTo(toX, toY); ctx.stroke();
    const ang = Math.atan2(toY - fromY, toX - fromX); const head = 10;
    ctx.beginPath();
    ctx.moveTo(toX, toY);
    ctx.lineTo(toX - head * Math.cos(ang - Math.PI / 6), toY - head * Math.sin(ang - Math.PI / 6));
    ctx.lineTo(toX - head * Math.cos(ang + Math.PI / 6), toY - head * Math.sin(ang + Math.PI / 6));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  };
  const ring = (cx, cy, rad, color) => {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  };
  const lab = (text, x, y, color) => {
    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    const w = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(x - 4, y - 14, w + 8, 18);
    ctx.fillStyle = color; ctx.fillText(text, x, y);
    ctx.restore();
  };
  const ORANGE = 'rgba(251,146,60,0.95)';
  const RED = 'rgba(248,113,113,0.95)';

  // 어깨 높이차: normalized y 차이 0.012 이상이면 강조
  const lSh = lm[11]; const rSh = lm[12];
  if (isVisible(lSh) && isVisible(rSh)) {
    const dy = Math.abs(lSh.y - rSh.y);
    if (dy >= 0.012) {
      const higher = lSh.y <= rSh.y ? lSh : rSh;
      const hx = mapper.x(higher); const hy = mapper.y(higher);
      ring(hx, hy, 16, ORANGE);
      lab('어깨 높이차', hx + 18, hy - 6, ORANGE);
    }
  }
  // 골반 높이차
  const lHip = lm[23]; const rHip = lm[24];
  if (isVisible(lHip) && isVisible(rHip)) {
    const dy = Math.abs(lHip.y - rHip.y);
    if (dy >= 0.012) {
      const higher = lHip.y <= rHip.y ? lHip : rHip;
      const hx = mapper.x(higher); const hy = mapper.y(higher);
      ring(hx, hy, 16, ORANGE);
      lab('골반 높이차', hx + 18, hy + 4, ORANGE);
    }
  }
  // 무릎 외반(X)/내반(O): 무릎 간격 대비 발목 간격으로 추정
  const lKnee = lm[25]; const rKnee = lm[26];
  const la = lm[27]; const ra = lm[28];
  if (isVisible(lKnee) && isVisible(rKnee) && isVisible(la) && isVisible(ra)) {
    const kneeGap = Math.abs(lKnee.x - rKnee.x);
    const ankleGap = Math.abs(la.x - ra.x) || 1e-6;
    const ratio = kneeGap / ankleGap;
    const LK = { x: mapper.x(lKnee), y: mapper.y(lKnee) };
    const RK = { x: mapper.x(rKnee), y: mapper.y(rKnee) };
    const midY = (LK.y + RK.y) / 2;
    if (ratio < 0.55) {
      // 무릎이 안쪽으로 모임 → 외반(X자)
      drawArrowL(LK.x - 26, midY, LK.x, midY, RED);
      drawArrowL(RK.x + 26, midY, RK.x, midY, RED);
      lab('무릎 외반(X)', Math.min(LK.x, RK.x) - 26, midY - 8, RED);
    } else if (ratio > 1.5) {
      // 무릎이 바깥으로 벌어짐 → 내반(O자)
      drawArrowL(LK.x, midY, LK.x - 26, midY, RED);
      drawArrowL(RK.x, midY, RK.x + 26, midY, RED);
      lab('무릎 내반(O)', Math.min(LK.x, RK.x) - 26, midY - 8, RED);
    }
  }
}

// 정면/후면 중심선: 양 발목 중점을 지나는 수직선.
function drawAnkleMidCenterLine(ctx, lm, mapper) {
  const la = lm[27]; const ra = lm[28];
  if (!isVisible(la) || !isVisible(ra)) return;
  const cx = (mapper.x(la) + mapper.x(ra)) / 2;
  const topY = mapper.y(lm[0] || lm[11]) - 20; // 머리 위쪽
  const botY = Math.max(mapper.y(la), mapper.y(ra)) + 14;
  ctx.save();
  ctx.strokeStyle = 'rgba(125,211,252,0.85)'; // sky
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(cx, topY);
  ctx.lineTo(cx, botY);
  ctx.stroke();
  // 발목 중점 마커
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(125,211,252,1)';
  ctx.beginPath();
  ctx.arc(cx, (mapper.y(la) + mapper.y(ra)) / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// 정면 머리 정렬: 눈·코·귀 점 + 머리 좌우 기울기(roll) + 머리 회전(yaw).
function drawFrontHeadAlignment(ctx, lm, mapper) {
  const nose = lm[0];
  const lEye = lm[2]; const rEye = lm[5];
  const lEar = lm[7]; const rEar = lm[8];
  // 얼굴 점
  ctx.save();
  ctx.fillStyle = 'rgba(52,211,153,0.95)';
  [nose, lEye, rEye, lEar, rEar].forEach((p) => {
    if (!isVisible(p)) return;
    ctx.beginPath();
    ctx.arc(mapper.x(p), mapper.y(p), 3, 0, Math.PI * 2);
    ctx.fill();
  });
  // 머리 기울기(roll): 양 눈(없으면 양 귀) 연결선의 수평 대비 각도
  const pairA = (isVisible(lEye) && isVisible(rEye)) ? [lEye, rEye] : (isVisible(lEar) && isVisible(rEar) ? [lEar, rEar] : null);
  if (pairA) {
    const [l, r] = pairA;
    const lx = mapper.x(l); const ly = mapper.y(l);
    const rx = mapper.x(r); const ry = mapper.y(r);
    ctx.strokeStyle = 'rgba(250,204,21,0.95)';
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(rx, ry); ctx.stroke();
    const rollDeg = Math.round(Math.atan2(ry - ly, rx - lx) * 180 / Math.PI);
    ctx.fillStyle = 'rgba(250,204,21,1)';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(`머리 기울기 ${Math.abs(rollDeg)}°`, Math.min(lx, rx), Math.min(ly, ry) - 8);
  }
  // 머리 회전(yaw): 코가 양 눈/귀 중심에서 좌우로 치우친 정도
  if (isVisible(nose) && pairA) {
    const [l, r] = pairA;
    const midX = (mapper.x(l) + mapper.x(r)) / 2;
    const span = Math.abs(mapper.x(r) - mapper.x(l)) || 1;
    const yawRatio = (mapper.x(nose) - midX) / (span / 2); // -1~1
    const yawPct = Math.round(Math.abs(yawRatio) * 100);
    ctx.strokeStyle = 'rgba(248,113,113,0.8)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(midX, mapper.y(nose));
    ctx.lineTo(mapper.x(nose), mapper.y(nose));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(248,113,113,1)';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText(`머리 회전 ${yawPct}%`, mapper.x(nose) + 6, mapper.y(nose) + 4);
  }
  ctx.restore();
}

// 후면 머리 정렬: 귀만 사용(코·눈은 추정이라 제거). 양 귀로 머리 기울기만 표시.
function drawBackHeadAlignment(ctx, lm, mapper) {
  const lEar = lm[7]; const rEar = lm[8];
  if (!isVisible(lEar) || !isVisible(rEar)) return;
  ctx.save();
  // 귀 점만
  ctx.fillStyle = 'rgba(52,211,153,0.95)';
  [lEar, rEar].forEach((p) => {
    ctx.beginPath();
    ctx.arc(mapper.x(p), mapper.y(p), 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  // 머리 기울기(양 귀 연결선)
  const lx = mapper.x(lEar); const ly = mapper.y(lEar);
  const rx = mapper.x(rEar); const ry = mapper.y(rEar);
  ctx.strokeStyle = 'rgba(250,204,21,0.95)';
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(rx, ry); ctx.stroke();
  const rollDeg = Math.round(Math.atan2(ry - ly, rx - lx) * 180 / Math.PI);
  ctx.fillStyle = 'rgba(250,204,21,1)';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`머리 기울기 ${Math.abs(rollDeg)}°`, Math.min(lx, rx), Math.min(ly, ry) - 8);
  ctx.restore();
}

// 측면 기준선: 카메라를 향한(앞쪽) 어깨·고관절·무릎·발목을 한 줄로 잇는
// 정렬 기준선과, 발목에서 올린 수직 기준선(plumb line), 귀-어깨 거북목 각도선.
function drawSideReferenceLines(ctx, lm, mapper, viewKey) {
  // 측면에서는 카메라에 가까운 쪽 관절을 사용. BlazePose z 가 더 작은(가까운) 쪽.
  const pick = (leftIdx, rightIdx) => {
    const L = lm[leftIdx]; const R = lm[rightIdx];
    if (isVisible(L) && isVisible(R)) {
      return ((L.z ?? 0) <= (R.z ?? 0)) ? L : R;
    }
    return isVisible(L) ? L : (isVisible(R) ? R : null);
  };
  const ear = pick(7, 8);          // 귓구멍
  const shoulder = pick(11, 12);   // 어깨관절
  const hip = pick(23, 24);        // 고관절
  const knee = pick(25, 26);       // 무릎관절
  const ankle = pick(27, 28);      // 발목관절

  const chain = [shoulder, hip, knee, ankle].filter(isVisible);
  if (chain.length >= 2) {
    // 정렬 기준선 (어깨→고관절→무릎→발목)
    ctx.save();
    ctx.strokeStyle = 'rgba(250,204,21,0.95)'; // amber
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(mapper.x(chain[0]), mapper.y(chain[0]));
    chain.slice(1).forEach((p) => ctx.lineTo(mapper.x(p), mapper.y(p)));
    ctx.stroke();
    ctx.restore();

    // 발목(외측 복사뼈) 기준 수직 중심선
    if (isVisible(ankle)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(125,211,252,0.85)'; // sky
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 6]);
      const ax = mapper.x(ankle);
      const topY = mapper.y(ear || shoulder || chain[0]) - 24;
      const botY = mapper.y(ankle) + 12;
      ctx.beginPath();
      ctx.moveTo(ax, topY);
      ctx.lineTo(ax, botY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(125,211,252,1)';
      ctx.beginPath();
      ctx.arc(ax, mapper.y(ankle), 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText('발목 중심선', ax + 6, botY - 2);
      ctx.restore();
    }

    // 관절 강조 포인트
    ctx.save();
    ctx.fillStyle = 'rgba(250,204,21,1)';
    [shoulder, hip, knee, ankle].forEach((p) => {
      if (!isVisible(p)) return;
      ctx.beginPath();
      ctx.arc(mapper.x(p), mapper.y(p), 5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  // 귀-어깨 거북목 기울기선 + 각도 라벨
  if (isVisible(ear) && isVisible(shoulder)) {
    ctx.save();
    ctx.strokeStyle = 'rgba(248,113,113,0.95)'; // red
    ctx.lineWidth = 2.5;
    ctx.setLineDash([]);
    const ex = mapper.x(ear); const ey = mapper.y(ear);
    const sx = mapper.x(shoulder); const sy = mapper.y(shoulder);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    // 수직선 대비 전방 기울기 각도(0=수직, 클수록 거북목)
    const dx = ex - sx; const dy = sy - ey; // 위로 갈수록 dy>0
    const tiltDeg = Math.round(Math.abs(Math.atan2(dx, Math.max(1, dy)) * 180 / Math.PI));
    ctx.fillStyle = 'rgba(248,113,113,1)';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(`목 기울기 ${tiltDeg}°`, ex + 8, ey - 6);
    // 어깨 기준 수직 참조선
    ctx.strokeStyle = 'rgba(248,113,113,0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, sy - Math.abs(sy - ey) - 10);
    ctx.stroke();
    ctx.restore();
  }
}

// 후면 코·눈 정제는 postureMath.sanitizeBackLandmarks 사용.

function objectContainMapper(video, width, height) {
  const vw = video?.videoWidth || width;
  const vh = video?.videoHeight || height;
  const scale = Math.min(width / vw, height / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  const ox = (width - drawW) / 2;
  const oy = (height - drawH) / 2;
  return {
    x: (point) => ox + point.x * drawW,
    y: (point) => oy + point.y * drawH,
  };
}

function safeFilePart(value, fallback = '회원') {
  return String(value || fallback).replace(/[\\/:*?"<>|]+/g, '_');
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

async function buildPostureSnapshotFiles(snapshots, member) {
  const baseName = safeFilePart(member?.name, '회원');
  const files = await Promise.all(
    (snapshots || []).map(async (item) => {
      try {
        const label = safeFilePart(item.label || item.key || '측정면', '측정면');
        return await createPostureSnapshotFile(item, `몸가짐_${baseName}_자세_${label}.jpg`);
      } catch (e) {
        return null;
      }
    }),
  );
  return files.filter(Boolean);
}

async function createPostureSnapshotFile(item, filename) {
  const img = await loadImageElement(item.snapshotUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, width, height);
  drawPostureSnapshotOverlay(ctx, item.landmarks, item.analysis, item.key, width, height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new Error('snapshot export failed');
  return new File([blob], filename, { type: 'image/jpeg' });
}

function captureVideoSnapshot(video, rotationDeg = 0, maxWidth = 0, quality = 0.82) {
  if (!video?.videoWidth || !video?.videoHeight) return '';
  const swapped = rotationDeg === 90 || rotationDeg === 270;
  const canvas = document.createElement('canvas');
  // [2026-08-02] 회전 보정: 90/270에서는 실제 저장될 사진의 가로/세로가 원본
  // 비디오와 반대가 된다(세로로 서 있는 사람 → 원본은 가로로 눕게 들어옴).
  let cw = swapped ? video.videoHeight : video.videoWidth;
  let ch = swapped ? video.videoWidth : video.videoHeight;
  if (maxWidth && cw > maxWidth) { ch = Math.round((ch / cw) * maxWidth); cw = maxWidth; }
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  // drawVideoCover가 recordAspect.js의 rotateLandmarksNormalized와 동일한 회전
  // 방향 규약을 쓰므로, 이 사진 위에 (역시 회전 보정된) 랜드마크를 그대로
  // x*width, y*height 로 겹쳐도 어긋나지 않는다.
  if (!drawVideoCover(ctx, video, canvas.width, canvas.height, rotationDeg)) return '';
  return canvas.toDataURL('image/jpeg', quality);
}

function isFullBodyVisible(landmarks) {
  if (!Array.isArray(landmarks)) return false;
  return [11, 12, 23, 24, 25, 26, 27, 28].every((index) => isVisible(landmarks[index], 0.35));
}

function isOneSideBodyVisible(landmarks) {
  if (!Array.isArray(landmarks)) return false;
  return [[11, 12], [23, 24], [25, 26], [27, 28]].every(([l, r]) => isVisible(landmarks[l], 0.35) || isVisible(landmarks[r], 0.35));
}

function isVisible(point, threshold = 0.3) {
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y) && (point.visibility == null || point.visibility >= threshold);
}

function scoreTone(score) {
  if (score == null) return 'amber';
  if (score >= 80) return 'emerald';
  if (score >= 65) return 'amber';
  return 'red';
}

function getAge(birthDate) {
  if (!birthDate) return null;
  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age > 0 ? age : null;
}
