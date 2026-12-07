// ai-measure/core/protocolAnalysis.js
// ════════════════════════════════════════════════════════════════════════
//  목적별 측정 조합(testProtocols.js)의 진행 상태와 교차 분석 — 순수 함수. 2026-12-07
//
//  입력: 회원의 측정 기록 목록(measureHistoryService.loadMeasureEntries 반환 형태: {type, at, date, payload}).
//  출력: 단계별 상태(오늘 완료 / 이전 기록 / 미측정), 다음 단계, 교차 분석 결과(findings).
//
//  원칙
//   · 비율·좌우 비교는 "같은 날" 기록끼리(EUR·SSC) 또는 최근 14일 이내(좌우 LSI)만 짝짓는다. 오래된 값과 섞지 않는다.
//   · 근거 없는 기준 수치로 판정하지 않는다. 근거가 있는 것(LSI 90%, 국민체력100, CDC STEADI, PAPS)만 판정하고,
//     나머지는 값과 안내만 낸다. 각 결과에 근거 id(testProtocols.EVIDENCE)를 붙인다.
//   · 무효·재확인 필요 기록은 계산에서 뺀다.
// ════════════════════════════════════════════════════════════════════════
import { subtypeOf } from './measureSubtype';
import { JUMP_SUBTYPES } from './jumpTypes';
import { eccentricUtilizationRatio, EUR_NORMS } from './jumpPower';
import { computeLegAsymmetry } from './jumpBiomechanics';
import { adultItemLevel } from './adultNorms';
import { normalizeSex } from './cardioTest';
import { ageFromBirthDate } from './heartRateBle';
import { ROM_SYMMETRY_GOOD_MAX_PCT, ROM_SYMMETRY_CAUTION_MAX_PCT } from './romThresholds';
import { localDayKey } from './eurPairing';
import { PROTOCOLS } from './testProtocols';

export const LSI_PASS_PCT = 90;           // 복귀 검사에서 흔히 쓰는 좌우 지수 기준(Grindem 2016 외)
export const FAST_SSC_CONTACT_MS = 250;   // 빠른/느린 SSC 를 가르는 일반적 구분(전문가 합의 수준)
export const LSI_WINDOW_DAYS = 14;        // 좌우 짝은 이 기간 안의 기록끼리만
export const BASELINE_MIN_RECORDS = 3;    // 기준선에 필요한 이전 CMJ 기록 수
export const BASELINE_MAX_RECORDS = 8;
export const BASELINE_WINDOW_DAYS = 90;

const DAY_MS = 86400000;

// 측정 기록 type → measureSubtype 의 kind
const KIND_OF_TYPE = Object.freeze({
  jump: 'jump', sprint: 'sprint', agility: 'sprint', rom: 'rom', gait: 'gait',
  cardio_test: 'cardio', senior_test: 'senior', paps_test: 'paps',
});

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

export function entryDay(entry) {
  return localDayKey(entry?.at) || String(entry?.date || '').slice(0, 10);
}

const timeOf = (entry) => Date.parse(entry?.at || entry?.date || '') || 0;

/** 계산에 쓸 수 있는 기록인가(무효·재확인 필요 제외) */
export function isUsableEntry(entry) {
  const p = entry?.payload && typeof entry.payload === 'object' ? entry.payload : null;
  if (!p) return false;
  const d = p.data && typeof p.data === 'object' ? p.data : {};
  if (p.valid === false || d.valid === false || p.metrics?.valid === false || d.metrics?.valid === false) return false;
  if (p.needsReview || d.needsReview) return false;
  if (p.invalid === true || d.invalid === true) return false;
  return true;
}

/** 기록의 세부 테스트 키(measureSubtype.subtypeOf 의 key). 세부 구분이 없으면 ''. */
export function entrySubKey(entry) {
  const kind = KIND_OF_TYPE[entry?.type];
  if (!kind) return '';
  try { return subtypeOf(kind, entry.payload || {}).key || ''; } catch { return ''; }
}

/** 이 기록이 조합의 이 단계에 해당하는가 */
export function matchStep(step, entry) {
  if (!step || !entry) return false;
  if (step.type !== entry.type && !(step.type === 'sprint' && entry.type === 'agility')) return false;
  if (!step.keys && !step.prefix && !step.includes) return true;
  const key = entrySubKey(entry);
  if (step.keys) return step.keys.includes(key);
  if (step.prefix) return key.startsWith(step.prefix);
  if (step.includes) return key.includes(step.includes);
  return false;
}

