// ai-measure/core/gaitLinkContext.js
//
// [측정 연계 2026-12-08] 보행·스프린트 교재 평가 항목(gaitTextbookEval.js)에 같은 회원의
// 최신 자세·ROM 결과를 연결한다. 새 판정 기준을 만들지 않는다.
//  - 자세·ROM 쪽 "제한/높이차" 판정은 앱에 이미 있는 값(ROM diagnosis.flags, 자세 pelvisHeightDiffMm)만 쓴다.
//  - 단위가 다른 값(mm vs %)은 크기를 비교하지 않고 "있는지 · 어느 쪽인지"만 비교한다.
//  - 결과는 "가능성이 높아짐/확인 필요" 문장이다. 확정 판정은 트레이너가 한다.
//  - 순수 함수: 화면(GaitTextbookEvalCard.jsx)과 테스트가 같이 쓴다. 저장 필드를 늘리지 않는다.
import { extractPostureContext, pickLinkedPostureReport } from './romPostureIntegration';

const DAY = 86400000;
const MAX_AGE_DAYS = 365; // 1년보다 오래된 측정은 연계에 쓰지 않는다(crossMeasureContext 최근성 가중치 하한과 같은 기준대).
// 정적 골반 높이차를 "있음"으로 보는 기준 — romPostureIntegration.js:132 의 기존 값(15mm)을 그대로 쓴다.
const PELVIS_STATIC_MM = 15;
const SIDE_KO = { left: '왼쪽', right: '오른쪽' };
const OPP = { left: 'right', right: 'left' };

const dateOf = (r) => r?.measuredAt || r?.createdAt || r?.recordedAt || '';
const ts = (r) => {
  const t = Date.parse(dateOf(r));
  return Number.isFinite(t) ? t : 0;
};
const ymd = (r) => String(dateOf(r)).slice(0, 10);
const flagsOf = (r) => (Array.isArray(r?.diagnosis?.flags) ? r.diagnosis.flags : []);

function usableRom(r) {
  if (!r || r.summary?.valid === false) return false;
  return !flagsOf(r).includes('insufficient_data');
}

function latest(list, pred, now) {
  const arr = (Array.isArray(list) ? list : [])
    .filter((r) => r && pred(r) && usableRom(r) && (!ts(r) || now - ts(r) <= MAX_AGE_DAYS * DAY))
    .sort((a, b) => ts(b) - ts(a));
  return arr[0] || null;
}

const restricted = (r, side) => Boolean(r) && flagsOf(r).includes(`${side}_restricted`);
const restrictedSides = (r) => ['left', 'right'].filter((s) => restricted(r, s));

/**
 * @param {object} args
 * @param {Array} args.items buildTextbookEvaluation(...).items — 이미 평가된 항목만 연결한다.
 * @param {object} args.m normalizeGaitMetrics(report)
 * @param {string|null} args.orientation 'back'|'side'|'front'|null
 * @param {Array} args.postureReports 같은 회원의 자세 리포트들
 * @param {Array} args.romReports 같은 회원의 ROM 리포트들
 * @returns {{links:Array<{itemKey:string,kind:string,text:string}>, sources:{posture:object|null, rom:Array}, hasData:boolean}}
 */
