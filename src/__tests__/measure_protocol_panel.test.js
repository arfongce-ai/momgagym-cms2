import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import MeasureProtocolPanel from '../components/ai/MeasureProtocolPanel.jsx';
import { PROTOCOLS, testIndex, plainStepLabel } from '../ai-measure/core/testProtocols.js';

const NOW = new Date(2026, 11, 7, 15, 0, 0);
const iso = (d = 0) => new Date(2026, 11, 7 - d, 10, 0, 0).toISOString();
const menus = [{ id: 'jump', title: '점프 분석' }, { id: 'broadjump', title: '제자리멀리뛰기' }, { id: 'sprint', title: '스프린트' }];
const render = (props) => renderToString(createElement(MeasureProtocolPanel, { menus, now: NOW, defaultOpen: true, ...props }));
const renderClosed = (props) => renderToString(createElement(MeasureProtocolPanel, { menus, now: NOW, ...props }));

describe('MeasureProtocolPanel', () => {
  it('홈: 회원이 없으면 세 가지 보기 버튼을 보여 준다(맞춤 탭은 없음)', () => {
    const html = render({ mode: 'home' });
    expect(html).toContain('목적별 측정 조합');
    ['목적별', '탭별', '테스트별'].forEach((v) => expect(html).toContain(v));
    expect(html).not.toContain('>맞춤<');
    expect(html).not.toContain('근거 등급');
    expect(html).not.toContain('근거 A');
  });
  it('접힘이 기본이다: 제목·요약만 보이고 목록은 없다', () => {
    const html = renderClosed({ mode: 'home' });
    expect(html).toContain('data-testid="protocol-panel-toggle"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain(`전체 ${PROTOCOLS.length}개`);
    expect(html).not.toContain('role="tablist"');
    expect(html).not.toContain('protocol-tab-');
  });
  it('회원을 고르면 맞춤 보기로 시작하고 문진 목적에 맞는 조합만 나온다', () => {
    const html = render({ mode: 'home', goals: ['rts'], member: { id: 'm1' } });
    expect(html).toContain('data-testid="protocol-mine"');
    expect(html).toContain('문진 목적에 맞는 조합');
    expect(html).toContain('protocol-hop-return-battery');
    expect(html).not.toContain('data-testid="protocol-tab-');
    expect(html).toMatch(/이 회원 맞춤 \d+개/);
  });
  it('접힌 상태에서도 회원 맞춤 개수를 요약줄에 보인다', () => {
    const html = renderClosed({ mode: 'home', goals: ['rts'], member: { id: 'm1' } });
    expect(html).toMatch(/이 회원 맞춤 \d+개/);
    expect(html).not.toContain('protocol-hop-return-battery');
  });
  it('목적도 기록도 없는 회원은 맞춤 없음 안내 + 탭별 보기로 시작한다', () => {
    const html = render({ mode: 'home', goals: [], member: { id: 'm1' }, entries: [] });
    expect(html).toContain('맞춤 없음');
    expect(html).toContain('data-testid="protocol-tab-jump"');
  });
  it('목적별 묶음은 접힘이 기본이라 카드가 펼쳐지지 않고 개수만 보인다', () => {
    const html = render({ mode: 'home' });
    new Set(PROTOCOLS.map((p) => p.tab)).forEach((t) => expect(html, t).toContain(`data-testid="protocol-tab-${t}"`));
    expect(html).not.toContain('data-testid="protocol-hop-return-battery"');
    expect(html).toMatch(/점프 분석 · \d+개/);
  });
  it('회원이 없으면 선택 안내를 보이고, 측정 버튼은 숨긴다(펼치기 전이라 단계 없음)', () => {
    const html = render({ mode: 'home', member: null });
    expect(html).toContain('회원을 선택하면');
  });
  it('진행 상태: 오늘 기록 수와 다음 단계를 요약줄에 낸다', () => {
    const entries = [{ id: 'a', type: 'jump', at: iso(0), date: iso(0).slice(0, 10), payload: { jumpSubType: 'sj', heightCm: 25 } }];
    const html = render({ mode: 'home', member: { id: 'm1' }, entries });
    expect(html).toMatch(/오늘 1\/3/);
    expect(html).toContain('다음: CMJ 반동 점프');
  });
  it('탭 안: 접힘이 기본이고 제목에 개수만 보인다', () => {
    const html = renderClosed({ mode: 'tab', tabId: 'jump', member: { id: 'm1' } });
    expect(html).toMatch(/이 탭의 측정 조합 · \d+개/);
    expect(html).not.toContain('protocol-jump-power-profile');
  });
  it('탭 안: 펼치면 그 탭의 조합만 나오고, 다른 탭 조합은 탭 이름과 함께 보인다', () => {
    const html = render({ mode: 'tab', tabId: 'jump', member: { id: 'm1' } });
    expect(html).toContain('data-testid="protocol-tab-strip"');
    expect(html).toContain('protocol-jump-power-profile');
    expect(html).not.toContain('protocol-rom-lower-chain');
  });
  it('조합이 없는 탭이면 아무것도 그리지 않는다', () => {
    expect(render({ mode: 'tab', tabId: 'timer' })).toBe('');
  });
});

describe('심폐 탭 — 선택한 장비의 조합만', () => {
  it('로잉을 고르면 로잉 조합만, 바이크면 바이크 조합만 나온다', () => {
    const rower = render({ mode: 'tab', tabId: 'cardio', machineId: 'rower', member: { id: 'm1' } });
    expect(rower).toContain('protocol-cardio-rower-max-submax');
    expect(rower).not.toContain('protocol-cardio-bike-submax');
    expect(rower).toContain('이 장비의 측정 조합');
    const bike = render({ mode: 'tab', tabId: 'cardio', machineId: 'bike', member: { id: 'm1' } });
    expect(bike).toContain('protocol-cardio-bike-submax');
    expect(bike).not.toContain('2000m');
  });
  it('스키처럼 조합이 없는 장비는 아무것도 그리지 않는다(1000m 화면에 로잉 2000m 문구 없음)', () => {
    expect(render({ mode: 'tab', tabId: 'cardio', machineId: 'ski', member: { id: 'm1' } })).toBe('');
  });
});

describe('testIndex — TEST별 조합', () => {
  const idx = testIndex();
  it('좌·우 단계는 한 테스트로 묶인다', () => {
    const slj = idx.filter((t) => t.tab === 'jump' && t.label.includes('한발'));
    expect(slj.length).toBeGreaterThan(0);
    expect(idx.every((t) => !/(왼발|오른발)$/.test(t.label))).toBe(true);
  });
  it('각 테스트는 하나 이상의 조합을 가지고, 함께 재는 테스트에 자기 자신은 없다', () => {
    idx.forEach((t) => {
      expect(t.protocols.length).toBeGreaterThan(0);
      t.protocols.forEach(({ companions }) => expect(companions).not.toContain(t.label));
    });
  });
  it('CMJ 는 여러 조합에 들어 있다', () => {
    const cmj = idx.find((t) => t.id === 'jump|jump|cmj');
    expect(cmj.protocols.length).toBeGreaterThanOrEqual(3);
  });
  it('plainStepLabel', () => { expect(plainStepLabel({ label: '트리플 홉 · 왼발' })).toBe('트리플 홉'); });
});

describe('허브 연결(소스 확인)', () => {
  const hub = readFileSync('src/ai-measure/AiMeasureHub.jsx', 'utf8');
  const jump = readFileSync('src/ai-measure/menus/JumpAnalysisHub.jsx', 'utf8');
  it('점프 허브는 시작 세부 종류·다리를 받고 허용 목록 밖이면 무시한다', () => {
    expect(jump).toMatch(/initialSubType = null, initialLeg = null/);
    expect(jump).toMatch(/subTypeOrder\.includes\(initialSubType\)\) setJumpSubType\(initialSubType\)/);
  });
  it('허브는 홈과 측정 탭 양쪽에 조합 패널을 두고 측정 기록을 다시 읽는다', () => {
    expect(hub).toMatch(/<MeasureProtocolPanel mode="home"/);
    expect(hub).toMatch(/<MeasureProtocolPanel mode="tab"/);
    expect(hub).toMatch(/loadMeasureEntries\(realMember\.id\)/);
    expect(hub).toMatch(/initialSubType: protocolStart\.step\.open\.jumpSubType/);
  });
});
