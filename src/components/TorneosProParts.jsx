import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSETS,
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from './AppIcons';
import { APP_CONFIG, getCategoryByPoints } from '../data/playersAndClubsData';
import { buildWhatsappLink, getEffectiveContactPhone, uploadCompressedMedia } from '../utils/cloudService';
import { CalendarMiniSvg, downloadMatchIcsFile } from './RetosExtraParts';
import { requestScreenWakeLock } from '../utils/rainShieldAndNative';

/* ==========================================================================
   CONSTANTES Y CONTRATO TORNEOS PRO V2 (ALMACENADO EN bracketResults._pro)
   ========================================================================== */
export const MATCH_FORMATS = {
  LONG_9: {
    id: 'LONG_9',
    label: 'Long Set a 9 games',
    shortLabel: 'Long Set 9',
    desc: 'Gana el primero a 9 games (dif. 2 o Tie-Break en 8-8).',
  },
  FAST_4: {
    id: 'FAST_4',
    label: 'Torneo FAST (4 games)',
    shortLabel: 'FAST 4',
    desc: 'Sets rápidos a 4 games (Tie-Break en 3-3).',
  },
  BEST_3: {
    id: 'BEST_3',
    label: 'Mejor de 3 sets + STB',
    shortLabel: '3 Sets + STB',
    desc: '2 sets a 6 games + Super Tie-Break a 10 puntos.',
  },
};

export const PRESET_CATEGORIES = [
  '2ª Libre',
  '3ª',
  '4ª',
  '5ª A',
  '5ª B',
  'Noveles',
  'Damas',
  'Noveles Damas',
  '+40 Senior',
  'Libre',
];

export const TOURNAMENT_SURFACES = [
  'Arcilla',
  'Arcilla · LED',
  'Cemento / Dura',
  'Cemento · LED',
  'Techada',
];

export const CALIBRATION_MIN_MATCHES = 5;

const POINT_SEQ = ['0', '15', '30', '40'];

export function generateRoomCode(existingCodes = []) {
  const used = new Set((existingCodes || []).map((c) => String(c || '').trim().toUpperCase()));
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let code = '';
    for (let i = 0; i < 4; i += 1) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    const candidate = `TT-${code}`;
    if (!used.has(candidate)) return candidate;
  }
  return `TT-${String(Date.now()).slice(-4)}`;
}

/* Sugeridor seguro de Gemas para Campeón y Finalista (protege margen del Pro Shop) */
export function getSuggestedTournamentGems(drawSize = 16) {
  const sz = Number(drawSize) || 16;
  if (sz >= 32) return { champion: 120, finalist: 60 };
  if (sz >= 16) return { champion: 80, finalist: 40 };
  return { champion: 40, finalist: 20 };
}

/* Calculadora de Costos y Premios en Efectivo (Uso interno del Organizador · Soles reales) */
export function computeTournamentFinancialPlan({
  entryFee = 50,
  expectedPlayers = 16,
  sponsorCash = 0,
  courtCostMode = 'FIXED',
  courtFixedCost = 0,
  courtRatePerMatch = 0,
  ballsCost = 0,
  lightsCost = 0,
  trophiesOtherCost = 0,
  organizerMarginPct = 20,
  splitMode = '70_30',
} = {}) {
  const fee = Math.max(0, Number(entryFee) || 0);
  const playersN = Math.max(0, Math.round(Number(expectedPlayers) || 0));
  const sponsor = Math.max(0, Number(sponsorCash) || 0);
  const estMatches = Math.max(0, playersN > 1 ? playersN - 1 : 0);
  const courtTotal =
    courtCostMode === 'PER_MATCH'
      ? Math.round(estMatches * Math.max(0, Number(courtRatePerMatch) || 0))
      : Math.max(0, Number(courtFixedCost) || 0);
  const totalCosts =
    courtTotal +
    Math.max(0, Number(ballsCost) || 0) +
    Math.max(0, Number(lightsCost) || 0) +
    Math.max(0, Number(trophiesOtherCost) || 0);

  const grossIncome = fee * playersN + sponsor;
  const marginPct = Math.max(0, Math.min(80, Number(organizerMarginPct) || 0));
  const netBeforeMargin = grossIncome - totalCosts;
  const organizerReserve = netBeforeMargin > 0 ? Math.round((netBeforeMargin * marginPct) / 100) : 0;
  const prizePool = Math.max(0, netBeforeMargin - organizerReserve);

  const round10 = (v) => Math.max(0, Math.floor(v / 10) * 10);
  let champCash = 0;
  let finalistCash = 0;
  let semisCash = 0;

  if (prizePool >= 20) {
    if (splitMode === '60_25_15') {
      champCash = round10(prizePool * 0.6);
      finalistCash = round10(prizePool * 0.25);
      semisCash = round10((prizePool - champCash - finalistCash) / 2);
    } else {
      champCash = round10(prizePool * 0.7);
      finalistCash = round10(prizePool - champCash);
    }
  }

  const breakEvenPlayers = fee > 0 ? Math.ceil(Math.max(0, totalCosts - sponsor) / fee) : 0;
  const deficit = netBeforeMargin < 0 ? Math.abs(netBeforeMargin) : 0;

  return {
    grossIncome,
    estMatches,
    courtTotal,
    totalCosts,
    netBeforeMargin,
    organizerReserve,
    prizePool,
    champCash,
    finalistCash,
    semisCash,
    breakEvenPlayers,
    deficit,
    isProfitable: netBeforeMargin >= 0,
  };
}

export function getPeruTodayIso() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}

export function computeDaysLeftInfo(deadlineIso) {
  if (!deadlineIso) return null;
  const clean = String(deadlineIso).slice(0, 10);
  const todayIso = getPeruTodayIso();
  const d1 = new Date(`${todayIso}T00:00:00Z`).getTime();
  const d2 = new Date(`${clean}T00:00:00Z`).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2)) return null;
  const diffDays = Math.round((d2 - d1) / 86400000);
  const [y, m, d] = clean.split('-');
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const pretty = `${Number(d)} ${months[Math.max(0, Math.min(11, Number(m) - 1))]}. ${y}`;
  if (diffDays < 0) return { label: 'Plazo vencido', pretty, expired: true, diffDays };
  if (diffDays === 0) return { label: 'Vence hoy', pretty, expired: false, diffDays: 0 };
  if (diffDays === 1) return { label: 'Falta 1 día', pretty, expired: false, diffDays: 1 };
  return { label: `Faltan ${diffDays} días`, pretty, expired: false, diffDays };
}

/* ==========================================================================
   MOTOR DE ELEGIBILIDAD POR RANKING Y SORTEO INDEPENDIENTE POR CATEGORÍA
   Regla oficial del tenis peruano (TOTAL TENIS):
   - Puedes jugar tu propia categoría o subir a una superior (nunca bajar).
   - Damas es exclusivo para división Damas; +40 Senior exige edad >= 40.
   - Cada categoría es un cuadro independiente con su propio sorteo y estado.
   ========================================================================== */
export function getPlayerRankTier(points = 0) {
  const pts = Number(points) || 0;
  if (pts >= 5000) return 5; // 2ª Libre / 1ª
  if (pts >= 4000) return 4; // 3ª Cat.
  if (pts >= 3000) return 3; // 4ª Cat.
  if (pts >= 2000) return 2; // 5ª A
  if (pts >= 1000) return 1; // 5ª B
  return 0; // 5ª P / Noveles
}

