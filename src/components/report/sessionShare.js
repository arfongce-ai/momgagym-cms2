// components/report/sessionShare.js
// ════════════════════════════════════════════════════════════════════════
//  '카카오톡으로 리포트 공유' 시 A4 리포트 이미지를 만들 수 있는지 판단하고,
//  세션(측정이력) 항목을 A4 리포트로 그리기 위한 순수 헬퍼 모음.
//   · 전용 리포트 화면이 있는 항목(saved-report/posture/rom)은 그대로 캡처.
//   · 그 외 세션(신체정보·바벨 리프팅·레거시 1RM/VBT/RSI 등)도 A4 요약
//     리포트(SessionShareReport)로 렌더 후 캡처해, 모든 측정이 동일하게
//     A4 결과 리포트 이미지로 카카오톡 전송되게 한다.
//   · 텍스트 피드 공유는 캡처 실패 시의 최후 폴백으로만 남는다.
// ════════════════════════════════════════════════════════════════════════

// [측정 결과리포트 공유 2026-08-19] 스쿼트/한다리서기(SLST)는 core 판정 모듈이
// 이미 "권위 소스" 규칙(무릎·골반=정면, 팔=측면, 상체=torsoLeanSource, 깊이=
// 양쪽 등)으로 대표값을 뽑아주는 전용 함수(extractSquatMetrics/legMetrics)가
// 있다 — 아래 default 분기(원시 필드 몇 개를 그대로 대문자 라벨로 나열)로
// 떨어지면 basis/measuredAt/torsoLeanSource 같은 내부 메타 필드가 그대로
// 노출된다(카카오톡 공유 리포트 실사용 신고로 발견).
import { extractSquatMetrics } from '../../ai-measure/core/squatBiomechanics';
import { legMetrics } from '../../ai-measure/core/singleLegStance';

// 통합 바벨 리프팅 페이로드(mode/metrics 구조)면 전용 LiftingReportDashboard 로 렌더.
export function isLiftingShapedSession(data = {}) {
  if (!data || typeof data !== 'object') return false;
  if (data.type === 'lifting') return true;
  if (data.mode === 'lifting' || data.mode === 'vbt' || data.mode === 'onerm') return true;
  return Boolean(data.metrics && typeof data.metrics === 'object'
    && (data.metrics.oneRM != null || data.metrics.meanVelocity != null || data.metrics.rangeOfMotion != null));
}

// [2026-12-11] '쉬운 버전 공유'가 상세 리포트와 실제로 다른지.
//  쉬운 버전(SimpleResultReport)은 통합 요약(buildSummaryData)만으로 그린다. 상세 리포트도 같은 요약으로 그리는
//  측정(전용 대시보드 없는 세션 → SessionShareReport)이나, 전용 시트가 결과 평가를 이미 쉬운 말로 담는
//  11·12 심폐지구력 · 13 시니어 · 14 PAPS · 15 스페셜 테스트는 결과 평가가 같아 쉬운 버전을 내지 않는다.
//  쉬운 버전을 남기는 곳: 전용 대시보드가 따로 있는 자세·ROM·보행/점프/스프린트·바벨 리프팅.
export function hasDistinctSimpleReport(item) {
  if (!item) return false;
  if (item.source === 'saved-report' || item.source === 'posture' || item.source === 'rom' || item.source === 'lifting') return true;
  if (item.source !== 'session') return false;
  return isLiftingShapedSession(item.report || item.session?.data || {});
}

// A4 캡처 가능 여부: 전용 리포트 화면이 있거나, 세션이라도 데이터가 있으면 가능.
export function canCaptureUnifiedResult(item) {
  if (!item) return false;
  if (item.source === 'saved-report' || item.source === 'posture' || item.source === 'rom' || item.source === 'lifting') return true;
  if (item.source !== 'session') return false;
  const data = item.report || item.session?.data;
  return Boolean(data && typeof data === 'object');
}

// ── 메뉴별 상세 값 추출 (A4 리포트의 '측정 값' 타일) ─────────────────────
//  값이 없으면(무의미) 생략 — 측정 정직성 원칙에 따라 빈 값은 그리지 않는다.
const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

function pushTile(list, label, value, unit = '', accent = false) {
  if (value == null || value === '') return;
  list.push({ label, value: String(value), unit, accent });
}

