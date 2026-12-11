// ai-measure/core/reportShare.js
// ════════════════════════════════════════════════════════════════════════
//  리포트(JPG) + 영상(비디오 파일)을 함께 저장/공유하는 공용 유틸.
//  · html2canvas 를 CDN 에서 1회 로드해 리포트 DOM 을 JPG 로 캡처.
//  · Web Share API 로 [리포트 JPG + 영상] 을 한 번에 공유(모바일).
//  · Web Share 미지원/실패 시 각각 다운로드로 폴백.
//  영상은 용량이 커 Firestore 에 올리지 않으므로, 이 공유가 영상 전달 경로다.
// ════════════════════════════════════════════════════════════════════════

// ── 카카오톡 공유 ────────────────────────────────────────────────────────
//  측정 결과의 핵심 요약(상위 3건 + 종합점수)만 Kakao Feed 템플릿으로 공유.
//  · JS 키는 빌드 환경변수 VITE_KAKAO_JS_KEY 에서 주입(없으면 안내만 반환).
//  · SDK 는 index.html 에서 defer 로 로드 → window.Kakao 준비를 잠시 기다린다.
//  · 실패 시 throw 하지 않고 { ok:false, msg } 를 돌려 UI 가 친절히 안내하게 한다.
import { shareSummaryToKakao } from './unifiedReport';
import { measureVideoFileName } from './videoNaming';

const KAKAO_JS_KEY = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_KAKAO_JS_KEY) || '';

async function waitForKakao(timeoutMs = 3000) {
  if (typeof window === 'undefined') return null;
  if (window.Kakao) return window.Kakao;
  const start = Date.now();
  return new Promise((resolve) => {
    const tick = () => {
      if (window.Kakao) return resolve(window.Kakao);
      if (Date.now() - start >= timeoutMs) return resolve(null);
      setTimeout(tick, 100);
    };
    tick();
  });
}

/**
 * 측정 요약을 카카오톡으로 공유.
 * @param {object} summaryInput  통합 summary 또는 리포트(빌더가 요약 추출)
 * @param {object} opts          { webUrl, memberName, title, buttonTitle, imageUrl }
 * @returns {Promise<{ok, msg}>}  실패해도 throw 하지 않음
 */
export async function shareMeasurementSummaryToKakao(summaryInput, opts = {}) {
  if (!KAKAO_JS_KEY) {
    return { ok: false, msg: '카카오 공유 키가 설정되지 않았습니다. 관리자에게 문의하세요.' };
  }
  const Kakao = await waitForKakao();
  if (!Kakao) {
    return { ok: false, msg: '카카오 SDK를 불러오지 못했습니다. 네트워크를 확인하세요.' };
  }
  try {
    await shareSummaryToKakao(summaryInput, {
      ...opts,
      Kakao,
      javascriptKey: KAKAO_JS_KEY,
      webUrl: opts.webUrl || (typeof window !== 'undefined' ? window.location.href : ''),
    });
    return { ok: true, msg: '카카오톡 공유 창을 열었습니다.' };
  } catch (e) {
    return { ok: false, msg: `카카오 공유 실패: ${e?.message || '알 수 없는 오류'}` };
  }
}

// data:URL(예: canvas.toDataURL) → File. 자세 측정 면별 스냅샷 저장용.
export function dataUrlToFile(dataUrl, filename) {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    throw new Error('잘못된 이미지 데이터');
  }
  const [head, body] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+)/.exec(head);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(body);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
}

let _h2cPromise = null;
export async function loadHtml2Canvas() {
  if (typeof window === 'undefined') throw new Error('no window');
  if (window.html2canvas) return window.html2canvas;
  if (_h2cPromise) return _h2cPromise;
  _h2cPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    s.onload = () => resolve(window.html2canvas);
    s.onerror = () => reject(new Error('html2canvas 로드 실패'));
    document.head.appendChild(s);
  });
  return _h2cPromise;
}

// [2026-12-01] 접힌 <details> 안쪽을 캡처 복제본에서 숨긴다.
//  html2canvas 는 접힌 details 의 내용을 숨기지 않고 그려서 다른 카드 위에 글자가 겹쳤다(저장할 때만 발생).
//  화면의 실제 DOM 은 건드리지 않고, 복제본에서만 summary 외 자식을 display:none 으로 둔다.
export function hideClosedDetails(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let n = 0;
  root.querySelectorAll('details:not([open])').forEach((d) => {
    Array.from(d.children).forEach((c) => {
      if (c.tagName !== 'SUMMARY') { c.style.display = 'none'; n += 1; }
    });
  });
  return n;
}

