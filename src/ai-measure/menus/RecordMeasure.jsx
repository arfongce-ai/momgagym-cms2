// ai-measure/menus/RecordMeasure.jsx
// General video recording. Preview and saved video use the selected frame
// ratio at full quality (high resolution + bitrate).
import { useRef, useState, useEffect, useCallback } from 'react';
import { measureVideoFileName } from '../core/videoNaming';
import { boostedGain, whistle, primeAudio } from '../core/audioCue';
import { openMainCameraStream, refocusCameraStream } from '../core/cameraSelect';
import { formatStopwatch } from '../core/recordingOverlay';
import { pickRecorderMime } from '../core/recordSink';
import { nextPhase, firstPhase, phaseDurationSec } from '../core/intervalTimer';
import { loadPoseLandmarker, detectPoseFrame, isPoseReady, closePoseLandmarker } from '../core/poseBackend';
import { isSkeletonEnabled, subscribeSkeleton, useSkeletonOverlay } from '../core/skeletonPref';
import { isTrajectoryEnabled, subscribeTrajectory, useTrajectoryOverlay } from '../core/trajectoryPref';
import { angleDeg } from '../core/postureMath';
import { createSmoother, createAngleStabilizer, holdLowVisibility } from '../core/smoothing';
import SkeletonToggleChip from './SkeletonToggleChip';
import TrajectoryToggleChip from './TrajectoryToggleChip';

// 스켈레톤 뼈대(어깨~골반~사지) — 전신 스틱 피규어.
// [2026-08-02] 참고 영상(Live Analysis) 스타일 반영: 상체(빨강)·하체(초록) 2색으로
// 나눠 그린다 — 팔·어깨선~몸통(어깨-고관절)까지가 상체, 골반선 아래부터 하체.
const UPPER_BONES = [
  [11, 12], [11, 23], [12, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
];
const LOWER_BONES = [
  [23, 24],
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31],
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32],
];
const SKELETON_BONES = [...UPPER_BONES, ...LOWER_BONES];
const SKELETON_JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

// 랜드마크 좌표 EMA 계수. 작을수록 부드럽고(떨림↓) 반응이 느려진다.
// 다른 측정 화면은 0.28을 쓰지만, 일반영상녹화는 각도 숫자를 크게 띄워
// 보여주는 화면이라 떨림이 더 눈에 띄어 조금 더 세게 잡는다.
const SKELETON_SMOOTHING_ALPHA = 0.2;

// 실시간 관절각 표시(참고 영상 스타일) — [끝점A, 꼭짓점(각 표시 위치), 끝점B].
// 세 랜드마크가 모두 보일 때만 해당 각을 그린다.
const ANGLE_JOINTS = [
  [11, 13, 15], // 왼쪽 팔꿈치
  [12, 14, 16], // 오른쪽 팔꿈치
  [13, 11, 23], // 왼쪽 어깨
  [14, 12, 24], // 오른쪽 어깨
  [11, 23, 25], // 왼쪽 고관절
  [12, 24, 26], // 오른쪽 고관절
  [23, 25, 27], // 왼쪽 무릎
  [24, 26, 28], // 오른쪽 무릎
];

// [2026-08-05] 독립 함수로 뺀 이유: 순수 함수라 캔버스 없이 좌표만으로
// 유닛테스트할 수 있다(경계값 하나 잘못 잡으면 화면 가장자리에서 스켈레톤이
// 깜빡이거나, 반대로 밖으로 나간 부위가 계속 남아있는 미묘한 버그가 되기
// 쉽다). MediaPipe 신뢰도(.visibility)와 변환된 화면 좌표 둘 다 확인한다.
export function landmarkScreenPos(p, px, py, canvasW, canvasH, threshold = 0.35) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if (p.visibility != null && p.visibility < threshold) return null;
  const x = px(p), y = py(p);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const margin = Math.max(canvasW, canvasH) * 0.02;
  if (x < -margin || x > canvasW + margin || y < -margin || y > canvasH + margin) return null;
  return { x, y };
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 관절각 라벨(검은 둥근 배경 + 흰 글씨 "NN°") — 꼭짓점 바로 위에 띄운다.
function drawAngleLabel(ctx, x, y, angle, scale) {
  const text = `${angle}°`;
  const fontSize = Math.max(11, Math.round(13 * scale));
  ctx.font = `800 ${fontSize}px system-ui, sans-serif`;
  const padX = 6 * scale;
  const padY = 4 * scale;
  const textW = ctx.measureText(text).width;
  const boxW = textW + padX * 2;
  const boxH = fontSize + padY * 2;
  const boxX = x - boxW / 2;
  const boxY = y - boxH - 10 * scale;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.beginPath();
  roundRectPath(ctx, boxX, boxY, boxW, boxH, Math.min(6 * scale, boxH / 2));
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, boxX + padX, boxY + boxH / 2 + 0.5);
}

// 미리보기(object-cover)용: 정규화 좌표 → 화면 픽셀(크롭 보정).
function drawSkeletonCover(canvas, video, landmarks, stabilizer = null) {
  if (!canvas || !video) return;
  const cw = canvas.clientWidth || canvas.width;
  const ch = canvas.clientHeight || canvas.height;
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, cw, ch);
  if (!landmarks) return;
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const scale = Math.max(cw / vw, ch / vh);
  const dw = vw * scale, dh = vh * scale;
  const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
  const px = (p) => ox + p.x * dw;
  const py = (p) => oy + p.y * dh;
  const labelScale = Math.max(0.7, cw / 480);
  drawSkeletonPaths(ctx, landmarks, px, py, Math.max(2.5, cw / 200), Math.max(3, cw / 150), labelScale, stabilizer, cw, ch);
}

// 녹화 합성 캔버스용: drawCover 와 동일한 크롭으로 좌표를 맞춰 스켈레톤을 굽는다.
function drawSkeletonToRecordCover(ctx, video, landmarks, width, height, stabilizer = null) {
  if (!landmarks || !video) return;
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const sourceRatio = vw / vh;
  const targetRatio = width / height;
  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (sourceRatio > targetRatio) { sw = vh * targetRatio; sx = (vw - sw) / 2; }
  else { sh = vw / targetRatio; sy = (vh - sh) / 2; }
  // 정규화 좌표(0~1) → 원본 픽셀 → 크롭 오프셋 제거 → 출력 캔버스 픽셀
  const px = (p) => ((p.x * vw) - sx) / sw * width;
  const py = (p) => ((p.y * vh) - sy) / sh * height;
  const labelScale = Math.max(0.7, width / 480);
  drawSkeletonPaths(ctx, landmarks, px, py, Math.max(2.5, width / 220), Math.max(3, width / 170), labelScale, stabilizer, width, height);
}

