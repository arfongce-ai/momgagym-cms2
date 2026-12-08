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
      `${opp} 외전근군 근력부족으로 ${side} 골반이 처지면 ${opp} 고관절이 과도하게 내전됩니다 — 교재 5.4.6 "골반의 반대측 아래로 처짐의 이차적 현상"(p.165, 그림 5.36)`,
      '내전근군 구축(또는 드문 반대측 외전근군 구축)이 있어도 반대측 골반이 처집니다(p.165, 그림 5.35)',
      `${side} 쪽 발을 지면에 접근시키려는 의도적 운동으로도 ${side} 골반이 처질 수 있습니다(교재 5.5.9, p.172)`,
      `${side} 다리 자체가 짧으면 그 다리로 설 때 같은 쪽 골반이 처집니다(교재 5.5.8 "관찰지절의 단축", p.171) — 어느 다리로 설 때 처지는지는 영상으로 구분`,
      '측만증이 골반 처짐의 원인이 되는 경우도 있습니다(교재 5.5.8 주목, p.171, 그림 5.44)',
      '휘틀 표 5-1(p.128) 트렌델렌부르그 보행의 가능한 원인: (a) 약한 엉덩관절 벌림근 (b) 엉덩관절 모음근의 과활동 — 입증에는 근전도가 필요해 이 앱은 확인하지 못합니다',
    ],
    effects: [
      '한쪽 다리로 서는 시기의 골반 안정이 깨져 보행 안정성과 충격 전달이 나빠집니다.',
      '지지면이 줄고 다리 안정성이 떨어지며, 처진 쪽 다리의 토우 클리어런스가 저해될 수 있습니다(5.4.6, p.165).',
      '입각 다리의 안정성이 떨어지고 에너지 소비가 늘 수 있으며, 유각기에는 등(허리) 통증을 일으키는 일이 있습니다(5.5.9, p.173).',
    ],
    check: [
      '후방 영상에서 입각 다리 쪽 골반이 처지는지 확인',
      `${opp} 중둔근 도수근력검사(MMT 3 이하이면 골반·체간을 안정위치에 유지하지 못함, p.166)와 한쪽 다리 지지 안정성 체크(3장 3.6)`,
      '지구력 부족이 숨어 있을 수 있어, 약 30분 걷게 한 직후에 MMT를 다시 시행(p.166)',
      `입각 다리(${opp})의 고관절 외전근군이 MMT 3+ 미만이면 골반이 불안정해지고 반대측이 처집니다(트렌델렌부르크 징후, p.172)`,
      '체간이 입각 다리 쪽으로 기울어 보상하는지 확인(뒤시엔느 파행, 극도의 외전근 근력부족, p.172~173)',
      '서 있을 때 골반이 한쪽으로 기운 자세인지 확인 — 보행 중 한쪽 과도한 내전·반대쪽 과도한 외전으로 이어질 수 있어 양측 가동범위와 근육제어를 함께 평가(p.167)',
    ],
    ref: '교재 2.6 고관절 p.78~88, 3장 3.6, 5.4.6 p.165~167, 5.5.8~5.5.9 p.171~173, 휘틀 표 5-1 p.128',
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
      '앞으로 기울어진 경우(5.6.1, p.174~175): 대퇴사두근 근력부족 시 슬관절을 신전위치에서 안정시키려는 의도적 운동(그림 5.46), 고유수용기 장애를 시각 피드백으로 보상, 체간 신전의 가동범위 제한, 복통, 고관절 신근군 근력부족을 상지 보조구로 보상, 부하 반응기·중간 입각기의 과도한 고관절 굴곡의 이차적 현상',
      '뒤로 기울어진 경우(5.6.2, p.175~176): 고관절 신근군 근력부족 시 근력 요구를 줄이려는 의도적 운동(그림 5.48), 고관절 굴곡 구축에 대한 보상(골반은 과도하게 앞으로 기울어짐, 그림 5.49), 유각기에는 고관절 굴근군 근력부족이나 전방 움직임의 운동제어 부족, 요추 고정',
    ],
    effects: [
      '고관절 신근군과 배근군의 활동이 강요되어 과부하가 될 수 있고, 심하면 정상 보행속도의 약 15% 수준으로 느려집니다(p.133).',
      '에너지 소비와 고관절·체간 신근군의 근력 요구가 늘고 등(허리) 통증의 원인이 될 수 있으며, 안정성이나 전방 움직임이 개선되기도 합니다(5.6.1, p.175). 뒤로 기울어지면 전방으로 내딛는 힘이 줄 수 있습니다(5.6.2, p.175).',
    ],
    check: ['측면 영상에서 기울어진 방향 확인', '앞으로 기울면 대퇴사두근 근력·족관절 배굴 가동범위·하퇴삼두근 길이, 뒤로 기울면 고관절 신근군 근력·굴곡 구축(토마스 기법) 확인', '고관절 신전 가동범위 확인'],
    ref: '교재 5.1.1 p.132~133, 2.6 고관절 p.78~88, 5.6.1~5.6.2 p.174~176',
    atlas: [18, 42, 35, 25],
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
      `${short} 다리 고관절 굴곡제한 — 굴근군 근력부족·운동제어 장애·신근군 과긴장·통증·가동범위 제한이 원인이고 결과적으로 보폭(STED)이 축소됩니다(5.4.1, p.158~159)`,
      `${short} 다리 말기 유각기의 되돌림(후퇴) 움직임 — 대퇴사두근 마비·슬곡근 과긴장 등으로 무릎을 미리 뻗히려는 대상운동이며 결과적으로 보폭이 단축됩니다(5.4.3, p.162~163)`,
      '휘틀 표 5-1(p.128) 짧은 한 발짝의 가능한 원인: 흔들기 이전의 약한 발 밀기, 발가락 들기·초기 흔들기의 약한 엉덩관절 굽힘근, 끝 흔들기의 과도한 감속, 반대쪽 디딤기의 반대쪽 엉덩관절 폄근 활동 증가 — 입증에는 근전도·모멘트가 필요해 이 앱은 확인하지 못합니다',
    ],
    effects: ['보행속도가 줄고 에너지 소비가 늘며, 짧은 쪽은 발가락 끌기·걸려 넘어질 위험이 커질 수 있습니다.'],
    check: ['측면 영상에서 입각 다리의 발꿈치 들기 유무와 발꿈치→전족부 순서 확인', '발목 가동범위와 하퇴삼두근 근력 확인'],
    ref: '교재 5.1.1 p.130~133, 5.1.6~5.1.7 p.145, 5.4.1·5.4.3 p.158~163, 휘틀 표 5-1 p.128',
    atlas: [34, 35, 48],
  };
}