// DOM 노드 → JPG File. 실패 시 throw.
// width 를 주면 html2canvas의 windowWidth로 넘겨, 실제 폰 화면 너비가 좁아도
// max-width(A4 794px 등) CSS가 캡처 시점엔 그 너비 기준으로 적용되게 한다.
// (안 주면 지금 화면에 실제로 렌더링된 좁은 폭 그대로 캡처돼 세로로 길쭉하게 나온다.)
export async function captureNodeToJpgFile(node, filename, { scale = 2, bg = '#0f172a', width } = {}) {
  const html2canvas = await loadHtml2Canvas();
  const opts = { backgroundColor: bg, scale, useCORS: true, logging: false };
  if (width) opts.windowWidth = width;
  opts.onclone = (doc, el) => hideClosedDetails(el);
  const canvas = await html2canvas(node, opts);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
  if (!blob) throw new Error('이미지 변환 실패');
  return new File([blob], filename, { type: 'image/jpeg' });
}

// [A4 JPG 2026-11-13] 리포트 노드를 '정확한 A4 비율(210×297)' JPG 로 만든다 — 저장·전송·프린트 모두 같은 파일.
//  · 내용이 A4 한 장보다 짧으면 배경색으로 채워 한 장으로 만든다.
//  · 한 장보다 아주 조금(6% 이내) 길면 한 장에 맞게 줄인다.
//  · 그보다 길면 A4 높이 단위로 나눠 여러 장(매수 제한 없음)으로 만든다.
export const A4_RATIO = 297 / 210;

export function planA4Pages(widthPx, heightPx) {
  const pageH = Math.round(widthPx * A4_RATIO);
  if (heightPx <= pageH) return { pageH, mode: 'pad', pages: 1 };
  if (heightPx <= pageH * 1.06) return { pageH, mode: 'fit', pages: 1 };
  return { pageH, mode: 'slice', pages: Math.ceil(heightPx / pageH) };
}

function resolveNodeBg(node, fallback) {
  try {
    const c = getComputedStyle(node).backgroundColor;
    if (c && c !== 'transparent' && !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(c)) return c;
  } catch (e) { /* 무시 */ }
  return fallback;
}

