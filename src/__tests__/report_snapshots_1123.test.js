import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCaptureTracker } from '../ai-measure/core/captureQuality';
import { resolveSnapshots } from '../components/report/QuickResultSheet.jsx';
import { sanitizeReportPayload } from '../ai-measure/core/unifiedReport';

const lms = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));

describe('측정 사진(썸네일) — 2026-11-23', () => {
  it('video 크기가 없으면(테스트·미준비) 사진 없이도 기록·요약은 정상', () => {
    let t = 0;
    const tr = createCaptureTracker(() => (t += 2500));
    tr.record(lms, { videoWidth: 0, videoHeight: 0 });
    expect(tr.snapshots()).toEqual([]);
    expect(tr.summary().frames).toBe(1);
  });
  it('resolveSnapshots는 data:image 만 통과시킨다(data 래퍼도 인식)', () => {
    const ok = { label: '시작', dataUrl: 'data:image/jpeg;base64,AAAA' };
    expect(resolveSnapshots({ snapshots: [ok, { dataUrl: 'http://x' }, null] })).toEqual([ok]);
    expect(resolveSnapshots({ data: { snapshots: [ok] } })).toEqual([ok]);
    expect(resolveSnapshots({})).toEqual([]);
  });
  it('저장 정리(sanitize) 후에도 snapshots 가 남는다', () => {
    const out = sanitizeReportPayload({ a: 1, videoBlob: new Blob(['x']), snapshots: [{ label: '시작', dataUrl: 'data:image/jpeg;base64,AAAA' }] });
    expect(out.snapshots).toHaveLength(1);
    expect(out.videoBlob).toBeUndefined();
  });
  it('Hub가 카메라 측정 저장에 snapshots 를 싣는다', () => {
    const src = readFileSync(join(process.cwd(), 'src/ai-measure/AiMeasureHub.jsx'), 'utf-8');
    expect(src).toContain('getCaptureSnapshots()');
    expect(src).toContain('enrichedData = { ...enrichedData, snapshots }');
  });
});

describe('시작 사진 선택(2026-12-03)', () => {
  const okLms = Array.from({ length: 33 }, (_, i) => ({ x: 0.5, y: 0.05 + (i / 32) * 0.9, visibility: 0.95 }));
  const partial = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));   // 전신이 아님(한 점에 몰림)
  it('전신이 잡히기 전의 사진은 버리고, 전신이 잡힌 첫 사진을 시작으로 쓴다', () => {
    const calls = [];
    const orig = globalThis.document;
    globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage: () => {}, translate() {}, rotate() {} }), toDataURL: () => `data:image/jpeg;base64,S${calls.push(1)}` }) };
    globalThis.window = globalThis.window || { localStorage: { getItem: () => null } };
    let t = 0;
    const tr = createCaptureTracker(() => (t += 2500));
    const vid = { videoWidth: 1080, videoHeight: 1440 };
    tr.record(partial, vid);          // 준비 장면(전신 아님)
    tr.record(partial, vid);
    tr.record(okLms, vid);            // 전신 인식
    tr.record(okLms, vid);
    tr.record(okLms, vid);
    const snaps = tr.snapshots();
    globalThis.document = orig;
    expect(snaps.length).toBe(2);
    expect(snaps[0].dataUrl).toBe('data:image/jpeg;base64,S3');   // 3번째가 첫 전신 사진
    expect(snaps[0].label).toBe('시작');
  });
  it('resetSnapshots 는 사진만 비운다', () => {
    const tr = createCaptureTracker(() => 1);
    tr.resetSnapshots();
    expect(tr.snapshots()).toEqual([]);
  });
});
