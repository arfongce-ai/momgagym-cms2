// 측정 제한(blocked) 사유 입력 해제 — 규칙·엔진 반영·저장·화면 연결 확인 (2026-12-07)
import { describe, it, expect } from 'vitest';
import React from 'react';
import { readFileSync } from 'fs';
import { join } from 'path';
import { renderToString } from 'react-dom/server';
import {
  OVERRIDE_TTL_DAYS, OVERRIDE_KEEP, validateOverrideReason, activeOverrides, buildOverrideEntry,
  addOverride, clearOverride, saveSafetyOverride, clearSafetyOverride,
} from '../ai-measure/core/safetyOverride';
import { buildMemberTestRecommendations } from '../ai-measure/core/memberTestRecommendation';
import { emptyIntake } from '../ai-measure/core/memberIntake';
import MemberTestRecommendationPanel from '../components/ai/MemberTestRecommendationPanel.jsx';

const src = (...p) => readFileSync(join(process.cwd(), ...p), 'utf8');
const NOW = new Date('2026-12-07T03:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const iso = (offsetDays) => new Date(NOW.getTime() + offsetDays * DAY).toISOString();
const entry = (patch = {}) => ({ testId: 'jump', reason: '의사 운동 허가 확인', by: '김트레이너', at: iso(-1), ...patch });

const CALM = [{ recordedAt: '2026-12-06', painNrs: 0, fatigue: 1 }];
const redFlagIntake = () => ({ ...emptyIntake(), healthConsent: true, painNone: false, pain: [{ area: 'knee', side: 'L', level: 'severe' }], historyNone: true });

function build({ member = {}, bodyRecords = CALM } = {}) {
  return buildMemberTestRecommendations({
    member: { id: 'm1', name: '홍길동', birthDate: '1990-05-05', ...member },
    bodyRecords,
    reportsByKind: { body: bodyRecords },
    now: NOW,
  });
}
const cand = (r, id) => r.candidates.find((c) => c.id === id);

describe('사유 검증', () => {
  it('5자 미만·공백만 있는 사유는 거절한다', () => {
    expect(validateOverrideReason('')).not.toBe('');
    expect(validateOverrideReason('   ')).not.toBe('');
    expect(validateOverrideReason('네네')).not.toBe('');
    expect(validateOverrideReason('의사 허가 확인')).toBe('');
  });
});

describe('유효한 해제만 골라낸다', () => {
  it('방금 한 해제는 유효하다', () => {
    expect(activeOverrides({ safetyOverrides: [entry()] }, NOW).jump).toBeDefined();
  });
  it('14일이 지나면 무효다', () => {
    expect(activeOverrides({ safetyOverrides: [entry({ at: iso(-(OVERRIDE_TTL_DAYS + 1)) })] }, NOW).jump).toBeUndefined();
    expect(activeOverrides({ safetyOverrides: [entry({ at: iso(-(OVERRIDE_TTL_DAYS - 1)) })] }, NOW).jump).toBeDefined();
  });
  it('해제 후 문진이 수정되면 무효다', () => {
    const member = { safetyOverrides: [entry({ at: iso(-2) })], intakeUpdatedAt: iso(-1) };
    expect(activeOverrides(member, NOW).jump).toBeUndefined();
    const older = { safetyOverrides: [entry({ at: iso(-1) })], intakeUpdatedAt: iso(-5) };
    expect(activeOverrides(older, NOW).jump).toBeDefined();
  });
  it('해제 후 심한 통증 기록이 생기면 무효다', () => {
    const member = { safetyOverrides: [entry({ at: iso(-2) })] };
    expect(activeOverrides(member, NOW, { severePainAt: NOW.getTime() - 1 * DAY }).jump).toBeUndefined();
    expect(activeOverrides(member, NOW, { severePainAt: NOW.getTime() - 3 * DAY }).jump).toBeDefined();
  });
  it('취소됐거나 사유가 부실하거나 시각이 이상한 기록은 무시한다', () => {
    const list = [
      entry({ clearedAt: iso(-0.5) }),
      entry({ testId: 'lifting', reason: '네' }),
      entry({ testId: 'sprint', at: 'not-a-date' }),
      entry({ testId: 'broadjump', at: iso(3) }),
      null,
      { reason: '사유는 있음 좋음', at: iso(-1) },
    ];
    expect(activeOverrides({ safetyOverrides: list }, NOW)).toEqual({});
  });
  it('같은 테스트가 여러 번이면 가장 최근 것을 쓴다', () => {
    const list = [entry({ at: iso(-5), by: '이전' }), entry({ at: iso(-1), by: '최근' })];
    expect(activeOverrides({ safetyOverrides: list }, NOW).jump.by).toBe('최근');
  });
});

describe('기록 보관', () => {
  it('새 해제는 같은 테스트의 이전 유효 기록을 지우지 않고 clearedAt 만 찍는다', () => {
    const first = buildOverrideEntry({ testId: 'jump', reason: '첫 번째 사유입니다', by: 'A', now: new Date(NOW.getTime() - DAY) });
    const second = buildOverrideEntry({ testId: 'jump', reason: '두 번째 사유입니다', by: 'B', now: NOW });
    const list = addOverride(addOverride([], first, NOW), second, NOW);
    expect(list).toHaveLength(2);
    expect(list[0].clearedAt).toBeTruthy();
    expect(list[1].clearedAt).toBeUndefined();
  });
  it('취소하면 기록은 남고 clearedAt·clearedBy 가 생긴다', () => {
    const list = clearOverride([entry()], 'jump', '박트레이너', NOW);
    expect(list).toHaveLength(1);
    expect(list[0].clearedAt).toBeTruthy();
    expect(list[0].clearedBy).toBe('박트레이너');
    expect(activeOverrides({ safetyOverrides: list }, NOW)).toEqual({});
  });
  it(`${OVERRIDE_KEEP}개를 넘으면 오래된 것부터 정리한다`, () => {
    let list = [];
    for (let i = 0; i < OVERRIDE_KEEP + 5; i += 1) {
      list = addOverride(list, buildOverrideEntry({ testId: `t${i}`, reason: '사유가 충분히 깁니다', by: 'A', now: new Date(NOW.getTime() + i * 1000) }), NOW);
    }
    expect(list).toHaveLength(OVERRIDE_KEEP);
    expect(list.some((item) => item.testId === 't0')).toBe(false);
    expect(list.some((item) => item.testId === `t${OVERRIDE_KEEP + 4}`)).toBe(true);
  });
});

describe('추천 엔진 반영', () => {
  const base = { intake: redFlagIntake() };

  it('해제 전: Red Flag 로 점프가 blocked 이고 추천에서 빠진다', () => {
    const r = build({ member: base });
    expect(cand(r, 'jump').safety).toBe('blocked');
    expect(r.recommendations.some((item) => item.id === 'jump')).toBe(false);
  });

  it('해제 후: review 로 낮아지고 사유가 첫 안전 문구에 보이며, blocked 가 아니라 추천 후보가 된다', () => {
    const r = build({ member: { ...base, safetyOverrides: [entry({ at: iso(0) })] } });
    const jump = cand(r, 'jump');
    expect(jump.safety).toBe('review');
    expect(jump.overridden).toMatchObject({ by: '김트레이너' });
    expect(jump.safetyReasons[0]).toContain('트레이너 해제');
    expect(jump.safetyReasons[0]).toContain('의사 운동 허가 확인');
    // 'allowed' 로는 절대 올라가지 않는다
    expect(jump.safety).not.toBe('allowed');
    // 해제하지 않은 다른 blocked 테스트는 그대로다
    expect(cand(r, 'lifting').safety).toBe('blocked');
    expect(cand(r, 'lifting').overridden).toBeNull();
  });

  it('review 인 테스트에는 해제가 아무 영향도 주지 않는다', () => {
    const member = { intake: { ...emptyIntake(), healthConsent: true, painNone: false, pain: [{ area: 'back_pelvis', side: 'B', level: 'moderate' }], historyNone: true } };
    const without = build({ member });
    const jumpBefore = cand(without, 'jump');
    expect(jumpBefore.safety).toBe('review');
    const withOverride = build({ member: { ...member, safetyOverrides: [entry({ at: iso(0) })] } });
    expect(cand(withOverride, 'jump').overridden).toBeNull();
    expect(cand(withOverride, 'jump').safetyReasons).toEqual(jumpBefore.safetyReasons);
  });

  it('오늘 통증 NRS 7 이상으로 막힌 경우도 해제할 수 있지만, 해제 뒤 더 심한 통증이 새로 기록되면 다시 막힌다', () => {
    const painNow = [{ recordedAt: '2026-12-06', recordedAtFull: iso(-1), painNrs: 8, fatigue: 1 }];
    const overridden = { safetyOverrides: [entry({ at: iso(-0.5) })] };
    expect(cand(build({ member: overridden, bodyRecords: painNow }), 'jump').safety).toBe('review');
    const later = [...painNow, { recordedAt: '2026-12-07', recordedAtFull: iso(-0.1), painNrs: 9, fatigue: 1 }];
    expect(cand(build({ member: overridden, bodyRecords: later }), 'jump').safety).toBe('blocked');
  });

  it('문진을 고치면(intakeUpdatedAt 이 해제보다 늦음) 해제가 풀린다', () => {
    const member = { ...base, safetyOverrides: [entry({ at: iso(-1) })], intakeUpdatedAt: iso(-0.5) };
    expect(cand(build({ member }), 'jump').safety).toBe('blocked');
  });
});

describe('저장 도우미', () => {
  const makeStore = (members) => {
    const calls = [];
    return {
      calls,
      getMembers: () => members,
      getTrainers: () => [{ id: 't1', name: '김트레이너' }],
      updateMember: async (id, patch) => { calls.push({ id, patch }); },
    };
  };

  it('트레이너 이름과 함께 회원 문서에 병합 저장한다', async () => {
    const store = makeStore([{ id: 'm1', name: '홍길동' }]);
    const saved = await saveSafetyOverride({ store, memberId: 'm1', testId: 'jump', reason: '  의사   허가 확인함  ', user: { trainerId: 't1', name: '로그인명' }, now: NOW });
    expect(saved.by).toBe('김트레이너');
    expect(saved.reason).toBe('의사 허가 확인함');
    expect(store.calls).toHaveLength(1);
    expect(store.calls[0].patch.safetyOverrides).toHaveLength(1);
  });

  it('사유가 짧거나 회원이 없거나 가상 회원이면 저장하지 않고 오류를 낸다', async () => {
    const store = makeStore([{ id: 'v1', isVirtual: true }]);
    await expect(saveSafetyOverride({ store, memberId: 'v1', testId: 'jump', reason: '충분히 긴 사유', user: {} })).rejects.toThrow();
    await expect(saveSafetyOverride({ store, memberId: 'zz', testId: 'jump', reason: '충분히 긴 사유', user: {} })).rejects.toThrow();
    const s2 = makeStore([{ id: 'm1' }]);
    await expect(saveSafetyOverride({ store: s2, memberId: 'm1', testId: 'jump', reason: '네', user: {} })).rejects.toThrow();
    expect(store.calls).toHaveLength(0);
    expect(s2.calls).toHaveLength(0);
  });

  it('해제 취소는 기록을 남긴 채 clearedAt 만 찍어 저장한다', async () => {
    const store = makeStore([{ id: 'm1', safetyOverrides: [entry()] }]);
    await clearSafetyOverride({ store, memberId: 'm1', testId: 'jump', user: { name: '박' }, now: NOW });
    const saved = store.calls[0].patch.safetyOverrides;
    expect(saved).toHaveLength(1);
    expect(saved[0].clearedAt).toBeTruthy();
  });
});

describe('화면 연결', () => {
  const result = build({ member: { intake: redFlagIntake() } });
  const render = (props) => renderToString(React.createElement(MemberTestRecommendationPanel, { member: { id: 'm1', name: '홍길동' }, result, ...props }));

  it('onOverride 를 넘기면 "측정 제한" 안내(추천에서만 빠짐)가 보인다', () => {
    expect(render({ onOverride() {} })).toContain('data-testid="override-hint"');
  });
  it('onOverride 를 넘기지 않으면 해제 관련 UI 가 전혀 없다(기존 화면 호환)', () => {
    const html = render({});
    expect(html).not.toContain('override-hint');
    expect(html).not.toContain('사유 입력 후 해제');
  });
  it('허브와 리포트가 해제 저장·취소·재계산 신호를 연결한다', () => {
    ['src/ai-measure/AiMeasureHub.jsx', 'src/pages/Report.jsx'].forEach((file) => {
      const text = src(file);
      expect(text).toContain('saveSafetyOverride');
      expect(text).toContain('clearSafetyOverride');
      expect(text).toContain('overrideTick');
      expect(text).toContain('onOverride=');
      expect(text).toContain('onClearOverride=');
    });
  });
  it('측정 카드 진입은 추천 판정과 무관하게 열려 있다(허브 카드 disabled 는 ready 만 본다)', () => {
    const hub = src('src/ai-measure/AiMeasureHub.jsx');
    expect(hub).toContain('disabled={!ready}');
    expect(hub).not.toMatch(/disabled=\{[^}]*safety/);
  });
});