function drawSkeletonPaths(ctx, landmarks, px, py, lineW, dotR, scale = 1, stabilizer = null, canvasW = 0, canvasH = 0) {
  // [2026-08-05] 화면에 실제로 보이는 랜드마크만 그린다. 예전엔 MediaPipe
  // 신뢰도(.visibility)만 확인했는데, 이 화면은 object-cover로 잘라서
  // 보여준다(px/py가 그 크롭 변환) — 카메라 원본에는 잡혀서 신뢰도가 높아도,
  // 세로 화면으로 자르면서 밖으로 밀려난 부위(예: 옆으로 뻗은 팔)는 변환된
  // 좌표가 캔버스 밖으로 나간다. 이런 점은 화면엔 안 보이는데 뼈대·관절점만
  // 떠 있어 부자연스러웠다. 좌표 변환을 한 번만 계산해 캐시하고, 캔버스
  // 범위(약간의 여유 포함) 밖이면 신뢰도와 무관하게 제외한다.
  const w = canvasW || ctx.canvas?.width || 0;
  const h = canvasH || ctx.canvas?.height || 0;
  const screenPos = new Map();
  const posOf = (idx) => {
    if (screenPos.has(idx)) return screenPos.get(idx);
    const result = landmarkScreenPos(landmarks[idx], px, py, w, h);
    screenPos.set(idx, result);
    return result;
  };

  // 시인성 개선: 뼈대·관절점 밑에 어두운 외곽선(halo)을 먼저 깔아, 배경이나 옷
  // 색이 스켈레톤 색과 비슷해도(초록 계열 바닥, 살구색 피부 등) 또렷이 보이게 한다.
  // 자막에 검은 테두리를 두르는 것과 같은 원리 — 색 자체를 진하게 하는 것보다
  // 어떤 배경에서도 일관되게 효과적이다.
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.lineWidth = lineW + 3 * scale;
  for (const [a, b] of SKELETON_BONES) {
    const pa = posOf(a), pb = posOf(b);
    if (!pa || !pb) continue;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }
  // 상체(빨강)·하체(초록) 2색 — 참고 스타일(Live Analysis)처럼 어느 사슬을
  // 보고 있는지 한눈에 구분되게 한다.
  ctx.lineWidth = lineW;
  const drawBoneGroup = (bones, color) => {
    ctx.strokeStyle = color;
    for (const [a, b] of bones) {
      const pa = posOf(a), pb = posOf(b);
      if (!pa || !pb) continue;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
  };
  drawBoneGroup(UPPER_BONES, 'rgba(248,113,113,0.95)');
  drawBoneGroup(LOWER_BONES, 'rgba(52,211,153,0.95)');

  for (const i of SKELETON_JOINTS) {
    const p = posOf(i);
    if (!p) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotR + 1.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, dotR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 관절각(팔꿈치·어깨·고관절·무릎) — 참고 이미지(움직임 분석 앱) 스타일로
  // 관절에 딱 붙은 작은 링이 아니라, 연결된 두 뼈대 길이에 비례한 "각도기"
  // 호를 그린다. 사람이 화면에 크게/작게 잡혀도 비율이 자연스럽게 맞도록,
  // 두 세그먼트 중 짧은 쪽 길이의 절반을 반지름으로 쓴다.
  // [2026-08-02] 항상 꽉 찬 원이 아니라, 두 뼈대가 실제로 벌어진 만큼만
  // 호로 그린다(각이 좁으면 호도 좁게, 거의 펴져 있으면 호가 원에 가깝게) —
  // 참고 이미지에서 각도마다 원의 "트인 정도"가 다른 것과 같은 원리.
  const ringLineW = Math.max(1.5, lineW * 0.6);
  for (const [ia, ib, ic] of ANGLE_JOINTS) {
    const aPos = posOf(ia), bPos = posOf(ib), cPos = posOf(ic);
    if (!aPos || !bPos || !cPos) continue;
    const angleRaw = angleDeg(landmarks[ia], landmarks[ib], landmarks[ic]);
    if (angleRaw == null) continue;
    // [2026-08-02] 표시되는 숫자는 안정화기를 한 번 더 거친다 — 좌표를 EMA로
    // 부드럽게 해도 세 점 사이 각도는 미세 떨림이 몇 도씩 증폭되어, 가만히
    // 있어도 숫자가 매 프레임 바뀌는 "예민함"으로 보였다.
    const angle = stabilizer
      ? stabilizer.stabilize(`${ia}-${ib}-${ic}`, angleRaw)
      : Math.round(angleRaw);
    if (angle == null) continue;
    const ax = aPos.x, ay = aPos.y;
    const bx = bPos.x, by = bPos.y;
    const cx = cPos.x, cy = cPos.y;
    const segA = Math.hypot(ax - bx, ay - by);
    const segC = Math.hypot(cx - bx, cy - by);
    const ringR = Math.max(dotR * 3, Math.min(Math.min(segA, segC) * 0.5, dotR * 16));
    // 화면(2D) 상에서 두 뼈대 방향 사이의 최단 호(=내각)를 구한다.
    const angA = Math.atan2(ay - by, ax - bx);
    const angC = Math.atan2(cy - by, cx - bx);
    let diff = angC - angA;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff <= -Math.PI) diff += Math.PI * 2;
    const ccw = diff < 0;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = ringLineW + 2 * scale;
    ctx.beginPath();
    ctx.arc(bx, by, ringR, angA, angC, ccw);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = ringLineW;
    ctx.beginPath();
    ctx.arc(bx, by, ringR, angA, angC, ccw);
    ctx.stroke();
    // 라벨은 관절점이 아니라 커진 호의 꼭대기를 기준으로 띄워, 큰 호일수록
    // 라벨과 겹치지 않고 바깥에 뜬다.
    drawAngleLabel(ctx, bx, by - ringR, angle, scale);
  }
}

// ── 손·발 궤적(잔상) — 스켈레톤과 별도 토글 ──
//  손목(15/16)·발목(27/28)의 최근 위치를 짧게 남겨 움직임 궤적을 보여준다.
//  촬영 시작부터 전체 누적이 아니라 최근 TRAIL_MAX_AGE_MS 동안의 위치만
//  유지하고, 오래된 점일수록 옅어지며 사라진다(잔상 방식 — 화면이 계속
//  복잡해지지 않도록).
const TRAIL_POINTS = { leftHand: 15, rightHand: 16, leftFoot: 27, rightFoot: 28 };
const TRAIL_MAX_AGE_MS = 1500;
const TRAIL_COLORS = {
  leftHand: [205, 46, 58],   // 손목 — #CD2E3A (먼셀 6.0R 4.5/14)
  rightHand: [205, 46, 58],
  leftFoot: [0, 71, 160],    // 발목 — #0047A0 (먼셀 5.0PB 3.0/12)
  rightFoot: [0, 71, 160],
};

function emptyTrail() {
  return { leftHand: [], rightHand: [], leftFoot: [], rightFoot: [] };
}

// 새로 검출된(스무딩된) 랜드마크 중 손목·발목 위치를 궤적 버퍼에 추가한다.
// 정규화 좌표(0~1)로 저장해 미리보기(cover)·녹화 합성 양쪽에서 재사용한다.
function pushTrailPoint(buffer, landmarks, now) {
  if (!landmarks) return;
  for (const [key, idx] of Object.entries(TRAIL_POINTS)) {
    const p = landmarks[idx];
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.visibility == null || p.visibility >= 0.35)) {
      buffer[key].push({ x: p.x, y: p.y, t: now });
    }
  }
}

// TRAIL_MAX_AGE_MS 보다 오래된 점은 버퍼에서 제거한다(잔상이 계속 자라지 않게).
function pruneTrail(buffer, now) {
  for (const key of Object.keys(buffer)) {
    const pts = buffer[key];
    let i = 0;
    while (i < pts.length && now - pts[i].t > TRAIL_MAX_AGE_MS) i += 1;
    if (i > 0) buffer[key] = pts.slice(i);
  }
}

