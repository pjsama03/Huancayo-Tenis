/* ==========================================================================
   TOTAL TENIS · BLOQUE 3 · GUARDIAS LÓGICAS PURAS (0 DEPENDENCIAS REACT/DOM)
   - Bloqueo pre-partido (15 min antes para jugadores; Admin libre)
   - Auto-cierre real 24 h para SCORE_PROPOSED
   - Reinicio semanal real de Gemas (Lunes 00:00 Perú) + Tope 25 Estándar / 65 VIP
   - Actividad mensual (4 PJ o 2 anti-escasez), alerta Día 21, anti-esquive y -35 pts con piso
   - 4 tarjetas limpias de Reglas Claras para bienvenida
   ========================================================================== */

export const PRE_MATCH_UPLOAD_GRACE_MINUTES = 15;
export const AUTO_CLOSE_PROPOSED_HOURS = 24;
export const WEEKLY_GEMS_CAP_STANDARD = 25;
export const WEEKLY_GEMS_CAP_VIP = 65;
export const MONTHLY_INACTIVITY_PENALTY = 35;
export const MONTHLY_INACTIVITY_MIN_POINTS = 2000;
export const MONTHLY_INACTIVITY_ALERT_DAY = 21;
export const ANTI_SCARCITY_MIN_RIVALS = 6;
export const MAX_OFFICIAL_ELO_WINDOW = 1200;

const PERU_OFFSET_MS = -5 * 60 * 60 * 1000; // America/Lima es UTC-5 fijo todo el año (sin DST)

/* --------------------------------------------------------------------------
   1. UTILIDADES DE CALENDARIO PERÚ (UTC-5 EXACTO, SIN DEPENDENCIA DE LOCALE)
   -------------------------------------------------------------------------- */
export function getPeruDateParts(refDate = new Date()) {
  const ms = refDate instanceof Date ? refDate.getTime() : new Date(refDate).getTime();
  const safeMs = Number.isNaN(ms) ? Date.now() : ms;
  const shifted = new Date(safeMs + PERU_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1; // 1..12
  const day = shifted.getUTCDate(); // 1..31
  const weekday = shifted.getUTCDay(); // 0=Dom, 1=Lun .. 6=Sab
  const monthKey = `${year}-${String(month).padStart(2, '0')}`;
  const dayKey = `${monthKey}-${String(day).padStart(2, '0')}`;
  return { year, month, day, weekday, monthKey, dayKey };
}

export function getPeruMondayStartMs(refDate = new Date()) {
  const ms = refDate instanceof Date ? refDate.getTime() : new Date(refDate).getTime();
  const safeMs = Number.isNaN(ms) ? Date.now() : ms;
  const shifted = new Date(safeMs + PERU_OFFSET_MS);
  const weekday = shifted.getUTCDay(); // 0=Dom, 1=Lun..6=Sab
  const daysSinceMonday = (weekday + 6) % 7;
  const mondayUtcMidnightShifted = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() - daysSinceMonday,
    0,
    0,
    0,
    0
  );
  // Convertir 00:00 hora Perú a epoch UTC real (+5h)
  return mondayUtcMidnightShifted - PERU_OFFSET_MS;
}

/* --------------------------------------------------------------------------
   2. BLOQUEO PRE-PARTIDO PARA NO-ADMIN (MARGEN DE CORTESÍA: 15 MIN ANTES)
   -------------------------------------------------------------------------- */
