// ============================================
// BuzzerLive - Match Result Image Generator
// Generates Instagram-ready match result images
// ============================================

import type { JugadorStats } from '../components/common/BoxscorePartido';

interface MatchImageOptions {
  format: 'post' | 'story';
  orgLogoUrl?: string | null;
  // Teams
  localNombre: string;
  localEscudoUrl?: string | null;
  localPuntos: number;
  visitanteNombre: string;
  visitanteEscudoUrl?: string | null;
  visitantePuntos: number;
  // MVP from winning team (highest PIR)
  mvpJugador: JugadorStats;
  // All players from both teams (for stat leaders)
  todosJugadores: JugadorStats[];
  fecha?: string;
}

// Dimensions
const POST_W = 1080;
const POST_H = 1080;
const STORY_W = 1080;
const STORY_H = 1920;

// Colors
const BG_TOP = '#0f172a';
const BG_BOTTOM = '#1e293b';
const CARD_BG = '#334155';
const TEXT_WHITE = '#f8fafc';
const TEXT_MUTED = '#94a3b8';
const ACCENT = '#fbbf24';
const WIN_COLOR = '#22c55e';

// ── Helpers ──

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load: ${src}`));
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
  if (aspect > 1) { drawH = side; drawW = side * aspect; }
  else { drawW = side; drawH = side / aspect; }
  ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  ctx.restore();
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

// ── Scoreboard drawing ──

function drawScoreboard(
  ctx: CanvasRenderingContext2D,
  W: number, y: number,
  localNombre: string, localEscudo: HTMLImageElement | null, localPuntos: number,
  visitanteNombre: string, visitanteEscudo: HTMLImageElement | null, visitantePuntos: number,
  isPost: boolean,
): number {
  const ganoLocal = localPuntos > visitantePuntos;
  const empate = localPuntos === visitantePuntos;

  // Sizes for winner vs loser
  const winLogoSize = isPost ? 120 : 150;
  const loseLogoSize = isPost ? 85 : 110;
  const winScoreFont = isPost ? 90 : 110;
  const loseScoreFont = isPost ? 65 : 80;
  const winNameFont = isPost ? 22 : 26;
  const loseNameFont = isPost ? 18 : 22;

  const localLogoSize = (ganoLocal || empate) ? winLogoSize : loseLogoSize;
  const visitanteLogoSize = (!ganoLocal || empate) ? winLogoSize : loseLogoSize;
  const localAlpha = (ganoLocal || empate) ? 1.0 : 0.5;
  const visitanteAlpha = (!ganoLocal || empate) ? 1.0 : 0.5;

  const centerX = W / 2;
  const sectionH = Math.max(localLogoSize, visitanteLogoSize) + (isPost ? 100 : 120);

  // FINALIZADO badge
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  drawRoundedRect(ctx, centerX - 70, y, 140, 30, 15);
  ctx.fillStyle = '#374151';
  ctx.fill();
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('FINALIZADO', centerX, y + 15);
  y += 50;

  // Logos + scores side by side
  const logoY = y;
  const leftX = centerX - (isPost ? 200 : 220);
  const rightX = centerX + (isPost ? 200 : 220);

  // Local team logo
  ctx.globalAlpha = localAlpha;
  const localLogoCY = logoY + localLogoSize / 2 + (winLogoSize - localLogoSize) / 2;
  if (localEscudo) {
    ctx.drawImage(localEscudo, leftX - localLogoSize / 2, localLogoCY - localLogoSize / 2, localLogoSize, localLogoSize);
  }

  // Visitante team logo
  ctx.globalAlpha = visitanteAlpha;
  const visitanteLogoCY = logoY + visitanteLogoSize / 2 + (winLogoSize - visitanteLogoSize) / 2;
  if (visitanteEscudo) {
    ctx.drawImage(visitanteEscudo, rightX - visitanteLogoSize / 2, visitanteLogoCY - visitanteLogoSize / 2, visitanteLogoSize, visitanteLogoSize);
  }

  // Scores
  const scoreCY = logoY + winLogoSize / 2;

  ctx.globalAlpha = localAlpha;
  ctx.font = `bold ${ganoLocal ? winScoreFont : loseScoreFont}px sans-serif`;
  ctx.fillStyle = TEXT_WHITE;
  ctx.textAlign = 'right';
  ctx.fillText(String(localPuntos), centerX - 20, scoreCY);

  ctx.globalAlpha = visitanteAlpha;
  ctx.font = `bold ${!ganoLocal ? winScoreFont : loseScoreFont}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(String(visitantePuntos), centerX + 20, scoreCY);

  // Dash separator
  ctx.globalAlpha = 0.4;
  ctx.font = `bold ${isPost ? 50 : 60}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('-', centerX, scoreCY);

  ctx.globalAlpha = 1.0;

  // Team names below logos
  const nameY = logoY + winLogoSize + (isPost ? 16 : 20);

  ctx.globalAlpha = localAlpha;
  ctx.fillStyle = TEXT_WHITE;
  ctx.font = `bold ${ganoLocal ? winNameFont : loseNameFont}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(localNombre, leftX, nameY);
  if (ganoLocal && !empate) {
    ctx.fillStyle = WIN_COLOR;
    ctx.font = `bold ${isPost ? 14 : 16}px sans-serif`;
    ctx.fillText('GANADOR', leftX, nameY + (isPost ? 22 : 26));
  }

  ctx.globalAlpha = visitanteAlpha;
  ctx.fillStyle = TEXT_WHITE;
  ctx.font = `bold ${!ganoLocal ? winNameFont : loseNameFont}px sans-serif`;
  ctx.fillText(visitanteNombre, rightX, nameY);
  if (!ganoLocal && !empate) {
    ctx.fillStyle = WIN_COLOR;
    ctx.font = `bold ${isPost ? 14 : 16}px sans-serif`;
    ctx.fillText('GANADOR', rightX, nameY + (isPost ? 22 : 26));
  }

  ctx.globalAlpha = 1.0;

  return y + sectionH;
}

