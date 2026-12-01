import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { GAIT_SPEED_BOOK, GAIT_SPEED_BY_AGE, GAIT_SPEED_BY_PACE } from '../ai-measure/core/gaitTextbookRef.js';

describe('운동의 정석 보행분석 - 보행 속도 단원 (책 표기 그대로)', () => {
  it('성별·나이 표: 7개 연령대, 남녀 모두 값과 95% 범위가 평균을 감싼다', () => {
    expect(GAIT_SPEED_BY_AGE.rows).toHaveLength(7);
    GAIT_SPEED_BY_AGE.rows.forEach((r) => {
      [r.m, r.w].forEach((g) => {
        expect(g.ci[0]).toBeLessThanOrEqual(g.cms);
        expect(g.ci[1]).toBeGreaterThanOrEqual(g.cms);
        expect(g.kmhCi[0]).toBeLessThanOrEqual(g.kmh);
        expect(g.kmhCi[1]).toBeGreaterThanOrEqual(g.kmh);
      });
    });
  });
  it('cm/s → km/h 환산이 책 표 2와 0.1 이내로 맞는다', () => {
    GAIT_SPEED_BY_AGE.rows.forEach((r) => {
      [r.m, r.w].forEach((g) => expect(Math.abs(g.cms * 0.036 - g.kmh)).toBeLessThanOrEqual(0.1));
    });
  });
  it('대표 값: 남 20대 135.8, 여 80대 94.3, 남 80대 3.5km/h', () => {
    expect(GAIT_SPEED_BY_AGE.rows[0].m.cms).toBe(135.8);
    expect(GAIT_SPEED_BY_AGE.rows[6].w.cms).toBe(94.3);
    expect(GAIT_SPEED_BY_AGE.rows[6].m.kmh).toBe(3.5);
  });
  it('강도별 표: 5개 페이스, 편한 4.72km/h(13609명)·케이던스 116.65', () => {
    expect(GAIT_SPEED_BY_PACE.paces).toHaveLength(5);
    const usual = GAIT_SPEED_BY_PACE.paces.find((p) => p.pace.startsWith('편한'));
    expect(usual).toMatchObject({ kmh: '4.72 ± 0.07', n: 13609, cadence: '116.65 ± 0.87' });
    expect(GAIT_SPEED_BY_PACE.sex).toHaveLength(4);
  });
  it('공식·설명이 있고, 카드는 판정 기준이 아니라고 밝히며 AI 표현이 없다', () => {
    expect(GAIT_SPEED_BOOK.formula).toContain('케이던스');
    expect(GAIT_SPEED_BOOK.notes[1]).toContain('stride length');
    const card = fs.readFileSync('src/ai-measure/menus/GaitPhaseGuideCard.jsx', 'utf8');
    expect(card).toContain('data-testid="gait-speed-book"');
    expect(card).toContain('개인 판정 기준이 아닙니다');
    const text = JSON.stringify([GAIT_SPEED_BOOK, GAIT_SPEED_BY_AGE, GAIT_SPEED_BY_PACE]);
    expect(/\bAI\b|인공지능/.test(text)).toBe(false);
  });
});
