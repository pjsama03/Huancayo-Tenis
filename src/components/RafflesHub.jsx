import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSETS,
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from './AppIcons';
import { buildWhatsappLink, uploadCompressedMedia } from '../utils/cloudService';
import { computeMonthlyActivityStatus } from '../utils/circuitLogicGuards';

/* ==========================================================================
   TOTAL TENIS · BLOQUE 4 · MOTOR DE SORTEOS GRATIS Y EXCLUSIVO VIP
   - Cero equivalencia de Gemas en soles (cumplimiento estricto de Biblia)
   - Sorteo Comunidad (Gratis / Gemas + requisito de partidos oficiales)
   - Sorteo Exclusivo VIP (con meta opcional de Socios VIP para rentabilidad)
   - Transparencia total: opciones por jugador + sorteo ponderado auditable
   ========================================================================== */
export function createDefaultRafflesConfig() {
  return {
    freeRaffle: {
      id: 'raffle-free-main',
      tier: 'FREE',
      active: true,
      title: 'Sorteo Comunidad · Tarro Pro + Encordado',
      prizeText: '1 Tarro de Pelotas Pro + 1 Encordado Completo en Taller Oficial',
      sponsorName: '',
      imageUrl: '',
      endDateLabel: 'Último domingo del mes',
      minMonthlyMatches: 2,
      ticketGemsCost: 25,
      maxTicketsPerPlayer: 5,
      vipRequired: false,
      vipGoalCount: 0,
      entries: [], // [{ playerId, playerName, tickets, updatedAt }]
      lastWinner: null, // { playerId, playerName, totalTicketsPool, winnerTickets, drawnAt, prizeText }
    },
    vipRaffle: {
      id: 'raffle-vip-main',
      tier: 'VIP',
      active: true,
      title: 'Sorteo Exclusivo VIP · Raqueta Oficial',
      prizeText: '1 Raqueta Oficial de Competición o Raquetero Pro a elección',
      sponsorName: '',
      imageUrl: '',
      endDateLabel: 'Cierre de Temporada',
      minMonthlyMatches: 1,
      ticketGemsCost: 40,
      maxTicketsPerPlayer: 10,
      vipRequired: true,
      vipGoalCount: 15,
      entries: [],
      lastWinner: null,
    },
    history: [], // [{ id, tier, title, prizeText, winnerId, winnerName, winnerTickets, totalPool, drawnAt }]
  };
}

function normalizeSingleRaffle(raw, fallback) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawEntries = Array.isArray(src.entries) ? src.entries : [];
  const entries = rawEntries
    .filter((e) => e && e.playerId && Number(e.tickets) > 0)
    .map((e) => ({
      playerId: String(e.playerId),
      playerName: String(e.playerName || 'Jugador').trim(),
      tickets: Math.max(1, Math.round(Number(e.tickets) || 1)),
      updatedAt: e.updatedAt || new Date().toISOString(),
    }));

  return {
    ...fallback,
    ...src,
    id: String(src.id || fallback.id),
    tier: fallback.tier,
    active: src.active !== false,
    title: String(src.title || fallback.title).trim(),
    prizeText: String(src.prizeText || fallback.prizeText).trim(),
    sponsorName: String(src.sponsorName || '').trim(),
    imageUrl: String(src.imageUrl || '').trim(),
    endDateLabel: String(src.endDateLabel || fallback.endDateLabel).trim(),
    minMonthlyMatches: Math.max(0, Math.min(10, Number(src.minMonthlyMatches ?? fallback.minMonthlyMatches) || 0)),
    ticketGemsCost: Math.max(0, Math.min(2000, Number(src.ticketGemsCost ?? fallback.ticketGemsCost) || 0)),
    maxTicketsPerPlayer: Math.max(1, Math.min(50, Number(src.maxTicketsPerPlayer ?? fallback.maxTicketsPerPlayer) || 5)),
    vipRequired: fallback.tier === 'VIP',
    vipGoalCount: Math.max(0, Math.min(500, Number(src.vipGoalCount ?? fallback.vipGoalCount) || 0)),
    entries,
    lastWinner: src.lastWinner && typeof src.lastWinner === 'object' ? src.lastWinner : null,
  };
}

