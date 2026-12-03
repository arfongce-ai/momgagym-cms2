// ai-measure/core/multiCamMetrics.js
// 3카메라(옆·뒤·앞)에서 카메라별로 따로 쌓은 요약을 기존 보행 리포트 metrics 형태 하나로 합친다(순수 함수).
// 기존 GaitReportDashboard·ClinicalFlagCard·scoring 이 읽는 필드 이름·게이팅 규칙을 그대로 따른다:
//  · 옆: 케이던스·입각/유각·몸통 기울기·무릎각·수직 진폭·보폭 비대칭·접지/체공/오버스트라이드/팔 스윙
//  · 뒤: 골반 낙하·보행폭·가위걸음·교차보행·팔 교차·발 진행각
//  · 앞: 무릎 정렬(외반/내반) + 뒤가 없을 때 보행폭·가위걸음 등 대체
// 해당 방향 카메라가 없으면 그 지표는 null — 화면이 "측정 안 됨"과 "정상"을 구분한다.

const pick = (...vals) => vals.find((v) => v !== undefined && v !== null) ?? null;

/**
 * @param {{
 *   side?:  {cycle?:object, angles?:object, biomech?:object, runMech?:object}|null,
 *   back?:  {cycle?:object, biomech?:object}|null,
 *   front?: {cycle?:object, biomech?:object, kneeAlignment?:object}|null,
 *   gaitMode?: 'walk'|'run'|null,
 * }} v   카메라별 요약(없으면 null)
 */
export function buildMultiCamMetrics(v = {}) {
  const side = v.side || null;
  const back = v.back || null;
  const front = v.front || null;

  // 케이던스 등 주기 지표: 옆 → 뒤 → 앞 중 유효한 첫 값(옆이 가장 신뢰)
  const cycleSrc = [side, back, front].map((x) => x?.cycle).find((c) => c && c.valid) || side?.cycle || back?.cycle || front?.cycle || {};
  const cycleFrom = side?.cycle?.valid ? 'side' : back?.cycle?.valid ? 'back' : front?.cycle?.valid ? 'front' : null;

  const sb = side?.biomech || {};
  const bb = back?.biomech || {};
  const fb = front?.biomech || {};
  // 정면/후면 공통 지표는 뒤 우선, 없으면 앞
  const rear = (key) => pick(bb[key], fb[key]);

  const hasSide = !!side;
  const hasBack = !!back;
  const hasFront = !!front;

  const metrics = {
    cadence: cycleSrc.averageCadenceSpm ?? null,
    cadenceSource: cycleSrc.cadenceSource ?? null,
    stepCountCadenceSpm: cycleSrc.stepCountCadenceSpm ?? null,
    frequencyCadenceSpm: cycleSrc.frequencyCadenceSpm ?? null,
    stepSpanSec: cycleSrc.stepSpanSec ?? null,
    stancePct: cycleSrc.stancePct ?? null,
    swingPct: cycleSrc.swingPct ?? null,
    totalSteps: cycleSrc.totalSteps ?? 0,
    signalAmp: cycleSrc.signalAmp ?? null,
    valid: !!(side?.cycle?.valid || back?.cycle?.valid || front?.cycle?.valid),
    angles: side?.angles ?? null,

    // 옆 전용
    trunkLean: hasSide ? sb.trunkLean ?? null : null,
    kneeFlexion: hasSide ? sb.kneeFlexion ?? null : null,
    verticalOscillation: hasSide ? sb.verticalOscillation ?? null : null,
    kneeSymmetry: pick(sb.kneeSymmetry, bb.kneeSymmetry, fb.kneeSymmetry),
    strideToHeight: hasSide ? sb.strideToHeight ?? null : null,
    trunkLeanAssessment: hasSide ? sb.trunkLeanAssessment ?? null : null,
    strideLengthAssessment: hasSide ? side?.cycle?.strideLengthAssessment ?? null : null,

    // 뒤 전용(골반 낙하) — 정의상 후면에서만 의미
    pelvicDrop: hasBack ? bb.pelvicDrop ?? null : null,
    pelvicDropAbs: hasBack ? bb.pelvicDropAbs ?? null : null,
    pelvicDropAssessment: hasBack ? bb.pelvicDropAssessment ?? null : null,

    // 뒤·앞 공통(뒤 우선)
    stepWidthAssessment: hasBack || hasFront ? rear('stepWidthAssessment') : null,
    scissoringAssessment: hasBack || hasFront ? rear('scissoringAssessment') : null,
    crossoverAssessment: hasBack || hasFront ? rear('crossoverAssessment') : null,
    armCrossAssessment: hasBack || hasFront ? rear('armCrossAssessment') : null,
    toeAngleAssessment: hasBack || hasFront ? rear('toeAngleAssessment') : null,

    // 앞 전용(무릎 정렬)
    kneeAlignment: hasFront ? front?.kneeAlignment ?? null : null,

    gaitMode: v.gaitMode ?? null,
    // 접지·체공·오버스트라이드·팔 스윙: 옆 카메라 기준(옆이 없으면 계산 불가)
    runMechanics: hasSide ? side?.runMech ?? null : null,
  };
  return { metrics, cycleFrom, views: { side: hasSide, back: hasBack, front: hasFront } };
}
