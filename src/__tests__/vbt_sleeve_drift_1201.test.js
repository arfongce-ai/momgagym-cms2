// [2026-12-01] 슬리브 색 추적이 천장 조명 등으로 흘러가면 궤적이 화면 밖으로 튀던 문제 — 더미 좌표만 사용
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createSleeveAnchor } from '../ai-measure/core/barTrail';

describe('createSleeveAnchor 드리프트 거부', () => {
  const wrist = (y) => ({ x: 0.5, y });
  it('정상 추적은 그대로 슬리브 점을 쓰고 오프셋을 학습', () => {
    const a = createSleeveAnchor();
    expect(a.resolve({ sleeve: { x: 0.13, y: 0.45 }, active: true, wrist: wrist(0.5) }).source).toBe('sleeve');
    const r = a.resolve({ sleeve: { x: 0.13, y: 0.40 }, active: true, wrist: wrist(0.45) });
    expect(r.source).toBe('sleeve');
    expect(r.rejected).toBeFalsy();
    expect(a.rejectedStreak()).toBe(0);
  });
  it('슬리브 점이 손목+오프셋에서 크게 벗어나면(천장 조명으로 이동) 손목 기준으로 대체', () => {
    const a = createSleeveAnchor();
    a.resolve({ sleeve: { x: 0.13, y: 0.45 }, active: true, wrist: wrist(0.5) });
    const r = a.resolve({ sleeve: { x: 0.6, y: 0.1 }, active: true, wrist: wrist(0.5) });
    expect(r.rejected).toBe(true);
    expect(r.source).toBe('wrist+offset');
    expect(r.x).toBeCloseTo(0.13, 2);
    expect(r.y).toBeCloseTo(0.45, 2);
    expect(a.rejectedStreak()).toBe(1);
    a.clearStreak();
    expect(a.rejectedStreak()).toBe(0);
  });
  it('오프셋이 없으면(첫 프레임) 거부하지 않는다', () => {
    const a = createSleeveAnchor();
    expect(a.resolve({ sleeve: { x: 0.3, y: 0.2 }, active: true, wrist: null }).source).toBe('sleeve');
  });
});

describe('VbtMeasure 드리프트 방지(2026-12-02 밤: 색 추적 → 원판 원형 추적)', () => {
  const src = readFileSync('src/ai-measure/menus/VbtMeasure.jsx', 'utf8');
  it('색 추적(조명으로 흐르던 방식) 대신 원판 추적을 쓴다 — 다른 원으로 옮겨붙는 것은 plateTracker 의 반지름·밝기 지문 검사가 막는다', () => {
    expect(src).not.toContain('cap.update(');
    expect(src).toContain('tr.update(gf.gray, gf.w, gf.h, ts, plateHintFromPose(rawLms, gf.w, gf.h))');
  });
});
