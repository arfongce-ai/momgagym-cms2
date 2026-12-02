export function formatStopwatch(ms = 0) {
  const safe = Math.max(0, Number(ms) || 0);
  const cs = Math.floor((safe % 1000) / 10);
  const sec = Math.floor(safe / 1000) % 60;
  const min = Math.floor(safe / 60000);
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatRecordTime(sec = 0) {
  const safe = Math.max(0, Math.floor(Number(sec) || 0));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}
export function drawMeasurementOverlay(ctx, width, height, opts = {}) {
  const { title = '', elapsedMs = null, metrics = [], accent = '#fbbf24', bigTimeMs = null } = opts;
  const items = (metrics || []).filter(m => m && m.value != null && m.value !== '');
  if (!title && !items.length && elapsedMs == null) return;

  // 데이터-only HUD: 좌상단 제목칩 + 경과시간, 좌하단 측정값 패널. 장식 없음.
  const scale = Math.max(0.72, Math.min(1.45, width / 720));
  const pad = 16 * scale;
  const measureW = (s) => {
    try { return ctx.measureText ? ctx.measureText(s).width : String(s).length * 8 * scale; }
    catch (e) { return String(s).length * 8 * scale; }
  };
  ctx.save();
  ctx.textBaseline = 'top';

  // 상단: 제목 + (선택)경과시간.
  const chipH = 30 * scale;
  const titleStr = String(title || (elapsedMs != null ? 'REC' : 'LIVE')).toUpperCase();
  ctx.font = `800 ${12 * scale}px system-ui, sans-serif`;
  const titleW = measureW(titleStr) + 34 * scale;
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(pad, pad, titleW, chipH);
  if (elapsedMs != null) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(pad + 14 * scale, pad + chipH / 2, 4.6 * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f1f5f9';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleStr, pad + 24 * scale, pad + chipH / 2);

  // [2026-11-16] 스프린트 녹화: 화면 위쪽 가운데에 소수 둘째 자리 시간(0.00 s)을 크게 표시.
  if (bigTimeMs != null && Number.isFinite(Number(bigTimeMs))) {
    const bu = Math.max(0.8, Math.min(2.4, Math.min(width / 720, height / 405)));
    const txt = `${(Math.max(0, Number(bigTimeMs)) / 1000).toFixed(2)} s`;
    ctx.font = `900 ${34 * bu}px ui-monospace, Menlo, monospace`;
    const bw = measureW(txt) + 36 * bu;
    const bh = 52 * bu;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect((width - bw) / 2, pad, bw, bh);
    ctx.fillStyle = accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, width / 2, pad + bh / 2);
    ctx.textAlign = 'left';
  }

  if (elapsedMs != null) {
    const time = formatRecordTime(Math.floor(elapsedMs / 1000));
    ctx.font = `800 ${13 * scale}px ui-monospace, Menlo, monospace`;
    const tW = measureW(time) + 20 * scale;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(width - pad - tW, pad, tW, chipH);
    ctx.fillStyle = '#fff7ed';
    ctx.textAlign = 'center';
    ctx.fillText(time, width - pad - tW / 2, pad + chipH / 2);
    ctx.textAlign = 'left';
  }

  // 하단: 측정값 패널(라벨 + 값). 실제 데이터만.
  if (items.length) {
    const rowH = 30 * scale;
    const panelW = Math.min(width * 0.6, 300 * scale);
    const panelH = items.length * rowH + 16 * scale;
    const panelX = pad;
    const panelY = height - pad - panelH;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(panelX, panelY, panelW, panelH);
    items.slice(0, 4).forEach((m, i) => {
      const y = panelY + 8 * scale + i * rowH + rowH / 2;
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${10 * scale}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(203,213,225,0.82)';
      ctx.textAlign = 'left';
      ctx.fillText(String(m.label || '').toUpperCase(), panelX + 12 * scale, y);
      ctx.font = `800 ${15 * scale}px ui-monospace, Menlo, monospace`;
      ctx.fillStyle = i === 0 ? accent : '#f8fafc';
      ctx.textAlign = 'right';
      ctx.fillText(String(m.value), panelX + panelW - 12 * scale, y);
      ctx.textAlign = 'left';
    });
  }
  ctx.restore();
}

// ═══════════════════════════════════════════════════════════════════════════════════════
//  대형 시인성 HUD (측정 공통 · 녹화 영상 번인용)
//   · 요구사항: 핵심 정보만 크게, 직관적으로. 피사체(중앙)를 가리지 않도록
//     화면 가장자리(상단 코너 + 하단 스트립)에만 배치한다.
//   · 상단: 제목 칩(REC 점·상태) + 경과시간 칩 → 그 아래 좌/우 대형 수치 카드.
//   · 하단: 회차(렙·점프) 히스토리 카드 스트립(선택).
//   · 값이 없으면 '--' — 허위값을 그리지 않는다(측정 정직성).
// ═══════════════════════════════════════════════════════════════════════════════════════
export function drawGaugeHud(ctx, width, height, opts = {}) {
  const {
    title = '', status = '', recording = false, elapsedSec = null,
    gauge = null, stats = [], cards = null, accent = '#22d3ee',
    // [2026-12-02] gaugePlacement: 'center'(기본) | 'corner'(우상단 작게 — VBT: 가운데 바 궤적을 가리지 않게)
    // legend: 하단 카드 바로 위 한 줄 설명(숫자 기준). gauge.sub: 값 아래 작은 글(예: 속도 구간 이름)
    gaugePlacement = 'center', legend = '',
  } = opts;
  if (!title && !gauge && (!stats || !stats.length) && elapsedSec == null) return;

  const u = Math.max(0.6, Math.min(2.4, Math.min(width / 720, height / 540))); // 가로 화면에서도 높이에 맞춰 축소
  const pad = Math.round(18 * u);
  const measureW = (s) => {
    try { return ctx.measureText ? ctx.measureText(s).width : String(s).length * 8 * u; }
    catch (e) { return String(s).length * 8 * u; }
  };

  ctx.save();

  // ── 상단 칩: 제목(+REC·상태) / 경과 ──
  const chipH = Math.round(36 * u);
  if (title || recording || status) {
    ctx.font = `800 ${Math.round(15 * u)}px system-ui, sans-serif`;
    const titleStr = String(title || 'LIVE').toUpperCase();
    const statusStr = status ? String(status) : '';
    const tW = measureW(titleStr);
    const sW = statusStr ? measureW(statusStr) + 10 * u : 0;
    const chipW = Math.round((recording ? 40 : 16) * u + tW + sW + 16 * u);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRectPath(ctx, pad, pad, chipW, chipH, Math.round(10 * u));
    ctx.fill();
    if (recording) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(pad + 18 * u, pad + chipH / 2, 6 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    const tx = pad + (recording ? 32 : 12) * u;
    ctx.fillText(titleStr, tx, pad + chipH / 2 + 1);
    if (statusStr) {
      ctx.fillStyle = accent;
      ctx.fillText(statusStr, tx + tW + 10 * u, pad + chipH / 2 + 1);
    }
  }
  if (elapsedSec != null && Number.isFinite(elapsedSec)) {
    const t = `${Math.max(0, elapsedSec).toFixed(1)}s`;
    ctx.font = `800 ${Math.round(17 * u)}px ui-monospace, Menlo, monospace`;
    const tw = measureW(t) + 24 * u;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRectPath(ctx, width - pad - tw, pad, tw, chipH, Math.round(10 * u));
    ctx.fill();
    ctx.fillStyle = '#fff7ed';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t, width - pad - tw / 2, pad + chipH / 2 + 1);
    ctx.textAlign = 'left';
  }

  // ── 하단 회차 스트립(카드) — 게이지 위에 겹치지 않도록 먼저 자리 확보 ──
  let bottomReserve = pad;
  if (Array.isArray(cards) && cards.length > 0) {
    const list = cards.slice(-6);
    const cardFs = Math.max(15, Math.round(width / 26));
    const gap = Math.round(width * 0.012);
    const cW = Math.round((width - pad * 2 - gap * (list.length - 1)) / Math.max(5, list.length));
    const cH = Math.round(cardFs * 3.0);
    const y0 = height - pad - cH;
    list.forEach((c, i) => {
      const x0 = pad + i * (cW + gap);
      const latest = !!c.latest;
      // tone: 'max'(최고값·황금색) / 'min'(최저값·분홍색) 강조. 없으면 기존 색.
      const hi = c.tone === 'max' || c.tone === 'min';
      ctx.fillStyle = c.tone === 'max' ? 'rgba(250,204,21,0.95)' : c.tone === 'min' ? 'rgba(251,113,133,0.95)'
        : (latest ? 'rgba(34,211,238,0.92)' : 'rgba(0,0,0,0.5)');
      roundRectPath(ctx, x0, y0, cW, cH, Math.round(cardFs * 0.35));
      ctx.fill();
      const dark = latest || hi;
      const textMain = dark ? 'rgba(2,6,23,0.95)' : 'rgba(248,250,252,0.97)';
      const textSub = dark ? 'rgba(2,6,23,0.6)' : 'rgba(203,213,225,0.7)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${Math.round(cardFs * 0.6)}px system-ui, sans-serif`;
      ctx.fillStyle = textSub;
      if (c.top) ctx.fillText(String(c.top), x0 + cW / 2, y0 + Math.round(cH * 0.10));
      ctx.font = `900 ${cardFs}px ui-monospace, Menlo, monospace`;
      ctx.fillStyle = textMain;
      ctx.fillText(c.main != null ? String(c.main) : '–', x0 + cW / 2, y0 + Math.round(cH * 0.36));
      ctx.font = `700 ${Math.round(cardFs * 0.56)}px system-ui, sans-serif`;
      ctx.fillStyle = textSub;
      if (c.sub) ctx.fillText(String(c.sub), x0 + cW / 2, y0 + Math.round(cH * 0.70));
    });
    ctx.textAlign = 'left';
    bottomReserve = cH + pad * 2;
  }
  // ── 기준 설명 한 줄(카드 바로 위) — 숫자가 무엇을 뜻하는지 영상만 봐도 알게 ──
  if (legend) {
    const lines = String(legend).split('\n').slice(0, 3);
    // 가장 긴 줄이 화면 폭에 들어가도록 글자 크기를 맞춘다(잘림 방지)
    let lfs = Math.max(12, Math.round(width / 44));
    ctx.font = `700 ${lfs}px system-ui, sans-serif`;
    const maxW = Math.max(...lines.map((ln) => measureW(ln)));
    const avail = width - pad * 2 - lfs * 1.2;
    if (maxW > avail) { lfs = Math.max(10, Math.floor(lfs * avail / maxW)); ctx.font = `700 ${lfs}px system-ui, sans-serif`; }
    const lh = Math.round(lfs * 1.35);
    const boxH = lh * lines.length + Math.round(lfs * 0.6);
    const y0 = height - bottomReserve - boxH + Math.round(pad * 0.4);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRectPath(ctx, pad, y0, width - pad * 2, boxH, Math.round(lfs * 0.4));
    ctx.fill();
    ctx.fillStyle = 'rgba(241,245,249,0.95)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    lines.forEach((ln, i) => ctx.fillText(ln, pad + Math.round(lfs * 0.6), y0 + Math.round(lfs * 0.3) + i * lh));
    bottomReserve += boxH + Math.round(pad * 0.2);
  }

  // ── 좌우 코너 보조 스탯 카드(최대 4: 상단 좌/우, 하단 좌/우) ──
  const list = (stats || []).filter(s => s && s.label).slice(0, 4);
  const scardW = Math.round(width * 0.27);
  const scLabelFs = Math.round(13 * u);
  const scValFs = Math.round(30 * u);
  const scardH = Math.round(scLabelFs + scValFs + 22 * u);
  const topY = pad + chipH + Math.round(10 * u);
  const botY = height - bottomReserve - scardH;
  const anchors = [
    { x: pad, y: topY },
    { x: width - pad - scardW, y: topY },
    { x: pad, y: botY },
    { x: width - pad - scardW, y: botY },
  ];
  list.forEach((s, i) => {
    const a = anchors[i];
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRectPath(ctx, a.x, a.y, scardW, scardH, Math.round(13 * u));
    ctx.fill();
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.font = `700 ${scLabelFs}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(203,213,225,0.85)';
    ctx.fillText(String(s.label), a.x + 12 * u, a.y + 9 * u);
    const valStr = (s.value == null || s.value === '') ? '--' : String(s.value);
    ctx.font = `900 ${scValFs}px ui-monospace, Menlo, monospace`;
    ctx.fillStyle = s.tone || '#f8fafc';
    ctx.fillText(valStr, a.x + 12 * u, a.y + 9 * u + scLabelFs + 4 * u);
    if (s.unit) {
      const vw = measureW(valStr);
      ctx.font = `800 ${Math.round(scValFs * 0.5)}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(226,232,240,0.75)';
      ctx.fillText(String(s.unit), a.x + 12 * u + vw + 5 * u, a.y + 9 * u + scLabelFs + 4 * u + scValFs * 0.42);
    }
  });

  // ── 중앙 주값(아크는 상한 명확한 값 전용: gauge.arc) ──
  if (gauge && gauge.label !== undefined) {
    const corner = gaugePlacement === 'corner';
    const gaugeR = Math.round(Math.min(width, height) * (corner ? 0.14 : 0.20));
    const lw = Math.max(corner ? 6 : 8, Math.round(gaugeR * 0.16));
    // 코너: 경과시간 칩 아래 우측. 반투명 원판을 깔아 어떤 배경에서도 읽히게.
    const cx = corner ? Math.round(width - pad - gaugeR - lw) : width / 2;
    const cy = corner ? Math.round(pad + chipH + Math.round(14 * u) + gaugeR + lw / 2) : Math.round(height * 0.5);
    if (corner) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath(); ctx.arc(cx, cy, gaugeR + lw, 0, Math.PI * 2); ctx.fill();
    }
    const start = Math.PI * 0.75;
    const end = Math.PI * 2.25;
    const gv = gauge.value;
    const min = Number.isFinite(gauge.min) ? gauge.min : 0;
    const max = Number.isFinite(gauge.max) ? gauge.max : 1;
    const hasV = gv != null && gv !== '' && Number.isFinite(Number(gv));
    const v = hasV ? Number(gv) : NaN;
    const useArc = gauge.arc === true;
    const frac = useArc && hasV && max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0;

    if (useArc) {
      ctx.beginPath();
      ctx.arc(cx, cy, gaugeR, start, end);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();
      if (frac > 0) {
        ctx.beginPath();
        ctx.arc(cx, cy, gaugeR, start, start + (end - start) * frac);
        ctx.strokeStyle = accent;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
    const valFs = useArc ? gaugeR * 0.62 : gaugeR * 0.78;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (gauge.label) {
      ctx.font = `800 ${Math.round(gaugeR * 0.18)}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(226,232,240,0.85)';
      ctx.fillText(String(gauge.label), cx, cy - gaugeR * 0.42);
    }
    ctx.font = `900 ${Math.round(valFs)}px ui-monospace, Menlo, monospace`;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(hasV ? String(gauge.value) : '--', cx, cy + gaugeR * 0.02);
    if (gauge.unit) {
      ctx.font = `800 ${Math.round(gaugeR * 0.2)}px system-ui, sans-serif`;
      ctx.fillStyle = accent;
      ctx.fillText(String(gauge.unit), cx, cy + gaugeR * 0.42);
    }
    if (gauge.sub) {
      // 값 아래 칩(예: 속도 구간 '근력·파워') — 게이지 바깥 아래에 둔다
      const sfs = Math.max(12, Math.round(gaugeR * 0.24));
      ctx.font = `900 ${sfs}px system-ui, sans-serif`;
      const sw = measureW(String(gauge.sub)) + sfs * 1.2;
      const sy = cy + gaugeR + lw * 0.6 + sfs * 0.2;
      ctx.fillStyle = gauge.subColor || accent;
      roundRectPath(ctx, cx - sw / 2, sy, sw, sfs * 1.6, sfs * 0.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(2,6,23,0.95)';
      ctx.fillText(String(gauge.sub), cx, sy + sfs * 0.82);
    }
    ctx.textAlign = 'left';
  }

  ctx.restore();
}

// 속도 구간 색(performance.js VBT_ZONES 의 color 이름 → 실제 색)
const ZONE_RGB = { blue: '#60a5fa', green: '#4ade80', yellow: '#facc15', orange: '#fb923c', red: '#f87171' };

export function drawLiftingDataHud(ctx, width, height, data = {}) {
  const {
    romCm = null, meanVelocity = null, elapsedSec = null,
    recording = false, repList = null, title = 'LIFT',
    zone = null, legend = '', gaugePlacement = 'center',
  } = data;
  const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);

  const cards = (Array.isArray(repList) && repList.length > 0)
    ? repList.slice(-6).map((r, i, arr) => ({
        top: `#${r.repNo}`,
        main: r.meanVelocity != null ? String(r.meanVelocity) : '–',
        // 저하 = 이 세트 가장 빠른 렙 대비 몇 % 느려졌는지(0이면 그 렙이 최고). 없으면 그 렙의 이동거리.
        sub: (r.lossPct != null && r.lossPct > 0) ? `저하 ${Math.round(r.lossPct)}%`
          : (r.romCm != null ? `${r.romCm}cm` : 'm/s'),
        latest: i === arr.length - 1,
      }))
    : null;

  drawGaugeHud(ctx, width, height, {
    title,
    recording,
    elapsedSec: Number.isFinite(elapsedSec) ? elapsedSec : 0,
    accent: '#22d3ee',
    gauge: {
      // 속도는 소수 둘째 자리까지(렙 카드와 같은 자릿수 — 0.23 이 0.2 로 보이지 않게)
      label: '평균속도', value: Number.isFinite(meanVelocity) ? Math.round(meanVelocity * 100) / 100 : null, unit: 'm/s', arc: true, min: 0, max: 1.5,
      sub: zone?.label || '', subColor: ZONE_RGB[zone?.color] || accentOr(zone),
    },
    stats: [
      { label: '수직이동', value: r1(romCm), unit: 'cm' },
    ],
    cards,
    gaugePlacement,
    legend,
  });
}

