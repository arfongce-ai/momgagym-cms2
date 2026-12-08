// ai-measure/core/gaitTextbookEval.js
//
// [교재 기반 직접 평가 2026-12-08] 보행·스프린트 측정값(세션 요약)을 《관찰을 통한 보행분석》
// 항목에 직접 연결해 "무엇이 문제로 평가되는지 · 교재상 원인 후보 · 영향 · 확인 방법"을 문장으로 돌려준다.
//
// 원칙
//  - 판정 수준(주의/유의미)은 앱에 이미 있는 기준(GAIT_TUNING·GAIT_RANGES)만 쓴다. 새 규준 수치를 만들지 않는다.
//  - 교재 수치(예: 족관절 전유각기 20° 저굴)는 "참고 값"으로만 보여 주고 판정에는 쓰지 않는다.
//  - 이번 측정이 세션 전체 요약(평균·최소·최대)이라 걸음 단계별 각도는 모른다. 그래서 단계별 항목
//    (낮은 발꿈치·발바닥 닿기·과도한 배굴 등)은 평가하지 못했다고 `notEvaluated`에 적는다.
//  - 순수 함수: 화면(GaitTextbookEvalCard.jsx)과 테스트가 같이 쓴다.
import { GAIT_TUNING } from './gaitBiomechanics';
import { GAIT_RANGES } from './scoring';

const SIDE = { left: '왼쪽', right: '오른쪽' };
const OPP = { left: '오른쪽', right: '왼쪽' };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const r1 = (v) => Math.round(v * 10) / 10;
const LEVEL_RANK = { risk: 2, caution: 1 };

// 좌우 차이(%) = |L-R| / 평균 × 100 — 보폭 비대칭(GaitCycleTracker)과 같은 정의
const asymPct = (l, r) => {
  if (!(l > 0) || !(r > 0)) return null;
  return r1((Math.abs(l - r) / ((l + r) / 2)) * 100);
};
const asymLevel = (pct) => {
  if (pct == null) return null;
  if (pct >= GAIT_TUNING.strideAsymmetryFlagPct) return 'risk';
  if (pct >= GAIT_TUNING.strideAsymmetryWarnPct) return 'caution';
  return null;
};

function pelvicItem(m, orientation) {
  const a = m.pelvicDropAssessment;
  if (orientation !== 'back' || !a || a.level === 'normal') return null;
  const side = SIDE[a.side] || '';
  const opp = OPP[a.side] || '반대쪽';
  return {
    key: 'tb_pelvic',
    title: `골반 낙하 → ${opp} 고관절 외전근(중둔근) 기능 저하`,
    level: a.level,
    measured: `${side} 골반이 측정 중 최대 ${a.amplitudePct}% 처짐(신장 대비)`,
    verdict: a.level === 'risk'
      ? `${side} 골반이 입각기에 뚜렷하게 처집니다. ${opp} 다리의 고관절 외전근 기능 저하(Trendelenburg형 보행)로 평가됩니다.`
      : `${side} 골반이 입각기에 경미하게 처지는 경향이 있어, ${opp} 다리의 고관절 외전근 기능 저하 초기 소견으로 평가됩니다.`,
    causes: [
      `${opp} 대퇴근막장근·중둔근·소둔근 근력 저하 — 교재상 중간 입각기에 골반 측방경사(정상 약 4°)를 이 근육들이 원심성으로 제어합니다(2.6 고관절, p.78~88)`,
      '통증을 피하느라 외전근 활동이 줄어드는 경우',
    ],
    effects: ['한쪽 다리로 서는 시기의 골반 안정이 깨져 보행 안정성과 충격 전달이 나빠집니다.'],
    check: ['후방 영상에서 입각 다리 쪽 골반이 처지는지 확인', '한쪽 다리 지지 안정성 체크와 중둔근 도수근력검사(3장 3.6)로 확정'],
    ref: '교재 2.6 고관절 p.78~88, 3장 3.6',
    atlas: [19, 20, 21],
  };
}