export function getPreMatchUploadLock(challenge, isAdmin = false, nowMs = Date.now()) {
  if (isAdmin || !challenge) {
    return { locked: false, minutesRemaining: 0, reason: '' };
  }
  if (challenge.status === 'IN_PLAY' || challenge.status === 'SCORE_PROPOSED') {
    return { locked: false, minutesRemaining: 0, reason: '' };
  }

  const rawIso = challenge.scheduledIso || challenge.scheduledAt;
  if (!rawIso) {
    return { locked: false, minutesRemaining: 0, reason: '' };
  }
  const startMs = new Date(rawIso).getTime();
  if (Number.isNaN(startMs)) {
    return { locked: false, minutesRemaining: 0, reason: '' };
  }

  const unlockMs = startMs - PRE_MATCH_UPLOAD_GRACE_MINUTES * 60 * 1000;
  if (nowMs >= unlockMs) {
    return { locked: false, minutesRemaining: 0, reason: '' };
  }

  const minutesRemaining = Math.max(1, Math.ceil((unlockMs - nowMs) / 60000));
  let waitLabel = `${minutesRemaining} min`;
  if (minutesRemaining >= 1440) {
    const days = Math.floor(minutesRemaining / 1440);
    const hrs = Math.floor((minutesRemaining % 1440) / 60);
    waitLabel = hrs > 0 ? `${days}d ${hrs}h` : `${days}d`;
  } else if (minutesRemaining >= 60) {
    const hrs = Math.floor(minutesRemaining / 60);
    const mins = minutesRemaining % 60;
    waitLabel = mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }

  return {
    locked: true,
    minutesRemaining,
    unlockIso: new Date(unlockMs).toISOString(),
    reason: `Aún no inicia el partido. Podrás subir el resultado desde 15 min antes de la hora pactada (en ${waitLabel}).`,
  };
}

/* --------------------------------------------------------------------------
   3. AUTO-CIERRE REAL 24 H (SILENCIO POSITIVO PARA SCORE_PROPOSED)
   -------------------------------------------------------------------------- */
export function isChallengeReadyForAutoClose24h(challenge, nowMs = Date.now()) {
  if (!challenge || challenge.status !== 'SCORE_PROPOSED') return false;
  const proposedAtIso =
    challenge.liveScore?._meta?.proposedAt ||
    challenge.proposedAt ||
    challenge.updatedAt ||
    challenge.createdAt;
  if (!proposedAtIso) return false;
  const proposedMs = new Date(proposedAtIso).getTime();
  if (Number.isNaN(proposedMs)) return false;
  return nowMs - proposedMs >= AUTO_CLOSE_PROPOSED_HOURS * 60 * 60 * 1000;
}

/* --------------------------------------------------------------------------
   4. REINICIO SEMANAL DE GEMAS (LUNES 00:00 PERÚ) + TOPE 25 ESTÁNDAR / 65 VIP
   -------------------------------------------------------------------------- */
export function computeWeeklyMatchGems(
  playerId,
  challenges = [],
  isVip = false,
  refDate = new Date()
) {
  const cap = isVip ? WEEKLY_GEMS_CAP_VIP : WEEKLY_GEMS_CAP_STANDARD;
  const weekStartMs = getPeruMondayStartMs(refDate);
  const weekStartIso = new Date(weekStartMs).toISOString();

  if (!playerId) {
    return { used: 0, cap, remaining: cap, reachedCap: false, weekStartIso };
  }

  let used = 0;
  (challenges || []).forEach((ch) => {
    if (!ch || ch.status !== 'FINISHED' || ch.mode === 'Amistoso') return;
    if (ch.playerAId !== playerId && ch.playerBId !== playerId) return;

    const finRaw =
      ch.finishedAt ||
      ch.liveScore?._meta?.rankReveal?.finishedAt ||
      ch.scheduledIso ||
      ch.scheduledAt;
    if (!finRaw) return;
    const finMs = new Date(finRaw).getTime();
    if (Number.isNaN(finMs) || finMs < weekStartMs) return;

    const meta = ch.liveScore?._meta || {};
    const fromMap = meta.gemsAwardedByPlayer?.[playerId];
    const fromReveal = meta.rankReveal?.players?.[playerId]?.gemsAwarded;
    const awarded = Number.isFinite(Number(fromMap))
      ? Number(fromMap)
      : Number.isFinite(Number(fromReveal))
      ? Number(fromReveal)
      : 0;

    if (awarded > 0) used += awarded;
  });

  const remaining = Math.max(0, cap - used);
  return {
    used,
    cap,
    remaining,
    reachedCap: remaining <= 0,
    weekStartIso,
  };
}

