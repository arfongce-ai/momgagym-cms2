// Shared distance calibration helpers for barbell measurements.
// A known object in frame is preferred over body-height scaling.

const r1 = (x) => Math.round(x * 10) / 10;
const r4 = (x) => Math.round(x * 10000) / 10000;

export const CALIBRATION_PRESETS = Object.freeze([
  { key: 'iwf_45_plate', label: '올림픽 원판 지름 450mm(현장 전 원판 동일)', lengthCm: 45 },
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

/** 코끝~발목 관절 길이 ÷ 키 (인체측정 평균 ≈ 0.89). 랜드마크 구간은 키 전체가 아니라 이 비율만큼이다. */
export const NOSE_ANKLE_FRACTION = 0.89;

/** 오름차순 정렬 없이 q(0~1) 분위수. 빈 배열이면 null. */
export function percentile(values, q) {
  const a = (values || []).filter((v) => Number.isFinite(v)).sort((x, y) => x - y);
  if (!a.length) return null;
  const i = Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * q)));
  return a[i];
}

/**
 * 스쿼트·데드리프트는 앉으면 코~발목 길이가 줄어 cm/비율이 폭증한다(ROM 96~158cm 과대).
 * 서 있는 자세 = 큰 값 쪽이므로 상위 분위수(기본 90%)를 "선 키 비율"로 쓴다. 표본이 적으면 중앙값.
 */
export function uprightHeightRatio(samples, { minSamples = 20, q = 0.9 } = {}) {
  const a = (samples || []).filter((v) => Number.isFinite(v) && v > 0);
  if (!a.length) return null;
  return percentile(a, a.length >= minSamples ? q : 0.5);
}

export function bodyHeightScale(personHeightRatio, heightCm, heightFraction = 1) {
  const ratio = Number(personHeightRatio);
  const frac = Number(heightFraction) > 0 && Number(heightFraction) <= 1 ? Number(heightFraction) : 1;
  const height = Number(heightCm) * frac;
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

/**
 * 거리 환산 신뢰도(0~100). 기준물(원판 등)이 있으면 가장 높고, 키 환산은 표본 수·흔들림·기준물과의 일치도로 가감.
 * 반환 {pct, level:'high'|'mid'|'low', note, crossCheckPct}
 */
export function scaleConfidence({ scale, referenceScale, bodyScale, ratioSamples } = {}) {
  if (!scale || !scale.isCalibrated || !(scale.cmPerRatio > 0)) {
    return { pct: 0, level: 'low', note: '거리 기준 없음 — 키 입력 또는 기준물 보정 필요', crossCheckPct: null };
  }
  let pct;
  const notes = [];
  if (scale.source === 'reference') {
    // [2026-12-02] 'track' = 원판 원형 추적(움직임으로 확정한 바벨 원판의 지름 중앙값) — 색 덩어리 자동 인식보다 확실하다.
    pct = scale.auto ? (scale.autoTag === 'track' ? 90 : scale.autoTag === 'black' ? 78 : 84) : 88;
    if ((scale.referenceRatio || 0) < 0.08) { pct -= 12; notes.push('기준 구간이 짧음(길게 찍으면 더 정확)'); }
  } else {
    pct = 62;
    const n = (ratioSamples || []).filter(Number.isFinite).length;
    if (n >= 60) pct += 8; else if (n < 15) { pct -= 12; notes.push('선 자세 표본 부족'); }
    const hi = percentile(ratioSamples, 0.9), lo = percentile(ratioSamples, 0.5);
    if (hi && lo && n >= 15) {
      const spread = (hi - lo) / hi;
      if (spread < 0.08) pct += 8; else if (spread > 0.25) { pct -= 8; notes.push('자세 변화 큼(서 있는 구간 확보)'); }
    }
  }
  let crossCheckPct = null;
  // 원판 추적 기준은 키 환산과 비교하지 않는다 — 옆에서 찍으면 가까운 쪽 원판이 몸통보다 카메라에 30~40% 가까워
  // 두 값이 원래 다르게 나온다(바의 위아래 움직임은 원판 위치에서 재는 게 맞다).
  if (referenceScale?.cmPerRatio > 0 && bodyScale?.cmPerRatio > 0 && referenceScale.autoTag !== 'track') {
    crossCheckPct = Math.round(Math.abs(referenceScale.cmPerRatio - bodyScale.cmPerRatio) / referenceScale.cmPerRatio * 100);
    if (crossCheckPct <= 10) { pct += 8; notes.push(`키 환산과 ${crossCheckPct}% 차이로 일치`); }
    else if (crossCheckPct > 25) { pct -= 15; notes.push(`키 환산과 ${crossCheckPct}% 차이 — 기준 두 점·키 확인`); }
  }
  pct = Math.max(0, Math.min(100, Math.round(pct)));
  return { pct, level: pct >= 80 ? 'high' : pct >= 60 ? 'mid' : 'low', note: notes.join(' · '), crossCheckPct };
}

export function resolveDistanceScale({ referenceScale, personHeightRatio, heightCm, heightFraction = 1 } = {}) {
  if (referenceScale?.cmPerRatio > 0) {
    return { ...referenceScale, isCalibrated: true };
  }
  const body = bodyHeightScale(personHeightRatio, heightCm, heightFraction);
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
