// ============================================
// BuzzerLive Voley - Stats Image Generator
// Generates Instagram-ready images (Post & Story)
// ============================================

import type { EstadisticasAcumuladasJugador, EstadisticasTorneoJugador } from '../types';

type Stats = EstadisticasAcumuladasJugador | EstadisticasTorneoJugador;

interface StatsImageOptions {
  playerName: string;
  playerLastName: string;
  equipoNombre?: string;
  stats: Stats;
  playerFotoUrl?: string | null;
  orgLogoUrl?: string | null;
  format: 'post' | 'story';
}

// Dimensions
const POST_W = 1080;
const POST_H = 1080;
const STORY_W = 1080;
const STORY_H = 1920;

// Colors
const BG_TOP = '#0f172a';    // slate-900
const BG_BOTTOM = '#1e293b'; // slate-800
const CARD_BG = '#334155';   // slate-700
const TEXT_WHITE = '#f8fafc';
const TEXT_MUTED = '#94a3b8'; // slate-400
const ACCENT = '#fbbf24';    // amber-400

// ── Helpers ──

function pct(made: number, att: number): string {
  if (att === 0) return '-';
  return (made / att * 100).toFixed(1) + '%';
}

function avg(total: number, games: number): string {
  if (games === 0) return '0';
  return (total / games).toFixed(1);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function drawGradientBg(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, BG_TOP);
  grad.addColorStop(1, BG_BOTTOM);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawCircularImage(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, cy: number, radius: number) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();

  const side = radius * 2;
  const aspect = img.width / img.height;
  let drawW: number, drawH: number;
  if (aspect > 1) {
    drawH = side;
    drawW = side * aspect;
  } else {
    drawW = side;
    drawH = side / aspect;
  }
  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.restore();

  ctx.strokeStyle = CARD_BG;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
}

function drawPlayerInitials(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, initials: string) {
  ctx.fillStyle = CARD_BG;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `bold ${radius * 0.8}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(initials, cx, cy);
}

function drawStatCard(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  label: string, value: string,
  highlight = false,
) {
  drawRoundedRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = CARD_BG;
  ctx.fill();

  ctx.fillStyle = highlight ? ACCENT : TEXT_WHITE;
  ctx.font = `bold ${Math.round(h * 0.38)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x + w / 2, y + h * 0.4);

  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `${Math.round(h * 0.18)}px sans-serif`;
  ctx.fillText(label, x + w / 2, y + h * 0.75);
}

function drawSectionTitle(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, fontSize = 18) {
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `600 ${fontSize}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = '2px';
  ctx.fillText(text.toUpperCase(), x, y);
  ctx.letterSpacing = '0px';
}

function drawMiniStat(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, value: string | number, fontSize = 28) {
  ctx.fillStyle = TEXT_WHITE;
  ctx.font = `bold ${fontSize}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(value), x, y);

  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `${Math.round(fontSize * 0.57)}px sans-serif`;
  ctx.fillText(label, x, y + fontSize * 0.85);
}

// ── Layout helpers ──

/** Draw overview cards in 2 rows of 3 */
function drawOverview2Rows(
  ctx: CanvasRenderingContext2D,
  stats: { label: string; value: string; highlight: boolean }[],
  pad: number, y: number, contentW: number, cardH: number, gap: number,
): number {
  const cols = 3;
  const cardW = (contentW - gap * (cols - 1)) / cols;

  for (let i = 0; i < 3; i++) {
    const s = stats[i];
    drawStatCard(ctx, pad + i * (cardW + gap), y, cardW, cardH, s.label, s.value, s.highlight);
  }
  const y2 = y + cardH + gap;
  for (let i = 0; i < 3; i++) {
    const s = stats[3 + i];
    drawStatCard(ctx, pad + i * (cardW + gap), y2, cardW, cardH, s.label, s.value, s.highlight);
  }

  return y2 + cardH;
}

/** Draw a stats section with N columns in a rounded box */
function drawStatsSection(
  ctx: CanvasRenderingContext2D,
  items: { label: string; value: string | number }[],
  pad: number, y: number, contentW: number, boxH: number, fontSize: number,
): number {
  drawRoundedRect(ctx, pad, y, contentW, boxH, 12);
  ctx.fillStyle = 'rgba(51, 65, 85, 0.5)';
  ctx.fill();

  const colW = contentW / items.length;
  items.forEach((s, i) => {
    drawMiniStat(ctx, pad + colW * i + colW / 2, y + boxH * 0.5, s.label, s.value, fontSize);
  });

  return y + boxH;
}

