// ai-measure/core/multiCamera.js
// 트레드밀 3카메라(옆·뒤·앞) 공용 헬퍼. 기존 cameraSelect.js(후면 카메라 1대 전용)는 건드리지 않고
// PC USB 웹캠을 deviceId로 직접 지정해 여는 기능만 따로 둔다.
//
// 설계 메모
//  - 웹캠 60fps 표기는 1080p에서 30fps인 제품이 많고, 조명이 어두우면 자동노출이 프레임을 30fps로 떨어뜨린다.
//    그래서 720p·60fps(MJPEG)를 우선으로 열고, 실제로 열린 fps를 화면에 그대로 보여 준다.
//  - USB 대역폭: 3대를 한 허브에 꽂으면 프레임이 깨질 수 있다 → 안내 문구(fpsHint)에서 포트 분산을 알려 준다.

export const CAM_ROLES = ['side', 'back', 'front'];
export const CAM_ROLE_LABEL = { side: '옆', back: '뒤', front: '앞' };

const STORE_KEY = 'gaitMultiCamRoles.v1';

/** 저장된 역할(role → deviceId). 저장소 접근 실패는 빈 값으로 처리. */
export function loadSavedRoles() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v === 'object' ? v : {};
  } catch (e) {
    return {};
  }
}

export function saveRoles(roles) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORE_KEY, JSON.stringify(roles || {}));
  } catch (e) { /* 저장 실패는 무시 */ }
}

/**
 * 연결된 카메라 목록. 라벨(이름)은 권한을 한 번 받아야 채워지므로,
 * 비어 있으면 임시로 한 번 열었다 닫고 다시 조회한다.
 * @returns {Promise<Array<{deviceId:string,label:string}>>}
 */
export async function listVideoInputs() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    throw new Error('이 브라우저에서는 카메라 목록을 읽을 수 없습니다.');
  }
  let devices = await navigator.mediaDevices.enumerateDevices();
  let inputs = devices.filter((d) => d.kind === 'videoinput');
  if (inputs.length && inputs.every((d) => !d.label)) {
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      probe.getTracks().forEach((t) => t.stop());
      devices = await navigator.mediaDevices.enumerateDevices();
      inputs = devices.filter((d) => d.kind === 'videoinput');
    } catch (e) { /* 권한 거부 — 라벨 없이 진행 */ }
  }
  return inputs.map((d, i) => ({ deviceId: d.deviceId, label: d.label || `카메라 ${i + 1}` }));
}

/**
 * 역할 배정(순수 함수). 저장된 배정 중 아직 연결돼 있는 것은 유지하고,
 * 빈 역할은 아직 안 쓴 카메라를 옆 → 뒤 → 앞 순서로 채운다. 한 카메라는 한 역할에만.
 * @returns {{side:string|null, back:string|null, front:string|null}}
 */
export function assignDefaultRoles(devices, saved = {}) {
  const ids = new Set((devices || []).map((d) => d.deviceId));
  const out = { side: null, back: null, front: null };
  const used = new Set();
  for (const role of CAM_ROLES) {
    const id = saved?.[role];
    if (id && ids.has(id) && !used.has(id)) { out[role] = id; used.add(id); }
  }
  const free = (devices || []).map((d) => d.deviceId).filter((id) => !used.has(id));
  for (const role of CAM_ROLES) {
    if (!out[role] && free.length) out[role] = free.shift();
  }
  return out;
}

/** 한 카메라를 다른 역할로 옮기면 서로 바꿔(swap) 중복 배정을 막는다(순수 함수). */
export function setRole(roles, role, deviceId) {
  const next = { ...roles };
  const prevOwner = CAM_ROLES.find((r) => r !== role && next[r] === deviceId);
  if (prevOwner) next[prevOwner] = next[role] ?? null;
  next[role] = deviceId || null;
  return next;
}

/**
 * getUserMedia 제약 후보(순수 함수). 앞에서부터 시도한다.
 * 720p 60fps → 720p ideal 60 → 480p 60 → 해상도 지정 없이 deviceId만.
 */
export function multiCamConstraintChoices(deviceId, preferFps = 60) {
  const dev = { deviceId: { exact: deviceId } };
  const fpsStrict = { min: Math.round(preferFps * 0.83), ideal: preferFps };
  return [
    { ...dev, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: fpsStrict },
    { ...dev, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: preferFps } },
    { ...dev, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: preferFps } },
    { ...dev },
  ];
}

/** deviceId로 카메라 1대를 연다(후면/전면 추정 없음). 열린 스트림의 실제 fps는 readStreamFps로 확인. */
export async function openCameraByDeviceId(deviceId, { preferFps = 60 } = {}) {
  if (!deviceId) throw new Error('카메라가 지정되지 않았습니다.');
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('이 브라우저에서는 카메라 API를 사용할 수 없습니다.');
  }
  let lastError = null;
  for (const video of multiCamConstraintChoices(deviceId, preferFps)) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video, audio: false });
    } catch (e) {
      lastError = e;
    }
  }
  const detail = lastError?.name ? ` (${lastError.name})` : '';
  throw new Error(`카메라를 열 수 없습니다. 다른 프로그램이 쓰는 중이거나 USB 연결을 확인해 주세요.${detail}`);
}

/**
 * 웹캠 자동노출이 프레임을 떨어뜨릴 때 쓰는 보조 설정: 노출시간을 짧게 고정.
 * 지원하지 않는 카메라는 아무것도 바꾸지 않는다. 화면이 어두워질 수 있어 자동으로 켜지 않고 버튼으로만 쓴다.
 * exposureTime 단위는 100µs. targetMs=8 → 80.
 * @returns {Promise<{applied:boolean, exposureTime?:number}>}
 */
export async function applyShortExposure(stream, targetMs = 8) {
  const track = stream?.getVideoTracks?.()[0];
  if (!track?.applyConstraints) return { applied: false };
  try {
    const cap = track.getCapabilities?.() || {};
    const modes = Array.isArray(cap.exposureMode) ? cap.exposureMode : [];
    const range = cap.exposureTime;
    if (!modes.includes('manual') || !range) return { applied: false };
    const want = Math.round(targetMs * 10);
    const value = Math.max(range.min ?? want, Math.min(range.max ?? want, want));
    await track.applyConstraints({ advanced: [{ exposureMode: 'manual', exposureTime: value }] });
    return { applied: true, exposureTime: value };
  } catch (e) {
    return { applied: false };
  }
}

/** 카메라 fps(열린 값)·처리 fps 기준 안내 문구(순수 함수). 정상이면 null. */
export function fpsHint(camFps, procFps) {
  if (!Number.isFinite(camFps) || camFps <= 0) return null;
  if (camFps < 50) {
    return `카메라가 ${camFps}fps로 열렸어요. 조명을 밝히거나 '빠른 셔터'를 눌러보고, USB를 서로 다른 포트에 나눠 꽂아 보세요.`;
  }
  if (Number.isFinite(procFps) && procFps > 0 && procFps < camFps * 0.5) {
    return `분석이 ${procFps}fps로 따라가요(카메라 ${camFps}fps). 접지·체공은 녹화 영상을 다시 분석하는 쪽이 더 정확해요.`;
  }
  return null;
}