export function applyWeeklyGemsCap(
  rawAmount,
  playerId,
  challenges = [],
  isVip = false,
  refDate = new Date()
) {
  const raw = Math.max(0, Math.round(Number(rawAmount) || 0));
  const stats = computeWeeklyMatchGems(playerId, challenges, isVip, refDate);
  const awarded = Math.min(raw, stats.remaining);
  return {
    rawAmount: raw,
    awarded,
    capped: awarded < raw,
    usedBefore: stats.used,
    usedAfter: stats.used + awarded,
    cap: stats.cap,
    remainingAfter: Math.max(0, stats.cap - (stats.used + awarded)),
    weekStartIso: stats.weekStartIso,
  };
}

/* --------------------------------------------------------------------------
   5. PISOS DE CATEGORÍA + ACTIVIDAD MENSUAL + ALERTA DÍA 21 + ANTI-ESQUIVE
   -------------------------------------------------------------------------- */
export function getCategoryFloorPoints(points = 0) {
  const pts = Number(points) || 0;
  if (pts >= 5000) return 5000;
  if (pts >= 4000) return 4000;
  if (pts >= 3000) return 3000;
  if (pts >= 2000) return 2000;
  if (pts >= 1000) return 1000;
  if (pts >= 300) return 300;
  return 0;
}

export function computeMonthlyActivityStatus(
  player,
  allPlayers = [],
  challenges = [],
  refDate = new Date()
) {
  const parts = getPeruDateParts(refDate);
  if (!player || player.isTutorOnly) {
    return {
      monthKey: parts.monthKey,
      dayOfMonth: parts.day,
      playedThisMonth: 0,
      quota: 4,
      remainingMatches: 4,
      isScarcityReduced: false,
      subjectToDecay: false,
      isPaused: Boolean(player?.isPaused),
      antiDodgeExempt: false,
      antiDodgeDaysCount: 0,
      showDay21Alert: false,
      projectedPenalty: 0,
      floorPoints: 0,
      statusLabel: 'Exento',
    };
  }

  const pts = Number(player.points) || 0;
  const floorPoints = getCategoryFloorPoints(pts);

  // Contar rivales activos en ±1,200 pts para cuota anti-escasez (4 -> 2)
  const rivalsInBase = (allPlayers || []).filter(
    (p) =>
      p &&
      p.id !== player.id &&
      !p.isPaused &&
      !p.isTutorOnly &&
      Math.abs((Number(p.points) || 0) - pts) <= MAX_OFFICIAL_ELO_WINDOW
  ).length;

  const isScarcityReduced = rivalsInBase < ANTI_SCARCITY_MIN_RIVALS;
  const quota = isScarcityReduced ? 2 : 4;

  // Determinar si es Top 20 general o supera 2,000 pts
  const rankedOrder = [...(allPlayers || [])]
    .filter((p) => p && !p.isPaused && !p.isTutorOnly)
    .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0));
  const rankPos = rankedOrder.findIndex((p) => p.id === player.id) + 1;
  const isTop20 = rankPos > 0 && rankPos <= 20;
  const subjectToDecay = pts >= MONTHLY_INACTIVITY_MIN_POINTS || isTop20;

  let playedThisMonth = 0;
  const antiDodgeDaySet = new Set();

  (challenges || []).forEach((ch) => {
    if (!ch || ch.mode === 'Amistoso') return;
    const isA = ch.playerAId === player.id;
    const isB = ch.playerBId === player.id;
    if (!isA && !isB) return;

    const refIso = ch.finishedAt || ch.scheduledIso || ch.scheduledAt || ch.createdAt;
    if (!refIso) return;
    const chParts = getPeruDateParts(refIso);
    if (chParts.monthKey !== parts.monthKey) return;

    if (ch.status === 'FINISHED') {
      playedThisMonth += 1;
      return;
    }

    // Protección Anti-Esquive: >= 2 retos oficiales salientes en días distintos declinados o vencidos
    if (
      isA &&
      (ch.status === 'DECLINED' || ch.status === 'EXPIRED_NO_RESULT') &&
      ch.liveScore?._meta?.cancelMeta?.cancelledBy !== player.id
    ) {
      antiDodgeDaySet.add(chParts.dayKey);
    }
  });

  const antiDodgeDaysCount = antiDodgeDaySet.size;
  const antiDodgeExempt = antiDodgeDaysCount >= 2;
  const remainingMatches = Math.max(0, quota - playedThisMonth);
  const meetsQuota = remainingMatches === 0;

  let projectedPenalty = 0;
  if (subjectToDecay && !player.isPaused && !meetsQuota && !antiDodgeExempt) {
    const maxSafeDrop = Math.max(0, pts - floorPoints);
    projectedPenalty = Math.min(MONTHLY_INACTIVITY_PENALTY, maxSafeDrop);
  }

  const showDay21Alert =
    parts.day >= MONTHLY_INACTIVITY_ALERT_DAY &&
    subjectToDecay &&
    !player.isPaused &&
    !meetsQuota &&
    !antiDodgeExempt;

  let statusLabel = 'Al día';
  if (player.isPaused) statusLabel = 'Escudo de Pausa activo';
  else if (meetsQuota) statusLabel = 'Cuota cumplida';
  else if (antiDodgeExempt) statusLabel = 'Protegido (Anti-Esquive)';
  else if (!subjectToDecay) statusLabel = 'Sin descuento (< 2,000 pts)';
  else if (showDay21Alert) statusLabel = `Faltan ${remainingMatches} PJ este mes`;
  else statusLabel = `${playedThisMonth}/${quota} PJ este mes`;

  return {
    monthKey: parts.monthKey,
    dayOfMonth: parts.day,
    playedThisMonth,
    quota,
    remainingMatches,
    isScarcityReduced,
    subjectToDecay,
    isPaused: Boolean(player.isPaused),
    antiDodgeExempt,
    antiDodgeDaysCount,
    showDay21Alert,
    projectedPenalty,
    floorPoints,
    statusLabel,
  };
}