// ── Main generator ──

export async function generateStatsImage(opts: StatsImageOptions): Promise<Blob> {
  const { playerName, playerLastName, equipoNombre, stats, playerFotoUrl, orgLogoUrl, format } = opts;
  const pj = stats.partidos_jugados || 0;
  const isPost = format === 'post';
  const W = isPost ? POST_W : STORY_W;
  const H = isPost ? POST_H : STORY_H;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  drawGradientBg(ctx, W, H);

  const pad = 60;
  const contentW = W - pad * 2;

  let orgLogo: HTMLImageElement | null = null;
  let playerFoto: HTMLImageElement | null = null;
  let buzzerLogo: HTMLImageElement | null = null;

  const loadPromises: Promise<void>[] = [];
  if (orgLogoUrl) {
    loadPromises.push(loadImage(orgLogoUrl).then(img => { orgLogo = img; }).catch(() => {}));
  }
  if (playerFotoUrl) {
    loadPromises.push(loadImage(playerFotoUrl).then(img => { playerFoto = img; }).catch(() => {}));
  }
  loadPromises.push(loadImage('/logo_blanco.png').then(img => { buzzerLogo = img; }).catch(() => {}));
  await Promise.all(loadPromises);

  // Overview: PJ, Aces/PJ, Bloq/PJ | Aces, Bloq, Err.Saque
  const overviewStats = [
    { label: 'PJ', value: String(pj), highlight: false },
    { label: 'Aces/PJ', value: avg(stats.aces, pj), highlight: true },
    { label: 'Bloq/PJ', value: avg(stats.bloqueos, pj), highlight: false },
    { label: 'Aces', value: String(stats.aces), highlight: false },
    { label: 'Bloq', value: String(stats.bloqueos), highlight: false },
    { label: 'Err.Saque', value: String(stats.errores_saque), highlight: false },
  ];

  // Ataque section
  const ataqueItems = [
    { label: 'Ataques', value: stats.ataques },
    { label: 'Atq++', value: stats.ataques_positivos },
    { label: 'Err.Atq', value: stats.errores_ataque },
    { label: 'Efic%', value: pct(stats.ataques_positivos, stats.ataques) },
  ];

  // Recepción section (only shown if any receptions)
  const hasRecepciones = stats.recepciones > 0;
  const recepcionItems = [
    { label: 'Total', value: stats.recepciones },
    { label: 'Exc.', value: stats.recepciones_excelente },
    { label: 'Pos.', value: stats.recepciones_positivas },
    { label: 'Error', value: stats.recepciones_error },
  ];

  if (isPost) {
    drawPostLayout(ctx, W, H, pad, contentW, orgLogo, playerFoto, buzzerLogo,
      playerName, playerLastName, equipoNombre, overviewStats, ataqueItems, recepcionItems, hasRecepciones);
  } else {
    drawStoryLayout(ctx, W, H, pad, contentW, orgLogo, playerFoto, buzzerLogo,
      playerName, playerLastName, equipoNombre, overviewStats, ataqueItems, recepcionItems, hasRecepciones);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create image blob'));
    }, 'image/png');
  });
}

// ── POST layout (1080x1080) ──

