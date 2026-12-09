import React, { useEffect, useMemo, useState } from 'react';
import {
  EmptyStateCard,
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from '../AppIcons';
import { APP_CONFIG, getCategoryByPoints } from '../../data/playersAndClubsData';
import { buildWhatsappLink } from '../../utils/cloudService';
import {
  CALIBRATION_MIN_MATCHES,
  evaluateCategoryEligibility,
  getGroupProposals,
  getMaxSeedsForDraw,
  getPlayerCalibrationCount,
  getTournamentProConfig,
  isPlayerCalibrating,
  isPlayerOverqualifiedForCategory,
} from '../../utils/tournamentEngine';

const PAYMENT_CHANNELS_FALLBACK = {
  yapePlin: APP_CONFIG.paymentYapePlin || '964 812 340',
  holder: APP_CONFIG.paymentHolder || 'TOTAL TENIS · Organización Oficial',
  bankName: APP_CONFIG.paymentBank || 'BCP Soles',
  bankAccount: APP_CONFIG.paymentBankAccount || '355-98412031-0-42',
};

/* ==========================================================================
   1. PANEL DE PARTICIPANTES, MODO PROFESOR Y ASISTENTE DE SORTEO
   ========================================================================== */
export function TournamentParticipantsPanel({
  tournament,
  pro,
  categoryObj,
  bracket,
  players = [],
  playersMap = {},
  currentUser = null,
  isDirector = false,
  theme = 'dark',
  drawMethodMode = 'PURE_RANDOM',
  setDrawMethodMode,
  drawStageMode = 'KNOCKOUT',
  setDrawStageMode,
  selectedGroupProposalId = '',
  setSelectedGroupProposalId,
  manualSeedIds = [],
  onToggleManualSeed,
  onClearManualSeeds,
  onLaunchDrawCeremony,
  onToggleCloseInscriptions,
  onReopenInscriptions,
  onAddSingleGuest,
  onImportBulkGuests,
  onManualEnrollPlayer,
  onLinkGuestToRealPlayer,
  onApprovePendingPlayer,
  onRejectPendingPlayer,
  onMovePlayerCategory,
  onRemovePlayer,
  onReplaceAlternate,
  onOpenPlayerProfile,
}) {
  const [guestNameInput, setGuestNameInput] = useState('');
  const [showBulkGuestBox, setShowBulkGuestBox] = useState(false);
  const [bulkGuestText, setBulkGuestText] = useState('');
  const [manualEnrollPlayerId, setManualEnrollPlayerId] = useState('');
  const [manualFilterQuery, setManualFilterQuery] = useState('');
  const [linkGuestTargetId, setLinkGuestTargetId] = useState(null);
  const [linkGuestRealPlayerId, setLinkGuestRealPlayerId] = useState('');
  const [altReplaceTargetId, setAltReplaceTargetId] = useState(null);
  const [altReplaceNewId, setAltReplaceNewId] = useState('');
  const [altGuestName, setAltGuestName] = useState('');

  const enrolledCount = bracket?.enrolledPlayers?.length || 0;
  const maxCap = Number(categoryObj?.drawSize) || Number(tournament?.drawSize) || 16;
  const isPrivate = pro?.visibility === 'PRIVATE';

  const groupProposals = useMemo(
    () => getGroupProposals(enrolledCount),
    [enrolledCount]
  );

  // Mantener sincronizada la propuesta recomendada si cambia la cantidad de inscritos
  useEffect(() => {
    if (drawStageMode !== 'GROUP_STAGE' || groupProposals.length === 0) return;
    const stillValid = groupProposals.some((p) => p.id === selectedGroupProposalId);
    if (!stillValid && setSelectedGroupProposalId) {
      setSelectedGroupProposalId(groupProposals[0].id);
    }
  }, [drawStageMode, groupProposals, selectedGroupProposalId, setSelectedGroupProposalId]);

  // Resetear editores en línea al cambiar de categoría o torneo
  useEffect(() => {
    setLinkGuestTargetId(null);
    setLinkGuestRealPlayerId('');
    setAltReplaceTargetId(null);
    setAltReplaceNewId('');
    setAltGuestName('');
    setManualEnrollPlayerId('');
    setManualFilterQuery('');
  }, [tournament?.id, categoryObj?.id]);

  const availableRegisteredPlayers = useMemo(() => {
    const enrolledSet = new Set(categoryObj?.participantsIds || []);
    const q = manualFilterQuery.trim().toLowerCase();
    return (players || []).filter((pl) => {
      if (!pl || pl.isTutorOnly || enrolledSet.has(pl.id)) return false;
      if (!q) return true;
      return String(pl.name || '').toLowerCase().includes(q);
    });
  }, [players, categoryObj?.participantsIds, manualFilterQuery]);

  if (!tournament || !pro || !categoryObj || !bracket) return null;

  const canConfigureDraw = isDirector && (!bracket.isDrawn || bracket.playedMatchesCount === 0);
  const maxSeeds = getMaxSeedsForDraw(enrolledCount, maxCap);
  const hasMinPlayers = enrolledCount >= 3;
  const isCreatorEnrolled = Boolean(
    currentUser?.id && (categoryObj.participantsIds || []).includes(currentUser.id)
  );

  const handleSubmitSingleGuest = (e) => {
    e.preventDefault();
    if (!guestNameInput.trim()) return;
    if (onAddSingleGuest) {
      const ok = onAddSingleGuest(guestNameInput);
      if (ok !== false) setGuestNameInput('');
    }
  };

  const handleSubmitBulk = () => {
    if (!bulkGuestText.trim()) return;
    if (onImportBulkGuests) {
      const ok = onImportBulkGuests(bulkGuestText);
      if (ok !== false) {
        setBulkGuestText('');
        setShowBulkGuestBox(false);
      }
    }
  };

  const handleManualEnrollClick = () => {
    if (!manualEnrollPlayerId || !onManualEnrollPlayer) return;
    onManualEnrollPlayer(manualEnrollPlayerId);
    setManualEnrollPlayerId('');
  };

  return (
    <div className="tt-participants-section">
      {/* PANEL DE CONTROL DEL DIRECTOR / PROFESOR */}
      {isDirector && (
        <div className="tt-director-bar-box is-draw-panel">
          {/* Asistente visual 3 pasos cuando aún no está sorteado */}
          {!bracket.isDrawn && (
            <div className="tt-draw-stepper" aria-label="Pasos para armar el torneo">
              <div className={`tt-draw-step-pill ${hasMinPlayers ? 'is-done' : 'is-active'}`}>
                1. Lista ({enrolledCount}/{maxCap})
              </div>
              <div className={`tt-draw-step-pill ${hasMinPlayers ? 'is-done' : ''}`}>
                2. {drawStageMode === 'GROUP_STAGE' ? 'Grupos Base 4' : 'Llaves'}
              </div>
              <div className={`tt-draw-step-pill ${hasMinPlayers ? 'is-active' : ''}`}>
                3. 🎲 Sortear
              </div>
            </div>
          )}

          <div style={{ width: '100%' }}>
            <strong>
              {isPrivate
                ? `Control de Torneo · ${categoryObj.label}`
                : `Sorteo Independiente · ${categoryObj.label}`}
            </strong>
            <small>
              {bracket.isDrawn
                ? `✓ Sorteado (${
                    bracket.stageMode === 'GROUP_STAGE'
                      ? `${bracket.groupTables?.length || 1} grupo(s)`
                      : `Cuadro de ${bracket.drawSize}`
                  } · ${
                    bracket.drawMethod === 'PURE_RANDOM'
                      ? 'Azar puro'
                      : 'Cabezas de serie + Azar'
                  }) · ${bracket.playedMatchesCount} partido(s) jugado(s).`
                : `${enrolledCount}/${maxCap} participantes (${
                    enrolledCount < 3
                      ? `faltan ${3 - enrolledCount} para habilitar sorteo`
                      : enrolledCount === maxCap
                      ? '¡Cuadro completo · listo para sortear!'
                      : 'listo para sortear o seguir añadiendo'
                  }).`}
            </small>
          </div>

          {/* MODO PROFESOR: INVITADOS SIN REGISTRO + PEGAR LISTA WHATSAPP (SOLO PRIVADOS / DEMO) */}
          {!bracket.isDrawn && isPrivate && (
            <div className="tt-guest-panel">
              <div className="tt-guest-panel-head">
                <strong>➕ Añadir alumnos / invitados sin app (0 impacto ELO)</strong>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {currentUser && !currentUser.isTutorOnly && !isCreatorEnrolled && (
                    <button
                      type="button"
                      className="tt-copy-chip"
                      onClick={() => onManualEnrollPlayer && onManualEnrollPlayer(currentUser.id)}
                    >
                      + Inscribirme yo
                    </button>
                  )}
                  <button
                    type="button"
                    className="tt-copy-chip"
                    onClick={() => {
                      triggerHaptic('light');
                      setShowBulkGuestBox((v) => !v);
                    }}
                  >
                    {showBulkGuestBox ? 'Cerrar lista' : '📋 Pegar lista WhatsApp'}
                  </button>
                </div>
              </div>

              <form onSubmit={handleSubmitSingleGuest} className="tt-manual-enroll-row" style={{ marginTop: 2 }}>
                <input
                  type="text"
                  className="tt-input"
                  style={{ flex: 1, minHeight: 38, fontSize: '0.82rem' }}
                  value={guestNameInput}
                  onChange={(e) => setGuestNameInput(e.target.value)}
                  placeholder="Nombre del alumno o invitado..."
                  maxLength={42}
                />
                <button
                  type="submit"
                  className="tt-btn tt-btn-primary tt-btn-sm"
                  disabled={guestNameInput.trim().length < 2 || enrolledCount >= maxCap}
                >
                  + Añadir
                </button>
              </form>

              {showBulkGuestBox && (
                <div className="tt-bulk-guest-box">
                  <textarea
                    className="tt-input"
                    rows={4}
                    value={bulkGuestText}
                    onChange={(e) => setBulkGuestText(e.target.value)}
                    placeholder={
                      'Pega tu lista de WhatsApp (un nombre por línea):\n1. Carlos Mendoza\n2. Lucía Torres\n3. Mateo Quispe'
                    }
                  />
                  <button
                    type="button"
                    className="tt-btn tt-btn-primary tt-btn-sm"
                    style={{ width: '100%' }}
                    disabled={bulkGuestText.trim().length < 2 || enrolledCount >= maxCap}
                    onClick={handleSubmitBulk}
                  >
                    Cargar lista ({Math.max(0, maxCap - enrolledCount)} cupos disponibles)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* INSCRIPCIÓN MANUAL DE USUARIO REGISTRADO (CON BUSCADOR SI HAY MUCHOS) */}
          {!bracket.isDrawn && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {players.length > 15 && (
                <input
                  type="search"
                  className="tt-input"
                  style={{ minHeight: 34, fontSize: '0.78rem', padding: '5px 10px' }}
                  value={manualFilterQuery}
                  onChange={(e) => setManualFilterQuery(e.target.value)}
                  placeholder="Buscar usuario registrado por nombre..."
                />
              )}
              <div className="tt-manual-enroll-row" style={{ marginTop: 0 }}>
                <select
                  className="tt-pay-select"
                  style={{ flex: 1 }}
                  value={manualEnrollPlayerId}
                  onChange={(e) => setManualEnrollPlayerId(e.target.value)}
                >
                  <option value="">
                    {isPrivate
                      ? `+ Añadir usuario registrado (${availableRegisteredPlayers.length})...`
                      : `+ Inscribir jugador en mesa (${availableRegisteredPlayers.length})...`}
                  </option>
                  {availableRegisteredPlayers.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.name} ({getCategoryByPoints(pl.points).name} · {Number(pl.points || 0)} pts)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  disabled={!manualEnrollPlayerId || enrolledCount >= maxCap}
                  onClick={handleManualEnrollClick}
                >
                  Inscribir
                </button>
              </div>
            </div>
          )}

          {/* PASO 2 Y 3: SISTEMA DE JUEGO + PROPUESTAS GRUPOS BASE 4 + CABEZAS OPCIONALES + SORTEAR */}
          {canConfigureDraw && (
            <>
              <div className="tt-tmd-winner-pair">
                <button
                  type="button"
                  className={drawStageMode === 'KNOCKOUT' ? 'is-on' : ''}
                  onClick={() => {
                    triggerHaptic('light');
                    if (setDrawStageMode) setDrawStageMode('KNOCKOUT');
                  }}
                >
                  ⚡ Llaves Directas
                </button>
                <button
                  type="button"
                  className={drawStageMode === 'GROUP_STAGE' ? 'is-on' : ''}
                  onClick={() => {
                    triggerHaptic('light');
                    if (setDrawStageMode) setDrawStageMode('GROUP_STAGE');
                  }}
                >
                  📊 Grupos Base 4
                </button>
              </div>

              {/* Propuestas automáticas de Grupos Base 4 (ej. 15 -> 4+4+4+3 vs 5+5+5) */}
              {drawStageMode === 'GROUP_STAGE' && groupProposals.length > 0 && (
                <div className="tt-group-proposals-list">
                  <small style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--tt-text-muted)' }}>
                    PROPUESTAS PARA {enrolledCount} PARTICIPANTES (GRUPOS BASE 4):
                  </small>
                  {groupProposals.map((prop) => {
                    const isPicked = (selectedGroupProposalId || groupProposals[0]?.id) === prop.id;
                    return (
                      <button
                        key={prop.id}
                        type="button"
                        className={`tt-gp-card ${isPicked ? 'is-on' : ''}`}
                        onClick={() => {
                          triggerHaptic('light');
                          if (setSelectedGroupProposalId) setSelectedGroupProposalId(prop.id);
                        }}
                      >
                        <div className="tt-gp-head">
                          <strong>{prop.title}</strong>
                          {prop.recommended && <span className="tt-gp-rec-tag">★ Recomendada</span>}
                        </div>
                        <small>{prop.advancementNote}</small>
                        <small>
                          Mín. {prop.minMatchesPerPlayer} PJ/jugador · {prop.totalGroupMatches} partidos de grupo
                          {prop.playoffMatches > 0 ? ` + ${prop.playoffMatches} de Playoff` : ''}
                        </small>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Cabezas de Serie 100 % OPCIONALES (Azar Puro por defecto) */}
              <div className="tt-draw-controls-row">
                <label className="tt-seed-opt-check">
                  <input
                    type="checkbox"
                    checked={drawMethodMode === 'SEEDED_RANDOM'}
                    onChange={(e) => {
                      const on = e.target.checked;
                      if (setDrawMethodMode) setDrawMethodMode(on ? 'SEEDED_RANDOM' : 'PURE_RANDOM');
                      if (!on && onClearManualSeeds) onClearManualSeeds();
                    }}
                  />
                  <span>
                    Usar Cabezas de Serie <em>(opcional)</em>
                    {drawMethodMode === 'SEEDED_RANDOM' && manualSeedIds.length > 0
                      ? ` · ${manualSeedIds.length}/${maxSeeds} marcados`
                      : ''}
                  </span>
                </label>
              </div>

              {drawMethodMode === 'SEEDED_RANDOM' && (
                <small className="tt-seed-hint-line">
                  ★ Toca <b>☆</b> en los jugadores de abajo para elegir tus sembrados (#1, #2…) en orden, o sortea directo para sembrarlos por Ranking.
                </small>
              )}

              <div className="tt-draw-controls-row">
                <button
                  type="button"
                  className="tt-btn tt-btn-primary tt-btn-sm"
                  style={{ flex: 1 }}
                  disabled={!hasMinPlayers}
                  onClick={() => onLaunchDrawCeremony && onLaunchDrawCeremony()}
                >
                  {bracket.isDrawn ? '🎲 Re-sortear con Animación' : '🎲 Sortear Cuadro'}
                </button>
                {!bracket.isDrawn && !isPrivate && (
                  <button
                    type="button"
                    className="tt-btn tt-btn-ghost tt-btn-sm"
                    onClick={onToggleCloseInscriptions}
                  >
                    {categoryObj.inscriptionsClosed ? 'Abrir Insc.' : 'Cerrar Insc.'}
                  </button>
                )}
                {bracket.isDrawn && bracket.playedMatchesCount === 0 && (
                  <button
                    type="button"
                    className="tt-btn tt-btn-ghost tt-btn-sm"
                    onClick={onReopenInscriptions}
                  >
                    Reabrir
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* PAGOS PENDIENTES POR APROBAR (TORNEOS OFICIALES) */}
      {isDirector && (categoryObj.pendingPaymentIds || []).length > 0 && (
        <div className="tt-admin-pending-box">
          <strong>
            Pagos por aprobar en {categoryObj.label} ({categoryObj.pendingPaymentIds.length})
          </strong>
          {categoryObj.pendingPaymentIds.map((pid) => {
            const p = playersMap[pid];
            if (!p) return null;
            const isOver = isPlayerOverqualifiedForCategory(categoryObj, p);
            return (
              <div key={pid} className="tt-admin-pending-row">
                <div style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 800 }}>{p.name}</span>
                  <small style={{ color: isOver ? '#FCA5A5' : 'var(--tt-text-muted)' }}>
                    {getCategoryByPoints(p.points).name} ·{' '}
                    {Number(p.points || 0).toLocaleString('es-PE')} pts
                    {isOver ? ' · ⚠ Nivel superior' : ''}
                  </small>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="tt-btn tt-btn-primary tt-btn-sm"
                    onClick={() => {
                      triggerHaptic('success');
                      if (onApprovePendingPlayer) onApprovePendingPlayer(pid, categoryObj.id);
                    }}
                  >
                    Aprobar
                  </button>
                  <button
                    type="button"
                    className="tt-btn tt-btn-ghost tt-btn-sm"
                    onClick={() => onRejectPendingPlayer && onRejectPendingPlayer(pid, categoryObj.id)}
                  >
                    Rechazar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LISTADO DE PARTICIPANTES INSCRITOS (REGISTRADOS + INVITADOS) */}
      {bracket.enrolledPlayers.length === 0 ? (
        <EmptyStateCard
          theme={theme}
          title={`Sin participantes aún en ${categoryObj.label}`}
          description={
            isPrivate
              ? 'Añade alumnos sin cuenta, pega tu lista de WhatsApp o comparte la clave de sala.'
              : 'Apenas se aprueben jugadores aparecerán aquí con foto y categoría real.'
          }
        />
      ) : (
        <div className="tt-enrolled-grid">
          {bracket.enrolledPlayers.map((p, idx) => {
            const isGuest = Boolean(p.isGuest);
            const overqualified = !isPrivate && isPlayerOverqualifiedForCategory(categoryObj, p);
            const seedIdx = manualSeedIds.indexOf(p.id);
            const showSeedPicker =
              canConfigureDraw && drawMethodMode === 'SEEDED_RANDOM';
            const canEditSlot = isDirector && !bracket.isDrawn;
            const moveTargets = pro.categories.filter(
              (c) => c.id !== categoryObj.id && !c.drawLocked
            );

            return (
              <div
                key={p.id}
                className={`tt-enrolled-row ${overqualified ? 'is-overqualified' : ''} ${
                  seedIdx >= 0 ? 'is-seeded-row' : ''
                }`}
                onClick={() => {
                  if (isGuest || p._archived) return;
                  triggerHaptic('light');
                  if (onOpenPlayerProfile) onOpenPlayerProfile(p);
                }}
              >
                <span className="tt-enrolled-num">{idx + 1}</span>
                <SmartImage
                  src={p.avatar}
                  alt={p.name}
                  initials={p.name}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    objectPosition: 'center top',
                    flexShrink: 0,
                  }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>
                    {p.name}
                    {isGuest && <span className="tt-guest-mini-pill">Invitado</span>}
                  </strong>
                  <small>
                    {isGuest
                      ? 'Sin cuenta · Solo en este torneo'
                      : `${getCategoryByPoints(p.points).name}${
                          overqualified ? ' · ⚠ Nivel superior' : ''
                        }`}
                  </small>
                </div>

                {!isGuest && (
                  <span className="tt-enrolled-pts">
                    {Number(p.points || 0).toLocaleString('es-PE')}
                  </span>
                )}

                {showSeedPicker && (
                  <button
                    type="button"
                    className={`tt-seed-toggle-btn ${seedIdx >= 0 ? 'is-on' : ''}`}
                    title="Marcar o quitar como Cabeza de Serie"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onToggleManualSeed) onToggleManualSeed(p.id);
                    }}
                  >
                    {seedIdx >= 0 ? `★ #${seedIdx + 1}` : '☆'}
                  </button>
                )}

                {/* Vincular Invitado a cuenta real (funciona antes y después del sorteo) */}
                {isDirector && isGuest && (
                  <div className="tt-enrolled-dir-actions" onClick={(e) => e.stopPropagation()}>
                    {linkGuestTargetId === p.id ? (
                      <>
                        <select
                          className="tt-move-cat-sel"
                          value={linkGuestRealPlayerId}
                          onChange={(e) => setLinkGuestRealPlayerId(e.target.value)}
                        >
                          <option value="">Cuenta…</option>
                          {players
                            .filter(
                              (pl) =>
                                !pl.isTutorOnly &&
                                !(categoryObj.participantsIds || []).includes(pl.id)
                            )
                            .map((pl) => (
                              <option key={pl.id} value={pl.id}>
                                {pl.name}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          className="tt-copy-chip"
                          disabled={!linkGuestRealPlayerId}
                          onClick={() => {
                            if (onLinkGuestToRealPlayer) {
                              onLinkGuestToRealPlayer(p.id, linkGuestRealPlayerId);
                            }
                            setLinkGuestTargetId(null);
                            setLinkGuestRealPlayerId('');
                          }}
                        >
                          OK
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="tt-copy-chip"
                        title="Vincular este invitado a una cuenta registrada"
                        onClick={() => {
                          setLinkGuestTargetId(p.id);
                          setLinkGuestRealPlayerId('');
                        }}
                      >
                        🔗
                      </button>
                    )}
                  </div>
                )}

                {/* Mover categoría / Retirar antes del sorteo */}
                {canEditSlot && (
                  <div className="tt-enrolled-dir-actions" onClick={(e) => e.stopPropagation()}>
                    {!isPrivate && moveTargets.length > 0 && (
                      <select
                        className="tt-move-cat-sel"
                        defaultValue=""
                        aria-label={`Mover a ${p.name} de categoría`}
                        onChange={(e) => {
                          const destId = e.target.value;
                          if (destId && onMovePlayerCategory) {
                            onMovePlayerCategory(p.id, categoryObj.id, destId);
                            e.target.value = '';
                          }
                        }}
                      >
                        <option value="">Mover…</option>
                        {moveTargets.map((tc) => (
                          <option key={tc.id} value={tc.id}>
                            → {tc.label}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      className="tt-kick-mini-btn"
                      title="Retirar de este torneo"
                      onClick={() => onRemovePlayer && onRemovePlayer(p.id, categoryObj.id)}
                    >
                      ✕
                    </button>
                  </div>
                )}

                {/* Suplente (ALT) tras sorteo sin partidos jugados — compatible con Llaves y Grupos */}
                {isDirector && bracket.isDrawn && bracket.playedMatchesCount === 0 && (
                  <div className="tt-enrolled-dir-actions" onClick={(e) => e.stopPropagation()}>
                    {altReplaceTargetId === p.id ? (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                        {isPrivate ? (
                          <input
                            type="text"
                            className="tt-input"
                            style={{ width: 118, minHeight: 28, padding: '2px 7px', fontSize: '0.72rem' }}
                            value={altGuestName}
                            onChange={(e) => setAltGuestName(e.target.value)}
                            placeholder="Nombre suplente"
                          />
                        ) : (
                          <select
                            className="tt-move-cat-sel"
                            value={altReplaceNewId}
                            onChange={(e) => setAltReplaceNewId(e.target.value)}
                          >
                            <option value="">Suplente…</option>
                            {players
                              .filter(
                                (pl) =>
                                  !pl.isTutorOnly &&
                                  !(categoryObj.participantsIds || []).includes(pl.id)
                              )
                              .map((pl) => (
                                <option key={pl.id} value={pl.id}>
                                  {pl.name}
                                </option>
                              ))}
                          </select>
                        )}
                        <button
                          type="button"
                          className="tt-copy-chip"
                          disabled={isPrivate ? altGuestName.trim().length < 2 : !altReplaceNewId}
                          onClick={() => {
                            if (onReplaceAlternate) {
                              onReplaceAlternate(p.id, isPrivate ? null : altReplaceNewId, isPrivate ? altGuestName.trim() : '');
                            }
                            setAltReplaceTargetId(null);
                            setAltReplaceNewId('');
                            setAltGuestName('');
                          }}
                        >
                          OK
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="tt-copy-chip"
                        title="Reemplazar por suplente sin desarmar el cuadro ni grupos"
                        onClick={() => {
                          setAltReplaceTargetId(p.id);
                          setAltReplaceNewId('');
                          setAltGuestName('');
                        }}
                      >
                        ALT
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   2. MODAL DE INSCRIPCIÓN MULTI-CATEGORÍA (YAPE / PLIN / CALIBRANDO / GRATIS)
   ========================================================================== */
export function TournamentPaymentModal({
  tournament = null,
  currentUser = null,
  playersMap = {},
  chosenCategoriesMulti = [],
  setChosenCategoriesMulti,
  onCopyText,
  onSendVoucher,
  onClose,
}) {
  if (!tournament) return null;

  const payPro = getTournamentProConfig(tournament, playersMap);
  const payChan = payPro.paymentConfig || PAYMENT_CHANNELS_FALLBACK;
  const catCount = Math.max(1, chosenCategoriesMulti.length);
  const totalAmount = (Number(tournament.entryFee) || 0) * catCount;
  const userCalibrating = isPlayerCalibrating(currentUser);
  const calibPlayed = getPlayerCalibrationCount(currentUser);
  const dirWhatsapp = payPro.commissionWhatsapp || APP_CONFIG.supportWhatsApp;

  return (
    <ModalPortal
      isOpen={Boolean(tournament)}
      onClose={onClose}
      title="Inscripción al Torneo"
      subtitle={tournament.name || ''}
      icon={<IconBadge name="trophy" variant="emerald" size={38} />}
      isTopLayer
    >
      {userCalibrating ? (
        <div className="tt-pay-modal-stack">
          <div className="tt-tmd-director-alert">
            <strong>
              ⚠ Aún estás calibrando tu categoría ({calibPlayed}/{CALIBRATION_MIN_MATCHES} partidos)
            </strong>
            <small>
              Para mantener cuadros justos sin desniveles, la auto-inscripción se activa al
              completar tus {CALIBRATION_MIN_MATCHES} partidos oficiales. Te faltan{' '}
              {Math.max(1, CALIBRATION_MIN_MATCHES - calibPlayed)} partido
              {CALIBRATION_MIN_MATCHES - calibPlayed === 1 ? '' : 's'}.
            </small>
          </div>
          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--tt-text-muted)', lineHeight: 1.45 }}>
            Si ya juegas en club y el Director conoce tu nivel, puedes pedirle un{' '}
            <b>pase directo en mesa</b> por WhatsApp para que te ubique en tu categoría real:
          </p>
          <a
            href={buildWhatsappLink(
              dirWhatsapp,
              `Hola Director de ${tournament.name}, soy ${currentUser?.name} (${
                currentUser?.clubName || 'Huancayo'
              }). Aún tengo ${calibPlayed}/${CALIBRATION_MIN_MATCHES} partidos en la app y quisiera solicitar pase manual para inscribirme en mi categoría real.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="tt-btn tt-btn-primary"
            style={{ width: '100%' }}
          >
            <TTIcon name="whatsapp" size={18} /> Pedir Pase al Director por WhatsApp
          </a>
          <button
            type="button"
            className="tt-btn tt-btn-ghost"
            style={{ width: '100%' }}
            onClick={onClose}
          >
            Entendido · Completar mis partidos
          </button>
        </div>
      ) : (
        <div className="tt-pay-modal-stack">
          <div className="tt-pay-hero-box">
            <div>
              <span>
                {totalAmount === 0
                  ? 'INSCRIPCIÓN GRATUITA'
                  : `CUOTA ${catCount > 1 ? `(${catCount} CATEGORÍAS)` : 'DE INSCRIPCIÓN'}`}
              </span>
              <strong>{totalAmount === 0 ? 'GRATIS · S/ 0' : `S/ ${totalAmount}.00`}</strong>
            </div>
            <span className={`tt-pay-balls-tag ${tournament.includesBalls ? 'is-yes' : ''}`}>
              {tournament.includesBalls ? 'Con pelotas nuevas' : 'Sin pelotas'}
            </span>
          </div>

          <div className="tt-pay-field">
            <label>
              Elige tu(s) categoría(s) · Tu nivel:{' '}
              <b>
                {currentUser
                  ? `${getCategoryByPoints(currentUser.points).name} (${Number(
                      currentUser.points || 0
                    ).toLocaleString('es-PE')} pts)`
                  : ''}
              </b>
            </label>
            <small className="tt-elig-rule-note">
              Puedes jugar tu categoría o subir a una superior. Las categorías inferiores a tu
              ranking o ya sorteadas están bloqueadas.
            </small>
            <div className="tt-tmd-cats-wrap">
              {payPro.categories.map((c) => {
                const elig = evaluateCategoryEligibility(c, currentUser, tournament, playersMap);
                const checked = elig.allowed && chosenCategoriesMulti.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!elig.allowed}
                    className={`tt-tmd-cat-chip ${checked ? 'is-on' : ''} ${
                      !elig.allowed ? 'is-blocked' : ''
                    }`}
                    onClick={() => {
                      if (!elig.allowed || !setChosenCategoriesMulti) return;
                      setChosenCategoriesMulti((prev) =>
                        prev.includes(c.id)
                          ? prev.length > 1
                            ? prev.filter((x) => x !== c.id)
                            : prev
                          : [...prev, c.id]
                      );
                    }}
                  >
                    {!elig.allowed ? '🔒 ' : ''}
                    {c.label}{' '}
                    {!elig.allowed
                      ? `(${elig.reason})`
                      : elig.isPlayUp
                      ? `(${elig.spotsLeft} libre${elig.spotsLeft === 1 ? '' : 's'} · Subir)`
                      : `(${elig.spotsLeft} libre${elig.spotsLeft === 1 ? '' : 's'})`}
                  </button>
                );
              })}
            </div>
          </div>

          {totalAmount > 0 && (
            <div className="tt-pay-channels-box">
              <span className="tt-pay-channels-title">MEDIOS DE PAGO OFICIALES</span>
              <p className="tt-pay-holder">
                Titular: {payChan.holder || PAYMENT_CHANNELS_FALLBACK.holder}
              </p>
              <div className="tt-pay-row">
                <div>
                  <small>Yape / Plin</small>
                  <strong>{payChan.yapePlin || PAYMENT_CHANNELS_FALLBACK.yapePlin}</strong>
                </div>
                <button
                  type="button"
                  className="tt-copy-chip"
                  onClick={() =>
                    onCopyText &&
                    onCopyText(payChan.yapePlin || PAYMENT_CHANNELS_FALLBACK.yapePlin, 'Yape / Plin')
                  }
                >
                  Copiar
                </button>
              </div>
              {payChan.bankAccount && payChan.bankAccount !== payChan.yapePlin && (
                <div className="tt-pay-row">
                  <div>
                    <small>{payChan.bankName || PAYMENT_CHANNELS_FALLBACK.bankName}</small>
                    <strong>{payChan.bankAccount}</strong>
                  </div>
                  <button
                    type="button"
                    className="tt-copy-chip"
                    onClick={() => onCopyText && onCopyText(payChan.bankAccount, 'Cuenta')}
                  >
                    Copiar
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            className="tt-btn tt-btn-primary"
            style={{ width: '100%' }}
            onClick={onSendVoucher}
          >
            {totalAmount === 0 ? (
              'Confirmar Inscripción Gratuita'
            ) : (
              <>
                <TTIcon name="whatsapp" size={18} /> Enviar Constancia por WhatsApp
              </>
            )}
          </button>
        </div>
      )}
    </ModalPortal>
  );
}