// 궤적 선분을 그린다 — 최근 점일수록 진하고, 오래될수록 옅어진다.
function drawTrailSegments(ctx, buffer, px, py, now, lineW) {
  Object.entries(buffer).forEach(([key, pts]) => {
    if (!pts || pts.length === 0) return;
    const [r, g, b] = TRAIL_COLORS[key];
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const c = pts[i];
      const age = now - c.t;
      const alpha = Math.max(0, 1 - age / TRAIL_MAX_AGE_MS) * 0.85;
      if (alpha <= 0.02) continue;
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
      ctx.lineWidth = lineW;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(px(a), py(a));
      ctx.lineTo(px(c), py(c));
      ctx.stroke();
    }
    const last = pts[pts.length - 1];
    const lastAge = now - last.t;
    const dotAlpha = Math.max(0, 1 - lastAge / TRAIL_MAX_AGE_MS);
    if (dotAlpha > 0.05) {
      ctx.fillStyle = `rgba(${r},${g},${b},${dotAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px(last), py(last), lineW * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// 미리보기(object-cover)용 궤적 렌더. clear=true 면 캔버스를 먼저 비운다
// (스켈레톤이 꺼져 있어 이 함수가 유일한 오버레이일 때), clear=false 면
// drawSkeletonCover가 이미 그린 위에 겹쳐 그린다(스켈레톤+궤적 동시 ON).
function drawTrajectoryCover(canvas, video, buffer, clear = true) {
  if (!canvas || !video) return;
  const cw = canvas.clientWidth || canvas.width;
  const ch = canvas.clientHeight || canvas.height;
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext('2d');
  if (clear) ctx.clearRect(0, 0, cw, ch);
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const scale = Math.max(cw / vw, ch / vh);
  const dw = vw * scale, dh = vh * scale;
  const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
  const px = (p) => ox + p.x * dw;
  const py = (p) => oy + p.y * dh;
  drawTrailSegments(ctx, buffer, px, py, performance.now(), Math.max(3, cw / 140));
}

// 녹화 합성 캔버스용 — drawSkeletonToRecordCover와 동일한 크롭으로 좌표를
// 맞춰 궤적을 굽는다. createRecordedStream의 draw()는 매 프레임 배경을
// 새로 그리므로 별도 clear가 필요 없다.
function drawTrajectoryToRecordCover(ctx, video, buffer, width, height) {
  if (!video) return;
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const sourceRatio = vw / vh;
  const targetRatio = width / height;
  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (sourceRatio > targetRatio) { sw = vh * targetRatio; sx = (vw - sw) / 2; }
  else { sh = vw / targetRatio; sy = (vh - sh) / 2; }
  const px = (p) => ((p.x * vw) - sx) / sw * width;
  const py = (p) => ((p.y * vh) - sy) / sh * height;
  drawTrailSegments(ctx, buffer, px, py, performance.now(), Math.max(3, width / 160));
}

// 매 프레임 포즈 검출 — 스켈레톤/궤적 두 오버레이가 동일한 호출 방식을
// 공유하도록 뺀 헬퍼(중복 방지). 실패 시 null.
function detectPoseThisFrame(video, tsRef, gateRef = null) {
  try {
    // [2026-12-09] 화면 갱신(60~120Hz)마다 같은 카메라 프레임(30fps)을 또 추론하던 낭비 제거 — 새 프레임일 때만 검출.
    //  currentTime 이 멈춰 보이는 브라우저를 위해 90ms 넘게 같으면 그래도 한 번 돌린다.
    if (gateRef) {
      const now = performance.now(), vt = video.currentTime;
      if (vt === gateRef.current.vt && now - gateRef.current.at < 90) return null;
      gateRef.current = { vt, at: now };
    }
    const ts = Math.max(tsRef.current + 1, Math.round(performance.now()));
    tsRef.current = ts;
    const res = detectPoseFrame(video, ts);
    return res?.landmarks || null;
  } catch (e) {
    return null;
  }
}

const RECORD_FPS = 30;
const MAX_RECORD_SECONDS = 30;

// ── 화질 프리셋 ──
//  카톡 전송이 주 용도(짧은 영상 여러 개 즉시 전송)이므로 '표준'이 기본값.
//  카톡은 어차피 전송 시 720p급으로 재압축하므로, 그 이상 비트레이트는
//  용량만 커지고 수신 화질은 같다. 표준 10초 ≈ 4~5MB (기존 12Mbps ≈ 15MB).
const QUALITY_PRESETS = {
  standard: {
    label: '표준', hint: '카톡 전송 최적 · 10초 ≈ 4MB',
    videoBps: 3_500_000, audioBps: 96_000,
    size: { '3/4': { width: 720, height: 960 }, '1/1': { width: 720, height: 720 } },
  },
  high: {
    label: '고화질', hint: '세밀 확인용 · 10초 ≈ 10MB',
    videoBps: 8_000_000, audioBps: 128_000,
    size: { '3/4': { width: 1080, height: 1440 }, '1/1': { width: 1080, height: 1080 } },
  },
};
const QUALITY_STORAGE_KEY = 'momgagym.recordQuality';

function loadSavedQuality() {
  try {
    const v = localStorage.getItem(QUALITY_STORAGE_KEY);
    return QUALITY_PRESETS[v] ? v : 'standard';
  } catch { return 'standard'; }
}

function waitForVideoReady(video, timeoutMs = 7000) {
  return new Promise((resolve) => {
    if (!video) {
      resolve(false);
      return;
    }
    if (video.videoWidth > 0 && video.readyState >= 2) {
      resolve(true);
      return;
    }

    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('playing', onReady);
      resolve(ok);
    };
    const onReady = () => {
      if (video.videoWidth > 0 && video.readyState >= 2) finish(true);
    };
    const timer = setTimeout(() => finish(video.videoWidth > 0), timeoutMs);
    video.addEventListener('loadedmetadata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('playing', onReady);
    video.play().then(onReady).catch(() => {});
  });
}

function drawCover(ctx, video, width, height) {
  const sourceWidth = video.videoWidth;
  const sourceHeight = video.videoHeight;
  if (!sourceWidth || !sourceHeight) return false;

  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = width / height;
  let sx = 0;
  let sy = 0;
  let sw = sourceWidth;
  let sh = sourceHeight;

  if (sourceRatio > targetRatio) {
    sw = sourceHeight * targetRatio;
    sx = (sourceWidth - sw) / 2;
  } else {
    sh = sourceWidth / targetRatio;
    sy = (sourceHeight - sh) / 2;
  }

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  return true;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / 1024 / 1024;
  return `${mb.toFixed(mb >= 10 ? 0 : 1)}MB`;
}

function triggerDownload(url, fileName) {
  if (!url || typeof document === 'undefined') return false;
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return true;
  } catch (e) {
    return false;
  }
}

export default function RecordMeasure({ member: _member, onBack }) {
  const videoRef = useRef(null);
  const frameRef = useRef(null);
  const guideCanvasRef = useRef(null);
  const recordCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const recordStreamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const blobRef = useRef(null);
  const mimeRef = useRef('video/webm');
  const rafRef = useRef(null);
  const composeRafRef = useRef(null);
  const startTsRef = useRef(0);
  const timerRef = useRef(null);
  const autoStopTimerRef = useRef(null);
  const focusTimerRef = useRef(null);
  const overlayStateRef = useRef({});
  // ── 스켈레톤 오버레이(선택) — 일반 녹화에 포즈 스켈레톤을 겹쳐 저장 ──
  const latestLandmarksRef = useRef(null); // 최신 검출 랜드마크(미리보기·녹화 공용, 스무딩 적용됨)
  // [2026-08-02] 관절각 표시가 프레임마다 크게 튀는 문제(민감도 과다) 수정용.
  // 다른 측정 화면(PostureMeasure 등)과 동일하게 EMA 스무더를 거친 좌표로만
  // 각도를 계산·표시한다 — 원본 좌표를 직접 쓰면 MediaPipe 검출 노이즈가
  // 그대로 각도 숫자에 반영돼 매 프레임 몇 도씩 흔들려 보인다.
  // [2026-08-02 2차] 좌표 스무딩만으로는 부족하다는 현장 피드백을 반영해
  // (a) 좌표 스무딩을 조금 더 세게(0.28→0.20) 하고
  // (b) 표시되는 각도 숫자 자체에 EMA + 데드밴드(3°)를 추가로 건다.
  //     가만히 있으면 숫자가 고정되고, 실제로 움직이면 바로 따라간다.
  const smootherRef = useRef(createSmoother(SKELETON_SMOOTHING_ALPHA));
  const angleStabilizerRef = useRef(createAngleStabilizer({ alpha: 0.25, deadbandDeg: 3 }));
  const poseDetectTsRef = useRef(0);       // detectPoseFrame 타임스탬프 단조 증가용
  const poseGateRef = useRef({ vt: -1, at: 0 });   // 같은 프레임 재검출 방지
  const holdMemRef = useRef({});                    // 관절별 마지막 좋은 위치(깜빡임 완화)
  const skeletonOnRef = useRef(isSkeletonEnabled()); // 콜백 안 최신 on/off
  const poseLoadingRef = useRef(false);    // 로더 중복 호출 방지
  const [poseReady, setPoseReady] = useState(false); // 모델 준비 여부(UI 안내)
  const [skeletonOn] = useSkeletonOverlay();          // 렌더 조건용 반응형 on/off
  // ── 손·발 궤적(잔상) — 스켈레톤과 별개의 토글/설정 ──
  const trajectoryOnRef = useRef(isTrajectoryEnabled()); // 콜백 안 최신 on/off
  const trailBufferRef = useRef(emptyTrail());           // {leftHand,rightHand,leftFoot,rightFoot} 각각 최근 점 배열
  const [trajectoryOn] = useTrajectoryOverlay();          // 렌더 조건용 반응형 on/off

  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [videoUrl, setVideoUrl] = useState(null);
  const videoUrlRef = useRef(null); // 언마운트 정리용 최신값(의존성 배열에 videoUrl을 넣지 않기 위함)
  useEffect(() => { videoUrlRef.current = videoUrl; }, [videoUrl]);
  const [aspect, setAspect] = useState('3/4');
  const [quality, setQuality] = useState(loadSavedQuality); // 'standard' | 'high'
  const selectQuality = (q) => {
    setQuality(q);
    try { localStorage.setItem(QUALITY_STORAGE_KEY, q); } catch { /* noop */ }
  };
  const [toolTab, setToolTab] = useState('stopwatch');

  // 스켈레톤 모델 로드(1회). 켜질 때 lazy 로 불러온다 — 끄면 로드 안 함.
  const ensurePoseModel = useCallback(() => {
    if (poseLoadingRef.current || isPoseReady()) { if (isPoseReady()) setPoseReady(true); return; }
    poseLoadingRef.current = true;
    loadPoseLandmarker({ numPoses: 1, modelTier: 'full' })
      .then(() => setPoseReady(true))
      .catch(() => setPoseReady(false))
      .finally(() => { poseLoadingRef.current = false; });
  }, []);

  // 스켈레톤 on/off 전역 설정 구독. 켜질 때 모델을 준비하고, 꺼지면
  // 미리보기 오버레이를 즉시 지운다(다음 draw 프레임에서 비워짐).
  useEffect(() => {
    skeletonOnRef.current = isSkeletonEnabled();
    if (skeletonOnRef.current) ensurePoseModel();
    const off = subscribeSkeleton((on) => {
      skeletonOnRef.current = on;
      if (on) {
        ensurePoseModel();
        // 꺼져있던 동안의 낡은 좌표/각도로 갑자기 당겨지는 것 방지
        smootherRef.current = createSmoother(SKELETON_SMOOTHING_ALPHA);
        holdMemRef.current = {};
        angleStabilizerRef.current.reset();
      } else {
        latestLandmarksRef.current = null;
      }
    });
    return off;
  }, [ensurePoseModel]);

  // 궤적 on/off 전역 설정 구독 — 스켈레톤과 독립적으로 켜고 끌 수 있다.
  // 궤적도 손목·발목 랜드마크가 원본이라 켜질 때 동일하게 포즈 모델을
  // 준비한다. 꺼지면 남아있던 잔상을 즉시 비운다.
  useEffect(() => {
    trajectoryOnRef.current = isTrajectoryEnabled();
    if (trajectoryOnRef.current) ensurePoseModel();
    const off = subscribeTrajectory((on) => {
      trajectoryOnRef.current = on;
      if (on) {
        ensurePoseModel();
      } else {
        trailBufferRef.current = emptyTrail();
      }
    });
    return off;
  }, [ensurePoseModel]);

  // [2026-07-30] 되돌림: 화면 간 포즈 모델 공유 캐시가 인식 실패(광범위 회귀)를
  // 유발한 것으로 추정되어, 나갈 때마다 모델을 다시 닫는 원래 방식으로 복원.
  useEffect(() => () => { closePoseLandmarker(); }, []);
  const [stopwatchElapsed, setStopwatchElapsed] = useState(0);
  const [stopwatchRunning, setStopwatchRunning] = useState(false);
  const [metronomeBpm, setMetronomeBpm] = useState(100);
  const [metronomePlaying, setMetronomePlaying] = useState(false);
  // 인터벌 타이머 설정/진행 상태 (탭 전환해도 유지되도록 부모가 보관)
  const intervalStateRef = useRef({
    workSec: 30, restSec: 15, rounds: 8, prepSec: 5,
    phase: 'idle', round: 1, endAt: 0, running: false,
  });
  const [intervalView, setIntervalView] = useState(0); // 리렌더 트리거용
  const [videoReady, setVideoReady] = useState(false);
  const [cameraNote, setCameraNote] = useState('');
  const [savedSize, setSavedSize] = useState('');
  const [savedFileName, setSavedFileName] = useState(''); // 촬영별 고유 파일명(카톡 전송용)
  const [autoSaveState, setAutoSaveState] = useState('idle');
  const [focusPoint, setFocusPoint] = useState(null);

  const drawLoop = useCallback(() => {
    const video = videoRef.current;
    const canvas = guideCanvasRef.current;
    if (video && canvas && video.videoWidth) {
      if (skeletonOnRef.current && isPoseReady()) {
        // 미리보기에 스켈레톤 표시 — detectPoseFrame 은 단조 증가 타임스탬프 필요
        const landmarks = detectPoseThisFrame(video, poseDetectTsRef, poseGateRef);
        // 새로 검출된 프레임만 스무더에 통과시킨다. 이번 프레임에 검출이 비면(landmarks
        // null) 스무더를 건드리지 않고 마지막으로 표시하던 좌표를 그대로 유지한다
        // (기존 동작과 동일) — 스무더에 null을 넣으면 내부 상태가 리셋돼버리기 때문.
        if (landmarks) {
          latestLandmarksRef.current = holdLowVisibility(smootherRef.current(landmarks), holdMemRef.current, performance.now());
        }
        // 궤적 ON 이면 같은 프레임의 랜드마크로 손목·발목 잔상 버퍼를 갱신한다.
        if (trajectoryOnRef.current && landmarks) {
          pushTrailPoint(trailBufferRef.current, latestLandmarksRef.current, performance.now());
        }
        drawSkeletonCover(canvas, video, latestLandmarksRef.current, angleStabilizerRef.current);
        if (trajectoryOnRef.current) {
          pruneTrail(trailBufferRef.current, performance.now());
          // clear=false: 스켈레톤이 이미 그린 캔버스 위에 궤적을 겹쳐 그린다.
          drawTrajectoryCover(canvas, video, trailBufferRef.current, false);
        }
      } else if (trajectoryOnRef.current && isPoseReady()) {
        // 스켈레톤은 꺼져 있어도 궤적만 켜져 있으면 포즈 검출은 계속 필요하다.
        const landmarks = detectPoseThisFrame(video, poseDetectTsRef, poseGateRef);
        if (landmarks) {
          pushTrailPoint(trailBufferRef.current, smootherRef.current(landmarks), performance.now());
        }
        pruneTrail(trailBufferRef.current, performance.now());
        drawTrajectoryCover(canvas, video, trailBufferRef.current, true);
        latestLandmarksRef.current = null;
      } else {
        // 스켈레톤·궤적 모두 OFF: 오버레이 캔버스를 비운다.
        const box = canvas.getBoundingClientRect();
        const width = Math.max(1, Math.round(box.width || 720));
        const height = Math.max(1, Math.round(box.height || 960));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, width, height);
        latestLandmarksRef.current = null;
      }
    }
    rafRef.current = requestAnimationFrame(drawLoop);
  }, []);

  const attachPreview = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !streamRef.current) return;
    if (video.srcObject !== streamRef.current) video.srcObject = streamRef.current;
    video.muted = true;
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    await video.play().catch(() => {});
  }, []);

  const stopPreviewLoop = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  };

  const stopComposeLoop = () => {
    if (composeRafRef.current) cancelAnimationFrame(composeRafRef.current);
    composeRafRef.current = null;
  };

  const stopRecordStream = () => {
    if (recordStreamRef.current) recordStreamRef.current.getTracks().forEach((track) => track.stop());
    recordStreamRef.current = null;
  };

  const clearRecordTimers = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
    autoStopTimerRef.current = null;
  };

  const stopRecorder = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  useEffect(() => {
    overlayStateRef.current = {
      toolTab,
      stopwatchElapsed,
      stopwatchRunning,
      metronomeBpm,
      metronomePlaying,
      recordingElapsed: elapsed,
    };
  }, [toolTab, stopwatchElapsed, stopwatchRunning, metronomeBpm, metronomePlaying, elapsed]);

  const stopStream = () => {
    if (streamRef.current) streamRef.current.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const handlePreviewFocus = (event) => {
    if (!streamRef.current || status === 'done') return;
    const frame = frameRef.current;
    const rect = frame ? frame.getBoundingClientRect() : event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    // 비율 프레임 바깥(검은 여백)을 탭하면 무시한다.
    if (
      event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom
    ) return;

    const point = {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
    setFocusPoint({ x: point.x * 100, y: point.y * 100 });
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = setTimeout(() => setFocusPoint(null), 700);
    refocusCameraStream(streamRef.current, point).catch(() => {});
  };

  const startCamera = async () => {
    setError(null);
    setVideoReady(false);
    setCameraNote('카메라 연결 중입니다...');
    setStatus('idle');
    try {
      stopPreviewLoop();
      stopStream();
      // 사용자 확정: 저장되는 영상에 음성을 녹음하지 않는다(마이크 자체를
      // 요청하지 않음 — momi 음성 어시스턴트와는 무관, 이 화면만의 정책).
      const stream = await openMainCameraStream({ audio: false, preferExactDevice: true, preferFps: 60 });
      streamRef.current = stream;
      await attachPreview();
      const ready = await waitForVideoReady(videoRef.current);
      setVideoReady(ready);
      setCameraNote(ready ? '' : '카메라 영상 준비가 늦습니다. 녹화 시작을 누르면 한 번 더 확인합니다.');
      setStatus('ready');
      rafRef.current = requestAnimationFrame(drawLoop);
    } catch (e) {
      setError(e?.message || '카메라를 열 수 없습니다. 권한을 허용했는지 확인하세요.');
      setCameraNote('');
      setStatus('idle');
    }
  };

  const ensureVideoReady = async () => {
    await attachPreview();
    let ready = await waitForVideoReady(videoRef.current, 5000);
    if (ready) return true;

    stopStream();
    const stream = await openMainCameraStream({ audio: false, preferExactDevice: true, preferFps: 60 });
    streamRef.current = stream;
    await attachPreview();
    ready = await waitForVideoReady(videoRef.current, 7000);
    return ready;
  };

  const createRecordedStream = () => {
    const video = videoRef.current;
    const canvas = recordCanvasRef.current || document.createElement('canvas');
    const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.standard;
    const size = preset.size[aspect] || preset.size['3/4'];
    canvas.width = size.width;
    canvas.height = size.height;
    recordCanvasRef.current = canvas;

    const ctx = canvas.getContext('2d', { alpha: false });
    const draw = () => {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawCover(ctx, video, canvas.width, canvas.height);
      // 스켈레톤 ON 이면 녹화 영상에도 굽는다(미리보기 loop 가 최신 랜드마크 갱신).
      if (skeletonOnRef.current && latestLandmarksRef.current) {
        drawSkeletonToRecordCover(ctx, video, latestLandmarksRef.current, canvas.width, canvas.height, angleStabilizerRef.current);
      }
      // 궤적 ON 이면 녹화 영상에도 손·발 잔상을 굽는다(스켈레톤과 별개 토글).
      if (trajectoryOnRef.current) {
        drawTrajectoryToRecordCover(ctx, video, trailBufferRef.current, canvas.width, canvas.height);
      }
      composeRafRef.current = requestAnimationFrame(draw);
    };
    stopComposeLoop();
    draw();

    const canvasStream = canvas.captureStream ? canvas.captureStream(RECORD_FPS) : null;
    if (!canvasStream) return streamRef.current;

    const mixed = new MediaStream();
    canvasStream.getVideoTracks().forEach((track) => mixed.addTrack(track));
    // 음성은 저장하지 않는다(카메라 스트림 자체를 audio:false로 여는 정책과
    // 짝을 이룸 — 마이크를 열지 않으므로 여기서 섞을 오디오 트랙도 없음).
    recordStreamRef.current = mixed;
    return mixed;
  };

  const startRec = async () => {
    if (!streamRef.current) return;
    if (typeof MediaRecorder === 'undefined') {
      setError('이 브라우저에서는 영상 녹화를 지원하지 않습니다.');
      return;
    }

    try {
      setError(null);
      setSavedSize('');
      setSavedFileName('');
      setAutoSaveState('idle');
      setCameraNote('카메라 영상을 확인하는 중입니다...');
      const ready = await ensureVideoReady();
      setVideoReady(ready);
      if (!ready) {
        setCameraNote('');
        setError('카메라 화면이 아직 준비되지 않았습니다. 권한을 허용한 뒤 카메라 시작을 다시 눌러 주세요.');
        setStatus('idle');
        stopStream();
        return;
      }
      setCameraNote('');

      chunksRef.current = [];
      const mime = pickRecorderMime();
      mimeRef.current = mime || 'video/webm';
      const recordingStream = createRecordedStream();
      const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.standard;
      const rec = new MediaRecorder(recordingStream, {
        ...(mime ? { mimeType: mime } : {}),
        videoBitsPerSecond: preset.videoBps,
        audioBitsPerSecond: preset.audioBps,
      });

      rec.ondataavailable = (event) => {
        if (event.data?.size > 0) chunksRef.current.push(event.data);
      };
      rec.onerror = () => {
        stopComposeLoop();
        stopRecordStream();
        stopStream();
        clearRecordTimers();
        setError('녹화 중 오류가 발생했습니다. 카메라 권한과 저장 공간을 확인해 주세요.');
        setVideoReady(false);
        setStatus('idle');
      };
      rec.onstop = () => {
        stopComposeLoop();
        stopRecordStream();
        // 카메라(미리보기 스트림)는 끄지 않고 유지한다 — '다시 녹화'가
        // getUserMedia 재연결 없이 즉시 이어지도록(연속 촬영 로딩 제거).
        // 스트림 해제는 화면 이탈(stopAll/언마운트)에서만 수행한다.
        stopPreviewLoop();
        clearRecordTimers();
        if (!chunksRef.current.length) {
          setError('녹화된 영상 데이터가 없습니다. 다시 촬영해 주세요.');
          setStatus('idle');
          return;
        }
        const type = mimeRef.current;
        const blob = new Blob(chunksRef.current, { type });
        blobRef.current = blob;
        setSavedSize(formatBytes(blob.size));
        setElapsed((current) => Math.min(
          MAX_RECORD_SECONDS,
          Math.max(current || 0, Math.ceil((Date.now() - startTsRef.current) / 1000))
        ));
        const url = URL.createObjectURL(blob);
        // [2026-12-11] 측정 영상 공통 이름(YYMMDD-HHmm-18-record N) — 녹화 종료 시각 기준.
        const fileName = measureVideoFileName(blob, { id: 'record', test: 'record' });
        setSavedFileName(fileName);
        setVideoUrl((old) => {
          if (old) URL.revokeObjectURL(old);
          return url;
        });
        setStatus('done');
        setAutoSaveState('saving');
        requestAnimationFrame(() => {
          setAutoSaveState(triggerDownload(url, fileName) ? 'attempted' : 'blocked');
        });
      };

      recorderRef.current = rec;
      startTsRef.current = Date.now();
      setElapsed(0);
      clearRecordTimers();
      timerRef.current = setInterval(() => {
        const nextElapsed = Math.min(MAX_RECORD_SECONDS, Math.floor((Date.now() - startTsRef.current) / 1000));
        setElapsed(nextElapsed);
        if (nextElapsed >= MAX_RECORD_SECONDS) stopRecorder();
      }, 250);
      autoStopTimerRef.current = setTimeout(stopRecorder, MAX_RECORD_SECONDS * 1000);
      // 타임슬라이스로 청크를 나눠 받으면(특히 mp4) Blob 이어붙이기 과정에서
      // 실제 녹화 시간보다 재생 가능한 길이가 짧아지는 문제가 생긴다.
      // stop() 시 한 번에 완전한 Blob을 받도록 타임슬라이스 없이 시작한다.
      rec.start();
      setStatus('recording');
    } catch (e) {
      stopComposeLoop();
      stopRecordStream();
      setError(e?.message || '녹화를 시작할 수 없습니다.');
    }
  };

  const stopRec = () => {
    stopRecorder();
    clearRecordTimers();
  };

  const stopAll = useCallback(() => {
    stopPreviewLoop();
    stopComposeLoop();
    stopRecordStream();
    clearRecordTimers();
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    focusTimerRef.current = null;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try { recorderRef.current.stop(); } catch (e) { /* noop */ }
    }
    stopStream();
    setVideoReady(false);
    setFocusPoint(null);
  }, []);

  const reset = () => {
    setVideoUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    blobRef.current = null;
    setSavedSize('');
    setSavedFileName('');
    setAutoSaveState('idle');
    setElapsed(0);
    setVideoReady(!!videoRef.current?.videoWidth);
    setStatus(streamRef.current ? 'ready' : 'idle');
    requestAnimationFrame(() => {
      attachPreview();
      if (streamRef.current) rafRef.current = requestAnimationFrame(drawLoop);
    });
  };

  // 화면 진입 시 '카메라 시작' 탭 없이 곧바로 카메라를 켠다.
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (autoStartedRef.current) return;
    autoStartedRef.current = true;
    startCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (status === 'ready' || status === 'recording') attachPreview();
  }, [status, attachPreview]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const markReady = () => setVideoReady(video.videoWidth > 0 && video.readyState >= 2);
    video.addEventListener('loadedmetadata', markReady);
    video.addEventListener('canplay', markReady);
    video.addEventListener('playing', markReady);
    return () => {
      video.removeEventListener('loadedmetadata', markReady);
      video.removeEventListener('canplay', markReady);
      video.removeEventListener('playing', markReady);
    };
  }, []);

  // 주의: videoUrl을 의존성에 넣으면 녹화가 끝나 videoUrl이 바뀔 때마다
  // (매 촬영 직후) 이 클린업이 실행되어 stopAll()이 라이브 카메라 스트림을
  // 꺼버린다 — "카메라는 켜진 채 유지됩니다 / 다시 녹화 시 재연결 없이 바로
  // 이어집니다" 안내와 정면으로 어긋나고, 이후 재녹화·저장·공유가 전부
  // 죽은 스트림을 붙잡고 실패한다. stopAll은 useCallback([]) 이라 참조가
  // 안정적이므로, 이 effect는 실질적으로 언마운트 시에만 실행되어야 한다.
  useEffect(() => () => {
    stopAll();
    if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
  }, [stopAll]);

  const displayElapsed = Math.min(MAX_RECORD_SECONDS, elapsed);
  const mmss = `${String(Math.floor(displayElapsed / 60)).padStart(2, '0')}:${String(displayElapsed % 60).padStart(2, '0')}`;
  const maxTimeLabel = `00:${String(MAX_RECORD_SECONDS).padStart(2, '0')}`;
  const fname = savedFileName; // onstop 에서 고정 — 자동저장·재시도·공유가 같은 이름 사용
  const shareSupported = typeof navigator !== 'undefined' && !!navigator.canShare;

  const saveToGallery = async () => {
    try {
      const blob = blobRef.current;
      if (!blob) return;
      const file = new File([blob], fname, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: fname });
      } else {
        triggerDownload(videoUrl, fname);
      }
    } catch (e) {
      if (e?.name !== 'AbortError') {
        alert('공유 창을 열 수 없습니다. 영상 다운로드로 저장해 주세요.');
      }
    }
  };

  const retryAutoSave = () => {
    setAutoSaveState(triggerDownload(videoUrl, fname) ? 'attempted' : 'blocked');
  };

  const miniToolPanel = (
    <section className="rounded-2xl bg-black/22 border border-white/10 backdrop-blur-sm px-3 py-2 text-white shadow-lg">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex gap-1 rounded-full bg-black/25 p-0.5">
          {[
            ['stopwatch', '초시계'],
            ['interval', '인터벌'],
            ['metronome', '메트로놈'],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setToolTab(key)}
              className={`rounded-full px-3 py-1 text-[11px] font-bold ${toolTab === key ? 'bg-amber-500/90 text-slate-950' : 'text-white/70'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[10px] font-bold text-white/50">녹화 보조</span>
      </div>
      {toolTab === 'stopwatch' ? (
        <InlineStopwatch
          elapsed={stopwatchElapsed}
          running={stopwatchRunning}
          onElapsedChange={setStopwatchElapsed}
          onRunningChange={setStopwatchRunning}
        />
      ) : toolTab === 'interval' ? (
        <InlineInterval stateRef={intervalStateRef} onChange={() => setIntervalView((v) => v + 1)} />
      ) : (
        <InlineMetronome
          bpm={metronomeBpm}
          playing={metronomePlaying}
          onBpmChange={setMetronomeBpm}
          onPlayingChange={setMetronomePlaying}
        />
      )}
    </section>
  );

  if (status !== 'done') {
    // 이미지2(1:1)·이미지3(3:4)처럼, 프리뷰를 선택한 비율 프레임 안에
    // 실제 저장 비율 그대로(위·아래 검은 여백 포함) 보여준다.
    const frameRatio = aspect === '1/1' ? '1 / 1' : '3 / 4';
    return (
        <div className="fixed inset-0 z-[80] bg-black overflow-hidden">
        <div
          className="absolute inset-0 flex flex-col items-center"
          style={{ paddingTop: 'max(64px, calc(env(safe-area-inset-top) + 56px))' }}
          onPointerDown={handlePreviewFocus}
        >
          <div
            ref={frameRef}
            className="relative w-full overflow-hidden touch-manipulation"
            style={{ aspectRatio: frameRatio, maxHeight: '100%' }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 h-full w-full object-cover"
            />
            <canvas ref={guideCanvasRef} className="absolute inset-0 h-full w-full pointer-events-none" />
            {focusPoint && (
              <div
                className="pointer-events-none absolute z-10 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300/90 shadow-[0_0_22px_rgba(251,191,36,0.65)]"
                style={{ left: `${focusPoint.x}%`, top: `${focusPoint.y}%` }}
              />
            )}
          </div>
        </div>

        <div className="absolute left-0 right-0 top-0 z-10 flex items-center justify-between px-4 pt-[max(14px,env(safe-area-inset-top))]">
          <button onClick={onBack} className="rounded-full bg-black/55 px-3 py-2 text-sm font-bold text-white backdrop-blur">← 메뉴</button>
          <div className="flex gap-1 rounded-xl bg-black/55 p-1 backdrop-blur">
            {Object.entries(QUALITY_PRESETS).map(([key, qp]) => (
              <button
                key={key}
                onClick={() => selectQuality(key)}
                disabled={status === 'recording'}
                className={`rounded-lg px-3 py-2 text-xs font-black ${quality === key ? 'bg-cyan-400 text-slate-950' : 'text-slate-600 dark:text-slate-300'} disabled:opacity-60`}
              >
                {qp.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-xl bg-black/55 p-1 backdrop-blur">
            {['3/4', '1/1'].map((ratio) => (
              <button
                key={ratio}
                onClick={() => setAspect(ratio)}
                disabled={status === 'recording'}
                className={`rounded-lg px-4 py-2 text-sm font-black ${aspect === ratio ? 'bg-amber-500 text-slate-950' : 'text-slate-600 dark:text-slate-300'} disabled:opacity-60`}
              >
                {ratio === '3/4' ? '3:4' : '1:1'}
              </button>
            ))}
          </div>
        </div>

        {/* [항목 6] 스켈레톤 ON/OFF — 일반 녹화 영상에 포즈 스켈레톤을 겹쳐 저장 */}
        {/* 손·발 궤적 ON/OFF — 스켈레톤과 독립된 토글, 손목·발목 잔상을 겹쳐 저장 */}
        <div className="absolute left-4 top-[max(60px,calc(env(safe-area-inset-top)+50px))] z-10 flex items-center gap-2">
          <SkeletonToggleChip />
          <TrajectoryToggleChip />
          {(skeletonOn || trajectoryOn) && !poseReady && (
            <span className="rounded-full bg-black/60 px-2 py-1 text-[10px] font-bold text-amber-700 dark:text-amber-300 backdrop-blur">
              스켈레톤 모델 준비 중…
            </span>
          )}
        </div>

        {status === 'idle' && (
          <div className="absolute inset-0 z-10 flex items-center justify-center px-6 text-center text-sm text-slate-700 dark:text-slate-200">
            <div className="rounded-2xl bg-black/70 px-5 py-4 backdrop-blur">
              {error ? (
                <div className="space-y-3">
                  <p>{error}</p>
                  <button onClick={startCamera} className="btn btn-primary w-full">다시 시도</button>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="h-5 w-5 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
                  <span>{cameraNote || '카메라 연결 중입니다...'}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {status === 'ready' && !videoReady && (
          <div className="absolute inset-0 z-10 flex items-center justify-center text-slate-700 dark:text-slate-200 text-sm text-center px-4 bg-black/25">
            <div className="rounded-xl bg-black/75 px-4 py-3 backdrop-blur">
              <div className="mx-auto mb-2 h-5 w-5 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
              <p>{cameraNote || '카메라 영상 준비 중입니다...'}</p>
            </div>
          </div>
        )}

        {status === 'recording' && (
          <div className="absolute top-[max(74px,calc(env(safe-area-inset-top)+64px))] left-1/2 z-10 -translate-x-1/2 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 backdrop-blur">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse" />
            <span className="font-mono text-sm font-bold text-white">{mmss}</span>
            <span className="font-mono text-xs font-bold text-white/55">/ {maxTimeLabel}</span>
          </div>
        )}

        <div className="absolute bottom-0 left-0 right-0 z-10 space-y-3 px-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          {(status === 'ready' || status === 'recording') && miniToolPanel}

          {status === 'ready' && (
            <button onClick={startRec} className="w-full rounded-xl bg-red-500 py-4 text-base font-black text-white shadow-lg active:scale-95 transition-transform">
              {videoReady ? '녹화 시작' : '준비 확인 후 녹화 시작'}
            </button>
          )}
          {status === 'recording' && (
            <button onClick={stopRec} className="w-full rounded-xl bg-white py-4 text-base font-black text-slate-950 shadow-lg active:scale-95 transition-transform">
              녹화 정지
            </button>
          )}

          <p className="text-center text-[11px] leading-relaxed text-white/70">
            {QUALITY_PRESETS[quality].label} 화질({QUALITY_PRESETS[quality].hint}) · {aspect} 비율로 저장됩니다. 화면을 탭하면 초점을 다시 잡고, 최대 {MAX_RECORD_SECONDS}초까지 자동 저장됩니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button onClick={onBack} className="measure-back">← 메뉴</button>
        <h2 className="measure-title">일반 영상 녹화</h2>
        <span className="w-12" />
      </div>

      <div className="space-y-4 animate-fade-in">
        <div className="rounded-2xl overflow-hidden bg-black">
          <video src={videoUrl} controls playsInline className="w-full" style={{ maxHeight: '60vh' }} />
        </div>
        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-center text-xs text-slate-600 dark:text-slate-300">
          <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{savedFileName}</span>
          <span className="text-slate-500"> · {aspect} · {savedSize || '크기 확인 중'}</span>
        </div>
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-center text-xs text-amber-100">
          {autoSaveState === 'saving'
            ? '자동 저장 중입니다...'
            : autoSaveState === 'blocked'
              ? '브라우저가 자동 저장을 막았습니다. 아래 버튼으로 다시 저장해 주세요.'
              : '자동 저장을 시도했습니다. 휴대폰 다운로드 폴더를 확인해 주세요.'}
        </div>
        <div className={`grid ${autoSaveState === 'blocked' ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
          <button onClick={reset}
            className="rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black py-3 text-sm active:scale-[0.98] shadow-lg shadow-amber-500/25">
            ● 다시 녹화 (즉시)
          </button>
          {autoSaveState === 'blocked' && (
            <button onClick={retryAutoSave} className="btn btn-primary">
              자동 저장 다시 시도
            </button>
          )}
        </div>
        {shareSupported && (
          <button onClick={saveToGallery} className="block w-full text-center text-[11px] text-slate-500 dark:text-slate-400 underline">
            휴대폰 저장/공유 열기
          </button>
        )}
        <p className="text-[11px] text-slate-500 text-center leading-relaxed">
          카메라는 켜진 채 유지됩니다 — '다시 녹화'를 누르면 재연결 없이 바로 촬영이 이어집니다. 파일명은 촬영마다 시각으로 달라져 카톡 전송 시 겹치지 않습니다.
        </p>
      </div>
    </div>
  );
}

function InlineStopwatch({ elapsed, running, onElapsedChange, onRunningChange }) {
  const startRef = useRef(0);
  const accRef = useRef(0);
  const rafRef = useRef(null);

  const tick = useCallback(() => {
    onElapsedChange(accRef.current + (performance.now() - startRef.current));
    rafRef.current = requestAnimationFrame(tick);
  }, [onElapsedChange]);

  const toggle = () => {
    if (running) {
      accRef.current += performance.now() - startRef.current;
      cancelAnimationFrame(rafRef.current);
      onRunningChange(false);
      return;
    }
    startRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
    onRunningChange(true);
  };

  const reset = () => {
    cancelAnimationFrame(rafRef.current);
    accRef.current = 0;
    onElapsedChange(0);
    onRunningChange(false);
  };

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const text = formatStopwatch(elapsed);

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 rounded-xl bg-black/20 px-3 py-2 text-center font-mono text-3xl font-black tabular-nums text-amber-700 dark:text-amber-300">
        {text}
      </div>
      <button onClick={toggle} className={`h-11 w-16 rounded-xl text-xs font-black ${running ? 'bg-white/20 text-white' : 'bg-amber-500/90 text-slate-950'}`}>
        {running ? '정지' : '시작'}
      </button>
      <button onClick={reset} className="h-11 w-14 rounded-xl border border-white/15 text-xs font-bold text-white/75">
        리셋
      </button>
    </div>
  );
}

function InlineMetronome({ bpm, playing, onBpmChange, onPlayingChange }) {
  const ctxRef = useRef(null);
  const nextNoteRef = useRef(0);
  const timerRef = useRef(null);
  const beatRef = useRef(0);

  const stop = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    onPlayingChange(false);
  }, [onPlayingChange]);

  const start = useCallback(() => {
    if (!ctxRef.current) ctxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') ctx.resume();
    nextNoteRef.current = ctx.currentTime + 0.05;
    beatRef.current = 0;
    timerRef.current = setInterval(() => {
      const secPerBeat = 60 / bpm;
      while (nextNoteRef.current < ctx.currentTime + 0.1) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const down = beatRef.current % 4 === 0;
        osc.frequency.value = down ? 1500 : 1000;
        gain.gain.setValueAtTime(boostedGain(down ? 0.45 : 0.25), nextNoteRef.current);
        gain.gain.exponentialRampToValueAtTime(0.001, nextNoteRef.current + 0.05);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(nextNoteRef.current);
        osc.stop(nextNoteRef.current + 0.05);
        nextNoteRef.current += secPerBeat;
        beatRef.current += 1;
      }
    }, 25);
    onPlayingChange(true);
  }, [bpm, onPlayingChange]);

  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (ctxRef.current) {
      try { ctxRef.current.close(); } catch (e) { /* noop */ }
      ctxRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!playing) return;
    stop();
    start();
  }, [bpm, playing, start, stop]);

  return (
    <div className="flex items-center gap-2">
      <button onClick={() => onBpmChange(Math.max(40, bpm - 5))} className="h-11 w-12 rounded-xl border border-white/15 text-sm font-black text-white/75">-5</button>
      <div className="flex-1 rounded-xl bg-black/20 px-3 py-2 text-center font-mono text-3xl font-black text-amber-700 dark:text-amber-300">
        {bpm}<span className="text-sm text-white/45"> BPM</span>
      </div>
      <button onClick={() => onBpmChange(Math.min(220, bpm + 5))} className="h-11 w-12 rounded-xl border border-white/15 text-sm font-black text-white/75">+5</button>
      <button onClick={playing ? stop : start} className={`h-11 w-16 rounded-xl text-xs font-black ${playing ? 'bg-white/20 text-white' : 'bg-amber-500/90 text-slate-950'}`}>
        {playing ? '정지' : '시작'}
      </button>
    </div>
  );
}

// 녹화 중 미니 패널용 인터벌 타이머. 진행 상태는 부모 stateRef 에 저장되어
// 다른 탭(초시계/메트로놈)으로 갔다 와도 카운트가 유지된다.
function InlineInterval({ stateRef, onChange }) {
  const rafRef = useRef(null);
  const ctxRef = useRef(null);
  const lastTickRef = useRef(-1);

  const beep = useCallback((tone) => {
    try {
      if (!ctxRef.current) ctxRef.current = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = ctxRef.current;
      if (ctx.state === 'suspended') ctx.resume();
      const now = ctx.currentTime;
      const blips =
        tone === 'work' ? [[880, 0], [1320, 0.12]]
          : tone === 'rest' ? [[660, 0]]
            : tone === 'done' ? [[660, 0], [880, 0.15], [1180, 0.3]]
              : [[1000, 0]];
      for (const [freq, t] of blips) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = freq;
        const dur = tone === 'count' ? 0.06 : 0.12;
        g.gain.setValueAtTime(boostedGain(0.4), now + t);
        g.gain.exponentialRampToValueAtTime(0.001, now + t + dur);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(now + t);
        o.stop(now + t + dur);
      }
    } catch (e) { /* noop */ }
  }, []);

  const secFor = (s, ph) => phaseDurationSec(s, ph);

  const enterPhase = useCallback((ph, rnd) => {
    const s = stateRef.current;
    s.phase = ph;
    s.round = rnd;
    s.endAt = performance.now() + secFor(s, ph) * 1000;
    if (ph === 'work') beep('work');
    else if (ph === 'rest') beep('rest');
  }, [stateRef, beep]);

  const finish = useCallback(() => {
    const s = stateRef.current;
    cancelAnimationFrame(rafRef.current);
    s.running = false;
    s.phase = 'done';
    beep('done');
    onChange();
  }, [stateRef, beep, onChange]);

  const advance = useCallback(() => {
    const s = stateRef.current;
    const nxt = nextPhase(s, { phase: s.phase, round: s.round });
    if (nxt.phase === 'done') { finish(); return; }
    enterPhase(nxt.phase, nxt.round);
  }, [stateRef, enterPhase, finish]);

  const tick = useCallback(() => {
    const s = stateRef.current;
    const left = s.endAt - performance.now();
    const leftSec = Math.ceil(left / 1000);
    if (left > 0 && leftSec <= 3 && leftSec !== lastTickRef.current) {
      lastTickRef.current = leftSec;
      beep('count');
    }
    if (left <= 0) {
      lastTickRef.current = -1;
      whistle(); // [7·8] 인터벌 구간 종료(초 종료) 순간 크게 휘슬
      advance();
      onChange();
      if (s.phase !== 'done') rafRef.current = requestAnimationFrame(tick);
      return;
    }
    onChange();
    rafRef.current = requestAnimationFrame(tick);
  }, [stateRef, beep, advance, onChange]);

  // 패널이 떠 있는 동안 진행 중이면 루프를 이어붙인다(탭 복귀 시 재개).
  useEffect(() => {
    const s = stateRef.current;
    if (s.running && s.phase !== 'idle' && s.phase !== 'done') {
      rafRef.current = requestAnimationFrame(tick);
    }
    return () => cancelAnimationFrame(rafRef.current);
  }, [stateRef, tick]);

  useEffect(() => () => {
    cancelAnimationFrame(rafRef.current);
    if (ctxRef.current) { try { ctxRef.current.close(); } catch (e) { /* noop */ } }
  }, []);

  const s = stateRef.current;
  const startPause = () => {
    if (s.running) {
      cancelAnimationFrame(rafRef.current);
      s.running = false;
      // 남은 시간 보존: endAt 을 남은 ms 로 환산해 둔다
      s.remainAt = s.endAt - performance.now();
      onChange();
      return;
    }
    primeAudio(); // 사용자 탭 시점에 오디오 컨텍스트 워밍업 → 휘슬이 막히지 않음
    if (s.phase === 'idle' || s.phase === 'done') {
      const f = firstPhase(s);
      enterPhase(f.phase, f.round);
    } else if (s.remainAt != null) {
      s.endAt = performance.now() + s.remainAt;
    }
    s.running = true;
    rafRef.current = requestAnimationFrame(tick);
    onChange();
  };
  const reset = () => {
    cancelAnimationFrame(rafRef.current);
    s.phase = 'idle';
    s.round = 1;
    s.running = false;
    lastTickRef.current = -1;
    onChange();
  };
  const setField = (key, val, min, max) => {
    s[key] = Math.max(min, Math.min(max, Number(val) || 0));
    onChange();
  };

  const left = s.running || s.phase !== 'idle' ? Math.max(0, s.endAt - performance.now()) : 0;
  const showSec = s.phase === 'idle' ? 0 : Math.ceil(left / 1000);
  const mm = Math.floor(showSec / 60), ss = showSec % 60;
  const phaseLabel = s.phase === 'prepare' ? '준비' : s.phase === 'work' ? '운동' : s.phase === 'rest' ? '휴식' : s.phase === 'done' ? '완료' : '대기';
  const phaseColor = s.phase === 'work' ? 'text-emerald-700 dark:text-emerald-300' : s.phase === 'rest' ? 'text-sky-700 dark:text-sky-300' : s.phase === 'prepare' ? 'text-amber-700 dark:text-amber-300' : 'text-white/70';
  const bigTime = s.phase === 'idle' ? '--:--' : s.phase === 'done' ? '완료!' : `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

  if (s.phase === 'idle') {
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-4 gap-1">
          {[
            ['운동', 'workSec', 1, 599],
            ['휴식', 'restSec', 0, 599],
            ['회', 'rounds', 1, 99],
            ['준비', 'prepSec', 0, 60],
          ].map(([label, key, min, max]) => (
            <div key={key} className="flex flex-col items-center">
              <span className="text-[9px] text-white/50">{label}</span>
              <input
                type="number" value={s[key]} min={min} max={max}
                onChange={(e) => setField(key, e.target.value, min, max)}
                className="w-full bg-black/25 border border-white/15 text-white rounded-lg px-1 py-1 text-center text-sm font-mono"
              />
            </div>
          ))}
        </div>
        <button onClick={startPause} className="w-full rounded-xl bg-amber-500/90 py-2 text-xs font-black text-slate-950">시작</button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 rounded-xl bg-black/20 px-3 py-1.5 text-center">
        <p className={`text-[10px] font-bold ${phaseColor}`}>
          {phaseLabel}{(s.phase === 'work' || s.phase === 'rest') && <span className="text-white/45"> · {s.round}/{s.rounds}</span>}
        </p>
        <p className={`font-mono text-2xl font-black tabular-nums ${phaseColor}`}>{bigTime}</p>
      </div>
      <button onClick={startPause} className={`h-11 w-16 rounded-xl text-xs font-black ${s.running ? 'bg-white/20 text-white' : 'bg-amber-500/90 text-slate-950'}`}>
        {s.running ? '정지' : (s.phase === 'done' ? '시작' : '계속')}
      </button>
      <button onClick={reset} className="h-11 w-14 rounded-xl border border-white/15 text-xs font-bold text-white/75">리셋</button>
    </div>
  );
}
