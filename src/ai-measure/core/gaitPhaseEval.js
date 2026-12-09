// ai-measure/core/gaitPhaseEval.js
// [2026-12-09] 걸음 단계별 분석(gaitPhases.js)의 '편위 후보'를 교재 항목(원인·영향·확인 방법)과 이어
// 기존 교재 평가 카드(GaitTextbookEvalCard)가 그대로 보여 줄 수 있는 항목 모양으로 바꾼다.
//
//  - 원인·영향 문장은 gaitTextbookRef.js 에 이미 저장된 교재 문장을 그대로 가져온다(새로 쓰지 않는다).
//  - '측정값'·'확인 방법' 가운데 앱이 무엇을 쟀는지 설명하는 문장만 여기서 직접 쓴다.
//  - 수준(주의/유의미)은 gaitPhases.js 의 허용폭(PHASE_TUNING, 앱 보정값)에서만 나온다. 교재 숫자는 비교 기준(참고)일 뿐이다.
//  - 신뢰도가 낮으면 '유의미'를 '주의'로 낮춘다(표본 부족·비스듬한 촬영 등).
import {
  GAIT_OBSK_LR, GAIT_OBSK_EXFLEX, GAIT_OBSK_WOBBLE, GAIT_OBSK_HYPER,
  GAIT_OBSH_LIMIT, GAIT_OBSH_LIMIT_NOTES, GAIT_OBSH_EXCESS,
  GAIT_OBSA_PF_PHASES, GAIT_OBSA_PF_CAUSES, GAIT_OBSA_DF, GAIT_OBSA_DF2, GAIT_OBSA_DF_CAUSES, GAIT_OBSA_MISC,
  GAIT_PERRYHIPDEV_ITEMS,
} from './gaitTextbookRef.js';
import { PHASE_NAMES, PHASE_REF_END, PHASE_FIXED_PCT, CONTACT_LABEL } from './gaitPhases.js';
import { computeChangeRow } from './measurementComparison.js';

const items = (arr, i) => (arr?.[i]?.items || []);
const one = (arr, i, j) => items(arr, i)[j];
const hipDev = (name) => GAIT_PERRYHIPDEV_ITEMS.find((i) => i.name.startsWith(name));
const compact = (a) => a.filter((x) => typeof x === 'string' && x.trim());

const CONF_LABEL = { high: '높음', mid: '보통', low: '낮음' };
const IMAGE_CHECK = '측면 영상을 느리게 돌려 해당 단계에서 실제로 그렇게 보이는지 눈으로 확인(단일 카메라 2D 추정이라 각도는 실제보다 작거나 크게 나올 수 있습니다)';

