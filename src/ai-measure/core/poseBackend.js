import { recordRecognitionFrame } from './recognitionStats';
import { recordCaptureFrame, setCaptureDelegate } from './captureQuality';
import { setFrameAspect, getFrameAspect } from './geometry';
import { FRONT_PERSON_MAX_POSES, createFrontPersonPicker } from './frontPerson';
// ai-measure/core/poseBackend.js
// MediaPipe PoseLandmarker(Tasks Vision)를 CDN에서 런타임 로드해 1회 초기화한다.
// xlsx(loadXlsx.js)와 동일한 전략: package.json 의존성으로 넣지 않아 Cloudflare
// 빌드를 가볍게 유지하고, 보행 분석을 실제로 쓸 때만 브라우저에서 받아온다.
//
// 반환 landmark 규약은 gaitBiomechanics 가 기대하는 형태와 동일하다:
//   Array<{ x, y, z?, visibility }>  (BlazePose 33점, x·y 는 0~1 정규화)
// MediaPipe 결과의 result.landmarks[0] 가 바로 이 형태이므로 그대로 쓴다.
//
// ⚠ 중요한 함정 2가지(실측 확인):
//  1) 동적 import 는 반드시 '패키지 루트'에서 해야 named export 가 나온다.
//     '.../vision_bundle.mjs' 를 직접 import 하면 export 가 비어 조용히 실패한다.
//     → 카메라는 켜지지만 detectForVideo 가 아무것도 안 돌려주는 증상.
//  2) 버전은 핀 고정(@latest 는 깨질 수 있음). GPU delegate 실패 시 CPU 폴백.

let _visionPromise = null;
let _landmarker = null;
const _frontPicker = createFrontPersonPicker();

