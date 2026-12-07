import { describe, it, expect } from 'vitest';
import { PROTOCOLS, protocolsForTest, companionSteps, EVIDENCE, EVIDENCE_LEVEL, GOAL_LABEL, getProtocol, protocolsForTab, protocolsHomedOn, protocolsForGoals, evidenceOf } from '../ai-measure/core/testProtocols.js';
import { MEASURE_MENUS } from '../ai-measure/registry.js';
import { JUMP_SUBTYPES } from '../ai-measure/core/jumpTypes.js';
import { SPRINT_TEST_TYPES } from '../ai-measure/core/sprintTests.js';
import { SENIOR_TESTS } from '../ai-measure/core/seniorTests.js';
import { PAPS_TESTS } from '../ai-measure/core/papsTests.js';
import { CARDIO_PROTOCOLS } from '../ai-measure/core/cardioTest.js';
import { GOAL_OPTIONS } from '../ai-measure/core/memberIntake.js';

const MENU_IDS = new Set(MEASURE_MENUS.map((m) => m.id));
const ANALYSES = new Set(['eur', 'ssc', 'lsi', 'baseline', 'cod', 'adultnorm', 'papsgrade', 'romsym', 'fall']);

describe('testProtocols — 데이터 무결성', () => {
  it('조합 id 는 모두 다르다', () => {
    const ids = PROTOCOLS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(PROTOCOLS.length).toBeGreaterThanOrEqual(15);
  });

  it('대표 탭·단계 탭은 실제 측정 메뉴 id 다', () => {
    PROTOCOLS.forEach((p) => {
      expect(MENU_IDS.has(p.tab), `${p.id}.tab=${p.tab}`).toBe(true);
      p.steps.forEach((s) => expect(MENU_IDS.has(s.tab), `${p.id}/${s.id}.tab=${s.tab}`).toBe(true));
    });
  });

  it('목적(goal)은 문진 목적 값과 같고, 근거 등급·근거 id 가 유효하다', () => {
    const goalValues = new Set(GOAL_OPTIONS.map((g) => g.value));
    PROTOCOLS.forEach((p) => {
      expect(p.goals.length).toBeGreaterThan(0);
      p.goals.forEach((g) => { expect(goalValues.has(g), `${p.id} goal ${g}`).toBe(true); expect(GOAL_LABEL[g]).toBeTruthy(); });
      expect(EVIDENCE_LEVEL[p.level]).toBeTruthy();
      expect(p.evidence.length).toBeGreaterThan(0);
      p.evidence.forEach((e) => expect(EVIDENCE[e], `${p.id} evidence ${e}`).toBeTruthy());
      p.analyses.forEach((a) => expect(ANALYSES.has(a), `${p.id} analysis ${a}`).toBe(true));
      expect(p.title && p.summary && p.who).toBeTruthy();
      // 컨디션 모니터링(기준선)은 CMJ 한 가지를 반복해 재는 것이 핵심이라 1단계도 허용
      expect(p.steps.length).toBeGreaterThanOrEqual(p.analyses.includes('baseline') ? 1 : 2);
      expect(p.cautions.length).toBeGreaterThan(0);
    });
  });

  it('근거 레지스트리에는 등급·출처·한계가 모두 있다', () => {
    Object.entries(EVIDENCE).forEach(([id, e]) => {
      expect(EVIDENCE_LEVEL[e.level], id).toBeTruthy();
      expect(e.cite && e.supports && e.limits, id).toBeTruthy();
    });
  });

  it('단계 id 는 조합 안에서 겹치지 않고, 세부 키는 실제 존재하는 테스트다', () => {
    PROTOCOLS.forEach((p) => {
      const ids = p.steps.map((s) => s.id);
      expect(new Set(ids).size, p.id).toBe(ids.length);
      p.steps.forEach((s) => {
        if (s.type === 'jump') {
          const [base, leg] = s.keys[0].split(':');
          expect(JUMP_SUBTYPES[base], `${p.id}/${s.id}`).toBeTruthy();
          if (leg) { expect(JUMP_SUBTYPES[base].singleLeg).toBe(true); expect(['left', 'right']).toContain(leg); }
          expect(s.open.jumpSubType).toBe(base);
          const horizontal = JUMP_SUBTYPES[base].engine === 'horizontal';
          expect(s.tab, `${p.id}/${s.id}`).toBe(horizontal ? 'broadjump' : 'jump');
        }
        if (s.type === 'sprint') s.keys.forEach((k) => expect(SPRINT_TEST_TYPES[k], `${p.id}/${s.id}`).toBeTruthy());
        if (s.type === 'senior_test') s.keys.forEach((k) => expect(SENIOR_TESTS[k], `${p.id}/${s.id}`).toBeTruthy());
        if (s.type === 'paps_test' && s.keys) s.keys.forEach((k) => expect(PAPS_TESTS[k], `${p.id}/${s.id}`).toBeTruthy());
        expect(s.keys || s.prefix || s.includes || s.type === 'posture' || s.type === 'stance' || s.type === 'squat' || s.type === 'vbt' || s.type === 'one_rm', `${p.id}/${s.id} 매칭 규칙 없음`).toBeTruthy();
      });
    });
  });

  it('좌우 짝 단계(:left/:right)는 항상 쌍으로 있다', () => {
    PROTOCOLS.forEach((p) => {
      const keys = p.steps.map((s) => (s.keys || [])[0] || '');
      keys.filter((k) => k.endsWith(':left')).forEach((k) => expect(keys, p.id).toContain(k.replace(':left', ':right')));
      keys.filter((k) => k.endsWith(':right')).forEach((k) => expect(keys, p.id).toContain(k.replace(':right', ':left')));
    });
  });

  it('조회 도우미', () => {
    const p = PROTOCOLS[0];
    expect(getProtocol(p.id)).toBe(p);
    expect(getProtocol('nope')).toBeNull();
    expect(protocolsHomedOn(p.tab)).toContain(p);
    expect(protocolsForTab(p.steps[0].tab)).toContain(p);
    expect(protocolsForGoals([])).toEqual([]);
    expect(protocolsForGoals(['rts']).every((x) => x.goals.includes('rts'))).toBe(true);
    expect(evidenceOf(p).length).toBe(p.evidence.length);
    expect(evidenceOf({ evidence: ['없는id'] })[0].level).toBe('C');
  });

  it('근거 없는 규준 숫자는 문구에 넣지 않았다', () => {
    const text = JSON.stringify(PROTOCOLS);
    ['1.10', '1.20', '5~10%', '10~15%'].forEach((bad) => expect(text.includes(bad), bad).toBe(false));
  });

  it('심폐 단계 키(기구:방법)는 실제 존재하는 조합이다', () => {
    PROTOCOLS.flatMap((p) => p.steps.filter((x) => x.type === 'cardio_test').map((x) => ({ p, x }))).forEach(({ p, x }) => {
      const [machine, proto] = x.keys[0].split(':');
      const cp = CARDIO_PROTOCOLS.find((c) => c.id === proto);
      expect(cp, `${p.id}/${x.id}`).toBeTruthy();
      expect(cp.machines, `${p.id}/${x.id}`).toContain(machine);
    });
  });
});