export function extractSessionDetailTiles(menu, data = {}) {
  const d = data || {};
  const tiles = [];
  switch (menu) {
    case 'onerm':
      pushTile(tiles, '추정 1RM', num(d.oneRM), 'kg', true);
      if (d.liftLabel) pushTile(tiles, '종목', d.liftLabel);
      if (num(d.weight) != null && num(d.reps) != null) pushTile(tiles, '입력', `${d.weight}kg × ${d.reps}회`);
      pushTile(tiles, '도전 차수', d.attemptNo ? `${d.attemptNo}차` : null);
      break;
    case 'vbt':
      pushTile(tiles, '평균속도', num(d.meanVelocity), 'm/s', true);
      pushTile(tiles, '최고속도', num(d.peakVelocity), 'm/s');
      pushTile(tiles, '트레이닝 존', d.zone || null);
      pushTile(tiles, '가동범위', num(d.romCm ?? d.rangeOfMotion), 'cm');
      break;
    case 'rsi':
      pushTile(tiles, 'RSI', num(d.rsi?.rsi ?? d.rsi), '', true);
      pushTile(tiles, '점프 높이', num(d.heightCm), 'cm');
      pushTile(tiles, '접지 시간', num(d.contactMs ?? d.groundContactMs), 'ms');
      break;
    case 'jump':
      pushTile(tiles, '점프 높이', num(d.heightCm), 'cm', true);
      pushTile(tiles, '최대 파워', num(d.peakPower), 'W');
      pushTile(tiles, 'RSI', num(d.rsi?.rsi ?? d.rsi), '');
      break;
    case 'body':
      pushTile(tiles, '체중', num(d.weight), 'kg', true);
      pushTile(tiles, '키', num(d.height), 'cm');
      if (num(d.systolic) != null && num(d.diastolic) != null) {
        pushTile(tiles, '혈압', `${d.systolic}/${d.diastolic}`, 'mmHg');
      }
      break;
    // [측정 결과리포트 공유 2026-08-19] squat/stance/gait이 이 switch에 없어서
    // 아래 default(원시 필드 나열)로 떨어져 basis/measuredAt/torsoLeanSource
    // 같은 내부 메타 필드가 라벨도 못 바뀐 채(BASIS/MEASUREDAT 등 대문자
    // camelCase) 그대로 노출되던 문제 — 카카오톡 공유 리포트 실사용 신고로
    // 발견. extractSquatMetrics()가 이미 "권위 소스" 규칙(무릎·골반=정면,
    // 팔=측면, 상체=torsoLeanSource, 깊이=양쪽 중 더 나쁜 값)으로 뽑아준
    // 대표값을 그대로 쓴다(unifiedReport.js의 keyMetrics/상태 판정과 동일 소스).
    case 'squat': {
      const m = extractSquatMetrics(d);
      const BASIS_KO = { front_side_combined: '정면+측면 결합', single_view_only: '단일 각도(재측정 권장)' };
      pushTile(tiles, '스쿼트 깊이', num(m.depthDeg), '도', true);
      pushTile(tiles, '상체 전방 기울기', num(m.torsoLeanDeg), '도');
      pushTile(tiles, '무릎 안쪽 쏠림', num(m.kneeValgusDeg), '도');
      pushTile(tiles, '골반 기울기', num(m.pelvicTiltDeg), '도');
      pushTile(tiles, '판정 근거', BASIS_KO[d.basis] || null);
      break;
    }
    case 'stance': {
      const left = legMetrics(d?.left);
      const right = legMetrics(d?.right);
      pushTile(tiles, '왼발 유지시간', left.holdMs != null ? Math.round(left.holdMs / 100) / 10 : null, '초', true);
      pushTile(tiles, '오른발 유지시간', right.holdMs != null ? Math.round(right.holdMs / 100) / 10 : null, '초', true);
      pushTile(tiles, '왼발 골반 기울기', num(left.pelvicTiltDeg), '도');
      pushTile(tiles, '오른발 골반 기울기', num(right.pelvicTiltDeg), '도');
      pushTile(tiles, '좌우 비대칭', d.asymmetryFlag ? '있음' : (d.asymmetryFlag === false ? '없음' : null));
      break;
    }
    case 'gait': {
      const m = d.metrics || {};
      pushTile(tiles, '케이던스', num(m.cadence ?? d.cadence), 'SPM', true);
      pushTile(tiles, '입지구간 비율', num(m.stancePct ?? d.stancePct), '%');
      pushTile(tiles, '골반 드롭', num(m.pelvicDropAbs ?? d.pelvicDropAbs), '%');
      pushTile(tiles, '무릎 대칭', num(m.kneeSymmetry ?? d.kneeSymmetry), '%');
      break;
    }
    default: {
      // 알 수 없는 메뉴: 대표적인 1차 숫자 필드 몇 개만 노출(최대 4개).
      const skip = new Set(['id', 'memberId', 'isVirtual', 'valid']);
      Object.entries(d)
        .filter(([k, v]) => !skip.has(k) && (typeof v === 'number' || typeof v === 'string') && String(v).length <= 24)
        .slice(0, 4)
        .forEach(([k, v]) => pushTile(tiles, k, v));
    }
  }
  return tiles;
}

// ── 직전 회차 대비 (2026-12-10) ─────────────────────────────────────────
//  원본 값 표(SessionDataSheet)에 있던 ▲▼ 비교를 A4 결과 리포트로 옮긴다.
//  같은 라벨의 타일끼리, 둘 다 숫자일 때만 차이를 계산한다(혈압 "120/80" 같은 문자열 값은 비교하지 않는다).
const toNum = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
export function compareTiles(tiles = [], prevTiles = []) {
  const prevByLabel = new Map((prevTiles || []).map((t) => [t.label, t.value]));
  return (tiles || []).map((t) => {
    const cur = toNum(t.value);
    const prev = toNum(prevByLabel.get(t.label));
    const delta = cur != null && prev != null ? Math.round((cur - prev) * 100) / 100 : null;
    return { ...t, delta, prevValue: prev };
  });
}