// 과도한 고관절 내전(가위걸음·교차보행) — 후면·정면 전용. 교재 5.4.6 p.164~167
function adductionItem(m, orientation) {
  if (orientation !== 'back' && orientation !== 'front') return null;
  const sc = m.scissoringAssessment && m.scissoringAssessment.level !== 'normal' ? m.scissoringAssessment : null;
  const cr = m.crossoverAssessment && m.crossoverAssessment.level !== 'normal' ? m.crossoverAssessment : null;
  if (!sc && !cr) return null;
  const level = (sc && sc.level === 'risk') || (cr && cr.level === 'risk') ? 'risk' : 'caution';
  const parts = [];
  if (sc) parts.push(`무릎이 정중선을 넘어 교차한 프레임 ${sc.crossedPct}%(앱 임계 ${sc.flagPct}%)`);
  if (cr) parts.push(`발이 정중선을 넘어 착지한 프레임 ${cr.crossedPct}%(앱 임계 ${cr.flagPct}%)`);
  return {
    key: 'tb_adduction',
    title: '과도한 고관절 내전 — 가위걸음 경향',
    level,
    measured: parts.join(' · '),
    verdict: level === 'risk'
      ? '다리가 몸 중심선을 넘어 교차합니다. 교재의 "과도한 고관절 내전"(극단적이면 가위걸음)으로 평가됩니다. 단, 고관절 굴곡·내회전 때문에 대퇴가 내전한 것처럼 보이고 발꿈치가 바깥을 향하는 "거짓내전"과는 영상으로 구분해야 합니다.'
      : '다리가 몸 중심선을 넘는 경향이 일부 프레임에서 관찰됩니다. 교재의 "과도한 고관절 내전" 초기 소견으로 평가하며, 거짓내전 여부는 영상으로 구분합니다.',
    causes: [
      '내전근군의 과도한 활동 또는 구축(그림 5.35) — 자주 내회전·굴곡 경축을 동반(5.4.6, p.165)',
      '같은측 외전근군(중둔근 등) 근력부족으로 반대측 골반이 처지면서 생기는 이차적 현상(그림 5.36, p.165)',
      '유각기: 장골근 활동이 약하면 장내전근·단내전근·박근이 고관절을 굴곡시키며 동시에 과도한 내전을 일으키고, 유각기 다리가 내전근군을 늘려 경축을 만들 수 있음(편마비 환자 3개 근육 검사 권장, p.166)',
    ],
    effects: ['지지면 축소와 다리 안정성 저하, 반대측 골반 처짐으로 반대측 토우 클리어런스 저해(p.165).'],
    check: [
      '영상에서 대퇴가 내전한 것인지, 고관절 굴곡·내회전으로 발꿈치가 바깥을 향하는 거짓내전인지 구분(p.166~167)',
      '누운 자세에서 구축이 완화되는지 확인(내전근군 구축이면 배와위에서 완화, p.165)',
      '골반 처짐 항목이 같이 나오면 중둔근 근력(MMT)과 지구력 확인(p.166)',
    ],
    ref: '교재 5.4.6 p.164~167',
    atlas: [19, 20],
  };
}

