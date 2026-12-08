import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  GAIT_WHITTLE_T51, GAIT_WHITTLE_T51_NOTE, GAIT_WHITTLE_T51_USE, GAIT_WHITTLE_T1_FEMALE, GAIT_WHITTLE_T1_MALE,
  GAIT_WHITTLE_T1_CHILD, GAIT_WHITTLE_UNREAD, GAIT_WHITTLE_METHOD_UNREAD, whittleNormRow,
} from '../ai-measure/core/gaitTextbookRef';
import { buildTextbookEvaluation } from '../ai-measure/core/gaitTextbookEval';

// [휘틀 표 5-1·표 1 2026-12-08] 사진 판독 데이터의 구조·일관성 검사.
describe('휘틀 표 5-1 (p.128)', () => {
  it('7개 비정상 보행과 원인·입증 열이 모두 있다', () => {
    expect(GAIT_WHITTLE_T51.map((r) => r.gait)).toEqual([
      '앞발 혹은 발전체 초기 닿기', '짧은 한 발짝', '경직된 다리에 체중부하', '굽은 자세로 경직된 무릎관절로 디딤기',
      '약한 밀기와 결합된 당김', '흔들기에 엉덩관절 끌어올리기', '트렌델렌부르그 보행',
    ]);
    GAIT_WHITTLE_T51.forEach((r) => { expect(r.causes.length).toBeGreaterThan(0); expect(r.proofs.length).toBeGreaterThan(0); });
  });
  it('원인(a)(b)(c) 개수가 책과 같다', () => {
    const n = (g) => GAIT_WHITTLE_T51.find((r) => r.gait === g);
    expect(n('앞발 혹은 발전체 초기 닿기').causes).toHaveLength(3);
    expect(n('짧은 한 발짝').causes).toHaveLength(4);
    expect(n('짧은 한 발짝').proofs).toHaveLength(4);
    expect(n('트렌델렌부르그 보행').causes).toHaveLength(2);
  });
  it('입증 근거는 앱이 확인하지 못한다고 밝힌다', () => {
    expect(GAIT_WHITTLE_T51_USE).toContain('확인하지 못합니다');
    expect(GAIT_WHITTLE_T51_NOTE).toContain('Winter');
  });
  it('인쇄 오류 의심 부분을 그대로 두고 표시했다', () => {
    const tr = GAIT_WHITTLE_T51.find((r) => r.gait === '트렌델렌부르그 보행');
    expect(tr.proofs[0]).toContain('인쇄 오류');
    expect(GAIT_WHITTLE_T51[0].proofs[1]).toContain('모멘터');
  });
  it('UNREAD 문구에서 표 5-1·표 1 항목을 뺐다', () => {
    expect(GAIT_WHITTLE_METHOD_UNREAD).not.toContain('표 5-1');
    expect(GAIT_WHITTLE_UNREAD).not.toContain('표 1(');
  });
  it('골반·보폭 평가 항목이 표 5-1을 인용하되 근전도 입증은 못 한다고 적는다', () => {
    const ev = buildTextbookEvaluation({
      pelvicDropAssessment: { side: 'left', amplitudePct: 8, level: 'risk', warnPct: 3, flagPct: 6 },
    }, 'back');
    const it1 = ev.items.find((i) => i.key === 'tb_pelvic');
    expect(it1.causes.join(' ')).toContain('휘틀 표 5-1');
    expect(it1.ref).toContain('표 5-1');
    expect(it1.causes.join(' ')).toContain('확인하지 못합니다');
  });
});

describe('휘틀 표 1 보행변수의 정상 범위', () => {
  const all = [...GAIT_WHITTLE_T1_FEMALE, ...GAIT_WHITTLE_T1_MALE, ...GAIT_WHITTLE_T1_CHILD];
  it('행 수: 여자 5·남자 5·아동 15, 각 행 9칸', () => {
    expect(GAIT_WHITTLE_T1_FEMALE).toHaveLength(5);
    expect(GAIT_WHITTLE_T1_MALE).toHaveLength(5);
    expect(GAIT_WHITTLE_T1_CHILD).toHaveLength(15);
    all.forEach((r) => expect(r).toHaveLength(9));
  });
  it('모든 범위의 하한이 상한보다 작다', () => {
    all.forEach((r) => { for (let i = 1; i < 9; i += 2) expect(r[i]).toBeLessThan(r[i + 1]); });
  });
  it('분속수 ≈ 120 ÷ 주기시간 (여자 열이 흐린 사진 판독 검증, ±3)', () => {
    all.forEach((r) => {
      expect(Math.abs(r[1] - 120 / r[4])).toBeLessThanOrEqual(3);
      expect(Math.abs(r[2] - 120 / r[3])).toBeLessThanOrEqual(3);
    });
  });
  it('whittleNormRow: 성별·나이로 성인 행을 찾고, 범위 밖·정보 없음은 null', () => {
    expect(whittleNormRow('female', 30).cadence).toEqual([98, 138]);
    expect(whittleNormRow('male', 64).label).toBe('50-64');
    expect(whittleNormRow('male', 65.5).label).toBe('65-80');
    expect(whittleNormRow('male', 12)).toBeNull();
    expect(whittleNormRow('male', 81)).toBeNull();
    expect(whittleNormRow('', 30)).toBeNull();
    expect(whittleNormRow('male', undefined)).toBeNull();
  });
  it('가이드 카드가 두 표를 보여 준다', () => {
    const src = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(src).toContain('data-testid="gait-whittle-t1"');
    expect(src).toContain('data-testid="gait-whittle-t51"');
    expect(/\bAI\b/.test(src)).toBe(false);
  });
});