function trunkItem(m, orientation) {
  const t = m.trunkLeanAssessment;
  if (orientation !== 'side' || !t || t.level === 'normal') return null;
  return {
    key: 'tb_trunk',
    title: '체간 기울기 이상 — 앞으로 기울어짐(대상운동) 또는 고관절 신전 제한 보상',
    level: t.level,
    measured: `체간이 수직에서 평균 ${t.avgDeg}° 벗어남(앱 임계 ${t.flagDeg}°)`,
    verdict: t.level === 'risk'
      ? `체간 기울기가 뚜렷합니다. 앞으로 기울어진 경우 교재의 "체간의 앞으로 기울어짐(anterior tilt)" 대상운동으로 평가하며, 뒤로 젖혀진 경우는 고관절 신전 제한 보상으로 평가합니다(방향은 영상으로 구분).`
      : `체간 기울기가 다소 벗어나는 경향입니다. 앞으로 기울어진 경우 "체간의 앞으로 기울어짐" 대상운동 초기 소견으로 봅니다(방향은 영상으로 구분).`,
    causes: [
      '족관절 과도한 저굴(저굴 구축·배굴근 약화 등)을 피하려고 몸을 앞으로 보내는 대상운동 — 중간 입각기 3가지 대상운동 중 하나(5.1.1, p.132~133)',
      '고관절 신전 제한 — 말기 입각기에 약 20° 신전(trailing position)을 확보하지 못해 체간으로 보상하는 경우(2.6 고관절, p.78~88)',
    ],
    effects: [
      '고관절 신근군과 배근군의 활동이 강요되어 과부하가 될 수 있고, 심하면 정상 보행속도의 약 15% 수준으로 느려집니다(p.133).',
    ],
    check: ['측면 영상에서 기울어진 방향 확인', '족관절 배굴 가동범위와 하퇴삼두근 길이, 고관절 신전 가동범위 확인'],
    ref: '교재 5.1.1 p.132~133, 2.6 고관절 p.78~88',
    atlas: [18, 42, 35],
  };
}

function strideItem(m, orientation) {
  const s = m.strideLengthAssessment;
  if (orientation !== 'side' || !s || s.level === 'normal' || s.asymmetryPct == null) return null;
  const short = SIDE[s.shorterSide] || '한쪽';
  const other = OPP[s.shorterSide] || '반대쪽';
  return {
    key: 'tb_stride',
    title: `좌우 보폭 비대칭 — ${short} 보폭이 짧음`,
    level: s.level,
    measured: `좌우 보폭 길이 차이 ${s.asymmetryPct}%(앱 임계 ${s.flagPct}%), ${short} 쪽이 더 짧음`,
    verdict: s.level === 'risk'
      ? `${short} 보폭이 뚜렷하게 짧습니다. 교재상 한쪽 보폭 축소는 반대쪽(${other}) 입각 다리의 흔들지레 기능 저하나 ${short} 다리의 굴곡·신전 제한으로 평가합니다(어느 쪽인지는 영상으로 구분).`
      : `${short} 보폭이 다소 짧은 경향입니다. ${other} 입각 다리의 흔들지레 기능 저하나 ${short} 다리의 움직임 제한 초기 소견으로 봅니다.`,
    causes: [
      `${other} 다리: 과도한 저굴로 발꿈치 흔들지레 감소, 발꿈치를 못 드는 경우(하퇴삼두근 근력부족·족관절 또는 중족골두 통증·발가락 신전 부족) → 반대측 보폭(STED) 축소(5.1.1·5.1.6, p.130~145)`,
      `${short} 다리: 고관절 굴곡·슬관절 신전 부족(발가락 끌기 원인과 같은 항목, 5.1.7 p.145)`,
    ],
    effects: ['보행속도가 줄고 에너지 소비가 늘며, 짧은 쪽은 발가락 끌기·걸려 넘어질 위험이 커질 수 있습니다.'],
    check: ['측면 영상에서 입각 다리의 발꿈치 들기 유무와 발꿈치→전족부 순서 확인', '발목 가동범위와 하퇴삼두근 근력 확인'],
    ref: '교재 5.1.1 p.130~133, 5.1.6~5.1.7 p.145',
    atlas: [34, 35, 48],
  };
}

