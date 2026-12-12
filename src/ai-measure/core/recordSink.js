// ai-measure/core/recordSink.js
// ════════════════════════════════════════════════════════════════════════
//  녹화 영상 저장 — 트레이너 폰에 "몸가짐ai" 식별 파일명으로 저장.
//   · 측정 데이터(JSON)는 Firestore 에, 녹화 영상은 폰에 분리 저장하는 정책.
//   · Web Share(navigator.share) 가 가능하면 갤러리/파일앱 저장 시트를 띄우고,
//     아니면 a[download] 로 직접 내려받는다(RecordMeasure 패턴 표준화).
//   · 파일명은 사람이 폴더에서 모아 보기 쉽게 '몸가짐_AI' 접두 + 종목 + 회원 + 날짜.
//     (실제 OS 폴더 생성은 브라우저 권한 밖이라, 식별 가능한 접두로 '몸가짐 AI'
//      묶음을 만든다. 저장 위치는 사용자가 공유 시트에서 폴더를 고른다.)
// ════════════════════════════════════════════════════════════════════════

import { measureVideoFileName } from './videoNaming';

/** 파일명에 못 쓰는 문자를 안전치환. */
function safeSeg(s) {
  return String(s ?? '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '') || 'na';
}

/** YYYYMMDD (로컬). */
function ymd(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/** HHMMSS (로컬) — 같은 날 여러 측정 파일이 안 겹치게. */
function hms(date = new Date()) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}${m}${s}`;
}

/** blob MIME → 확장자. */
export function extForBlob(blob) {
  const t = (blob?.type || '').toLowerCase();
  if (t.includes('mp4')) return 'mp4';
  if (t.includes('webm')) return 'webm';
  return 'webm';
}

/**
 * 측정 영상 표준 파일명 생성.
 *  예) 몸가짐_AI_벤치프레스_홍길동_20260630_142035.webm
 * @param {{ measure?:string, member?:object, ext?:string, at?:Date }} opts
 */
export function buildVideoFileName({ measure, member, ext = 'webm', at = new Date() } = {}) {
  const who = safeSeg(member?.name || (member?.isVirtual ? '미등록회원' : 'guest'));
  const what = safeSeg(measure || 'measure');
  return `몸가짐_AI_${what}_${who}_${ymd(at)}_${hms(at)}.${ext}`;
}

/**
 * 녹화 영상을 트레이너 폰에 저장.
 *  - Web Share(파일 공유) 지원 시: 공유 시트 → 갤러리/파일앱/드라이브 등에 저장.
 *  - 미지원/취소 시: a[download] 로 직접 다운로드(폴백).
 * @param {Blob} blob
 * @param {{ video?:object }} meta  video = videoNaming 이름표(ctx). [2026-12-11] 파일명은 YYMMDD-HHmm-번호-측정명-세부N
 * @returns {Promise<{ saved:boolean, method:'share'|'download'|'none', fileName:string }>}
 */
export async function saveVideoToPhone(blob, meta = {}) {
  if (!blob) return { saved: false, method: 'none', fileName: '' };
  const fileName = measureVideoFileName(blob, meta.video || {});

  // 1) Web Share(파일) — 모바일에서 갤러리/파일앱으로 저장하기 가장 자연스러움.
  try {
    if (typeof navigator !== 'undefined' && navigator.canShare) {
      const file = new File([blob], fileName, { type: blob.type || 'video/webm' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName });
        return { saved: true, method: 'share', fileName };
      }
    }
  } catch (e) {
    // 사용자가 공유 시트를 닫은 경우(AbortError)는 폴백하지 않고 종료.
    if (e?.name === 'AbortError') return { saved: false, method: 'share', fileName };
    // 그 외 오류는 다운로드 폴백으로 진행.
  }

  // 2) 다운로드 폴백.
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 잠시 후 URL 해제(다운로드 시작 시간 확보).
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { saved: true, method: 'download', fileName };
  } catch (e) {
    return { saved: false, method: 'none', fileName };
  }
}

/**
 * 지원되는 녹화 MIME 우선순위에서 첫 지원값 반환(없으면 '').
 * [2026-08-03 수정] 예전엔 'video/mp4'를 코덱 없이 그냥 물어봤는데, 크로미움
 * 계열(키오스크 Chrome 포함)에서는 이 "맨 mp4" 문자열이 실제로 mp4 인코더가
 * 있어도 isTypeSupported에서 false로 나오는 경우가 흔하다 — 그 결과 항상
 * webm으로 폴백돼왔다. 카카오톡 등 외부 앱에 공유했을 때 영상이 안 열리거나
 * 전송 오류가 나는 원인이 이거였다: 코드는 mp4를 우선한다고 적혀 있는데 실제
 * 녹화는 계속 webm으로 되고 있었던 것. 코덱까지 명시한 문자열을 먼저 물어보면
 * 실제로 mp4 인코더가 있는 브라우저에서는 이제 정확히 잡힌다(RecordMeasure.jsx가
 * 이미 이렇게 하고 있었고 — 이번에 그 방식을 여기 공용 함수로 통일했다).
 */
export function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return '';
  const order = [
    'video/mp4;codecs=h264,aac',
    'video/mp4;codecs=avc1.64003E,mp4a.40.2', // Safari가 스스로 보고하는 정확한 코덱 문자열
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2', // H.264 베이스라인 — 위 두 개가 안 먹는 엔진 대비
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  return order.find(m => MediaRecorder.isTypeSupported(m)) || '';
}

// ── [2026-12-11] AI분석 3~8번(ROM·보행러닝·스프린터·점프·멀리뛰기·바벨) 실시간 녹화 60fps 고정 ──
// 합성 캔버스(captureStream)와 카메라 요청을 모두 60fps 로 맞춘다. 카메라가 60fps 를 못 내는 기기는
// cameraSelect 의 단계 폴백(60→30)대로 열리며, 녹화 파일은 그래도 60fps 트랙으로 만들어진다.
export const MEASURE_RECORD_FPS = 60;

/**
 * [2026-12-12] 녹화 중 포즈 인식 사이에 두는 최소 휴식(ms). 인식 1회가 메인 스레드를 100~250ms 통째로 쓰는 동안
 * 녹화 합성 캔버스(rAF)가 그려지지 못해, 60fps 로 맞춰 두어도 파일은 인식 fps(약 7.6fps, 프레임 간격 중앙값 138ms)로 저장됐다.
 * 인식 사이에 이만큼 쉬면 그 틈에 합성이 카메라 프레임마다 그려진다. 인식 fps 는 조금 줄어드는 대신 녹화가 훨씬 부드러워진다.
 */
export const RECORD_POSE_GAP_MS = 50;

/**
 * 60fps 프레임 게이트. 120Hz 화면(갤럭시 S23 등)에서 rAF 가 초당 120번 돌아도
 * 합성은 60번만 그리게 한다(포즈 인식·원판 추적이 밀리지 않게). 60Hz 화면의
 * 프레임 간격 흔들림(15~17ms)에 30fps 로 떨어지지 않도록 문턱값은 0.75 프레임.
 * @returns {(now:number)=>boolean} true 면 이번 프레임을 그린다
 */
export function createFrameGate(fps = MEASURE_RECORD_FPS) {
  const minGap = (1000 / fps) * 0.75;
  let last = -Infinity;
  return (now) => {
    if (now - last < minGap) return false;
    last = now;
    return true;
  };
}

/**
 * 60fps 녹화용 비트레이트. 기본값(약 2.5Mbps)은 60fps 에서 움직임이 뭉개지므로
 * 해상도×60fps 기준으로 올리되, 측정 영상 공유(카카오톡) 용량을 고려해 상한을 둔다.
 */
export function measureRecordBitrate(width, height, fps = MEASURE_RECORD_FPS) {
  const w = Number(width) || 1280;
  const h = Number(height) || 720;
  const bps = Math.round(w * h * fps * 0.07);
  return Math.max(4_000_000, Math.min(12_000_000, bps));
}

/** MediaRecorder 옵션(mimeType + 60fps 비트레이트). */
export function measureRecorderOptions(mime, width, height) {
  const opts = { videoBitsPerSecond: measureRecordBitrate(width, height) };
  if (mime) opts.mimeType = mime;
  return opts;
}