export function normalizeRafflesConfig(raw) {
  const base = createDefaultRafflesConfig();
  if (!raw || typeof raw !== 'object') return base;
  return {
    freeRaffle: normalizeSingleRaffle(raw.freeRaffle, base.freeRaffle),
    vipRaffle: normalizeSingleRaffle(raw.vipRaffle, base.vipRaffle),
    history: Array.isArray(raw.history) ? raw.history.slice(0, 20) : [],
  };
}

export function pickWeightedRaffleWinner(entries = []) {
  const valid = (entries || []).filter((e) => e && e.playerId && Number(e.tickets) > 0);
  const totalPool = valid.reduce((sum, e) => sum + Math.round(Number(e.tickets) || 0), 0);
  if (totalPool <= 0) return null;

  const roll = Math.floor(Math.random() * totalPool);
  let cursor = 0;
  for (const item of valid) {
    cursor += Math.round(Number(item.tickets) || 0);
    if (roll < cursor) {
      return {
        playerId: item.playerId,
        playerName: item.playerName,
        winnerTickets: Math.round(Number(item.tickets) || 0),
        totalTicketsPool: totalPool,
      };
    }
  }
  const fallback = valid[valid.length - 1];
  return {
    playerId: fallback.playerId,
    playerName: fallback.playerName,
    winnerTickets: Math.round(Number(fallback.tickets) || 0),
    totalTicketsPool: totalPool,
  };
}

/* ==========================================================================
   1. MODAL DE JUGADOR: CENTRO DE SORTEOS GRATIS Y EXCLUSIVO VIP
   ========================================================================== */