function kneeSymItem(m) {
  const v = num(m.kneeSymmetry);
  if (v == null) return null;
  const R = GAIT_RANGES.kneeSym;
  if (v >= R.good[0]) return null;
  const level = v >= R.warn[0] ? 'caution' : 'risk';
  const kl = num(m.kneeFlexion?.left?.min);
  const kr = num(m.kneeFlexion?.right?.min);
  // 무릎 각도 180° = 완전 신전, 작을수록 깊게 굽힘 → 최대 굴곡 = 180 − min
  const fl = kl != null ? 180 - kl : null;
  const fr = kr != null ? 180 - kr : null;
  let weak = null;
  if (fl != null && fr != null && Math.abs(fl - fr) >= 1) weak = fl < fr ? 'left' : 'right';
  const side = weak ? SIDE[weak] : null;
  const peak = fl != null && fr != null ? `최대 굴곡 왼쪽 ${Math.round(fl)}° · 오른쪽 ${Math.round(fr)}°` : null;
  return {
    key: 'tb_knee_sym',
    title: side ? `좌우 무릎 비대칭 — ${side} 무릎 굴곡 감소(굴곡제한 경향)` : '좌우 무릎 움직임 비대칭',
    level,
    measured: `무릎 대칭 ${v}%(정상 ${R.good[0]}~${R.good[1]}%)${peak ? ', ' + peak : ''}`,
    verdict: side
      ? `${side} 무릎이 반대쪽보다 덜 굽혀집니다. 한 걸음 중 최대 굴곡은 유각기에 나오므로(교재 약 60°), ${side} 전유각기·초기 유각기 슬관절 굴곡제한(limited flexion) 소견으로 평가됩니다. 부하 반응기 굴곡제한 여부는 이 값으로 구분되지 않습니다.`
      : '좌우 무릎 움직임이 서로 다릅니다. 어느 쪽이 제한인지는 영상으로 확인하며, 교재의 굴곡제한·과도한 굴곡 항목으로 구분합니다.',
    causes: [
      '전유각기·초기 유각기: 저굴근군 또는 슬관절 신근군 과긴장, 운동제어 부족, 슬관절 통증, 슬관절 신전 구축(5.3.1, p.149)',
      '전유각기·초기 유각기: 슬곡근 과긴장 또는 고관절 굴근군 근력부족으로 대퇴 전방 움직임이 줄어든 경우(p.149)',
      '말기 입각기 발꿈치 들기 부족, 과도한 고관절 굴곡에 수반하는 이차적 현상(p.149)',
      '부하 반응기: 대퇴사두근 근력부족·과긴장, 슬관절 통증, 하퇴삼두근 과긴장에 의한 전족부·발바닥 전체 초기 닿기, 고유수용기 장애(p.147~148)',
    ],
    effects: [
      '초기 유각기에 발끝이 들리지 않아 발끝을 끄는(toe drag) 쪽으로 이어지고, 족관절 과도한 배굴과 발꿈치 닿는 시간 연장이 따라옵니다(p.149~150).',
      '대상운동으로 에너지 소비가 늘고, 발 들기를 위한 고관절·슬관절 굴근군 근력 요구가 높아집니다(p.149~150).',
      '부하 반응기 굴곡제한이면 충격흡수 기능이 손상되고 슬관절 관절낭 후방 손상 위험이 있습니다(그림 5.14, p.148).',
    ],
    check: [
      '대칭 %는 좌우 평균 무릎 각도, 굴곡 크기는 걸음 중 최대 굴곡 기준이며 단계별 값이 아님',
      '초기 유각기에 발끝이 끌리는지(toe drag), 족관절이 과도하게 배굴하는지 영상 확인',
      '부하 반응기 굴곡이 5~10° 정도밖에 없으면 병리적 의미(p.147) — 대퇴사두근 원심성 근력과 슬개골 위치 확인',
    ],
    ref: '교재 5.3.1 p.147~150, 5.1.1 p.138',
    atlas: [25, 26, 27, 34],
  };
}