// ── A4 캡처 보조 순수 함수들 ─────────────────────────────────────────────
// CSS 색상 문자열이 밝은 색인지(리포트 배경이 라이트 테마인지) 판단한다.
export function isLightColor(css) {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(String(css || ''));
  let r; let g; let b;
  if (m) { r = +m[1]; g = +m[2]; b = +m[3]; } else {
    const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(css || '').trim());
    if (!h) return true;
    const x = h[1].length === 3 ? h[1].split('').map((c) => c + c).join('') : h[1];
    r = parseInt(x.slice(0, 2), 16); g = parseInt(x.slice(2, 4), 16); b = parseInt(x.slice(4, 6), 16);
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

// 자를 수 있는 위치(안전한 빈틈) 계산.
//  obstacles = 글자·카드·이미지처럼 가운데를 자르면 안 되는 덩어리의 [{top, bottom}].
//  덩어리의 위/아래 경계 중, 어떤 덩어리 '안쪽'에도 들어가지 않는 위치만 돌려준다.
export function computeSafeBreaks(obstacles, tol = 2) {
  const boxes = (obstacles || []).filter((o) => o && o.bottom - o.top > 0);
  const cand = new Set();
  boxes.forEach((o) => { cand.add(Math.round(o.top)); cand.add(Math.round(o.bottom)); });
  const sorted = boxes.slice().sort((x, y) => x.top - y.top);
  return Array.from(cand).filter((y) => y > 0
    && !sorted.some((o) => o.top + tol < y && y < o.bottom - tol)).sort((x, y) => x - y);
}

// [2026-12-08] 한 장(pageH)을 넘기면 '필요한 장수'를 먼저 정하고, 장마다 고르게 나눈다.
//  · 안전한 빈틈(breaks) 중 '이상적인 균등 위치'에 가장 가까운 곳에서 자른다(카드 중간 절단 방지).
//  · 마지막 장에 푸터/꼬리만 덩그러니 남는 일을 막는다(장별 분량이 비슷해진다).
//  · 안전한 빈틈이 없을 때만 균등 위치에서 그대로 자른다.
export function planCutPoints(totalH, pageH, breaks = []) {
  const cuts = [0];
  const n = Math.max(1, Math.ceil(totalH / (pageH * 1.04)));
  let start = 0;
  for (let p = 1; p < n; p += 1) {
    const pagesLeft = n - p + 1;
    const ideal = start + (totalH - start) / pagesLeft;
    const hi = start + pageH;
    const lo = Math.min(hi, Math.max(start + pageH * 0.3, totalH - (pagesLeft - 1) * pageH * 1.04));
    let cut = null;
    let best = Infinity;
    for (let i = 0; i < breaks.length; i += 1) {
      const b = breaks[i];
      if (b > start && b >= lo && b <= hi && Math.abs(b - ideal) < best) { best = Math.abs(b - ideal); cut = b; }
    }
    if (cut == null) cut = Math.min(hi, Math.max(lo, ideal));
    cuts.push(Math.round(cut));
    start = cut;
  }
  cuts.push(Math.round(totalH));
  return cuts;
}

const A4_FOOTER_CSS_H = 64; // 매 장 맨 아래 로고 띠 높이(css px)

function brandBase() {
  try { return (import.meta.env && import.meta.env.BASE_URL) || '/'; } catch (e) { return '/'; }
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// 화면용 조작 UI(버튼·입력창·접힌 영역)를 캡처 복제본에서 제거한다 — 리포트 이미지에 찍히면 안 되는 것들.
//  · 빈 입력창은 그 칸(제목만 있는 카드)째 숨기고, 내용이 있으면 입력창은 남긴다.
//  · 접힌 <details> 는 제목줄까지 통째로 숨긴다(펼쳐진 것만 캡처).
function stripInteractiveUi(root) {
  const hide = (el) => { if (el && el.style) el.style.display = 'none'; };
  root.querySelectorAll('[data-no-capture]').forEach(hide);
  root.querySelectorAll('details:not([open])').forEach(hide);
  root.querySelectorAll('textarea,input,select').forEach((el) => {
    if (el.tagName === 'TEXTAREA' && String(el.value || '').trim()) return;
    if (el.tagName === 'INPUT' && el.type !== 'range' && String(el.value || '').trim() && el.type !== 'checkbox') return;
    let target = el;
    let up = el.parentElement;
    for (let i = 0; i < 6 && up && up !== root; i += 1) {
      const txt = String(up.textContent || '').replace(/\s+/g, '');
      if (txt.length > 60) break;
      target = up;
      up = up.parentElement;
    }
    hide(target);
  });
  root.querySelectorAll('button:not([data-capture-keep])').forEach(hide);
}

// 복제본(clone)을 항상 같은 폭(A4 794px)으로 고정하고, 자르기 좋은 위치·높이를 모아 layout 에 담는다.
//  · 기기(폰/PC) 화면 폭과 상관없이 같은 레이아웃·같은 해상도로 캡처된다.
//  · 글자는 html2canvas 가 DOM 보다 살짝 아래에 그리므로 위로 보정한다.
function prepareCloneForA4(clonedDoc, clonedEl, width, layout) {
  try {
    stripInteractiveUi(clonedEl);
    const st = clonedEl.style;
    st.width = `${width}px`; st.maxWidth = `${width}px`; st.minWidth = `${width}px`;
    st.minHeight = '0'; st.margin = '0'; st.boxSizing = 'border-box'; st.transform = 'none';
    // 푸터(로고)는 DOM 대신 장마다 캔버스에 직접 그린다 — 내용 끝에 붙어 떠다니지 않게 맨 아래 고정.
    clonedEl.querySelectorAll('[data-report-footer]').forEach((f) => { f.style.display = 'none'; layout.hasFooter = true; });
    const fix = clonedDoc.createElement('style');
    const light = layout.light;
    fix.textContent = '.report-a4-page *{letter-spacing:normal !important}.report-a4-page img{max-width:100%}'
      + (light
        ? '.report-a4-page .text-slate-300,.report-a4-page .text-slate-400,.report-a4-page .text-slate-500{color:#475569 !important}.report-a4-page .text-slate-600{color:#334155 !important}'
        : '.report-a4-page .text-slate-500,.report-a4-page .text-slate-600{color:#94a3b8 !important}')
      + '.report-a4-page [class*="text-[9px]"],.report-a4-page [class*="text-[10px]"]{font-size:11px !important}';
    clonedDoc.head.appendChild(fix);
    // 글자만 든 말단 요소(칩·배지·숫자 등)를 위로 살짝 올려 DOM 화면과 같은 높이로 맞춘다.
    clonedEl.querySelectorAll('*').forEach((el) => {
      const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!hasOwnText) return;
      if (el.parentElement && el.parentElement.closest('[data-a4-shifted]')) return; // 부모가 이미 올렸으면 건너뜀(이중 이동 방지)
      const cs = clonedDoc.defaultView.getComputedStyle(el);
      if (cs.position !== 'static') return;
      el.style.position = 'relative';
      el.style.top = '-0.2em';
      el.setAttribute('data-a4-shifted', '1');
    });
    // 자르면 안 되는 덩어리(글자·이미지·테두리/배경 있는 카드) 수집 → 그 사이 빈틈만 자를 위치 후보.
    const view = clonedDoc.defaultView;
    const top = clonedEl.getBoundingClientRect().top;
    layout.contentH = clonedEl.getBoundingClientRect().height;
    const bigLimit = width * A4_RATIO * 0.6; // 이보다 큰 덩어리는 어차피 통째로 못 담으니 안쪽 요소로 판단
    const obstacles = [];
    clonedEl.querySelectorAll('*').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.height <= 0 || r.width <= 0) return;
      const tag = el.tagName;
      let isBlock = false;
      if (/^(IMG|SVG|CANVAS|VIDEO|TEXTAREA|PROGRESS)$/i.test(tag)) isBlock = true;
      else if (Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim())) isBlock = true;
      else if (r.height >= 20 && r.height < bigLimit) {
        const cs = view.getComputedStyle(el);
        const bw = ['Top', 'Right', 'Bottom', 'Left'].some((d) => parseFloat(cs[`border${d}Width`]) > 0 && cs[`border${d}Style`] !== 'none');
        const bg = cs.backgroundColor;
        if (bw || (bg && bg !== 'transparent' && !/rgba\(\s*0,\s*0,\s*0,\s*0\s*\)/.test(bg))) isBlock = true;
      }
      if (isBlock && r.height < bigLimit) obstacles.push({ top: r.top - top, bottom: r.bottom - top });
    });
    layout.breaks = computeSafeBreaks(obstacles);
  } catch (e) { /* 보정 실패해도 캡처는 계속 */ }
}