// 버전 핀 고정 (production 안전). 패키지 '루트'에서 import.
const TV_VERSION = '0.10.14';
const TV_ROOT = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TV_VERSION}`;
const WASM_ROOT = `${TV_ROOT}/wasm`;
// 모델 등급별 URL. 정확도: lite < full < heavy, 속도(빠름): lite > full > heavy.
// full = 정확도/속도 균형(권장). heavy = 최고 정확도(최신 고사양 폰).
const MODEL_URLS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task',
  heavy: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task',
};
// 기본 등급: full (lite보다 관절 위치 정확, 대부분 폰에서 실시간 가능)
let _modelTier = 'full';

async function _createWithDelegate(PoseLandmarker, FilesetResolver, numPoses, delegate) {
  const fileset = await FilesetResolver.forVisionTasks(WASM_ROOT);
  const modelUrl = MODEL_URLS[_modelTier] || MODEL_URLS.full;
  return PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: 'VIDEO',
    numPoses: Math.max(numPoses, FRONT_PERSON_MAX_POSES), // 여러 명이 잡히면 맨 앞 1명만 쓴다(frontPerson.js)
    // 검출/추적 신뢰도 하한 — 너무 낮으면 노이즈, 너무 높으면 미검출.
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

/**
 * PoseLandmarker 를 VIDEO 모드로 1회 생성. 이미 만들어졌으면 캐시 반환.
 * GPU 실패 시 CPU 로 자동 폴백.
 *
 * [2026-07-30] 키오스크 로딩 속도 개선: 예전엔 화면을 나갈 때마다
 * closePoseLandmarker() 를 호출해서, 회원이 바뀔 때마다(=측정 화면 재진입마다)
 * CDN에서 모델을 통째로 다시 받아와 초기화했다(로딩이 길다는 불만의 원인).
 * 이제 화면 언마운트 시 더 이상 자동으로 닫지 않는다 — 브라우저 탭이 켜져
 * 있는 한(하루 종일 켜두는 키오스크 PC 특성상) 모델을 계속 재사용해, 첫
 * 로딩 이후로는 화면 진입이 즉시 된다. 카메라 스트림 자체(진짜 매번 새로
 * 열어야 하는 것)는 이 캐시와 무관하게 화면마다 정상적으로 열고 닫는다.
 * @param {object} opts  { numPoses=1, modelTier='full'|'lite'|'heavy' }
 */
export async function loadPoseLandmarker(opts = {}) {
  const { numPoses = 1, modelTier } = opts;
  // 이미 다른 등급으로 캐시돼 있으면 재사용하지 않고 새로 올린다(정확도 등급 불일치 방지).
  if (modelTier && MODEL_URLS[modelTier] && modelTier !== _modelTier && (_landmarker || _visionPromise)) {
    closePoseLandmarker();
  }
  if (_landmarker) return _landmarker;
  if (_visionPromise) return _visionPromise;

  if (modelTier && MODEL_URLS[modelTier]) _modelTier = modelTier;
  _visionPromise = (async () => {
    // ✅ 패키지 루트에서 import (vision_bundle.mjs 직접 import 금지)
    const vision = await import(/* @vite-ignore */ TV_ROOT);
    const { FilesetResolver, PoseLandmarker } = vision;
    if (!FilesetResolver || !PoseLandmarker) {
      throw new Error('MediaPipe named export 로드 실패 (CDN 경로 확인 필요)');
    }
    try {
      _landmarker = await _createWithDelegate(PoseLandmarker, FilesetResolver, numPoses, 'GPU');
      setCaptureDelegate('GPU');
    } catch (gpuErr) {
      // 일부 모바일/브라우저는 GPU delegate 실패 → CPU 폴백(이제 화면 신호등에 '느린 모드'로 표시)
      _landmarker = await _createWithDelegate(PoseLandmarker, FilesetResolver, numPoses, 'CPU');
      setCaptureDelegate('CPU');
    }
    return _landmarker;
  })();

  try {
    return await _visionPromise;
  } catch (e) {
    _visionPromise = null;
    throw new Error(
      'AI 분석 모듈(MediaPipe)을 불러오지 못했습니다. 인터넷 연결을 확인하거나, ' +
      '카카오톡 등 앱 내 브라우저가 아닌 크롬·사파리에서 시도해 주세요.'
    );
  }
}

/**
 * 비디오 프레임 1장에서 포즈를 추론한다.
 * @param {HTMLVideoElement} video
 * @param {number} timestampMs  단조 증가해야 함(같은 값 2회 금지)
 * @returns {{ landmarks: Array<{x,y,z?,visibility}> } | null}
 */
export function detectPoseFrame(video, timestampMs) {
  if (!_landmarker || !video || video.readyState < 2) return null;
  const result = _landmarker.detectForVideo(video, timestampMs);
  const lm = _frontPicker.pick(result?.landmarks, getFrameAspect());
  // 측정 인식률 집계(2026-10): 검출 성공/실패를 프레임마다 센다. 판정 로직에는 영향 없음.
  try { recordRecognitionFrame(lm && lm.length ? lm : null); } catch (e) { /* 집계 실패는 무시 */ }
  // [촬영 품질 2026-11-16] 전신·거리·화질·프레임 속도 집계(화면 신호등·저장 품질 등급용). 판정 로직 영향 없음.
  try { recordCaptureFrame(lm && lm.length ? lm : null, video); } catch (e) { /* 집계 실패는 무시 */ }
  try { setFrameAspect(video.videoWidth || video.width, video.videoHeight || video.height); } catch (e) { /* 무시 */ }
  if (!lm || !lm.length) return null;
  return { landmarks: lm };
}


/** 자원 해제(언마운트 시). 다시 쓰려면 loadPoseLandmarker 재호출. */
export function closePoseLandmarker() {
  try { _landmarker?.close?.(); } catch (e) { /* noop */ }
  _landmarker = null;
  _visionPromise = null;
}

export function isPoseReady() {
  return !!_landmarker;
}

// ─────────────────────────────────────────────────────────────────────────────
// [2026-12-03] 3카메라용 독립 포즈 세션 (기존 단일 카메라 전역 인스턴스와 무관)
// VIDEO 모드 landmarker 는 타임스탬프가 단조 증가해야 해서, 서로 다른 카메라 영상을 한 인스턴스에
// 번갈아 넣으면 추적이 깨진다 → 카메라마다 인스턴스를 따로 만든다. 인식률·촬영품질 집계(전역)는 건드리지 않는다.
// 처리 fps 가 낮으면 modelTier 를 'lite' 로 낮춰 쓴다(옆 카메라만 'full' 권장).
// ─────────────────────────────────────────────────────────────────────────────
export async function createPoseSession({ modelTier = 'full', numPoses = 1 } = {}) {
  const vision = await import(/* @vite-ignore */ TV_ROOT);
  const { FilesetResolver, PoseLandmarker } = vision;
  if (!FilesetResolver || !PoseLandmarker) throw new Error('MediaPipe named export 로드 실패 (CDN 경로 확인 필요)');
  const fileset = await FilesetResolver.forVisionTasks(WASM_ROOT);
  const modelUrl = MODEL_URLS[modelTier] || MODEL_URLS.full;
  const make = (delegate) => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: 'VIDEO',
    numPoses: Math.max(numPoses, FRONT_PERSON_MAX_POSES), // 여러 명이면 맨 앞 1명(frontPerson.js)
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  let delegate = 'GPU';
  let lm;
  try { lm = await make('GPU'); } catch (gpuErr) { delegate = 'CPU'; lm = await make('CPU'); }
  const picker = createFrontPersonPicker();
  let lastTs = 0;
  return {
    delegate,
    /** @returns {{landmarks:Array}|null} 타임스탬프는 세션 안에서 자동으로 단조 증가 보정 */
    detect(video, timestampMs) {
      if (!video || video.readyState < 2) return null;
      let ts = Number.isFinite(timestampMs) ? timestampMs : performance.now();
      if (ts <= lastTs) ts = lastTs + 1;
      lastTs = ts;
      const result = lm.detectForVideo(video, ts);
      const aspect = (video.videoWidth || 1) / (video.videoHeight || 1);
      const pick = picker.pick(result?.landmarks, aspect);
      return pick && pick.length ? { landmarks: pick } : null;
    },
    close() { try { lm.close?.(); } catch (e) { /* noop */ } },
  };
}
