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
  '3ª',
  '4ª',
  '5ª A',
  '5ª B',
  'Noveles',
  'Damas',
  'Bronce',
  'Plata',
  'Libre',
];

const POINT_SEQ = ['0', '15', '30', '40'];

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `TT-${code}`;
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

  return {
    enrolledCount,
    uniquePlayersCount: uniqueEnrolled.size,
    totalCapacity: safeCapacity,
    spotsLeft,
    fillPct,
    categoriesCount: categories.length,
    enrolledIds: Array.from(uniqueEnrolled),
    pendingIds: Array.from(uniquePending),
  };
}

export function isPrivateTournament(t) {
  return getTournamentProConfig(t).visibility === 'PRIVATE';
}

export function isPrivateRoomExpired(t) {
  if (!isPrivateTournament(t)) return false;
  if (t?.status === 'FINISHED') return false;
  const pro = getTournamentProConfig(t);
  if (!pro.createdAt) return false;
  const ageDays = (Date.now() - new Date(pro.createdAt).getTime()) / 86400000;
  if (Number.isNaN(ageDays) || ageDays < 7) return false;
  const totalEnrolled = pro.categories.reduce(
    (sum, c) => sum + (Array.isArray(c.participantsIds) ? c.participantsIds.length : 0),
    0
  );
  const playedMatches = Object.values(pro.matches || {}).filter(
    (m) => m && (m.status === 'FINISHED' || m.status === 'IN_PLAY')
  ).length;
  return totalEnrolled < 4 || playedMatches === 0;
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
export function createEmptyTournamentScore(formatKey = 'BEST_3') {
  return {
    format: MATCH_FORMATS[formatKey] ? formatKey : 'BEST_3',
    sets: [{ a: 0, b: 0 }],
    ptA: 0,
    ptB: 0,
    inTiebreak: false,
    tbA: 0,
    tbB: 0,
    history: [],
  };
}

export function formatTournamentLiveScore(scoreObj) {
  if (!scoreObj || !Array.isArray(scoreObj.sets)) return '';
  const setsStr = scoreObj.sets.map((s) => `${s.a}-${s.b}`).join(', ');
  if (scoreObj.inTiebreak) {
    return `${setsStr} [TB ${scoreObj.tbA}-${scoreObj.tbB}]`;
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
    if (winA || winB) {
      return { finished: true, winnerSide: winA ? 'A' : 'B', summary: `${s.a}-${s.b}` };
    }
    return { finished: false, winnerSide: null, summary: `${s.a}-${s.b}` };
  }

  if (fmt === 'FAST_4') {
    let setsA = 0;
    let setsB = 0;
    sets.forEach((s) => {
      if ((s.a >= 4 && s.a - s.b >= 2) || (s.a === 4 && s.b === 3)) setsA += 1;
      if ((s.b >= 4 && s.b - s.a >= 2) || (s.b === 4 && s.a === 3)) setsB += 1;
    });
    const sum = sets.map((s) => `${s.a}-${s.b}`).join(', ');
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
  const sum = sets
    .map((s, idx) => (idx === 2 ? `[${s.a}-${s.b}]` : `${s.a}-${s.b}`))
    .join(', ');
  if (setsA >= 2 || setsB >= 2) {
    return { finished: true, winnerSide: setsA >= 2 ? 'A' : 'B', summary: sum };
  }
  return { finished: false, winnerSide: null, summary: sum };
}

export function stepTournamentLiveScore(prevRaw, action, formatKey = 'BEST_3') {
  const cur = prevRaw?.sets ? prevRaw : createEmptyTournamentScore(formatKey);
  const fmt = cur.format || formatKey || 'BEST_3';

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
    sets: cur.sets.map((s) => ({ ...s })),
    ptA: cur.ptA,
    ptB: cur.ptB,
    inTiebreak: cur.inTiebreak,
    tbA: cur.tbA,
    tbB: cur.tbB,
  };
  const next = {
    ...snapForUndo,
    sets: cur.sets.map((s) => ({ ...s })),
    format: fmt,
    history: [...(cur.history || []).slice(-24), snapForUndo],
  };

  if (evaluateTournamentWinner(next).finished) return cur;

  const awardGame = (side) => {
    const idx = next.sets.length - 1;
    const s = next.sets[idx];
    if (side === 'A') s.a += 1;
    else s.b += 1;
    next.ptA = 0;
    next.ptB = 0;
    next.inTiebreak = false;
    next.tbA = 0;
    next.tbB = 0;

    if (fmt === 'LONG_9') {
      if (s.a === 8 && s.b === 8) next.inTiebreak = true;
      return;
    }

    if (fmt === 'FAST_4') {
      if (s.a === 3 && s.b === 3) {
        next.inTiebreak = true;
        return;
      }
      const setDone = (s.a >= 4 && s.a - s.b >= 2) || (s.b >= 4 && s.b - s.a >= 2) || (s.a === 4 && s.b === 3) || (s.b === 4 && s.a === 3);
      if (setDone && !evaluateTournamentWinner(next).finished) {
        next.sets.push({ a: 0, b: 0 });
      }
      return;
    }

    // BEST_3
    if (idx < 2 && s.a === 6 && s.b === 6) {
      next.inTiebreak = true;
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
    }
  };

  if (action === 'GAME_A' || action === 'GAME_B') {
    awardGame(action === 'GAME_A' ? 'A' : 'B');
    return next;
  }

  const side = action === 'PT_A' ? 'A' : 'B';
  const idx = next.sets.length - 1;

  // Super Tie-Break 3er set (cada punto suma directo al marcador del set 3)
  if (fmt === 'BEST_3' && idx === 2) {
    if (side === 'A') next.sets[2].a += 1;
    else next.sets[2].b += 1;
    return next;
  }

  if (next.inTiebreak) {
    if (side === 'A') next.tbA += 1;
    else next.tbB += 1;
    const tbTarget = fmt === 'FAST_4' ? 5 : 7;
    const tbWinA = next.tbA >= tbTarget && next.tbA - next.tbB >= 2;
    const tbWinB = next.tbB >= tbTarget && next.tbB - next.tbA >= 2;
    if (tbWinA || tbWinB) {
      awardGame(tbWinA ? 'A' : 'B');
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

  const ids = Array.isArray(resolvedCat?.participantsIds) ? [...resolvedCat.participantsIds] : [];

  const configuredMax = Number(resolvedCat?.drawSize) || Number(tournament?.drawSize) || 16;
  let drawSize = configuredMax;
  if (ids.length > 0 && ids.length <= 4) drawSize = 4;
  else if (ids.length > 4 && ids.length <= 8 && configuredMax >= 8) drawSize = 8;
  else if (ids.length > 8) drawSize = 16;
  else if (configuredMax === 4) drawSize = 4;
  else if (configuredMax === 8) drawSize = 8;
  else drawSize = 16;

  // Ordenamiento con BYE inteligente en los cabezas de serie cuando faltan jugadores
  const enrolledPlayers = ids.map((id) => playersMap[id]).filter(Boolean);
  const slotPlayers = Array(drawSize).fill(null);
  const byeCount =
    enrolledPlayers.length >= 2 && enrolledPlayers.length < drawSize
      ? drawSize - enrolledPlayers.length
      : 0;

  if (byeCount > 0) {
    const firstRoundMatchCount = drawSize / 2;
    let cursor = 0;
    // Primero colocamos al jugador A en cada cruce que recibe BYE (los mejores cabezas de serie)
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

  const proMatches = pro.matches || {};
  const legacySaved = tournament?.bracketResults || {};
  const deadlines = resolvedCat?.roundDeadlines || {};

  const resolveMatch = (matchId, pA, pB, roundKey, roundLabel, defaultCourt, fallbackSourceA, fallbackSourceB) => {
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
      isWalkover: Boolean(saved.isWalkover),
      status,
    };
  };

  let roundOf16 = [];
  let quarterFinals = [];
  let semiFinals = [];

  if (drawSize === 16) {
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
        `Ganador de octavos ${idx * 2 + 1}`,
        `Ganador de octavos ${idx * 2 + 2}`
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
        `Ganador de cuartos ${idx * 2 + 1}`,
        `Ganador de cuartos ${idx * 2 + 2}`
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
    'Ganador de semifinal 1',
    'Ganador de semifinal 2'
  );

  const firstRoundMatches = drawSize === 16 ? roundOf16 : drawSize === 8 ? quarterFinals : semiFinals;
  const consolationMatches = [];
  if (tournament?.hasConsolation && drawSize >= 8) {
    const losers = firstRoundMatches.map((m) => m.loser).filter(Boolean);
    const pairCount = Math.floor(losers.length / 2);
    for (let i = 0; i < pairCount; i += 1) {
      consolationMatches.push(
        resolveMatch(
          `CONS-${i + 1}`,
          losers[i * 2] || null,
          losers[i * 2 + 1] || null,
          'CONS',
          'Copa de Plata · Consuelo',
          `Cancha ${(i % 2) + 2}`,
          'Por definir',
          'Por definir'
        )
      );
    }
  }

  const allMatches = [...roundOf16, ...quarterFinals, ...semiFinals, finalMatch];
  const roundsOrder =
    drawSize === 16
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

  return {
    catId,
    drawSize,
    configuredMax,
    roundOf16,
    quarterFinals,
    semiFinals,
    finalMatch,
    consolationMatches,
    roundsOrder,
    allMatches,
    enrolledPlayers,
  };
}

/* ==========================================================================
   VISTA 1 DEL CUADRO: ÁRBOL PANORÁMICO HORIZONTAL (SIN RECORTES + CONECTORES)
   ========================================================================== */
export function PanoramicBracketTree({ roundsOrder = [], onSelectMatch }) {
  return (
    <div className="tt-ptree-scroll" role="region" aria-label="Árbol completo de llaves">
      <div className="tt-ptree-board">
        {roundsOrder.map((rd, colIdx) => (
          <div key={rd.key} className="tt-ptree-col">
            <div className={`tt-ptree-col-head ${rd.key === 'FINAL' ? 'is-final' : ''}`}>
              <span>{rd.label}</span>
            </div>
            <div className="tt-ptree-col-body">
              {rd.matches.map((m) => {
                const dl = computeDaysLeftInfo(m.deadlineIso);
                const liveTxt =
                  m.status === 'IN_PLAY' && m.liveScore
                    ? formatTournamentLiveScore(m.liveScore)
                    : null;
                return (
                  <button
                    key={m.compositeKey}
                    type="button"
                    className={`tt-ptree-match is-${m.status.toLowerCase()} ${
                      colIdx < roundsOrder.length - 1 ? 'has-connector' : ''
                    }`}
                    onClick={() => {
                      triggerHaptic('light');
                      if (onSelectMatch) onSelectMatch(m);
                    }}
                  >
                    <div className="tt-ptree-m-top">
                      <span>{m.id}</span>
                      {m.status === 'IN_PLAY' ? (
                        <span className="tt-ptree-live">● EN VIVO {liveTxt || ''}</span>
                      ) : m.status === 'PENDING_VALIDATION' ? (
                        <span className="tt-ptree-val">⏳ Validar</span>
                      ) : m.score ? (
                        <span className="tt-ptree-score">{m.score}</span>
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
                        {m.playerA?.isBye
                          ? 'BYE'
                          : m.playerA?.name || m.fallbackSourceA || 'Por definir'}
                      </span>
                      {m.winnerSide === 'A' && <b>✓</b>}
                    </div>

                    <div
                      className={`tt-ptree-slot ${m.winnerSide === 'B' ? 'is-win' : ''} ${
                        m.playerB?.isBye ? 'is-bye' : ''
                      }`}
                    >
                      <span className="tt-ptree-pname">
                        {m.playerB?.isBye
                          ? 'BYE'
                          : m.playerB?.name || m.fallbackSourceB || 'Por definir'}
                      </span>
                      {m.winnerSide === 'B' && <b>✓</b>}
                    </div>

                    {dl && m.status === 'SCHEDULED' && (
                      <div className="tt-ptree-foot">Fecha límite: {dl.pretty}</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ==========================================================================
   MODAL INTERACTIVO DE CRUCE: MODO ÁRBITRO EN VIVO + DIRECTOR + WHATSAPP + H2H
   ========================================================================== */
export function TournamentMatchDetailModal({
  match = null,
  tournament = null,
  categoryLabel = '',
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
  const fmtKey = pro?.matchFormat || 'BEST_3';
  const fmtInfo = MATCH_FORMATS[fmtKey] || MATCH_FORMATS.BEST_3;

  const [selectedJudgeId, setSelectedJudgeId] = useState(match?.judgeId || '');
  const [manualWinner, setManualWinner] = useState(match?.winnerSide || 'A');
  const [manualScore, setManualScore] = useState(match?.score || '');
  const [showDirectorEditor, setShowDirectorEditor] = useState(false);

  useEffect(() => {
    if (!match) return;
    setSelectedJudgeId(match.judgeId || '');
    setManualWinner(match.proposedWinnerSide || match.winnerSide || 'A');
    setManualScore(match.proposedScore || match.score || '');
    setShowDirectorEditor(false);
  }, [match?.compositeKey]);

  if (!match || !tournament) return null;

  const pA = match.playerA && !match.playerA.isBye ? match.playerA : null;
  const pB = match.playerB && !match.playerB.isBye ? match.playerB : null;
  const bothReady = Boolean(pA && pB);
  const isParticipantA = Boolean(currentUser?.id && pA?.id === currentUser.id);
  const isParticipantB = Boolean(currentUser?.id && pB?.id === currentUser.id);
  const isParticipant = isParticipantA || isParticipantB;
  const rivalPlayer = isParticipantA ? pB : isParticipantB ? pA : null;
  const rivalPhone = rivalPlayer ? getEffectiveContactPhone(rivalPlayer, players) : '';
  const isAssignedJudge = Boolean(currentUser?.id && match.judgeId === currentUser.id);
  const canOperateLiveScore = Boolean(bothReady && (isDirector || isAssignedJudge) && match.status !== 'FINISHED');

  const liveScore = match.liveScore || createEmptyTournamentScore(fmtKey);
  const evalLive = evaluateTournamentWinner(liveScore);
  const dlInfo = computeDaysLeftInfo(match.deadlineIso);

  const handleAssignReferee = () => {
    const judgeObj = players.find((p) => p.id === selectedJudgeId) || null;
    onSaveMatchPatch(match.compositeKey, {
      judgeId: judgeObj?.id || null,
      judgeName: judgeObj?.name || '',
      status: judgeObj && match.status === 'SCHEDULED' ? 'IN_PLAY' : match.status,
      liveScore: judgeObj ? match.liveScore || createEmptyTournamentScore(fmtKey) : match.liveScore,
    });
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        judgeObj
          ? `${judgeObj.name} asignado como Árbitro de ${match.id}. Ya puede llevar el marcador en vivo.`
          : 'Árbitro retirado de este cruce.',
        'success'
      );
    }
  };

  const handleStepLive = (action) => {
    const next = stepTournamentLiveScore(liveScore, action, fmtKey);
    onSaveMatchPatch(match.compositeKey, {
      status: 'IN_PLAY',
      liveScore: next,
    });
    triggerHaptic('light');
  };

  const handleFinishLiveFromReferee = () => {
    const ev = evaluateTournamentWinner(liveScore);
    if (!ev.finished || !ev.winnerSide) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(`Aún no se completa el formato (${fmtInfo.label}). Sigue marcando o usa el cierre manual del Director.`, 'warning');
      }
      return;
    }

    if (isDirector) {
      onSaveMatchPatch(
        match.compositeKey,
        {
          status: 'FINISHED',
          winnerSide: ev.winnerSide,
          score: ev.summary,
          liveScore,
          proposedWinnerSide: null,
          proposedScore: '',
        },
        { notifyAdvance: true, winnerId: ev.winnerSide === 'A' ? pA.id : pB.id }
      );
      triggerHaptic('success');
      if (onNotify) onNotify(`Resultado oficial validado (${ev.summary}). Ganador avanzado en la llave.`, 'success');
      if (onClose) onClose();
    } else {
      onSaveMatchPatch(match.compositeKey, {
        status: 'PENDING_VALIDATION',
        proposedWinnerSide: ev.winnerSide,
        proposedScore: ev.summary,
        proposedBy: currentUser?.name || 'Árbitro',
        liveScore,
      });
      triggerHaptic('success');
      if (onNotify) {
        onNotify('Marcador enviado al Director del Torneo para validación oficial.', 'success');
      }
      if (onClose) onClose();
    }
  };

  const handleDirectorValidateOrManual = (isWalkover = false) => {
    const finalScore = isWalkover ? 'W.O.' : manualScore.trim() || evalLive.summary || '6-4, 6-3';
    onSaveMatchPatch(
      match.compositeKey,
      {
        status: 'FINISHED',
        winnerSide: manualWinner,
        score: finalScore,
        isWalkover,
        proposedWinnerSide: null,
        proposedScore: '',
      },
      { notifyAdvance: true, winnerId: manualWinner === 'A' ? pA?.id : pB?.id }
    );
    triggerHaptic('success');
    if (onNotify) onNotify(`Llave actualizada (${finalScore}). El ganador avanzó a la siguiente ronda.`, 'success');
    if (onClose) onClose();
  };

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
        {/* Cabecera de estado + Fecha límite */}
        <div className="tt-tmd-meta-strip">
          <span className={`tt-tmd-pill is-${match.status.toLowerCase()}`}>
            {match.status === 'IN_PLAY'
              ? '● EN VIVO AHORA'
              : match.status === 'PENDING_VALIDATION'
              ? '⏳ PENDIENTE VALIDACIÓN DIRECTOR'
              : match.status === 'FINISHED'
              ? `✓ FINALIZADO · ${match.score}`
              : match.status === 'BYE'
              ? 'PASE DIRECTO (BYE)'
              : 'PROGRAMADO'}
          </span>
          {dlInfo && (
            <span className={`tt-tmd-pill ${dlInfo.expired ? 'is-warn' : ''}`}>
              {dlInfo.label} ({dlInfo.pretty})
            </span>
          )}
        </div>

        {/* Tarjeta VS con Fotos + Acceso a Perfil y H2H */}
        <div className="tt-tmd-vs-box">
          {[
            { player: pA, side: 'A', fallback: match.fallbackSourceA },
            { player: pB, side: 'B', fallback: match.fallbackSourceB },
          ].map(({ player, side, fallback }) => {
            const isWin = match.winnerSide === side;
            return (
              <div
                key={side}
                className={`tt-tmd-player-col ${isWin ? 'is-win' : ''}`}
                onClick={() => {
                  if (player && onOpenPlayerProfile) {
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
                <strong>{player ? player.name : fallback || 'Por definir'}</strong>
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

        {/* Acciones rápidas del Jugador (WhatsApp Rival, Comisión, H2H, Story) */}
        {bothReady && (
          <div className="tt-tmd-quick-row">
            {onOpenHeadToHead && currentUser && rivalPlayer && (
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
                href={buildWhatsappLink(
                  rivalPhone,
                  `Hola ${rivalPlayer?.name}, nos toca jugar en ${tournament.name} (${categoryLabel} · ${match.roundLabel})${
                    dlInfo ? ` antes del ${dlInfo.pretty}` : ''
                  }. ¿Qué día y hora te queda bien?`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="tt-btn tt-btn-primary tt-btn-sm"
              >
                <TTIcon name="whatsapp" size={15} />
                Coordinar con Rival
              </a>
            )}

            {isParticipant && match.status !== 'FINISHED' && (
              <button
                type="button"
                className="tt-btn tt-btn-secondary tt-btn-sm"
                onClick={() => {
                  triggerHaptic('success');
                  const targetIso = match.deadlineIso
                    ? `${match.deadlineIso}T18:00:00-05:00`
                    : new Date(Date.now() + 86400000).toISOString();
                  const ok = downloadMatchIcsFile({
                    uid: `torneo-${tournament.id}-${match.compositeKey}`,
                    title: `${tournament.shortName}: ${pA.name.split(' ')[0]} vs ${pB.name.split(' ')[0]}`,
                    location: `${tournament.clubName || 'Sede Torneo'}, Huancayo`,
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
                        clubName: tournament.name,
                        mode: isPrivateTournament(tournament) ? 'Amistoso' : 'Oficial',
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

        {/* MARCADOR EN VIVO (SOLO LECTURA PARA ESPECTADORES / INTERACTIVO PARA ÁRBITRO O DIRECTOR) */}
        {bothReady && (match.status === 'IN_PLAY' || match.status === 'PENDING_VALIDATION' || canOperateLiveScore) && (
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

            {canOperateLiveScore && (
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
                    className="tt-btn tt-btn-primary tt-btn-sm"
                    style={{ flex: 1 }}
                    onClick={handleFinishLiveFromReferee}
                  >
                    {isDirector
                      ? 'Cerrar y Avanzar Ganador'
                      : 'Finalizar y Enviar al Director'}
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
              ⏳ El Árbitro ({match.proposedBy || match.judgeName || 'Designado'}) envió el marcador:{' '}
              {match.proposedScore}
            </strong>
            <small>
              Ganador reportado: {match.proposedWinnerSide === 'A' ? pA.name : pB.name}. Solo tú
              puedes oficializar y avanzar esta llave.
            </small>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <button
                type="button"
                className="tt-btn tt-btn-primary tt-btn-sm"
                style={{ flex: 1 }}
                onClick={() => {
                  setManualWinner(match.proposedWinnerSide || 'A');
                  setManualScore(match.proposedScore || '');
                  onSaveMatchPatch(
                    match.compositeKey,
                    {
                      status: 'FINISHED',
                      winnerSide: match.proposedWinnerSide || 'A',
                      score: match.proposedScore || evalLive.summary || '6-4, 6-3',
                      proposedWinnerSide: null,
                      proposedScore: '',
                    },
                    {
                      notifyAdvance: true,
                      winnerId: (match.proposedWinnerSide || 'A') === 'A' ? pA.id : pB.id,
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
                  {players.map((pl) => (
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

            <button
              type="button"
              className="tt-btn tt-btn-ghost tt-btn-sm"
              style={{ width: '100%' }}
              onClick={() => setShowDirectorEditor((v) => !v)}
            >
              {showDirectorEditor
                ? 'Ocultar carga manual / W.O.'
                : 'Cargar Resultado Oficial / Aplicar W.O.'}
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
                      ? 'Ej. 9-6 o 9-8'
                      : fmtKey === 'FAST_4'
                      ? 'Ej. 4-2, 4-1'
                      : 'Ej. 6-4, 6-3'
                  }
                />

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="tt-btn tt-btn-primary tt-btn-sm"
                    style={{ flex: 1.4 }}
                    onClick={() => handleDirectorValidateOrManual(false)}
                  >
                    Guardar y Avanzar
                  </button>
                  <button
                    type="button"
                    className="tt-btn tt-btn-secondary tt-btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => handleDirectorValidateOrManual(true)}
                  >
                    Aplicar W.O.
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
   CREADOR DE SALA PRIVADA (ESTILO VIDEOJUEGO · DESDE 4 JUGADORES · 0 SPAM)
   ========================================================================== */
export function CreatePrivateRoomModal({
  isOpen = false,
  onClose,
  currentUser = null,
  clubs = [],
  existingPrivateCount = 0,
  onCreateRoom,
  onNotify,
}) {
  const [name, setName] = useState('');
  const [venue, setVenue] = useState(clubs[0]?.name || 'Cancha Libre Huancayo');
  const [format, setFormat] = useState('LONG_9');
  const [drawSize, setDrawSize] = useState(8);

  const maxAllowed = currentUser?.isVip ? 3 : 1;
  const reachedCap = existingPrivateCount >= maxAllowed;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!currentUser) return;
    if (reachedCap) {
      if (onNotify) {
        onNotify(
          `Ya tienes ${existingPrivateCount}/${maxAllowed} sala privada activa. Termina o archiva la actual para crear otra.`,
          'warning'
        );
      }
      return;
    }
    if (name.trim().length < 3) {
      if (onNotify) onNotify('Ponle un nombre a tu sala (mín. 3 letras).', 'warning');
      return;
    }

    const code = generateRoomCode();
    const todayPretty = new Date().toLocaleDateString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: 'short',
    }).toUpperCase();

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
      minPlayersForDraw: 4,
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
          accessCode: code,
          creatorId: currentUser.id,
          creatorName: currentUser.name,
          directorId: currentUser.id,
          directorName: currentUser.name,
          organizerName: `Anfitrión: ${currentUser.name}`,
          modality: 'FLEXIBLE',
          matchFormat: format,
          rulesText: 'Sala privada entre amigos. El anfitrión sortea la llave y puede designar árbitros en vivo.',
          createdAt: new Date().toISOString(),
          drawLocked: false,
          categories: [
            {
              id: 'cat-main',
              label: 'Cuadro Único',
              drawSize: Number(drawSize),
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
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Crear Sala Privada"
      subtitle="Mini-torneo con clave para tu grupo (0 cobro · 0 impacto en Ranking)"
      icon={<IconBadge name="users" variant="emerald" size={38} />}
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-tmd-stack">
        {reachedCap && (
          <div className="tt-tmd-director-alert">
            <strong>Límite alcanzado ({existingPrivateCount}/{maxAllowed} sala activa)</strong>
            <small>
              Puedes tener hasta {maxAllowed} sala activa a la vez
              {!currentUser?.isVip ? ' (Socios VIP hasta 3 salas)' : ''}.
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
          <label>Cupo máximo (se adapta con BYE desde 4 jugadores)</label>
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
          Se generará una clave corta (ej. <b>TT-4829</b>) invisible en el listado público. Si pasa
          7 días sin llegar a 4 jugadores o sin iniciar partidos, se archiva sola.
        </small>

        <button
          type="submit"
          disabled={reachedCap}
          className="tt-btn tt-btn-primary"
          style={{ width: '100%' }}
        >
          Crear Sala y Generar Clave
        </button>
      </form>
    </ModalPortal>
  );
}

/* ==========================================================================
   PUBLICADOR ADMIN DE TORNEO OFICIAL (MULTI-CATEGORÍA + DIRECTOR + PAGO + POP-UP)
   ========================================================================== */
export function AdminPublishTournamentModal({
  isOpen = false,
  onClose,
  clubs = [],
  players = [],
  onPublish,
  onNotify,
}) {
  const fileRef = useRef(null);
  const [name, setName] = useState('');
  const [clubId, setClubId] = useState(clubs[0]?.id || 'club-country');
  const [organizerName, setOrganizerName] = useState('Comisión de Tenis');
  const [dateLabel, setDateLabel] = useState('');
  const [inscriptionDeadline, setInscriptionDeadline] = useState('');
  const [firstRoundDeadline, setFirstRoundDeadline] = useState('');
  const [entryFee, setEntryFee] = useState(50);
  const [modality, setModality] = useState('FLEXIBLE');
  const [matchFormat, setMatchFormat] = useState('LONG_9');
  const [selectedCats, setSelectedCats] = useState(['3ª', '4ª', '5ª A', '5ª B', 'Noveles', 'Damas']);
  const [drawSizePerCat, setDrawSizePerCat] = useState(16);
  const [hasConsolation, setHasConsolation] = useState(false);
  const [includesBalls, setIncludesBalls] = useState(true);
  const [directorId, setDirectorId] = useState('');
  const [paymentMode, setPaymentMode] = useState('TOTAL_TENIS');
  const [customYape, setCustomYape] = useState('');
  const [customHolder, setCustomHolder] = useState('');
  const [commissionWhatsapp, setCommissionWhatsapp] = useState('');
  const [rulesText, setRulesText] = useState(
    'Torneo descentralizado: pacta con tu rival antes de la fecha límite, informa a la comisión para separar cancha y reporta el resultado.'
  );
  const [bannerUrl, setBannerUrl] = useState(ASSETS.torneoApertura);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [launchGiantPopup, setLaunchGiantPopup] = useState(true);

  const toggleCat = (label) => {
    setSelectedCats((prev) =>
      prev.includes(label) ? (prev.length > 1 ? prev.filter((x) => x !== label) : prev) : [...prev, label]
    );
  };

  const handleUploadBanner = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploadingBanner(true);
    try {
      const url = await uploadCompressedMedia(f, 'sponsors', `torneo-${Date.now()}`);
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
    if (name.trim().length < 4) {
      if (onNotify) onNotify('Escribe el nombre oficial del campeonato.', 'warning');
      return;
    }
    const clubObj = clubs.find((c) => c.id === clubId) || clubs[0];
    const dirObj = players.find((p) => p.id === directorId) || null;
    const catObjs = selectedCats.map((lbl, idx) => ({
      id: `cat-${idx + 1}-${lbl.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      label: lbl,
      drawSize: Number(drawSizePerCat) || 16,
      participantsIds: [],
      pendingPaymentIds: [],
      roundDeadlines: firstRoundDeadline ? { R16: firstRoundDeadline, QF: firstRoundDeadline } : {},
    }));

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

    const tid = `torneo-${Date.now()}`;
    const newTournament = {
      id: tid,
      name: name.trim(),
      shortName: name.trim().slice(0, 26),
      clubId: clubObj?.id || 'club-country',
      clubName: clubObj?.name || 'Sede Oficial',
      surface: 'Arcilla',
      status: 'OPEN',
      dateLabel: dateLabel.trim() || 'PRÓXIMA FECHA',
      categoryLabel: selectedCats.join(' · '),
      drawSize: Number(drawSizePerCat) || 16,
      minPlayersForDraw: 4,
      entryFee: Number(entryFee) || 0,
      includesBalls,
      includesItems: [
        includesBalls ? 'Pelotas presurizadas incluidas' : 'Pelotas por acuerdo en cancha',
        `Formato: ${MATCH_FORMATS[matchFormat]?.label}`,
        modality === 'FLEXIBLE'
          ? 'Modalidad descentralizada (pactas tu horario antes del cierre de ronda)'
          : 'Programación presencial oficial',
      ],
      hasConsolation,
      banner: bannerUrl || ASSETS.torneoApertura,
      prizes: {
        trophy: 'Trofeo Oficial de Campeón + Medalla Finalista',
        cash: `Premiación oficial · Inscripción S/ ${entryFee}`,
        points: 'Puntos Oficiales para Ranking TOTAL TENIS',
      },
      participantsIds: [],
      pendingPaymentIds: [],
      bracketResults: {
        _pro: {
          visibility: 'PUBLIC',
          organizerName: organizerName.trim() || clubObj?.name || 'TOTAL TENIS',
          directorId: dirObj?.id || null,
          directorName: dirObj?.name || '',
          commissionWhatsapp: commissionWhatsapp.trim() || clubObj?.whatsapp || '',
          modality,
          matchFormat,
          rulesText: rulesText.trim(),
          inscriptionDeadline,
          paymentConfig,
          categories: catObjs,
          matches: {},
          gallery: [],
          createdAt: new Date().toISOString(),
        },
      },
    };

    if (onPublish) onPublish(newTournament, launchGiantPopup);
    setName('');
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Publicar Campeonato Oficial"
      subtitle="Control total de categorías, cobro, Director y Pop-up Gigante"
      icon={<IconBadge name="trophy" variant="gold" size={38} />}
      isWide
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-tmd-stack">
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
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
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
        </div>

        <div className="tt-pay-field">
          <label>Categorías habilitadas (toca para activar/desactivar)</label>
          <div className="tt-tmd-cats-wrap">
            {PRESET_CATEGORIES.map((lbl) => (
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
        </div>

        <div className="tt-tmd-grid-2">
          <div className="tt-pay-field">
            <label>Formato de partido</label>
            <select className="tt-pay-select" value={matchFormat} onChange={(e) => setMatchFormat(e.target.value)}>
              {Object.values(MATCH_FORMATS).map((f) => (
                <option key={f.id} value={f.id}>{f.label}</option>
              ))}
            </select>
          </div>
          <div className="tt-pay-field">
            <label>Modalidad</label>
            <select className="tt-pay-select" value={modality} onChange={(e) => setModality(e.target.value)}>
              <option value="FLEXIBLE">Descentralizado (Flexible con fechas límite)</option>
              <option value="PRESENCIAL">Presencial (Horario fijo en sede)</option>
            </select>
          </div>
        </div>

        <div className="tt-tmd-grid-3">
          <div className="tt-pay-field">
            <label>Cupos/Cat.</label>
            <select className="tt-pay-select" value={drawSizePerCat} onChange={(e) => setDrawSizePerCat(Number(e.target.value))}>
              <option value={8}>8</option>
              <option value={16}>16</option>
            </select>
          </div>
          <div className="tt-pay-field">
            <label>Inscripción (S/)</label>
            <input type="number" min={0} className="tt-input" value={entryFee} onChange={(e) => setEntryFee(e.target.value)} />
          </div>
          <div className="tt-pay-field">
            <label>Fecha visible</label>
            <input type="text" className="tt-input" value={dateLabel} onChange={(e) => setDateLabel(e.target.value)} placeholder="28 NOV – 12 DIC" />
          </div>
        </div>

        <div className="tt-tmd-grid-2">
          <div className="tt-pay-field">
            <label>Cierre inscripciones (opcional)</label>
            <input type="date" className="tt-input" value={inscriptionDeadline} onChange={(e) => setInscriptionDeadline(e.target.value)} />
          </div>
          <div className="tt-pay-field">
            <label>Límite 1ª Ronda (opcional)</label>
            <input type="date" className="tt-input" value={firstRoundDeadline} onChange={(e) => setFirstRoundDeadline(e.target.value)} />
          </div>
        </div>

        <div className="tt-tmd-director-box">
          <span className="tt-tmd-kicker">CONTROL COMERCIAL Y CUENTA ESPECIAL DIRECTOR (SOLO ADMIN)</span>
          <div className="tt-pay-field">
            <label>Asignar Director de Torneo (gestiona llaves y árbitros, NO cambia cobro)</label>
            <select className="tt-pay-select" value={directorId} onChange={(e) => setDirectorId(e.target.value)}>
              <option value="">— Solo yo (Admin Global) —</option>
              {players.map((pl) => (
                <option key={pl.id} value={pl.id}>{pl.name}</option>
              ))}
            </select>
          </div>

          <div className="tt-tmd-winner-pair">
            <button type="button" className={paymentMode === 'TOTAL_TENIS' ? 'is-on' : ''} onClick={() => setPaymentMode('TOTAL_TENIS')}>
              Cobro vía Yape TOTAL TENIS
            </button>
            <button type="button" className={paymentMode === 'ORGANIZER' ? 'is-on' : ''} onClick={() => setPaymentMode('ORGANIZER')}>
              Cobro directo del Club (Licencia)
            </button>
          </div>

          {paymentMode === 'ORGANIZER' && (
            <div className="tt-tmd-grid-2">
              <input type="text" className="tt-input" value={customYape} onChange={(e) => setCustomYape(e.target.value)} placeholder="Yape / Plin del Club" />
              <input type="text" className="tt-input" value={customHolder} onChange={(e) => setCustomHolder(e.target.value)} placeholder="Titular de la cuenta" />
            </div>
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

        <div className="tt-tmd-grid-2">
          <div>
            <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleUploadBanner} />
            <button type="button" className="tt-btn tt-btn-secondary tt-btn-sm" style={{ width: '100%' }} disabled={uploadingBanner} onClick={() => fileRef.current?.click()}>
              <TTIcon name="camera" size={15} /> {uploadingBanner ? 'Subiendo afiche...' : 'Subir Afiche del Torneo'}
            </button>
          </div>
          <label className="tt-tmd-check-inline">
            <input type="checkbox" checked={launchGiantPopup} onChange={(e) => setLaunchGiantPopup(e.target.checked)} />
            <span>Activar Pop-up Gigante al abrir la app</span>
          </label>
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

        <button type="submit" className="tt-btn tt-btn-primary" style={{ width: '100%' }}>
          Publicar Campeonato Oficial
        </button>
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