// 후보 key → 교재 근거. causes·effects·notes 는 저장된 교재 문장, check 는 앱 쪽 확인 안내.
const EVIDENCE = {
  knee_hyperext: () => ({
    causes: compact([one(GAIT_OBSK_HYPER, 1, 0), one(GAIT_OBSK_HYPER, 2, 0), one(GAIT_OBSK_HYPER, 0, 0)]),
    effects: compact([one(GAIT_OBSK_HYPER, 1, 1), one(GAIT_OBSK_HYPER, 2, 2)]),
    check: [IMAGE_CHECK, '입각기에 무릎이 뒤로 젖혀지는 시점이 부하반응기인지 중간·말기 입각기인지 구분(원인이 다릅니다)', '2D 영상에서는 0° 근처의 작은 과신전을 정확히 못 재므로, 반복 측정과 수동 가동범위 확인을 함께'],
    ref: '교재 5.3.4 p.152~154, Perry 12장 표 12-1(과신전)',
  }),
  knee_lr_limited: () => ({
    causes: compact([one(GAIT_OBSK_LR, 0, 0), one(GAIT_OBSK_LR, 0, 2)]),
    effects: compact([one(GAIT_OBSK_LR, 0, 3)]),
    check: [IMAGE_CHECK, '발이 닿을 때 앞꿈치·발바닥 전체가 먼저 닿는지(발 접지 방식 항목) 함께 확인'],
    ref: '교재 5.3.1 p.147~148, Perry 9장 p.142(부하 반응기), 12장 표 12-1(굴곡제한)',
  }),
  knee_swing_limited: () => ({
    causes: compact([one(GAIT_OBSK_LR, 1, 2), one(GAIT_OBSK_LR, 1, 0)]),
    effects: compact([one(GAIT_OBSK_LR, 1, 1), one(GAIT_OBSK_LR, 1, 3)]),
    check: [IMAGE_CHECK, '발끝이 바닥을 스치는지(발가락 끌기), 반대쪽 뒤꿈치를 일찍 드는지(발돋움) 함께 확인', '전유각기에서 무릎이 충분히 굽혀지는지(40° 안팎)부터 확인'],
    ref: '교재 5.3.1 p.149~150, Perry 9장 p.147~148, 12장 표 12-1',
  }),
  knee_excess_mst: () => kneeExcess(),
  knee_excess_tst: () => kneeExcess(),
  knee_tsw_excess: () => ({
    causes: compact([one(GAIT_OBSK_EXFLEX, 1, 0)]),
    effects: compact([one(GAIT_OBSK_EXFLEX, 1, 3)]),
    check: [IMAGE_CHECK, '접지 직전에 무릎이 펴지는지, 그리고 보폭이 줄었는지 함께 확인', one(GAIT_OBSK_EXFLEX, 1, 2)],
    ref: '교재 5.3.2 p.151~152, Perry 9장 p.150, 12장 표 12-1(과도한 굴곡)',
  }),
  knee_wobble: () => ({
    causes: compact([GAIT_OBSK_WOBBLE[1]]),
    effects: compact([GAIT_OBSK_WOBBLE[2]]),
    check: [GAIT_OBSK_WOBBLE[0], '2D 좌표 떨림과 구분하기 어려워 낮은 신뢰도입니다. 영상으로 입각기 무릎이 번갈아 굽혔다 펴는지 확인'],
    ref: '교재 5.3.3 p.152, Perry 12장 표 12-1(동요)',
  }),
  hip_ext_limited: () => ({
    causes: compact([...items(GAIT_OBSH_EXCESS, 2).slice(0, 5)]),
    effects: compact([...items(GAIT_OBSH_EXCESS, 3).slice(0, 4)]),
    check: [IMAGE_CHECK, '이 앱은 골반 기울기를 반영하지 않은 허벅지 각도라, 골반이 앞으로 기울어 있으면 실제 고관절 신전이 가려질 수 있습니다', '토마스 기법으로 고관절 굴곡 구축 확인(장경인대 단축은 따로 확인)', 'Perry 14장 p.262~263·271: 굴곡 구축이 크면 골반이 앞으로 기울어 끌려가고(40°를 넘으면 초기접지기부터 두덩뼈결합이 내려가는 자세), 체간 뒤로 기울기·요추 전만이 같이 보일 수 있으니 측면 영상에서 함께 확인'],
    ref: '교재 5.4.2 p.160~162, Perry 9장 p.146(말기 입각기 고관절 신전), 13장 p.243~245(굴곡 구축·장경인대·경직·통증), 14장 p.262~263·271',
  }),
  hip_flex_excess_lr: () => {
    const d = hipDev('과도한 굴곡');
    return {
      causes: compact(d?.causes || []),
      effects: compact([d?.meaning]),
      check: [IMAGE_CHECK, '이 앱은 골반 기울기를 반영하지 않은 허벅지 각도라, 골반이 앞으로 기울어 있으면 고관절 굽힘이 더 크게 나올 수 있습니다', '교재 기준(30° 초과)을 그대로 쓴 값이라 실제 영상에서 검증되지 않았습니다. 몸통 앞기울기·허리 앞굽음(요추 전만)이 같이 보이는지 확인', '다른 교재의 정상 고관절각 25~30°는 골반 기울기(약 10°)를 포함한 값이고, 이 앱은 허벅지 각도(정상 약 20°)라 두 값을 바로 비교하지 않기', 'Perry 14장 p.273~274: 부하반응기·중간입각기 초기에 엉덩관절 신전근이 약하면 골반이 앞으로 떨어지고 체간도 따라 앞으로 기울며, 넙다리네갈래근 약증도 부하반응기에 체간 앞기울기를 부릅니다 — 체간 앞기울기가 같은 시기에 보이는지 확인'],
      ref: 'Perry 13장 p.240~246(과도한 굴곡, 체중수용기 >30°), 14장 p.273~274',
    };
  },
  hip_swing_limited: () => ({
    causes: compact(items(GAIT_OBSH_LIMIT, 2)),
    effects: compact(items(GAIT_OBSH_LIMIT, 3)),
    check: [IMAGE_CHECK, GAIT_OBSH_LIMIT_NOTES[0], '골반 후경·들어 올림·체간 측굴 같은 대상운동이 같이 보이는지 확인', 'Perry 14장: 유각기 굴곡이 모자라면 골반 후방경사(p.264)·체간 뒤로 기울기(p.271~272)·골반 올림(p.265)·반대쪽 체간 기울기(p.278)로 보상할 수 있어 후방·측면 영상에서 함께 확인'],
    ref: '교재 5.4.1 p.158~160, Perry 9장 p.148~149(유각기 고관절 굴곡), 13장 p.246~249(제한된 굴곡), 14장 p.264~265·271~272·278',
  }),
  ankle_df_limited: () => ({
    causes: compact(items(GAIT_OBSA_PF_CAUSES, 0)),
    effects: compact([...items(GAIT_OBSA_PF_PHASES, 2).slice(0, 1), ...items(GAIT_OBSA_PF_PHASES, 3).slice(0, 1)]),
    check: [IMAGE_CHECK, '발목 가동범위(배측굴곡)와 종아리 근육 길이를 직접 확인', '입각기에 발바닥 전체가 닿는지 확인', 'Perry 14장 p.273: 중간입각기~전유각기에 발목 저측굴곡이 계속되면(가자미근·비복근 경직·구축) 체중 벡터가 발 위에 놓여 체간 앞기울기가 따라옵니다 — 체간이 앞으로 기우는지 함께 확인'],
    ref: '교재 5.1.1 과도한 저굴(중간·말기 입각기), Perry 9장 p.145~146, 14장 p.273',
  }),
  ankle_df_excess: () => ({
    causes: compact([...items(GAIT_OBSA_DF_CAUSES, 0), ...items(GAIT_OBSA_DF_CAUSES, 1).slice(0, 1)]),
    effects: compact([GAIT_OBSA_DF2[1], GAIT_OBSA_DF2[0]]),
    check: [IMAGE_CHECK, GAIT_OBSA_DF[0], '말기 입각기에 뒤꿈치를 드는지(뒤꿈치 듦 항목)와 함께 확인'],
    ref: '교재 5.1.2 과도한 배굴',
  }),
  ankle_psw_weak: () => ({
    causes: compact(items(GAIT_OBSA_PF_CAUSES, 0)),
    effects: compact(items(GAIT_OBSA_PF_PHASES, 4).slice(0, 2)),
    check: [IMAGE_CHECK, '말기 입각기 뒤꿈치 듦과 반대쪽 보폭(STED)을 같이 확인'],
    ref: '교재 5.1.1 전유각기·초기 유각기, Perry 9장 p.147(전유각기 발목 저측굴곡 15°)',
  }),
  ankle_swing_drop: () => ({
    causes: compact([GAIT_OBSA_MISC[2]?.cause, ...items(GAIT_OBSA_PF_PHASES, 5).slice(0, 1)]),
    effects: compact([GAIT_OBSA_MISC[2]?.effect]),
    check: [IMAGE_CHECK, '발끝이 바닥을 스치는지, 접지 때 앞꿈치·발바닥 전체가 먼저 닿는지 확인', '앞정강근(발목 들어올림 근육) 근력 확인'],
    ref: '교재 5.1.7(발가락 끌기), 5.1.1 중간·말기 유각기, Perry 9장 p.149~150',
  }),
  heel_rise_early: () => ({
    causes: compact([GAIT_OBSA_MISC[0]?.cause]),
    effects: compact([GAIT_OBSA_MISC[0]?.effect]),
    check: [IMAGE_CHECK, '부하 반응기·중간 입각기에 발목이 과도하게 저측굴곡하는지, 무릎이 과하게 굽는지 함께 확인', '앞발(중족골두) 통증 또는 종골 통증 여부 확인'],
    ref: '교재 5.1.5(너무 이른 발꿈치 들고 걷기)',
  }),
  heel_rise_late: () => ({
    causes: compact([GAIT_OBSA_MISC[1]?.cause]),
    effects: compact([GAIT_OBSA_MISC[1]?.effect]),
    check: [IMAGE_CHECK, '말기 입각기에 뒤꿈치가 들리는지 눈으로 확인(발 피치 2D 추정이라 약하게 들리는 경우는 놓칠 수 있습니다)', '발목 배측굴곡이 과한지(과도한 배굴 항목), 발가락 관절 신전이 되는지 함께 확인', 'Perry 14장 p.268~269: 말기입각기 뒤꿈치 들기가 부족하면(종아리 근육 약증) 하지가 상대적으로 짧아져, 같은 쪽 골반이 내려가거나 과도하게 뒤로 도는 보상이 따라올 수 있습니다 — 후방 영상에서 골반 높이도 함께 확인'],
    ref: '교재 5.1.6(발꿈치를 못 드는 경우), Perry 14장 p.268~269',
  }),
  contact_fore: () => ({
    causes: compact([...items(GAIT_OBSA_PF_PHASES, 0).slice(0, 4), one(GAIT_OBSK_LR, 0, 0)]),
    effects: compact(items(GAIT_OBSA_PF_PHASES, 1).slice(0, 1)),
    check: [IMAGE_CHECK, '접지 순간 발끝이 먼저 닿는지, 뒤꿈치가 바닥에 닿는지 확인(달리기는 정상 범위가 달라 이 항목은 걷기에만 씁니다)'],
    ref: '교재 5.1.1 초기 닿기, Perry 9장 p.140(초기 접지기)',
  }),
};