// 과도한 고관절 외전(보행 폭 넓음) — 후면·정면 전용. 교재 5.4.7 p.167
function abductionItem(m, orientation) {
  const w = m.stepWidthAssessment;
  if ((orientation !== 'back' && orientation !== 'front') || !w || w.level === 'normal') return null;
  return {
    key: 'tb_abduction',
    title: '보행 폭이 넓음 — 과도한 고관절 외전 소견 가능',
    level: w.level,
    measured: `보행 폭이 측정 중 최대 신장 대비 ${w.widthPct}%(앱 임계 ${w.flagPct}%)`,
    verdict: w.level === 'risk'
      ? '두 발 사이 간격이 뚜렷하게 넓습니다. 교재 5.4.7의 "과도한 고관절 외전"(지지면 증대·유효길이 단축) 소견과 연결되며, 균형 불안정으로 지지면을 넓히는 경우와는 영상으로 구분해야 합니다.'
      : '두 발 사이 간격이 다소 넓은 경향입니다. 과도한 고관절 외전 초기 소견일 수 있어 영상으로 확인합니다.',
    causes: [
      '외전근군의 구축(5.4.7, p.167)',
      '관찰지절의 유효길이 연장 — 연장된 다리의 토우 클리어런스를 얻기 위한 대상운동(p.167)',
      '골반이 기운 자세: 한쪽은 과도한 내전, 반대쪽은 과도한 외전이 생김 — 양측 가동범위와 근육제어를 함께 평가(p.167)',
    ],
    effects: ['입각기 외전은 지지면을 넓히지만 반대측으로 체중을 옮기는 데 에너지가 많이 들고, 유각기에는 유효길이가 줄어 발을 떼기 쉬워집니다(p.167).'],
    check: ['후방·전방 영상에서 외전이 한쪽인지 양쪽인지 확인', '서 있는 자세에서 골반 기울기와 외전근군 길이 확인', '균형이 불안해서 넓게 걷는 것인지(낙상 위험 신호) 별도로 확인'],
    ref: '교재 5.4.7 p.167',
    atlas: [19, 21],
  };
}