function ankleRomItem(m, orientation) {
  if (orientation === 'back' || orientation === 'front') return null; // 발목 굽힘은 측면에서만 의미
  const l = num(m.angles?.ankle?.left?.rom);
  const r = num(m.angles?.ankle?.right?.rom);
  const pct = asymPct(l, r);
  const level = asymLevel(pct);
  if (!level) return null;
  const small = l < r ? 'left' : 'right';
  const side = SIDE[small];
  return {
    key: 'tb_ankle_rom',
    title: `발목 가동범위 좌우 차이 — ${side} 족관절 움직임 제한`,
    level,
    measured: `발목 움직임 폭 왼쪽 ${l}° · 오른쪽 ${r}°(차이 ${pct}%, 앱 기준 주의 ${GAIT_TUNING.strideAsymmetryWarnPct}%·유의미 ${GAIT_TUNING.strideAsymmetryFlagPct}%)`,
    verdict: level === 'risk'
      ? `${side} 발목이 걷는 동안 뚜렷하게 덜 움직입니다. ${side} 족관절 움직임 제한(저굴 구축·종아리 근육 경축 또는 통증 회피)으로 평가됩니다.`
      : `${side} 발목이 걷는 동안 덜 움직이는 경향입니다. ${side} 족관절 움직임 제한 초기 소견으로 평가됩니다.`,
    causes: [
      '저굴 구축: 30° 구축, 가동성 없는 15° 구축, 가동성 있는 15° 구축 3가지(5.1.1, p.135~136)',
      '비복근·가자미근 경축(분리되지 않은 운동제어) — 편마비 등에서 흔함(p.137)',
      '족관절 또는 중족골두 통증, 발가락 관절의 부적절한 신전(5.1.6, p.145)',
    ],
    effects: [
      '족관절 흔들지레 기능이 저해되어 반대쪽 보폭(STED)과 보행속도가 줄어듭니다(p.132).',
      '제한이 크면 발꿈치 들기 부족, 발가락 끌기, 무릎·체간 대상운동이 따라옵니다.',
    ],
    check: [
      '참고: 교재 정상 족관절 움직임은 전유각기 약 20° 저굴에서 말기 입각기 약 10° 배굴까지(p.141, p.139)',
      '수동 가동범위를 재서 가동성 있는 구축인지 구분(관절을 움직이는 데 필요한 힘 확인)',
      '부하 반응기에 갑작스런 발바닥 닿기가 있으면 배굴근 약화, 없으면 저굴 구축 쪽(p.137)',
    ],
    ref: '교재 5.1.1 p.130~137, 5.1.6 p.145',
    atlas: [34, 35, 48],
  };
}

