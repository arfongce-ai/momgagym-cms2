// [2026-12-02] 여러 명이 잡히면 맨 앞(가장 크게 보이는) 1명을 우선 측정
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { personSize, createFrontPersonPicker, FRONT_PERSON_MAX_POSES } from '../ai-measure/core/frontPerson';

// 중심(cx,cy), 높이 h 인 사람(33점, 머리~발목 박스)
function person(cx, cy, h) {
  return Array.from({ length: 33 }, (_, i) => ({ x: cx + ((i % 3) - 1) * h * 0.12, y: cy - h / 2 + (i / 32) * h, z: 0, visibility: 1 }));
}

describe('맨 앞 1명 우선', () => {
  it('더 크게 보이는(가까운) 사람을 고른다', () => {
    const far = person(0.3, 0.5, 0.4), near = person(0.7, 0.55, 0.8);
    const pk = createFrontPersonPicker();
    expect(pk.pick([far, near])).toBe(near);
    expect(pk.pick([near, far])).toBe(near);
  });
  it('한 명이면 그대로', () => {
    const a = person(0.5, 0.5, 0.6);
    expect(createFrontPersonPicker().pick([a])).toBe(a);
    expect(createFrontPersonPicker().pick([])).toBeNull();
  });
  it('이미 고른 사람은 비슷한 크기의 다른 사람 때문에 바뀌지 않는다(sticky)', () => {
    const me = person(0.5, 0.5, 0.7), other = person(0.2, 0.5, 0.7);
    const pk = createFrontPersonPicker();
    expect(pk.pick([me, other])).toBe(me);
    const other2 = person(0.2, 0.5, 0.78);     // 약간 더 커도(1.3배 미만) 유지
    const me2 = person(0.51, 0.5, 0.7);
    expect(pk.pick([other2, me2])).toBe(me2);
  });
  it('훨씬 앞으로 다가온(1.3배 초과) 사람이 있으면 그 사람으로 전환', () => {
    const me = person(0.5, 0.5, 0.5), other = person(0.2, 0.5, 0.5);
    const pk = createFrontPersonPicker();
    pk.pick([me, other]);
    const big = person(0.2, 0.55, 0.9);
    expect(pk.pick([person(0.5, 0.5, 0.5), big])).toBe(big);
  });
  it('관절이 거의 안 보이는 후보는 크기 0', () => {
    expect(personSize(person(0.5, 0.5, 0.5).map((p) => ({ ...p, visibility: 0.1 })))).toBe(0);
  });
  it('세 엔진 모두 여러 명 검출 + 맨 앞 선택 적용', () => {
    for (const f of ['poseBackend.js', 'poseImageBackend.js', 'usePoseEngine.js']) {
      const s = fs.readFileSync(new URL(`../ai-measure/core/${f}`, import.meta.url), 'utf8');
      expect(s).toMatch(/FRONT_PERSON_MAX_POSES/);
      expect(s).toMatch(/createFrontPersonPicker/);
    }
    expect(FRONT_PERSON_MAX_POSES).toBeGreaterThan(1);
  });
});
