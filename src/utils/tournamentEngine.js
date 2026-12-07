import { APP_CONFIG, getCategoryByPoints } from '../data/playersAndClubsData';

/* ==========================================================================
   TOTAL TENIS · MOTOR PURO DE TORNEOS PRO V4 (0 DEPENDENCIAS REACT / DOM)
   - Formatos: 1 Set a 6 | Pro Set 8 | Long Set 9 | FAST 4 | 3 Sets + STB 10
   - Eliminación Directa 4 / 8 / 16 / 32 (Azar puro por defecto · Sembrados opcionales)
   - Round Robin por Grupos Base 4 (3 a 32 jugadores · Propuestas automáticas para
     cantidades impares como 7, 15 o 30 · Circle Method por Fechas · Desempate ITF)
   - Copa de Plata (Consuelo) completa en Llaves y en Grupos
   - Soporte aislado para Invitados sin registro (Modo Profesor · 0 impacto en ELO)
   ========================================================================== */

export const MATCH_FORMATS = {
  SET_6: {
    id: 'SET_6',
    label: '1 Set a 6 games (TB 6-6)',
    shortLabel: '1 Set a 6',
    desc: '1 set oficial a 6 games (dif. 2 o Tie-Break a 7 pts en 6-6). Ideal para grupos y academias.',
  },
  PRO_8: {
    id: 'PRO_8',
    label: 'Pro Set a 8 games (TB 7-7)',
    shortLabel: 'Pro Set 8',
    desc: 'Gana el primero a 8 games (dif. 2 o Tie-Break a 7 pts en 7-7).',
  },
  LONG_9: {
    id: 'LONG_9',
    label: 'Long Set a 9 games (TB 8-8)',
    shortLabel: 'Long Set 9',
    desc: 'Gana el primero a 9 games (dif. 2 o Tie-Break a 7 pts en 8-8).',
  },
  FAST_4: {
    id: 'FAST_4',
    label: 'Torneo FAST 4 (Sets a 4)',
    shortLabel: 'FAST 4',
    desc: 'Mejor de 3 sets cortos a 4 games (Tie-Break a 5 pts en 3-3).',
  },
  BEST_3: {
    id: 'BEST_3',
    label: 'Mejor de 3 sets + STB a 10',
    shortLabel: '3 Sets + STB',
    desc: '2 sets a 6 games (TB en 6-6) + Super Tie-Break a 10 pts (dif. 2).',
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
const GROUP_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/* ==========================================================================
   1. UTILIDADES BASE: INVITADOS, CÓDIGOS, FECHAS PERÚ Y CALCULADORA
   ========================================================================== */
export function isGuestParticipantId(pid) {
  return String(pid || '').startsWith('guest-');
}

export function getMaxSeedsForDraw(participantCount = 8, configuredMax = 16) {
  const count = Math.max(0, Number(participantCount) || 0);
  const maxD = Number(configuredMax) || 16;
  const eff =
    count <= 4
      ? 4
      : count <= 8 && maxD >= 8
      ? 8
      : count <= 16 && maxD >= 16
      ? 16
      : 32;
  if (eff >= 32) return Math.min(8, count);
  if (eff >= 8) return Math.min(4, count);
  return Math.min(2, count);
}

export function parseGuestListText(rawText = '') {
  const lines = String(rawText || '')
    .split(/\r?\n|,|;/)
    .map((line) =>
      line
        .replace(/^\s*(?:\d+[\.)\-:]|[-•*▪︎◦►]+)\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((name) => name.length >= 2);
  const seen = new Set();
  const unique = [];
  for (const nm of lines) {
    const key = nm.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(nm.slice(0, 42));
    }
  }
  return unique;
}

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

export function getSuggestedTournamentGems(drawSize = 16) {
  const sz = Number(drawSize) || 16;
  if (sz >= 32) return { champion: 120, finalist: 60 };
  if (sz >= 16) return { champion: 80, finalist: 40 };
  return { champion: 40, finalist: 20 };
}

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
   2. ELEGIBILIDAD POR RANKING, DIVISIÓN Y CALIBRACIÓN
   ========================================================================== */
export function getPlayerRankTier(points = 0) {
  const pts = Number(points) || 0;
  if (pts >= 5000) return 5;
  if (pts >= 4000) return 4;
  if (pts >= 3000) return 3;
  if (pts >= 2000) return 2;
  if (pts >= 1000) return 1;
  return 0;
}

export function parseTournamentCategoryMeta(label = '') {
  const s = String(label || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const division =
    s.includes('damas') || s.includes('femenin')
      ? 'DAMAS'
      : s.includes('varon') || s.includes('masculin')
      ? 'VARONES'
      : 'ANY';

  const seniorOnly = s.includes('+40') || s.includes('senior') || s.includes('veteran');

  let tier = null;
  if (
    s.includes('1a') ||
    s.includes('1ª') ||
    s.includes('primera') ||
    s.includes('2a') ||
    s.includes('2ª') ||
    s.includes('segunda')
  ) {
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
  if (!player || player.isTutorOnly || player.isGuest) return false;
  return getPlayerCalibrationCount(player) < CALIBRATION_MIN_MATCHES;
}

export function evaluateCategoryEligibility(catObj, player, tournament = null, playersMap = null) {
  const proRaw = tournament?.bracketResults?._pro || {};
  const snapshots = proRaw.playerSnapshots || {};
  const hasPlayersMap = Boolean(playersMap && Object.keys(playersMap).length > 0);
  const rawIds = Array.from(new Set((catObj?.participantsIds || []).filter(Boolean)));
  const validEnrolled = hasPlayersMap
    ? rawIds.filter((id) => Boolean(playersMap[id] || snapshots[id]))
    : rawIds;
  const rawPending = Array.from(new Set((catObj?.pendingPaymentIds || []).filter(Boolean)));
  const drawSize = Number(catObj?.drawSize) || Number(tournament?.drawSize) || 16;
  const spotsLeft = Math.max(0, drawSize - validEnrolled.length);
  const isDrawn = Boolean(catObj?.drawLocked);
  const isManualClosed = Boolean(catObj?.inscriptionsClosed);
  const deadlineInfo = proRaw.inscriptionDeadline
    ? computeDaysLeftInfo(proRaw.inscriptionDeadline)
    : null;
  const meta = parseTournamentCategoryMeta(catObj?.label || '');
  const playerTier = player ? getPlayerRankTier(player.points) : null;
  const playerCatName = player ? getCategoryByPoints(player.points)?.name || '' : '';
  const isPrimaryMatch =
    Boolean(player) &&
    ((meta.tier !== null && playerTier === meta.tier) ||
      (meta.tier === null &&
        meta.division === 'DAMAS' &&
        String(player.division || '').toLowerCase() === 'damas'));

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
        return {
          ...baseObj,
          allowed: false,
          code: 'DIVISION_MISMATCH',
          reason: 'Solo Damas',
          isPrimary: false,
        };
      }
    } else if (meta.division === 'VARONES') {
      const div = String(player.division || '').trim().toLowerCase();
      if (div === 'damas') {
        return {
          ...baseObj,
          allowed: false,
          code: 'DIVISION_MISMATCH',
          reason: 'Solo Varones',
          isPrimary: false,
        };
      }
    }

    if (meta.seniorOnly) {
      const age = Number(player.age) || 0;
      if (age > 0 && age < 40) {
        return {
          ...baseObj,
          allowed: false,
          code: 'AGE_LIMIT',
          reason: 'Solo +40 años',
          isPrimary: false,
        };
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
  if (!catObj || !player || player.isGuest) return false;
  const meta = parseTournamentCategoryMeta(catObj.label || '');
  const snapPoints =
    catObj.enrolledPointsMap && catObj.enrolledPointsMap[player.id] !== undefined
      ? Number(catObj.enrolledPointsMap[player.id])
      : Number(player.points);
  if (
    meta.division === 'DAMAS' &&
    String(player.division || '').trim().toLowerCase() !== 'damas'
  ) {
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

/* ==========================================================================
   3. MOTOR INTELIGENTE DE ROUND ROBIN BASE 4 (CUALQUIER N DE 3 A 32)
   Jamás crea 1 bloque gigante de 8/16/32: divide en grupos de 4 ajustando a
   3 o 5 cuando el número no es múltiplo de 4, y propone opciones claras.
   ========================================================================== */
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

export function distributeGroupSizes(totalPlayers, groupCount) {
  const n = Math.max(0, Math.round(Number(totalPlayers) || 0));
  const k = Math.max(1, Math.round(Number(groupCount) || 1));
  const base = Math.floor(n / k);
  const rem = n % k;
  return Array.from({ length: k }, (_, i) => (i < rem ? base + 1 : base));
}

function makeProposalObj({
  id,
  groupSizes,
  playoffMode,
  recommended = false,
  title = '',
  advancementNote = '',
}) {
  const totalGroupMatches = groupSizes.reduce((acc, s) => acc + (s * (s - 1)) / 2, 0);
  const playoffMatches =
    playoffMode === 'R16_16'
      ? 15
      : playoffMode === 'QF_8'
      ? 7
      : playoffMode === 'SF_4'
      ? 3
      : playoffMode === 'FINAL_2'
      ? 1
      : 0;
  const minGroupSize = Math.min(...groupSizes);
  const maxGroupSize = Math.max(...groupSizes);
  const sizesLabel =
    minGroupSize === maxGroupSize
      ? `${groupSizes.length} ${groupSizes.length === 1 ? 'grupo' : 'grupos'} de ${minGroupSize}`
      : `${groupSizes.length} grupos (${groupSizes.join(' + ')})`;
  const playoffLabel =
    playoffMode === 'R16_16'
      ? 'Octavos (16) → Final'
      : playoffMode === 'QF_8'
      ? 'Cuartos (8) → Final'
      : playoffMode === 'SF_4'
      ? 'Semis (4) → Final'
      : playoffMode === 'FINAL_2'
      ? 'Gran Final (2)'
      : 'Campeón por Tabla';

  return {
    id,
    groupSizes,
    groupCount: groupSizes.length,
    playoffMode,
    recommended,
    title: title || `${sizesLabel} · ${playoffLabel}`,
    sizesLabel,
    playoffLabel,
    advancementNote,
    totalGroupMatches,
    playoffMatches,
    totalMatches: totalGroupMatches + playoffMatches,
    minMatchesPerPlayer: Math.max(2, minGroupSize - 1),
    maxGroupMatchesPerPlayer: Math.max(2, maxGroupSize - 1),
  };
}

export function getGroupProposals(participantCount = 0) {
  const n = Math.max(0, Math.min(32, Math.round(Number(participantCount) || 0)));
  if (n < 3) return [];

  if (n <= 5) {
    return [
      makeProposalObj({
        id: `G1-${n}-FINAL`,
        groupSizes: [n],
        playoffMode: 'FINAL_2',
        recommended: true,
        advancementNote: 'Todos contra todos + Gran Final (1º vs 2º).',
      }),
      makeProposalObj({
        id: `G1-${n}-DIRECT`,
        groupSizes: [n],
        playoffMode: 'DIRECT_TABLE',
        advancementNote: 'Liga pura: el 1º de la tabla es Campeón directo.',
      }),
    ];
  }

  if (n <= 8) {
    const sizes2 = distributeGroupSizes(n, 2); // 6->3+3, 7->4+3, 8->4+4
    return [
      makeProposalObj({
        id: `G2-${n}-SF`,
        groupSizes: sizes2,
        playoffMode: 'SF_4',
        recommended: true,
        advancementNote: 'Top 2 de cada grupo → Semis cruzadas (1ºA vs 2ºB · 1ºB vs 2ºA).',
      }),
      makeProposalObj({
        id: `G2-${n}-FINAL`,
        groupSizes: sizes2,
        playoffMode: 'FINAL_2',
        advancementNote: 'Solo 1º de cada grupo → Gran Final directa (1ºA vs 1ºB).',
      }),
    ];
  }

  if (n <= 10) {
    const sizes3 = distributeGroupSizes(n, 3); // 9->3+3+3, 10->4+3+3
    const sizes2 = distributeGroupSizes(n, 2); // 9->5+4, 10->5+5
    return [
      makeProposalObj({
        id: `G3-${n}-SF`,
        groupSizes: sizes3,
        playoffMode: 'SF_4',
        recommended: true,
        advancementNote: 'Avanzan los 3 primeros + el mejor 2º (por %) → Semis.',
      }),
      makeProposalObj({
        id: `G2-${n}-SF`,
        groupSizes: sizes2,
        playoffMode: 'SF_4',
        advancementNote: 'Más partidos en grupo: Top 2 de c/u → Semis cruzadas.',
      }),
    ];
  }

  if (n === 11) {
    const sizes3 = distributeGroupSizes(11, 3); // 4+4+3
    return [
      makeProposalObj({
        id: 'G3-11-SF',
        groupSizes: sizes3,
        playoffMode: 'SF_4',
        recommended: true,
        advancementNote: 'Avanzan los 3 primeros + el mejor 2º (por %) → Semis.',
      }),
      makeProposalObj({
        id: 'G3-11-QF',
        groupSizes: sizes3,
        playoffMode: 'QF_8',
        advancementNote: 'Top 2 de cada grupo + 2 mejores 3ºs → Cuartos (8).',
      }),
    ];
  }

  if (n === 12) {
    return [
      makeProposalObj({
        id: 'G3-12-SF',
        groupSizes: [4, 4, 4],
        playoffMode: 'SF_4',
        recommended: true,
        advancementNote: '3 grupos exactos de 4 · 3 primeros + mejor 2º → Semis.',
      }),
      makeProposalObj({
        id: 'G4-12-QF',
        groupSizes: [3, 3, 3, 3],
        playoffMode: 'QF_8',
        advancementNote: '4 grupos de 3 · Top 2 de cada grupo → Cuartos exactos (8).',
      }),
    ];
  }

  if (n <= 15) {
    const sizes4 = distributeGroupSizes(n, 4); // 13->4+3+3+3, 14->4+4+3+3, 15->4+4+4+3
    const sizes3 = distributeGroupSizes(n, 3); // 13->5+4+4, 14->5+5+4, 15->5+5+5
    return [
      makeProposalObj({
        id: `G4-${n}-QF`,
        groupSizes: sizes4,
        playoffMode: 'QF_8',
        recommended: true,
        advancementNote: 'Top 2 de cada grupo → Cuartos exactos de 8 (cero BYE).',
      }),
      makeProposalObj({
        id: `G3-${n}-SF`,
        groupSizes: sizes3,
        playoffMode: 'SF_4',
        advancementNote: 'Grupos de 4–5: 3 primeros + mejor 2º → Semis directas.',
      }),
    ];
  }

  if (n === 16) {
    return [
      makeProposalObj({
        id: 'G4-16-QF',
        groupSizes: [4, 4, 4, 4],
        playoffMode: 'QF_8',
        recommended: true,
        advancementNote: '4 grupos exactos de 4 · Top 2 de c/u → Cuartos exactos (8).',
      }),
      makeProposalObj({
        id: 'G4-16-SF',
        groupSizes: [4, 4, 4, 4],
        playoffMode: 'SF_4',
        advancementNote: 'Formato rápido: solo el 1º de cada grupo avanza a Semis.',
      }),
    ];
  }

  if (n <= 20) {
    const sizes4 = distributeGroupSizes(n, 4); // 17->5+4+4+4 .. 20->5+5+5+5
    const sizes5 = distributeGroupSizes(n, 5); // 17->4+4+3+3+3 .. 20->4+4+4+4+4
    return [
      makeProposalObj({
        id: `G5-${n}-QF`,
        groupSizes: sizes5,
        playoffMode: 'QF_8',
        recommended: true,
        advancementNote: 'Grupos base 4: 5 primeros + 3 mejores 2ºs (por %) → Cuartos (8).',
      }),
      makeProposalObj({
        id: `G4-${n}-QF`,
        groupSizes: sizes4,
        playoffMode: 'QF_8',
        advancementNote: 'Grupos de 4–5: Top 2 de cada grupo → Cuartos exactos (8).',
      }),
    ];
  }

  if (n <= 24) {
    const sizes6 = distributeGroupSizes(n, 6); // 21->4+4+4+3+3+3 .. 24->4×6
    const list = [
      makeProposalObj({
        id: `G6-${n}-QF`,
        groupSizes: sizes6,
        playoffMode: 'QF_8',
        recommended: true,
        advancementNote: '6 primeros + 2 mejores 2ºs (por %) → Cuartos exactos (8).',
      }),
      makeProposalObj({
        id: `G6-${n}-R16`,
        groupSizes: sizes6,
        playoffMode: 'R16_16',
        advancementNote: 'Top 2 de c/u + 4 mejores 3ºs (por %) → Octavos (16).',
      }),
    ];
    if (n === 24) {
      list.push(
        makeProposalObj({
          id: 'G8-24-R16',
          groupSizes: [3, 3, 3, 3, 3, 3, 3, 3],
          playoffMode: 'R16_16',
          advancementNote: '8 grupos de 3 · Top 2 de c/u → Octavos exactos (16).',
        })
      );
    } else {
      list.push(
        makeProposalObj({
          id: `G5-${n}-QF`,
          groupSizes: distributeGroupSizes(n, 5),
          playoffMode: 'QF_8',
          advancementNote: '5 grupos (4–5 c/u): 5 primeros + 3 mejores 2ºs → Cuartos (8).',
        })
      );
    }
    return list;
  }

  // N = 25..32
  const sizes8 = distributeGroupSizes(n, 8); // 25->4+3×7 .. 30->4×6+3×2 .. 32->4×8
  const sizes7 = distributeGroupSizes(n, 7); // 25->4×4+3×3 .. 30->5+5+4×5 .. 32->5×4+4×3
  const proposals = [
    makeProposalObj({
      id: `G8-${n}-R16`,
      groupSizes: sizes8,
      playoffMode: 'R16_16',
      recommended: true,
      advancementNote: '8 grupos base 4: Top 2 de cada grupo → Octavos exactos (16, cero BYE).',
    }),
    makeProposalObj({
      id: `G7-${n}-R16`,
      groupSizes: sizes7,
      playoffMode: 'R16_16',
      advancementNote: '7 grupos: Top 2 de cada grupo + 2 mejores 3ºs (por %) → Octavos (16).',
    }),
  ];
  if (n <= 30) {
    proposals.push(
      makeProposalObj({
        id: `G6-${n}-R16`,
        groupSizes: distributeGroupSizes(n, 6), // 30 -> 5×6
        playoffMode: 'R16_16',
        advancementNote: '6 grupos de 4–5: Top 2 de c/u + 4 mejores 3ºs → Octavos (16).',
      })
    );
  }
  return proposals;
}

/* Algoritmo Circle Method: programa un grupo en Fechas equilibradas (nadie juega 2 veces seguidas) */
export function generateRoundRobinSchedule(playerIds = []) {
  const clean = Array.from(new Set((playerIds || []).filter(Boolean)));
  if (clean.length < 2) return [];
  const list = clean.length % 2 === 1 ? [...clean, null] : [...clean];
  const m = list.length;
  const numRounds = m - 1;
  const fixed = list[0];
  const rotating = list.slice(1);
  const rounds = [];

  for (let r = 0; r < numRounds; r += 1) {
    const ring = [fixed, ...rotating];
    const matches = [];
    let restingId = null;
    for (let i = 0; i < m / 2; i += 1) {
      const a = ring[i];
      const b = ring[m - 1 - i];
      if (!a) restingId = b;
      else if (!b) restingId = a;
      else matches.push(r % 2 === 1 && i === 0 ? { a: b, b: a } : { a, b });
    }
    rounds.push({ roundNum: r + 1, matches, restingId });
    rotating.unshift(rotating.pop());
  }
  return rounds;
}

/* ==========================================================================
   4. GENERADOR OFICIAL DE SORTEO (ELIMINACIÓN DIRECTA 4/8/16/32 O GRUPOS BASE 4)
   - Por defecto: AZAR PURO (cabezas de serie 100 % opcionales).
   - Si el organizador activa Cabezas de Serie, respeta manualSeedIds o Ranking.
   ========================================================================== */
export function generateOfficialCategoryDraw(
  participantIds = [],
  playersMap = {},
  configuredMax = 16,
  method = 'PURE_RANDOM',
  stageMode = 'KNOCKOUT',
  manualSeedIds = [],
  groupProposalId = null
) {
  const uniqIds = Array.from(new Set((participantIds || []).filter(Boolean)));
  const count = uniqIds.length;
  const cleanManualSeeds = Array.from(
    new Set((manualSeedIds || []).filter((id) => uniqIds.includes(id)))
  );

  // MODO GRUPOS / ROUND ROBIN BASE 4 (o auto-activado si count === 3)
  if (count === 3 || (stageMode === 'GROUP_STAGE' && count >= 3)) {
    const proposals = getGroupProposals(count);
    const chosen =
      (groupProposalId && proposals.find((p) => p.id === groupProposalId)) ||
      proposals[0] ||
      makeProposalObj({
        id: `G1-${count}-FINAL`,
        groupSizes: [count],
        playoffMode: 'FINAL_2',
        recommended: true,
      });

    const byElo = [...uniqIds].sort(
      (a, b) => (Number(playersMap[b]?.points) || 0) - (Number(playersMap[a]?.points) || 0)
    );
    const maxGroupSeeds = Math.min(chosen.groupCount, count);
    const seededIds =
      method === 'PURE_RANDOM'
        ? []
        : cleanManualSeeds.length > 0
        ? cleanManualSeeds.slice(0, maxGroupSeeds)
        : byElo.slice(0, maxGroupSeeds);

    const seedMap = {};
    seededIds.forEach((id, idx) => {
      seedMap[id] = idx + 1;
    });

    const unseededShuffled = fisherYatesShuffle(uniqIds.filter((id) => !seededIds.includes(id)));
    const ordered =
      method === 'PURE_RANDOM' ? fisherYatesShuffle(uniqIds) : [...seededIds, ...unseededShuffled];

    // Distribución serpiente respetando capacidades exactas de cada grupo (ej. 4+4+4+3)
    const k = chosen.groupSizes.length;
    const buckets = Array.from({ length: k }, () => []);
    let idx = 0;
    let wave = 0;
    while (idx < ordered.length) {
      const orderIndices =
        wave % 2 === 0
          ? Array.from({ length: k }, (_, g) => g)
          : Array.from({ length: k }, (_, g) => k - 1 - g);
      let placedAny = false;
      for (const gIdx of orderIndices) {
        if (idx >= ordered.length) break;
        if (buckets[gIdx].length < chosen.groupSizes[gIdx]) {
          buckets[gIdx].push(ordered[idx++]);
          placedAny = true;
        }
      }
      if (!placedAny) break;
      wave += 1;
    }

    const groups = buckets.map((pIds, gIdx) => {
      const letter = GROUP_LETTERS[gIdx] || String(gIdx + 1);
      return {
        id: k === 1 ? 'G1' : `G${letter}`,
        label: k === 1 ? (count === 3 ? 'Triangular Único' : 'Grupo Único') : `Grupo ${letter}`,
        playerIds: pIds,
      };
    });

    return {
      stageMode: 'GROUP_STAGE',
      drawSize: count,
      slots: ordered,
      groups,
      groupProposalId: chosen.id,
      playoffMode: chosen.playoffMode,
      seedMap,
      method,
      seededAt: new Date().toISOString(),
    };
  }

  // MODO ELIMINACIÓN DIRECTA (4 / 8 / 16 / 32)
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
    const byeMatchIndices = fisherYatesShuffle(
      Array.from({ length: matchCount }, (_, i) => i)
    ).slice(0, byeCount);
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
      groupProposalId: '',
      playoffMode: '',
      seedMap,
      method: 'PURE_RANDOM',
      seededAt: new Date().toISOString(),
    };
  }

  // SEEDED_RANDOM (opcional): manualSeedIds o Ranking ELO
  const byElo = [...uniqIds].sort(
    (a, b) => (Number(playersMap[b]?.points) || 0) - (Number(playersMap[a]?.points) || 0)
  );
  const maxSeeds =
    drawSize >= 32
      ? Math.min(8, count)
      : drawSize >= 8
      ? Math.min(4, count)
      : Math.min(2, count);
  const seeds =
    cleanManualSeeds.length > 0
      ? cleanManualSeeds.slice(0, maxSeeds)
      : byElo.slice(0, maxSeeds);
  const numSeeds = seeds.length;
  const seedIdSet = new Set(seeds);
  const unseeded = fisherYatesShuffle(uniqIds.filter((id) => !seedIdSet.has(id)));

  const placedMatches = [];
  if (drawSize === 32) {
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
    const seedAnchorMatches =
      drawSize === 16 ? [0, 7, 4, 3] : drawSize === 8 ? [0, 3, 2, 1] : [0, 1];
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
    groupProposalId: '',
    playoffMode: '',
    seedMap,
    method: 'SEEDED_RANDOM',
    seededAt: new Date().toISOString(),
  };
}

/* Limpieza en cascada completa (R32/R16/QF/SF + Consuelo 8/16/32 + Grupos → Playoff) */
export function clearDownstreamMatchesForEdit(matchesMap = {}, catId, editedMatchId, drawSize = 16) {
  const next = { ...(matchesMap || {}) };
  if (!catId || !editedMatchId) return next;
  const idStr = String(editedMatchId);

  // Si se editó un partido de Fase de Grupos (ej. G1-M1, GA-M2), limpiar todo el Playoff posterior
  if (/^G[A-H1-8]-M\d+$/i.test(idStr)) {
    const prefix = `${catId}__`;
    Object.keys(next).forEach((k) => {
      if (!k.startsWith(prefix)) return;
      const mid = k.slice(prefix.length);
      if (
        mid === 'FINAL' ||
        mid === 'CONS_FINAL' ||
        mid === 'PLATA_FINAL' ||
        /^(R16|QF|SF|PO_|PLATA_|CONS_)/.test(mid)
      ) {
        delete next[k];
      }
    });
    return next;
  }

  const effDraw = Number(drawSize) || 16;
  const cascadeFrom = (mid) => {
    const parts = String(mid).split('-');
    const prefix = parts[0];
    const num = Number(parts[1]) || 1;
    let nextId = null;
    if (prefix === 'R32') nextId = `R16-${Math.ceil(num / 2)}`;
    else if (prefix === 'R16') nextId = `QF-${Math.ceil(num / 2)}`;
    else if (prefix === 'QF') nextId = `SF-${Math.ceil(num / 2)}`;
    else if (prefix === 'SF') nextId = 'FINAL';
    else if (prefix === 'CONS') {
      if (effDraw >= 32) nextId = `CONS_R2-${Math.ceil(num / 2)}`;
      else if (effDraw >= 16) nextId = `CONS_SF-${Math.ceil(num / 2)}`;
      else nextId = 'CONS_FINAL';
    } else if (prefix === 'CONS_R2') nextId = `CONS_SF-${Math.ceil(num / 2)}`;
    else if (prefix === 'CONS_SF') nextId = 'CONS_FINAL';
    else if (prefix === 'PLATA_SF') nextId = 'PLATA_FINAL';
    else if (prefix === 'PLATA_QF') nextId = `PLATA_SF-${Math.ceil(num / 2)}`;
    if (!nextId) return;
    const key = `${catId}__${nextId}`;
    if (next[key]) delete next[key];
    cascadeFrom(nextId);
  };

  cascadeFrom(idStr);
  return next;
}

/* ==========================================================================
   5. PARSER DE MARCADORES + TABLA DE POSICIONES ITF (H2H / SETS / GAMES)
   ========================================================================== */
export function parseMatchScoreSetsAndGames(scoreStr = '', winnerSide = null, isWalkover = false) {
  if (isWalkover || /^W\.?O\.?$/i.test(String(scoreStr || '').trim())) {
    return {
      setsA: winnerSide === 'A' ? 2 : 0,
      setsB: winnerSide === 'B' ? 2 : 0,
      gamesA: 0,
      gamesB: 0,
      isWalkover: true,
    };
  }
  const tokens = String(scoreStr || '')
    .replace(/RET\.?/gi, '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  let setsA = 0;
  let setsB = 0;
  let gamesA = 0;
  let gamesB = 0;

  tokens.forEach((tok) => {
    const isStb = tok.includes('[');
    const clean = tok.replace(/\([^)]*\)/g, '').replace(/[\[\]]/g, '').trim();
    const m = clean.match(/(\d+)\s*-\s*(\d+)/);
    if (!m) return;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (Number.isNaN(a) || Number.isNaN(b)) return;
    if (a > b) setsA += 1;
    else if (b > a) setsB += 1;
    if (isStb) {
      // Regla ITF: Super Tie-Break cuenta como 1 set y 1-0 game
      if (a > b) gamesA += 1;
      else if (b > a) gamesB += 1;
    } else {
      gamesA += a;
      gamesB += b;
    }
  });

  if (setsA === 0 && setsB === 0 && winnerSide) {
    if (winnerSide === 'A') setsA = 1;
    else if (winnerSide === 'B') setsB = 1;
  }

  return { setsA, setsB, gamesA, gamesB, isWalkover: false };
}

export function computeGroupStandings(groupPlayers = [], groupMatches = [], groupId = '') {
  const statsMap = {};
  (groupPlayers || []).forEach((pl) => {
    statsMap[pl.id] = {
      player: pl,
      groupId,
      played: 0,
      wins: 0,
      losses: 0,
      pts: 0,
      setsWon: 0,
      setsLost: 0,
      setsDiff: 0,
      gamesWon: 0,
      gamesLost: 0,
      gamesDiff: 0,
      winPct: 0,
      setsPct: 0,
      gamesPct: 0,
    };
  });

  const h2hWinnerMap = {};
  (groupMatches || []).forEach((m) => {
    if (m.status !== 'FINISHED' || !m.winnerSide || !m.playerA || !m.playerB) return;
    const aId = m.playerA.id;
    const bId = m.playerB.id;
    const stA = statsMap[aId];
    const stB = statsMap[bId];
    if (!stA || !stB) return;

    stA.played += 1;
    stB.played += 1;
    if (m.winnerSide === 'A') {
      stA.wins += 1;
      stA.pts += 2;
      stB.losses += 1;
      h2hWinnerMap[`${aId}|${bId}`] = aId;
      h2hWinnerMap[`${bId}|${aId}`] = aId;
    } else {
      stB.wins += 1;
      stB.pts += 2;
      stA.losses += 1;
      h2hWinnerMap[`${aId}|${bId}`] = bId;
      h2hWinnerMap[`${bId}|${aId}`] = bId;
    }

    const parsed = parseMatchScoreSetsAndGames(m.score, m.winnerSide, m.isWalkover);
    stA.setsWon += parsed.setsA;
    stA.setsLost += parsed.setsB;
    stB.setsWon += parsed.setsB;
    stB.setsLost += parsed.setsA;
    stA.gamesWon += parsed.gamesA;
    stA.gamesLost += parsed.gamesB;
    stB.gamesWon += parsed.gamesB;
    stB.gamesLost += parsed.gamesA;
  });

  const rows = Object.values(statsMap).map((r) => {
    const totalSets = r.setsWon + r.setsLost;
    const totalGames = r.gamesWon + r.gamesLost;
    return {
      ...r,
      setsDiff: r.setsWon - r.setsLost,
      gamesDiff: r.gamesWon - r.gamesLost,
      winPct: r.played > 0 ? r.wins / r.played : 0,
      setsPct: totalSets > 0 ? r.setsWon / totalSets : 0,
      gamesPct: totalGames > 0 ? r.gamesWon / totalGames : 0,
    };
  });

  // Contar cuántos jugadores comparten cada puntaje para aplicar H2H oficial cuando empatan exacto 2
  const ptsFreq = {};
  rows.forEach((r) => {
    ptsFreq[r.pts] = (ptsFreq[r.pts] || 0) + 1;
  });

  rows.sort((x, y) => {
    if (y.pts !== x.pts) return y.pts - x.pts;
    if (ptsFreq[x.pts] === 2) {
      const winnerId = h2hWinnerMap[`${x.player.id}|${y.player.id}`];
      if (winnerId === x.player.id) return -1;
      if (winnerId === y.player.id) return 1;
    }
    if (y.setsDiff !== x.setsDiff) return y.setsDiff - x.setsDiff;
    if (y.gamesDiff !== x.gamesDiff) return y.gamesDiff - x.gamesDiff;
    if (y.gamesWon !== x.gamesWon) return y.gamesWon - x.gamesWon;
    return (Number(y.player.points) || 0) - (Number(x.player.points) || 0);
  });

  return rows;
}

export function compareCrossGroupStandings(x, y) {
  if (Math.abs(y.winPct - x.winPct) > 1e-6) return y.winPct - x.winPct;
  if (Math.abs(y.setsPct - x.setsPct) > 1e-6) return y.setsPct - x.setsPct;
  if (Math.abs(y.gamesPct - x.gamesPct) > 1e-6) return y.gamesPct - x.gamesPct;
  const gDiffPerMatchY = y.played > 0 ? y.gamesDiff / y.played : 0;
  const gDiffPerMatchX = x.played > 0 ? x.gamesDiff / x.played : 0;
  if (Math.abs(gDiffPerMatchY - gDiffPerMatchX) > 1e-6) return gDiffPerMatchY - gDiffPerMatchX;
  return (Number(y.player?.points) || 0) - (Number(x.player?.points) || 0);
}

/* ==========================================================================
   6. CONFIGURACIÓN PRO Y RESUMEN ÚNICO DE INSCRITOS
   ========================================================================== */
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

  const categories = rawCategories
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
        groupProposalId: c.groupProposalId || '',
        playoffMode: c.playoffMode || '',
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
          drawSize:
            Number(t?.drawSize) === 4
              ? 4
              : Number(t?.drawSize) === 8
              ? 8
              : Number(t?.drawSize) === 32
              ? 32
              : 16,
          drawLocked: Boolean(
            raw.drawLocked || t?.status === 'IN_PLAY' || t?.status === 'FINISHED'
          ),
          stageMode: 'KNOCKOUT',
          groups: [],
          groupProposalId: '',
          playoffMode: '',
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

  // Auto-reconciliación solo si no fue explícitamente gestionado por categorías multi-cat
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
    } else if (!rawCategories) {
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
    if (!alreadyTracked && !rawCategories) {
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
    isDemo: Boolean(raw.isDemo),
    allowGuests: visibility === 'PRIVATE' ? raw.allowGuests !== false : false,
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
    financialPlan:
      raw.financialPlan && typeof raw.financialPlan === 'object' ? raw.financialPlan : null,
    playerSnapshots:
      raw.playerSnapshots && typeof raw.playerSnapshots === 'object'
        ? { ...raw.playerSnapshots }
        : {},
    gallery: Array.isArray(raw.gallery) ? raw.gallery : [],
    matches: raw.matches && typeof raw.matches === 'object' ? raw.matches : {},
    createdAt: raw.createdAt || null,
    drawLocked: Boolean(raw.drawLocked),
  };
}

export function getTournamentEnrollmentSummary(t, playersMap = null) {
  const pro = getTournamentProConfig(t, playersMap);
  const categories = pro.categories || [];
  const snapshots = pro.playerSnapshots || {};
  const hasPlayersMap = Boolean(playersMap && Object.keys(playersMap).length > 0);
  const resolveValidIds = (ids) => {
    const uniq = Array.from(new Set((ids || []).filter(Boolean)));
    return hasPlayersMap ? uniq.filter((id) => Boolean(playersMap[id] || snapshots[id])) : uniq;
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

/* Expiración segura: 30 días sin actividad (y jamás oculta al propio creador / profesor) */
export function isPrivateRoomExpired(t, viewerUserId = null) {
  if (!isPrivateTournament(t)) return false;
  if (t?.status === 'FINISHED') return false;
  const pro = getTournamentProConfig(t);
  if (pro.isDemo) return false;
  if (viewerUserId && pro.creatorId === viewerUserId) return false;
  if (pro.drawLocked) return false;
  if (!pro.createdAt) return false;
  const ageDays = (Date.now() - new Date(pro.createdAt).getTime()) / 86400000;
  if (Number.isNaN(ageDays) || ageDays < 30) return false;
  const totalEnrolled = pro.categories.reduce(
    (sum, c) => sum + (Array.isArray(c.participantsIds) ? c.participantsIds.length : 0),
    0
  );
  return totalEnrolled < 3;
}

export function isTournamentDirector(t, currentUser, isAdmin) {
  if (isAdmin) return true;
  if (!currentUser?.id || !t) return false;
  const pro = getTournamentProConfig(t);
  if (pro.isDemo) return true;
  if (pro.visibility === 'PRIVATE') return pro.creatorId === currentUser.id;
  return Boolean(pro.directorId && pro.directorId === currentUser.id);
}

/* ==========================================================================
   7. MOTOR DE MARCADOR EN VIVO Y VALIDACIÓN ESTRICTA (LOS 5 FORMATOS)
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

/* Validador estricto de 1 set según formato (bloquea 7-7, 8-6 en Set 6, 6-6, 0-0, etc.) */
export function validateSingleSetByFormat(aRaw, bRaw, fmtKey = 'BEST_3', isStbSet = false) {
  const a = Number(aRaw);
  const b = Number(bRaw);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) {
    return { valid: false, finished: false, winner: null, error: 'Solo enteros positivos.' };
  }
  const maxG = Math.max(a, b);
  const minG = Math.min(a, b);
  const winner = a > b ? 'A' : b > a ? 'B' : null;

  if (isStbSet) {
    if (maxG >= 10 && maxG - minG >= 2) {
      if (maxG > 10 && maxG - minG > 2) {
        return {
          valid: false,
          finished: false,
          winner: null,
          error: `Super Tie-Break >10 cierra con diferencia exacta de 2 (ej. ${minG + 2}-${minG}).`,
        };
      }
      return { valid: true, finished: true, winner };
    }
    return { valid: true, finished: false, winner: null };
  }

  if (fmtKey === 'FAST_4') {
    if (maxG > 4 || (a === 4 && b === 4)) {
      return { valid: false, finished: false, winner: null, error: 'En FAST 4 un set cierra en 4 (TB en 3-3; 4-4 no existe).' };
    }
    if (maxG === 4 && minG <= 3) return { valid: true, finished: true, winner };
    return { valid: true, finished: false, winner: null };
  }

  if (fmtKey === 'PRO_8') {
    if (maxG > 8 || (a === 8 && b === 8)) {
      return { valid: false, finished: false, winner: null, error: 'En Pro Set 8 el máximo es 8-7 (TB en 7-7; 8-8 no existe).' };
    }
    if (maxG === 8 && minG <= 7) return { valid: true, finished: true, winner };
    return { valid: true, finished: false, winner: null };
  }

  if (fmtKey === 'LONG_9') {
    if (maxG > 9 || (a === 9 && b === 9)) {
      return { valid: false, finished: false, winner: null, error: 'En Long Set 9 el máximo es 9-8 (TB en 8-8; 9-9 no existe).' };
    }
    if (maxG === 9 && minG <= 8) return { valid: true, finished: true, winner };
    return { valid: true, finished: false, winner: null };
  }

  // SET_6 y sets 1-2 de BEST_3
  if (maxG > 7 || (a === 7 && b === 7)) {
    return { valid: false, finished: false, winner: null, error: 'Un set a 6 no puede superar 7-6 ni quedar 7-7.' };
  }
  if (maxG === 7 && minG < 5) {
    return { valid: false, finished: false, winner: null, error: 'Un set no puede terminar 7-4 o menos; cierra en 6.' };
  }
  if ((maxG === 6 && minG <= 4) || (maxG === 7 && (minG === 5 || minG === 6))) {
    return { valid: true, finished: true, winner };
  }
  return { valid: true, finished: false, winner: null };
}

export function evaluateTournamentWinner(scoreObj) {
  if (!scoreObj || !Array.isArray(scoreObj.sets) || scoreObj.sets.length === 0) {
    return { finished: false, winnerSide: null, summary: '' };
  }
  const fmt = MATCH_FORMATS[scoreObj.format] ? scoreObj.format : 'BEST_3';
  const sets = scoreObj.sets;

  if (fmt === 'SET_6' || fmt === 'PRO_8' || fmt === 'LONG_9') {
    const s = sets[0] || { a: 0, b: 0 };
    const chk = validateSingleSetByFormat(s.a, s.b, fmt, false);
    const sum = formatSingleSetScore(s, 0, fmt);
    if (chk.valid && chk.finished && chk.winner) {
      return { finished: true, winnerSide: chk.winner, summary: sum };
    }
    return { finished: false, winnerSide: null, summary: sum };
  }

  let setsA = 0;
  let setsB = 0;
  for (let idx = 0; idx < sets.length; idx += 1) {
    const s = sets[idx];
    const chk = validateSingleSetByFormat(s.a, s.b, fmt, fmt === 'BEST_3' && idx === 2);
    if (!chk.valid) return { finished: false, winnerSide: null, summary: '' };
    if (chk.finished) {
      if (chk.winner === 'A') setsA += 1;
      else if (chk.winner === 'B') setsB += 1;
    }
  }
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

/* Validación estricta para reporte táctil rápido (bloquea 6-6, 0-0, 9-9, sets incompletos) */
export function validateQuickSetsScore(
  quickSets = [],
  fmtKey = 'BEST_3',
  useThirdStb = false,
  stbA = 10,
  stbB = 7
) {
  const fmt = MATCH_FORMATS[fmtKey] ? fmtKey : 'BEST_3';

  if (fmt === 'SET_6' || fmt === 'PRO_8' || fmt === 'LONG_9') {
    const s = quickSets[0] || { a: 0, b: 0 };
    const chk = validateSingleSetByFormat(s.a, s.b, fmt, false);
    if (!chk.valid || !chk.finished) {
      return {
        valid: false,
        winnerSide: null,
        summary: '',
        reason: chk.error || `Completa un set válido para ${MATCH_FORMATS[fmt].shortLabel}.`,
      };
    }
    return { valid: true, winnerSide: chk.winner, summary: `${s.a}-${s.b}`, reason: '' };
  }

  // FAST_4 o BEST_3 (2 sets + opcional 3er set / STB)
  const s1 = quickSets[0] || { a: 0, b: 0 };
  const s2 = quickSets[1] || { a: 0, b: 0 };
  const c1 = validateSingleSetByFormat(s1.a, s1.b, fmt, false);
  if (!c1.valid || !c1.finished) {
    return { valid: false, winnerSide: null, summary: '', reason: `Set 1: ${c1.error || 'Set incompleto.'}` };
  }
  const c2 = validateSingleSetByFormat(s2.a, s2.b, fmt, false);
  if (!c2.valid || !c2.finished) {
    return { valid: false, winnerSide: null, summary: '', reason: `Set 2: ${c2.error || 'Set incompleto.'}` };
  }
  let wA = (c1.winner === 'A' ? 1 : 0) + (c2.winner === 'A' ? 1 : 0);
  let wB = (c1.winner === 'B' ? 1 : 0) + (c2.winner === 'B' ? 1 : 0);
  const parts = [`${s1.a}-${s1.b}`, `${s2.a}-${s2.b}`];

  if (wA === 2 || wB === 2) {
    return { valid: true, winnerSide: wA === 2 ? 'A' : 'B', summary: parts.join(', '), reason: '' };
  }

  // Empate 1-1 en sets: exige 3er set / STB válido
  const c3 =
    fmt === 'FAST_4'
      ? validateSingleSetByFormat(stbA, stbB, 'FAST_4', false)
      : validateSingleSetByFormat(stbA, stbB, 'BEST_3', true);
  if (!c3.valid || !c3.finished) {
    return {
      valid: false,
      winnerSide: null,
      summary: '',
      reason:
        fmt === 'FAST_4'
          ? `3er Set FAST 4: ${c3.error || 'Completa el 3er set a 4 games.'}`
          : `Super Tie-Break: ${c3.error || 'Debe llegar al menos a 10 pts con diferencia de 2.'}`,
    };
  }
  parts.push(fmt === 'FAST_4' ? `${stbA}-${stbB}` : `[${stbA}-${stbB}]`);
  return { valid: true, winnerSide: c3.winner, summary: parts.join(', '), reason: '' };
}

export function validateManualTournamentScore(rawText = '', fmtKey = 'BEST_3') {
  const clean = String(rawText || '').trim();
  if (!clean) {
    return { valid: false, reason: 'Ingresa el marcador real del partido (ej. 6-4, 6-3).' };
  }
  if (/^(W\.?O\.?|RET\.?)/i.test(clean) || /\bRET\.?$/i.test(clean)) {
    return { valid: true, normalized: clean };
  }
  const tokens = clean.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) {
    return { valid: false, reason: 'Usa formato numérico de tenis (ej. 6-4, 6-3 o 9-6).' };
  }
  const fmt = MATCH_FORMATS[fmtKey] ? fmtKey : 'BEST_3';
  let wA = 0;
  let wB = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const isBracket = tok.includes('[');
    const noTb = tok.replace(/\([^)]*\)/g, '').replace(/[\[\]]/g, '').trim();
    const m = noTb.match(/^(\d+)\s*-\s*(\d+)$/);
    if (!m) {
      return { valid: false, reason: `Formato inválido en "${tok}". Usa ej. 6-4, 7-6(5) o [10-7].` };
    }
    const a = Number(m[1]);
    const b = Number(m[2]);
    const isStb = fmt === 'BEST_3' && (i === 2 || isBracket);
    const chk = validateSingleSetByFormat(a, b, fmt, isStb);
    if (!chk.valid || !chk.finished) {
      return { valid: false, reason: `Parcial "${tok}" inválido: ${chk.error || 'Set incompleto.'}` };
    }
    if (chk.winner === 'A') wA += 1;
    else if (chk.winner === 'B') wB += 1;
  }

  if (fmt === 'SET_6' || fmt === 'PRO_8' || fmt === 'LONG_9') {
    if (tokens.length !== 1) {
      return { valid: false, reason: `${MATCH_FORMATS[fmt].shortLabel} se juega a 1 solo set.` };
    }
    return { valid: true, normalized: clean, inferredWinnerSide: wA > wB ? 'A' : 'B' };
  }

  if (wA < 2 && wB < 2) {
    return { valid: false, reason: 'El partido al mejor de 3 sets requiere que un jugador gane 2 sets.' };
  }
  return { valid: true, normalized: clean, inferredWinnerSide: wA > wB ? 'A' : 'B' };
}

export function stepTournamentLiveScore(prevRaw, action, formatKey = 'BEST_3') {
  const cur = prevRaw?.sets ? prevRaw : createEmptyTournamentScore(formatKey);
  const fmt = MATCH_FORMATS[cur.format] ? cur.format : MATCH_FORMATS[formatKey] ? formatKey : 'BEST_3';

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

    if (fmt === 'SET_6') {
      if (s.a === 6 && s.b === 6) {
        next.inTiebreak = true;
        next.tbStartServer = next.serverSide;
      }
      return;
    }

    if (fmt === 'PRO_8') {
      if (s.a === 7 && s.b === 7) {
        next.inTiebreak = true;
        next.tbStartServer = next.serverSide;
      }
      return;
    }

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
      const chk = validateSingleSetByFormat(s.a, s.b, 'FAST_4', false);
      if (chk.finished && !evaluateTournamentWinner(next).finished) {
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
    const chk = validateSingleSetByFormat(s.a, s.b, 'BEST_3', idx === 2);
    if (chk.finished && !evaluateTournamentWinner(next).finished) {
      next.sets.push({ a: 0, b: 0 });
      if (next.sets.length === 3) {
        next.tbStartServer = next.serverSide;
      }
    }
  };

  if (action === 'GAME_A' || action === 'GAME_B') {
    const idx = next.sets.length - 1;
    if (fmt === 'BEST_3' && idx === 2) {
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
   8. CONSTRUCTOR COMPLETO DE CUADROS Y GRUPOS + PLAYOFF ORO / PLATA
   ========================================================================== */
function pickQualifiersAvoidingGroupRematch(topSeeds = [], challengers = []) {
  const remaining = [...challengers];
  const pairs = [];
  topSeeds.forEach((seedEntry) => {
    let pickIdx = remaining.findIndex((c) => c && c.groupId !== seedEntry?.groupId);
    if (pickIdx < 0) pickIdx = 0;
    const opp = remaining.splice(pickIdx, 1)[0] || null;
    pairs.push([seedEntry, opp]);
  });
  // Reparación por intercambio si el último cruce quedó con mismo grupo
  for (let i = 0; i < pairs.length; i += 1) {
    const [a1, b1] = pairs[i];
    if (a1 && b1 && a1.groupId && a1.groupId === b1.groupId) {
      for (let j = 0; j < pairs.length; j += 1) {
        if (i === j) continue;
        const [a2, b2] = pairs[j];
        if (a2 && b2 && a1.groupId !== b2.groupId && a2.groupId !== b1.groupId) {
          pairs[i] = [a1, b2];
          pairs[j] = [a2, b1];
          break;
        }
      }
    }
  }
  return pairs;
}

export function buildProCategoryBracket(tournament, catObj, playersMap, allPlayers) {
  const pro = getTournamentProConfig(tournament, playersMap);
  const catId = catObj?.id || pro.categories[0]?.id || 'cat-main';
  const resolvedCat =
    pro.categories.find((c) => c.id === catId) || catObj || pro.categories[0];
  const isLegacySingle =
    catId === 'cat-main' && !tournament?.bracketResults?._pro?.categories;
  const snapshots = pro.playerSnapshots || {};

  const resolvePlayerObj = (pid, seedNum = null) => {
    if (!pid) return null;
    if (pid === '__BYE__') {
      return { id: `BYE-${seedNum || Math.random()}`, isBye: true, name: 'BYE' };
    }
    const live = playersMap && playersMap[pid] ? playersMap[pid] : null;
    const snap = snapshots[pid] || null;
    const isGuest = Boolean(!live && (snap?.isGuest || isGuestParticipantId(pid)));
    const base =
      live ||
      (snap
        ? {
            id: pid,
            name: snap.name || (isGuest ? 'Invitado' : 'Jugador'),
            avatar: snap.avatar || '',
            points: Number(snap.points) || 0,
            isGuest,
            guestNote: snap.note || '',
            _archived: !isGuest,
          }
        : null);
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
  const enrolledPlayers = ids
    .map((id) => resolvePlayerObj(id, seedMap[id] || null))
    .filter(Boolean);

  const resolveMatch = (
    matchId,
    pA,
    pB,
    roundKey,
    roundLabel,
    defaultCourt,
    fallbackSourceA,
    fallbackSourceB,
    extraMeta = {}
  ) => {
    const compositeKey = `${catId}__${matchId}`;
    const saved =
      proMatches[compositeKey] || (isLegacySingle ? legacySaved[matchId] : null) || {};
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
      ...extraMeta,
    };
  };

  /* ------------------------------------------------------------------------
     MODO A: ROUND ROBIN POR GRUPOS BASE 4 + PLAYOFF ORO (Y PLATA OPCIONAL)
     ------------------------------------------------------------------------ */
  const isGroupStage =
    resolvedCat?.stageMode === 'GROUP_STAGE' &&
    Array.isArray(resolvedCat?.groups) &&
    resolvedCat.groups.length > 0;

  if (isDrawn && isGroupStage) {
    const groupTables = [];
    const groupMatchesAll = [];

    resolvedCat.groups.forEach((grp) => {
      const gPlayers = (grp.playerIds || [])
        .map((pid) => resolvePlayerObj(pid, seedMap[pid] || null))
        .filter(Boolean);
      const schedule = generateRoundRobinSchedule(gPlayers.map((p) => p.id));
      const pById = {};
      gPlayers.forEach((p) => {
        pById[p.id] = p;
      });

      const gMatches = [];
      const roundsFormatted = [];
      let pairIdx = 0;

      schedule.forEach((rd) => {
        const rdMatches = [];
        rd.matches.forEach(({ a, b }) => {
          pairIdx += 1;
          const m = resolveMatch(
            `${grp.id}-M${pairIdx}`,
            pById[a] || null,
            pById[b] || null,
            grp.id,
            `${grp.label} · Fecha ${rd.roundNum}`,
            `Cancha ${(pairIdx % 3) + 1}`,
            'Por definir',
            'Por definir',
            { groupId: grp.id, matchday: rd.roundNum }
          );
          gMatches.push(m);
          rdMatches.push(m);
          groupMatchesAll.push(m);
        });
        roundsFormatted.push({
          roundNum: rd.roundNum,
          matches: rdMatches,
          restingPlayer: rd.restingId ? pById[rd.restingId] || null : null,
        });
      });

      const standings = computeGroupStandings(gPlayers, gMatches, grp.id);
      const allGroupDone = gMatches.length > 0 && gMatches.every((m) => m.status === 'FINISHED');

      groupTables.push({
        id: grp.id,
        label: grp.label,
        standings,
        matches: gMatches,
        scheduleRounds: roundsFormatted,
        completed: allGroupDone,
      });
    });

    const allGroupsDone = groupTables.length > 0 && groupTables.every((g) => g.completed);
    const numGroups = groupTables.length;
    const defaultPlayoff =
      numGroups === 1
        ? 'FINAL_2'
        : numGroups <= 3
        ? 'SF_4'
        : numGroups <= 6
        ? 'QF_8'
        : 'R16_16';
    const playoffMode = resolvedCat.playoffMode || defaultPlayoff;

    const firsts = groupTables
      .map((g) => g.standings[0])
      .filter(Boolean)
      .sort(compareCrossGroupStandings);
    const seconds = groupTables
      .map((g) => g.standings[1])
      .filter(Boolean)
      .sort(compareCrossGroupStandings);
    const thirds = groupTables
      .map((g) => g.standings[2])
      .filter(Boolean)
      .sort(compareCrossGroupStandings);

    const playoffRounds = [];
    const playoffMatchesAll = [];
    let finalMatch = null;
    let champion = null;

    if (playoffMode === 'DIRECT_TABLE') {
      champion = allGroupsDone ? groupTables[0]?.standings[0]?.player || null : null;
    } else if (playoffMode === 'FINAL_2') {
      const p1 = allGroupsDone
        ? numGroups === 1
          ? groupTables[0]?.standings[0]?.player || null
          : groupTables[0]?.standings[0]?.player || null
        : null;
      const p2 = allGroupsDone
        ? numGroups === 1
          ? groupTables[0]?.standings[1]?.player || null
          : groupTables[1]?.standings[0]?.player || null
        : null;
      finalMatch = resolveMatch(
        'FINAL',
        p1,
        p2,
        'FINAL',
        'Gran Final',
        'Cancha Central',
        numGroups === 1 ? '1º del Grupo' : '1º Grupo A',
        numGroups === 1 ? '2º del Grupo' : '1º Grupo B'
      );
      playoffRounds.push({ key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] });
      playoffMatchesAll.push(finalMatch);
      champion = finalMatch?.winner || null;
    } else if (playoffMode === 'SF_4') {
      let sfPairs = [
        [null, null, '1º Grupo A', '2º Grupo B'],
        [null, null, '1º Grupo B', '2º Grupo A'],
      ];
      if (numGroups === 2) {
        sfPairs = [
          [
            allGroupsDone ? groupTables[0]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[1]?.standings[1]?.player || null : null,
            '1º Grupo A',
            '2º Grupo B',
          ],
          [
            allGroupsDone ? groupTables[1]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[0]?.standings[1]?.player || null : null,
            '1º Grupo B',
            '2º Grupo A',
          ],
        ];
      } else if (numGroups === 3) {
        if (allGroupsDone && firsts.length >= 3 && seconds.length >= 1) {
          const w1 = firsts[0];
          const w2 = firsts[1];
          const w3 = firsts[2];
          const best2 = seconds[0];
          if (best2.groupId === w1.groupId) {
            sfPairs = [
              [w1.player, w3.player, '1º Mejor', '3er Primero'],
              [w2.player, best2.player, '2º Mejor', 'Mejor 2º'],
            ];
          } else {
            sfPairs = [
              [w1.player, best2.player, '1º Mejor', 'Mejor 2º'],
              [w2.player, w3.player, '2º Mejor', '3er Primero'],
            ];
          }
        } else {
          sfPairs = [
            [null, null, '1º Mejor Primero', 'Mejor 2º'],
            [null, null, '2º Mejor Primero', '3er Primero'],
          ];
        }
      } else if (numGroups === 4) {
        sfPairs = [
          [
            allGroupsDone ? groupTables[0]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[3]?.standings[0]?.player || null : null,
            '1º Grupo A',
            '1º Grupo D',
          ],
          [
            allGroupsDone ? groupTables[1]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[2]?.standings[0]?.player || null : null,
            '1º Grupo B',
            '1º Grupo C',
          ],
        ];
      }

      const semiFinals = sfPairs.map(([pA, pB, fA, fB], idx) =>
        resolveMatch(`SF-${idx + 1}`, pA, pB, 'SF', 'Semifinal', 'Cancha Central', fA, fB)
      );
      finalMatch = resolveMatch(
        'FINAL',
        semiFinals[0]?.winner || null,
        semiFinals[1]?.winner || null,
        'FINAL',
        'Gran Final',
        'Cancha Central',
        'Ganador Semifinal 1',
        'Ganador Semifinal 2'
      );
      playoffRounds.push(
        { key: 'SF', label: 'Semifinales', short: 'Semis', matches: semiFinals },
        { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] }
      );
      playoffMatchesAll.push(...semiFinals, finalMatch);
      champion = finalMatch?.winner || null;
    } else if (playoffMode === 'QF_8') {
      let qfSpecs = [
        [null, null, '1º Grupo A', '2º Grupo B'],
        [null, null, '1º Grupo C', '2º Grupo D'],
        [null, null, '1º Grupo B', '2º Grupo A'],
        [null, null, '1º Grupo D', '2º Grupo C'],
      ];
      if (numGroups === 4) {
        qfSpecs = [
          [
            allGroupsDone ? groupTables[0]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[1]?.standings[1]?.player || null : null,
            '1º Grupo A',
            '2º Grupo B',
          ],
          [
            allGroupsDone ? groupTables[2]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[3]?.standings[1]?.player || null : null,
            '1º Grupo C',
            '2º Grupo D',
          ],
          [
            allGroupsDone ? groupTables[1]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[0]?.standings[1]?.player || null : null,
            '1º Grupo B',
            '2º Grupo A',
          ],
          [
            allGroupsDone ? groupTables[3]?.standings[0]?.player || null : null,
            allGroupsDone ? groupTables[2]?.standings[1]?.player || null : null,
            '1º Grupo D',
            '2º Grupo C',
          ],
        ];
      } else if (allGroupsDone) {
        const qual8 = [...firsts, ...seconds, ...thirds].slice(0, 8);
        const paired = pickQualifiersAvoidingGroupRematch(qual8.slice(0, 4), qual8.slice(4, 8));
        qfSpecs = paired.map(([eA, eB], idx) => [
          eA?.player || null,
          eB?.player || null,
          `Clasificado #${idx + 1}`,
          `Clasificado #${8 - idx}`,
        ]);
      } else {
        qfSpecs = [0, 1, 2, 3].map((i) => [
          null,
          null,
          `Clasificado #${i + 1}`,
          `Clasificado #${8 - i}`,
        ]);
      }

      const quarterFinals = qfSpecs.map(([pA, pB, fA, fB], idx) =>
        resolveMatch(`QF-${idx + 1}`, pA, pB, 'QF', 'Cuartos de Final', `Cancha ${(idx % 2) + 1}`, fA, fB)
      );
      const semiFinals = [0, 1].map((idx) =>
        resolveMatch(
          `SF-${idx + 1}`,
          quarterFinals[idx * 2]?.winner || null,
          quarterFinals[idx * 2 + 1]?.winner || null,
          'SF',
          'Semifinal',
          'Cancha Central',
          `Ganador Cuartos ${idx * 2 + 1}`,
          `Ganador Cuartos ${idx * 2 + 2}`
        )
      );
      finalMatch = resolveMatch(
        'FINAL',
        semiFinals[0]?.winner || null,
        semiFinals[1]?.winner || null,
        'FINAL',
        'Gran Final',
        'Cancha Central',
        'Ganador Semifinal 1',
        'Ganador Semifinal 2'
      );
      playoffRounds.push(
        { key: 'QF', label: 'Cuartos de Final', short: 'Cuartos', matches: quarterFinals },
        { key: 'SF', label: 'Semifinales', short: 'Semis', matches: semiFinals },
        { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] }
      );
      playoffMatchesAll.push(...quarterFinals, ...semiFinals, finalMatch);
      champion = finalMatch?.winner || null;
    } else if (playoffMode === 'R16_16') {
      let r16Specs = [];
      if (numGroups === 8) {
        const cross = [
          [0, 1], [2, 3], [4, 5], [6, 7],
          [1, 0], [3, 2], [5, 4], [7, 6],
        ];
        r16Specs = cross.map(([g1, g2]) => [
          allGroupsDone ? groupTables[g1]?.standings[0]?.player || null : null,
          allGroupsDone ? groupTables[g2]?.standings[1]?.player || null : null,
          `1º Grupo ${GROUP_LETTERS[g1]}`,
          `2º Grupo ${GROUP_LETTERS[g2]}`,
        ]);
      } else if (allGroupsDone) {
        const qual16 = [...firsts, ...seconds, ...thirds].slice(0, 16);
        const paired = pickQualifiersAvoidingGroupRematch(qual16.slice(0, 8), qual16.slice(8, 16));
        r16Specs = paired.map(([eA, eB], idx) => [
          eA?.player || null,
          eB?.player || null,
          `Clasificado #${idx + 1}`,
          `Clasificado #${16 - idx}`,
        ]);
      } else {
        r16Specs = Array.from({ length: 8 }, (_, idx) => [
          null,
          null,
          `Clasificado #${idx + 1}`,
          `Clasificado #${16 - idx}`,
        ]);
      }

      const roundOf16 = r16Specs.map(([pA, pB, fA, fB], idx) =>
        resolveMatch(`R16-${idx + 1}`, pA, pB, 'R16', 'Octavos de Final', `Cancha ${(idx % 3) + 1}`, fA, fB)
      );
      const quarterFinals = [0, 1, 2, 3].map((idx) =>
        resolveMatch(
          `QF-${idx + 1}`,
          roundOf16[idx * 2]?.winner || null,
          roundOf16[idx * 2 + 1]?.winner || null,
          'QF',
          'Cuartos de Final',
          `Cancha ${(idx % 2) + 1}`,
          `Ganador Octavos ${idx * 2 + 1}`,
          `Ganador Octavos ${idx * 2 + 2}`
        )
      );
      const semiFinals = [0, 1].map((idx) =>
        resolveMatch(
          `SF-${idx + 1}`,
          quarterFinals[idx * 2]?.winner || null,
          quarterFinals[idx * 2 + 1]?.winner || null,
          'SF',
          'Semifinal',
          'Cancha Central',
          `Ganador Cuartos ${idx * 2 + 1}`,
          `Ganador Cuartos ${idx * 2 + 2}`
        )
      );
      finalMatch = resolveMatch(
        'FINAL',
        semiFinals[0]?.winner || null,
        semiFinals[1]?.winner || null,
        'FINAL',
        'Gran Final',
        'Cancha Central',
        'Ganador Semifinal 1',
        'Ganador Semifinal 2'
      );
      playoffRounds.push(
        { key: 'R16', label: 'Octavos de Final', short: 'Octavos', matches: roundOf16 },
        { key: 'QF', label: 'Cuartos de Final', short: 'Cuartos', matches: quarterFinals },
        { key: 'SF', label: 'Semifinales', short: 'Semis', matches: semiFinals },
        { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] }
      );
      playoffMatchesAll.push(...roundOf16, ...quarterFinals, ...semiFinals, finalMatch);
      champion = finalMatch?.winner || null;
    }

    // Copa de Plata opcional desde Grupos (para 3ºs de cada grupo)
    const consolationMatches = [];
    const consolationRounds = [];
    if (tournament?.hasConsolation && numGroups >= 2 && thirds.length >= 2) {
      if (numGroups >= 4 && thirds.length >= 4) {
        const pSf = [0, 1].map((idx) =>
          resolveMatch(
            `PLATA_SF-${idx + 1}`,
            allGroupsDone ? thirds[idx]?.player || null : null,
            allGroupsDone ? thirds[3 - idx]?.player || null : null,
            'PLATA_SF',
            'Copa de Plata · Semis',
            'Cancha 2',
            numGroups === 4 ? `3º Grupo ${GROUP_LETTERS[idx]}` : `Mejor 3º #${idx + 1}`,
            numGroups === 4 ? `3º Grupo ${GROUP_LETTERS[3 - idx]}` : `Mejor 3º #${4 - idx}`,
            { isConsolation: true }
          )
        );
        const pFin = resolveMatch(
          'PLATA_FINAL',
          pSf[0]?.winner || null,
          pSf[1]?.winner || null,
          'PLATA_FINAL',
          'Final Copa de Plata',
          'Cancha 2',
          'Ganador Plata SF 1',
          'Ganador Plata SF 2',
          { isConsolation: true }
        );
        consolationRounds.push(
          { key: 'PLATA_SF', label: 'Plata · Semis', short: 'Semis', matches: pSf },
          { key: 'PLATA_FINAL', label: 'Final Copa de Plata', short: 'Final', matches: [pFin] }
        );
        consolationMatches.push(...pSf, pFin);
      } else {
        const pFin = resolveMatch(
          'PLATA_FINAL',
          allGroupsDone ? groupTables[0]?.standings[2]?.player || null : null,
          allGroupsDone ? groupTables[1]?.standings[2]?.player || null : null,
          'PLATA_FINAL',
          'Final Copa de Plata',
          'Cancha 2',
          '3º Grupo A',
          '3º Grupo B',
          { isConsolation: true }
        );
        consolationRounds.push({
          key: 'PLATA_FINAL',
          label: 'Final Copa de Plata',
          short: 'Final',
          matches: [pFin],
        });
        consolationMatches.push(pFin);
      }
    }

    const roundsOrder = [
      ...groupTables.map((g) => ({
        key: g.id,
        label: g.label,
        short: g.label,
        isGroupRound: true,
        matches: g.matches,
      })),
      ...playoffRounds,
    ];
    const allMatches = [...groupMatchesAll, ...playoffMatchesAll];
    const playedMatchesCount = allMatches.filter(
      (m) =>
        m.status === 'FINISHED' ||
        m.status === 'IN_PLAY' ||
        m.status === 'PENDING_VALIDATION'
    ).length;

    return {
      catId,
      stageMode: 'GROUP_STAGE',
      playoffMode,
      groupTables,
      playoffRounds,
      drawSize: enrolledPlayers.length,
      configuredMax,
      isDrawn: true,
      drawMethod: resolvedCat?.drawMethod || '',
      drawSeededAt: resolvedCat?.drawSeededAt || null,
      playedMatchesCount,
      champion,
      roundOf32: [],
      roundOf16: playoffRounds.find((r) => r.key === 'R16')?.matches || [],
      quarterFinals: playoffRounds.find((r) => r.key === 'QF')?.matches || [],
      semiFinals: playoffRounds.find((r) => r.key === 'SF')?.matches || [],
      finalMatch,
      consolationMatches,
      consolationRounds,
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
        `Ganador Octavos ${idx * 2 + 1}`,
        `Ganador Octavos ${idx * 2 + 2}`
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
        `Ganador Octavos ${idx * 2 + 1}`,
        `Ganador Octavos ${idx * 2 + 2}`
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
        `Ganador Cuartos ${idx * 2 + 1}`,
        `Ganador Cuartos ${idx * 2 + 2}`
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
    'Ganador Semifinal 1',
    'Ganador Semifinal 2'
  );

  // Copa de Plata (Consuelo) con posiciones fijas (soporta 8, 16 y 32 con árbol completo)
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
      const pA =
        mA?.status === 'BYE' ? { id: `CBYE-${i}A`, isBye: true, name: 'BYE' } : mA?.loser || null;
      const pB =
        mB?.status === 'BYE' ? { id: `CBYE-${i}B`, isBye: true, name: 'BYE' } : mB?.loser || null;
      return resolveMatch(
        `CONS-${i + 1}`,
        pA,
        pB,
        'CONS',
        'Copa de Plata · 1ª Ronda',
        `Cancha ${(i % 2) + 2}`,
        `Perdedor ${mA?.id || i * 2 + 1}`,
        `Perdedor ${mB?.id || i * 2 + 2}`,
        { isConsolation: true }
      );
    });
    consolationRounds.push({
      key: 'CONS',
      label: 'Consuelo 1ª R.',
      short: '1ª R.',
      matches: consR1,
    });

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
          `Ganador ${prevCons[i * 2 + 1]?.id}`,
          { isConsolation: true }
        )
      );
      consolationRounds.push({
        key: stepKey,
        label: stepLabel,
        short: nextCount === 2 ? 'Semis' : `R${roundStep}`,
        matches: nextRound,
      });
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
        `Ganador ${prevCons[1]?.id}`,
        { isConsolation: true }
      );
      consolationRounds.push({
        key: 'CONS_FINAL',
        label: 'Final Copa de Plata',
        short: 'Final',
        matches: [consFinal],
      });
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
          { key: 'SF', label: 'Semifinales', short: 'Semis', matches: semiFinals },
          { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
        ]
      : drawSize === 16
      ? [
          { key: 'R16', label: 'Octavos de Final', short: 'Octavos', matches: roundOf16 },
          { key: 'QF', label: 'Cuartos de Final', short: 'Cuartos', matches: quarterFinals },
          { key: 'SF', label: 'Semifinales', short: 'Semis', matches: semiFinals },
          { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
        ]
      : drawSize === 8
      ? [
          { key: 'QF', label: 'Cuartos de Final', short: 'Cuartos', matches: quarterFinals },
          { key: 'SF', label: 'Semifinales', short: 'Semis', matches: semiFinals },
          { key: 'FINAL', label: 'Gran Final', short: 'Final', matches: [finalMatch] },
        ]
      : [
          { key: 'SF', label: 'Semifinales', short: 'Semis', matches: semiFinals },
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
    playoffMode: '',
    groupTables: [],
    playoffRounds: roundsOrder,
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

export function findTournamentScheduleConflict(tournament, targetMatch, dateStr, timeStr) {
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