export function parseTournamentCategoryMeta(label = '') {
  const s = String(label || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Ejes ortogonales independientes (permite "Noveles Damas", "3ª Damas", "4ª +40")
  const division =
    s.includes('damas') || s.includes('femenin')
      ? 'DAMAS'
      : s.includes('varon') || s.includes('masculin')
      ? 'VARONES'
      : 'ANY';

  const seniorOnly = s.includes('+40') || s.includes('senior') || s.includes('veteran');

  let tier = null;
  if (s.includes('1a') || s.includes('1ª') || s.includes('primera') || s.includes('2a') || s.includes('2ª') || s.includes('segunda')) {
    tier = 5;
  } else if (s.includes('3a') || s.includes('3ª') || s.includes('tercera')) {
    tier = 4;
  } else if (s.includes('4a') || s.includes('4ª') || s.includes('cuarta')) {
    tier = 3;
  } else if (s.includes('5a a') || s.includes('5ª a') || s === '5a' || s.includes('plata')) {
    tier = 2;
  } else if (s.includes('5a b') || s.includes('5ª b') || s === '5b' || s.includes('bronce')) {
    tier = 1;
  } else if (
    s.includes('novel') ||
    s.includes('5a p') ||
    s.includes('5ª p') ||
    s.includes('principiante') ||
    s.includes('iniciacion')
  ) {
    tier = 0;
  }

  const kind =
    tier !== null
      ? 'RANKED'
      : division === 'DAMAS'
      ? 'DAMAS'
      : seniorOnly
      ? 'SENIOR'
      : 'OPEN';

  return { kind, tier, division, seniorOnly };
}

export function getPlayerCalibrationCount(player) {
  if (!player) return 0;
  if (player.calibrationPlayed !== undefined && player.calibrationPlayed !== null) {
    return Number(player.calibrationPlayed) || 0;
  }
  return (Number(player.wins) || 0) + (Number(player.losses) || 0);
}

export function isPlayerCalibrating(player) {
  if (!player || player.isTutorOnly) return false;
  return getPlayerCalibrationCount(player) < CALIBRATION_MIN_MATCHES;
}

export function evaluateCategoryEligibility(catObj, player, tournament = null, playersMap = null) {
  const hasPlayersMap = Boolean(playersMap && Object.keys(playersMap).length > 0);
  const rawIds = Array.from(new Set((catObj?.participantsIds || []).filter(Boolean)));
  const validEnrolled = hasPlayersMap ? rawIds.filter((id) => Boolean(playersMap[id])) : rawIds;
  const rawPending = Array.from(new Set((catObj?.pendingPaymentIds || []).filter(Boolean)));
  const drawSize = Number(catObj?.drawSize) || Number(tournament?.drawSize) || 16;
  const spotsLeft = Math.max(0, drawSize - validEnrolled.length);
  const isDrawn = Boolean(catObj?.drawLocked);
  const isManualClosed = Boolean(catObj?.inscriptionsClosed);
  const proRaw = tournament?.bracketResults?._pro || {};
  const deadlineInfo = proRaw.inscriptionDeadline ? computeDaysLeftInfo(proRaw.inscriptionDeadline) : null;
  const meta = parseTournamentCategoryMeta(catObj?.label || '');
  const playerTier = player ? getPlayerRankTier(player.points) : null;
  const playerCatName = player ? getCategoryByPoints(player.points)?.name || '' : '';
  const isPrimaryMatch =
    Boolean(player) &&
    ((meta.tier !== null && playerTier === meta.tier) ||
      (meta.tier === null && meta.division === 'DAMAS' && String(player.division || '').toLowerCase() === 'damas'));

  const baseObj = {
    isPrimary: isPrimaryMatch,
    isPlayUp: false,
    spotsLeft,
    enrolledCount: validEnrolled.length,
    drawSize,
    meta,
  };

  if (player?.id && rawIds.includes(player.id)) {
    return { ...baseObj, allowed: false, code: 'ALREADY_ENROLLED', reason: 'Ya inscrito' };
  }
  if (player?.id && rawPending.includes(player.id)) {
    return { ...baseObj, allowed: false, code: 'ALREADY_PENDING', reason: 'En verificación' };
  }
  if (isDrawn) {
    return { ...baseObj, allowed: false, code: 'DRAWN', reason: 'Cuadro sorteado' };
  }
  if (isManualClosed || deadlineInfo?.expired || tournament?.status === 'FINISHED') {
    return { ...baseObj, allowed: false, code: 'CLOSED', reason: 'Inscripciones cerradas' };
  }
  if (spotsLeft <= 0) {
    return { ...baseObj, allowed: false, code: 'FULL', reason: 'Cuadro lleno', spotsLeft: 0 };
  }

  if (player) {
    if (player.isTutorOnly) {
      return {
        ...baseObj,
        allowed: false,
        code: 'TUTOR_ONLY',
        reason: 'Cuenta Solo Tutor (cambia a perfil juvenil)',
        isPrimary: false,
      };
    }

    if (proRaw.tournamentScope === 'CLUB_ONLY' && tournament?.clubId) {
      if (String(player.clubId || '') !== String(tournament.clubId)) {
        return {
          ...baseObj,
          allowed: false,
          code: 'CLUB_ONLY',
          reason: `Solo socios de ${tournament.clubName || 'este club'}`,
          isPrimary: false,
        };
      }
    }

    if (proRaw.visibility !== 'PRIVATE' && isPlayerCalibrating(player)) {
      const played = getPlayerCalibrationCount(player);
      return {
        ...baseObj,
        allowed: false,
        code: 'CALIBRATING',
        reason: `Calibrando (${played}/${CALIBRATION_MIN_MATCHES} PJ)`,
        isPrimary: false,
      };
    }

    if (meta.division === 'DAMAS') {
      const div = String(player.division || '').trim().toLowerCase();
      if (div !== 'damas') {
        return { ...baseObj, allowed: false, code: 'DIVISION_MISMATCH', reason: 'Solo Damas', isPrimary: false };
      }
    } else if (meta.division === 'VARONES') {
      const div = String(player.division || '').trim().toLowerCase();
      if (div === 'damas') {
        return { ...baseObj, allowed: false, code: 'DIVISION_MISMATCH', reason: 'Solo Varones', isPrimary: false };
      }
    }

    if (meta.seniorOnly) {
      const age = Number(player.age) || 0;
      if (age > 0 && age < 40) {
        return { ...baseObj, allowed: false, code: 'AGE_LIMIT', reason: 'Solo +40 años', isPrimary: false };
      }
    }

    if (meta.tier !== null) {
      if (playerTier > meta.tier) {
        return {
          ...baseObj,
          allowed: false,
          code: 'RANK_TOO_HIGH',
          reason: `Eres ${playerCatName}`,
          isPrimary: false,
        };
      }
      return {
        ...baseObj,
        allowed: true,
        code: 'OK',
        reason: '',
        isPrimary: playerTier === meta.tier,
        isPlayUp: playerTier < meta.tier,
      };
    }
  }

  return { ...baseObj, allowed: true, code: 'OK', reason: '' };
}

export function isPlayerOverqualifiedForCategory(catObj, player) {
  if (!catObj || !player) return false;
  const meta = parseTournamentCategoryMeta(catObj.label || '');
  // Respeta la foto de puntaje al inscribirse (si subió de nivel ganando partidos del torneo, NO es trampa)
  const snapPoints =
    catObj.enrolledPointsMap && catObj.enrolledPointsMap[player.id] !== undefined
      ? Number(catObj.enrolledPointsMap[player.id])
      : Number(player.points);
  if (meta.division === 'DAMAS' && String(player.division || '').trim().toLowerCase() !== 'damas') {
    return true;
  }
  if (meta.seniorOnly && Number(player.age) > 0 && Number(player.age) < 40) {
    return true;
  }
  if (meta.tier !== null) {
    return getPlayerRankTier(snapPoints) > meta.tier;
  }
  return false;
}

function fisherYatesShuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/* Generador Oficial de Sorteo por Categoría (4 / 8 / 16 / 32 + Triangular/Grupos 3-8)
   - Cuadro 32: 8 cabezas de serie (#1/#2 mitades opuestas, #3/#4 cuartos opuestos, #5-#8 octavos opuestos).
   - Cuadro 16 y 8: 4 cabezas de serie; Cuadro 4: 2 cabezas de serie.
   - Los BYEs se asignan primero a cabezas de serie y NUNCA dos BYEs se enfrentan entre sí.
   - Modo GROUP_STAGE (Triangular 3-5 o 2 Grupos 6-8): todos contra todos garantizando mínimo 2-3 partidos. */
export function generateOfficialCategoryDraw(
  participantIds = [],
  playersMap = {},
  configuredMax = 16,
  method = 'SEEDED_RANDOM',
  stageMode = 'KNOCKOUT'
) {
  const uniqIds = Array.from(new Set((participantIds || []).filter(Boolean)));
  const count = uniqIds.length;

  // Modo Triangular / Fase de Grupos (auto-activado si count === 3 o si Director eligió GROUP_STAGE para 3-8)
  if (count === 3 || (stageMode === 'GROUP_STAGE' && count >= 3 && count <= 8)) {
    const byElo = [...uniqIds].sort(
      (a, b) => (Number(playersMap[b]?.points) || 0) - (Number(playersMap[a]?.points) || 0)
    );
    const ordered = method === 'PURE_RANDOM' ? fisherYatesShuffle(uniqIds) : byElo;
    const seedMap = {};
    if (method !== 'PURE_RANDOM') {
      byElo.slice(0, Math.min(4, count)).forEach((id, i) => {
        seedMap[id] = i + 1;
      });
    }

    let groups = [];
    if (count <= 5) {
      groups = [{ id: 'G1', label: count === 3 ? 'Triangular Único' : 'Grupo Único', playerIds: ordered }];
    } else {
      // Distribución serpiente (#1,#4,#5,#8 en A | #2,#3,#6,#7 en B) para balance real
      const gA = [];
      const gB = [];
      ordered.forEach((pid, idx) => {
        const block = Math.floor(idx / 2);
        const goA = block % 2 === 0 ? idx % 2 === 0 : idx % 2 === 1;
        if (goA) gA.push(pid);
        else gB.push(pid);
      });
      groups = [
        { id: 'GA', label: 'Grupo A', playerIds: gA },
        { id: 'GB', label: 'Grupo B', playerIds: gB },
      ];
    }

    return {
      stageMode: 'GROUP_STAGE',
      drawSize: count,
      slots: ordered,
      groups,
      seedMap,
      method,
      seededAt: new Date().toISOString(),
    };
  }

  const maxDraw =
    Number(configuredMax) === 4
      ? 4
      : Number(configuredMax) === 8
      ? 8
      : Number(configuredMax) === 32
      ? 32
      : 16;

  let drawSize = maxDraw;
  if (count <= 4) drawSize = 4;
  else if (count <= 8 && maxDraw >= 8) drawSize = 8;
  else if (count <= 16 && maxDraw >= 16) drawSize = 16;
  else drawSize = 32;

  const byeCount = Math.max(0, drawSize - count);
  const slots = Array(drawSize).fill(null);
  const seedMap = {};

  if (method === 'PURE_RANDOM') {
    const shuffled = fisherYatesShuffle(uniqIds);
    const matchCount = drawSize / 2;
    const byeMatchIndices = fisherYatesShuffle(Array.from({ length: matchCount }, (_, i) => i)).slice(
      0,
      byeCount
    );
    const byeSet = new Set(byeMatchIndices);
    let cursor = 0;
    for (let m = 0; m < matchCount; m += 1) {
      if (byeSet.has(m)) {
        slots[m * 2] = shuffled[cursor++] || null;
        slots[m * 2 + 1] = '__BYE__';
      } else {
        slots[m * 2] = shuffled[cursor++] || null;
        slots[m * 2 + 1] = shuffled[cursor++] || null;
      }
    }
    return {
      stageMode: 'KNOCKOUT',
      drawSize,
      slots,
      groups: [],
      seedMap,
      method: 'PURE_RANDOM',
      seededAt: new Date().toISOString(),
    };
  }

  // SEEDED_RANDOM: cabezas de serie ATP/FDPT + azar en el resto
  const byElo = [...uniqIds].sort(
    (a, b) => (Number(playersMap[b]?.points) || 0) - (Number(playersMap[a]?.points) || 0)
  );
  const numSeeds =
    drawSize >= 32
      ? Math.min(8, count)
      : drawSize >= 8
      ? Math.min(4, count)
      : Math.min(2, count);
  const seeds = byElo.slice(0, numSeeds);
  const unseeded = fisherYatesShuffle(byElo.slice(numSeeds));

  const placedMatches = [];
  if (drawSize === 32) {
    // 16 partidos en R32: #1 en M0 (arriba), #2 en M15 (abajo), #3/#4 en M4 y M11 (cuartos opuestos),
    // #5-#8 sorteados en M3, M7, M8, M12 (octavos opuestos)
    if (seeds[0]) { slots[0 * 2] = seeds[0]; seedMap[seeds[0]] = 1; placedMatches.push(0); }
    if (seeds[1]) { slots[15 * 2] = seeds[1]; seedMap[seeds[1]] = 2; placedMatches.push(15); }
    const qAnchors = fisherYatesShuffle([4, 11]);
    if (seeds[2]) { slots[qAnchors[0] * 2] = seeds[2]; seedMap[seeds[2]] = 3; placedMatches.push(qAnchors[0]); }
    if (seeds[3]) { slots[qAnchors[1] * 2] = seeds[3]; seedMap[seeds[3]] = 4; placedMatches.push(qAnchors[1]); }
    const eAnchors = fisherYatesShuffle([3, 7, 8, 12]);
    for (let sIdx = 4; sIdx < numSeeds; sIdx += 1) {
      const mIdx = eAnchors[sIdx - 4];
      slots[mIdx * 2] = seeds[sIdx];
      seedMap[seeds[sIdx]] = sIdx + 1;
      placedMatches.push(mIdx);
    }
  } else {
    const seedAnchorMatches = drawSize === 16 ? [0, 7, 4, 3] : drawSize === 8 ? [0, 3, 2, 1] : [0, 1];
    if (seeds[0]) {
      slots[seedAnchorMatches[0] * 2] = seeds[0];
      seedMap[seeds[0]] = 1;
      placedMatches.push(seedAnchorMatches[0]);
    }
    if (seeds[1]) {
      slots[seedAnchorMatches[1] * 2] = seeds[1];
      seedMap[seeds[1]] = 2;
      placedMatches.push(seedAnchorMatches[1]);
    }
    if (numSeeds >= 4) {
      const midAnchors = fisherYatesShuffle([seedAnchorMatches[2], seedAnchorMatches[3]]);
      slots[midAnchors[0] * 2] = seeds[2];
      seedMap[seeds[2]] = 3;
      placedMatches.push(midAnchors[0]);
      slots[midAnchors[1] * 2] = seeds[3];
      seedMap[seeds[3]] = 4;
      placedMatches.push(midAnchors[1]);
    } else if (seeds[2]) {
      slots[seedAnchorMatches[2] * 2] = seeds[2];
      seedMap[seeds[2]] = 3;
      placedMatches.push(seedAnchorMatches[2]);
    }
  }

  const matchCount = drawSize / 2;
  const remainingMatches = fisherYatesShuffle(
    Array.from({ length: matchCount }, (_, i) => i).filter((m) => !placedMatches.includes(m))
  );
  const byeOrderMatches = [...placedMatches, ...remainingMatches].slice(0, byeCount);
  byeOrderMatches.forEach((m) => {
    slots[m * 2 + 1] = '__BYE__';
  });

  let uCursor = 0;
  for (let i = 0; i < drawSize; i += 1) {
    if (slots[i] === null && uCursor < unseeded.length) {
      slots[i] = unseeded[uCursor++];
    }
  }

  return {
    stageMode: 'KNOCKOUT',
    drawSize,
    slots,
    groups: [],
    seedMap,
    method: 'SEEDED_RANDOM',
    seededAt: new Date().toISOString(),
  };
}

/* Limpieza en cascada cuando el Director corrige el ganador de una ronda anterior (#17) */
export function clearDownstreamMatchesForEdit(matchesMap = {}, catId, editedMatchId) {
  const next = { ...(matchesMap || {}) };
  if (!catId || !editedMatchId) return next;
  const cascadeFrom = (mid) => {
    const parts = String(mid).split('-');
    const prefix = parts[0];
    const num = Number(parts[1]) || 1;
    let nextId = null;
    if (prefix === 'R32') nextId = `R16-${Math.ceil(num / 2)}`;
    else if (prefix === 'R16') nextId = `QF-${Math.ceil(num / 2)}`;
    else if (prefix === 'QF') nextId = `SF-${Math.ceil(num / 2)}`;
    else if (prefix === 'SF') nextId = 'FINAL';
    else if (prefix === 'CONS') nextId = `CONS_SF-${Math.ceil(num / 2)}`;
    else if (prefix === 'CONS_SF') nextId = 'CONS_FINAL';
    if (!nextId) return;
    const key = `${catId}__${nextId}`;
    if (next[key]) {
      delete next[key];
    }
    cascadeFrom(nextId);
  };
  cascadeFrom(editedMatchId);
  return next;
}

function matchPlayerToCategoryIndex(categories, playerObj) {
  if (!Array.isArray(categories) || categories.length === 0) return 0;
  if (!playerObj) return 0;
  const catName = String(getCategoryByPoints(playerObj.points)?.name || '').trim().toLowerCase();
  const division = String(playerObj.division || '').trim().toLowerCase();

  const exactIdx = categories.findIndex((c) => {
    const lbl = String(c?.label || '').trim().toLowerCase();
    return Boolean(lbl && (catName === lbl || catName.startsWith(lbl) || lbl.startsWith(catName)));
  });
  if (exactIdx >= 0) return exactIdx;

  if (division === 'damas') {
    const dIdx = categories.findIndex((c) => String(c?.label || '').toLowerCase().includes('damas'));
    if (dIdx >= 0) return dIdx;
  }
  return 0;
}

export function getTournamentProConfig(t, playersMap = null) {
  const raw = t?.bracketResults?._pro || {};
  const visibility = raw.visibility === 'PRIVATE' ? 'PRIVATE' : 'PUBLIC';
  const matchFormat = MATCH_FORMATS[raw.matchFormat] ? raw.matchFormat : 'BEST_3';
  const modality = raw.modality === 'FLEXIBLE' ? 'FLEXIBLE' : 'PRESENCIAL';

  const rawCategories =
    Array.isArray(raw.categories) && raw.categories.length > 0 ? raw.categories : null;

  let categories = rawCategories
    ? rawCategories.map((c, idx) => ({
        ...c,
        id: c.id || `cat-${idx + 1}`,
        label: c.label || (visibility === 'PRIVATE' ? 'Cuadro Único' : `Cat. ${idx + 1}`),
        drawSize: Number(c.drawSize) || Number(t?.drawSize) || 16,
        entryFee:
          c.entryFee !== undefined && c.entryFee !== null && !Number.isNaN(Number(c.entryFee))
            ? Math.max(0, Number(c.entryFee))
            : Math.max(0, Number(t?.entryFee) || 0),
        matchFormat: MATCH_FORMATS[c.matchFormat] ? c.matchFormat : matchFormat,
        stageMode: c.stageMode === 'GROUP_STAGE' ? 'GROUP_STAGE' : 'KNOCKOUT',
        groups: Array.isArray(c.groups) ? c.groups : [],
        drawLocked: Boolean(c.drawLocked || (rawCategories.length === 1 && raw.drawLocked)),
        inscriptionsClosed: Boolean(c.inscriptionsClosed),
        drawMethod: c.drawMethod || '',
        drawSeededAt: c.drawSeededAt || null,
        drawSlots: Array.isArray(c.drawSlots) ? [...c.drawSlots] : null,
        seedMap: c.seedMap && typeof c.seedMap === 'object' ? { ...c.seedMap } : {},
        enrolledPointsMap:
          c.enrolledPointsMap && typeof c.enrolledPointsMap === 'object'
            ? { ...c.enrolledPointsMap }
            : {},
        prizes: c.prizes && typeof c.prizes === 'object' ? { ...c.prizes } : null,
        gemRewards:
          c.gemRewards && typeof c.gemRewards === 'object'
            ? {
                champion: Math.max(0, Number(c.gemRewards.champion) || 0),
                finalist: Math.max(0, Number(c.gemRewards.finalist) || 0),
                awardedAt: c.gemRewards.awardedAt || null,
              }
            : null,
        waitlistIds: Array.from(
          new Set(Array.isArray(c.waitlistIds) ? c.waitlistIds.filter(Boolean) : [])
        ),
        participantsIds: Array.from(
          new Set(Array.isArray(c.participantsIds) ? c.participantsIds.filter(Boolean) : [])
        ),
        pendingPaymentIds: Array.from(
          new Set(Array.isArray(c.pendingPaymentIds) ? c.pendingPaymentIds.filter(Boolean) : [])
        ),
        roundDeadlines:
          c.roundDeadlines && typeof c.roundDeadlines === 'object' ? { ...c.roundDeadlines } : {},
      }))
    : [
        {
          id: 'cat-main',
          label: visibility === 'PRIVATE' ? 'Cuadro Único' : t?.categoryLabel || 'Abierto',
          drawSize: Number(t?.drawSize) === 4 ? 4 : Number(t?.drawSize) === 8 ? 8 : 16,
          drawLocked: Boolean(raw.drawLocked || t?.status === 'IN_PLAY' || t?.status === 'FINISHED'),
          drawMethod: raw.drawMethod || '',
          drawSeededAt: raw.drawSeededAt || null,
          drawSlots: Array.isArray(raw.drawSlots) ? [...raw.drawSlots] : null,
          seedMap: raw.seedMap && typeof raw.seedMap === 'object' ? { ...raw.seedMap } : {},
          participantsIds: Array.from(
            new Set(Array.isArray(t?.participantsIds) ? t.participantsIds.filter(Boolean) : [])
          ),
          pendingPaymentIds: Array.from(
            new Set(Array.isArray(t?.pendingPaymentIds) ? t.pendingPaymentIds.filter(Boolean) : [])
          ),
          roundDeadlines: raw.roundDeadlines ? { ...raw.roundDeadlines } : {},
        },
      ];

  // Auto-reconciliación determinista: cualquier jugador aprobado en `participantsIds` raíz
  // aparece en su categoría real y sale de pendientes inmediatamente.
  const rootApproved = Array.from(
    new Set(Array.isArray(t?.participantsIds) ? t.participantsIds.filter(Boolean) : [])
  );
  rootApproved.forEach((pid) => {
    const alreadyInCat = categories.some((c) => c.participantsIds.includes(pid));
    if (alreadyInCat) {
      categories.forEach((c) => {
        if (c.participantsIds.includes(pid) && c.pendingPaymentIds.includes(pid)) {
          c.pendingPaymentIds = c.pendingPaymentIds.filter((id) => id !== pid);
        }
      });
      return;
    }
    const pendingCats = categories.filter((c) => c.pendingPaymentIds.includes(pid));
    if (pendingCats.length > 0) {
      pendingCats.forEach((c) => {
        c.pendingPaymentIds = c.pendingPaymentIds.filter((id) => id !== pid);
        c.participantsIds = Array.from(new Set([...c.participantsIds, pid]));
      });
    } else {
      const pObj = playersMap && playersMap[pid] ? playersMap[pid] : null;
      const targetIdx = matchPlayerToCategoryIndex(categories, pObj);
      if (categories[targetIdx]) {
        categories[targetIdx].participantsIds = Array.from(
          new Set([...categories[targetIdx].participantsIds, pid])
        );
      }
    }
  });

  const rootPending = Array.from(
    new Set(Array.isArray(t?.pendingPaymentIds) ? t.pendingPaymentIds.filter(Boolean) : [])
  );
  rootPending.forEach((pid) => {
    if (rootApproved.includes(pid)) return;
    const alreadyTracked = categories.some(
      (c) => c.participantsIds.includes(pid) || c.pendingPaymentIds.includes(pid)
    );
    if (!alreadyTracked) {
      const pObj = playersMap && playersMap[pid] ? playersMap[pid] : null;
      const targetIdx = matchPlayerToCategoryIndex(categories, pObj);
      if (categories[targetIdx]) {
        categories[targetIdx].pendingPaymentIds = Array.from(
          new Set([...categories[targetIdx].pendingPaymentIds, pid])
        );
      }
    }
  });

  return {
    visibility,
    accessCode: String(raw.accessCode || '').toUpperCase(),
    creatorId: raw.creatorId || null,
    creatorName: raw.creatorName || '',
    directorId: raw.directorId || null,
    directorName: raw.directorName || '',
    organizerName: raw.organizerName || t?.clubName || 'TOTAL TENIS · Organización Oficial',
    commissionWhatsapp: raw.commissionWhatsapp || '',
    modality,
    matchFormat,
    rulesText:
      raw.rulesText ||
      (modality === 'FLEXIBLE'
        ? 'Torneo descentralizado: cada jugador pacta hora con su rival antes de la fecha límite de la ronda, avisa a la comisión para separar cancha y reporta el resultado.'
        : 'Presentarse 15 minutos antes de la hora programada. Tolerancia máxima de 15 min antes de W.O.'),
    inscriptionDeadline: raw.inscriptionDeadline || '',
    paymentConfig: raw.paymentConfig || {
      mode: 'TOTAL_TENIS',
      yapePlin: APP_CONFIG.paymentYapePlin || '964 812 340',
      holder: APP_CONFIG.paymentHolder || 'TOTAL TENIS · Organización Oficial',
      bankName: APP_CONFIG.paymentBank || 'BCP Soles',
      bankAccount: APP_CONFIG.paymentBankAccount || '355-98412031-0-42',
    },
    categories,
    discipline: raw.discipline === 'DOUBLES' ? 'DOUBLES' : 'SINGLES',
    tournamentScope: raw.tournamentScope === 'CLUB_ONLY' ? 'CLUB_ONLY' : 'OPEN',
    startDate: raw.startDate || '',
    endDate: raw.endDate || '',
    gemRewards:
      raw.gemRewards && typeof raw.gemRewards === 'object'
        ? {
            champion: Math.max(0, Number(raw.gemRewards.champion) || 0),
            finalist: Math.max(0, Number(raw.gemRewards.finalist) || 0),
          }
        : null,
    financialPlan: raw.financialPlan && typeof raw.financialPlan === 'object' ? raw.financialPlan : null,
    playerSnapshots:
      raw.playerSnapshots && typeof raw.playerSnapshots === 'object' ? { ...raw.playerSnapshots } : {},
    gallery: Array.isArray(raw.gallery) ? raw.gallery : [],
    matches: raw.matches && typeof raw.matches === 'object' ? raw.matches : {},
    createdAt: raw.createdAt || null,
    drawLocked: Boolean(raw.drawLocked),
  };
}

/* Fuente única de verdad para conteo real de cupos e inscritos (tarjeta + modal + Admin) */
export function getTournamentEnrollmentSummary(t, playersMap = null) {
  const pro = getTournamentProConfig(t, playersMap);
  const categories = pro.categories || [];
  const hasPlayersMap = Boolean(playersMap && Object.keys(playersMap).length > 0);
  const resolveValidIds = (ids) => {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    return hasPlayersMap ? uniq.filter((id) => Boolean(playersMap[id])) : uniq;
  };

  let totalCapacity = 0;
  let totalCategoryEntries = 0;
  const uniqueEnrolled = new Set();
  const uniquePending = new Set();

  categories.forEach((c) => {
    const cap = Number(c.drawSize) || Number(t?.drawSize) || 16;
    totalCapacity += cap;
    const validEnrolled = resolveValidIds(c.participantsIds);
    const validPending = resolveValidIds(c.pendingPaymentIds);
    totalCategoryEntries += validEnrolled.length;
    validEnrolled.forEach((id) => uniqueEnrolled.add(id));
    validPending.forEach((id) => {
      if (!uniqueEnrolled.has(id)) uniquePending.add(id);
    });
  });

  const safeCapacity = Math.max(1, totalCapacity || Number(t?.drawSize) || 16);
  const enrolledCount = totalCategoryEntries;
  const spotsLeft = Math.max(0, safeCapacity - enrolledCount);
  const fillPct = Math.min(100, Math.round((enrolledCount / safeCapacity) * 100));

  const matchesObj = pro.matches || {};
  const categoryBreakdown = categories.map((c) => {
    const cap = Number(c.drawSize) || Number(t?.drawSize) || 16;
    const validEnrolled = resolveValidIds(c.participantsIds);
    const validPending = resolveValidIds(c.pendingPaymentIds);
    const left = Math.max(0, cap - validEnrolled.length);
    const finalSaved = matchesObj[`${c.id}__FINAL`];
    const isFinished = Boolean(finalSaved && finalSaved.winnerSide);
    const isDrawn = Boolean(c.drawLocked);
    const state = isFinished ? 'FINISHED' : isDrawn ? 'IN_PLAY' : left === 0 ? 'FULL' : 'OPEN';
    return {
      id: c.id,
      label: c.label,
      drawSize: cap,
      enrolledCount: validEnrolled.length,
      pendingCount: validPending.length,
      spotsLeft: left,
      fillPct: Math.min(100, Math.round((validEnrolled.length / Math.max(1, cap)) * 100)),
      drawLocked: isDrawn,
      state,
      enrolledIds: validEnrolled,
      pendingIds: validPending,
    };
  });

  const openCategoriesCount = categoryBreakdown.filter((c) => c.state === 'OPEN').length;

  return {
    enrolledCount,
    uniquePlayersCount: uniqueEnrolled.size,
    totalCapacity: safeCapacity,
    spotsLeft,
    fillPct,
    categoriesCount: categories.length,
    openCategoriesCount,
    enrolledIds: Array.from(uniqueEnrolled),
    pendingIds: Array.from(uniquePending),
    categoryBreakdown,
  };
}

export function isPrivateTournament(t) {
  return getTournamentProConfig(t).visibility === 'PRIVATE';
}

export function isPrivateRoomExpired(t) {
  if (!isPrivateTournament(t)) return false;
  if (t?.status === 'FINISHED') return false;
  const pro = getTournamentProConfig(t);
  if (pro.drawLocked) return false;
  if (!pro.createdAt) return false;
  const ageDays = (Date.now() - new Date(pro.createdAt).getTime()) / 86400000;
  if (Number.isNaN(ageDays) || ageDays < 7) return false;
  const totalEnrolled = pro.categories.reduce(
    (sum, c) => sum + (Array.isArray(c.participantsIds) ? c.participantsIds.length : 0),
    0
  );
  // Solo expira si pasó 7 días y nunca juntó siquiera 3 jugadores (salas listas/llenas jamás se ocultan)
  return totalEnrolled < 3;
}

export function isTournamentDirector(t, currentUser, isAdmin) {
  if (isAdmin) return true;
  if (!currentUser?.id || !t) return false;
  const pro = getTournamentProConfig(t);
  if (pro.visibility === 'PRIVATE') return pro.creatorId === currentUser.id;
  return Boolean(pro.directorId && pro.directorId === currentUser.id);
}

/* ==========================================================================
   MOTOR DE MARCADOR EN VIVO PARA TORNEOS (LONG SET 9 | FAST 4 | 3 SETS+STB)
   ========================================================================== */
export function createEmptyTournamentScore(formatKey = 'BEST_3', firstServer = 'A') {
  return {
    format: MATCH_FORMATS[formatKey] ? formatKey : 'BEST_3',
    sets: [{ a: 0, b: 0 }],
    ptA: 0,
    ptB: 0,
    inTiebreak: false,
    tbA: 0,
    tbB: 0,
    serverSide: firstServer === 'B' ? 'B' : 'A',
    tbStartServer: firstServer === 'B' ? 'B' : 'A',
    history: [],
  };
}

function formatSingleSetScore(s, idx, fmt) {
  if (fmt === 'BEST_3' && idx === 2) {
    return `[${s.a}-${s.b}]`;
  }
  if (s.tb && typeof s.tb.a === 'number' && typeof s.tb.b === 'number') {
    const loserTb = Math.min(s.tb.a, s.tb.b);
    return `${s.a}-${s.b}(${loserTb})`;
  }
  return `${s.a}-${s.b}`;
}

export function formatTournamentLiveScore(scoreObj) {
  if (!scoreObj || !Array.isArray(scoreObj.sets)) return '';
  const fmt = scoreObj.format || 'BEST_3';
  const setsStr = scoreObj.sets
    .map((s, idx) =>
      fmt === 'BEST_3' && idx === 2 ? `[STB ${s.a}-${s.b}]` : formatSingleSetScore(s, idx, fmt)
    )
    .join(', ');
  if (scoreObj.inTiebreak) {
    return `${setsStr} [TB ${scoreObj.tbA}-${scoreObj.tbB}]`;
  }
  if (fmt === 'BEST_3' && scoreObj.sets.length === 3) {
    return setsStr;
  }
  const pA = Number(scoreObj.ptA) || 0;
  const pB = Number(scoreObj.ptB) || 0;
  if (pA === 0 && pB === 0) return setsStr;
  let ptLabel = '';
  if (pA >= 3 && pB >= 3) {
    if (pA === pB) ptLabel = '40-40';
    else ptLabel = pA > pB ? 'AD-40' : '40-AD';
  } else {
    ptLabel = `${POINT_SEQ[Math.min(3, pA)]}-${POINT_SEQ[Math.min(3, pB)]}`;
  }
  return `${setsStr} (${ptLabel})`;
}

export function evaluateTournamentWinner(scoreObj) {
  if (!scoreObj || !Array.isArray(scoreObj.sets) || scoreObj.sets.length === 0) {
    return { finished: false, winnerSide: null, summary: '' };
  }
  const fmt = scoreObj.format || 'BEST_3';
  const sets = scoreObj.sets;

  if (fmt === 'LONG_9') {
    const s = sets[0] || { a: 0, b: 0 };
    const winA = (s.a >= 9 && s.a - s.b >= 2) || (s.a === 9 && s.b === 8);
    const winB = (s.b >= 9 && s.b - s.a >= 2) || (s.b === 9 && s.a === 8);
    const sum = formatSingleSetScore(s, 0, fmt);
    if (winA || winB) {
      return { finished: true, winnerSide: winA ? 'A' : 'B', summary: sum };
    }
    return { finished: false, winnerSide: null, summary: sum };
  }

  if (fmt === 'FAST_4') {
    let setsA = 0;
    let setsB = 0;
    sets.forEach((s) => {
      if ((s.a >= 4 && s.a - s.b >= 2) || (s.a === 4 && s.b === 3)) setsA += 1;
      if ((s.b >= 4 && s.b - s.a >= 2) || (s.b === 4 && s.a === 3)) setsB += 1;
    });
    const sum = sets.map((s, idx) => formatSingleSetScore(s, idx, fmt)).join(', ');
    if (setsA >= 2 || setsB >= 2) {
      return { finished: true, winnerSide: setsA >= 2 ? 'A' : 'B', summary: sum };
    }
    return { finished: false, winnerSide: null, summary: sum };
  }

  // BEST_3 (2 sets a 6 + STB a 10)
  let setsA = 0;
  let setsB = 0;
  sets.forEach((s, idx) => {
    if (idx === 2) {
      if (s.a >= 10 && s.a - s.b >= 2) setsA += 1;
      if (s.b >= 10 && s.b - s.a >= 2) setsB += 1;
    } else {
      if ((s.a >= 6 && s.a - s.b >= 2) || (s.a === 7 && (s.b === 5 || s.b === 6))) setsA += 1;
      if ((s.b >= 6 && s.b - s.a >= 2) || (s.b === 7 && (s.a === 5 || s.a === 6))) setsB += 1;
    }
  });
  const sum = sets.map((s, idx) => formatSingleSetScore(s, idx, fmt)).join(', ');
  if (setsA >= 2 || setsB >= 2) {
    return { finished: true, winnerSide: setsA >= 2 ? 'A' : 'B', summary: sum };
  }
  return { finished: false, winnerSide: null, summary: sum };
}

export function stripLiveScoreHistory(scoreObj) {
  if (!scoreObj || typeof scoreObj !== 'object') return scoreObj;
  const { history, ...clean } = scoreObj;
  return clean;
}

export function validateManualTournamentScore(rawText = '') {
  const clean = String(rawText || '').trim();
  if (!clean) return { valid: false, reason: 'Ingresa el marcador real del partido (ej. 6-4, 6-3).' };
  if (/^(W\.?O\.?|RET\.?)/i.test(clean)) return { valid: true, normalized: clean };
  const hasScorePattern = /\d+\s*-\s*\d+/.test(clean);
  if (!hasScorePattern) {
    return { valid: false, reason: 'Usa formato numérico de tenis (ej. 6-4, 6-3 o 9-6).' };
  }
  if (/7\s*-\s*7/.test(clean)) {
    return { valid: false, reason: 'Marcador imposible (7-7 no existe en tenis).' };
  }
  return { valid: true, normalized: clean };
}

export function stepTournamentLiveScore(prevRaw, action, formatKey = 'BEST_3') {
  const cur = prevRaw?.sets ? prevRaw : createEmptyTournamentScore(formatKey);
  const fmt = cur.format || formatKey || 'BEST_3';

  if (action === 'TOGGLE_SERVER') {
    return { ...cur, format: fmt, serverSide: cur.serverSide === 'B' ? 'A' : 'B' };
  }

  if (action === 'UNDO') {
    if (!Array.isArray(cur.history) || cur.history.length === 0) return cur;
    const lastSnap = cur.history[cur.history.length - 1];
    return {
      ...lastSnap,
      format: fmt,
      history: cur.history.slice(0, -1),
    };
  }

  const snapForUndo = {
    sets: cur.sets.map((s) => ({ ...s, ...(s.tb ? { tb: { ...s.tb } } : {}) })),
    ptA: cur.ptA,
    ptB: cur.ptB,
    inTiebreak: cur.inTiebreak,
    tbA: cur.tbA,
    tbB: cur.tbB,
    serverSide: cur.serverSide || 'A',
    tbStartServer: cur.tbStartServer || cur.serverSide || 'A',
  };
  const next = {
    ...snapForUndo,
    sets: cur.sets.map((s) => ({ ...s, ...(s.tb ? { tb: { ...s.tb } } : {}) })),
    format: fmt,
    // Máx. 8 pasos en memoria para mantener liviano el JSON en 4G (#64)
    history: [...(cur.history || []).slice(-7), snapForUndo],
  };

  if (evaluateTournamentWinner(next).finished) return cur;

  const awardGame = (side, tbScorePair = null) => {
    const idx = next.sets.length - 1;
    const s = next.sets[idx];
    if (side === 'A') s.a += 1;
    else s.b += 1;
    if (tbScorePair) {
      s.tb = { a: tbScorePair.a, b: tbScorePair.b };
    }
    next.ptA = 0;
    next.ptB = 0;
    const wasTb = next.inTiebreak;
    next.inTiebreak = false;
    next.tbA = 0;
    next.tbB = 0;
    next.serverSide = wasTb
      ? next.tbStartServer === 'A'
        ? 'B'
        : 'A'
      : next.serverSide === 'A'
      ? 'B'
      : 'A';

    if (fmt === 'LONG_9') {
      if (s.a === 8 && s.b === 8) {
        next.inTiebreak = true;
        next.tbStartServer = next.serverSide;
      }
      return;
    }

    if (fmt === 'FAST_4') {
      if (s.a === 3 && s.b === 3) {
        next.inTiebreak = true;
        next.tbStartServer = next.serverSide;
        return;
      }
      const setDone =
        (s.a >= 4 && s.a - s.b >= 2) ||
        (s.b >= 4 && s.b - s.a >= 2) ||
        (s.a === 4 && s.b === 3) ||
        (s.b === 4 && s.a === 3);
      if (setDone && !evaluateTournamentWinner(next).finished) {
        next.sets.push({ a: 0, b: 0 });
      }
      return;
    }

    // BEST_3
    if (idx < 2 && s.a === 6 && s.b === 6) {
      next.inTiebreak = true;
      next.tbStartServer = next.serverSide;
      return;
    }
    const setDone =
      idx === 2
        ? (s.a >= 10 && s.a - s.b >= 2) || (s.b >= 10 && s.b - s.a >= 2)
        : (s.a >= 6 && s.a - s.b >= 2) ||
          (s.b >= 6 && s.b - s.a >= 2) ||
          (s.a === 7 && s.b === 6) ||
          (s.b === 7 && s.a === 6);
    if (setDone && !evaluateTournamentWinner(next).finished) {
      next.sets.push({ a: 0, b: 0 });
      if (next.sets.length === 3) {
        next.tbStartServer = next.serverSide;
      }
    }
  };

  if (action === 'GAME_A' || action === 'GAME_B') {
    const idx = next.sets.length - 1;
    if (fmt === 'BEST_3' && idx === 2) {
      // En Super Tie-Break, suma 1 punto directo (nunca rompe el formato)
      if (action === 'GAME_A') next.sets[2].a += 1;
      else next.sets[2].b += 1;
      const tot = next.sets[2].a + next.sets[2].b;
      if (tot % 2 === 1) next.serverSide = next.serverSide === 'A' ? 'B' : 'A';
      return next;
    }
    awardGame(action === 'GAME_A' ? 'A' : 'B');
    return next;
  }

  const side = action === 'PT_A' ? 'A' : 'B';
  const idx = next.sets.length - 1;

  // Super Tie-Break 3er set (rotación de saque cada 2 puntos tras el 1er punto)
  if (fmt === 'BEST_3' && idx === 2) {
    if (side === 'A') next.sets[2].a += 1;
    else next.sets[2].b += 1;
    const tot = next.sets[2].a + next.sets[2].b;
    if (tot % 2 === 1) next.serverSide = next.serverSide === 'A' ? 'B' : 'A';
    return next;
  }

  if (next.inTiebreak) {
    if (side === 'A') next.tbA += 1;
    else next.tbB += 1;
    const tbTarget = fmt === 'FAST_4' ? 5 : 7;
    const tbWinA = next.tbA >= tbTarget && next.tbA - next.tbB >= 2;
    const tbWinB = next.tbB >= tbTarget && next.tbB - next.tbA >= 2;
    if (tbWinA || tbWinB) {
      awardGame(tbWinA ? 'A' : 'B', { a: next.tbA, b: next.tbB });
    } else if ((next.tbA + next.tbB) % 2 === 1) {
      next.serverSide = next.serverSide === 'A' ? 'B' : 'A';
    }
    return next;
  }

  if (side === 'A') next.ptA += 1;
  else next.ptB += 1;

  if (next.ptA >= 4 && next.ptA - next.ptB >= 2) {
    awardGame('A');
  } else if (next.ptB >= 4 && next.ptB - next.ptA >= 2) {
    awardGame('B');
  }

  return next;
}

/* ==========================================================================
   MOTOR DE LLAVES DINÁMICO 4 / 8 / 16 CON BYE AUTOMÁTICO POR CATEGORÍA
   ========================================================================== */
export function buildProCategoryBracket(tournament, catObj, playersMap, allPlayers) {
  const pro = getTournamentProConfig(tournament, playersMap);
  const catId = catObj?.id || pro.categories[0]?.id || 'cat-main';
  const resolvedCat =
    pro.categories.find((c) => c.id === catId) || catObj || pro.categories[0];
  const isLegacySingle =
    catId === 'cat-main' && (!tournament?.bracketResults?._pro?.categories);
  const snapshots = pro.playerSnapshots || {};

  const resolvePlayerObj = (pid, seedNum = null) => {
    if (!pid) return null;
    if (pid === '__BYE__') return { id: `BYE-${seedNum || Math.random()}`, isBye: true, name: 'BYE' };
    const live = playersMap && playersMap[pid] ? playersMap[pid] : null;
    const snap = snapshots[pid] || null;
    const base = live || (snap ? { id: pid, name: snap.name || 'Jugador', avatar: snap.avatar || '', points: Number(snap.points) || 0, _archived: true } : null);
    if (!base) return null;
    return seedNum ? { ...base, _seed: seedNum } : base;
  };

  const ids = Array.isArray(resolvedCat?.participantsIds) ? [...resolvedCat.participantsIds] : [];
  const configuredMax = Number(resolvedCat?.drawSize) || Number(tournament?.drawSize) || 16;

  const proMatches = pro.matches || {};
  const legacySaved = tournament?.bracketResults || {};
  const deadlines = resolvedCat?.roundDeadlines || {};

  const hasAnySavedMatchInCat = Object.keys(proMatches).some(
    (k) =>
      k.startsWith(`${catId}__`) &&
      proMatches[k] &&
      (proMatches[k].winnerSide ||
        proMatches[k].status === 'IN_PLAY' ||
        proMatches[k].status === 'PENDING_VALIDATION')
  );
  const isDrawn = Boolean(
    resolvedCat?.drawLocked ||
      hasAnySavedMatchInCat ||
      (isLegacySingle && (tournament?.status === 'IN_PLAY' || tournament?.status === 'FINISHED'))
  );
  const seedMap = resolvedCat?.seedMap || {};
  const enrolledPlayers = ids.map((id) => resolvePlayerObj(id, seedMap[id] || null)).filter(Boolean);

  const resolveMatch = (
    matchId,
    pA,
    pB,
    roundKey,
    roundLabel,
    defaultCourt,
    fallbackSourceA,
    fallbackSourceB
  ) => {
    const compositeKey = `${catId}__${matchId}`;
    const saved = proMatches[compositeKey] || (isLegacySingle ? legacySaved[matchId] : null) || {};
    const isByeA = Boolean(pA?.isBye);
    const isByeB = Boolean(pB?.isBye);

    let winnerSide = saved.winnerSide || null;
    let score = saved.score || null;
    let isAutoBye = false;

    if (!winnerSide && (isByeA || isByeB)) {
      if (pA && !isByeA && isByeB) {
        winnerSide = 'A';
        score = 'BYE';
        isAutoBye = true;
      } else if (pB && !isByeB && isByeA) {
        winnerSide = 'B';
        score = 'BYE';
        isAutoBye = true;
      }
    }

    const realA = isByeA ? null : pA;
    const realB = isByeB ? null : pB;
    const winner = winnerSide === 'A' ? realA : winnerSide === 'B' ? realB : null;
    const loser = winnerSide === 'A' ? realB : winnerSide === 'B' ? realA : null;

    let status = 'TBD';
    if (isAutoBye) status = 'BYE';
    else if (winner) status = 'FINISHED';
    else if (saved.status === 'PENDING_VALIDATION') status = 'PENDING_VALIDATION';
    else if (saved.status === 'IN_PLAY') status = 'IN_PLAY';
    else if (realA && realB) status = 'SCHEDULED';

    return {
      id: matchId,
      compositeKey,
      catId,
      roundKey,
      roundLabel,
      court: saved.court || defaultCourt,
      scheduledDate: saved.scheduledDate || '',
      scheduledTime: saved.scheduledTime || '',
      deadlineIso: saved.deadlineIso || deadlines[roundKey] || '',
      playerA: pA,
      playerB: pB,
      fallbackSourceA,
      fallbackSourceB,
      winnerSide,
      winner,
      loser,
      score,
      liveScore: saved.liveScore || null,
      judgeId: saved.judgeId || null,
      judgeName: saved.judgeName || '',
      proposedWinnerSide: saved.proposedWinnerSide || null,
      proposedScore: saved.proposedScore || '',
      proposedBy: saved.proposedBy || '',
      proposedById: saved.proposedById || '',
      proposedSource: saved.proposedSource || '',
      isWalkover: Boolean(saved.isWalkover),
      isRetired: Boolean(saved.isRetired),
      rainPaused: Boolean(saved.rainPaused),
      updatedAt: saved.updatedAt || '',
      status,
    };
  };

  /* ------------------------------------------------------------------------
     MODO A: TRIANGULAR / FASE DE GRUPOS (3 a 8 jugadores · Todos contra Todos)
     ------------------------------------------------------------------------ */
  const isGroupStage =
    resolvedCat?.stageMode === 'GROUP_STAGE' &&
    Array.isArray(resolvedCat?.groups) &&
    resolvedCat.groups.length > 0;

  if (isDrawn && isGroupStage) {
    const groupTables = [];
    const groupMatchesAll = [];

    resolvedCat.groups.forEach((grp) => {
      const gPlayers = (grp.playerIds || []).map((pid) => resolvePlayerObj(pid, seedMap[pid] || null)).filter(Boolean);
      const gMatches = [];
      let pairIdx = 0;
      for (let i = 0; i < gPlayers.length; i += 1) {
        for (let j = i + 1; j < gPlayers.length; j += 1) {
          pairIdx += 1;
          const m = resolveMatch(
            `${grp.id}-M${pairIdx}`,
            gPlayers[i],
            gPlayers[j],
            grp.id,
            grp.label,
            `Cancha ${(pairIdx % 2) + 1}`,
            'Por definir',
            'Por definir'
          );
          gMatches.push(m);
          groupMatchesAll.push(m);
        }
      }

      const statsMap = {};
      gPlayers.forEach((pl) => {
        statsMap[pl.id] = { player: pl, played: 0, wins: 0, losses: 0, pts: 0 };
      });
      gMatches.forEach((m) => {
        if (m.status !== 'FINISHED' || !m.winnerSide || !m.playerA || !m.playerB) return;
        const aId = m.playerA.id;
        const bId = m.playerB.id;
        if (statsMap[aId]) statsMap[aId].played += 1;
        if (statsMap[bId]) statsMap[bId].played += 1;
        if (m.winnerSide === 'A') {
          if (statsMap[aId]) { statsMap[aId].wins += 1; statsMap[aId].pts += 2; }
          if (statsMap[bId]) { statsMap[bId].losses += 1; }
        } else {
          if (statsMap[bId]) { statsMap[bId].wins += 1; statsMap[bId].pts += 2; }
          if (statsMap[aId]) { statsMap[aId].losses += 1; }
        }
      });

      const standings = Object.values(statsMap).sort((x, y) => {
        if (y.pts !== x.pts) return y.pts - x.pts;
        if (y.wins !== x.wins) return y.wins - x.wins;
        return (Number(y.player.points) || 0) - (Number(x.player.points) || 0);
      });

      const allGroupDone = gMatches.length > 0 && gMatches.every((m) => m.status === 'FINISHED');
      groupTables.push({
        id: grp.id,
        label: grp.label,
        standings,
        matches: gMatches,
        completed: allGroupDone,
      });
    });

    const allGroupsDone = groupTables.length > 0 && groupTables.every((g) => g.completed);
    let finalMatch = null;
    if (groupTables.length === 1) {
      const top1 = allGroupsDone ? groupTables[0].standings[0]?.player || null : null;
      const top2 = allGroupsDone ? groupTables[0].standings[1]?.player || null : null;
      finalMatch = resolveMatch(
        'FINAL',
        top1,
        top2,
        'FINAL',
        'Gran Final',
        'Cancha Central',
        '1º del Grupo',
        '2º del Grupo'
      );
    } else {
      const winA = allGroupsDone ? groupTables[0].standings[0]?.player || null : null;
      const winB = allGroupsDone ? groupTables[1].standings[0]?.player || null : null;
      finalMatch = resolveMatch(
        'FINAL',
        winA,
        winB,
        'FINAL',
        'Gran Final',
        'Cancha Central',
        '1º Grupo A',
        '1º Grupo B'
      );
    }

    const roundsOrder = [
      ...groupTables.map((g) => ({
        key: g.id,
        label: g.label,
        short: g.label,
        matches: g.matches,
      })),
      { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
    ];
    const allMatches = [...groupMatchesAll, finalMatch];
    const playedMatchesCount = allMatches.filter(
      (m) =>
        m.status === 'FINISHED' ||
        m.status === 'IN_PLAY' ||
        m.status === 'PENDING_VALIDATION'
    ).length;

    return {
      catId,
      stageMode: 'GROUP_STAGE',
      groupTables,
      drawSize: enrolledPlayers.length,
      configuredMax,
      isDrawn: true,
      drawMethod: resolvedCat?.drawMethod || '',
      drawSeededAt: resolvedCat?.drawSeededAt || null,
      playedMatchesCount,
      champion: finalMatch?.winner || null,
      roundOf32: [],
      roundOf16: [],
      quarterFinals: [],
      semiFinals: [],
      finalMatch,
      consolationMatches: [],
      consolationRounds: [],
      roundsOrder,
      allMatches,
      enrolledPlayers,
    };
  }

  /* ------------------------------------------------------------------------
     MODO B: ELIMINACIÓN DIRECTA 4 / 8 / 16 / 32 + CONSUELO COMPLETO FIJO
     ------------------------------------------------------------------------ */
  let drawSize = configuredMax;
  if (ids.length > 0 && ids.length <= 4) drawSize = 4;
  else if (ids.length > 4 && ids.length <= 8 && configuredMax >= 8) drawSize = 8;
  else if (ids.length > 8 && ids.length <= 16 && configuredMax >= 16) drawSize = 16;
  else if (ids.length > 16) drawSize = 32;
  else if (configuredMax === 4) drawSize = 4;
  else if (configuredMax === 8) drawSize = 8;
  else if (configuredMax === 32) drawSize = 32;
  else drawSize = 16;

  const savedDrawSlots =
    Array.isArray(resolvedCat?.drawSlots) && resolvedCat.drawSlots.length >= 4
      ? resolvedCat.drawSlots
      : null;

  if (savedDrawSlots) {
    drawSize =
      savedDrawSlots.length === 4
        ? 4
        : savedDrawSlots.length === 8
        ? 8
        : savedDrawSlots.length === 32
        ? 32
        : 16;
  }

  const slotPlayers = Array(drawSize).fill(null);
  if (isDrawn && savedDrawSlots) {
    for (let i = 0; i < drawSize; i += 1) {
      const token = savedDrawSlots[i];
      if (token === '__BYE__') {
        slotPlayers[i] = { id: `BYE-${i}`, isBye: true, name: 'BYE' };
      } else if (token) {
        slotPlayers[i] = resolvePlayerObj(token, seedMap[token] || null);
      } else {
        slotPlayers[i] = null;
      }
    }
  } else if (isDrawn) {
    const byeCount =
      enrolledPlayers.length >= 2 && enrolledPlayers.length < drawSize
        ? drawSize - enrolledPlayers.length
        : 0;
    if (byeCount > 0) {
      const firstRoundMatchCount = drawSize / 2;
      let cursor = 0;
      for (let m = 0; m < firstRoundMatchCount; m += 1) {
        if (m < byeCount && cursor < enrolledPlayers.length) {
          slotPlayers[m * 2] = enrolledPlayers[cursor++];
          slotPlayers[m * 2 + 1] = { id: `BYE-${m}`, isBye: true, name: 'BYE' };
        } else {
          slotPlayers[m * 2] = enrolledPlayers[cursor++] || null;
          slotPlayers[m * 2 + 1] = enrolledPlayers[cursor++] || null;
        }
      }
    } else {
      for (let i = 0; i < drawSize; i += 1) {
        slotPlayers[i] = enrolledPlayers[i] || null;
      }
    }
  }

  let roundOf32 = [];
  let roundOf16 = [];
  let quarterFinals = [];
  let semiFinals = [];

  if (drawSize === 32) {
    roundOf32 = Array.from({ length: 16 }, (_, idx) =>
      resolveMatch(
        `R32-${idx + 1}`,
        slotPlayers[idx * 2],
        slotPlayers[idx * 2 + 1],
        'R32',
        '32avos de Final',
        `Cancha ${(idx % 4) + 1}`,
        'Por definir',
        'Por definir'
      )
    );
    roundOf16 = Array.from({ length: 8 }, (_, idx) =>
      resolveMatch(
        `R16-${idx + 1}`,
        roundOf32[idx * 2]?.winner || null,
        roundOf32[idx * 2 + 1]?.winner || null,
        'R16',
        'Octavos de Final',
        `Cancha ${(idx % 3) + 1}`,
        `Ganador 32avos ${idx * 2 + 1}`,
        `Ganador 32avos ${idx * 2 + 2}`
      )
    );
    quarterFinals = Array.from({ length: 4 }, (_, idx) =>
      resolveMatch(
        `QF-${idx + 1}`,
        roundOf16[idx * 2]?.winner || null,
        roundOf16[idx * 2 + 1]?.winner || null,
        'QF',
        'Cuartos de Final',
        `Cancha ${(idx % 2) + 1}`,
        `Ganador octavos ${idx * 2 + 1}`,
        `Ganador octavos ${idx * 2 + 2}`
      )
    );
  } else if (drawSize === 16) {
    roundOf16 = Array.from({ length: 8 }, (_, idx) =>
      resolveMatch(
        `R16-${idx + 1}`,
        slotPlayers[idx * 2],
        slotPlayers[idx * 2 + 1],
        'R16',
        'Octavos de Final',
        `Cancha ${(idx % 3) + 1}`,
        'Por definir',
        'Por definir'
      )
    );
    quarterFinals = Array.from({ length: 4 }, (_, idx) =>
      resolveMatch(
        `QF-${idx + 1}`,
        roundOf16[idx * 2]?.winner || null,
        roundOf16[idx * 2 + 1]?.winner || null,
        'QF',
        'Cuartos de Final',
        `Cancha ${(idx % 2) + 1}`,
        `Ganador octavos ${idx * 2 + 1}`,
        `Ganador octavos ${idx * 2 + 2}`
      )
    );
  } else if (drawSize === 8) {
    quarterFinals = Array.from({ length: 4 }, (_, idx) =>
      resolveMatch(
        `QF-${idx + 1}`,
        slotPlayers[idx * 2],
        slotPlayers[idx * 2 + 1],
        'QF',
        'Cuartos de Final',
        `Cancha ${(idx % 2) + 1}`,
        'Por definir',
        'Por definir'
      )
    );
  }

  if (drawSize === 4) {
    semiFinals = Array.from({ length: 2 }, (_, idx) =>
      resolveMatch(
        `SF-${idx + 1}`,
        slotPlayers[idx * 2],
        slotPlayers[idx * 2 + 1],
        'SF',
        'Semifinal',
        'Cancha Central',
        'Por definir',
        'Por definir'
      )
    );
  } else {
    semiFinals = Array.from({ length: 2 }, (_, idx) =>
      resolveMatch(
        `SF-${idx + 1}`,
        quarterFinals[idx * 2]?.winner || null,
        quarterFinals[idx * 2 + 1]?.winner || null,
        'SF',
        'Semifinal',
        'Cancha Central',
        `Ganador cuartos ${idx * 2 + 1}`,
        `Ganador cuartos ${idx * 2 + 2}`
      )
    );
  }

  const finalMatch = resolveMatch(
    'FINAL',
    semiFinals[0]?.winner || null,
    semiFinals[1]?.winner || null,
    'FINAL',
    'Gran Final',
    'Cancha Central',
    'Ganador semifinal 1',
    'Ganador semifinal 2'
  );

  // Ronda Consuelo (Copa de Plata) CON POSICIONES FIJAS (jamás se corrompe al terminar partidos) + Semis + Final (#11, #37)
  const firstRoundMatches =
    drawSize === 32
      ? roundOf32
      : drawSize === 16
      ? roundOf16
      : drawSize === 8
      ? quarterFinals
      : semiFinals;
  const consolationMatches = [];
  const consolationRounds = [];
  if (tournament?.hasConsolation && isDrawn && drawSize >= 8) {
    const firstConsCount = Math.floor(firstRoundMatches.length / 2);
    const consR1 = Array.from({ length: firstConsCount }, (_, i) => {
      const mA = firstRoundMatches[i * 2];
      const mB = firstRoundMatches[i * 2 + 1];
      const pA = mA?.status === 'BYE' ? { id: `CBYE-${i}A`, isBye: true, name: 'BYE' } : mA?.loser || null;
      const pB = mB?.status === 'BYE' ? { id: `CBYE-${i}B`, isBye: true, name: 'BYE' } : mB?.loser || null;
      return resolveMatch(
        `CONS-${i + 1}`,
        pA,
        pB,
        'CONS',
        'Copa de Plata · 1ª Ronda',
        `Cancha ${(i % 2) + 2}`,
        `Perdedor ${mA?.id || i * 2 + 1}`,
        `Perdedor ${mB?.id || i * 2 + 2}`
      );
    });
    consolationRounds.push({ key: 'CONS', label: 'Consuelo 1ª R.', short: '1ª R.', matches: consR1 });

    let prevCons = consR1;
    let roundStep = 2;
    while (prevCons.length > 2) {
      const nextCount = Math.floor(prevCons.length / 2);
      const stepKey = nextCount === 2 ? 'CONS_SF' : `CONS_R${roundStep}`;
      const stepLabel = nextCount === 2 ? 'Semifinal Consuelo' : `Consuelo Ronda ${roundStep}`;
      const nextRound = Array.from({ length: nextCount }, (_, i) =>
        resolveMatch(
          `${stepKey}-${i + 1}`,
          prevCons[i * 2]?.winner || null,
          prevCons[i * 2 + 1]?.winner || null,
          stepKey,
          stepLabel,
          `Cancha ${(i % 2) + 2}`,
          `Ganador ${prevCons[i * 2]?.id}`,
          `Ganador ${prevCons[i * 2 + 1]?.id}`
        )
      );
      consolationRounds.push({ key: stepKey, label: stepLabel, short: nextCount === 2 ? 'Semis' : `R${roundStep}`, matches: nextRound });
      prevCons = nextRound;
      roundStep += 1;
    }

    if (prevCons.length === 2) {
      const consFinal = resolveMatch(
        'CONS_FINAL',
        prevCons[0]?.winner || null,
        prevCons[1]?.winner || null,
        'CONS_FINAL',
        'Final Copa de Plata',
        'Cancha Central',
        `Ganador ${prevCons[0]?.id}`,
        `Ganador ${prevCons[1]?.id}`
      );
      consolationRounds.push({ key: 'CONS_FINAL', label: 'Final Copa de Plata', short: 'Final', matches: [consFinal] });
    }
    consolationRounds.forEach((cr) => consolationMatches.push(...cr.matches));
  }

  const allMatches = [...roundOf32, ...roundOf16, ...quarterFinals, ...semiFinals, finalMatch];
  const roundsOrder =
    drawSize === 32
      ? [
          { key: 'R32', label: '32avos de Final', short: '32avos', matches: roundOf32 },
          { key: 'R16', label: 'Octavos de Final', short: 'Octavos', matches: roundOf16 },
          { key: 'QF', label: 'Cuartos de Final', short: 'Cuartos', matches: quarterFinals },
          { key: 'SF', label: 'Semifinal', short: 'Semis', matches: semiFinals },
          { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
        ]
      : drawSize === 16
      ? [
          { key: 'R16', label: 'Octavos de Final', short: 'Octavos', matches: roundOf16 },
          { key: 'QF', label: 'Cuartos de Final', short: 'Cuartos', matches: quarterFinals },
          { key: 'SF', label: 'Semifinal', short: 'Semis', matches: semiFinals },
          { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
        ]
      : drawSize === 8
      ? [
          { key: 'QF', label: 'Cuartos de Final', short: 'Cuartos', matches: quarterFinals },
          { key: 'SF', label: 'Semifinal', short: 'Semis', matches: semiFinals },
          { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
        ]
      : [
          { key: 'SF', label: 'Semifinal', short: 'Semis', matches: semiFinals },
          { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
        ];

  const playedMatchesCount = allMatches.filter(
    (m) =>
      m.status === 'FINISHED' ||
      m.status === 'IN_PLAY' ||
      m.status === 'PENDING_VALIDATION'
  ).length;

  return {
    catId,
    stageMode: 'KNOCKOUT',
    groupTables: [],
    drawSize,
    configuredMax,
    isDrawn,
    drawMethod: resolvedCat?.drawMethod || '',
    drawSeededAt: resolvedCat?.drawSeededAt || null,
    playedMatchesCount,
    champion: finalMatch?.winner || null,
    roundOf32,
    roundOf16,
    quarterFinals,
    semiFinals,
    finalMatch,
    consolationMatches,
    consolationRounds,
    roundsOrder,
    allMatches,
    enrolledPlayers,
  };
}

/* ==========================================================================
   VISTA 1 DEL CUADRO: ÁRBOL PANORÁMICO HORIZONTAL (SALTO RÁPIDO 32 + SIN CLIC EN BYE)
   ========================================================================== */
export function PanoramicBracketTree({ roundsOrder = [], onSelectMatch, highlightPlayerId = null }) {
  const scrollRef = useRef(null);
  const colRefs = useRef({});
  const [focusedRoundKey, setFocusedRoundKey] = useState(roundsOrder[0]?.key || '');

  useEffect(() => {
    setFocusedRoundKey(roundsOrder[0]?.key || '');
  }, [roundsOrder.length, roundsOrder[0]?.key]);

  const jumpToRound = (rdKey) => {
    triggerHaptic('light');
    setFocusedRoundKey(rdKey);
    const colEl = colRefs.current[rdKey];
    if (colEl && scrollRef.current) {
      scrollRef.current.scrollTo({
        left: Math.max(0, colEl.offsetLeft - 10),
        top: 0,
        behavior: 'smooth',
      });
    }
  };

  return (
    <div className="tt-ptree-wrap">
      {roundsOrder.length > 2 && (
        <div className="tt-ptree-jump-bar" role="navigation" aria-label="Saltar a ronda">
          {roundsOrder.map((rd) => (
            <button
              key={rd.key}
              type="button"
              className={`tt-ptree-jump-chip ${focusedRoundKey === rd.key ? 'is-on' : ''} ${
                rd.key === 'FINAL' ? 'is-final' : ''
              }`}
              onClick={() => jumpToRound(rd.key)}
            >
              {rd.short}
            </button>
          ))}
        </div>
      )}

      <div ref={scrollRef} className="tt-ptree-scroll" role="region" aria-label="Árbol completo de llaves">
        <div className={`tt-ptree-board ${roundsOrder.length >= 5 ? 'is-r32' : ''}`}>
          {roundsOrder.map((rd, colIdx) => (
            <div
              key={rd.key}
              ref={(el) => {
                if (el) colRefs.current[rd.key] = el;
              }}
              className="tt-ptree-col"
            >
              <div className={`tt-ptree-col-head ${rd.key === 'FINAL' ? 'is-final' : ''}`}>
                <span>{rd.label}</span>
              </div>
              <div className={`tt-ptree-col-body ${roundsOrder.length >= 5 ? 'is-top-align' : ''}`}>
                {rd.matches.map((m) => {
                  const dl = computeDaysLeftInfo(m.deadlineIso);
                  const liveTxt =
                    m.status === 'IN_PLAY' && m.liveScore
                      ? formatTournamentLiveScore(m.liveScore)
                      : null;
                  const isInteractive = m.status !== 'BYE' && !(m.status === 'TBD' && !m.playerA && !m.playerB);
                  const isMyMatch =
                    Boolean(highlightPlayerId) &&
                    ((m.playerA && !m.playerA.isBye && m.playerA.id === highlightPlayerId) ||
                      (m.playerB && !m.playerB.isBye && m.playerB.id === highlightPlayerId));
                  const srv = m.status === 'IN_PLAY' ? m.liveScore?.serverSide : null;

                  return (
                    <button
                      key={m.compositeKey}
                      type="button"
                      disabled={!isInteractive}
                      className={`tt-ptree-match is-${m.status.toLowerCase()} ${
                        colIdx < roundsOrder.length - 1 ? 'has-connector' : ''
                      } ${isMyMatch ? 'is-my-match' : ''} ${!isInteractive ? 'is-static' : ''}`}
                      onClick={() => {
                        if (!isInteractive) return;
                        triggerHaptic('light');
                        if (onSelectMatch) onSelectMatch(m);
                      }}
                    >
                      <div className="tt-ptree-m-top">
                        <span>{m.id}</span>
                        {m.rainPaused ? (
                          <span className="tt-ptree-val">🌧 Pausa lluvia</span>
                        ) : m.status === 'IN_PLAY' ? (
                          <span className="tt-ptree-live">● EN VIVO {liveTxt || ''}</span>
                        ) : m.status === 'PENDING_VALIDATION' ? (
                          <span className="tt-ptree-val">⏳ Validar</span>
                        ) : m.score ? (
                          <span className="tt-ptree-score">
                            {m.score === 'BYE' ? 'Pasa directo' : m.score}
                          </span>
                        ) : dl ? (
                          <span className={`tt-ptree-dl ${dl.expired ? 'is-exp' : ''}`}>
                            {dl.label}
                          </span>
                        ) : null}
                      </div>

                      <div
                        className={`tt-ptree-slot ${m.winnerSide === 'A' ? 'is-win' : ''} ${
                          m.playerA?.isBye ? 'is-bye' : ''
                        }`}
                      >
                        <span className="tt-ptree-pname">
                          {srv === 'A' ? '🎾 ' : ''}
                          {m.playerA?.isBye
                            ? 'BYE · Pasa directo'
                            : m.playerA
                            ? `${m.playerA._seed ? `[${m.playerA._seed}] ` : ''}${m.playerA.name}`
                            : m.fallbackSourceA || 'Por definir'}
                        </span>
                        {m.winnerSide === 'A' && <b>✓</b>}
                      </div>

                      <div
                        className={`tt-ptree-slot ${m.winnerSide === 'B' ? 'is-win' : ''} ${
                          m.playerB?.isBye ? 'is-bye' : ''
                        }`}
                      >
                        <span className="tt-ptree-pname">
                          {srv === 'B' ? '🎾 ' : ''}
                          {m.playerB?.isBye
                            ? 'BYE · Pasa directo'
                            : m.playerB
                            ? `${m.playerB._seed ? `[${m.playerB._seed}] ` : ''}${m.playerB.name}`
                            : m.fallbackSourceB || 'Por definir'}
                        </span>
                        {m.winnerSide === 'B' && <b>✓</b>}
                      </div>

                      {(m.scheduledDate || m.scheduledTime || (dl && m.status === 'SCHEDULED')) && (
                        <div className="tt-ptree-foot">
                          {m.scheduledDate || m.scheduledTime
                            ? `📅 ${m.scheduledDate || ''} ${m.scheduledTime || ''} · ${m.court}`.trim()
                            : `Límite: ${dl.pretty}`}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   MODAL INTERACTIVO DE CRUCE: MODO ÁRBITRO EN VIVO + DIRECTOR + WHATSAPP + H2H
   ========================================================================== */
/* Helper interno: detector de choque de horarios (±90 min) en el mismo torneo (#79) */
function findTournamentScheduleConflict(tournament, targetMatch, dateStr, timeStr) {
  if (!tournament || !targetMatch || !dateStr || !timeStr) return null;
  const targetMs = new Date(`${dateStr}T${timeStr}:00-05:00`).getTime();
  if (Number.isNaN(targetMs)) return null;
  const pAId = targetMatch.playerA && !targetMatch.playerA.isBye ? targetMatch.playerA.id : null;
  const pBId = targetMatch.playerB && !targetMatch.playerB.isBye ? targetMatch.playerB.id : null;
  if (!pAId && !pBId) return null;

  const pro = getTournamentProConfig(tournament);
  const matchesObj = pro.matches || {};
  for (const [key, saved] of Object.entries(matchesObj)) {
    if (!saved || key === targetMatch.compositeKey) continue;
    if (!saved.scheduledDate || !saved.scheduledTime || saved.status === 'FINISHED') continue;
    const ms = new Date(`${saved.scheduledDate}T${saved.scheduledTime}:00-05:00`).getTime();
    if (Number.isNaN(ms)) continue;
    if (Math.abs(ms - targetMs) < 90 * 60 * 1000) {
      const hasOverlap =
        (pAId && (saved._pAId === pAId || saved._pBId === pAId)) ||
        (pBId && (saved._pAId === pBId || saved._pBId === pBId));
      if (hasOverlap) {
        const catId = key.split('__')[0];
        const catObj = pro.categories.find((c) => c.id === catId);
        return `Choque ±90 min con ${catObj?.label || 'otra categoría'} (${saved.scheduledTime})`;
      }
    }
  }
  return null;
}

export function TournamentMatchDetailModal({
  match = null,
  tournament = null,
  categoryLabel = '',
  categoryFormat = '',
  players = [],
  currentUser = null,
  isDirector = false,
  onClose,
  onSaveMatchPatch,
  onOpenPlayerProfile,
  onOpenHeadToHead,
  onOpenStoriesWithMatch,
  onNotify,
}) {
  const pro = tournament ? getTournamentProConfig(tournament) : null;
  const fmtKey = MATCH_FORMATS[categoryFormat]
    ? categoryFormat
    : pro?.matchFormat || 'BEST_3';
  const fmtInfo = MATCH_FORMATS[fmtKey] || MATCH_FORMATS.BEST_3;

  const [selectedJudgeId, setSelectedJudgeId] = useState(match?.judgeId || '');
  const [manualWinner, setManualWinner] = useState(match?.winnerSide || 'A');
  const [manualScore, setManualScore] = useState(match?.score || '');
  const [showDirectorEditor, setShowDirectorEditor] = useState(false);
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);
  const [schedDate, setSchedDate] = useState(match?.scheduledDate || '');
  const [schedTime, setSchedTime] = useState(match?.scheduledTime || '');
  const [schedCourt, setSchedCourt] = useState(match?.court || 'Cancha 1');
  const [showPlayerReport, setShowPlayerReport] = useState(false);
  const [quickSets, setQuickSets] = useState([
    { a: 6, b: 4 },
    { a: 6, b: 3 },
  ]);
  const [useThirdStb, setUseThirdStb] = useState(false);
  const [stbA, setStbA] = useState(10);
  const [stbB, setStbB] = useState(7);

  // Sincronizar con cambios en vivo desde Supabase Realtime (#102)
  useEffect(() => {
    if (!match) return;
    setSelectedJudgeId(match.judgeId || '');
    setManualWinner(match.proposedWinnerSide || match.winnerSide || 'A');
    setManualScore(match.proposedScore || match.score || '');
    setSchedDate(match.scheduledDate || '');
    setSchedTime(match.scheduledTime || '');
    setSchedCourt(match.court || 'Cancha 1');
  }, [match?.compositeKey, match?.updatedAt, match?.status, match?.proposedScore, match?.judgeId]);

  useEffect(() => {
    if (!match) return;
    setShowDirectorEditor(false);
    setShowScheduleEditor(false);
    setShowPlayerReport(false);
    if (fmtKey === 'LONG_9') {
      setQuickSets([{ a: 9, b: 6 }]);
      setUseThirdStb(false);
    } else if (fmtKey === 'FAST_4') {
      setQuickSets([
        { a: 4, b: 2 },
        { a: 4, b: 1 },
      ]);
      setUseThirdStb(false);
    } else {
      setQuickSets([
        { a: 6, b: 4 },
        { a: 6, b: 3 },
      ]);
      setUseThirdStb(false);
    }
  }, [match?.compositeKey, fmtKey]);

  const pA = match?.playerA && !match.playerA.isBye ? match.playerA : null;
  const pB = match?.playerB && !match.playerB.isBye ? match.playerB : null;
  const bothReady = Boolean(pA && pB);
  const isParticipantA = Boolean(currentUser?.id && pA?.id === currentUser.id);
  const isParticipantB = Boolean(currentUser?.id && pB?.id === currentUser.id);
  const isParticipant = isParticipantA || isParticipantB;
  const rivalPlayer = isParticipantA ? pB : isParticipantB ? pA : null;
  const rivalPhone = rivalPlayer ? getEffectiveContactPhone(rivalPlayer, players) : '';
  const isAssignedJudge = Boolean(currentUser?.id && match?.judgeId === currentUser.id);

  // Bloqueo #101: el Árbitro NO puede alterar el marcador mientras está en PENDING_VALIDATION
  const canOperateLiveScore = Boolean(
    match &&
      bothReady &&
      match.status !== 'FINISHED' &&
      (isDirector || (isAssignedJudge && match.status !== 'PENDING_VALIDATION'))
  );

  // Mantener pantalla encendida (Screen Wake Lock) mientras se lleva marcador en vivo (#30)
  useEffect(() => {
    if (!match || !canOperateLiveScore || match.status !== 'IN_PLAY') return undefined;
    let releaseFn = null;
    let active = true;
    requestScreenWakeLock()
      .then((rel) => {
        if (active) releaseFn = rel;
        else if (typeof rel === 'function') rel();
      })
      .catch(() => {});
    return () => {
      active = false;
      if (typeof releaseFn === 'function') releaseFn();
    };
  }, [match?.compositeKey, match?.status, canOperateLiveScore]);

  if (!match || !tournament) return null;

  const liveScore = match.liveScore || createEmptyTournamentScore(fmtKey);
  const evalLive = evaluateTournamentWinner(liveScore);
  const dlInfo = computeDaysLeftInfo(match.deadlineIso);
  const isInSet3Stb = fmtKey === 'BEST_3' && (liveScore.sets?.length || 0) >= 3;

  // Filtrar jugadores del partido y cuentas Solo Tutor de la lista de Árbitros (#42)
  const eligibleReferees = (players || []).filter(
    (pl) => pl && !pl.isTutorOnly && pl.id !== pA?.id && pl.id !== pB?.id
  );

  // Construir marcador táctil en 1 toque (#83)
  const buildQuickScoreSummary = () => {
    if (fmtKey === 'LONG_9') {
      const s = quickSets[0] || { a: 9, b: 6 };
      return {
        summary: `${s.a}-${s.b}`,
        winnerSide: s.a >= s.b ? 'A' : 'B',
      };
    }
    let wA = 0;
    let wB = 0;
    const parts = quickSets.slice(0, 2).map((s) => {
      if (s.a > s.b) wA += 1;
      else if (s.b > s.a) wB += 1;
      return `${s.a}-${s.b}`;
    });
    if (useThirdStb || (wA === 1 && wB === 1)) {
      parts.push(`[${stbA}-${stbB}]`);
      if (stbA > stbB) wA += 1;
      else wB += 1;
    }
    return {
      summary: parts.join(', '),
      winnerSide: wA >= wB ? 'A' : 'B',
    };
  };

  const quickBuilt = buildQuickScoreSummary();

  // No pasa a IN_PLAY automáticamente al asignar árbitro si el partido es mañana (#41)
  const handleAssignReferee = () => {
    const judgeObj = eligibleReferees.find((p) => p.id === selectedJudgeId) || null;
    onSaveMatchPatch(match.compositeKey, {
      judgeId: judgeObj?.id || null,
      judgeName: judgeObj?.name || '',
      liveScore: judgeObj ? match.liveScore || createEmptyTournamentScore(fmtKey) : match.liveScore,
      _pAId: pA?.id || null,
      _pBId: pB?.id || null,
    });
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        judgeObj
          ? `${judgeObj.name} asignado como Árbitro de ${match.id}. Cuando pisen cancha podrá iniciar En Vivo.`
          : 'Árbitro retirado de este cruce.',
        'success'
      );
    }
  };

  const handleStartLiveNow = () => {
    onSaveMatchPatch(match.compositeKey, {
      status: 'IN_PLAY',
      rainPaused: false,
      liveScore: match.liveScore || createEmptyTournamentScore(fmtKey),
      _pAId: pA?.id || null,
      _pBId: pB?.id || null,
    });
    triggerHaptic('medium');
    if (onNotify) onNotify('Partido marcado EN VIVO ahora.', 'success');
  };

  const handleToggleRainPauseMatch = () => {
    const nextPaused = !match.rainPaused;
    onSaveMatchPatch(match.compositeKey, {
      rainPaused: nextPaused,
      status: nextPaused ? 'SCHEDULED' : 'IN_PLAY',
    });
    triggerHaptic('medium');
    if (onNotify) {
      onNotify(
        nextPaused
          ? 'Partido pausado por lluvia. El marcador actual quedó guardado.'
          : 'Partido reanudado en vivo desde el marcador guardado.',
        'info'
      );
    }
  };

  const handleResetLiveMatch = () => {
    onSaveMatchPatch(match.compositeKey, {
      status: 'SCHEDULED',
      rainPaused: false,
      liveScore: createEmptyTournamentScore(fmtKey),
      proposedWinnerSide: null,
      proposedScore: '',
      proposedBy: '',
      proposedById: '',
      proposedSource: '',
    });
    triggerHaptic('info');
    if (onNotify) onNotify('Marcador en vivo reiniciado a Programado.', 'info');
  };

  const handleSaveSchedule = () => {
    const conflictMsg = findTournamentScheduleConflict(tournament, match, schedDate, schedTime);
    if (conflictMsg) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`⚠ ${conflictMsg}. Revisa el horario antes de guardar.`, 'warning');
    }
    onSaveMatchPatch(match.compositeKey, {
      scheduledDate: schedDate,
      scheduledTime: schedTime,
      court: schedCourt.trim() || 'Cancha 1',
      _pAId: pA?.id || null,
      _pBId: pB?.id || null,
    });
    setShowScheduleEditor(false);
    triggerHaptic('success');
    if (onNotify && !conflictMsg) {
      onNotify(`Horario guardado: ${schedDate || 'Sin fecha'} ${schedTime || ''} · ${schedCourt}.`, 'success');
    }
  };

  const handleStepLive = (action) => {
    const next = stepTournamentLiveScore(liveScore, action, fmtKey);
    onSaveMatchPatch(match.compositeKey, {
      status: 'IN_PLAY',
      rainPaused: false,
      liveScore: next,
      _pAId: pA?.id || null,
      _pBId: pB?.id || null,
    });
    triggerHaptic('light');
  };

  const handleFinishLiveFromReferee = () => {
    const ev = evaluateTournamentWinner(liveScore);
    if (!ev.finished || !ev.winnerSide) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(
          `Aún no se completa el formato (${fmtInfo.label}). Sigue marcando o usa el cierre manual del Director.`,
          'warning'
        );
      }
      return;
    }

    const cleanLive = stripLiveScoreHistory(liveScore);
    if (isDirector) {
      onSaveMatchPatch(
        match.compositeKey,
        {
          status: 'FINISHED',
          rainPaused: false,
          winnerSide: ev.winnerSide,
          score: ev.summary,
          liveScore: cleanLive,
          proposedWinnerSide: null,
          proposedScore: '',
          proposedBy: '',
          proposedById: '',
          proposedSource: '',
        },
        {
          notifyAdvance: true,
          winnerId: ev.winnerSide === 'A' ? pA.id : pB.id,
          loserId: ev.winnerSide === 'A' ? pB.id : pA.id,
          matchObj: match,
          scoreSummary: ev.summary,
          isWalkover: false,
        }
      );
      triggerHaptic('success');
      if (onNotify) onNotify(`Resultado oficial validado (${ev.summary}). Ganador avanzado en la llave.`, 'success');
      if (onClose) onClose();
    } else {
      onSaveMatchPatch(match.compositeKey, {
        status: 'PENDING_VALIDATION',
        rainPaused: false,
        proposedWinnerSide: ev.winnerSide,
        proposedScore: ev.summary,
        proposedBy: currentUser?.name || 'Árbitro',
        proposedById: currentUser?.id || '',
        proposedSource: 'REFEREE',
        liveScore: cleanLive,
      });
      triggerHaptic('success');
      if (onNotify) {
        onNotify('Marcador enviado al Director del Torneo para validación oficial.', 'success');
      }
      if (onClose) onClose();
    }
  };

  // Auto-reporte de marcador por Jugador en Torneos Flexibles (#27)
  const handlePlayerSubmitFlexibleScore = () => {
    onSaveMatchPatch(
      match.compositeKey,
      {
        status: 'PENDING_VALIDATION',
        proposedWinnerSide: quickBuilt.winnerSide,
        proposedScore: quickBuilt.summary,
        proposedBy: currentUser?.name || 'Jugador',
        proposedById: currentUser?.id || '',
        proposedSource: 'PLAYER',
        _pAId: pA?.id || null,
        _pBId: pB?.id || null,
      },
      { notifyRivalConfirm: true, rivalId: rivalPlayer?.id }
    );
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        `Marcador ${quickBuilt.summary} reportado. Tu rival puede confirmarlo en 1 toque o el Director validarlo.`,
        'success'
      );
    }
    if (onClose) onClose();
  };

  // Rival confirma marcador reportado por el otro jugador en 1 toque (#27)
  const handleRivalConfirmProposed = () => {
    const winSide = match.proposedWinnerSide || 'A';
    const finalScore = match.proposedScore || '';
    if (!finalScore) return;
    onSaveMatchPatch(
      match.compositeKey,
      {
        status: 'FINISHED',
        rainPaused: false,
        winnerSide: winSide,
        score: finalScore,
        proposedWinnerSide: null,
        proposedScore: '',
        proposedBy: '',
        proposedById: '',
        proposedSource: '',
      },
      {
        notifyAdvance: true,
        winnerId: winSide === 'A' ? pA?.id : pB?.id,
        loserId: winSide === 'A' ? pB?.id : pA?.id,
        matchObj: match,
        scoreSummary: finalScore,
        isWalkover: false,
      }
    );
    triggerHaptic('success');
    if (onNotify) onNotify(`¡Resultado confirmado (${finalScore})! La llave se actualizó.`, 'success');
    if (onClose) onClose();
  };

  const handleDirectorValidateOrManual = (mode = 'MANUAL') => {
    const isWalkover = mode === 'WO';
    const isRetired = mode === 'RET';
    let finalScore = '';
    let winSide = manualWinner;

    if (isWalkover) {
      finalScore = 'W.O.';
    } else if (isRetired) {
      const baseSc = manualScore.trim() || formatTournamentLiveScore(liveScore) || quickBuilt.summary;
      finalScore = baseSc.toUpperCase().includes('RET') ? baseSc : `${baseSc} RET`;
    } else if (mode === 'QUICK') {
      finalScore = quickBuilt.summary;
      winSide = quickBuilt.winnerSide;
    } else {
      const check = validateManualTournamentScore(manualScore);
      if (!check.valid) {
        triggerHaptic('warning');
        if (onNotify) onNotify(check.reason, 'warning');
        return;
      }
      finalScore = check.normalized;
    }

    const wasPreviouslyFinished = Boolean(match.winnerSide && match.winnerSide !== winSide);
    onSaveMatchPatch(
      match.compositeKey,
      {
        status: 'FINISHED',
        rainPaused: false,
        winnerSide: winSide,
        score: finalScore,
        isWalkover,
        isRetired,
        liveScore: stripLiveScoreHistory(liveScore),
        proposedWinnerSide: null,
        proposedScore: '',
        proposedBy: '',
        proposedById: '',
        proposedSource: '',
      },
      {
        notifyAdvance: true,
        cascadeReset: wasPreviouslyFinished,
        editedMatchId: match.id,
        catId: match.catId,
        winnerId: winSide === 'A' ? pA?.id : pB?.id,
        loserId: winSide === 'A' ? pB?.id : pA?.id,
        matchObj: match,
        scoreSummary: finalScore,
        isWalkover,
      }
    );
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        wasPreviouslyFinished
          ? `Resultado corregido (${finalScore}). Se limpió la ronda siguiente para evitar desajustes.`
          : `Llave actualizada (${finalScore}). El ganador avanzó a la siguiente ronda.`,
        'success'
      );
    }
    if (onClose) onClose();
  };

  // Protección de menores (-18) en el mensaje de WhatsApp (#90)
  const rivalWhatsappMsg = rivalPlayer?.isTutelado
    ? `Hola ${rivalPlayer.tutorName || 'Padre/Madre'}, coordinamos el partido de ${rivalPlayer.name} en ${tournament.name} (${categoryLabel} · ${match.roundLabel})${
        dlInfo ? ` antes del ${dlInfo.pretty}` : ''
      }. ¿Qué día y hora les queda bien?`
    : `Hola ${rivalPlayer?.name}, nos toca jugar en ${tournament.name} (${categoryLabel} · ${match.roundLabel})${
        dlInfo ? ` antes del ${dlInfo.pretty}` : ''
      }. ¿Qué día y hora te queda bien?`;

  const canRivalConfirmFlexible = Boolean(
    match.status === 'PENDING_VALIDATION' &&
      match.proposedSource === 'PLAYER' &&
      isParticipant &&
      match.proposedById &&
      match.proposedById !== currentUser?.id
  );

  const canPlayerSelfReport = Boolean(
    bothReady &&
      isParticipant &&
      !isDirector &&
      pro?.modality === 'FLEXIBLE' &&
      (match.status === 'SCHEDULED' || match.status === 'IN_PLAY')
  );

  const scheduleConflictPreview = findTournamentScheduleConflict(tournament, match, schedDate, schedTime);

  return (
    <ModalPortal
      isOpen={Boolean(match)}
      onClose={onClose}
      title={`${match.roundLabel} · ${match.id}`}
      subtitle={`${tournament.name} · ${categoryLabel} · ${fmtInfo.shortLabel}`}
      icon={<IconBadge name="trophy" variant="gold" size={38} />}
      isWide
      isTopLayer
    >
      <div className="tt-tmd-stack">
        {/* Cabecera de estado + Horario programado + Fecha límite */}
        <div className="tt-tmd-meta-strip">
          <span className={`tt-tmd-pill is-${match.status.toLowerCase()}`}>
            {match.rainPaused
              ? '🌧 PAUSADO POR LLUVIA'
              : match.status === 'IN_PLAY'
              ? '● EN VIVO AHORA'
              : match.status === 'PENDING_VALIDATION'
              ? '⏳ POR VALIDAR'
              : match.status === 'FINISHED'
              ? `✓ FINALIZADO · ${match.score}`
              : match.status === 'BYE'
              ? 'PASE DIRECTO (BYE · sin jugar)'
              : 'PROGRAMADO'}
          </span>
          {(match.scheduledDate || match.scheduledTime) && (
            <span className="tt-tmd-pill">
              📅 {match.scheduledDate} {match.scheduledTime} · {match.court}
            </span>
          )}
          {dlInfo && match.status !== 'FINISHED' && (
            <span className={`tt-tmd-pill ${dlInfo.expired ? 'is-warn' : ''}`}>
              {dlInfo.label} ({dlInfo.pretty})
            </span>
          )}
        </div>

        {/* Tarjeta VS con Fotos + Acceso a Perfil */}
        <div className="tt-tmd-vs-box">
          {[
            { player: pA, side: 'A', fallback: match.fallbackSourceA },
            { player: pB, side: 'B', fallback: match.fallbackSourceB },
          ].map(({ player, side, fallback }) => {
            const isWin = match.winnerSide === side;
            const isServing = match.status === 'IN_PLAY' && liveScore.serverSide === side;
            return (
              <div
                key={side}
                className={`tt-tmd-player-col ${isWin ? 'is-win' : ''}`}
                onClick={() => {
                  if (player && !player._archived && onOpenPlayerProfile) {
                    triggerHaptic('light');
                    onOpenPlayerProfile(player);
                  }
                }}
              >
                {player ? (
                  <SmartImage
                    src={player.avatar}
                    alt={player.name}
                    initials={player.name}
                    style={{
                      width: 54,
                      height: 54,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      objectPosition: 'center top',
                      border: isWin ? '2.5px solid #00DC7D' : '2px solid rgba(255,255,255,0.22)',
                    }}
                  />
                ) : (
                  <span className="tt-tmd-qmark">?</span>
                )}
                <strong>
                  {isServing ? '🎾 ' : ''}
                  {player ? `${player._seed ? `[${player._seed}] ` : ''}${player.name}` : fallback || 'Por definir'}
                </strong>
                {player && (
                  <small>
                    {getCategoryByPoints(player.points).name} ·{' '}
                    {Number(player.points || 0).toLocaleString('es-PE')} pts
                  </small>
                )}
              </div>
            );
          })}
        </div>

        {/* Acciones rápidas del Jugador (WhatsApp Rival/Tutor, Comisión, H2H, Calendario real, Story) */}
        {bothReady && (
          <div className="tt-tmd-quick-row">
            {onOpenHeadToHead && currentUser && rivalPlayer && !rivalPlayer._archived && (
              <button
                type="button"
                className="tt-btn tt-btn-secondary tt-btn-sm"
                onClick={() => {
                  if (onClose) onClose();
                  onOpenHeadToHead(rivalPlayer);
                }}
              >
                H2H Cara a Cara
              </button>
            )}

            {isParticipant && rivalPhone && match.status !== 'FINISHED' && (
              <a
                href={buildWhatsappLink(rivalPhone, rivalWhatsappMsg)}
                target="_blank"
                rel="noopener noreferrer"
                className="tt-btn tt-btn-primary tt-btn-sm"
              >
                <TTIcon name="whatsapp" size={15} />
                {rivalPlayer?.isTutelado ? 'Coordinar con Tutor' : 'Coordinar con Rival'}
              </a>
            )}

            {isParticipant && match.status !== 'FINISHED' && (
              <button
                type="button"
                className="tt-btn tt-btn-secondary tt-btn-sm"
                onClick={() => {
                  triggerHaptic('success');
                  const targetIso =
                    match.scheduledDate && match.scheduledTime
                      ? `${match.scheduledDate}T${match.scheduledTime}:00-05:00`
                      : match.deadlineIso
                      ? `${match.deadlineIso}T18:00:00-05:00`
                      : new Date(Date.now() + 86400000).toISOString();
                  const ok = downloadMatchIcsFile({
                    uid: `torneo-${tournament.id}-${match.compositeKey}`,
                    title: `${tournament.shortName}: ${pA.name.split(' ')[0]} vs ${pB.name.split(' ')[0]}`,
                    location: `${tournament.clubName || 'Sede Torneo'} (${match.court}), Huancayo`,
                    description: `${match.roundLabel} (${categoryLabel}) · ${fmtInfo.label} · TOTAL TENIS`,
                    startIso: targetIso,
                  });
                  if (ok && onNotify) onNotify('Cruce guardado en tu calendario (.ics).', 'success');
                }}
              >
                <CalendarMiniSvg size={15} />
                Calendario (.ics)
              </button>
            )}

            {isParticipant && pro.modality === 'FLEXIBLE' && match.status !== 'FINISHED' && (
              <a
                href={buildWhatsappLink(
                  pro.commissionWhatsapp || APP_CONFIG.supportWhatsApp,
                  `Hola comisión de ${tournament.name}, ya pactamos nuestro partido de ${categoryLabel} (${pA.name} vs ${pB.name}) para separar cancha en ${tournament.clubName}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="tt-btn tt-btn-secondary tt-btn-sm"
              >
                Avisar Cancha a Comisión
              </a>
            )}

            {canPlayerSelfReport && (
              <button
                type="button"
                className="tt-btn tt-btn-primary tt-btn-sm"
                onClick={() => setShowPlayerReport((v) => !v)}
              >
                {showPlayerReport ? 'Ocultar reporte' : 'Reportar Resultado'}
              </button>
            )}

            {match.status === 'FINISHED' &&
              onOpenStoriesWithMatch &&
              ((isParticipantA && match.winnerSide === 'A') ||
                (isParticipantB && match.winnerSide === 'B')) && (
                <button
                  type="button"
                  className="tt-btn tt-btn-primary tt-btn-sm"
                  onClick={() => {
                    if (onClose) onClose();
                    onOpenStoriesWithMatch({
                      challenge: {
                        id: match.compositeKey,
                        playerAId: pA.id,
                        playerBId: pB.id,
                        winnerId: match.winnerSide === 'A' ? pA.id : pB.id,
                        scoreSummary: match.score,
                        clubName: `${tournament.shortName || tournament.name} · ${categoryLabel} (${match.roundLabel})`,
                        dateLabel: match.scheduledDate || tournament.dateLabel || '',
                        mode: isPrivateTournament(tournament) ? 'Amistoso' : 'Torneo Oficial',
                      },
                      playerA: pA,
                      playerB: pB,
                      winnerPlayer: match.winnerSide === 'A' ? pA : pB,
                    });
                  }}
                >
                  <TTIcon name="share" size={15} />
                  Publicar Story 9:16
                </button>
              )}
          </div>
        )}

        {/* AUTO-REPORTE DE RESULTADO PARA JUGADORES EN TORNEOS FLEXIBLES (#27) */}
        {canPlayerSelfReport && showPlayerReport && (
          <div className="tt-tmd-director-box">
            <span className="tt-tmd-kicker">REPORTAR MARCADOR DEL PARTIDO ({fmtInfo.shortLabel})</span>
            <small style={{ fontSize: '0.72rem', color: 'var(--tt-text-muted)' }}>
              Marca los games jugados. Tu rival recibirá el aviso para confirmar en 1 toque.
            </small>
            {quickSets.map((st, sIdx) => (
              <div key={sIdx} className="tt-quick-set-row">
                <span>{fmtKey === 'LONG_9' ? 'Long Set' : `Set ${sIdx + 1}`}</span>
                <label>
                  <small>{pA.name.split(' ')[0]}</small>
                  <input
                    type="number"
                    min={0}
                    max={fmtKey === 'LONG_9' ? 12 : 7}
                    className="tt-input tt-qset-num"
                    value={st.a}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setQuickSets((prev) => prev.map((x, i) => (i === sIdx ? { ...x, a: val } : x)));
                    }}
                  />
                </label>
                <b>—</b>
                <label>
                  <small>{pB.name.split(' ')[0]}</small>
                  <input
                    type="number"
                    min={0}
                    max={fmtKey === 'LONG_9' ? 12 : 7}
                    className="tt-input tt-qset-num"
                    value={st.b}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      setQuickSets((prev) => prev.map((x, i) => (i === sIdx ? { ...x, b: val } : x)));
                    }}
                  />
                </label>
              </div>
            ))}
            {fmtKey === 'BEST_3' && (
              <label className="tt-tmd-check-inline">
                <input
                  type="checkbox"
                  checked={useThirdStb}
                  onChange={(e) => setUseThirdStb(e.target.checked)}
                />
                <span>Se definió en Super Tie-Break (3er set a 10 pts)</span>
              </label>
            )}
            {fmtKey === 'BEST_3' && useThirdStb && (
              <div className="tt-quick-set-row">
                <span>STB</span>
                <input type="number" min={0} max={30} className="tt-input tt-qset-num" value={stbA} onChange={(e) => setStbA(Math.max(0, Number(e.target.value) || 0))} />
                <b>—</b>
                <input type="number" min={0} max={30} className="tt-input tt-qset-num" value={stbB} onChange={(e) => setStbB(Math.max(0, Number(e.target.value) || 0))} />
              </div>
            )}
            <div className="tt-quick-preview-line">
              Ganador: <b>{quickBuilt.winnerSide === 'A' ? pA.name : pB.name}</b> · Marcador:{' '}
              <b>{quickBuilt.summary}</b>
            </div>
            <button
              type="button"
              className="tt-btn tt-btn-primary tt-btn-sm"
              style={{ width: '100%' }}
              onClick={handlePlayerSubmitFlexibleScore}
            >
              Enviar Resultado para Confirmación
            </button>
          </div>
        )}

        {/* CONFIRMACIÓN EN 1 TOQUE DEL RIVAL (TORNEO FLEXIBLE #27) */}
        {canRivalConfirmFlexible && bothReady && (
          <div className="tt-tmd-director-alert">
            <strong>
              ⏳ {match.proposedBy || 'Tu rival'} reportó el resultado: {match.proposedScore}
            </strong>
            <small>
              Ganador reportado: {match.proposedWinnerSide === 'A' ? pA.name : pB.name}. Si estás
              de acuerdo, confírmalo para avanzar la llave al instante.
            </small>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="tt-btn tt-btn-primary tt-btn-sm"
                style={{ flex: 1 }}
                onClick={handleRivalConfirmProposed}
              >
                ✓ Confirmar Resultado
              </button>
              <a
                href={buildWhatsappLink(
                  pro.commissionWhatsapp || APP_CONFIG.supportWhatsApp,
                  `Hola Director de ${tournament.name}, necesito revisión del marcador reportado (${match.proposedScore}) en ${categoryLabel} (${match.id}: ${pA.name} vs ${pB.name}).`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="tt-btn tt-btn-secondary tt-btn-sm"
              >
                Pedir Revisión
              </a>
            </div>
          </div>
        )}

        {/* MARCADOR EN VIVO (SOLO LECTURA ESPECTADORES / INTERACTIVO ÁRBITRO O DIRECTOR) */}
        {bothReady &&
          (match.status === 'IN_PLAY' ||
            match.status === 'PENDING_VALIDATION' ||
            canOperateLiveScore) && (
            <div className="tt-tmd-live-board">
              <div className="tt-tmd-lb-head">
                <strong>
                  {canOperateLiveScore ? '🎾 MODO ÁRBITRO EN VIVO' : '📡 MARCADOR EN DIRECTO'}
                </strong>
                <small>
                  {match.judgeName ? `Árbitro: ${match.judgeName}` : fmtInfo.label}
                </small>
              </div>

              <div className="tt-tmd-score-big">
                {formatTournamentLiveScore(liveScore) || '0-0'}
              </div>

              {canOperateLiveScore && match.status === 'SCHEDULED' && (
                <button
                  type="button"
                  className="tt-btn tt-btn-primary tt-btn-sm"
                  style={{ width: '100%' }}
                  onClick={handleStartLiveNow}
                >
                  ▶ Iniciar Partido En Vivo Ahora
                </button>
              )}

              {canOperateLiveScore && match.status === 'IN_PLAY' && (
                <>
                  <div className="tt-tmd-ref-grid">
                    <button
                      type="button"
                      className="tt-tmd-ref-btn is-a"
                      onClick={() => handleStepLive('PT_A')}
                    >
                      +1 Punto · {pA.name.split(' ')[0]}
                    </button>
                    <button
                      type="button"
                      className="tt-tmd-ref-btn is-b"
                      onClick={() => handleStepLive('PT_B')}
                    >
                      +1 Punto · {pB.name.split(' ')[0]}
                    </button>
                    {!isInSet3Stb && (
                      <>
                        <button
                          type="button"
                          className="tt-tmd-ref-btn is-sub"
                          onClick={() => handleStepLive('GAME_A')}
                        >
                          +1 Game · {pA.name.split(' ')[0]}
                        </button>
                        <button
                          type="button"
                          className="tt-tmd-ref-btn is-sub"
                          onClick={() => handleStepLive('GAME_B')}
                        >
                          +1 Game · {pB.name.split(' ')[0]}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="tt-tmd-ref-foot">
                    <button
                      type="button"
                      className="tt-btn tt-btn-ghost tt-btn-sm"
                      onClick={() => handleStepLive('UNDO')}
                    >
                      ↺ Deshacer
                    </button>
                    <button
                      type="button"
                      className="tt-btn tt-btn-ghost tt-btn-sm"
                      onClick={() => handleStepLive('TOGGLE_SERVER')}
                      title="Cambiar jugador al saque"
                    >
                      🎾 Saque
                    </button>
                    <button
                      type="button"
                      className="tt-btn tt-btn-primary tt-btn-sm"
                      style={{ flex: 1 }}
                      onClick={handleFinishLiveFromReferee}
                    >
                      {isDirector ? 'Cerrar y Avanzar' : 'Enviar al Director'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

        {/* PANEL DE VALIDACIÓN PENDIENTE (SOLO DIRECTOR / ADMIN) */}
        {isDirector && match.status === 'PENDING_VALIDATION' && bothReady && (
          <div className="tt-tmd-director-alert">
            <strong>
              ⏳ {match.proposedBy || match.judgeName || 'Reportado'} envió el marcador:{' '}
              {match.proposedScore}
            </strong>
            <small>
              Ganador reportado: {match.proposedWinnerSide === 'A' ? pA.name : pB.name}. Valida
              para avanzar la llave oficialmente.
            </small>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="tt-btn tt-btn-primary tt-btn-sm"
                style={{ flex: 1 }}
                onClick={() => {
                  const sc = match.proposedScore || evalLive.summary;
                  if (!sc) {
                    if (onNotify) onNotify('No hay marcador propuesto; usa Corregir.', 'warning');
                    return;
                  }
                  const wSide = match.proposedWinnerSide || 'A';
                  onSaveMatchPatch(
                    match.compositeKey,
                    {
                      status: 'FINISHED',
                      rainPaused: false,
                      winnerSide: wSide,
                      score: sc,
                      liveScore: stripLiveScoreHistory(liveScore),
                      proposedWinnerSide: null,
                      proposedScore: '',
                      proposedBy: '',
                      proposedById: '',
                      proposedSource: '',
                    },
                    {
                      notifyAdvance: true,
                      winnerId: wSide === 'A' ? pA.id : pB.id,
                      loserId: wSide === 'A' ? pB.id : pA.id,
                      matchObj: match,
                      scoreSummary: sc,
                      isWalkover: false,
                    }
                  );
                  triggerHaptic('success');
                  if (onNotify) onNotify('Resultado validado oficialmente. Llave actualizada.', 'success');
                  if (onClose) onClose();
                }}
              >
                ✓ Validar y Avanzar Ganador
              </button>
              <button
                type="button"
                className="tt-btn tt-btn-secondary tt-btn-sm"
                onClick={() => setShowDirectorEditor(true)}
              >
                Corregir
              </button>
            </div>
          </div>
        )}

        {/* CONTROLES EXCLUSIVOS DEL DIRECTOR DE TORNEO / ADMIN */}
        {isDirector && bothReady && (
          <div className="tt-tmd-director-box">
            <span className="tt-tmd-kicker">CONTROL DE DIRECTOR DE TORNEO</span>

            {match.status !== 'FINISHED' && (
              <div className="tt-tmd-judge-row">
                <select
                  className="tt-pay-select"
                  style={{ flex: 1 }}
                  value={selectedJudgeId}
                  onChange={(e) => setSelectedJudgeId(e.target.value)}
                >
                  <option value="">— Designar Árbitro en cancha —</option>
                  {eligibleReferees.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name} ({getCategoryByPoints(pl.points).name})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  onClick={handleAssignReferee}
                >
                  Asignar
                </button>
              </div>
            )}

            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              {match.status !== 'FINISHED' && (
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setShowScheduleEditor((v) => !v)}
                >
                  📅 {showScheduleEditor ? 'Ocultar horario' : 'Programar Día / Hora'}
                </button>
              )}
              {(match.status === 'IN_PLAY' || match.rainPaused) && (
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  onClick={handleToggleRainPauseMatch}
                >
                  {match.rainPaused ? '☀ Reanudar' : '🌧 Pausa Lluvia'}
                </button>
              )}
              {(match.status === 'IN_PLAY' || match.status === 'PENDING_VALIDATION') && (
                <button
                  type="button"
                  className="tt-btn tt-btn-ghost tt-btn-sm"
                  onClick={handleResetLiveMatch}
                >
                  ↺ Reiniciar
                </button>
              )}
            </div>

            {showScheduleEditor && match.status !== 'FINISHED' && (
              <div className="tt-tmd-manual-box">
                <div className="tt-tmd-grid-3">
                  <input type="date" className="tt-input" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} />
                  <input type="time" className="tt-input" value={schedTime} onChange={(e) => setSchedTime(e.target.value)} />
                  <input type="text" className="tt-input" value={schedCourt} onChange={(e) => setSchedCourt(e.target.value)} placeholder="Cancha 1" />
                </div>
                {scheduleConflictPreview && (
                  <small style={{ color: '#F59E0B', fontWeight: 800 }}>
                    ⚠ {scheduleConflictPreview}
                  </small>
                )}
                <button type="button" className="tt-btn tt-btn-primary tt-btn-sm" onClick={handleSaveSchedule}>
                  Guardar Orden de Juego
                </button>
              </div>
            )}

            <button
              type="button"
              className="tt-btn tt-btn-ghost tt-btn-sm"
              style={{ width: '100%' }}
              onClick={() => setShowDirectorEditor((v) => !v)}
            >
              {showDirectorEditor
                ? 'Ocultar carga oficial / W.O. / Retiro'
                : match.status === 'FINISHED'
                ? 'Corregir Resultado Oficial'
                : 'Cargar Resultado Oficial / W.O. / Retiro (RET)'}
            </button>

            {showDirectorEditor && (
              <div className="tt-tmd-manual-box">
                <div className="tt-tmd-winner-pair">
                  <button
                    type="button"
                    className={manualWinner === 'A' ? 'is-on' : ''}
                    onClick={() => setManualWinner('A')}
                  >
                    Ganó {pA.name.split(' ')[0]}
                  </button>
                  <button
                    type="button"
                    className={manualWinner === 'B' ? 'is-on' : ''}
                    onClick={() => setManualWinner('B')}
                  >
                    Ganó {pB.name.split(' ')[0]}
                  </button>
                </div>

                <input
                  type="text"
                  className="tt-input"
                  value={manualScore}
                  onChange={(e) => setManualScore(e.target.value)}
                  placeholder={
                    fmtKey === 'LONG_9'
                      ? 'Ej. 9-6 o 9-8(5)'
                      : fmtKey === 'FAST_4'
                      ? 'Ej. 4-2, 4-1'
                      : 'Ej. 6-4, 6-3 o 6-4, 3-6, [10-7]'
                  }
                />

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="tt-btn tt-btn-primary tt-btn-sm"
                    style={{ flex: 1.4 }}
                    onClick={() => handleDirectorValidateOrManual('MANUAL')}
                  >
                    Guardar Oficial
                  </button>
                  <button
                    type="button"
                    className="tt-btn tt-btn-secondary tt-btn-sm"
                    onClick={() => handleDirectorValidateOrManual('RET')}
                    title="Retiro por lesión conservando marcador parcial"
                  >
                    Retiro (RET)
                  </button>
                  <button
                    type="button"
                    className="tt-btn tt-btn-secondary tt-btn-sm"
                    onClick={() => handleDirectorValidateOrManual('WO')}
                    title="Victoria por inasistencia del rival"
                  >
                    W.O.
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </ModalPortal>
  );
}

/* ==========================================================================
   CREADOR DE SALA PRIVADA (ESTILO VIDEOJUEGO · 3 A 16 JUGADORES · ANTI-DOBLE-CLIC)
   ========================================================================== */
export function CreatePrivateRoomModal({
  isOpen = false,
  onClose,
  currentUser = null,
  clubs = [],
  existingPrivateCount = 0,
  existingRoomCodes = [],
  onCreateRoom,
  onNotify,
}) {
  const [name, setName] = useState('');
  const [venue, setVenue] = useState(clubs[0]?.name || 'Cancha Libre Huancayo');
  const [format, setFormat] = useState('LONG_9');
  const [drawSize, setDrawSize] = useState(8);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setIsSubmitting(false);
    if (!venue && clubs[0]?.name) setVenue(clubs[0].name);
  }, [isOpen, clubs]);

  const maxAllowed = currentUser?.isVip ? 3 : 1;
  const reachedCap = existingPrivateCount >= maxAllowed;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!currentUser || isSubmitting) return;
    if (currentUser.isTutorOnly) {
      if (onNotify) {
        onNotify('Cambia a la subcuenta juvenil en Perfil para crear una sala privada.', 'warning');
      }
      return;
    }
    if (reachedCap) {
      if (onNotify) {
        onNotify(
          `Ya tienes ${existingPrivateCount}/${maxAllowed} sala privada activa. Cierra o termina la actual para crear otra.`,
          'warning'
        );
      }
      return;
    }
    if (name.trim().length < 3) {
      if (onNotify) onNotify('Ponle un nombre a tu sala (mín. 3 letras).', 'warning');
      return;
    }

    setIsSubmitting(true);
    const code = generateRoomCode(existingRoomCodes);
    const todayPretty = new Date()
      .toLocaleDateString('es-PE', {
        timeZone: 'America/Lima',
        day: '2-digit',
        month: 'short',
      })
      .toUpperCase();

    const newRoom = {
      id: `priv-${Date.now()}`,
      name: name.trim(),
      shortName: name.trim().slice(0, 26),
      clubId: 'custom',
      clubName: venue.trim() || 'Cancha Privada',
      surface: 'Sala Privada',
      status: 'OPEN',
      dateLabel: todayPretty,
      categoryLabel: MATCH_FORMATS[format]?.shortLabel || 'Sala Privada',
      drawSize: Number(drawSize),
      minPlayersForDraw: 3,
      entryFee: 0,
      includesBalls: false,
      includesItems: ['Torneo privado entre amigos · Sin cobro ni impacto en ELO/Gemas'],
      hasConsolation: false,
      banner: ASSETS.torneoDoblesValle || ASSETS.torneoApertura,
      prizes: { trophy: 'Copa Privada + Story 9:16 de Campeón' },
      participantsIds: [currentUser.id],
      pendingPaymentIds: [],
      bracketResults: {
        _pro: {
          visibility: 'PRIVATE',
          discipline: 'SINGLES',
          accessCode: code,
          creatorId: currentUser.id,
          creatorName: currentUser.name,
          directorId: currentUser.id,
          directorName: currentUser.name,
          organizerName: `Anfitrión: ${currentUser.name}`,
          modality: 'FLEXIBLE',
          matchFormat: format,
          rulesText:
            'Sala privada entre amigos (3 a 16 jugadores). El anfitrión sortea la llave o triangular y puede designar árbitros en vivo.',
          createdAt: new Date().toISOString(),
          drawLocked: false,
          playerSnapshots: {
            [currentUser.id]: {
              name: currentUser.name,
              avatar: currentUser.avatar || '',
              points: Number(currentUser.points) || 0,
            },
          },
          categories: [
            {
              id: 'cat-main',
              label: 'Cuadro Único',
              drawSize: Number(drawSize),
              entryFee: 0,
              matchFormat: format,
              participantsIds: [currentUser.id],
              pendingPaymentIds: [],
              roundDeadlines: {},
            },
          ],
          matches: {},
          gallery: [],
        },
      },
    };

    if (onCreateRoom) onCreateRoom(newRoom);
    setName('');
    setIsSubmitting(false);
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Crear Sala Privada"
      subtitle="Mini-torneo con clave para tu grupo (S/ 0 · sin impacto en Ranking)"
      icon={<IconBadge name="users" variant="emerald" size={38} />}
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-tmd-stack">
        {reachedCap && (
          <div className="tt-tmd-director-alert">
            <strong>Límite alcanzado ({existingPrivateCount}/{maxAllowed} sala activa)</strong>
            <small>
              Puedes tener hasta {maxAllowed} sala activa a la vez
              {!currentUser?.isVip ? ' (Socios VIP hasta 3 salas)' : ''}. Puedes cerrar o eliminar tu
              sala anterior desde sus opciones.
            </small>
          </div>
        )}

        <div className="tt-pay-field">
          <label>Nombre de tu torneo entre amigos</label>
          <input
            type="text"
            className="tt-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Copa Domingo Los Pinos"
            maxLength={50}
            required
          />
        </div>

        <div className="tt-pay-field">
          <label>Cancha o lugar</label>
          <input
            type="text"
            className="tt-input"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="Ej. Country Club / Cancha El Tambo"
          />
        </div>

        <div className="tt-pay-field">
          <label>Formato de partido</label>
          <select
            className="tt-pay-select"
            value={format}
            onChange={(e) => setFormat(e.target.value)}
          >
            {Object.values(MATCH_FORMATS).map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </div>

        <div className="tt-pay-field">
          <label>Cupo máximo (desde 3 jugadores en Triangular o 4+ en Llaves)</label>
          <div className="tt-tmd-winner-pair is-three">
            {[4, 8, 16].map((sz) => (
              <button
                key={sz}
                type="button"
                className={drawSize === sz ? 'is-on' : ''}
                onClick={() => setDrawSize(sz)}
              >
                Hasta {sz}
              </button>
            ))}
          </div>
        </div>

        <small style={{ fontSize: '0.7rem', color: 'var(--tt-text-muted)', lineHeight: 1.4 }}>
          Se generará una clave corta única (ej. <b>TT-4829</b>) invisible en el listado público.
          Puedes cerrarla o eliminarla cuando quieras.
        </small>

        <button
          type="submit"
          disabled={reachedCap || isSubmitting}
          className="tt-btn tt-btn-primary"
          style={{ width: '100%' }}
        >
          {isSubmitting ? 'Creando sala...' : 'Crear Sala y Generar Clave'}
        </button>
      </form>
    </ModalPortal>
  );
}

/* ==========================================================================
   ASISTENTE 3 PASOS: PUBLICAR / EDITAR / DUPLICAR CAMPEONATO OFICIAL
   + CALCULADORA DE COSTOS Y PREMIOS EN EFECTIVO (#95) + SUGERIDOR GEMAS
   ========================================================================== */
export function AdminPublishTournamentModal({
  isOpen = false,
  onClose,
  clubs = [],
  players = [],
  editingTournament = null,
  duplicateFrom = null,
  onPublish,
  onNotify,
}) {
  const fileRef = useRef(null);
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Paso 1: Datos básicos + Afiche
  const [name, setName] = useState('');
  const [clubId, setClubId] = useState(clubs[0]?.id || 'club-country');
  const [surface, setSurface] = useState('Arcilla');
  const [tournamentScope, setTournamentScope] = useState('OPEN');
  const [organizerName, setOrganizerName] = useState('Comisión de Tenis');
  const [dateLabel, setDateLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [inscriptionDeadline, setInscriptionDeadline] = useState('');
  const [firstRoundDeadline, setFirstRoundDeadline] = useState('');
  const [bannerUrl, setBannerUrl] = useState(ASSETS.torneoApertura);
  const [uploadingBanner, setUploadingBanner] = useState(false);

  // Paso 2: Categorías (4/8/16/32 + personalizadas), Formato, Premios + Calculadora Costos (#95)
  const [entryFee, setEntryFee] = useState(50);
  const [modality, setModality] = useState('FLEXIBLE');
  const [matchFormat, setMatchFormat] = useState('LONG_9');
  const [selectedCats, setSelectedCats] = useState(['3ª', '4ª', '5ª A', '5ª B', 'Noveles', 'Damas']);
  const [customCatInput, setCustomCatInput] = useState('');
  const [drawSizePerCat, setDrawSizePerCat] = useState(16);
  const [hasConsolation, setHasConsolation] = useState(false);
  const [includesBalls, setIncludesBalls] = useState(true);

  const [prizeTrophy, setPrizeTrophy] = useState('Trofeo Oficial Campeón + Medalla Finalista');
  const [prizeCash, setPrizeCash] = useState('');
  const [prizeProShop, setPrizeProShop] = useState('');
  const [gemsChamp, setGemsChamp] = useState(80);
  const [gemsFinalist, setGemsFinalist] = useState(40);

  // Calculadora privada de costos y premios en efectivo (#95)
  const [showCostCalc, setShowCostCalc] = useState(false);
  const [calcExpectedPlayers, setCalcExpectedPlayers] = useState(16);
  const [calcSponsorCash, setCalcSponsorCash] = useState(0);
  const [calcCourtMode, setCalcCourtMode] = useState('FIXED');
  const [calcCourtFixed, setCalcCourtFixed] = useState(200);
  const [calcCourtPerMatch, setCalcCourtPerMatch] = useState(20);
  const [calcBallsCost, setCalcBallsCost] = useState(100);
  const [calcLightsCost, setCalcLightsCost] = useState(0);
  const [calcTrophiesCost, setCalcTrophiesCost] = useState(120);
  const [calcMarginPct, setCalcMarginPct] = useState(20);
  const [calcSplitMode, setCalcSplitMode] = useState('70_30');
  const [calcPrizeStyle, setCalcPrizeStyle] = useState('SCALABLE');

  // Paso 3: Cobro, Director, Reglas y Pop-up
  const [directorId, setDirectorId] = useState('');
  const [paymentMode, setPaymentMode] = useState('TOTAL_TENIS');
  const [customYape, setCustomYape] = useState('');
  const [customHolder, setCustomHolder] = useState('');
  const [commissionWhatsapp, setCommissionWhatsapp] = useState('');
  const [rulesText, setRulesText] = useState(
    'Torneo descentralizado: pacta con tu rival antes de la fecha límite, informa a la comisión para separar cancha y reporta el resultado.'
  );
  const [launchGiantPopup, setLaunchGiantPopup] = useState(false);

  // Hidratar o resetear limpio cada vez que abre (soporta Crear, Editar y Duplicar #6, #75, #107)
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setIsSubmitting(false);
    setShowCostCalc(false);
    setCustomCatInput('');

    const src = editingTournament || duplicateFrom;
    if (src) {
      const pro = getTournamentProConfig(src);
      setName(duplicateFrom ? `${src.name} (Nueva Edición)` : src.name || '');
      setClubId(src.clubId || clubs[0]?.id || 'club-country');
      setSurface(src.surface || 'Arcilla');
      setTournamentScope(pro.tournamentScope || 'OPEN');
      setOrganizerName(pro.organizerName || 'Comisión de Tenis');
      setDateLabel(duplicateFrom ? '' : src.dateLabel || '');
      setStartDate(duplicateFrom ? '' : pro.startDate || '');
      setInscriptionDeadline(duplicateFrom ? '' : pro.inscriptionDeadline || '');
      setFirstRoundDeadline('');
      setEntryFee(Number(src.entryFee) || 0);
      setModality(pro.modality || 'FLEXIBLE');
      setMatchFormat(pro.matchFormat || 'LONG_9');
      setSelectedCats(
        pro.categories?.length > 0
          ? pro.categories.map((c) => c.label)
          : ['3ª', '4ª', '5ª A', '5ª B', 'Noveles', 'Damas']
      );
      setDrawSizePerCat(Number(pro.categories?.[0]?.drawSize || src.drawSize) || 16);
      setHasConsolation(Boolean(src.hasConsolation));
      setIncludesBalls(src.includesBalls !== false);
      setBannerUrl(src.banner || src.bannerUrl || ASSETS.torneoApertura);
      setPrizeTrophy(src.prizes?.trophy || 'Trofeo Oficial Campeón + Medalla Finalista');
      const rawCash = String(src.prizes?.cash || '');
      setPrizeCash(rawCash.toLowerCase().includes('inscripción s/') ? '' : rawCash);
      setPrizeProShop(src.prizes?.proShop || '');
      const sug = getSuggestedTournamentGems(Number(src.drawSize) || 16);
      setGemsChamp(pro.gemRewards ? Number(pro.gemRewards.champion) || 0 : sug.champion);
      setGemsFinalist(pro.gemRewards ? Number(pro.gemRewards.finalist) || 0 : sug.finalist);
      setDirectorId(pro.directorId || '');
      setPaymentMode(pro.paymentConfig?.mode === 'ORGANIZER' ? 'ORGANIZER' : 'TOTAL_TENIS');
      setCustomYape(pro.paymentConfig?.mode === 'ORGANIZER' ? pro.paymentConfig.yapePlin || '' : '');
      setCustomHolder(pro.paymentConfig?.mode === 'ORGANIZER' ? pro.paymentConfig.holder || '' : '');
      setCommissionWhatsapp(pro.commissionWhatsapp || '');
      setRulesText(
        pro.rulesText ||
          'Torneo descentralizado: pacta con tu rival antes de la fecha límite, informa a la comisión para separar cancha y reporta el resultado.'
      );
      setLaunchGiantPopup(false);
    } else {
      setName('');
      setClubId(clubs[0]?.id || 'club-country');
      setSurface('Arcilla');
      setTournamentScope('OPEN');
      setOrganizerName('Comisión de Tenis');
      setDateLabel('');
      setStartDate('');
      setInscriptionDeadline('');
      setFirstRoundDeadline('');
      setEntryFee(50);
      setModality('FLEXIBLE');
      setMatchFormat('LONG_9');
      setSelectedCats(['3ª', '4ª', '5ª A', '5ª B', 'Noveles', 'Damas']);
      setDrawSizePerCat(16);
      setHasConsolation(false);
      setIncludesBalls(true);
      setBannerUrl(ASSETS.torneoApertura);
      setPrizeTrophy('Trofeo Oficial Campeón + Medalla Finalista');
      setPrizeCash('');
      setPrizeProShop('');
      setGemsChamp(80);
      setGemsFinalist(40);
      setDirectorId('');
      setPaymentMode('TOTAL_TENIS');
      setCustomYape('');
      setCustomHolder('');
      setCommissionWhatsapp('');
      setRulesText(
        'Torneo descentralizado: pacta con tu rival antes de la fecha límite, informa a la comisión para separar cancha y reporta el resultado.'
      );
      setLaunchGiantPopup(true);
    }
  }, [isOpen, editingTournament?.id, duplicateFrom?.id]);

  const finPlan = useMemo(
    () =>
      computeTournamentFinancialPlan({
        entryFee,
        expectedPlayers: calcExpectedPlayers,
        sponsorCash: calcSponsorCash,
        courtCostMode: calcCourtMode,
        courtFixedCost: calcCourtFixed,
        courtRatePerMatch: calcCourtPerMatch,
        ballsCost: includesBalls ? calcBallsCost : 0,
        lightsCost: calcLightsCost,
        trophiesOtherCost: calcTrophiesCost,
        organizerMarginPct: calcMarginPct,
        splitMode: calcSplitMode,
      }),
    [
      entryFee,
      calcExpectedPlayers,
      calcSponsorCash,
      calcCourtMode,
      calcCourtFixed,
      calcCourtPerMatch,
      includesBalls,
      calcBallsCost,
      calcLightsCost,
      calcTrophiesCost,
      calcMarginPct,
      calcSplitMode,
    ]
  );

  const toggleCat = (label) => {
    setSelectedCats((prev) =>
      prev.includes(label)
        ? prev.length > 1
          ? prev.filter((x) => x !== label)
          : prev
        : [...prev, label]
    );
  };

  const handleAddCustomCategory = () => {
    const clean = customCatInput.trim();
    if (clean.length < 2) return;
    if (!selectedCats.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setSelectedCats((prev) => [...prev, clean]);
    }
    setCustomCatInput('');
  };

  const handleApplyCalculatedCashPrize = () => {
    if (finPlan.champCash <= 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Ajusta cuota o costos: aún no queda bolsa neta positiva.', 'warning');
      return;
    }
    const prefix =
      calcPrizeStyle === 'SCALABLE' ? `Hasta S/ ${finPlan.champCash}` : `S/ ${finPlan.champCash}`;
    let txt = `${prefix} Campeón`;
    if (finPlan.finalistCash > 0) txt += ` · S/ ${finPlan.finalistCash} Finalista`;
    if (finPlan.semisCash > 0) txt += ` · S/ ${finPlan.semisCash} c/Semifinalista`;
    if (calcPrizeStyle === 'SCALABLE') txt += ` (base ${calcExpectedPlayers} inscritos)`;
    setPrizeCash(txt);
    triggerHaptic('success');
    if (onNotify) onNotify('Premio en efectivo aplicado al campeonato.', 'success');
  };

  const handleUploadBanner = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploadingBanner(true);
    try {
      const url = await uploadCompressedMedia(f, 'tournaments', `banner-${Date.now()}`);
      if (url) setBannerUrl(url);
    } catch {
      if (onNotify) onNotify('No se pudo subir el afiche.', 'warning');
    } finally {
      setUploadingBanner(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (name.trim().length < 4) {
      setStep(1);
      if (onNotify) onNotify('Escribe el nombre oficial del campeonato (mín. 4 letras).', 'warning');
      return;
    }
    if (inscriptionDeadline && firstRoundDeadline && firstRoundDeadline < inscriptionDeadline) {
      setStep(1);
      if (onNotify) {
        onNotify('La fecha límite de 1ª Ronda no puede ser anterior al cierre de inscripciones.', 'warning');
      }
      return;
    }
    if (paymentMode === 'ORGANIZER' && Number(entryFee) > 0 && !customYape.trim()) {
      setStep(3);
      if (onNotify) {
        onNotify('Ingresa el Yape / Plin del Club Organizador o elige Cobro vía TOTAL TENIS.', 'warning');
      }
      return;
    }

    setIsSubmitting(true);
    const clubObj = clubs.find((c) => c.id === clubId) || clubs[0];
    const dirObj = players.find((p) => p.id === directorId) || null;
    const prevPro = editingTournament ? getTournamentProConfig(editingTournament) : null;

    // Preservar inscritos y llaves existentes al editar un campeonato (#6, #80)
    const catObjs = selectedCats.map((lbl, idx) => {
      const existingCat = prevPro?.categories?.find(
        (c) => c.label.toLowerCase() === lbl.toLowerCase()
      );
      if (existingCat) {
        const hasPlayed = Object.keys(prevPro.matches || {}).some(
          (k) => k.startsWith(`${existingCat.id}__`) && prevPro.matches[k]?.status !== 'TBD'
        );
        return {
          ...existingCat,
          drawSize: existingCat.drawLocked ? existingCat.drawSize : Number(drawSizePerCat) || 16,
          entryFee: Math.max(0, Number(entryFee) || 0),
          matchFormat: hasPlayed ? existingCat.matchFormat : matchFormat,
        };
      }
      const dSize = Number(drawSizePerCat) || 16;
      const firstRdKey = dSize === 32 ? 'R32' : dSize === 8 ? 'QF' : dSize === 4 ? 'SF' : 'R16';
      return {
        id: `cat-${idx + 1}-${lbl.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        label: lbl,
        drawSize: dSize,
        entryFee: Math.max(0, Number(entryFee) || 0),
        matchFormat,
        participantsIds: [],
        pendingPaymentIds: [],
        waitlistIds: [],
        roundDeadlines: firstRoundDeadline ? { [firstRdKey]: firstRoundDeadline } : {},
      };
    });

    const paymentConfig =
      paymentMode === 'ORGANIZER' && customYape.trim()
        ? {
            mode: 'ORGANIZER',
            yapePlin: customYape.trim(),
            holder: customHolder.trim() || organizerName.trim() || clubObj?.name || 'Organizador',
            bankName: 'Pago directo al Club Organizador',
            bankAccount: customYape.trim(),
          }
        : {
            mode: 'TOTAL_TENIS',
            yapePlin: APP_CONFIG.paymentYapePlin || '964 812 340',
            holder: APP_CONFIG.paymentHolder || 'TOTAL TENIS · Organización Oficial',
            bankName: APP_CONFIG.paymentBank || 'BCP Soles',
            bankAccount: APP_CONFIG.paymentBankAccount || '355-98412031-0-42',
          };

    const cleanGemChamp = Math.max(0, Math.round(Number(gemsChamp) || 0));
    const cleanGemFinal = Math.max(0, Math.round(Number(gemsFinalist) || 0));
    const prizesObj = {
      ...(prizeTrophy.trim() ? { trophy: prizeTrophy.trim() } : {}),
      ...(prizeCash.trim() ? { cash: prizeCash.trim() } : {}),
      ...(prizeProShop.trim() ? { proShop: prizeProShop.trim() } : {}),
      points: 'Puntos ELO Oficiales por cada partido jugado',
      ...(cleanGemChamp > 0 || cleanGemFinal > 0
        ? {
            gems: `+${cleanGemChamp} 💎 Campeón${cleanGemFinal > 0 ? ` · +${cleanGemFinal} 💎 Finalista` : ''}`,
          }
        : {}),
    };

    const tid = editingTournament ? editingTournament.id : `torneo-${Date.now()}`;
    const builtTournament = {
      ...(editingTournament || {}),
      id: tid,
      name: name.trim(),
      shortName: name.trim().slice(0, 26),
      clubId: clubObj?.id || 'club-country',
      clubName: clubObj?.name || 'Sede Oficial',
      surface,
      status: editingTournament ? editingTournament.status : 'OPEN',
      dateLabel: dateLabel.trim() || startDate || 'PRÓXIMA FECHA',
      categoryLabel: selectedCats.join(' · '),
      drawSize: Number(drawSizePerCat) || 16,
      minPlayersForDraw: 3,
      entryFee: Math.max(0, Number(entryFee) || 0),
      includesBalls,
      includesItems: [
        includesBalls ? 'Pelotas presurizadas incluidas' : 'Pelotas por acuerdo en cancha',
        `Formato: ${MATCH_FORMATS[matchFormat]?.label}`,
        modality === 'FLEXIBLE'
          ? 'Modalidad descentralizada (pactas tu horario antes del cierre de ronda)'
          : 'Programación presencial oficial en sede',
        ...(hasConsolation ? ['Mínimo 2 partidos garantizados (Copa de Plata · Consuelo)'] : []),
      ],
      hasConsolation,
      banner: bannerUrl || ASSETS.torneoApertura,
      bannerUrl: bannerUrl || ASSETS.torneoApertura,
      prizes: prizesObj,
      participantsIds: editingTournament ? editingTournament.participantsIds || [] : [],
      pendingPaymentIds: editingTournament ? editingTournament.pendingPaymentIds || [] : [],
      bracketResults: {
        ...(editingTournament?.bracketResults || {}),
        _pro: {
          ...(prevPro || {}),
          visibility: 'PUBLIC',
          discipline: 'SINGLES',
          tournamentScope,
          organizerName: organizerName.trim() || clubObj?.name || 'TOTAL TENIS',
          directorId: dirObj?.id || null,
          directorName: dirObj?.name || '',
          commissionWhatsapp: commissionWhatsapp.trim() || clubObj?.whatsapp || '',
          modality,
          matchFormat,
          rulesText: rulesText.trim(),
          startDate,
          inscriptionDeadline,
          paymentConfig,
          gemRewards: { champion: cleanGemChamp, finalist: cleanGemFinal },
          financialPlan: finPlan,
          categories: catObjs,
          matches: prevPro?.matches || {},
          gallery: prevPro?.gallery || [],
          createdAt: prevPro?.createdAt || new Date().toISOString(),
        },
      },
    };

    if (onPublish) onPublish(builtTournament, launchGiantPopup, Boolean(editingTournament));
    setIsSubmitting(false);
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title={
        editingTournament
          ? 'Editar Campeonato Oficial'
          : duplicateFrom
          ? 'Duplicar Campeonato'
          : 'Publicar Campeonato Oficial'
      }
      subtitle={`Paso ${step} de 3 · ${
        step === 1 ? 'Datos y Afiche' : step === 2 ? 'Categorías, Premios y Costos' : 'Cobro y Director'
      }`}
      icon={<IconBadge name="trophy" variant="gold" size={38} />}
      isWide
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-tmd-stack">
        {/* Indicador visual 3 pasos (nivel Instagram, fácil en celular #83) */}
        <div className="tt-wiz-steps">
          {[
            { n: 1, lbl: '1. Básico' },
            { n: 2, lbl: '2. Premios' },
            { n: 3, lbl: '3. Cobro' },
          ].map((s) => (
            <button
              key={s.n}
              type="button"
              className={`tt-wiz-step ${step === s.n ? 'is-on' : step > s.n ? 'is-done' : ''}`}
              onClick={() => setStep(s.n)}
            >
              {s.lbl}
            </button>
          ))}
        </div>

        {/* PASO 1: DATOS BÁSICOS Y AFICHE */}
        {step === 1 && (
          <div className="tt-tmd-stack">
            <div className="tt-pay-field">
              <label>Nombre del Campeonato</label>
              <input
                type="text"
                className="tt-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Campeonato Singles Los Huancas"
                required
              />
            </div>

            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Sede Principal</label>
                <select className="tt-pay-select" value={clubId} onChange={(e) => setClubId(e.target.value)}>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="tt-pay-field">
                <label>Superficie</label>
                <select className="tt-pay-select" value={surface} onChange={(e) => setSurface(e.target.value)}>
                  {TOURNAMENT_SURFACES.map((sf) => (
                    <option key={sf} value={sf}>
                      {sf}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Organizador visible</label>
                <input
                  type="text"
                  className="tt-input"
                  value={organizerName}
                  onChange={(e) => setOrganizerName(e.target.value)}
                  placeholder="Ej. Comisión de Tenis · Los Huancas"
                />
              </div>
              <div className="tt-pay-field">
                <label>Alcance del torneo</label>
                <select
                  className="tt-pay-select"
                  value={tournamentScope}
                  onChange={(e) => setTournamentScope(e.target.value)}
                >
                  <option value="OPEN">Abierto (todos los clubes)</option>
                  <option value="CLUB_ONLY">Interno (solo socios de esta sede)</option>
                </select>
              </div>
            </div>

            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Fecha visible en tarjeta</label>
                <input
                  type="text"
                  className="tt-input"
                  value={dateLabel}
                  onChange={(e) => setDateLabel(e.target.value)}
                  placeholder="Ej. 15 – 28 DIC"
                />
              </div>
              <div className="tt-pay-field">
                <label>Fecha inicio (orden real)</label>
                <input
                  type="date"
                  className="tt-input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
            </div>

            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Cierre inscripciones (opcional)</label>
                <input
                  type="date"
                  className="tt-input"
                  value={inscriptionDeadline}
                  onChange={(e) => setInscriptionDeadline(e.target.value)}
                />
              </div>
              <div className="tt-pay-field">
                <label>Límite 1ª Ronda (opcional)</label>
                <input
                  type="date"
                  className="tt-input"
                  value={firstRoundDeadline}
                  onChange={(e) => setFirstRoundDeadline(e.target.value)}
                />
              </div>
            </div>

            {/* Vista previa real del Afiche (#52) */}
            <div className="tt-banner-preview-box">
              <SmartImage
                src={bannerUrl}
                fallbackSrc={ASSETS.torneoApertura}
                alt="Vista previa afiche"
                style={{ width: 92, height: 62, borderRadius: 11, objectFit: 'cover', flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleUploadBanner} />
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  style={{ width: '100%' }}
                  disabled={uploadingBanner}
                  onClick={() => fileRef.current?.click()}
                >
                  <TTIcon name="camera" size={15} />{' '}
                  {uploadingBanner ? 'Subiendo afiche...' : 'Cambiar Afiche del Torneo'}
                </button>
              </div>
            </div>

            <button type="button" className="tt-btn tt-btn-primary" onClick={() => setStep(2)}>
              Siguiente: Categorías y Premios →
            </button>
          </div>
        )}

        {/* PASO 2: CATEGORÍAS (4/8/16/32), PREMIOS Y CALCULADORA PRIVADA DE COSTOS (#95) */}
        {step === 2 && (
          <div className="tt-tmd-stack">
            <div className="tt-pay-field">
              <label>Categorías habilitadas (toca para activar o añade una propia)</label>
              <div className="tt-tmd-cats-wrap">
                {Array.from(new Set([...PRESET_CATEGORIES, ...selectedCats])).map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    className={`tt-tmd-cat-chip ${selectedCats.includes(lbl) ? 'is-on' : ''}`}
                    onClick={() => toggleCat(lbl)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <div className="tt-priv-join-row" style={{ marginTop: 4 }}>
                <input
                  type="text"
                  className="tt-input"
                  value={customCatInput}
                  onChange={(e) => setCustomCatInput(e.target.value)}
                  placeholder="Otra categoría ej. 3ª Damas, Sub-18..."
                />
                <button type="button" className="tt-btn tt-btn-secondary tt-btn-sm" onClick={handleAddCustomCategory}>
                  + Añadir
                </button>
              </div>
            </div>

            <div className="tt-tmd-grid-3">
              <div className="tt-pay-field">
                <label>Cupos/Cat.</label>
                <select
                  className="tt-pay-select"
                  value={drawSizePerCat}
                  onChange={(e) => {
                    const sz = Number(e.target.value);
                    setDrawSizePerCat(sz);
                    setCalcExpectedPlayers(sz);
                    const sug = getSuggestedTournamentGems(sz);
                    setGemsChamp(sug.champion);
                    setGemsFinalist(sug.finalist);
                  }}
                >
                  <option value={4}>4</option>
                  <option value={8}>8</option>
                  <option value={16}>16</option>
                  <option value={32}>32</option>
                </select>
              </div>
              <div className="tt-pay-field">
                <label>Inscripción (S/)</label>
                <input
                  type="number"
                  min={0}
                  className="tt-input"
                  value={entryFee}
                  onChange={(e) => setEntryFee(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div className="tt-pay-field">
                <label>Formato</label>
                <select className="tt-pay-select" value={matchFormat} onChange={(e) => setMatchFormat(e.target.value)}>
                  {Object.values(MATCH_FORMATS).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <label className="tt-tmd-check-inline">
                <input type="checkbox" checked={includesBalls} onChange={(e) => setIncludesBalls(e.target.checked)} />
                <span>Incluye pelotas</span>
              </label>
              <label className="tt-tmd-check-inline">
                <input type="checkbox" checked={hasConsolation} onChange={(e) => setHasConsolation(e.target.checked)} />
                <span>Incluir Ronda Consuelo</span>
              </label>
            </div>

            {/* CALCULADORA PRIVADA DE COSTOS Y PREMIOS EN EFECTIVO (#95 · SOLO ADMIN) */}
            <div className="tt-tmd-director-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="tt-tmd-kicker">CALCULADORA DE COSTOS Y BOLSA EN EFECTIVO (PRIVADA)</span>
                <button
                  type="button"
                  className="tt-copy-chip"
                  onClick={() => setShowCostCalc((v) => !v)}
                >
                  {showCostCalc ? 'Ocultar' : 'Abrir Calculadora'}
                </button>
              </div>

              {showCostCalc && (
                <div className="tt-tmd-stack" style={{ marginTop: 4 }}>
                  <div className="tt-tmd-grid-2">
                    <div className="tt-pay-field">
                      <label>Inscritos estimados (por cat.)</label>
                      <input type="number" min={3} max={32} className="tt-input" value={calcExpectedPlayers} onChange={(e) => setCalcExpectedPlayers(Number(e.target.value) || 0)} />
                    </div>
                    <div className="tt-pay-field">
                      <label>Aporte Sponsor (S/)</label>
                      <input type="number" min={0} className="tt-input" value={calcSponsorCash} onChange={(e) => setCalcSponsorCash(Number(e.target.value) || 0)} />
                    </div>
                  </div>

                  <div className="tt-tmd-grid-2">
                    <div className="tt-pay-field">
                      <label>Costo Canchas ({calcCourtMode === 'FIXED' ? 'Fijo S/' : `S/ × ${finPlan.estMatches} partidos`})</label>
                      <input
                        type="number"
                        min={0}
                        className="tt-input"
                        value={calcCourtMode === 'FIXED' ? calcCourtFixed : calcCourtPerMatch}
                        onChange={(e) =>
                          calcCourtMode === 'FIXED'
                            ? setCalcCourtFixed(Number(e.target.value) || 0)
                            : setCalcCourtPerMatch(Number(e.target.value) || 0)
                        }
                      />
                    </div>
                    <div className="tt-pay-field">
                      <label>Modo cobro cancha</label>
                      <select className="tt-pay-select" value={calcCourtMode} onChange={(e) => setCalcCourtMode(e.target.value)}>
                        <option value="FIXED">Monto fijo total</option>
                        <option value="PER_MATCH">Por partido jugado</option>
                      </select>
                    </div>
                  </div>

                  <div className="tt-tmd-grid-3">
                    <div className="tt-pay-field">
                      <label>Pelotas (S/)</label>
                      <input type="number" min={0} className="tt-input" value={calcBallsCost} onChange={(e) => setCalcBallsCost(Number(e.target.value) || 0)} />
                    </div>
                    <div className="tt-pay-field">
                      <label>Luz noche (S/)</label>
                      <input type="number" min={0} className="tt-input" value={calcLightsCost} onChange={(e) => setCalcLightsCost(Number(e.target.value) || 0)} />
                    </div>
                    <div className="tt-pay-field">
                      <label>Trofeos/Otros</label>
                      <input type="number" min={0} className="tt-input" value={calcTrophiesCost} onChange={(e) => setCalcTrophiesCost(Number(e.target.value) || 0)} />
                    </div>
                  </div>

                  <div className="tt-tmd-grid-2">
                    <div className="tt-pay-field">
                      <label>Margen Organizador (%)</label>
                      <input type="number" min={0} max={70} className="tt-input" value={calcMarginPct} onChange={(e) => setCalcMarginPct(Number(e.target.value) || 0)} />
                    </div>
                    <div className="tt-pay-field">
                      <label>Reparto de bolsa</label>
                      <select className="tt-pay-select" value={calcSplitMode} onChange={(e) => setCalcSplitMode(e.target.value)}>
                        <option value="70_30">70% Campeón / 30% Finalista</option>
                        <option value="60_25_15">60% / 25% / 15% Semis</option>
                      </select>
                    </div>
                  </div>

                  <div className={`tt-calc-result-box ${finPlan.isProfitable ? 'is-ok' : 'is-loss'}`}>
                    <div>
                      <small>Ingresos: S/ {finPlan.grossIncome} · Costos: S/ {finPlan.totalCosts} · Margen: S/ {finPlan.organizerReserve}</small>
                      {finPlan.isProfitable ? (
                        <strong>
                          Bolsa neta: S/ {finPlan.prizePool} → 🏆 S/ {finPlan.champCash} Campeón
                          {finPlan.finalistCash > 0 ? ` · S/ ${finPlan.finalistCash} Finalista` : ''}
                        </strong>
                      ) : (
                        <strong>
                          ⚠ Déficit de S/ {finPlan.deficit} · Necesitas mínimo {finPlan.breakEvenPlayers} inscritos para empatar
                        </strong>
                      )}
                    </div>
                    <div className="tt-tmd-winner-pair" style={{ marginTop: 6 }}>
                      <button type="button" className={calcPrizeStyle === 'SCALABLE' ? 'is-on' : ''} onClick={() => setCalcPrizeStyle('SCALABLE')}>
                        Escalable ("Hasta S/…")
                      </button>
                      <button type="button" className={calcPrizeStyle === 'GUARANTEED' ? 'is-on' : ''} onClick={() => setCalcPrizeStyle('GUARANTEED')}>
                        Premio Garantizado
                      </button>
                    </div>
                    <button
                      type="button"
                      className="tt-btn tt-btn-primary tt-btn-sm"
                      style={{ width: '100%', marginTop: 6 }}
                      onClick={handleApplyCalculatedCashPrize}
                    >
                      Aplicar premio sugerido al torneo
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* PREMIOS REALES EDITABLES (CERO CONFUSIÓN CON INSCRIPCIÓN) */}
            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Trofeo / Medallas</label>
                <input type="text" className="tt-input" value={prizeTrophy} onChange={(e) => setPrizeTrophy(e.target.value)} placeholder="Ej. Copa Oficial + Medalla" />
              </div>
              <div className="tt-pay-field">
                <label>Premio en Efectivo (opcional)</label>
                <input type="text" className="tt-input" value={prizeCash} onChange={(e) => setPrizeCash(e.target.value)} placeholder="Ej. Hasta S/ 350 Campeón · S/ 150 Finalista" />
              </div>
            </div>

            <div className="tt-pay-field">
              <label>Premio Pro Shop / Auspiciadores (opcional)</label>
              <input type="text" className="tt-input" value={prizeProShop} onChange={(e) => setPrizeProShop(e.target.value)} placeholder="Ej. 2 Tarros Pro + Encordado" />
            </div>

            {/* BONO DE GEMAS SOLO CAMPEÓN Y FINALISTA + ALERTA DE MARGEN */}
            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Bono Gemas Campeón (💎)</label>
                <input type="number" min={0} max={500} className="tt-input" value={gemsChamp} onChange={(e) => setGemsChamp(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="tt-pay-field">
                <label>Bono Gemas Finalista (💎)</label>
                <input type="number" min={0} max={300} className="tt-input" value={gemsFinalist} onChange={(e) => setGemsFinalist(Math.max(0, Number(e.target.value) || 0))} />
              </div>
            </div>
            {Number(gemsChamp) > 150 && (
              <small style={{ color: '#F59E0B', fontWeight: 800 }}>
                ⚠ Bono alto de Gemas ({gemsChamp} 💎). Revisa tu stock del Pro Shop antes de confirmar.
              </small>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="tt-btn tt-btn-ghost" onClick={() => setStep(1)}>
                ← Atrás
              </button>
              <button type="button" className="tt-btn tt-btn-primary" style={{ flex: 1 }} onClick={() => setStep(3)}>
                Siguiente: Cobro y Publicar →
              </button>
            </div>
          </div>
        )}

        {/* PASO 3: COBRO, DIRECTOR, REGLAS Y PUBLICAR */}
        {step === 3 && (
          <div className="tt-tmd-stack">
            <div className="tt-pay-field">
              <label>Modalidad de programación</label>
              <select className="tt-pay-select" value={modality} onChange={(e) => setModality(e.target.value)}>
                <option value="FLEXIBLE">Descentralizado (Flexible · jugadores pactan y reportan)</option>
                <option value="PRESENCIAL">Presencial (Orden de Juego fija en sede)</option>
              </select>
            </div>

            <div className="tt-tmd-director-box">
              <span className="tt-tmd-kicker">CONTROL COMERCIAL Y DIRECTOR DE TORNEO</span>
              <div className="tt-pay-field">
                <label>Asignar Director de Torneo (gestiona llaves y árbitros)</label>
                <select className="tt-pay-select" value={directorId} onChange={(e) => setDirectorId(e.target.value)}>
                  <option value="">— Solo yo (Admin Global) —</option>
                  {players.filter((pl) => !pl.isTutorOnly).map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name}
                    </option>
                  ))}
                </select>
              </div>

              {Number(entryFee) > 0 && (
                <>
                  <div className="tt-tmd-winner-pair">
                    <button type="button" className={paymentMode === 'TOTAL_TENIS' ? 'is-on' : ''} onClick={() => setPaymentMode('TOTAL_TENIS')}>
                      Cobro vía Yape TOTAL TENIS
                    </button>
                    <button type="button" className={paymentMode === 'ORGANIZER' ? 'is-on' : ''} onClick={() => setPaymentMode('ORGANIZER')}>
                      Cobro directo del Club
                    </button>
                  </div>

                  {paymentMode === 'ORGANIZER' && (
                    <div className="tt-tmd-grid-2">
                      <input type="text" className="tt-input" value={customYape} onChange={(e) => setCustomYape(e.target.value)} placeholder="Yape / Plin del Club *" />
                      <input type="text" className="tt-input" value={customHolder} onChange={(e) => setCustomHolder(e.target.value)} placeholder="Titular de la cuenta" />
                    </div>
                  )}
                </>
              )}

              <input
                type="text"
                className="tt-input"
                value={commissionWhatsapp}
                onChange={(e) => setCommissionWhatsapp(e.target.value)}
                placeholder="WhatsApp de comisión para separar cancha (opcional)"
              />
            </div>

            <div className="tt-pay-field">
              <label>Reglas de los partidos</label>
              <textarea className="tt-input" rows={2} value={rulesText} onChange={(e) => setRulesText(e.target.value)} />
            </div>

            {!editingTournament && (
              <label className="tt-tmd-check-inline">
                <input type="checkbox" checked={launchGiantPopup} onChange={(e) => setLaunchGiantPopup(e.target.checked)} />
                <span>Activar Pop-up Gigante al abrir la app</span>
              </label>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="tt-btn tt-btn-ghost" onClick={() => setStep(2)}>
                ← Atrás
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="tt-btn tt-btn-primary"
                style={{ flex: 1 }}
              >
                {isSubmitting
                  ? 'Guardando...'
                  : editingTournament
                  ? 'Guardar Cambios del Campeonato'
                  : 'Publicar Campeonato Oficial'}
              </button>
            </div>
          </div>
        )}
      </form>
    </ModalPortal>
  );
}

/* ==========================================================================
   SOLICITUD DE TORNEO PÚBLICO (ENVÍA DATOS AL ADMIN PARA CERRAR ACUERDO)
   ========================================================================== */
export function RequestOfficialTournamentModal({ isOpen = false, onClose, currentUser = null }) {
  const [clubName, setClubName] = useState('');
  const [dateEst, setDateEst] = useState('');
  const [cats, setCats] = useState('3ª, 4ª, 5ª A, 5ª B, Damas');
  const [fee, setFee] = useState('50');

  const handleSend = (e) => {
    e.preventDefault();
    const lines = [
      'Hola equipo TOTAL TENIS, quiero solicitar la publicación de un Campeonato Oficial en la app:',
      `• Solicitante: ${currentUser?.name || 'Organizador'}`,
      `• Club / Sede: ${clubName || 'Por definir'}`,
      `• Fecha estimada: ${dateEst || 'Por definir'}`,
      `• Categorías: ${cats}`,
      `• Inscripción estimada: S/ ${fee}`,
      'Quiero coordinar cuenta de Director de Torneo, llaves en vivo y difusión.',
    ].join('\n');
    window.open(buildWhatsappLink(APP_CONFIG.supportWhatsApp, lines), '_blank', 'noopener,noreferrer');
    triggerHaptic('success');
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Publicar un Torneo Oficial"
      subtitle="Para clubes, academias y copas abiertas en Huancayo"
      icon={<IconBadge name="shield" variant="gold" size={38} />}
      isTopLayer
    >
      <form onSubmit={handleSend} className="tt-tmd-stack">
        <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--tt-text-muted)', lineHeight: 1.45 }}>
          Los torneos públicos con inscripción pasan por validación de TOTAL TENIS para asignar tu{' '}
          <b>Cuenta Especial de Director</b>, llaves interactivas, <b>Modo Árbitro en vivo</b> y
          difusión destacada.
        </p>
        <input type="text" className="tt-input" value={clubName} onChange={(e) => setClubName(e.target.value)} placeholder="Nombre del Club o Sede" required />
        <input type="text" className="tt-input" value={dateEst} onChange={(e) => setDateEst(e.target.value)} placeholder="Fecha estimada (ej. 12 – 20 Dic)" required />
        <input type="text" className="tt-input" value={cats} onChange={(e) => setCats(e.target.value)} placeholder="Categorías" />
        <input type="text" className="tt-input" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="Cuota aproximada S/" />
        <button type="submit" className="tt-btn tt-btn-primary" style={{ width: '100%' }}>
          <TTIcon name="whatsapp" size={17} /> Coordinar Publicación con TOTAL TENIS
        </button>
      </form>
    </ModalPortal>
  );
}