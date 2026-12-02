// Shared distance calibration helpers for barbell measurements.
// A known object in frame is preferred over body-height scaling.

const r1 = (x) => Math.round(x * 10) / 10;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const CALIBRATION_PRESETS = Object.freeze([
  { key: 'iwf_45_plate', label: 'IWF 45cm plate', lengthCm: 45 },
  { key: 'olympic_sleeve', label: 'Olympic sleeve 41.5cm', lengthCm: 41.5 },
  { key: 'calibration_bar_50', label: 'Calibration bar 50cm', lengthCm: 50 },
]);

// 기준 두 점 사이가 화면 높이의 이 비율보다 가까우면 같은 점을 두 번 누른 것으로 보고 거부한다.
export const MIN_REFERENCE_RATIO = 0.03;

/**
 * 두 점 사이 거리를 "화면 높이 = 1" 단위로 환산.
 * @param aspect 프레임 가로/세로(w/h). 점 좌표는 x는 가로, y는 세로 기준 0~1 이라
 *   가로 방향 거리는 aspect 를 곱해야 세로 기준 비율과 단위가 맞는다(기본 1 = 보정 없음, 기존 호출 호환).
 */
export function pointDistanceRatio(a, b, aspect = 1) {
  if (!a || !b) return null;
  const ax = Number(a.x), ay = Number(a.y);
  const bx = Number(b.x), by = Number(b.y);
  if (![ax, ay, bx, by].every(Number.isFinite)) return null;
  const A = Number(aspect) > 0 ? Number(aspect) : 1;
  return Math.hypot((ax - bx) * A, ay - by);
}

export function buildReferenceScale(points, knownLengthCm, aspect = 1) {
  const p = Array.isArray(points) ? points : [];
  const known = Number(knownLengthCm);
  const ratio = pointDistanceRatio(p[0], p[1], aspect);
  if (!Number.isFinite(known) || known <= 0 || !Number.isFinite(ratio) || ratio < MIN_REFERENCE_RATIO) {
    return null;
  }
  return {
    source: 'reference',
    knownLengthCm: r1(known),
    referenceRatio: r4(ratio),
    cmPerRatio: known / ratio,
  };
}

export function bodyHeightScale(personHeightRatio, heightCm) {
  const ratio = Number(personHeightRatio);
  const height = Number(heightCm);
  if (!Number.isFinite(ratio) || ratio <= 0 || !Number.isFinite(height) || height <= 0) {
    return null;
  }
  return {
    source: 'body_height',
    knownLengthCm: r1(height),
    referenceRatio: r4(ratio),
    cmPerRatio: height / ratio,
  };
}

export function resolveDistanceScale({ referenceScale, personHeightRatio, heightCm } = {}) {
  if (referenceScale?.cmPerRatio > 0) {
    return { ...referenceScale, isCalibrated: true };
  }
  const body = bodyHeightScale(personHeightRatio, heightCm);
  if (body) return { ...body, isCalibrated: true };
  return {
    source: 'none',
    knownLengthCm: null,
    referenceRatio: null,
    cmPerRatio: null,
    isCalibrated: false,
  };
}

export function ratioToCm(ratio, cmPerRatio) {
  const r = Number(ratio);
  const scale = Number(cmPerRatio);
  if (!Number.isFinite(r) || !Number.isFinite(scale) || scale <= 0) return null;
  return r1(Math.abs(r) * scale);
}

export function serializeDistanceScale(scale) {
  if (!scale || !scale.isCalibrated) {
    return { source: 'none', isCalibrated: false };
  }
  return {
    source: scale.source,
    isCalibrated: true,
    knownLengthCm: scale.knownLengthCm ?? null,
    referenceRatio: scale.referenceRatio ?? null,
    cmPerRatio: scale.cmPerRatio ? r1(scale.cmPerRatio) : null,
  };
}