function kneeExcess() {
  return {
    causes: compact([one(GAIT_OBSK_EXFLEX, 0, 0), one(GAIT_OBSK_EXFLEX, 0, 1)]),
    effects: compact([one(GAIT_OBSK_EXFLEX, 0, 4)]),
    check: [IMAGE_CHECK, one(GAIT_OBSK_EXFLEX, 0, 2), '고관절·발목(과도한 배굴) 각도가 같이 벗어나는지 확인'],
    ref: '교재 5.3.2 p.150~151, Perry 9장 p.144~146, 12장 표 12-1(과도한 굴곡)',
  };
}

// 좌우 차이 후보는 같은 관절의 편위 후보 근거를 빌린다
const LR_BASE = { lr_diff_knee_lr: 'knee_lr_limited', lr_diff_knee_swing: 'knee_swing_limited', lr_diff_hip_ext: 'hip_ext_limited', lr_diff_hip_swing: 'hip_swing_limited', lr_diff_ankle_df: 'ankle_df_limited' };

export function phaseEvidenceFor(key) {
  const direct = EVIDENCE[key];
  if (direct) return direct();
  const base = LR_BASE[key];
  if (base) {
    const e = EVIDENCE[base]();
    return { ...e, check: ['좌우를 같은 영상·같은 단계에서 비교한 값입니다. 어느 쪽이 정상 범위 쪽인지는 아래 단계별 표와 영상으로 확인', ...e.check], ref: `좌우 비교 · ${e.ref}` };
  }
  return {
    causes: ['좌우 차이는 한쪽 다리의 통증·근력·가동범위 차이 또는 촬영 각도·랜드마크 오차 때문일 수 있습니다.'],
    effects: [],
    check: [IMAGE_CHECK],
    ref: '좌우 비교',
  };
}