function drawPostLayout(
  ctx: CanvasRenderingContext2D,
  W: number, H: number,
  pad: number, contentW: number,
  orgLogo: HTMLImageElement | null,
  playerFoto: HTMLImageElement | null,
  buzzerLogo: HTMLImageElement | null,
  playerName: string, playerLastName: string,
  equipoNombre: string | undefined,
  overviewStats: { label: string; value: string; highlight: boolean }[],
  ataqueItems: { label: string; value: string | number }[],
  recepcionItems: { label: string; value: string | number }[],
  hasRecepciones: boolean,
) {
  let y = 40;

  if (orgLogo) {
    const maxH = 120;
    const aspect = orgLogo.width / orgLogo.height;
    const logoH = maxH;
    const logoW = logoH * aspect;
    ctx.drawImage(orgLogo, (W - logoW) / 2, y, logoW, logoH);
    y += logoH + 16;
  }

  const photoRadius = 60;
  const photoCY = y + photoRadius;
  if (playerFoto) {
    drawCircularImage(ctx, playerFoto, W / 2, photoCY, photoRadius);
  } else {
    drawPlayerInitials(ctx, W / 2, photoCY, photoRadius, `${playerLastName.charAt(0)}${playerName.charAt(0)}`);
  }
  y = photoCY + photoRadius + 14;

  ctx.fillStyle = TEXT_WHITE;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${playerLastName}, ${playerName}`, W / 2, y + 10);
  y += 30;

  if (equipoNombre) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = '20px sans-serif';
    ctx.fillText(equipoNombre, W / 2, y + 10);
    y += 28;
  }

  y += 16;

  // Overview 2x3
  const cardH = 90;
  const cardGap = 12;
  y = drawOverview2Rows(ctx, overviewStats, pad, y, contentW, cardH, cardGap);
  y += 20;

  // Ataque section
  drawSectionTitle(ctx, pad, y, 'Ataque y Bloqueo');
  y += 20;
  y = drawStatsSection(ctx, ataqueItems, pad, y, contentW, 70, 24);
  y += 16;

  // Recepción section
  if (hasRecepciones) {
    drawSectionTitle(ctx, pad, y, 'Recepción');
    y += 20;
    drawStatsSection(ctx, recepcionItems, pad, y, contentW, 70, 24);
  }

  drawBuzzerBranding(ctx, buzzerLogo, W, H - 50, 70);
}

// ── STORY layout (1080x1920) ──

function drawStoryLayout(
  ctx: CanvasRenderingContext2D,
  W: number, H: number,
  pad: number, contentW: number,
  orgLogo: HTMLImageElement | null,
  playerFoto: HTMLImageElement | null,
  buzzerLogo: HTMLImageElement | null,
  playerName: string, playerLastName: string,
  equipoNombre: string | undefined,
  overviewStats: { label: string; value: string; highlight: boolean }[],
  ataqueItems: { label: string; value: string | number }[],
  recepcionItems: { label: string; value: string | number }[],
  hasRecepciones: boolean,
) {
  const orgLogoTopY = 60;
  const orgLogoMaxH = 240;
  const buzzerBottomMargin = 80;
  const buzzerLogoH = 100;

  let orgLogoBottomY = orgLogoTopY;
  if (orgLogo) {
    const aspect = orgLogo.width / orgLogo.height;
    const logoH = orgLogoMaxH;
    const logoW = logoH * aspect;
    ctx.drawImage(orgLogo, (W - logoW) / 2, orgLogoTopY, logoW, logoH);
    orgLogoBottomY = orgLogoTopY + logoH;
  }

  const availTop = orgLogoBottomY + 30;
  let y = availTop;

  const photoRadius = 90;
  const photoCY = y + photoRadius;
  if (playerFoto) {
    drawCircularImage(ctx, playerFoto, W / 2, photoCY, photoRadius);
  } else {
    drawPlayerInitials(ctx, W / 2, photoCY, photoRadius, `${playerLastName.charAt(0)}${playerName.charAt(0)}`);
  }
  y = photoCY + photoRadius + 20;

  ctx.fillStyle = TEXT_WHITE;
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${playerLastName}, ${playerName}`, W / 2, y + 10);
  y += 46;

  if (equipoNombre) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = '28px sans-serif';
    ctx.fillText(equipoNombre, W / 2, y + 10);
    y += 36;
  }

  y += 36;

  // Overview 2x3
  const cardH = 120;
  const cardGap = 16;
  y = drawOverview2Rows(ctx, overviewStats, pad, y, contentW, cardH, cardGap);
  y += 36;

  // Ataque section
  drawSectionTitle(ctx, pad, y, 'Ataque y Bloqueo', 22);
  y += 30;
  y = drawStatsSection(ctx, ataqueItems, pad, y, contentW, 90, 30);
  y += 36;

  // Recepción section
  if (hasRecepciones) {
    drawSectionTitle(ctx, pad, y, 'Recepción', 22);
    y += 30;
    drawStatsSection(ctx, recepcionItems, pad, y, contentW, 90, 30);
  }

  drawBuzzerBranding(ctx, buzzerLogo, W, H - buzzerBottomMargin, buzzerLogoH);
}

// ── BuzzerLive branding ──

function drawBuzzerBranding(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, canvasW: number, centerY: number, maxH: number) {
  if (logo) {
    const aspect = logo.width / logo.height;
    const h = maxH;
    const w = h * aspect;
    ctx.drawImage(logo, (canvasW - w) / 2, centerY - h / 2, w, h);
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillStyle = '#f97316';
    ctx.fillText('BUZZER', canvasW / 2 - 38, centerY);
    ctx.fillStyle = TEXT_WHITE;
    ctx.fillText('LIVE', canvasW / 2 + 52, centerY);
  }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
