import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';
import {
  buildGaitLinks, groupLinksByItem, trustByItem,
} from '../ai-measure/core/gaitLinkContext';

const NOW = Date.parse('2026-12-08T09:00:00Z');
const base = { angles: { ankle: { left: {}, right: {} } }, kneeFlexion: { left: {}, right: {} } };
const posture = (o = {}) => ({
  id: 'p1', createdAt: '2026-12-01T00:00:00Z',
  analysis: { score: 80, frontal: { pelvisHeightDiffMm: 20, pelvisHigherSide: 'left' }, reliability: { pelvisReliable: true } },
  ...o,
});
const rom = (joint, poseMode, flags, o = {}) => ({ id: `${joint}-${poseMode}`, joint, poseMode, createdAt: '2026-12-02T00:00:00Z', diagnosis: { flags }, summary: {}, ...o });
const run = (m, orientation, postureReports, romReports) => {
  const ev = buildTextbookEvaluation(m, orientation);
  return buildGaitLinks({ items: ev.items, m, orientation, postureReports, romReports, now: NOW });
};
const pelM = (side) => ({ ...base, pelvicDropAssessment: { level: 'risk', side, amplitudePct: 8, warnPct: 3, flagPct: 6 } });

describe('골반: 자세 높이차(정적) ↔ 보행 처짐(동적)', () => {
  it('정적 낮은 쪽 = 보행 처짐 쪽이면 both', () => {
    // 자세: 왼쪽이 높음 → 낮은 쪽은 오른쪽. 보행도 오른쪽이 처짐.
    const r = run(pelM('right'), 'back', [posture()], []);
    expect(r.links).toHaveLength(1);
    expect(r.links[0]).toMatchObject({ itemKey: 'tb_pelvic', kind: 'both' });
    expect(r.links[0].text).toContain('오른쪽');
  });
  it('쪽이 다르면 mismatch', () => {
    const r = run(pelM('left'), 'back', [posture()], []);
    expect(r.links[0].kind).toBe('mismatch');
  });
  it('정적 높이차가 15mm 미만이면 dynamic_only', () => {
    const p = posture({ analysis: { frontal: { pelvisHeightDiffMm: 6, pelvisHigherSide: 'left' }, reliability: { pelvisReliable: true } } });
    const r = run(pelM('left'), 'back', [p], []);
    expect(r.links[0].kind).toBe('dynamic_only');
  });
  it('골반 신뢰도가 낮으면 비교하지 않고 참고(caution)만', () => {
    const p = posture({ analysis: { frontal: { pelvisHeightDiffMm: 30, pelvisHigherSide: 'left' }, reliability: { pelvisReliable: false } } });
    const r = run(pelM('left'), 'back', [p], []);
    expect(r.links[0].kind).toBe('caution');
  });
  it('후면이 아니거나 자세 리포트가 없으면 연결하지 않는다', () => {
    expect(run(pelM('left'), 'side', [posture()], []).links).toHaveLength(0);
    expect(run(pelM('left'), 'back', [], []).links).toHaveLength(0);
    expect(run(pelM('left'), 'back', [], []).hasData).toBe(false);
  });
  it('1년보다 오래된 자세 리포트는 쓰지 않는다', () => {
    const old = posture({ createdAt: '2025-01-01T00:00:00Z' });
    expect(run(pelM('left'), 'back', [old], []).links).toHaveLength(0);
  });
  it('여러 건이면 가장 최근 자세 리포트를 쓴다', () => {
    const older = posture({ id: 'old', createdAt: '2026-10-01T00:00:00Z', analysis: { frontal: { pelvisHeightDiffMm: 20, pelvisHigherSide: 'right' }, reliability: { pelvisReliable: true } } });
    const r = run(pelM('right'), 'back', [older, posture()], []);
    expect(r.sources.posture.id).toBe('p1');
    expect(r.links[0].kind).toBe('both');
  });
});

describe('발목: 보행 움직임 폭 ↔ ROM 발등굽힘', () => {
  const m = { ...base, angles: { ankle: { left: { rom: 20 }, right: { rom: 40 } } } }; // 왼쪽이 덜 움직임
  it('같은 쪽 제한이면 both', () => {
    const r = run(m, 'side', [], [rom('ANKLE', 'STANDING', ['left_restricted'])]);
    expect(r.links.find((l) => l.itemKey === 'tb_ankle_rom').kind).toBe('both');
  });
  it('반대쪽 제한이면 mismatch', () => {
    const r = run(m, 'side', [], [rom('ANKLE', 'STANDING', ['right_restricted'])]);
    expect(r.links.find((l) => l.itemKey === 'tb_ankle_rom').kind).toBe('mismatch');
  });
  it('ROM에 제한 판정이 없으면 dynamic_only', () => {
    const r = run(m, 'side', [], [rom('ANKLE', 'STANDING', [])]);
    expect(r.links.find((l) => l.itemKey === 'tb_ankle_rom').kind).toBe('dynamic_only');
  });
  it('측정 부족(insufficient_data)·무효 ROM은 무시', () => {
    expect(run(m, 'side', [], [rom('ANKLE', 'STANDING', ['insufficient_data', 'left_restricted'])]).links).toHaveLength(0);
    expect(run(m, 'side', [], [rom('ANKLE', 'STANDING', ['left_restricted'], { summary: { valid: false } })]).links).toHaveLength(0);
  });
});