const byNewest = (a, b) => timeOf(b) - timeOf(a);

/** 기록 하나의 대표 값을 짧은 문장으로(없으면 ''). 리포트·진행 표시용 */
export function entryValueText(entry) {
  const p = entry?.payload && typeof entry.payload === 'object' ? entry.payload : {};
  const flat = p.data && typeof p.data === 'object' ? { ...p.data, ...p } : p;
  const dist = num(flat.distanceCm); const h = num(flat.heightCm);
  if (entry?.type === 'jump') {
    if (dist != null) return `${Math.round(dist)}cm`;
    if (h != null) return `${r1(h)}cm`;
    const rsi = num(flat.rsi?.rsi);
    return rsi != null ? `RSI ${r2(rsi)}` : '';
  }
  if (entry?.type === 'sprint' || entry?.type === 'agility') {
    const t = num(flat.totalTimeMs);
    return t ? `${r2(t / 1000)}초` : '';
  }
  if (entry?.type === 'paps_test' || entry?.type === 'senior_test') {
    const v = num(flat.value);
    return v != null ? `${v}${flat.unit || ''}${flat.statusLabel ? ` · ${flat.statusLabel}` : ''}` : '';
  }
  if (entry?.type === 'rom') {
    const sym = num(flat.summary?.symmetry_index_score);
    return sym != null ? `좌우 차이 ${r1(sym)}%` : '';
  }
  return '';
}

function stepStatus(step, entries, today) {
  const hits = entries.filter((e) => matchStep(step, e) && isUsableEntry(e)).sort(byNewest);
  if (!hits.length) return { status: 'none', lastDate: '', latest: null, todayEntries: [] };
  const todayEntries = hits.filter((e) => entryDay(e) === today);
  return {
    status: todayEntries.length ? 'today' : 'earlier',
    lastDate: entryDay(hits[0]),
    latest: hits[0],
    todayEntries,
  };
}

// ── 값 꺼내기 ─────────────────────────────────────────────────────────
const heightOf = (e) => num(e?.payload?.heightCm);
const distanceOf = (e) => num(e?.payload?.distanceCm);

function jumpBaseLabel(baseKey) { return JUMP_SUBTYPES[baseKey]?.label || baseKey; }

// ── 분석 규칙들 ───────────────────────────────────────────────────────
function analyzeEur(ctx) {
  const cmj = ctx.latestToday((e) => e.type === 'jump' && entrySubKey(e) === 'cmj' && heightOf(e));
  const sj = ctx.latestToday((e) => e.type === 'jump' && entrySubKey(e) === 'sj' && heightOf(e));
  if (!cmj || !sj) return [];
  const eur = eccentricUtilizationRatio(heightOf(cmj), heightOf(sj));
  if (eur == null) return [];
  const refs = EUR_NORMS.filter((n) => n.men || n.women).map((n) => {
    const m = (ctx.sex === 'female' ? n.women : n.men) || n.men || n.women;
    return `${n.sport} ${m.mean}`;
  }).slice(0, 4).join(' · ');
  const out = [{
    id: 'eur', title: 'EUR (CMJ ÷ SJ)', value: `${eur}`, tone: 'info',
    text: `CMJ ${r1(heightOf(cmj))}cm ÷ SJ ${r1(heightOf(sj))}cm. 교재 규준은 선수 집단 평균입니다(${refs} 등). 이 값 하나로 "근력 부족/탄성 부족"을 정하지 말고 같은 조건의 다음 측정과 비교하세요.`,
    evidence: ['haff_eur', 'mcguigan_2006', 'vanhooren_2017', 'kozinc_2021'],
  }];
  if (eur < 1) {
    out.push({
      id: 'eur-check', title: '측정 확인 필요', value: '', tone: 'caution',
      text: 'SJ 가 CMJ 보다 높게 나왔습니다. SJ 에서 반동이 섞였거나(정지 2~3초 미준수) 측정 오차일 수 있어 재측정을 권합니다.',
      evidence: ['haff_eur'],
    });
  }
  return out;
}

