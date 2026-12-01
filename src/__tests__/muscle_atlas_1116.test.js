import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { ANIM_MUSCLES, muscleAnimSrc, MUSCLE_ATLAS, REGION_ATLAS, atlasForRegions, muscleImageSrc } from '../ai-measure/core/muscleAtlas';

describe('근육 도감', () => {
  it('58개 근육, 번호 1~58', () => {
    expect(MUSCLE_ATLAS).toHaveLength(58);
    expect(MUSCLE_ATLAS.map((m) => m.no)).toEqual(Array.from({ length: 58 }, (_, i) => i + 1));
  });
  it('모든 근육의 긴장·약화 그림 파일이 있다', () => {
    MUSCLE_ATLAS.forEach((m) => {
      ['tight', 'weak'].forEach((k) => {
        expect(fs.existsSync(`public${muscleImageSrc(m.no, k)}`)).toBe(true);
      });
    });
  });
  it('부위 연결은 도감에 있는 번호만 쓰고, 활성 부위가 없으면 비어 있다', () => {
    Object.values(REGION_ATLAS).forEach(({ tight, weak }) => [...tight, ...weak].forEach((n) => expect(MUSCLE_ATLAS.some((m) => m.no === n)).toBe(true)));
    expect(atlasForRegions([])).toEqual({ tight: [], weak: [] });
    const a = atlasForRegions(['shoulder_back']);
    expect(a.tight).toContain(12);
    expect(a.weak).toContain(5);
  });
  it('움직임 영상 파일이 있고, 없는 근육은 null', () => {
    ANIM_MUSCLES.forEach((n) => expect(fs.existsSync(`public${muscleAnimSrc(n)}`)).toBe(true));
    expect(muscleAnimSrc(1)).toBeNull();
  });
});

import fs from 'node:fs';
describe('근육 그림 파일(1201 추가분 포함)', () => {
  it('모든 번호의 빨강·파랑 webp가 public/muscles에 있다', () => {
    MUSCLE_ATLAS.forEach((m) => {
      expect(fs.existsSync(`public${muscleImageSrc(m.no, 'tight')}`)).toBe(true);
      expect(fs.existsSync(`public${muscleImageSrc(m.no, 'weak')}`)).toBe(true);
    });
  });
});

describe('하지 정렬 근육 연결(1201)', () => {
  it('foot_leg: 긴장=대퇴근막장근·종아리근(50), 약화=대둔근·뒤정강근(49)', () => {
    expect(REGION_ATLAS.foot_leg).toEqual({ tight: [21, 50], weak: [18, 49] });
  });
});

describe('목·어깨 근육 연결(1201)', () => {
  it('거북목: 긴장=상부승모근(56)·후두하근(54)·견갑거근·두판경판상근, 약화=심부경추 굴곡근(55)', () => {
    expect(REGION_ATLAS.head_neck).toEqual({ tight: [56, 54, 4, 41], weak: [55] });
  });
  it('어깨: 약화에 중부(57)·하부(58) 승모근', () => {
    expect(REGION_ATLAS.shoulder_back.weak).toEqual(expect.arrayContaining([57, 58]));
  });
});
