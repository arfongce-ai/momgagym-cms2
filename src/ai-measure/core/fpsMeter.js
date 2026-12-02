// ai-measure/core/fpsMeter.js
// 처리 프레임레이트 측정(최근 windowMs 안에 들어온 프레임 수 ÷ 구간 길이).
// 카메라가 60fps로 열렸어도 포즈 인식(MediaPipe)이 따라가지 못하면 실제 분석 프레임은 그보다 적다 —
// 속도(VBT)는 프레임 간격에 직접 의존하므로 "카메라 fps"와 "처리 fps"를 따로 보여 준다.

export function createFpsMeter({ windowMs = 1000 } = {}) {
  let stamps = [];
  return {
    tick(ts) {
      if (!Number.isFinite(ts)) return;
      stamps.push(ts);
      const cut = ts - windowMs;
      while (stamps.length && stamps[0] < cut) stamps.shift();
    },
    /** 최근 구간의 처리 fps(프레임 2개 미만이면 null). */
    fps() {
      if (stamps.length < 3) return null;
      const span = stamps[stamps.length - 1] - stamps[0];
      if (span <= 0) return null;
      return Math.round(((stamps.length - 1) / span) * 1000);
    },
    reset() { stamps = []; },
  };
}

/** 안내용 등급: 카메라/처리 fps 중 낮은 쪽 기준. */
export function fpsLevel(streamFps, procFps) {
  const vals = [streamFps, procFps].filter((v) => Number.isFinite(v) && v > 0);
  if (!vals.length) return 'unknown';
  const lo = Math.min(...vals);
  if (lo >= 50) return 'good';   // 60fps급
  if (lo >= 25) return 'warn';   // 30fps급 — 속도 참고값 정확도 낮음
  return 'bad';
}
