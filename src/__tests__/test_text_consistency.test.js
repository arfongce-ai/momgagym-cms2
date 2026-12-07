import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CARDIO_PROTOCOLS, CARDIO_MACHINES } from '../ai-measure/core/cardioTest.js';
import { SPRINT_TEST_TYPES } from '../ai-measure/core/sprintTests.js';
import { SENIOR_TESTS } from '../ai-measure/core/seniorTests.js';
import { PAPS_TESTS } from '../ai-measure/core/papsTests.js';
import { JUMP_SUBTYPES } from '../ai-measure/core/jumpTypes.js';
import { PROTOCOLS } from '../ai-measure/core/testProtocols.js';

// 테스트 이름·설명에 적힌 거리·시간이 실제로 재는 값(target)과 같은지 확인한다.
// (심폐 로잉 2000m / 스키 1000m 처럼 화면 문구와 실제 테스트가 어긋나는 일을 막는다.)
describe('심폐 테스트 — 이름·설명 숫자와 목표값이 같다', () => {
  const metres = (txt) => [...String(txt).matchAll(/(\d+(?:\.\d+)?)\s*(km|m)(?![a-z가-힣]*\s*트랙)/g)];
  CARDIO_PROTOCOLS.forEach((p) => {
    const head = [p.label, p.short].filter(Boolean).join(' ');
    it(`${p.id}: 이름의 거리·시간`, () => {
      const d = p.target?.distanceM; const t = p.target?.durationSec;
      // 이름·짧은 이름에 "N분"이 있으면 목표 시간과 같아야 한다.
      [...head.matchAll(/(\d+)\s*분/g)].forEach((m) => { if (t) expect(Number(m[1]) * 60, `${p.id} 이름의 ${m[0]}`).toBe(t); });
      // 이름·짧은 이름에 "Nm"(km 제외)가 있으면 목표 거리와 같아야 한다.
      [...head.matchAll(/(\d+)\s*m(?!i)/g)].forEach((m) => { if (d) expect(Number(m[1]), `${p.id} 이름의 ${m[0]}`).toBe(d); });
      // 안내 문구의 "Nm"도 목표 거리와 같아야 한다(여러 거리가 섞인 트랙 안내 제외).
      if (d && p.machines.some((x) => x === 'rower' || x === 'ski')) {
        const all = [p.guide, p.info?.what, ...(p.info?.how || []), p.info?.read].join(' ');
        [...all.matchAll(/(\d{3,})\s*m(?!i)/g)].forEach((m) => expect(Number(m[1]), `${p.id} 안내의 ${m[0]}`).toBe(d));
      }
      expect(metres(head)).toBeDefined();
    });
  });
  it('로잉은 2000m, 스키는 1000m 로 장비와 테스트가 짝지어져 있다', () => {
    expect(CARDIO_PROTOCOLS.find((p) => p.id === 'rower_2k').machines).toEqual(['rower']);
    expect(CARDIO_PROTOCOLS.find((p) => p.id === 'rower_2k').target.distanceM).toBe(2000);
    expect(CARDIO_PROTOCOLS.find((p) => p.id === 'ski_1000').machines).toEqual(['ski']);
    expect(CARDIO_PROTOCOLS.find((p) => p.id === 'ski_1000').target.distanceM).toBe(1000);
  });
});