function analyzeSsc(ctx) {
  const dj = ctx.latestToday((e) => e.type === 'jump' && entrySubKey(e) === 'dj');
  const cmj = ctx.latestToday((e) => e.type === 'jump' && entrySubKey(e) === 'cmj' && heightOf(e));
  if (!dj) return [];
  const contact = num(dj.payload?.rsi?.contactTimeMs);
  const rsi = num(dj.payload?.rsi?.rsi);
  if (contact == null && rsi == null) return [];
  const out = [];
  const parts = [];
  if (contact != null) parts.push(`접지시간 ${Math.round(contact)}ms`);
  if (rsi != null) parts.push(`RSI ${r2(rsi)}`);
  const slow = contact != null && contact > FAST_SSC_CONTACT_MS;
  out.push({
    id: 'ssc-dj', title: '드롭점프(빠른 반동)', value: parts.join(' · '), tone: slow ? 'caution' : 'info',
    text: slow
      ? `접지시간이 ${FAST_SSC_CONTACT_MS}ms 를 넘어 빠른 반동 구간이 아닙니다. 박스 높이를 낮추거나 착지 후 즉시 튀는 연습부터 하는 것을 고려하세요.`
      : `접지시간 ${FAST_SSC_CONTACT_MS}ms 는 빠른/느린 반동을 가르는 일반적 구분입니다. RSI 는 기준표 없이 내 추이로 봅니다.`,
    evidence: ['flanagan_2008'],
  });
  if (cmj) {
    out.push({
      id: 'ssc-pair', title: 'CMJ 와 DJ 는 다른 능력', value: '', tone: 'info',
      text: 'CMJ(느린 반동)가 좋아도 DJ(빠른 반동)는 다를 수 있습니다. 두 값은 서로를 대신 설명하지 않으므로 각각의 추이를 따로 보세요.',
      evidence: ['flanagan_2008'],
    });
  }
  return out;
}

function lsiStepGroups(protocol) {
  // 단계 중 keys 가 '<기본키>:left|right' 인 것을 기본키로 묶는다.
  const groups = new Map();
  protocol.steps.forEach((s) => {
    const k = (s.keys || [])[0] || '';
    const m = /^(.+):(left|right)$/.exec(k);
    if (!m) return;
    if (!groups.has(m[1])) groups.set(m[1], {});
    groups.get(m[1])[m[2]] = s;
  });
  return groups;
}

function analyzeLsi(ctx) {
  const out = [];
  const lsis = [];
  lsiStepGroups(ctx.protocol).forEach((pair, base) => {
    if (!pair.left || !pair.right) return;
    const valueOf = JUMP_SUBTYPES[base]?.engine === 'horizontal' ? distanceOf : heightOf;
    const pick = (step) => ctx.recent((e) => matchStep(step, e) && valueOf(e), LSI_WINDOW_DAYS);
    const L = pick(pair.left); const R = pick(pair.right);
    if (!L || !R) return;
    const res = computeLegAsymmetry({ leftValue: valueOf(L), rightValue: valueOf(R) });
    if (!res) return;
    lsis.push(res.lsiPct);
    const pass = res.lsiPct >= LSI_PASS_PCT;
    const weaker = res.weakerSide === 'left' ? '왼발' : '오른발';
    const unit = 'cm';
    out.push({
      id: `lsi-${base}`, title: `${jumpBaseLabel(base)} 좌우`, value: `${res.lsiPct}%`, tone: pass ? 'ok' : 'caution',
      text: `왼 ${r1(res.leftValue)}${unit} · 오 ${r1(res.rightValue)}${unit} → 약한 쪽(${weaker}) ÷ 강한 쪽 = ${res.lsiPct}%. ${pass ? `${LSI_PASS_PCT}% 이상 — 복귀 검사에서 흔히 쓰는 기준을 넘었습니다.` : `${LSI_PASS_PCT}% 미만 — 약한 쪽(${weaker}) 추가 확인이 필요합니다.`}`,
      evidence: ['grindem_2016', 'wellsandt_2017'],
    });
  });
  if (lsis.length >= 2) {
    const all = lsis.every((v) => v >= LSI_PASS_PCT);
    out.push({
      id: 'lsi-summary', title: '종합 (좌우 지수)', value: `${lsis.length}종 중 ${lsis.filter((v) => v >= LSI_PASS_PCT).length}종 ${LSI_PASS_PCT}% 이상`, tone: all ? 'ok' : 'caution',
      text: all
        ? '측정한 모든 항목이 기준을 넘었습니다. 다친 쪽만 보면 반대쪽도 약해졌을 때 좋아 보일 수 있어, 근력·통증과 함께 전문가가 판단하세요.'
        : '기준에 못 미친 항목이 있습니다. 약한 쪽의 근력·통증·동작을 함께 확인하세요.',
      evidence: ['grindem_2016', 'wellsandt_2017', 'hop_lsi_adolescent_pmc9842113'],
    });
  }
  return out;
}