export function buildGaitLinks({ items = [], m = {}, orientation = null, postureReports = [], romReports = [], now = Date.now() } = {}) {
  const keys = new Set((items || []).map((i) => i.key));
  const links = [];
  const add = (itemKey, kind, text) => links.push({ itemKey, kind, text });

  // ── 자세 리포트(정적) ──
  const postureRaw = pickLinkedPostureReport((postureReports || []).filter((r) => r && (!ts(r) || now - ts(r) <= MAX_AGE_DAYS * DAY)));
  const posture = postureRaw ? extractPostureContext(postureRaw) : null;

  // ── ROM 리포트(정적 가동범위) ──
  const romAnkle = latest(romReports, (r) => r.joint === 'ANKLE', now);
  const romHipExt = latest(romReports, (r) => r.joint === 'HIP' && r.poseMode === 'PRONE', now);
  const romHipFlex = latest(romReports, (r) => r.joint === 'HIP' && (r.poseMode === 'STANDING' || r.poseMode === 'SUPINE'), now);

  // 1) 골반 처짐(보행, 후면) ↔ 자세의 골반 높이차(정적)
  const pel = m.pelvicDropAssessment;
  if (keys.has('tb_pelvic') && orientation === 'back' && pel?.side && posture) {
    const diff = Math.abs(Number(posture.frontal.pelvisHeightDiffMm));
    const higher = posture.frontal.pelvisHigherSide;
    const when = `자세 측정일 ${ymd(postureRaw)}`;
    if (posture.reliability.pelvisReliable === false) {
      add('tb_pelvic', 'caution', `자세 리포트(${when})의 골반 신뢰도가 낮아 정적 골반 높이와 비교하지 않았습니다. 자세를 다시 측정하면 연계가 가능합니다.`);
    } else if (Number.isFinite(diff) && diff >= PELVIS_STATIC_MM && (higher === 'left' || higher === 'right')) {
      const lowerStatic = OPP[higher];
      if (lowerStatic === pel.side) {
        add('tb_pelvic', 'both', `정적 자세(${when})에서도 골반이 ${SIDE_KO[lowerStatic]}이 낮고(높이차 ${Math.round(diff)}mm), 보행에서도 ${SIDE_KO[pel.side]}이 처집니다. 정적·동적 소견이 같은 쪽으로 겹쳐 이 소견의 신뢰도가 높아집니다(교재 5.5.8: 같은 쪽 다리 길이 차이도 함께 확인).`);
      } else {
        add('tb_pelvic', 'mismatch', `정적 자세(${when})에서는 ${SIDE_KO[lowerStatic]} 골반이 낮은데(높이차 ${Math.round(diff)}mm), 보행에서는 ${SIDE_KO[pel.side]}이 처집니다. 쪽이 달라 한 가지 원인으로 설명되지 않으니 영상과 트레이너 확인이 필요합니다.`);
      }
    } else if (Number.isFinite(diff) && diff < PELVIS_STATIC_MM) {
      add('tb_pelvic', 'dynamic_only', `정적 자세(${when})에서는 골반 높이차가 뚜렷하지 않은데(${Math.round(diff)}mm) 보행에서는 ${SIDE_KO[pel.side]}이 처집니다. 서 있을 때가 아니라 걸을 때만 나타나는 패턴일 수 있어, 한 다리로 설 때의 벌림근 안정성을 확인하세요.`);
    }
  }

  // 2) 발목 움직임 폭 차이(보행) ↔ ROM 발목 발등굽힘 제한(정적)
  if (keys.has('tb_ankle_rom') && romAnkle) {
    const l = Number(m.angles?.ankle?.left?.rom);
    const r = Number(m.angles?.ankle?.right?.rom);
    if (Number.isFinite(l) && Number.isFinite(r) && l !== r) {
      const small = l < r ? 'left' : 'right';
      const when = `ROM 측정일 ${ymd(romAnkle)}`;
      if (restricted(romAnkle, small)) {
        add('tb_ankle_rom', 'both', `ROM(${when})에서도 ${SIDE_KO[small]} 발목 발등굽힘이 제한으로 판정되어, 보행에서 ${SIDE_KO[small]} 발목이 덜 움직이는 소견과 같은 쪽으로 겹칩니다.`);
      } else if (restricted(romAnkle, OPP[small])) {
        add('tb_ankle_rom', 'mismatch', `ROM(${when})에서는 ${SIDE_KO[OPP[small]]} 발목이 제한인데 보행에서는 ${SIDE_KO[small]} 발목이 덜 움직입니다. 쪽이 달라 영상으로 확인이 필요합니다.`);
      } else {
        add('tb_ankle_rom', 'dynamic_only', `ROM(${when})에서는 ${SIDE_KO[small]} 발목 제한 판정이 없었는데 보행에서만 덜 움직입니다. 가동범위보다 통증 회피·종아리 근력·운동 제어 쪽을 먼저 확인하세요.`);
      }
    }
  }

  // 3) 체간 기울기(보행, 측면) ↔ ROM 발목 발등굽힘·고관절 폄 제한
  if (keys.has('tb_trunk')) {
    const sides = romAnkle ? restrictedSides(romAnkle) : [];
    if (sides.length) {
      add('tb_trunk', 'rom_support', `ROM(측정일 ${ymd(romAnkle)})에서 ${sides.map((s) => SIDE_KO[s]).join('·')} 발목 발등굽힘 제한이 확인되어, 교재 5.1.1의 "족관절 문제를 피해 몸을 앞으로 보내는 대상운동" 가능성이 높아집니다(앞으로 기울었는지는 영상으로 확인).`);
    }
    const ext = romHipExt ? restrictedSides(romHipExt) : [];
    if (ext.length) {
      add('tb_trunk', 'rom_support', `ROM(측정일 ${ymd(romHipExt)})에서 ${ext.map((s) => SIDE_KO[s]).join('·')} 고관절 폄 제한이 확인되어, 교재의 "고관절 신전 제한을 체간으로 보상" 가능성이 높아집니다(방향은 영상으로 확인).`);
    }
  }

  // 4) 좌우 보폭 비대칭(보행, 측면) ↔ ROM 고관절 굽힘 제한(짧은 쪽)·발목 제한(반대쪽)
  const st = m.strideLengthAssessment;
  if (keys.has('tb_stride') && st?.shorterSide && OPP[st.shorterSide]) {
    const shorter = st.shorterSide;
    const other = OPP[shorter];
    if (romHipFlex && restricted(romHipFlex, shorter)) {
      add('tb_stride', 'rom_support', `ROM(측정일 ${ymd(romHipFlex)})에서 ${SIDE_KO[shorter]} 고관절 굽힘 제한이 확인되어, 짧은 ${SIDE_KO[shorter]} 보폭의 원인 후보 중 교재 5.4.1 "고관절 굽힘제한"의 가능성이 높아집니다.`);
    }
    if (romAnkle && restricted(romAnkle, other)) {
      add('tb_stride', 'rom_support', `ROM(측정일 ${ymd(romAnkle)})에서 반대쪽(${SIDE_KO[other]}) 발목 발등굽힘 제한이 확인되어, 교재 5.1.1 "반대쪽 다리의 저굴 구축으로 흔들지레 감소 → 이쪽 보폭 축소" 가능성이 높아집니다.`);
    }
  }

  const sources = {
    posture: posture ? { id: postureRaw.id || '', date: ymd(postureRaw) } : null,
    rom: [
      romAnkle && { label: '발목', date: ymd(romAnkle) },
      romHipExt && { label: '고관절 폄', date: ymd(romHipExt) },
      romHipFlex && { label: '고관절 굽힘', date: ymd(romHipFlex) },
    ].filter(Boolean),
  };
  return { links, sources, hasData: Boolean(posture) || sources.rom.length > 0 };
}