const KNEE_PF = {
  genu_valgum: {
    title: '동적 무릎 외반 — 발의 과도한 회내(종골 외반) 확인',
    foot: '과도한 회내(5.1.4, p.144)',
    causes: [
      '고관절 외전근군(중둔근·소둔근) 약화 + 과도한 거골하 회내 → 한쪽 다리 지지가 불안정해져 무릎 외반(5.3.5 임상 힌트, p.156)',
      '거골하관절 기능장애(과도한 족관절 회내, p.155) — 후경골근·가자미근 근력부족, 저굴 구축(5.1.4, p.144)',
      '고관절 외전근 근력 부족을 보상하는 체간 측굴에 수반하는 이차적 현상(p.155)',
      '관절·인대 불안정, 골성 변형(선천성·성장기·외상, p.155) — 골성 변형이 항상 원인은 아님(p.156)',
    ],
    effects: [
      '슬관절 외측에 과도한 부하가 걸려 외측 구조가 더 빨리 마모됩니다(p.155).',
      '다리 안정성 저하, 슬관절 통증, 대상운동 발생(p.156). 내측붕괴이면 골반 반대측 처짐과 요추 측만이 따라와 슬관절·요추 통증 원인이 됩니다.',
      '하퇴 내회전으로 족근간관절·슬관절 관절낭·인대에 부하가 걸리고 전족부 흔들지레 기능이 저해됩니다(5.1.4).',
    ],
    check: [
      '이번 정렬은 프레임 전체에서 가장 심한 순간 기준이며 입각기만 따로 구분하지 않았습니다. 교재는 외반·내반을 입각기에서 확인하도록 합니다(p.155)',
      '보행 중 고관절 내회전+굴곡은 외반처럼 보일 수 있어 입각기 영상으로 재확인(p.155)',
      '후방에서 종골 외반·내측궁 저하, 골반 반대측 처짐, 체간 측굴 확인',
      '중둔근·소둔근 근력과 한쪽 다리 지지 안정성 확인(p.156)',
    ],
  },
  genu_varum: {
    title: '동적 무릎 내반 — 발의 과도한 회외(종골 내반) 확인',
    foot: '과도한 회외(5.1.3, p.143~144)',
    causes: [
      '관절·인대 불안정, 골성 변형(p.155)',
      '변형성 슬관절증: 슬관절 내측을 지나는 지면 반응력 벡터로 내측 관절 열극에 하중이 치우쳐 진행성 내반변형(5.3.5, p.156)',
      '후경골근·가자미근·장지굴근·장무지굴근·전경골근의 과활동(내반첨족위치, 편마비에서 흔함, 5.1.3 p.143)',
      '장비골근·단비골근 근력부족, 전경골근·후경골근·가자미근 과긴장, 내반 구축(5.1.3)',
    ],
    effects: [
      '슬관절 내측(내측 반월판 등) 구조가 강한 하중을 받아 더 빨리 마모됩니다(p.155).',
      '다리 안정성 저하, 슬관절 통증, 대상운동 발생(p.156). 환자는 내측 부하를 줄이려고 체간을 입각지절측으로 기울입니다(Prodromos 등 1985).',
      '지지가 발바닥 외측연에 집중되어 발목 염좌 위험이 커지고 충격흡수 능력이 저하됩니다(5.1.3).',
    ],
    check: [
      '이번 정렬은 프레임 전체에서 가장 심한 순간 기준이며 입각기만 따로 구분하지 않았습니다. 고관절 외회전+슬관절 굴곡은 내반으로 오인하기 쉬워 입각기 영상으로 재확인(p.155)',
      '후방에서 종골 내반 확인(가장 좋은 관찰 방법)',
      '체간이 입각지절측으로 기우는지, 제1·제5중족골두의 지면 닿기 패턴 확인',
    ],
  },
};
function kneeAlignItem(m, orientation) {
  const k = m.kneeAlignment;
  if (orientation !== 'front' || !k || k.status === 'normal') return null;
  const d = KNEE_PF[k.key];
  if (!d) return null;
  const pct = k.flaggedFramePct;
  return {
    key: 'tb_knee_align',
    title: d.title,
    level: k.status,
    measured: `${k.key === 'genu_valgum' ? '외반' : '내반'} 정렬 프레임 ${pct}%`,
    verdict: `${k.key === 'genu_valgum' ? '무릎이 안쪽으로 모이는' : '무릎이 바깥으로 벌어지는'} 정렬이 보행 영상에서 관찰됩니다. 교재상 이 정렬은 ${d.foot}와 함께 나타나므로, 무릎만이 아니라 발 소견을 먼저 확인하는 것으로 평가합니다.`,
    causes: d.causes,
    effects: d.effects,
    check: d.check,
    ref: `교재 5.3.5 p.155~156, ${d.foot}`,
    atlas: k.key === 'genu_valgum' ? [19, 20, 49, 35, 50] : [48, 49, 35],
  };
}

export function buildTextbookEvaluation(m, orientation) {
  const mm = m || {};
  const o = orientation || null;
  const items = [pelvicItem(mm, o), trunkItem(mm, o), strideItem(mm, o), kneeSymItem(mm), ankleRomItem(mm, o), kneeAlignItem(mm, o)]
    .filter(Boolean)
    .sort((a, b) => (LEVEL_RANK[b.level] || 0) - (LEVEL_RANK[a.level] || 0));
  const risk = items.filter((i) => i.level === 'risk').length;
  const caution = items.length - risk;
  const notEvaluated = [
    '걸음 단계별(초기 닿기·부하 반응기·중간 입각기 등) 관절 각도는 이번 측정에서 재지 않아, 교재의 단계별 항목(낮은 발꿈치·발바닥 닿기·과도한 저굴·배굴 등)은 평가하지 못했습니다. 영상으로 확인해 주세요.',
  ];
  notEvaluated.push('슬관절의 과도한 굴곡·과신전·급격한 신전·동요·반대측 과도한 굴곡(교재 5.3.2~5.3.4, 5.3.6)은 단계별 무릎 각도와 방향(중립 초과) 정보가 없어 평가하지 못했습니다.');
  if (!o) notEvaluated.push('촬영 방향(측면·후면·정면)이 기록되지 않아 방향 전용 항목은 평가에서 제외했습니다.');
  const summary = items.length === 0
    ? '이번 측정값 범위에서는 교재 항목과 연결되는 이상 소견이 없습니다.'
    : `교재 기준 평가 ${items.length}건 — 유의미 ${risk}건 · 주의 ${caution}건. 가장 먼저 볼 것: ${items[0].title}`;
  return { items, risk, caution, summary, notEvaluated };
}