describe('조합 단계 이름 — 실제 테스트 이름과 같다', () => {
  const inc = (a, b) => String(a).includes(String(b)) || String(b).includes(String(a));
  PROTOCOLS.forEach((p) => {
    p.steps.forEach((s) => {
      it(`${p.id}/${s.id}`, () => {
        const key = (s.keys || [])[0] || '';
        if (s.type === 'cardio_test') {
          const [machine, proto] = key.split(':');
          const cp = CARDIO_PROTOCOLS.find((c) => c.id === proto);
          expect(inc(cp.label, s.label), `${s.label} ↔ ${cp.label}`).toBe(true);
          // 조합 제목에 장비 이름이 들어 있으면 실제 장비와 같아야 한다.
          ['rower', 'bike', 'ski'].filter((m) => p.title.includes(CARDIO_MACHINES[m].label)).forEach((m) => expect(m, `${p.id} 제목의 장비`).toBe(machine));
        }
        if (s.type === 'sprint') expect(s.label, p.id).toBe(SPRINT_TEST_TYPES[key].label);
        if (s.type === 'senior_test') expect(inc(SENIOR_TESTS[key].label, s.label), `${s.label} ↔ ${SENIOR_TESTS[key].label}`).toBe(true);
        if (s.type === 'paps_test' && s.keys) expect(inc(PAPS_TESTS[key].label, s.label), `${s.label} ↔ ${PAPS_TESTS[key].label}`).toBe(true);
        if (s.type === 'jump') {
          const base = key.split(':')[0];
          const meta = JUMP_SUBTYPES[base];
          // 표기가 조금 달라도(공백·괄호·어순) 같은 테스트를 가리키는지: 코드가 있거나 세 글자 이상 겹쳐야 한다.
          const norm = (x) => String(x).replace(/[()\s·]/g, '');
          const a = norm(s.label.replace(/\s*·\s*(왼발|오른발)\s*$/, '')); const b = norm(meta.label);
          const share = a.length < 3 ? b.includes(a) : [...Array(a.length - 2).keys()].some((i) => b.includes(a.slice(i, i + 3)));
          const ok = s.label.toUpperCase().includes(meta.code) || share;
          expect(ok, `${s.label} ↔ ${meta.label}`).toBe(true);
        }
      });
    });
  });
});

describe('심폐 화면 연결(소스 확인)', () => {
  const cardio = readFileSync('src/ai-measure/menus/CardioTestMeasure.jsx', 'utf8');
  const hub = readFileSync('src/ai-measure/AiMeasureHub.jsx', 'utf8');
  it('진행 화면 제목에 장비 이름을 함께 보인다', () => {
    expect(cardio).toMatch(/data-testid="cardio-run-title">\{`\$\{machineMeta\.label\} · \$\{protocol\?\.label/);
  });
  it('조합 띠는 준비 화면 안에서 선택한 장비 기준으로만 나온다', () => {
    expect(cardio).toMatch(/protocolStripFor && protocolStripFor\(machineId\)/);
    expect(hub).toMatch(/active\.id !== 'cardio' && active\.id !== 'cardio_field'/);
    expect(hub).toMatch(/initialMachineId: String\(protocolStart/);
  });
  it('시작 장비·테스트는 서로 맞을 때만 적용한다', () => {
    expect(cardio).toMatch(/getProtocol\(initialProtocolId\)\?\.machines\.includes\(initialMachineId\)/);
  });
});

describe('스프린트·시니어·PAPS — 이름의 숫자와 설정값이 같다', () => {
  it('스프린트: 이름의 거리 = 트랙 거리 = 마지막 구간 거리', () => {
    Object.entries(SPRINT_TEST_TYPES).forEach(([k, v]) => {
      const n = Number(/^(\d+)m/.exec(v.label)?.[1]);
      expect(n, k).toBe(v.trackDistanceM);
      expect(v.splitDistancesM[v.splitDistancesM.length - 1], k).toBe(v.trackDistanceM);
    });
  });
  it('시니어: 30초·5회·3m 가 이름·설명·설정에서 같다', () => {
    const txt = (t) => JSON.stringify(t);
    expect(SENIOR_TESTS.chair30.durationSec).toBe(30);
    expect(SENIOR_TESTS.chair30.label).toContain('30초');
    expect(SENIOR_TESTS.sts5.reps).toBe(5);
    expect(SENIOR_TESTS.sts5.label).toContain('5회');
    expect(SENIOR_TESTS.tug.distanceM).toBe(3);
    expect(txt(SENIOR_TESTS.tug)).toContain('3m');
    // 다른 테스트 설명에 엉뚱한 숫자가 섞이지 않았는지: 30초 의자 설명에 "5번"·"3m"가 없고, TUG 설명에 "30초"가 없다.
    expect(txt({ ...SENIOR_TESTS.chair30, label: '' })).not.toMatch(/5회 일어|3m/);
    expect(txt({ ...SENIOR_TESTS.tug, label: '' })).not.toMatch(/30초 동안/);
  });
  it('PAPS: 이름에 시간이 있으면 20초 설정과 같다', () => {
    expect(PAPS_TESTS.sidestep20.label).toContain('20초');
    expect(JSON.stringify(PAPS_TESTS.sidestep20)).not.toMatch(/(?<![0-9])(30|60)초/);
  });
});