// 항목 키별로 묶는다.
export function groupLinksByItem(links = []) {
  const out = {};
  links.forEach((l) => { (out[l.itemKey] = out[l.itemKey] || []).push(l); });
  return out;
}

export const LINK_KIND_LABEL = {
  both: '정적·동적 일치',
  mismatch: '쪽이 다름',
  dynamic_only: '동작 중에만',
  rom_support: 'ROM이 뒷받침',
  caution: '참고',
};

// ── 트레이너 항목별 확인 ──────────────────────────────
export const REVIEW_CHOICES = [
  { v: 'agree', label: '영상과 일치' },
  { v: 'disagree', label: '영상과 다름' },
  { v: 'unsure', label: '모르겠음' },
];
const VALID_V = new Set(REVIEW_CHOICES.map((c) => c.v));

// 기존 textbookReview 위에 한 항목을 덮어쓴 새 객체를 돌려준다(같은 값을 다시 누르면 취소).
export function nextTextbookReview(prev, itemKey, v, at = new Date().toISOString()) {
  const base = prev && typeof prev === 'object' ? { ...prev } : {};
  if (!itemKey || !VALID_V.has(v)) return base;
  if (base[itemKey]?.v === v) { delete base[itemKey]; return base; }
  base[itemKey] = { v, at };
  return base;
}

// 여러 리포트의 확인값을 항목별로 센다(이 회원 누적 — 항목이 영상과 얼마나 맞았는지).
export function summarizeTextbookReviews(reports = []) {
  const out = {};
  (Array.isArray(reports) ? reports : []).forEach((r) => {
    const rv = r?.textbookReview;
    if (!rv || typeof rv !== 'object') return;
    Object.entries(rv).forEach(([k, e]) => {
      if (!e || !VALID_V.has(e.v)) return;
      const o = (out[k] = out[k] || { agree: 0, disagree: 0, unsure: 0 });
      o[e.v] += 1;
    });
  });
  return out;
}