describe('체간·보폭: ROM이 원인 후보를 뒷받침', () => {
  const trunkM = { ...base, trunkLeanAssessment: { level: 'risk', avgDeg: 20, warnDeg: 8, flagDeg: 15 } };
  it('발목 발등굽힘 제한 + 고관절 폄 제한 → 체간 항목에 두 줄', () => {
    const r = run(trunkM, 'side', [], [rom('ANKLE', 'STANDING', ['right_restricted']), rom('HIP', 'PRONE', ['left_restricted'])]);
    const t = r.links.filter((l) => l.itemKey === 'tb_trunk');
    expect(t).toHaveLength(2);
    expect(t.every((l) => l.kind === 'rom_support')).toBe(true);
    expect(t[0].text).toContain('오른쪽');
    expect(t[1].text).toContain('왼쪽');
  });
  it('고관절 굽힘 ROM은 서기·누운 자세 중 최신, 엎드려 폄은 굽힘으로 안 쓴다', () => {
    const strideM = { ...base, strideLengthAssessment: { level: 'risk', asymmetryPct: 20, flagPct: 15, warnPct: 8, shorterSide: 'left' } };
    const r = run(strideM, 'side', [], [rom('HIP', 'PRONE', ['left_restricted']), rom('HIP', 'SUPINE', ['left_restricted']), rom('ANKLE', 'STANDING', ['right_restricted'])]);
    const s = r.links.filter((l) => l.itemKey === 'tb_stride');
    expect(s).toHaveLength(2);
    expect(s[0].text).toContain('5.4.1');
    expect(s[1].text).toContain('반대쪽(오른쪽)');
    const onlyProne = run(strideM, 'side', [], [rom('HIP', 'PRONE', ['left_restricted'])]);
    expect(onlyProne.links).toHaveLength(0);
  });
  it('평가되지 않은 항목은 연결하지 않는다', () => {
    const r = run(base, 'side', [posture()], [rom('ANKLE', 'STANDING', ['left_restricted'])]);
    expect(r.links).toHaveLength(0);
  });
  it('groupLinksByItem', () => {
    const g = groupLinksByItem([{ itemKey: 'a' }, { itemKey: 'b' }, { itemKey: 'a' }]);
    expect(g.a).toHaveLength(2);
  });
});

describe('항목당 한 줄 표시(trustByItem)', () => {
  it('어긋남이 있으면 일치보다 앞세운다', () => {
    const t = trustByItem([
      { itemKey: 'tb_stride', kind: 'rom_support' },
      { itemKey: 'tb_stride', kind: 'mismatch' },
      { itemKey: 'tb_pelvic', kind: 'both' },
    ]);
    expect(t.tb_stride.kind).toBe('mismatch');
    expect(t.tb_pelvic.kind).toBe('both');
    expect(t.tb_pelvic.text).toContain('일치');
  });
  it('연계가 없으면 비어 있다', () => {
    expect(trustByItem([])).toEqual({});
  });
});

describe('화면 연결(소스 확인)', () => {
  const card = fs.readFileSync('src/ai-measure/menus/GaitTextbookEvalCard.jsx', 'utf8');
  it('카드는 항목마다 한 줄만 보이고 근거는 접힌 영역에 둔다', () => {
    expect(card).toContain('data-testid="gait-trust"');
    expect(card.indexOf('data-testid="gait-link-notes"')).toBeGreaterThan(card.indexOf('{isOpen && ('));
    expect(/\bAI\b/.test(card)).toBe(false);
  });
  it('저장 필드·확인 버튼은 없다', () => {
    expect(card).not.toContain('textbookReview');
    expect(card).not.toContain('updateGaitReport');
    expect(fs.readFileSync('src/demoData.js', 'utf8')).not.toContain('textbookReview');
  });
  it('보행·스프린트 리포트가 memberId 를 넘긴다', () => {
    for (const f of ['GaitReportDashboard', 'SprintReportDashboard']) {
      expect(fs.readFileSync(`src/ai-measure/menus/${f}.jsx`, 'utf8')).toContain('<GaitTextbookEvalCard report={report} memberId={resolvedMember?.id} />');
    }
  });
  it('새 모듈에 AI 표기가 없다', () => {
    expect(/\bAI\b/.test(fs.readFileSync('src/ai-measure/core/gaitLinkContext.js', 'utf8'))).toBe(false);
  });
});