function measuredText(c, pa) {
  const conf = CONF_LABEL[c.confidence] || '';
  const tail = `분석한 걸음 ${c.cycles}회 · 신뢰도 ${conf}`;
  if (c.key.startsWith('lr_diff_') || c.key.startsWith('run_lr_diff_')) {
    return `왼쪽 ${c.valueLeft}° · 오른쪽 ${c.valueRight}° (차이 ${c.value}°), ${tail}`;
  }
  if (c.key === 'run_contact_mismatch') return `왼쪽 ${CONTACT_LABEL[c.valueLeft] || c.valueLeft} · 오른쪽 ${CONTACT_LABEL[c.valueRight] || c.valueRight}, ${tail}`;
  const unit = c.unit || '';
  const refTxt = c.ref == null ? '' : ` (비교 기준 ${typeof c.ref === 'number' ? `${c.ref}${unit}` : c.ref})`;
  if (c.key === 'contact_fore') return `접지 직후 발 각도 ${c.value}° (발끝이 아래)${refTxt}, ${tail}`;
  if (c.value == null) return `발견되지 않음(뒤꿈치 듦 감지율 낮음), ${tail}`;
  void pa;
  if (c.key === 'knee_hyperext') return `무릎 굴곡 ${c.value}° (0° 미만은 뒤로 젖혀진 쪽)${refTxt}, ${tail}`;
  return `${c.value}${unit}${refTxt}, ${tail}`;
}