function analyzeBaseline(ctx) {
  const cmjs = ctx.entries.filter((e) => e.type === 'jump' && entrySubKey(e) === 'cmj' && heightOf(e) && isUsableEntry(e)).sort(byNewest);
  const todayList = cmjs.filter((e) => entryDay(e) === ctx.today);
  if (!todayList.length) return [];
  const todayMean = todayList.reduce((a, e) => a + heightOf(e), 0) / todayList.length;
  const since = ctx.nowMs - BASELINE_WINDOW_DAYS * DAY_MS;
  const history = cmjs.filter((e) => entryDay(e) !== ctx.today && timeOf(e) >= since).slice(0, BASELINE_MAX_RECORDS);
  if (history.length < BASELINE_MIN_RECORDS) {
    return [{
      id: 'baseline-pending', title: '기준선 준비 중', value: `${history.length}/${BASELINE_MIN_RECORDS}회`, tone: 'info',
      text: `오늘 CMJ ${r1(todayMean)}cm 를 기록했습니다. 내 평소 범위를 계산하려면 이전 CMJ 기록이 ${BASELINE_MIN_RECORDS}회 이상 필요합니다(최근 ${BASELINE_WINDOW_DAYS}일). 같은 조건으로 몇 번 더 재 보세요.`,
      evidence: ['claudino_2017'],
    }];
  }
  const vals = history.map(heightOf);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (vals.length - 1));
  const changePct = r1(((todayMean - mean) / mean) * 100);
  const sign = changePct > 0 ? '+' : '';
  if (!(sd > 0)) {
    return [{
      id: 'baseline', title: '내 기준선 대비', value: `${sign}${changePct}%`, tone: 'info',
      text: `평소 평균 ${r1(mean)}cm 대비 오늘 ${r1(todayMean)}cm. 이전 기록의 변동이 없어 범위를 계산하지 못했습니다.`, evidence: ['claudino_2017'],
    }];
  }
  const z = (todayMean - mean) / sd;
  const outside = Math.abs(z) > 2;
  const lower = todayMean < mean;
  return [{
    id: 'baseline', title: '내 기준선 대비', value: `${sign}${changePct}%`, tone: outside && lower ? 'caution' : 'ok',
    text: `평소 평균 ${r1(mean)}cm(±${r1(sd)}) 대비 오늘 ${r1(todayMean)}cm. ${outside ? (lower ? '평소 변동 범위보다 낮습니다 — 수면·피로·워밍업을 확인하고 훈련 강도 조절을 고려하세요.' : '평소 변동 범위보다 높습니다 — 컨디션이 좋거나 측정 조건이 달랐을 수 있습니다.') : '평소 변동 범위 안입니다.'} 기준선이 ${history.length}회뿐이라 참고로만 보세요.`,
    evidence: ['claudino_2017'],
  }];
}

function analyzeCod(ctx) {
  const t = (key) => {
    const e = ctx.latestToday((x) => (x.type === 'sprint' || x.type === 'agility') && entrySubKey(x) === key && num(x.payload?.totalTimeMs));
    return e ? num(e.payload.totalTimeMs) : null;
  };
  const lin = t('sprint10'); const cod = t('agility505');
  if (lin == null || cod == null) return [];
  const diff = r2((cod - lin) / 1000);
  return [{
    id: 'cod', title: '방향 전환 추가 시간', value: `${diff > 0 ? '+' : ''}${diff}초`, tone: 'info',
    text: `5m 왕복 ${r2(cod / 1000)}초 − 10m 직선 ${r2(lin / 1000)}초. 왕복에는 감속·회전이 들어가 직선보다 느린 것이 정상입니다. 판정 기준표가 없어, 같은 사람에서 이 차이가 줄어드는지를 추이로 보세요.`,
    evidence: ['center_design'],
  }];
}