export async function captureNodeToA4Files(node, baseName, { scale = 2, width = 794, bg } = {}) {
  const html2canvas = await loadHtml2Canvas();
  const pageBg = bg || resolveNodeBg(node, '#ffffff');
  const layout = { breaks: [], hasFooter: false, contentH: 0, light: isLightColor(pageBg) };
  // html2canvas 캡처 동안만 원본도 A4 폭으로 고정한다.
  const prev = node.getAttribute('style');
  node.style.width = `${width}px`; node.style.maxWidth = `${width}px`; node.style.minWidth = `${width}px`;
  let canvas;
  try {
    canvas = await html2canvas(node, {
      backgroundColor: pageBg, scale, useCORS: true, logging: false, windowWidth: width,
      onclone: (doc, el) => prepareCloneForA4(doc, el, width, layout),
    });
  } finally {
    if (prev === null) node.removeAttribute('style'); else node.setAttribute('style', prev);
  }
  const k = canvas.width / width; // css px → canvas px
  const pageH = Math.round(canvas.width * A4_RATIO);
  const footerH = layout.hasFooter ? Math.round(A4_FOOTER_CSS_H * k) : 0;
  const cap = pageH - footerH; // 장마다 내용이 들어가는 높이
  // 내용 높이: 복제본에서 잰 값(UI 제거 후)을 쓰고, 없으면 캔버스 전체.
  const total = layout.contentH > 0 ? Math.min(canvas.height, Math.round(layout.contentH * k)) : canvas.height;
  const cuts = planCutPoints(total, cap, layout.breaks.map((y) => Math.round(y * k)));
  const logoSrc = `${brandBase()}brand/${layout.light ? 'momgagym-logo.png' : 'momgagym-logo-white.png'}`;
  const logo = footerH ? await loadImage(logoSrc) : null;
  const n = cuts.length - 1;
  const pageCanvases = [];
  for (let i = 0; i < n; i += 1) {
    const sy = cuts[i];
    const sh = cuts[i + 1] - sy;
    const page = document.createElement('canvas');
    page.width = canvas.width;
    page.height = pageH;
    const ctx = page.getContext('2d');
    ctx.fillStyle = pageBg;
    ctx.fillRect(0, 0, page.width, page.height);
    if (sh > cap) { // 4% 이내로 긴 장 → 한 장에 맞춤
      const f = cap / sh;
      const w = canvas.width * f;
      ctx.drawImage(canvas, 0, sy, canvas.width, sh, (page.width - w) / 2, 0, w, cap);
    } else {
      ctx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);
    }
    if (footerH) {
      const fy = pageH - footerH;
      ctx.fillStyle = pageBg;
      ctx.fillRect(0, fy, page.width, footerH);
      ctx.fillStyle = layout.light ? '#cbd5e1' : '#334155';
      ctx.fillRect(Math.round(24 * k), fy, page.width - Math.round(48 * k), Math.max(1, Math.round(k)));
      if (logo) {
        const lh = Math.round(40 * k);
        const lw = Math.round(lh * (logo.width / logo.height));
        ctx.globalAlpha = 0.9;
        ctx.drawImage(logo, Math.round((page.width - lw) / 2), fy + Math.round((footerH - lh) / 2) + Math.round(2 * k), lw, lh);
        ctx.globalAlpha = 1;
      }
      if (n > 1) {
        ctx.fillStyle = layout.light ? '#64748b' : '#94a3b8';
        ctx.font = `${Math.round(12 * k)}px system-ui, sans-serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${i + 1} / ${n}`, page.width - Math.round(28 * k), fy + footerH / 2 + Math.round(2 * k));
      }
    }
    pageCanvases.push(page);
  }
  const files = [];
  for (let i = 0; i < pageCanvases.length; i += 1) {
    const blob = await new Promise((res) => pageCanvases[i].toBlob(res, 'image/jpeg', 0.92));
    if (!blob) throw new Error('이미지 변환 실패');
    const suffix = pageCanvases.length > 1 ? `_A4_${i + 1}` : '_A4';
    files.push(new File([blob], `${baseName}${suffix}.jpg`, { type: 'image/jpeg' }));
  }
  return files;
}