/** 단계 분석 결과(metrics.phaseAnalysis) → 교재 평가 카드 항목들 */
export function buildPhaseItems(pa) {
  if (!pa?.ok || !Array.isArray(pa.candidates)) return [];
  return pa.candidates.map((c) => {
    const ev = phaseEvidenceFor(c.key);
    const lowConf = c.confidence === 'low' || pa.confidence === 'low';
    const level = c.level === 'risk' && !lowConf ? 'risk' : 'caution';
    return {
      key: `tb_phase_${c.key}${c.side && c.side !== 'both' ? `_${c.side}` : ''}`,
      title: c.title,
      level,
      measured: measuredText(c, pa),
      verdict: `걸음을 8단계로 나눠 본 값에서 "${c.title}" 소견이 나왔습니다. 확정이 아니라 후보이며, 영상으로 확인해야 합니다.`,
      causes: ev.causes,
      effects: ev.effects,
      check: ev.check,
      ref: ev.ref,
      atlas: [],
    };
  });
}

// ── 전/후 비교 ──
// 지난 측정과 이번 측정 둘 다 단계 분석이 되고 걷기/달리기가 같을 때만 비교한다.
// 걷기: 값이 Perry 9장 기준(참고)에 가까워졌는지('closerTargetBetter')와 좌우 차이가 줄었는지를 본다.
// 기준에 가까워지는 것이 곧 '좋아짐'은 아니며(2D 추정·개인차), 변화 방향을 알려 주는 용도다.
const avg = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.round(((a + b) / 2) * 10) / 10 : null);
const absDiff = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.round(Math.abs(a - b) * 10) / 10 : null);
function walkMetrics(pa) {
  const L = pa.sides?.left; const R = pa.sides?.right;
  if (!L || !R) return null;
  return {
    kneeLr: avg(L.peaks.kneeLrPeak, R.peaks.kneeLrPeak),
    kneeSwing: avg(L.peaks.kneeSwingPeak, R.peaks.kneeSwingPeak),
    kneeTsw: avg(L.peaks.kneeTswEnd, R.peaks.kneeTswEnd),
    hipExt: avg(L.peaks.hipExtMax, R.peaks.hipExtMax),
    hipSwing: avg(L.peaks.hipSwingPeak, R.peaks.hipSwingPeak),
    hipLr: avg(L.peaks.hipLrPeak, R.peaks.hipLrPeak),
    ankleDf: avg(L.peaks.ankleDfStanceMax, R.peaks.ankleDfStanceMax),
    heel: L.heelRiseDetectedFrac >= 0.5 && R.heelRiseDetectedFrac >= 0.5 ? avg(L.heelRisePct, R.heelRisePct) : null,
    dKneeSwing: absDiff(L.peaks.kneeSwingPeak, R.peaks.kneeSwingPeak),
    dHipExt: absDiff(L.peaks.hipExtMax, R.peaks.hipExtMax),
    dAnkleDf: absDiff(L.peaks.ankleDfStanceMax, R.peaks.ankleDfStanceMax),
  };
}
function runMetrics(pa) {
  const L = pa.running?.left; const R = pa.running?.right;
  if (!L || !R) return null;
  return {
    dStance: absDiff(L.kneeStancePeak, R.kneeStancePeak),
    dSwing: absDiff(L.kneeSwingPeak, R.kneeSwingPeak),
    dHip: absDiff(L.hipExtMax, R.hipExtMax),
  };
}
export function phaseChangeRows(prevPa, curPa) {
  if (!prevPa?.ok || !curPa?.ok || prevPa.mode !== curPa.mode) return [];
  if (curPa.mode === 'run') {
    const p = runMetrics(prevPa); const c = runMetrics(curPa);
    if (!p || !c) return [];
    return [
      computeChangeRow('좌우 접지 후 무릎 굽힘 차이', p.dStance, c.dStance, '°', 'lowerBetter'),
      computeChangeRow('좌우 유각기 무릎 굽힘 차이', p.dSwing, c.dSwing, '°', 'lowerBetter'),
      computeChangeRow('좌우 뒤로 뻗는 고관절 차이', p.dHip, c.dHip, '°', 'lowerBetter'),
    ];
  }
  const p = walkMetrics(prevPa); const c = walkMetrics(curPa);
  if (!p || !c) return [];
  return [
    computeChangeRow('부하반응기 무릎 굽힘(좌우 평균)', p.kneeLr, c.kneeLr, '°', 'closerTargetBetter', PHASE_REF_END.lr.knee),
    computeChangeRow('유각기 무릎 최대 굽힘(좌우 평균)', p.kneeSwing, c.kneeSwing, '°', 'closerTargetBetter', PHASE_REF_END.isw.knee),
    computeChangeRow('접지 직전 무릎(좌우 평균)', p.kneeTsw, c.kneeTsw, '°', 'closerTargetBetter', PHASE_REF_END.tsw.knee),
    computeChangeRow('입각기 고관절 최대 신전(좌우 평균)', p.hipExt, c.hipExt, '°', 'closerTargetBetter', PHASE_REF_END.tst.hip),
    computeChangeRow('부하반응기 고관절 굽힘(좌우 평균)', p.hipLr, c.hipLr, '°', 'closerTargetBetter', PHASE_REF_END.lr.hip),
    computeChangeRow('유각기 고관절 최대 굽힘(좌우 평균)', p.hipSwing, c.hipSwing, '°', 'closerTargetBetter', PHASE_REF_END.msw.hip),
    computeChangeRow('입각기 발목 최대 배측굴곡(좌우 평균)', p.ankleDf, c.ankleDf, '°', 'closerTargetBetter', PHASE_REF_END.tst.ankle),
    computeChangeRow('뒤꿈치 듦 시점(좌우 평균)', p.heel, c.heel, '%', 'closerTargetBetter', PHASE_FIXED_PCT.mstEnd),
    computeChangeRow('좌우 유각기 무릎 굽힘 차이', p.dKneeSwing, c.dKneeSwing, '°', 'lowerBetter'),
    computeChangeRow('좌우 고관절 신전 차이', p.dHipExt, c.dHipExt, '°', 'lowerBetter'),
    computeChangeRow('좌우 발목 배측굴곡 차이', p.dAnkleDf, c.dAnkleDf, '°', 'lowerBetter'),
  ].filter(Boolean);
}