/* --------------------------------------------------------------------------
   6. LAS 4 TARJETAS DE REGLAS CLARAS (SIN MUROS DE TEXTO · LENGUAJE HUMANO)
   -------------------------------------------------------------------------- */
export const WELCOME_RULES_CARDS = [
  {
    id: 'rule-match-flow',
    kicker: '1 · PARTIDOS Y MARCADORES',
    title: 'Subida en 6 h y confirmación en 24 h',
    summary:
      'El marcador se habilita desde 15 min antes de tu partido y tienes hasta 6 h para subirlo (si no hay Árbitro). Tu rival confirma o impugna; si no responde en 24 h, el resultado se valida solo.',
  },
  {
    id: 'rule-fair-commitment',
    kicker: '2 · PUNTUALIDAD JUSTA',
    title: 'Aviso ≥ 6 h limpio + 1 Comodín de Imprevisto',
    summary:
      'Si avisas con al menos 6 h de antelación, tu perfil queda 100% limpio. Para percances reales a última hora cuentas con 1 Comodín por temporada. Nunca mostramos etiquetas negativas.',
  },
  {
    id: 'rule-monthly-activity',
    kicker: '3 · ACTIVIDAD MENSUAL',
    title: 'Juega al mes o activa tu Escudo de Pausa',
    summary:
      'Con más de 2,000 pts (o Top 20), cumple 4 partidos al mes (o 2 si hay pocos rivales en tu rango) para evitar -35 pts (nunca bajas de categoría). Si viajas o te lesionas, pide tu Escudo de Pausa (30 días).',
  },
  {
    id: 'rule-gems-shop',
    kicker: '4 · GEMAS Y PRO SHOP',
    title: 'Gana Gemas en cancha y canjéalas por stock real',
    summary:
      'Cada victoria oficial, racha o reporte de clima suma Gemas (tope semanal: 25 Estándar / 65 VIP, se reinicia cada lunes). Úsalas en encordados, pelotas y beneficios del circuito.',
  },
];