function accentOr(zone) { return zone ? '#22d3ee' : undefined; }

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawBarPathToRecord(ctx, path, width, height) {
  if (!Array.isArray(path) || path.length < 2) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(34,211,238,0.95)';
  ctx.lineWidth = Math.max(4, width / 160);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  path.forEach((q, i) => {
    const X = q.x * width, Y = q.y * height;
    i === 0 ? ctx.moveTo(X, Y) : ctx.lineTo(X, Y);
  });
  ctx.stroke();
  ctx.restore();
}

export function drawFadingBarPath(ctx, path, width, height, nowTs, opts = {}) {
  if (!Array.isArray(path) || path.length < 2) return;
  const fadeMs = opts.fadeMs ?? 900;
  const rgb = opts.rgb ?? '34,211,238';
  const maxAlpha = opts.maxAlpha ?? 0.95;
  const lineWidth = Math.max(4, width / (opts.minWidthDivisor ?? 160));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < path.length; i++) {
    const p0 = path[i - 1], p1 = path[i];
    const ts1 = p1?.ts;
    const age = Number.isFinite(ts1) && Number.isFinite(nowTs) ? Math.max(0, nowTs - ts1) : 0;
    if (age > fadeMs) continue;
    const alpha = maxAlpha * (1 - age / fadeMs);
    if (alpha <= 0.02) continue;
    ctx.strokeStyle = `rgba(${rgb},${alpha.toFixed(3)})`;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo(p0.x * width, p0.y * height);
    ctx.lineTo(p1.x * width, p1.y * height);
    ctx.stroke();
  }
  ctx.restore();
}