export function RafflesPlayerModal({
  isOpen = false,
  onClose,
  rafflesConfig = null,
  currentUser = null,
  players = [],
  challenges = [],
  theme = 'dark',
  onEnterRaffle,
  onOpenVipCard,
  onOpenAuth,
  onNotify,
}) {
  const isLight = theme === 'light';
  const modeClass = isLight ? 'is-light' : 'is-dark';
  const [busyTier, setBusyTier] = useState(null);

  const cfg = useMemo(() => normalizeRafflesConfig(rafflesConfig), [rafflesConfig]);

  const activeVipCount = useMemo(
    () => (players || []).filter((p) => p && p.isVip && !p.isDemo).length,
    [players]
  );

  const myActivity = useMemo(
    () => computeMonthlyActivityStatus(currentUser, players, challenges),
    [currentUser, players, challenges]
  );

  const isVip = Boolean(currentUser?.isVip);
  const myGems = Number(currentUser?.gems) || 0;

  const handleParticipate = async (raffleKey, raffle) => {
    if (!currentUser) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Inicia sesión para participar en los sorteos.', 'info');
      if (onOpenAuth) onOpenAuth('login');
      return;
    }
    if (currentUser.isTutorOnly) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify('Cambia a la subcuenta de tu hijo en Perfil para participar con sus Gemas.', 'info');
      }
      return;
    }
    if (raffle.vipRequired && !isVip) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Este sorteo es exclusivo para Socios VIP activos.', 'info');
      if (onOpenVipCard) {
        if (onClose) onClose();
        onOpenVipCard();
      }
      return;
    }
    if (myActivity.playedThisMonth < raffle.minMonthlyMatches) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(
          `Necesitas al menos ${raffle.minMonthlyMatches} partido(s) oficial(es) este mes (llevas ${myActivity.playedThisMonth}).`,
          'warning'
        );
      }
      return;
    }

    const myEntry = (raffle.entries || []).find((e) => e.playerId === currentUser.id);
    const currentTickets = Number(myEntry?.tickets) || 0;
    if (currentTickets >= raffle.maxTicketsPerPlayer) {
      triggerHaptic('info');
      if (onNotify) {
        onNotify(`Ya alcanzaste el máximo de ${raffle.maxTicketsPerPlayer} opciones en este sorteo.`, 'info');
      }
      return;
    }
    if (raffle.ticketGemsCost > 0 && myGems < raffle.ticketGemsCost) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(
          `Te faltan ${(raffle.ticketGemsCost - myGems).toLocaleString('es-PE')} 💎 para sumar 1 opción.`,
          'warning'
        );
      }
      return;
    }

    setBusyTier(raffleKey);
    try {
      if (onEnterRaffle) {
        await onEnterRaffle({
          raffleKey,
          raffle,
          gemsCost: raffle.ticketGemsCost,
        });
      }
      triggerHaptic('success');
    } finally {
      setBusyTier(null);
    }
  };

  const renderRaffleCard = (raffleKey, raffle) => {
    const isVipCard = raffle.tier === 'VIP';
    const myEntry = currentUser
      ? (raffle.entries || []).find((e) => e.playerId === currentUser.id)
      : null;
    const myTickets = Number(myEntry?.tickets) || 0;
    const totalPool = (raffle.entries || []).reduce((s, e) => s + (Number(e.tickets) || 0), 0);
    const participantsCount = (raffle.entries || []).length;
    const meetsMatches = myActivity.playedThisMonth >= raffle.minMonthlyMatches;
    const reachedMax = myTickets >= raffle.maxTicketsPerPlayer;
    const vipGoalPct =
      isVipCard && raffle.vipGoalCount > 0
        ? Math.min(100, Math.round((activeVipCount / raffle.vipGoalCount) * 100))
        : 100;

    return (
      <article
        key={raffle.id}
        className={`tt-rf-card ${isVipCard ? 'is-vip' : 'is-free'} ${
          !raffle.active ? 'is-paused' : ''
        }`}
      >
        <div className="tt-rf-media">
          <SmartImage
            src={raffle.imageUrl || (isVipCard ? ASSETS.trofeoMasterTop8 : ASSETS.torneoApertura)}
            fallbackSrc={ASSETS.trofeoMasterTop8}
            alt={raffle.title}
            className="tt-rf-img"
          />
          <div className="tt-rf-media-scrim" />
          <div className="tt-rf-media-badges">
            <span className={`tt-rf-tier-pill ${isVipCard ? 'is-gold' : 'is-emerald'}`}>
              {isVipCard ? '👑 EXCLUSIVO SOCIO VIP' : '🎁 SORTEO COMUNIDAD'}
            </span>
            <span className="tt-rf-date-pill">{raffle.endDateLabel}</span>
          </div>
          {raffle.sponsorName && (
            <span className="tt-rf-sponsor-float">Presentado por {raffle.sponsorName}</span>
          )}
        </div>

        <div className="tt-rf-body">
          <h3 className="tt-rf-title">{raffle.title}</h3>
          <p className="tt-rf-prize">{raffle.prizeText}</p>

          <div className="tt-rf-reqs">
            <span className={`tt-rf-req-pill ${meetsMatches ? 'is-ok' : ''}`}>
              {meetsMatches ? '✓' : '•'} Actividad: {myActivity.playedThisMonth}/
              {raffle.minMonthlyMatches} PJ mes
            </span>
            <span className="tt-rf-req-pill">
              {raffle.ticketGemsCost > 0
                ? `💎 ${raffle.ticketGemsCost} Gemas / opción`
                : 'Gratis (0 💎)'}
            </span>
            <span className="tt-rf-req-pill">
              🎟 Tus opciones: <b>{myTickets}/{raffle.maxTicketsPerPlayer}</b>
            </span>
          </div>

          {isVipCard && raffle.vipGoalCount > 0 && (
            <div className="tt-rf-goal-box">
              <div className="tt-rf-goal-head">
                <span>Meta de activación Socios VIP</span>
                <strong>
                  {activeVipCount}/{raffle.vipGoalCount} VIP ({vipGoalPct}%)
                </strong>
              </div>
              <div className="tt-rf-goal-track">
                <div className="tt-rf-goal-fill" style={{ width: `${Math.max(6, vipGoalPct)}%` }} />
              </div>
            </div>
          )}

          <div className="tt-rf-pool-strip">
            <span>
              Urna transparente: <b>{participantsCount}</b> jugador(es) · <b>{totalPool}</b>{' '}
              opciones totales
            </span>
          </div>

          {raffle.lastWinner && (
            <div className="tt-rf-winner-box">
              <span>🏆 Último ganador:</span>
              <strong>{raffle.lastWinner.playerName}</strong>
              <small>
                ({raffle.lastWinner.winnerTickets}/{raffle.lastWinner.totalTicketsPool} opciones)
              </small>
            </div>
          )}

          {!raffle.active ? (
            <div className="tt-rf-closed-note">Próxima edición en preparación por el Comité.</div>
          ) : isVipCard && !isVip ? (
            <button
              type="button"
              className="tt-rf-btn is-gold"
              onClick={() => {
                triggerHaptic('medium');
                if (onClose) onClose();
                if (onOpenVipCard) onOpenVipCard();
              }}
            >
              Activar Pase Socio VIP para Participar
            </button>
          ) : (
            <button
              type="button"
              disabled={busyTier === raffleKey || reachedMax}
              className={`tt-rf-btn ${isVipCard ? 'is-gold' : 'is-emerald'}`}
              onClick={() => handleParticipate(raffleKey, raffle)}
            >
              {busyTier === raffleKey
                ? 'Registrando opción...'
                : reachedMax
                ? `✓ Máximo alcanzado (${myTickets}/${raffle.maxTicketsPerPlayer} opciones)`
                : raffle.ticketGemsCost > 0
                ? `Sumar +1 Opción (${raffle.ticketGemsCost} 💎)`
                : 'Registrar mi Participación Gratis'}
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Sorteos Oficiales · TOTAL TENIS"
      subtitle="Gana premios reales jugando partidos y canjeando tus Gemas"
      icon={<IconBadge name="trophy" variant="gold" size={38} />}
      isWide
      isTopLayer
    >
      <div className={`tt-rf-shell ${modeClass}`}>
        <div className="tt-rf-balance-bar">
          <div>
            <span>TU SALDO DISPONIBLE</span>
            <strong>{myGems.toLocaleString('es-PE')} 💎</strong>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span>PARTIDOS DEL MES</span>
            <strong>{myActivity.playedThisMonth} oficiales</strong>
          </div>
        </div>

        <div className="tt-rf-grid">
          {renderRaffleCard('freeRaffle', cfg.freeRaffle)}
          {renderRaffleCard('vipRaffle', cfg.vipRaffle)}
        </div>

        <p className="tt-rf-legal-note">
          Sorteos promocionales de fidelización exclusivos para jugadores activos de TOTAL TENIS.
          Las Gemas solo se obtienen jugando o participando en el circuito y no se compran ni tienen
          valor monetario.
        </p>
      </div>

      <style>{RAFFLES_CSS}</style>
    </ModalPortal>
  );
}

/* ==========================================================================
   2. GESTOR ADMIN: CREAR / EDITAR SORTEOS + PADRÓN + EJECUCIÓN TRANSPARENTE
   ========================================================================== */
export function AdminRafflesManager({
  rafflesConfig = null,
  players = [],
  onSaveRaffles,
  onRunRaffleDraw,
  onNotify,
}) {
  const [cfg, setCfg] = useState(() => normalizeRafflesConfig(rafflesConfig));
  const [selectedKey, setSelectedKey] = useState('freeRaffle');
  const [uploading, setUploading] = useState(false);
  const [confirmDrawKey, setConfirmDrawKey] = useState(null);
  const [confirmResetKey, setConfirmResetKey] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!rafflesConfig) return;
    const norm = normalizeRafflesConfig(rafflesConfig);
    setCfg((prev) => ({
      ...prev,
      freeRaffle: {
        ...prev.freeRaffle,
        entries: norm.freeRaffle.entries,
        lastWinner: norm.freeRaffle.lastWinner,
      },
      vipRaffle: {
        ...prev.vipRaffle,
        entries: norm.vipRaffle.entries,
        lastWinner: norm.vipRaffle.lastWinner,
      },
      history: norm.history,
    }));
  }, [rafflesConfig]);

  const activeRaffle = cfg[selectedKey] || cfg.freeRaffle;
  const activeVipCount = useMemo(
    () => (players || []).filter((p) => p && p.isVip && !p.isDemo).length,
    [players]
  );

  const playersMap = useMemo(() => {
    const m = {};
    (players || []).forEach((p) => {
      m[p.id] = p;
    });
    return m;
  }, [players]);

  const totalPool = (activeRaffle.entries || []).reduce(
    (s, e) => s + (Number(e.tickets) || 0),
    0
  );

  const patchActive = (patch) => {
    setCfg((prev) => ({
      ...prev,
      [selectedKey]: {
        ...prev[selectedKey],
        ...patch,
      },
    }));
  };

  const handleSave = (e) => {
    e.preventDefault();
    const clean = normalizeRafflesConfig(cfg);
    setCfg(clean);
    if (onSaveRaffles) onSaveRaffles(clean);
    triggerHaptic('success');
    if (onNotify) onNotify('Configuración de sorteos guardada en vivo.', 'success');
  };

  const handleUploadPrizePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadCompressedMedia(file, 'proshop', `raffle-${selectedKey}`);
      if (url) {
        patchActive({ imageUrl: url });
        triggerHaptic('success');
        if (onNotify) onNotify('Foto del premio cargada. Pulsa Guardar para publicar.', 'success');
      }
    } catch {
      triggerHaptic('warning');
      if (onNotify) onNotify('No pudimos subir esa imagen.', 'warning');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleRunDraw = async () => {
    if (totalPool <= 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Aún no hay participantes registrados en este sorteo.', 'warning');
      return;
    }
    if (confirmDrawKey !== selectedKey) {
      triggerHaptic('warning');
      setConfirmDrawKey(selectedKey);
      return;
    }
    setConfirmDrawKey(null);
    const picked = pickWeightedRaffleWinner(activeRaffle.entries);
    if (!picked) return;

    const drawnAt = new Date().toISOString();
    const winnerRecord = {
      ...picked,
      drawnAt,
      prizeText: activeRaffle.prizeText,
    };
    const historyEntry = {
      id: `draw-${Date.now()}`,
      tier: activeRaffle.tier,
      title: activeRaffle.title,
      prizeText: activeRaffle.prizeText,
      winnerId: picked.playerId,
      winnerName: picked.playerName,
      winnerTickets: picked.winnerTickets,
      totalPool: picked.totalTicketsPool,
      drawnAt,
    };

    const nextCfg = normalizeRafflesConfig({
      ...cfg,
      [selectedKey]: {
        ...activeRaffle,
        lastWinner: winnerRecord,
      },
      history: [historyEntry, ...(cfg.history || [])].slice(0, 20),
    });

    setCfg(nextCfg);
    if (onRunRaffleDraw) {
      await onRunRaffleDraw({
        raffleKey: selectedKey,
        winner: winnerRecord,
        raffle: activeRaffle,
        nextConfig: nextCfg,
      });
    } else if (onSaveRaffles) {
      await onSaveRaffles(nextCfg);
    }
    triggerHaptic('success');
  };

  const handleClearEntries = () => {
    if (confirmResetKey !== selectedKey) {
      triggerHaptic('warning');
      setConfirmResetKey(selectedKey);
      return;
    }
    setConfirmResetKey(null);
    const nextCfg = normalizeRafflesConfig({
      ...cfg,
      [selectedKey]: {
        ...activeRaffle,
        entries: [],
      },
    });
    setCfg(nextCfg);
    if (onSaveRaffles) onSaveRaffles(nextCfg);
    triggerHaptic('info');
    if (onNotify) onNotify('Urna vaciada para iniciar una nueva edición.', 'info');
  };

  const winnerPlayerObj = activeRaffle.lastWinner
    ? playersMap[activeRaffle.lastWinner.playerId]
    : null;

  return (
    <div className="tt-adm-stack">
      <div className="tt-adm-panel is-highlight tt-adm-form-stack">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span className="tt-adm-kicker" style={{ margin: 0 }}>
            GESTOR DE SORTEOS (GRATIS + EXCLUSIVO VIP)
          </span>
          <span className="tt-adm-tag-gold">Socios VIP activos: {activeVipCount}</span>
        </div>

        <div className="tt-adm-grid-2">
          <button
            type="button"
            className={`tt-adm-chip ${selectedKey === 'freeRaffle' ? 'is-emerald' : ''}`}
            onClick={() => {
              triggerHaptic('light');
              setSelectedKey('freeRaffle');
              setConfirmDrawKey(null);
              setConfirmResetKey(null);
            }}
          >
            🎁 Sorteo Comunidad ({cfg.freeRaffle.entries.length})
          </button>
          <button
            type="button"
            className={`tt-adm-chip ${selectedKey === 'vipRaffle' ? 'is-gold' : ''}`}
            onClick={() => {
              triggerHaptic('light');
              setSelectedKey('vipRaffle');
              setConfirmDrawKey(null);
              setConfirmResetKey(null);
            }}
          >
            👑 Sorteo Exclusivo VIP ({cfg.vipRaffle.entries.length})
          </button>
        </div>
      </div>

      <form onSubmit={handleSave} className="tt-adm-panel tt-adm-form-stack">
        <div className="tt-adm-toggle-line">
          <div>
            <strong>{selectedKey === 'vipRaffle' ? 'Sorteo Exclusivo VIP' : 'Sorteo Comunidad'}</strong>
            <small>Actívalo o páusalo en vivo sin perder el historial.</small>
          </div>
          <button
            type="button"
            className={`tt-adm-chip ${activeRaffle.active ? 'is-emerald' : 'is-danger'}`}
            onClick={() => patchActive({ active: !activeRaffle.active })}
          >
            {activeRaffle.active ? 'ON · Abierto' : 'OFF · Pausado'}
          </button>
        </div>

        <label className="tt-adm-lbl">
          <span>Título del sorteo</span>
          <input
            className="tt-adm-input"
            value={activeRaffle.title}
            onChange={(e) => patchActive({ title: e.target.value })}
            required
          />
        </label>

        <label className="tt-adm-lbl">
          <span>Premio exacto</span>
          <input
            className="tt-adm-input"
            value={activeRaffle.prizeText}
            onChange={(e) => patchActive({ prizeText: e.target.value })}
            required
          />
        </label>

        <div className="tt-adm-grid-2">
          <label className="tt-adm-lbl">
            <span>Auspiciador (opcional)</span>
            <input
              className="tt-adm-input"
              value={activeRaffle.sponsorName}
              onChange={(e) => patchActive({ sponsorName: e.target.value })}
              placeholder="Ej. Wilson / Club Aliado"
            />
          </label>
          <label className="tt-adm-lbl">
            <span>Fecha / Cierre</span>
            <input
              className="tt-adm-input"
              value={activeRaffle.endDateLabel}
              onChange={(e) => patchActive({ endDateLabel: e.target.value })}
              placeholder="Ej. 30 Dic · 20:00"
            />
          </label>
        </div>

        <div className="tt-adm-grid-3">
          <label className="tt-adm-lbl">
            <span>Gemas / opción</span>
            <input
              type="number"
              min={0}
              max={2000}
              className="tt-adm-input"
              value={activeRaffle.ticketGemsCost}
              onChange={(e) => patchActive({ ticketGemsCost: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
          <label className="tt-adm-lbl">
            <span>Máx. opciones</span>
            <input
              type="number"
              min={1}
              max={50}
              className="tt-adm-input"
              value={activeRaffle.maxTicketsPerPlayer}
              onChange={(e) => patchActive({ maxTicketsPerPlayer: Math.max(1, Number(e.target.value) || 1) })}
            />
          </label>
          <label className="tt-adm-lbl">
            <span>Mín. PJ / mes</span>
            <input
              type="number"
              min={0}
              max={10}
              className="tt-adm-input"
              value={activeRaffle.minMonthlyMatches}
              onChange={(e) => patchActive({ minMonthlyMatches: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
        </div>

        {selectedKey === 'vipRaffle' && (
          <label className="tt-adm-lbl">
            <span>Meta desbloqueable de Socios VIP (0 = sin barra de meta)</span>
            <input
              type="number"
              min={0}
              max={500}
              className="tt-adm-input"
              value={activeRaffle.vipGoalCount}
              onChange={(e) => patchActive({ vipGoalCount: Math.max(0, Number(e.target.value) || 0) })}
            />
          </label>
        )}

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleUploadPrizePhoto}
          />
          <button
            type="button"
            disabled={uploading}
            className="tt-adm-btn-gold is-sm"
            onClick={() => fileRef.current?.click()}
          >
            <TTIcon name="camera" size={14} />
            {uploading ? 'Subiendo foto...' : 'Subir Foto del Premio'}
          </button>
          <input
            type="url"
            className="tt-adm-input"
            style={{ flex: 1, minWidth: 160 }}
            value={activeRaffle.imageUrl}
            onChange={(e) => patchActive({ imageUrl: e.target.value })}
            placeholder="O pega URL de imagen del premio"
          />
        </div>

        <button type="submit" className="tt-adm-btn-emerald">
          Guardar Configuración del Sorteo
        </button>
      </form>

      {/* PADRÓN TRANSPARENTE Y EJECUCIÓN DEL SORTEO */}
      <div className="tt-adm-panel tt-adm-form-stack">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span className="tt-adm-kicker" style={{ margin: 0 }}>
            URNA EN VIVO ({activeRaffle.entries.length} PARTICIPANTES · {totalPool} OPCIONES)
          </span>
          {activeRaffle.entries.length > 0 && (
            <button
              type="button"
              className="tt-adm-chip is-danger"
              onClick={handleClearEntries}
            >
              {confirmResetKey === selectedKey ? 'Confirmar vaciar urna' : 'Vaciar urna'}
            </button>
          )}
        </div>

        {activeRaffle.entries.length === 0 ? (
          <p className="tt-adm-empty">Todavía no hay jugadores inscritos en esta edición.</p>
        ) : (
          <div className="tt-adm-inact-preview">
            {[...activeRaffle.entries]
              .sort((a, b) => b.tickets - a.tickets)
              .map((en) => (
                <div key={en.playerId} className="tt-adm-inact-row">
                  <span>
                    <b>{en.playerName}</b>
                  </span>
                  <strong style={{ color: '#7CF5C0' }}>
                    {en.tickets} {en.tickets === 1 ? 'opción' : 'opciones'} (
                    {Math.round((en.tickets / Math.max(1, totalPool)) * 100)}%)
                  </strong>
                </div>
              ))}
          </div>
        )}

        <button
          type="button"
          disabled={totalPool <= 0}
          className="tt-adm-btn-gold"
          onClick={handleRunDraw}
        >
          {confirmDrawKey === selectedKey
            ? `Confirmar: sortear ahora entre ${totalPool} opciones`
            : '🎲 Ejecutar Sorteo Transparente Ahora'}
        </button>

        {activeRaffle.lastWinner && (
          <div className="tt-adm-row" style={{ borderColor: 'rgba(0, 220, 125, 0.5)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ color: '#22F397' }}>
                🏆 Ganador: {activeRaffle.lastWinner.playerName}
              </strong>
              <small>
                {activeRaffle.lastWinner.winnerTickets}/{activeRaffle.lastWinner.totalTicketsPool}{' '}
                opciones · {activeRaffle.lastWinner.prizeText}
              </small>
            </div>
            {winnerPlayerObj?.whatsapp && (
              <a
                href={buildWhatsappLink(
                  winnerPlayerObj.whatsapp,
                  `¡Felicidades ${activeRaffle.lastWinner.playerName}! 🎾🏆 Ganaste el "${activeRaffle.title}" en TOTAL TENIS (${activeRaffle.lastWinner.prizeText}). Coordinemos la entrega de tu premio.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="tt-adm-chip is-emerald"
                style={{ textDecoration: 'none' }}
              >
                Avisar WA ↗
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const RAFFLES_CSS = `
  .tt-rf-shell {
    display: flex;
    flex-direction: column;
    gap: 13px;
    color: var(--tt-text);
  }
  .tt-rf-shell.is-light {
    color: #1E0734;
  }
  .tt-rf-balance-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 16px;
    background: linear-gradient(135deg, #270A46 0%, #150328 100%);
    border: 1.5px solid rgba(0, 220, 125, 0.48);
    color: #FAF9F5;
  }
  .tt-rf-balance-bar span {
    display: block;
    font-size: 0.58rem;
    font-weight: 900;
    letter-spacing: 0.08em;
    color: rgba(250, 249, 245, 0.72);
  }
  .tt-rf-balance-bar strong {
    font-family: var(--tt-font-display);
    font-size: 1.25rem;
    color: #22F397;
  }
  .tt-rf-grid {
    display: grid;
    grid-template-columns: 1fr;
    gap: 13px;
  }
  @media (min-width: 680px) {
    .tt-rf-grid {
      grid-template-columns: 1fr 1fr;
    }
  }
  .tt-rf-card {
    border-radius: 20px;
    overflow: hidden;
    background: linear-gradient(180deg, rgba(44, 17, 74, 0.96) 0%, rgba(22, 6, 40, 0.99) 100%);
    border: 1.5px solid rgba(0, 220, 125, 0.44);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 5px 0 #0F021C;
    display: flex;
    flex-direction: column;
  }
  .tt-rf-card.is-vip {
    border-color: rgba(229, 193, 108, 0.62);
  }
  .tt-rf-shell.is-light .tt-rf-card {
    background: linear-gradient(180deg, #FFFFFF 0%, #F7F4FC 100%);
    border-color: rgba(0, 150, 82, 0.45);
    box-shadow: inset 0 1px 0 #FFFFFF, 0 5px 0 #D3C9E8;
  }
  .tt-rf-shell.is-light .tt-rf-card.is-vip {
    border-color: rgba(180, 126, 22, 0.55);
  }
  .tt-rf-media {
    position: relative;
    height: 136px;
    background: #140324;
    overflow: hidden;
  }
  .tt-rf-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .tt-rf-media-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(16, 3, 29, 0.25) 0%, rgba(16, 3, 29, 0.88) 100%);
  }
  .tt-rf-media-badges {
    position: absolute;
    top: 10px;
    left: 10px;
    right: 10px;
    display: flex;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
  }
  .tt-rf-tier-pill {
    padding: 4px 9px;
    border-radius: 999px;
    font-size: 0.6rem;
    font-weight: 900;
    letter-spacing: 0.05em;
  }
  .tt-rf-tier-pill.is-emerald {
    background: #00DC7D;
    color: #0D0219;
  }
  .tt-rf-tier-pill.is-gold {
    background: linear-gradient(180deg, #FAE9B6 0%, #D4A33D 100%);
    color: #1A1002;
  }
  .tt-rf-date-pill {
    padding: 4px 8px;
    border-radius: 999px;
    background: rgba(16, 3, 29, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.22);
    color: #FAF9F5;
    font-size: 0.61rem;
    font-weight: 800;
  }
  .tt-rf-sponsor-float {
    position: absolute;
    left: 10px;
    bottom: 8px;
    padding: 3px 9px;
    border-radius: 999px;
    background: rgba(16, 3, 29, 0.82);
    color: #F6E2A8;
    font-size: 0.63rem;
    font-weight: 800;
  }
  .tt-rf-body {
    padding: 13px;
    display: flex;
    flex-direction: column;
    gap: 9px;
    flex: 1;
  }
  .tt-rf-title {
    margin: 0;
    font-family: var(--tt-font-display);
    font-size: 1.15rem;
    line-height: 1.08;
  }
  .tt-rf-prize {
    margin: 0;
    font-size: 0.76rem;
    line-height: 1.4;
    opacity: 0.86;
  }
  .tt-rf-reqs {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .tt-rf-req-pill {
    padding: 4px 8px;
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-size: 0.67rem;
    font-weight: 800;
  }
  .tt-rf-req-pill.is-ok {
    background: rgba(0, 220, 125, 0.16);
    border-color: rgba(0, 220, 125, 0.45);
    color: #7CF5C0;
  }
  .tt-rf-shell.is-light .tt-rf-req-pill {
    background: #F1ECF9;
    border-color: rgba(30, 7, 52, 0.14);
    color: #2B1147;
  }
  .tt-rf-shell.is-light .tt-rf-req-pill.is-ok {
    background: #E5FAEF;
    border-color: rgba(0, 145, 80, 0.4);
    color: #00723F;
  }
  .tt-rf-goal-box {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 8px 10px;
    border-radius: 12px;
    background: rgba(229, 193, 108, 0.12);
    border: 1px solid rgba(229, 193, 108, 0.38);
  }
  .tt-rf-goal-head {
    display: flex;
    justify-content: space-between;
    font-size: 0.68rem;
    font-weight: 800;
  }
  .tt-rf-goal-track {
    height: 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.16);
    overflow: hidden;
  }
  .tt-rf-shell.is-light .tt-rf-goal-track {
    background: #E4DCF2;
  }
  .tt-rf-goal-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #E5C16C 0%, #00DC7D 100%);
  }
  .tt-rf-pool-strip {
    font-size: 0.7rem;
    opacity: 0.8;
  }
  .tt-rf-winner-box {
    padding: 8px 10px;
    border-radius: 11px;
    background: rgba(0, 220, 125, 0.14);
    border: 1px solid rgba(0, 220, 125, 0.42);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    font-size: 0.71rem;
  }
  .tt-rf-closed-note {
    margin-top: auto;
    padding: 10px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.08);
    text-align: center;
    font-size: 0.74rem;
    font-weight: 800;
    opacity: 0.8;
  }
  .tt-rf-btn {
    margin-top: auto;
    min-height: 43px;
    padding: 0 14px;
    border-radius: 13px;
    font-size: 0.77rem;
    font-weight: 900;
    border: 1px solid transparent;
    cursor: pointer;
    transition: transform 110ms ease;
  }
  .tt-rf-btn:active:not(:disabled) {
    transform: translateY(2px) scale(0.985);
  }
  .tt-rf-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
  .tt-rf-btn.is-emerald {
    background: linear-gradient(180deg, #22F397 0%, #00C96F 56%, #00A85B 100%);
    color: #0D0219;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.68), 0 4px 0 #007540;
  }
  .tt-rf-btn.is-gold {
    background: linear-gradient(180deg, #FAE9B6 0%, #E5C16C 56%, #C89938 100%);
    color: #1A1002;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72), 0 4px 0 #8A6012;
  }
  .tt-rf-legal-note {
    margin: 0;
    font-size: 0.68rem;
    line-height: 1.42;
    opacity: 0.72;
    text-align: center;
  }
`;