function triggerDownload(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 200);
}

/**
 * 리포트 캡처 + 영상을 함께 공유/저장.
 * @param {HTMLElement} reportNode  캡처할 리포트 DOM (없으면 영상만)
 * @param {Blob|null}   videoBlob   녹화 영상 (없으면 리포트만)
 * @param {object}      opts        { baseName, title }
 * @returns {Promise<{ok, mode, msg}>}
 */
export async function shareReportWithVideo(reportNode, videoBlob, { baseName = '분석', title = '분석 리포트', videoName = null } = {}) {
  const files = [];
  // 1) 리포트 JPG
  if (reportNode) {
    try {
      files.push(...await captureNodeToA4Files(reportNode, `몸가짐_${baseName}_리포트`));
    } catch (e) { /* 캡처 실패해도 영상은 시도 */ }
  }
  // 2) 영상
  if (videoBlob) {
    // [2026-12-11] 영상 파일명: YYMMDD-HHmm-번호-측정명-세부N (videoNaming)
    files.push(new File([videoBlob], measureVideoFileName(videoBlob, videoName || {}), { type: videoBlob.type }));
  }
  if (!files.length) return { ok: false, mode: 'none', msg: '공유할 항목이 없습니다.' };

  // Web Share (모바일) — 리포트+영상 한 번에
  if (navigator.canShare && navigator.canShare({ files })) {
    try {
      await navigator.share({ title, files });
      return { ok: true, mode: 'share', msg: '리포트와 영상을 공유했습니다.' };
    } catch (err) {
      if (err?.name === 'AbortError') return { ok: false, mode: 'cancel', msg: '' };
      // 폴백으로 진행
    }
  }
  // 폴백: 각각 다운로드
  files.forEach(triggerDownload);
  return { ok: true, mode: 'download', msg: '리포트/영상을 기기에 저장했습니다.' };
}
