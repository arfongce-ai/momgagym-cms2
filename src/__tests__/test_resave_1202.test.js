import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildResavePatch, inputSignature } from '../ai-measure/core/resave.js';
import { ResaveBar } from '../ai-measure/menus/useResave.jsx';

const read = (p) => fs.readFileSync(p, 'utf8');

describe('측정 저장 뒤 수정 재저장 (2026-12-02)', () => {
  it('새 기록으로 교체: 새 값이 이기고, 사라진 옛 키는 null, 모미 메모는 보존', () => {
    const old = { kind: 'cardio_test', manual: { distanceM: null }, trainerNote: '', oldOnly: 1, momiNote: { t: 'x' } };
    const rec = { kind: 'cardio_test', manual: { distanceM: 2450 }, trainerNote: '컨디션 좋음' };
    const p = buildResavePatch(old, rec);
    expect(p.manual.distanceM).toBe(2450);
    expect(p.trainerNote).toBe('컨디션 좋음');
    expect(p.oldOnly).toBeNull();
    expect('momiNote' in p).toBe(false);
  });
  it('undefined 는 null 로 바꿔 Firestore 에 안전', () => {
    expect(buildResavePatch({}, { a: undefined, b: 1 })).toEqual({ a: null, b: 1 });
  });
  it('입력 서명은 값이 바뀌면 달라진다', () => {
    expect(inputSignature({ distance: '' })).not.toBe(inputSignature({ distance: '2450' }));
    expect(inputSignature({ distance: '2450' })).toBe(inputSignature({ distance: '2450' }));
  });
  it('수정 알림 바: 고쳤을 때만 버튼이 보인다', () => {
    const html = (resave) => renderToStaticMarkup(React.createElement(ResaveBar, { resave, onResave: () => {}, testId: 't' }));
    expect(html({ edited: false, state: { state: 'idle', error: '' } })).toBe('');
    const on = html({ edited: true, state: { state: 'idle', error: '' } });
    expect(on).toContain('수정한 내용 저장');
    expect(on).toContain('t-btn');
    expect(html({ edited: false, state: { state: 'done', error: '' } })).toContain('반영했습니다');
  });
  it('11·12번 심폐지구력·시니어·PAPS 화면이 같은 재저장 경로를 쓴다', () => {
    ['CardioTestMeasure', 'SeniorTestMeasure', 'PapsTestMeasure'].forEach((n) => {
      const s = read(`src/ai-measure/menus/${n}.jsx`);
      expect(s).toContain('onUpdate = null');
      expect(s).toContain('<ResaveBar');
      expect(s).toContain('resave.markSaved(session)');
      expect(s).toContain('makeRecord');
    });
  });
  it('허브가 onUpdate 를 넘기고 updateSession 으로 덮어쓴다', () => {
    const hub = read('src/ai-measure/AiMeasureHub.jsx');
    expect(hub).toContain('onUpdate={handleUpdate}');
    expect(hub).toContain('aiStore.updateSession(mid, sessionId, buildResavePatch(');
  });
  it('updateSession 은 분석이 바뀌면 통합 리포트 사본도 다시 쓴다', () => {
    const d = read('src/demoData.js');
    const i = d.indexOf('updateSession: async');
    expect(d.slice(i, i + 1800)).toContain('mirrorUnifiedReport');
  });
});
