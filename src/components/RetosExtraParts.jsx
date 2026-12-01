import React, { useMemo, useState } from 'react';
import {
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from './AppIcons';
import {
  INITIAL_CLUBS,
  getCategoryByPoints,
  getClubById,
} from '../data/playersAndClubsData';
import {
  buildWhatsappLink,
  getEffectiveContactPhone,
} from '../utils/cloudService';
import {
  findScheduleConflict,
  validateChallengeScheduleDate,
} from '../utils/tenisEngine';

/* ==========================================================================
   CONSTANTES BLOQUE 3B: CANCHA ABIERTA · CALENDARIO .ICS · COMPROMISO · LLUVIA
   ========================================================================== */
export const OPEN_COURT_LEVELS = [
  'Libre',
  '3ª Cat.',
  '4ª Cat.',
  '5ª A',
  '5ª B',
  'Noveles',
  'Damas',
];

export const OPEN_COURT_MODES = {
  SINGLES_OFFICIAL: {
    id: 'SINGLES_OFFICIAL',
    label: 'Singles Oficial',
    shortLabel: 'Singles Oficial',
    badge: 'Por puntos',
  },
  SINGLES_FRIENDLY: {
    id: 'SINGLES_FRIENDLY',
    label: 'Singles Peloteo',
    shortLabel: 'Peloteo',
    badge: 'Sin puntos',
  },
  DOUBLES_NEED_ONE: {
    id: 'DOUBLES_NEED_ONE',
    label: 'Falta 1 para Dobles',
    shortLabel: 'Falta 1 · Dobles',
    badge: '2 vs 2 · Social',
  },
};

export const CANCEL_EXCUSE_PRESETS = [
  'Lluvia / cancha mojada',
  'Lesión o malestar físico',
  'Emergencia familiar / personal',
  'Imprevisto de trabajo o estudios',
];

export const QUICK_OPEN_SLOTS = [
  '07:00',
  '08:30',
  '10:00',
  '15:00',
  '16:30',
  '18:00',
  '19:00',
  '20:00',
];

export function CalendarMiniSvg({ size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="18" rx="3" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <path d="M9 16l2 2 4-4" />
    </svg>
  );
}

/* ==========================================================================
   1. DESCARGA NATIVA DE EVENTO .ICS (iPhone Calendar + Google Calendar · 1h antes)
   ========================================================================== */
function toIcsUtcStamp(dateObj) {
  const iso = dateObj.toISOString();
  return iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

export function downloadMatchIcsFile({
  uid = `tt-${Date.now()}`,
  title = 'Partido TOTAL TENIS',
  location = 'Huancayo, Perú',
  description = 'Partido pactado en TOTAL TENIS',
  startIso = null,
  durationMin = 90,
}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const start = startIso ? new Date(startIso) : new Date(Date.now() + 3600000);
  const validStart = Number.isNaN(start.getTime()) ? new Date(Date.now() + 3600000) : start;
  const end = new Date(validStart.getTime() + Math.max(30, durationMin) * 60000);
  const nowStamp = toIcsUtcStamp(new Date());

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TOTAL TENIS//Circuito Oficial Huancayo//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@totaltenis.pe`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${toIcsUtcStamp(validStart)}`,
    `DTEND:${toIcsUtcStamp(end)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `LOCATION:${escapeIcsText(location)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`En 1 hora: ${title} en ${location}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  try {
    const blob = new Blob([lines], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 42) || 'partido-total-tenis'}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}

/* ==========================================================================
   2. AVISO DE LLUVIA EN TIEMPO REAL PARA TU PARTIDO DE HOY
   ========================================================================== */
export function getClubRainAlertForMatch(challenge, clubs = []) {
  if (!challenge || !challenge.clubId || challenge.clubId === 'custom') return null;
  if (challenge.status !== 'SCHEDULED' && challenge.status !== 'IN_PLAY') return null;

  const schedRaw = challenge.scheduledIso || challenge.scheduledAt;
  if (schedRaw) {
    const schedMs = new Date(schedRaw).getTime();
    if (!Number.isNaN(schedMs)) {
      const todayPeru = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
      const matchPeru = new Date(schedMs).toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
      if (matchPeru !== todayPeru) return null;
    }
  }

  const club = getClubById(clubs, challenge.clubId);
  if (!club?.climaBase) return null;
  const cond = String(club.climaBase.conditionKey || '').toLowerCase();
  if (cond !== 'lluvia' && cond !== 'llovizna') return null;

  let agoLabel = '';
  if (club.climaBase.updatedAt) {
    const updMs = new Date(club.climaBase.updatedAt).getTime();
    if (!Number.isNaN(updMs)) {
      const diffMin = Math.max(0, Math.round((Date.now() - updMs) / 60000));
      if (diffMin > 240) return null; // reporte muy antiguo (> 4 h)
      agoLabel = diffMin < 2 ? 'ahora' : diffMin < 60 ? `hace ${diffMin} min` : `hace ${Math.round(diffMin / 60)} h`;
    }
  }

  const condWord = cond === 'lluvia' ? 'lluvia' : 'llovizna';
  return {
    isRain: true,
    conditionKey: cond,
    label: `Reportaron ${condWord} en ${club.shortName || club.name}${agoLabel ? ` (${agoLabel})` : ''} · Coordina antes de salir`,
  };
}

/* ==========================================================================
   3. SELLO DE COMPROMISO POSITIVO + COMODÍN DE IMPREVISTO (1 POR TEMPORADA)
   - Cancelar con >= 6 h de antelación: 0 penalidad (perfil 100% limpio)
   - Cancelar con < 6 h usando Comodín de Imprevisto (1/temporada): 0 penalidad
   - Nunca muestra etiquetas rojas ni negativas; solo insignia positiva (>= 5 PJ y >= 85%)
   ========================================================================== */
export function getCurrentSeasonKey() {
  const now = new Date();
  const y = now.getFullYear();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `${y}-T${q}`;
}

export function computePlayerCommitment(playerId, challenges = [], seasonKey = getCurrentSeasonKey()) {
  if (!playerId) {
    return {
      completed: 0,
      strikes: 0,
      totalEvaluated: 0,
      pct: 100,
      showBadge: false,
      label: '',
      wildcardsUsed: 0,
      hasWildcardAvailable: true,
    };
  }

  let completed = 0;
  let strikes = 0;
  let wildcardsUsed = 0;

  (challenges || []).forEach((ch) => {
    if (!ch) return;
    const isA = ch.playerAId === playerId;
    const isB = ch.playerBId === playerId;
    if (!isA && !isB) return;

    const meta = ch.liveScore?._meta || {};
    const cancelMeta = meta.cancelMeta || ch.cancelMeta || null;

    if (ch.status === 'FINISHED') {
      const isWo = Boolean(meta.isWalkover || String(ch.scoreSummary || '').toUpperCase() === 'W.O.');
      if (isWo && ch.winnerId && ch.winnerId !== playerId) {
        strikes += 1;
      } else {
        completed += 1;
      }
      return;
    }

    if (cancelMeta && cancelMeta.cancelledBy === playerId) {
      if (cancelMeta.cancelType === 'WILDCARD_EXCUSE') {
        if (!seasonKey || cancelMeta.seasonKey === seasonKey) {
          wildcardsUsed += 1;
        }
        // 0 penalidad: usa su comodín por percance real
      } else if (cancelMeta.cancelType === 'LATE_NO_EXCUSE') {
        strikes += 1;
      }
      // EARLY_NOTICE (>= 6h) = 0 penalidad
    }
  });

  const totalEvaluated = completed + strikes;
  const pct = totalEvaluated > 0 ? Math.round((completed / totalEvaluated) * 100) : 100;
  const showBadge = totalEvaluated >= 5 && pct >= 85;

  return {
    completed,
    strikes,
    totalEvaluated,
    pct,
    showBadge,
    label: showBadge ? `✓ ${pct}% Cumplido` : '',
    wildcardsUsed,
    hasWildcardAvailable: wildcardsUsed < 1,
  };
}

/* ==========================================================================
   4. MOTOR DE «CANCHA ABIERTA» (SINGLES OFICIAL / PELOTEO / FALTA 1 DOBLES)
   ========================================================================== */
export function getActiveOpenCourtSlots(rawSlots = []) {
  const nowMs = Date.now();
  return (Array.isArray(rawSlots) ? rawSlots : [])
    .filter((s) => s && s.status === 'OPEN')
    .filter((s) => {
      const ms = s.scheduledIso ? new Date(s.scheduledIso).getTime() : 0;
      return ms > 0 && !Number.isNaN(ms) && ms + 15 * 60000 > nowMs;
    })
    .sort((a, b) => new Date(a.scheduledIso).getTime() - new Date(b.scheduledIso).getTime());
}

export function doesOpenSlotMatchPlayer(slot, player) {
  if (!slot) return false;
  if (!player) return true;
  if (slot.creatorId === player.id) return false;

  const myPoints = Number(player.points) || 1500;
  const creatorPoints = Number(slot.creatorPoints) || 1500;

  if (slot.kind === 'SINGLES_OFFICIAL') {
    return Math.abs(myPoints - creatorPoints) <= 1800;
  }

  const lvl = String(slot.targetLevel || 'Libre').toLowerCase();
  if (!lvl || lvl === 'libre') return true;
  if (lvl === 'damas') return String(player.division || '').toLowerCase() === 'damas';

  const myCat = getCategoryByPoints(myPoints).name.toLowerCase();
  return myCat.includes(lvl.replace(' cat.', '').trim()) || lvl.includes(myCat.replace(' cat.', '').trim());
}

function getPeruTodayInput(daysAhead = 0) {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}

function formatOpenSlotDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { dateLabel: 'Hoy', timeLabel: '--:--' };
  const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  const targetKey = d.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowKey = tomorrow.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });

  let dateLabel = d.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  dateLabel = dateLabel.charAt(0).toUpperCase() + dateLabel.slice(1);
  if (targetKey === todayKey) dateLabel = 'Hoy';
  else if (targetKey === tomorrowKey) dateLabel = 'Mañana';

  const timeLabel = d.toLocaleTimeString('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return { dateLabel, timeLabel };
}

/* ==========================================================================
   MODAL A: PUBLICAR EN CANCHA ABIERTA (SINGLES OFICIAL / PELOTEO / DOBLES)
   ========================================================================== */
export function OpenCourtPublishModal({
  isOpen = false,
  onClose,
  currentUser = null,
  clubs = INITIAL_CLUBS,
  challenges = [],
  activeSlots = [],
  onPublish,
  onNotify,
}) {
  const [kind, setKind] = useState('SINGLES_OFFICIAL');
  const [targetLevel, setTargetLevel] = useState(() =>
    currentUser ? getCategoryByPoints(currentUser.points).name : 'Libre'
  );
  const [clubId, setClubId] = useState(
    currentUser?.clubId && currentUser.clubId !== 'independiente'
      ? currentUser.clubId
      : clubs?.[0]?.id || 'club-country'
  );
  const [customVenue, setCustomVenue] = useState('');
  const [dateStr, setDateStr] = useState(() => getPeruTodayInput(0));
  const [timeStr, setTimeStr] = useState('18:00');
  const [note, setNote] = useState('');

  const myActiveSlot = useMemo(
    () => (activeSlots || []).find((s) => s.creatorId === currentUser?.id) || null,
    [activeSlots, currentUser?.id]
  );

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!currentUser) return;
    if (myActiveSlot) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(
          'Ya tienes 1 publicación activa en Cancha Abierta. Cancélala si deseas cambiar de hora.',
          'warning'
        );
      }
      return;
    }

    const isCustom = clubId === 'custom';
    const clubObj = (clubs || []).find((c) => c.id === clubId);
    const clubName = isCustom ? customVenue.trim() : clubObj?.name || 'Sede por definir';
    if (isCustom && clubName.length < 3) {
      if (onNotify) onNotify('Escribe el nombre de la cancha.', 'warning');
      return;
    }

    const scheduledIso = new Date(`${dateStr}T${timeStr}:00-05:00`).toISOString();
    const dateCheck = validateChallengeScheduleDate(scheduledIso);
    if (!dateCheck.ok) {
      triggerHaptic('warning');
      if (onNotify) onNotify(dateCheck.reason, 'warning');
      return;
    }

    const conflict = findScheduleConflict(challenges, {
      challengerId: currentUser.id,
      rivalId: null,
      targetIso: scheduledIso,
      blockMinutes: 90,
      onlyConfirmedForSelf: true,
    });
    if (conflict.conflict) {
      triggerHaptic('warning');
      const c = conflict.challenge;
      if (onNotify) {
        onNotify(
          `Ya tienes un partido confirmado cerca de esa hora (${c.dateLabel} · ${c.timeLabel}).`,
          'warning'
        );
      }
      return;
    }

    const { dateLabel, timeLabel } = formatOpenSlotDateTime(scheduledIso);
    const myCat = getCategoryByPoints(currentUser.points).name;

    const newSlot = {
      id: `oc-${Date.now()}`,
      status: 'OPEN',
      kind,
      targetLevel: kind === 'SINGLES_OFFICIAL' ? myCat : targetLevel || 'Libre',
      creatorId: currentUser.id,
      creatorName: currentUser.name,
      creatorPoints: Number(currentUser.points) || 1200,
      creatorCategory: myCat,
      creatorAvatar: currentUser.avatar || '',
      clubId: isCustom ? 'custom' : clubObj?.id || 'custom',
      clubName,
      scheduledIso,
      dateLabel,
      timeLabel,
      note: note.trim().slice(0, 110),
      createdAt: new Date().toISOString(),
    };

    if (onPublish) onPublish(newSlot);
    triggerHaptic('success');
    setNote('');
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Publicar en Cancha Abierta"
      subtitle="Encuentra rival hoy o completa tu 4º jugador para Dobles"
      icon={<IconBadge name="challenge" variant="emerald" size={38} />}
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-form-stack">
        {myActiveSlot && (
          <div className="tt-rule-callout is-warn">
            <TTIcon name="alert" size={18} />
            <div>
              <strong>Ya tienes un cupo abierto activo</strong>
              <p style={{ margin: '2px 0 0', fontSize: '0.75rem' }}>
                {OPEN_COURT_MODES[myActiveSlot.kind]?.label} · {myActiveSlot.dateLabel}{' '}
                {myActiveSlot.timeLabel} en {myActiveSlot.clubName}.
              </p>
            </div>
          </div>
        )}

        <div className="tt-field-group">
          <label className="tt-field-label">¿Qué estás buscando?</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
            {Object.values(OPEN_COURT_MODES).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`tt-choice-pill ${kind === m.id ? 'is-selected' : ''}`}
                style={{ fontSize: '0.7rem', padding: '7px 6px' }}
                onClick={() => {
                  triggerHaptic('light');
                  setKind(m.id);
                }}
              >
                {m.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {kind !== 'SINGLES_OFFICIAL' && (
          <div className="tt-field-group">
            <label className="tt-field-label">
              {kind === 'DOUBLES_NEED_ONE' ? 'Nivel buscado para Dobles' : 'Nivel preferido'}
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {OPEN_COURT_LEVELS.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`tt-choice-pill ${targetLevel === lvl ? 'is-selected' : ''}`}
                  style={{ minHeight: 34, padding: '4px 11px', fontSize: '0.72rem' }}
                  onClick={() => {
                    triggerHaptic('light');
                    setTargetLevel(lvl);
                  }}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="tt-field-group">
          <label className="tt-field-label">Sede / Cancha</label>
          <select
            className="tt-input"
            value={clubId}
            onChange={(e) => setClubId(e.target.value)}
          >
            {(clubs || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="custom">Otra cancha / sede personalizada</option>
          </select>
          {clubId === 'custom' && (
            <input
              type="text"
              className="tt-input"
              value={customVenue}
              onChange={(e) => setCustomVenue(e.target.value)}
              placeholder="Ej. Cancha Municipal / Club Privado"
              required
              style={{ marginTop: 6 }}
            />
          )}
        </div>

        <div className="tt-date-time-grid">
          <div className="tt-field-group">
            <label className="tt-field-label">Fecha</label>
            <input
              type="date"
              className="tt-input"
              value={dateStr}
              min={getPeruTodayInput(0)}
              onChange={(e) => setDateStr(e.target.value)}
              required
            />
          </div>
          <div className="tt-field-group">
            <label className="tt-field-label">Hora</label>
            <input
              type="time"
              className="tt-input"
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="tt-quick-slots-row">
          {QUICK_OPEN_SLOTS.map((s) => (
            <button
              key={s}
              type="button"
              className={`tt-slot-chip ${timeStr === s ? 'is-selected' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setTimeStr(s);
              }}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="tt-field-group">
          <label className="tt-field-label">Detalle opcional (ej. cancha ya reservada)</label>
          <input
            type="text"
            className="tt-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={110}
            placeholder="Ej. Cancha 2 ya separada, traigo pelotas nuevas"
          />
        </div>

        <small style={{ fontSize: '0.7rem', color: 'var(--tt-text-muted)', lineHeight: 1.4 }}>
          Máx. 1 cupo activo a la vez. Se borra solo al pasar la hora o apenas alguien toque «Yo juego».
        </small>

        <button
          type="submit"
          disabled={Boolean(myActiveSlot)}
          className="tt-btn tt-btn-primary"
          style={{ width: '100%' }}
        >
          Publicar Cupo Abierto
        </button>
      </form>
    </ModalPortal>
  );
}

/* ==========================================================================
   MODAL B: TABLÓN LIMPIO DE CANCHA ABIERTA (TOCAR «YO JUEGO» EN 1 TOQUE)
   ========================================================================== */
export function OpenCourtBoardModal({
  isOpen = false,
  onClose,
  slots = [],
  players = [],
  currentUser = null,
  isAdmin = false,
  onClaimSlot,
  onCancelSlot,
  onOpenPublish,
  onOpenAuth,
  onNotify,
}) {
  const [filterKind, setFilterKind] = useState('ALL'); // 'ALL' | 'SINGLES' | 'DOUBLES'

  const filtered = useMemo(() => {
    return (slots || []).filter((s) => {
      if (filterKind === 'SINGLES') return s.kind !== 'DOUBLES_NEED_ONE';
      if (filterKind === 'DOUBLES') return s.kind === 'DOUBLES_NEED_ONE';
      return true;
    });
  }, [slots, filterKind]);

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Cancha Abierta Hoy"
      subtitle="Singles rápido y cupos de «Falta 1 para Dobles»"
      icon={<IconBadge name="challenge" variant="emerald" size={38} />}
      isWide
      isTopLayer
    >
      <div className="tt-form-stack">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {[
              { id: 'ALL', label: `Todos (${slots.length})` },
              {
                id: 'SINGLES',
                label: `Singles (${slots.filter((s) => s.kind !== 'DOUBLES_NEED_ONE').length})`,
              },
              {
                id: 'DOUBLES',
                label: `Dobles (${slots.filter((s) => s.kind === 'DOUBLES_NEED_ONE').length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`tt-choice-pill ${filterKind === tab.id ? 'is-selected' : ''}`}
                style={{ minHeight: 34, padding: '4px 11px', fontSize: '0.72rem' }}
                onClick={() => {
                  triggerHaptic('light');
                  setFilterKind(tab.id);
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="tt-btn tt-btn-primary tt-btn-sm"
            onClick={() => {
              if (!currentUser) {
                if (onNotify) onNotify('Inicia sesión para publicar un cupo.', 'info');
                if (onOpenAuth) onOpenAuth('login');
                return;
              }
              if (onClose) onClose();
              if (onOpenPublish) onOpenPublish();
            }}
          >
            + Publicar Cupo
          </button>
        </div>

        {filtered.length === 0 ? (
          <p style={{ margin: '12px 0', textAlign: 'center', fontSize: '0.8rem', color: 'var(--tt-text-muted)' }}>
            No hay cupos abiertos en este filtro ahora mismo.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filtered.map((slot) => {
              const modeInfo = OPEN_COURT_MODES[slot.kind] || OPEN_COURT_MODES.SINGLES_FRIENDLY;
              const isMine = currentUser?.id === slot.creatorId;
              const creatorObj = players.find((p) => p.id === slot.creatorId);
              const creatorPhone = getEffectiveContactPhone(creatorObj, players);
              const isDoubles = slot.kind === 'DOUBLES_NEED_ONE';

              return (
                <div key={slot.id} className="tt-oc-card">
                  <div className="tt-oc-top">
                    <span className={`tt-oc-badge ${isDoubles ? 'is-doubles' : ''}`}>
                      {modeInfo.label} · {slot.targetLevel}
                    </span>
                    <span className="tt-oc-time">
                      {slot.dateLabel} · {slot.timeLabel}
                    </span>
                  </div>

                  <div className="tt-oc-mid">
                    <SmartImage
                      src={creatorObj?.avatar || slot.creatorAvatar}
                      alt={slot.creatorName}
                      initials={slot.creatorName}
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: '50%',
                        objectFit: 'cover',
                        objectPosition: 'center top',
                        border: '2px solid #00DC7D',
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: 'block', fontSize: '0.88rem' }}>
                        {slot.creatorName}{' '}
                        <small style={{ opacity: 0.72, fontWeight: 700 }}>
                          ({slot.creatorCategory})
                        </small>
                      </strong>
                      <span style={{ display: 'block', fontSize: '0.75rem', opacity: 0.85 }}>
                        {slot.clubName}
                      </span>
                      {slot.note && (
                        <small style={{ display: 'block', fontSize: '0.71rem', opacity: 0.72, marginTop: 2 }}>
                          “{slot.note}”
                        </small>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {isMine || isAdmin ? (
                      <button
                        type="button"
                        className="tt-btn tt-btn-ghost tt-btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => {
                          triggerHaptic('warning');
                          if (onCancelSlot) onCancelSlot(slot.id);
                        }}
                      >
                        Quitar publicación
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="tt-btn tt-btn-primary tt-btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => {
                          if (!currentUser) {
                            if (onNotify) onNotify('Inicia sesión para tomar este cupo.', 'info');
                            if (onOpenAuth) onOpenAuth('login');
                            return;
                          }
                          if (currentUser.isTutorOnly) {
                            if (onNotify) onNotify('Cambia a la subcuenta de tu hijo en Perfil para jugar.', 'info');
                            return;
                          }
                          if (
                            slot.kind === 'SINGLES_OFFICIAL' &&
                            Math.abs((Number(currentUser.points) || 0) - (Number(slot.creatorPoints) || 0)) > 1800
                          ) {
                            triggerHaptic('warning');
                            if (onNotify) {
                              onNotify(
                                'Este Singles Oficial está fuera de tu rango de puntos (±1,800). Prueba un Peloteo o Dobles.',
                                'warning'
                              );
                            }
                            return;
                          }
                          triggerHaptic('success');
                          if (onClaimSlot) onClaimSlot(slot, creatorPhone);
                          if (onClose) onClose();
                        }}
                      >
                        {isDoubles ? '¡Me sumo al Dobles!' : '¡Yo juego! Confirmar'}
                      </button>
                    )}

                    {!isMine && creatorPhone && (
                      <a
                        href={buildWhatsappLink(
                          creatorPhone,
                          `Hola ${slot.creatorName}, vi tu cupo de ${modeInfo.label} en TOTAL TENIS para ${slot.dateLabel} ${slot.timeLabel} en ${slot.clubName}. ¿Sigue libre?`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tt-icon-action-btn is-wa tt-glass-press"
                        title="Preguntar por WhatsApp"
                      >
                        <TTIcon name="whatsapp" size={18} />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalPortal>
  );
}

/* ==========================================================================
   MODAL C: CANCELACIÓN JUSTA CON COMODÍN DE IMPREVISTO (1 POR TEMPORADA)
   ========================================================================== */
export function RetosCancelMatchModal({
  challenge = null,
  currentUser = null,
  allChallenges = [],
  onConfirmCancel,
  onClose,
}) {
  const [reason, setReason] = useState(CANCEL_EXCUSE_PRESETS[0]);
  const [note, setNote] = useState('');

  if (!challenge) return null;

  const schedRaw = challenge.scheduledIso || challenge.scheduledAt;
  const schedMs = schedRaw ? new Date(schedRaw).getTime() : 0;
  const hoursBefore = schedMs ? (schedMs - Date.now()) / 3600000 : 12;
  const isEarlyNotice = hoursBefore >= 6;
  const commitment = computePlayerCommitment(currentUser?.id, allChallenges);
  const willUseWildcard = !isEarlyNotice && commitment.hasWildcardAvailable;

  const handleSubmit = (e) => {
    e.preventDefault();
    const cancelType = isEarlyNotice
      ? 'EARLY_NOTICE'
      : willUseWildcard
      ? 'WILDCARD_EXCUSE'
      : 'LATE_NO_EXCUSE';
    const fullReason = note.trim() ? `${reason} — ${note.trim()}` : reason;
    if (onConfirmCancel) {
      onConfirmCancel(challenge, {
        cancelType,
        reason: fullReason,
        hoursBefore: Math.max(0, Math.round(hoursBefore * 10) / 10),
        seasonKey: getCurrentSeasonKey(),
      });
    }
    setNote('');
    if (onClose) onClose();
  };

  return (
    <ModalPortal
      isOpen={Boolean(challenge)}
      onClose={onClose}
      title="Cancelar Partido"
      subtitle={`${challenge.clubName} · ${challenge.dateLabel} · ${challenge.timeLabel}`}
      icon={<IconBadge name="clock" variant="gold" size={38} />}
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-form-stack">
        {isEarlyNotice ? (
          <div className="tt-rule-callout is-ok">
            <TTIcon name="check" size={18} />
            <div>
              <strong>Aviso con anticipación (≥ 6 h antes) · Perfil 100% limpio</strong>
              <p style={{ margin: '3px 0 0', fontSize: '0.76rem', opacity: 0.9 }}>
                Avisar con tiempo permite a tu rival buscar otro partido. Esta cancelación no afecta
                tu sello de cumplimiento ni gasta tu Comodín.
              </p>
            </div>
          </div>
        ) : willUseWildcard ? (
          <div className="tt-rule-callout is-ok">
            <TTIcon name="shield" size={18} />
            <div>
              <strong>Comodín de Imprevisto disponible (1 por temporada)</strong>
              <p style={{ margin: '3px 0 0', fontSize: '0.76rem', opacity: 0.9 }}>
                Sabemos que pasan percances reales. Al cancelar indicando el motivo usarás tu comodín
                de esta temporada y <b>tu historial queda limpio sin penalidad</b>.
              </p>
            </div>
          </div>
        ) : (
          <div className="tt-rule-callout is-warn">
            <TTIcon name="alert" size={18} />
            <div>
              <strong>Faltan menos de 6 horas (Comodín ya usado esta temporada)</strong>
              <p style={{ margin: '3px 0 0', fontSize: '0.76rem', opacity: 0.9 }}>
                Nunca mostramos etiquetas negativas en tu perfil, pero cancelar nuevamente encima de
                la hora pausa temporalmente tu sello positivo hasta que cumplas próximos partidos.
              </p>
            </div>
          </div>
        )}

        <div className="tt-field-group">
          <label className="tt-field-label">Motivo para avisar a tu rival</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {CANCEL_EXCUSE_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className={`tt-choice-pill ${reason === p ? 'is-selected' : ''}`}
                style={{ minHeight: 34, padding: '4px 10px', fontSize: '0.72rem' }}
                onClick={() => {
                  triggerHaptic('light');
                  setReason(p);
                }}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          className="tt-input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={120}
          placeholder="Mensaje corto para tu rival (opcional)"
        />

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="tt-btn tt-btn-ghost" onClick={onClose}>
            Volver
          </button>
          <button type="submit" className="tt-btn tt-btn-primary" style={{ flex: 1 }}>
            {willUseWildcard ? 'Usar Comodín y Avisar al Rival' : 'Confirmar Cancelación'}
          </button>
        </div>
      </form>
    </ModalPortal>
  );
}