// 발 진행각 이상 — 과도한 고관절 내회전(toe-in)·외회전(toe-out). 후면·정면 전용. 교재 5.4.4~5.4.5 p.163~164
function toeRotationItem(m, orientation) {
  const t = m.toeAngleAssessment;
  if ((orientation !== 'back' && orientation !== 'front') || !t || t.level === 'normal' || !t.direction) return null;
  const side = SIDE[t.side] || '';
  const isIn = t.direction === 'in';
  const pct = t.side === 'left' ? t.leftPct : t.rightPct;
  const dirTxt = isIn ? '안쪽(toe-in)' : '바깥쪽(toe-out)';
  return {
    key: 'tb_toe_rotation',
    title: isIn ? `${side} 발끝 안쪽 향함 — 과도한 고관절 내회전 소견` : `${side} 발끝 바깥쪽 향함 — 과도한 고관절 외회전 소견`,
    level: t.level,
    measured: `${side} 발끝이 ${dirTxt}으로 향하는 참고 지표 ${num(pct) != null ? Math.abs(pct) + '%' : '-'}(앱 임계 ${t.flagPct}%, 2D 투영 근사치)`,
    verdict: `${side} 발이 ${dirTxt}으로 향합니다. 교재상 보행 중 정상 고관절 회전은 각 방향 5° 이내라 눈으로 보이지 않으므로, 관찰될 정도의 회전은 과도한 ${isIn ? '내' : '외'}회전으로 평가됩니다. 다만 이 값은 영상 평면 근사치이며, 원인이 고관절이 아니라 골반·체간 회전일 수도 있습니다(p.164).`,
    causes: isIn
      ? [
        '내회전근의 과도한 활동 또는 구축(p.163)',
        '대퇴골의 전염(anterior torsion)(p.163)',
        '대퇴사두근 근력부족 시 슬관절 안정성을 높이려는 의도적 운동(p.163~164)',
        '대퇴근막장근·중둔근 전부조직의 과도한 활동, 반막양근·반건양근의 경축(p.164)',
      ]
      : [
        '외회전 자세 구축, 족관절 배굴 제한(p.164)',
        '유각기: 굴근군 근력부족과 무관하게 다리를 앞으로 보내거나 토우 클리어런스를 얻으려는 의도적 운동(p.164)',
      ],
    effects: isIn
      ? ['다리의 기능적 변화로 전방 움직임과 발 떼기가 저해될 수 있고, 부하 반응기·중간 입각기에 슬관절 외측 부하가 커집니다(p.163~164).']
      : ['입각기에 지지면은 넓어지나 전족부 흔들지레 기능이 저해되고, 체중을 앞으로 옮길 때 내측 슬관절 구성체 부하가 커집니다. 유각기에는 토우 클리어런스를 얻기 쉬워집니다(p.164).'],
    check: ['후방·정면 영상에서 발끝 방향이 좌우 모두인지 한쪽인지 확인', '골반·체간 회전이 원인은 아닌지 먼저 구분(p.164)', isIn ? '고관절 내회전 가동범위와 대퇴골 전염 여부 확인' : '고관절 외회전 자세 구축과 족관절 배굴 가동범위 확인'],
    ref: '교재 5.4.4~5.4.5 p.163~164',
    atlas: isIn ? [19, 20, 21] : [18],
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
  const items = [pelvicItem(mm, o), adductionItem(mm, o), abductionItem(mm, o), toeRotationItem(mm, o), trunkItem(mm, o), strideItem(mm, o), kneeSymItem(mm), ankleRomItem(mm, o), kneeAlignItem(mm, o)]
    .filter(Boolean)
    .sort((a, b) => (LEVEL_RANK[b.level] || 0) - (LEVEL_RANK[a.level] || 0));
  const risk = items.filter((i) => i.level === 'risk').length;
  const caution = items.length - risk;
  const notEvaluated = [
    '걸음 단계별(초기 닿기·부하 반응기·중간 입각기 등) 관절 각도는 이번 측정에서 재지 않아, 교재의 단계별 항목(낮은 발꿈치·발바닥 닿기·과도한 저굴·배굴 등)은 평가하지 못했습니다. 영상으로 확인해 주세요.',
  ];
  notEvaluated.push('슬관절의 과도한 굴곡·과신전·급격한 신전·동요·반대측 과도한 굴곡(교재 5.3.2~5.3.4, 5.3.6)은 단계별 무릎 각도와 방향(중립 초과) 정보가 없어 평가하지 못했습니다.');
  notEvaluated.push('고관절의 굴곡제한·과도한 굴곡·되돌림 움직임, 단계별 내회전·외회전 정도(교재 5.4.1~5.4.5)는 단계별 고관절 각도와 회전을 재지 않아 평가하지 못했습니다. 골반 들어 올림·앞뒤 기울어짐·전후방 회전 부족/과도(교재 5.5.1~5.5.7)와 체간 측굴·전후방 회전(교재 5.6.3~5.6.5)도 측정하지 않아 평가하지 못했습니다. 골반 처짐(5.5.8~5.5.9)·체간 앞뒤 기울기(5.6.1~5.6.2)와 발 방향·교차만 위 항목에서 평가됩니다.');
  if (!o) notEvaluated.push('촬영 방향(측면·후면·정면)이 기록되지 않아 방향 전용 항목은 평가에서 제외했습니다.');
  const summary = items.length === 0
    ? '이번 측정값 범위에서는 교재 항목과 연결되는 이상 소견이 없습니다.'
    : `교재 기준 평가 ${items.length}건 — 유의미 ${risk}건 · 주의 ${caution}건. 가장 먼저 볼 것: ${items[0].title}`;
  return { items, risk, caution, summary, notEvaluated };
}
