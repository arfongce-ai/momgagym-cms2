import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { atlasByItem } from '../ai-measure/core/muscleAtlas';
import { buildPostureSheetItems } from '../ai-measure/core/postureResultSheet';
import MuscleBodyMap from '../ai-measure/menus/MuscleBodyMap.jsx';

const it_ = (key, level, label = key) => ({ key, label, value: 10, unit: 'mm', level, side: null });

describe('근육 경향 해부도 상체·하체 (2026-12-09)', () => {
  it('항목마다 상체/하체가 붙는다', () => {
    const g = atlasByItem([it_('forward_head', 'risk'), it_('shoulder_height', 'caution'), it_('pelvis_height', 'caution'), it_('knee_plumb', 'caution'), it_('q_angle', 'risk')]);
    const body = Object.fromEntries(g.map((x) => [x.key, x.body]));
    expect(body).toEqual({ forward_head: 'upper', shoulder_height: 'upper', pelvis_height: 'lower', knee_plumb: 'lower', q_angle: 'lower' });
    const knee = g.find((x) => x.key === 'q_angle');
    expect(knee.tight.length).toBeGreaterThan(0);
    expect(knee.weak.length).toBeGreaterThan(0);
  });
  it('무릎 앞뒤 위치·무릎 휨은 이제 주의·위험 단계를 받는다', () => {
    const items = buildPostureSheetItems({ perViewAnalysis: {
      left: { sagittal: { anklePlumbKneeDeviationMm: 60 } },
      front: { frontal: { qAngleProxyDeg: 150 } },
    } });
    const by = Object.fromEntries(items.map((i) => [i.key, i]));
    expect(by.knee_plumb.level).toBe('risk');
    expect(by.knee_plumb.judged).toBe(true);
  });
  it('문제 있는 쪽만 그린다 — 상체만 문제면 하체 구역은 없다', () => {
    const upperOnly = renderToStaticMarkup(<MuscleBodyMap items={[it_('forward_head', 'caution', '거북목')]} />);
    expect(upperOnly).toContain('muscle-body-upper');
    expect(upperOnly).not.toContain('muscle-body-lower');
    const lowerOnly = renderToStaticMarkup(<MuscleBodyMap items={[it_('knee_plumb', 'caution', '무릎 앞뒤 위치')]} />);
    expect(lowerOnly).toContain('muscle-body-lower');
    expect(lowerOnly).not.toContain('muscle-body-upper');
  });
  it('상체·하체 모두 문제면 둘 다 나온다 / 문제 없으면 둘 다 없다', () => {
    const both = renderToStaticMarkup(<MuscleBodyMap items={[it_('forward_head', 'risk'), it_('q_angle', 'caution')]} />);
    expect(both).toContain('muscle-body-upper');
    expect(both).toContain('muscle-body-lower');
    const none = renderToStaticMarkup(<MuscleBodyMap items={[it_('forward_head', 'normal'), it_('knee_plumb', 'normal')]} />);
    expect(none).not.toContain('muscle-body-');
  });
});