function analyzeAdultNorm(ctx) {
  const out = [];
  const sbj = ctx.latestToday((e) => e.type === 'jump' && entrySubKey(e) === 'sbj' && distanceOf(e));
  if (sbj) {
    const a = ctx.sex && ctx.age != null ? adultItemLevel('standlong', distanceOf(sbj), { sex: ctx.sex, age: ctx.age }) : null;
    out.push(a
      ? { id: 'norm-sbj', title: '제자리멀리뛰기', value: `${Math.round(distanceOf(sbj))}cm`, tone: a.level ? 'ok' : 'info',
          text: `${a.band} 기준(${a.reference}cm 이상). ${a.level ? `${a.level}등급 기준을 넘었습니다.` : '표의 가장 낮은 등급 기준에 못 미칩니다.'} 항목별 기준이며 최종 등급이 아닙니다.`, evidence: ['kook100'] }
      : { id: 'norm-sbj', title: '제자리멀리뛰기', value: `${Math.round(distanceOf(sbj))}cm`, tone: 'info',
          text: '성별·나이(19~64세)가 있어야 국민체력100 항목 기준과 비교합니다.', evidence: ['kook100'] });
  }
  ['grip', 'sitreach'].forEach((id) => {
    const e = ctx.latestToday((x) => x.type === 'paps_test' && x.payload?.testId === id);
    if (!e) return;
    const p = e.payload;
    out.push({
      id: `norm-${id}`, title: p.testLabel || id, value: `${p.value}${p.unit || ''}`, tone: p.adultLevel != null ? (p.adultLevel ? 'ok' : 'caution') : 'info',
      text: p.statusLabel ? `${p.statusLabel}${p.reference ? ` (${p.reference})` : ''}` : '기록되었습니다.',
      evidence: ['kook100'],
    });
  });
  return out;
}

function analyzePapsGrade(ctx) {
  const out = [];
  ctx.protocol.steps.forEach((s) => {
    const e = ctx.latestToday((x) => matchStep(s, x));
    if (!e) return;
    const p = e.payload;
    out.push({
      id: `paps-${s.id}`, title: s.label, value: p.grade ? `${p.grade}등급` : `${p.value ?? ''}${p.unit || ''}`,
      tone: p.grade ? (p.grade <= 2 ? 'ok' : p.grade >= 4 ? 'caution' : 'info') : 'info',
      text: p.statusLabel || '기록되었습니다.', evidence: ['paps'],
    });
  });
  return out;
}

function analyzeRomSym(ctx) {
  const out = [];
  ctx.protocol.steps.forEach((s) => {
    const e = ctx.recent((x) => matchStep(s, x) && num(x.payload?.summary?.symmetry_index_score) != null, LSI_WINDOW_DAYS);
    if (!e) return;
    const pct = num(e.payload.summary.symmetry_index_score);
    const tone = pct < ROM_SYMMETRY_GOOD_MAX_PCT ? 'ok' : pct < ROM_SYMMETRY_CAUTION_MAX_PCT ? 'info' : 'caution';
    out.push({
      id: `rom-${s.id}`, title: `${s.label} 좌우 차이`, value: `${r1(pct)}%`, tone,
      text: `${ROM_SYMMETRY_GOOD_MAX_PCT}% 미만 양호 · ${ROM_SYMMETRY_CAUTION_MAX_PCT}% 이상 뚜렷한 차이(센터 참고 기준 — 검증된 절단값은 확인하지 못했습니다). 트레이너 판단과 함께 보세요.`,
      evidence: ['rom_textbook'],
    });
  });
  return out;
}

function analyzeFall(ctx) {
  const out = [];
  let cautions = 0; let judged = 0;
  ctx.protocol.steps.forEach((s) => {
    const e = ctx.latestToday((x) => matchStep(s, x));
    if (!e) return;
    const p = e.payload;
    const st = p.status;
    const label = p.statusLabel || p.testLabel || '기록됨';
    const tone = st === 'risk' || st === 'caution' ? 'caution' : st === 'normal' ? 'ok' : 'info';
    if (st === 'risk' || st === 'caution') cautions += 1;
    if (st === 'risk' || st === 'caution' || st === 'normal') judged += 1;
    out.push({
      id: `fall-${s.id}`, title: s.label, value: label, tone,
      text: p.reference?.text || (s.id === 'stance' ? '한다리서기는 STEADI 균형검사와 달라 참고로만 봅니다.' : '나이·성별 기준표 밖이면 판정 없이 값만 기록합니다.'),
      evidence: s.id === 'stance' ? ['center_design'] : ['steadi'],
    });
  });
  if (judged) {
    out.push({
      id: 'fall-summary', title: '종합', value: cautions ? `주의 ${cautions}항목` : '주의 없음', tone: cautions ? 'caution' : 'ok',
      text: cautions ? '낙상 위험 신호가 있는 항목이 있습니다. 전문가 상담과 균형·하체 근력 운동을 권합니다.' : '선별 기준 안입니다. 선별 도구이며 진단이 아니므로 최근 넘어짐·어지럼이 있으면 상담하세요.',
      evidence: ['steadi'],
    });
  }
  return out;
}