describe('커버리지 — 탭 안 조합 · 테스트별 조합', () => {
  const TEST_TABS = ['posture', 'rom', 'gait', 'sprint', 'jump', 'broadjump', 'lifting', 'stance', 'squat', 'cardio', 'cardio_field', 'senior', 'paps'];
  it('측정 탭마다 그 탭 대표 조합이 하나 이상 있다', () => {
    TEST_TABS.forEach((t) => expect(PROTOCOLS.filter((p) => p.tab === t).length, t).toBeGreaterThan(0));
  });
  it('점프·스프린트·시니어·PAPS 의 모든 세부 테스트가 하나 이상의 조합에 들어 있다', () => {
    const has = (type, key) => protocolsForTest({ type, key }).length > 0;
    Object.keys(JUMP_SUBTYPES).forEach((k) => expect(has('jump', k), `jump ${k}`).toBe(true));
    Object.keys(SPRINT_TEST_TYPES).forEach((k) => expect(has('sprint', k), `sprint ${k}`).toBe(true));
    Object.keys(SENIOR_TESTS).forEach((k) => expect(has('senior_test', k), `senior ${k}`).toBe(true));
    Object.keys(PAPS_TESTS).forEach((k) => expect(has('paps_test', k), `paps ${k}`).toBe(true));
  });
  it('protocolsForTest — 좌우 키와 기본 키 모두 같은 조합을 찾고, 다른 테스트는 섞이지 않는다', () => {
    expect(protocolsForTest({ type: 'jump', key: 'slj:left' }).map((p) => p.id)).toContain('jump-return-symmetry');
    expect(protocolsForTest({ type: 'jump', key: 'slj' }).map((p) => p.id)).toContain('jump-return-symmetry');
    expect(protocolsForTest({ type: 'jump', key: 'sj' }).map((p) => p.id)).not.toContain('hop-return-battery');
    expect(protocolsForTest({ type: 'rom', key: 'HIP:STANDING' }).map((p) => p.id)).toContain('rom-lower-chain');
    expect(protocolsForTest({ type: 'rom', key: 'SHOULDER:SEATED' }).map((p) => p.id)).not.toContain('rom-lower-chain');
  });
  it('companionSteps — 자기 자신을 뺀 나머지 단계', () => {
    const p = PROTOCOLS[0];
    expect(companionSteps(p, p.steps[0].id).length).toBe(p.steps.length - 1);
  });
});