// ── Best players section ──

/** Find the leader for a given stat among all players. Returns null if best value is 0. */
function findStatLeader(
  jugadores: JugadorStats[],
  getter: (j: JugadorStats) => number,
  usedIds: Set<string>,
): JugadorStats | null {
  let best: JugadorStats | null = null;
  let bestVal = 0;
  for (const j of jugadores) {
    const val = getter(j);
    if (val > bestVal || (val === bestVal && best && !usedIds.has(j.id) && usedIds.has(best.id))) {
      best = j;
      bestVal = val;
    }
  }
  return bestVal > 0 ? best : null;
}

function drawBestPlayers(
  ctx: CanvasRenderingContext2D,
  pad: number, y: number, contentW: number,
  mvp: JugadorStats,
  todosJugadores: JugadorStats[],
  playerImages: Map<string, HTMLImageElement>,
  isPost: boolean,
): number {
  if (todosJugadores.length === 0) return y;

  // Section title
  ctx.fillStyle = TEXT_MUTED;
  ctx.font = `600 ${isPost ? 18 : 22}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.letterSpacing = '2px';
  ctx.fillText('MEJORES DEL PARTIDO', pad, y);
  ctx.letterSpacing = '0px';
  y += isPost ? 24 : 32;

  // ── MVP (highest PIR from winning team) ── Photo + Apellido, Nombre + PIR only
  const mvpPhotoR = isPost ? 56 : 70;
  const mvpH = mvpPhotoR * 2 + (isPost ? 16 : 20);
  drawRoundedRect(ctx, pad, y, contentW, mvpH, 12);
  ctx.fillStyle = CARD_BG;
  ctx.fill();

  const mvpPhotoCX = pad + 16 + mvpPhotoR;
  const mvpPhotoCY = y + mvpH / 2;

  const mvpImg = playerImages.get(mvp.id);
  if (mvpImg) {
    drawCircularImage(ctx, mvpImg, mvpPhotoCX, mvpPhotoCY, mvpPhotoR);
  } else {
    drawPlayerInitials(ctx, mvpPhotoCX, mvpPhotoCY, mvpPhotoR, `${mvp.apellido.charAt(0)}${mvp.nombre.charAt(0)}`);
  }

  // "MVP" label
  const nameX = mvpPhotoCX + mvpPhotoR + 16;
  ctx.fillStyle = ACCENT;
  ctx.font = `bold ${isPost ? 14 : 16}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('MVP', nameX, mvpPhotoCY - (isPost ? 14 : 16));

  // MVP name
  ctx.fillStyle = TEXT_WHITE;
  ctx.font = `bold ${isPost ? 22 : 26}px sans-serif`;
  ctx.fillText(`${mvp.apellido}, ${mvp.nombre}`, nameX, mvpPhotoCY + (isPost ? 6 : 8));

  // PIR value on the right
  ctx.textAlign = 'right';
  ctx.fillStyle = ACCENT;
  ctx.font = `bold ${isPost ? 32 : 40}px sans-serif`;
  ctx.fillText(`${mvp.pir}PIR`, pad + contentW - 16, mvpPhotoCY);

  y += mvpH + (isPost ? 8 : 12);

  // ── Stat leaders from ALL players (both teams) ──
  const statDefs: { label: string; suffix: string; getter: (j: JugadorStats) => number }[] = [
    { label: 'PTS', suffix: 'Pts', getter: j => j.puntos },
    { label: 'REB', suffix: 'Rebs', getter: j => j.rebotes },
    { label: 'AST', suffix: 'Ast', getter: j => j.asistencias },
    { label: 'ROB', suffix: 'Rob', getter: j => j.robos },
    { label: 'BLQ', suffix: 'Blq', getter: j => j.bloqueos },
    { label: 'PER', suffix: 'Per', getter: j => j.perdidas },
  ];

  const rowH = isPost ? 38 : 46;
  const usedIds = new Set<string>();
  let rowIdx = 0;

  for (const stat of statDefs) {
    const leader = findStatLeader(todosJugadores, stat.getter, usedIds);
    if (!leader) continue;
    usedIds.add(leader.id);

    // Alternate row background
    if (rowIdx % 2 === 0) {
      drawRoundedRect(ctx, pad, y, contentW, rowH, 0);
      ctx.fillStyle = 'rgba(51, 65, 85, 0.3)';
      ctx.fill();
    }
    rowIdx++;

    const cy = y + rowH / 2;

    // Stat label (accent color)
    ctx.fillStyle = ACCENT;
    ctx.font = `bold ${isPost ? 16 : 20}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(stat.label, pad + 12, cy);

    // Player name
    ctx.fillStyle = TEXT_WHITE;
    ctx.font = `${isPost ? 16 : 20}px sans-serif`;
    const labelW = isPost ? 60 : 72;
    ctx.fillText(`${leader.apellido}, ${leader.nombre}`, pad + 12 + labelW, cy);

    // Value + suffix on the right
    const val = stat.getter(leader);
    ctx.textAlign = 'right';
    ctx.fillStyle = TEXT_WHITE;
    ctx.font = `bold ${isPost ? 18 : 22}px sans-serif`;
    ctx.fillText(`${val}${stat.suffix}`, pad + contentW - 12, cy);

    y += rowH;
  }

  return y;
}

// ── Main generator ──

export async function generateMatchImage(opts: MatchImageOptions): Promise<Blob> {
  const {
    format, orgLogoUrl,
    localNombre, localEscudoUrl, localPuntos,
    visitanteNombre, visitanteEscudoUrl, visitantePuntos,
    mvpJugador, todosJugadores, fecha,
  } = opts;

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

  // Pre-load all images
  let orgLogo: HTMLImageElement | null = null;
  let localEscudo: HTMLImageElement | null = null;
  let visitanteEscudo: HTMLImageElement | null = null;
  let buzzerLogo: HTMLImageElement | null = null;
  const playerImages = new Map<string, HTMLImageElement>();

  const loadPromises: Promise<void>[] = [];
  if (orgLogoUrl) loadPromises.push(loadImage(orgLogoUrl).then(img => { orgLogo = img; }).catch(() => {}));
  if (localEscudoUrl) loadPromises.push(loadImage(localEscudoUrl).then(img => { localEscudo = img; }).catch(() => {}));
  if (visitanteEscudoUrl) loadPromises.push(loadImage(visitanteEscudoUrl).then(img => { visitanteEscudo = img; }).catch(() => {}));
  loadPromises.push(loadImage('/logo_blanco.png').then(img => { buzzerLogo = img; }).catch(() => {}));

  // Load MVP photo
  if (mvpJugador.foto_url) {
    loadPromises.push(
      loadImage(mvpJugador.foto_url).then(img => { playerImages.set(mvpJugador.id, img); }).catch(() => {})
    );
  }
  await Promise.all(loadPromises);

  if (isPost) {
    drawPostMatchLayout(ctx, W, H, pad, contentW, orgLogo, buzzerLogo, localEscudo, visitanteEscudo,
      localNombre, localPuntos, visitanteNombre, visitantePuntos, mvpJugador, todosJugadores, playerImages, fecha);
  } else {
    drawStoryMatchLayout(ctx, W, H, pad, contentW, orgLogo, buzzerLogo, localEscudo, visitanteEscudo,
      localNombre, localPuntos, visitanteNombre, visitantePuntos, mvpJugador, todosJugadores, playerImages, fecha);
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create image blob'));
    }, 'image/png');
  });
}

// ── POST layout ──

function drawPostMatchLayout(
  ctx: CanvasRenderingContext2D,
  W: number, H: number, pad: number, contentW: number,
  orgLogo: HTMLImageElement | null, buzzerLogo: HTMLImageElement | null,
  localEscudo: HTMLImageElement | null, visitanteEscudo: HTMLImageElement | null,
  localNombre: string, localPuntos: number,
  visitanteNombre: string, visitantePuntos: number,
  mvp: JugadorStats, todosJugadores: JugadorStats[], playerImages: Map<string, HTMLImageElement>,
  fecha?: string,
) {
  let y = 30;

  // Org logo
  if (orgLogo) {
    const maxH = 160;
    const aspect = orgLogo.width / orgLogo.height;
    ctx.drawImage(orgLogo, (W - maxH * aspect) / 2, y, maxH * aspect, maxH);
    y += maxH + 16;
  }

  // Scoreboard
  y = drawScoreboard(ctx, W, y, localNombre, localEscudo, localPuntos, visitanteNombre, visitanteEscudo, visitantePuntos, true);

  // Date
  if (fecha) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fecha, W / 2, y);
    y += 24;
  }

  y += 8;

  // Separator
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(pad + contentW, y);
  ctx.stroke();
  y += 16;

  // Best players
  drawBestPlayers(ctx, pad, y, contentW, mvp, todosJugadores, playerImages, true);

  // BuzzerLive branding
  drawBuzzerBranding(ctx, buzzerLogo, W, H - 60, 80);
}

// ── STORY layout ──

function drawStoryMatchLayout(
  ctx: CanvasRenderingContext2D,
  W: number, H: number, pad: number, contentW: number,
  orgLogo: HTMLImageElement | null, buzzerLogo: HTMLImageElement | null,
  localEscudo: HTMLImageElement | null, visitanteEscudo: HTMLImageElement | null,
  localNombre: string, localPuntos: number,
  visitanteNombre: string, visitantePuntos: number,
  mvp: JugadorStats, todosJugadores: JugadorStats[], playerImages: Map<string, HTMLImageElement>,
  fecha?: string,
) {
  const orgLogoMaxH = 280;
  const buzzerBottomMargin = 80;
  const buzzerLogoH = 100;

  // Pre-calculate content height for centering
  const scoreboardH = 300; // approximate scoreboard height
  const dateH = fecha ? 40 : 0;
  const separatorH = 24;
  const bestPlayersHeaderH = 32;
  const mvpRowH = 172; // MVP card (photo radius 70*2 + 20 padding) + gap
  const statLeaderRowH = 46;
  const statLeaderCount = 6; // PTS, REB, AST, ROB, BLQ, PER

  const contentH = scoreboardH + dateH + separatorH + bestPlayersHeaderH + mvpRowH + statLeaderCount * statLeaderRowH;

  // Available space
  let orgLogoBottomY = 60;
  if (orgLogo) {
    const aspect = orgLogo.width / orgLogo.height;
    ctx.drawImage(orgLogo, (W - orgLogoMaxH * aspect) / 2, 60, orgLogoMaxH * aspect, orgLogoMaxH);
    orgLogoBottomY = 60 + orgLogoMaxH;
  }

  const availTop = orgLogoBottomY + 30;
  const availBottom = H - buzzerBottomMargin - buzzerLogoH / 2 - 20;
  const availH = availBottom - availTop;
  let y = availTop + Math.max(0, (availH - contentH) / 2);

  // Scoreboard
  y = drawScoreboard(ctx, W, y, localNombre, localEscudo, localPuntos, visitanteNombre, visitanteEscudo, visitantePuntos, false);

  // Date
  if (fecha) {
    ctx.fillStyle = TEXT_MUTED;
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fecha, W / 2, y);
    y += 36;
  }

  y += 8;

  // Separator
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(pad + contentW, y);
  ctx.stroke();
  y += 24;

  // Best players
  drawBestPlayers(ctx, pad, y, contentW, mvp, todosJugadores, playerImages, false);

  // BuzzerLive branding
  drawBuzzerBranding(ctx, buzzerLogo, W, H - buzzerBottomMargin, buzzerLogoH);
}

export { downloadBlob } from './statsImageGenerator';