const ANALYSES = Object.freeze({
  eur: analyzeEur, ssc: analyzeSsc, lsi: analyzeLsi, baseline: analyzeBaseline, cod: analyzeCod,
  adultnorm: analyzeAdultNorm, papsgrade: analyzePapsGrade, romsym: analyzeRomSym, fall: analyzeFall,
});

/**
 * 조합 한 개의 진행 상태와 교차 분석.
 * @param protocol testProtocols.PROTOCOLS 의 항목
 * @param entries  회원의 측정 기록(measureHistoryService 형태)
 * @param opts     { member, now }
 */
export function evaluateProtocol(protocol, entries = [], { member = null, now = new Date() } = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Date.now();
  // 기준 시각 이후 기록은 "아직 없던 것"으로 본다(리포트에서 과거 날짜 기준으로 평가할 때 필요).
  const list = (Array.isArray(entries) ? entries.filter(Boolean) : []).filter((e) => !timeOf(e) || timeOf(e) <= nowMs);
  const today = localDayKey(new Date(nowMs).toISOString());
  const steps = protocol.steps.map((s) => {
    const st = stepStatus(s, list, today);
    return { ...s, ...st, valueText: entryValueText(st.todayEntries[0] || st.latest) };
  });
  const doneToday = steps.filter((s) => s.status === 'today').length;
  const next = steps.find((s) => s.status !== 'today') || null;

  const ctx = {
    protocol, entries: list, today, nowMs,
    sex: normalizeSex(member?.sex || member?.gender),
    age: ageFromBirthDate(member?.birthDate, new Date(nowMs)),
    latestToday: (pred) => list.filter((e) => entryDay(e) === today && isUsableEntry(e) && pred(e)).sort(byNewest)[0] || null,
    recent: (pred, days) => list.filter((e) => nowMs - timeOf(e) <= days * DAY_MS && isUsableEntry(e) && pred(e)).sort(byNewest)[0] || null,
  };
  const findings = [];
  (protocol.analyses || []).forEach((id) => {
    const fn = ANALYSES[id];
    if (!fn) return;
    try { findings.push(...fn(ctx)); } catch (e) { console.warn('[protocolAnalysis]', id, e?.message); }
  });
  return {
    protocolId: protocol.id, steps, total: steps.length, doneToday, next,
    complete: doneToday === steps.length, findings, today,
  };
}

/**
 * 리포트용: 이 조합을 측정한 날마다의 결과(최신순).
 * 그날 하루 끝 시각을 기준으로 evaluateProtocol 을 돌려, 그날 안의 짝(EUR 등)과 그 이전 14일·90일 기록만 쓴다.
 * 단계 기록이 하나도 없는 날은 만들지 않는다.
 */
export function protocolHistory(protocol, entries = [], { member = null, maxDays = 8 } = {}) {
  const list = (Array.isArray(entries) ? entries : []).filter((e) => e && isUsableEntry(e));
  const days = [...new Set(list.filter((e) => protocol.steps.some((s) => matchStep(s, e))).map(entryDay).filter(Boolean))]
    .sort().reverse().slice(0, maxDays);
  return days.map((day) => {
    const [y, m, d] = day.split('-').map(Number);
    const res = evaluateProtocol(protocol, list, { member, now: new Date(y, m - 1, d, 23, 59, 59) });
    return { day, doneToday: res.doneToday, total: res.total, complete: res.complete, steps: res.steps, findings: res.findings };
  });
}

/**
 * 리포트용: 회원의 측정 기록으로 "기록이 있는 조합"만 골라 최근 측정일 순으로 돌려준다.
 * [{ protocol, days: protocolHistory 결과(최신순), latest: days[0] }]
 */
export function buildProtocolReport(entries = [], { member = null, maxDays = 8 } = {}) {
  return PROTOCOLS
    .map((protocol) => ({ protocol, days: protocolHistory(protocol, entries, { member, maxDays }) }))
    .filter((x) => x.days.length > 0)
    .map((x) => ({ ...x, latest: x.days[0] }))
    .sort((a, b) => b.latest.day.localeCompare(a.latest.day));
}
