import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSETS,
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from '../AppIcons';
import { APP_CONFIG, getCategoryByPoints } from '../../data/playersAndClubsData';
import {
  buildWhatsappLink,
  getEffectiveContactPhone,
  uploadCompressedMedia,
} from '../../utils/cloudService';
import { CalendarMiniSvg, downloadMatchIcsFile } from '../RetosExtraParts';
import {
  releaseScreenWakeLock,
  requestScreenWakeLock,
} from '../../utils/rainShieldAndNative';
import {
  MATCH_FORMATS,
  PRESET_CATEGORIES,
  TOURNAMENT_SURFACES,
  computeDaysLeftInfo,
  computeTournamentFinancialPlan,
  createEmptyTournamentScore,
  evaluateTournamentWinner,
  findTournamentScheduleConflict,
  formatTournamentLiveScore,
  generateRoomCode,
  getSuggestedTournamentGems,
  getTournamentProConfig,
  isPrivateTournament,
  stepTournamentLiveScore,
  stripLiveScoreHistory,
  validateManualTournamentScore,
  validateQuickSetsScore,
} from '../../utils/tournamentEngine';

/* ==========================================================================
   1. MODAL INTERACTIVO DE CRUCE: MODO ÁRBITRO 5 FORMATOS + DIRECTOR + WHATSAPP
   ========================================================================== */
export function TournamentMatchDetailModal({
  match = null,
  tournament = null,
  categoryLabel = '',
  categoryFormat = '',
  categoryDrawSize = 16,
  players = [],
  currentUser = null,
  isDirector = false,
  sunlightMode = false,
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
    if (fmtKey === 'SET_6') {
      setQuickSets([{ a: 6, b: 4 }]);
      setUseThirdStb(false);
    } else if (fmtKey === 'PRO_8') {
      setQuickSets([{ a: 8, b: 5 }]);
      setUseThirdStb(false);
    } else if (fmtKey === 'LONG_9') {
      setQuickSets([{ a: 9, b: 6 }]);
      setUseThirdStb(false);
    } else if (fmtKey === 'FAST_4') {
      setQuickSets([
        { a: 4, b: 2 },
        { a: 4, b: 1 },
      ]);
      setUseThirdStb(false);
      setStbA(4);
      setStbB(2);
    } else {
      setQuickSets([
        { a: 6, b: 4 },
        { a: 6, b: 3 },
      ]);
      setUseThirdStb(false);
      setStbA(10);
      setStbB(7);
    }
  }, [match?.compositeKey, fmtKey]);

  const pA = match?.playerA && !match.playerA.isBye ? match.playerA : null;
  const pB = match?.playerB && !match.playerB.isBye ? match.playerB : null;
  const bothReady = Boolean(pA && pB);
  const isParticipantA = Boolean(currentUser?.id && pA?.id === currentUser.id);
  const isParticipantB = Boolean(currentUser?.id && pB?.id === currentUser.id);
  const isParticipant = isParticipantA || isParticipantB;
  const rivalPlayer = isParticipantA ? pB : isParticipantB ? pA : null;
  const rivalPhone =
    rivalPlayer && !rivalPlayer.isGuest ? getEffectiveContactPhone(rivalPlayer, players) : '';
  const isAssignedJudge = Boolean(currentUser?.id && match?.judgeId === currentUser.id);

  const canOperateLiveScore = Boolean(
    match &&
      bothReady &&
      match.status !== 'FINISHED' &&
      (isDirector || (isAssignedJudge && match.status !== 'PENDING_VALIDATION'))
  );

  // Screen Wake Lock CORREGIDO: libera el WakeLockSentinel real al cerrar o pausar
  useEffect(() => {
    if (!match || !canOperateLiveScore || match.status !== 'IN_PLAY') return undefined;
    let sentinel = null;
    let active = true;
    requestScreenWakeLock()
      .then((s) => {
        if (active) sentinel = s;
        else if (s) releaseScreenWakeLock(s);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (sentinel) releaseScreenWakeLock(sentinel);
    };
  }, [match?.compositeKey, match?.status, canOperateLiveScore]);

  if (!match || !tournament) return null;

  const liveScore = match.liveScore || createEmptyTournamentScore(fmtKey);
  const evalLive = evaluateTournamentWinner(liveScore);
  const dlInfo = computeDaysLeftInfo(match.deadlineIso);
  const isInSet3Stb = fmtKey === 'BEST_3' && (liveScore.sets?.length || 0) >= 3;
  const isSingleSetFormat = fmtKey === 'SET_6' || fmtKey === 'PRO_8' || fmtKey === 'LONG_9';

  const eligibleReferees = (players || []).filter(
    (pl) => pl && !pl.isTutorOnly && pl.id !== pA?.id && pl.id !== pB?.id
  );

  const quickValidation = validateQuickSetsScore(quickSets, fmtKey, useThirdStb, stbA, stbB);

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
      onNotify(
        `Horario guardado: ${schedDate || 'Sin fecha'} ${schedTime || ''} · ${schedCourt}.`,
        'success'
      );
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
          isConsolation: Boolean(match.isConsolation),
          drawSize: categoryDrawSize,
        }
      );
      triggerHaptic('success');
      if (onNotify) {
        onNotify(`Resultado oficial validado (${ev.summary}). Llave actualizada.`, 'success');
      }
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

  const handlePlayerSubmitFlexibleScore = () => {
    if (!quickValidation.valid || !quickValidation.winnerSide) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(quickValidation.reason || 'Marcador inválido para este formato.', 'warning');
      }
      return;
    }
    onSaveMatchPatch(
      match.compositeKey,
      {
        status: 'PENDING_VALIDATION',
        proposedWinnerSide: quickValidation.winnerSide,
        proposedScore: quickValidation.summary,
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
        `Marcador ${quickValidation.summary} reportado. Tu rival puede confirmarlo en 1 toque o el Director validarlo.`,
        'success'
      );
    }
    if (onClose) onClose();
  };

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
        isConsolation: Boolean(match.isConsolation),
        drawSize: categoryDrawSize,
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
      const baseSc =
        manualScore.trim() || formatTournamentLiveScore(liveScore) || quickValidation.summary || '0-0';
      finalScore = baseSc.toUpperCase().includes('RET') ? baseSc : `${baseSc} RET`;
    } else {
      const check = validateManualTournamentScore(manualScore, fmtKey);
      if (!check.valid) {
        triggerHaptic('warning');
        if (onNotify) onNotify(check.reason, 'warning');
        return;
      }
      if (check.inferredWinnerSide && check.inferredWinnerSide !== winSide) {
        winSide = check.inferredWinnerSide;
      }
      finalScore = check.normalized;
    }

    const wasPreviouslyFinished = Boolean(
      match.status === 'FINISHED' && match.winnerSide && match.winnerSide !== winSide
    );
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
        isConsolation: Boolean(match.isConsolation),
        drawSize: categoryDrawSize,
      }
    );
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        wasPreviouslyFinished
          ? `Resultado corregido (${finalScore}). Se limpiaron las rondas posteriores para evitar desajustes.`
          : `Llave actualizada (${finalScore}).`,
        'success'
      );
    }
    if (onClose) onClose();
  };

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

  const scheduleConflictPreview = findTournamentScheduleConflict(
    tournament,
    match,
    schedDate,
    schedTime
  );

  const quickMaxGames =
    fmtKey === 'LONG_9' ? 9 : fmtKey === 'PRO_8' ? 8 : fmtKey === 'FAST_4' ? 4 : 7;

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
      <div className={`tt-tmd-stack ${sunlightMode ? 'is-sunlight' : ''}`}>
        <div className="tt-tmd-meta-strip">
          <span className={`tt-tmd-pill is-${String(match.status || 'TBD').toLowerCase()}`}>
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

        {/* Tarjeta VS con Fotos */}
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
                  if (player && !player._archived && !player.isGuest && onOpenPlayerProfile) {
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
                  {player
                    ? `${player._seed ? `[${player._seed}] ` : ''}${player.name}`
                    : fallback || 'Por definir'}
                </strong>
                {player && (
                  <small>
                    {player.isGuest
                      ? 'Invitado · Sin registro'
                      : `${getCategoryByPoints(player.points).name} · ${Number(
                          player.points || 0
                        ).toLocaleString('es-PE')} pts`}
                  </small>
                )}
              </div>
            );
          })}
        </div>

        {/* Acciones rápidas */}
        {bothReady && (
          <div className="tt-tmd-quick-row">
            {onOpenHeadToHead &&
              currentUser &&
              rivalPlayer &&
              !rivalPlayer._archived &&
              !rivalPlayer.isGuest &&
              !pA?.isGuest &&
              !pB?.isGuest && (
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

            {isParticipant && pro.modality === 'FLEXIBLE' && match.status !== 'FINISHED' && !pro.isDemo && (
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

        {/* AUTO-REPORTE DE RESULTADO PARA JUGADORES EN TORNEOS FLEXIBLES (VALIDACIÓN ESTRICTA) */}
        {canPlayerSelfReport && showPlayerReport && (
          <div className="tt-tmd-director-box">
            <span className="tt-tmd-kicker">REPORTAR MARCADOR ({fmtInfo.shortLabel})</span>
            <small style={{ fontSize: '0.72rem', color: 'var(--tt-text-muted)' }}>
              Marca los games jugados. Validamos automáticamente según {fmtInfo.label}.
            </small>
            {quickSets.map((st, sIdx) => (
              <div key={sIdx} className="tt-quick-set-row">
                <span>{isSingleSetFormat ? fmtInfo.shortLabel : `Set ${sIdx + 1}`}</span>
                <label>
                  <small>{pA.name.split(' ')[0]}</small>
                  <input
                    type="number"
                    min={0}
                    max={quickMaxGames}
                    className="tt-input tt-qset-num"
                    value={st.a}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(quickMaxGames, Number(e.target.value) || 0));
                      setQuickSets((prev) =>
                        prev.map((x, i) => (i === sIdx ? { ...x, a: val } : x))
                      );
                    }}
                  />
                </label>
                <b>—</b>
                <label>
                  <small>{pB.name.split(' ')[0]}</small>
                  <input
                    type="number"
                    min={0}
                    max={quickMaxGames}
                    className="tt-input tt-qset-num"
                    value={st.b}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(quickMaxGames, Number(e.target.value) || 0));
                      setQuickSets((prev) =>
                        prev.map((x, i) => (i === sIdx ? { ...x, b: val } : x))
                      );
                    }}
                  />
                </label>
              </div>
            ))}
            {(fmtKey === 'BEST_3' || fmtKey === 'FAST_4') && (
              <label className="tt-tmd-check-inline">
                <input
                  type="checkbox"
                  checked={useThirdStb}
                  onChange={(e) => setUseThirdStb(e.target.checked)}
                />
                <span>
                  {fmtKey === 'FAST_4'
                    ? 'Se definió en 3er Set FAST 4'
                    : 'Se definió en Super Tie-Break (a 10 pts)'}
                </span>
              </label>
            )}
            {(fmtKey === 'BEST_3' || fmtKey === 'FAST_4') && useThirdStb && (
              <div className="tt-quick-set-row">
                <span>{fmtKey === 'FAST_4' ? 'Set 3' : 'STB'}</span>
                <input
                  type="number"
                  min={0}
                  max={fmtKey === 'FAST_4' ? 4 : 30}
                  className="tt-input tt-qset-num"
                  value={stbA}
                  onChange={(e) => setStbA(Math.max(0, Number(e.target.value) || 0))}
                />
                <b>—</b>
                <input
                  type="number"
                  min={0}
                  max={fmtKey === 'FAST_4' ? 4 : 30}
                  className="tt-input tt-qset-num"
                  value={stbB}
                  onChange={(e) => setStbB(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
            )}
            {quickValidation.valid ? (
              <div className="tt-quick-preview-line">
                Ganador: <b>{quickValidation.winnerSide === 'A' ? pA.name : pB.name}</b> · Marcador:{' '}
                <b>{quickValidation.summary}</b>
              </div>
            ) : (
              <small style={{ color: '#FCA5A5', fontWeight: 800 }}>
                ⚠ {quickValidation.reason}
              </small>
            )}
            <button
              type="button"
              className="tt-btn tt-btn-primary tt-btn-sm"
              style={{ width: '100%' }}
              disabled={!quickValidation.valid}
              onClick={handlePlayerSubmitFlexibleScore}
            >
              Enviar Resultado para Confirmación
            </button>
          </div>
        )}

        {/* CONFIRMACIÓN EN 1 TOQUE DEL RIVAL */}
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

        {/* MARCADOR EN VIVO (SOLO LECTURA ESPECTADORES / MODO ÁRBITRO INTERACTIVO) */}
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

        {/* PANEL DE VALIDACIÓN PENDIENTE (DIRECTOR / ADMIN) */}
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
                      isConsolation: Boolean(match.isConsolation),
                      drawSize: categoryDrawSize,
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

        {/* CONTROLES EXCLUSIVOS DEL DIRECTOR / PROFESOR */}
        {isDirector && bothReady && (
          <div className="tt-tmd-director-box">
            <span className="tt-tmd-kicker">CONTROL DE DIRECTOR / PROFESOR</span>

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
                  <input
                    type="date"
                    className="tt-input"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                  />
                  <input
                    type="time"
                    className="tt-input"
                    value={schedTime}
                    onChange={(e) => setSchedTime(e.target.value)}
                  />
                  <input
                    type="text"
                    className="tt-input"
                    value={schedCourt}
                    onChange={(e) => setSchedCourt(e.target.value)}
                    placeholder="Cancha 1"
                  />
                </div>
                {scheduleConflictPreview && (
                  <small style={{ color: '#F59E0B', fontWeight: 800 }}>
                    ⚠ {scheduleConflictPreview}
                  </small>
                )}
                <button
                  type="button"
                  className="tt-btn tt-btn-primary tt-btn-sm"
                  onClick={handleSaveSchedule}
                >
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
                    fmtKey === 'SET_6'
                      ? 'Ej. 6-4 o 7-6(5)'
                      : fmtKey === 'PRO_8'
                      ? 'Ej. 8-5 o 8-7(4)'
                      : fmtKey === 'LONG_9'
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
   2. CREADOR DE TORNEO PRIVADO / MODO PROFESOR (HASTA 32 · SIN AUTO-INSCRIPCIÓN)
   ========================================================================== */
export function CreatePrivateRoomModal({
  isOpen = false,
  onClose,
  currentUser = null,
  isAdmin = false,
  clubs = [],
  existingPrivateCount = 0,
  existingRoomCodes = [],
  onCreateRoom,
  onNotify,
}) {
  const [name, setName] = useState('');
  const [venue, setVenue] = useState(clubs[0]?.name || 'Cancha Libre Huancayo');
  const [format, setFormat] = useState('SET_6');
  const [drawSize, setDrawSize] = useState(16);
  const [hasConsolation, setHasConsolation] = useState(false);
  const [includeCreator, setIncludeCreator] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setIsSubmitting(false);
    setIncludeCreator(false);
    setHasConsolation(false);
    if (!venue && clubs[0]?.name) setVenue(clubs[0].name);
  }, [isOpen, clubs]);

  const isCoachOrAdmin = Boolean(
    isAdmin || currentUser?.isAdmin || currentUser?.isCoach || currentUser?.role === 'COACH'
  );
  const maxAllowed = isCoachOrAdmin ? 8 : currentUser?.isVip ? 3 : 1;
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
          `Ya tienes ${existingPrivateCount}/${maxAllowed} salas activas. Finaliza o elimina una para crear otra.`,
          'warning'
        );
      }
      return;
    }
    if (name.trim().length < 3) {
      if (onNotify) onNotify('Ponle un nombre a tu torneo (mín. 3 letras).', 'warning');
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

    const effConsolation = Boolean(hasConsolation && Number(drawSize) >= 8);
    const newRoom = {
      id: `priv-${Date.now()}`,
      name: name.trim(),
      shortName: name.trim().slice(0, 26),
      clubId: 'custom',
      clubName: venue.trim() || 'Cancha Privada',
      surface: 'Torneo Interno',
      status: 'OPEN',
      dateLabel: todayPretty,
      categoryLabel: MATCH_FORMATS[format]?.shortLabel || 'Privado',
      drawSize: Number(drawSize),
      minPlayersForDraw: 3,
      entryFee: 0,
      includesBalls: false,
      includesItems: [
        'Torneo privado / interno de academia · S/ 0 · Sin impacto en ELO ni Gemas',
      ],
      hasConsolation: effConsolation,
      banner: ASSETS.torneoDoblesValle || ASSETS.torneoApertura,
      prizes: { trophy: 'Copa Privada + Story 9:16 de Campeón' },
      participantsIds: includeCreator ? [currentUser.id] : [],
      pendingPaymentIds: [],
      bracketResults: {
        _pro: {
          visibility: 'PRIVATE',
          roomMode: 'COACH_OR_PRIVATE',
          allowGuests: true,
          discipline: 'SINGLES',
          accessCode: code,
          creatorId: currentUser.id,
          creatorName: currentUser.name,
          directorId: currentUser.id,
          directorName: currentUser.name,
          organizerName: `Organiza: ${currentUser.name}`,
          modality: 'FLEXIBLE',
          matchFormat: format,
          rulesText:
            'Torneo interno / sala privada (3 a 32 participantes, con o sin cuenta en la app). Soporta Llaves o Grupos Base 4. Sin cobro ni impacto en ELO.',
          createdAt: new Date().toISOString(),
          drawLocked: false,
          playerSnapshots: includeCreator
            ? {
                [currentUser.id]: {
                  name: currentUser.name,
                  avatar: currentUser.avatar || '',
                  points: Number(currentUser.points) || 0,
                },
              }
            : {},
          categories: [
            {
              id: 'cat-main',
              label: 'Cuadro Único',
              drawSize: Number(drawSize),
              entryFee: 0,
              matchFormat: format,
              participantsIds: includeCreator ? [currentUser.id] : [],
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
      title="Crear Torneo Privado / Profesor"
      subtitle="Hasta 32 jugadores · Invitados sin app · S/ 0 · Sin ELO"
      icon={<IconBadge name="users" variant="emerald" size={38} />}
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-tmd-stack">
        {reachedCap && (
          <div className="tt-tmd-director-alert">
            <strong>Límite alcanzado ({existingPrivateCount}/{maxAllowed} activas)</strong>
            <small>
              Puedes tener hasta {maxAllowed} torneo(s) activo(s) a la vez
              {!isCoachOrAdmin && !currentUser?.isVip ? ' (VIP hasta 3 · Profesores hasta 8)' : ''}.
            </small>
          </div>
        )}

        <div className="tt-pay-field">
          <label>Nombre del torneo interno o copa</label>
          <input
            type="text"
            className="tt-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Copa Academia Sábado / Sub-14"
            maxLength={50}
            required
          />
        </div>

        <div className="tt-pay-field">
          <label>Sede o cancha</label>
          <input
            type="text"
            className="tt-input"
            value={venue}
            onChange={(e) => setVenue(e.target.value)}
            placeholder="Ej. Academia Cutipa / Los Huancas"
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
          <label>Cupo máximo (Llaves o Grupos Base 4 · desde 3 hasta 32)</label>
          <div className="tt-tmd-winner-pair is-four">
            {[4, 8, 16, 32].map((sz) => (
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

        <label className="tt-tmd-check-inline" style={{ padding: '2px' }}>
          <input
            type="checkbox"
            checked={includeCreator}
            onChange={(e) => setIncludeCreator(e.target.checked)}
          />
          <span>También voy a jugar (si no marcas, solo organizas como Profesor)</span>
        </label>

        {Number(drawSize) >= 8 && (
          <label className="tt-tmd-check-inline" style={{ padding: '2px' }}>
            <input
              type="checkbox"
              checked={hasConsolation}
              onChange={(e) => setHasConsolation(e.target.checked)}
            />
            <span>Incluir Copa de Plata (Consuelo)</span>
          </label>
        )}

        <small style={{ fontSize: '0.7rem', color: 'var(--tt-text-muted)', lineHeight: 1.4 }}>
          Se generará una clave corta (ej. <b>TT-4829</b>) para que padres y alumnos vean el cuadro
          en vivo sin necesidad de registrarse.
        </small>

        <button
          type="submit"
          disabled={reachedCap || isSubmitting}
          className="tt-btn tt-btn-primary"
          style={{ width: '100%' }}
        >
          {isSubmitting ? 'Creando torneo...' : 'Crear Torneo y Generar Clave'}
        </button>
      </form>
    </ModalPortal>
  );
}

/* ==========================================================================
   3. ASISTENTE 3 PASOS ADMIN: PUBLICAR / EDITAR / DUPLICAR CAMPEONATO OFICIAL
   + CUPO INDIVIDUAL POR CATEGORÍA + PROTECCIÓN ANTI-HUÉRFANOS + CALCULADORA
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

  // Paso 1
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

  // Paso 2
  const [entryFee, setEntryFee] = useState(50);
  const [modality, setModality] = useState('FLEXIBLE');
  const [matchFormat, setMatchFormat] = useState('LONG_9');
  const [selectedCats, setSelectedCats] = useState(['3ª', '4ª', '5ª A', '5ª B', 'Noveles', 'Damas']);
  const [catDrawSizesMap, setCatDrawSizesMap] = useState({});
  const [customCatInput, setCustomCatInput] = useState('');
  const [drawSizePerCat, setDrawSizePerCat] = useState(16);
  const [hasConsolation, setHasConsolation] = useState(false);
  const [includesBalls, setIncludesBalls] = useState(true);

  const [prizeTrophy, setPrizeTrophy] = useState('Trofeo Oficial Campeón + Medalla Finalista');
  const [prizeCash, setPrizeCash] = useState('');
  const [prizeProShop, setPrizeProShop] = useState('');
  const [gemsChamp, setGemsChamp] = useState(80);
  const [gemsFinalist, setGemsFinalist] = useState(40);

  // Calculadora privada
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

  // Paso 3
  const [directorId, setDirectorId] = useState('');
  const [paymentMode, setPaymentMode] = useState('TOTAL_TENIS');
  const [customYape, setCustomYape] = useState('');
  const [customHolder, setCustomHolder] = useState('');
  const [commissionWhatsapp, setCommissionWhatsapp] = useState('');
  const [rulesText, setRulesText] = useState(
    'Torneo descentralizado: pacta con tu rival antes de la fecha límite, informa a la comisión para separar cancha y reporta el resultado.'
  );
  const [launchGiantPopup, setLaunchGiantPopup] = useState(false);

  const editingPro = useMemo(
    () => (editingTournament ? getTournamentProConfig(editingTournament) : null),
    [editingTournament]
  );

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
      const catLabels =
        pro.categories?.length > 0
          ? pro.categories.map((c) => c.label)
          : ['3ª', '4ª', '5ª A', '5ª B', 'Noveles', 'Damas'];
      setSelectedCats(catLabels);
      const szMap = {};
      (pro.categories || []).forEach((c) => {
        szMap[c.label] = Number(c.drawSize) || Number(src.drawSize) || 16;
      });
      setCatDrawSizesMap(szMap);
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
      setCustomYape(
        pro.paymentConfig?.mode === 'ORGANIZER' ? pro.paymentConfig.yapePlin || '' : ''
      );
      setCustomHolder(
        pro.paymentConfig?.mode === 'ORGANIZER' ? pro.paymentConfig.holder || '' : ''
      );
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
      setCatDrawSizesMap({});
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
    setSelectedCats((prev) => {
      if (prev.includes(label)) {
        if (prev.length <= 1) return prev;
        // Proteger categorías que ya tienen inscritos o pagos pendientes al editar
        if (editingPro) {
          const existing = editingPro.categories.find(
            (c) => c.label.toLowerCase() === label.toLowerCase()
          );
          if (
            existing &&
            ((existing.participantsIds || []).length > 0 ||
              (existing.pendingPaymentIds || []).length > 0 ||
              existing.drawLocked)
          ) {
            triggerHaptic('warning');
            if (onNotify) {
              onNotify(
                `No puedes quitar "${label}" porque ya tiene jugadores inscritos o sorteados.`,
                'warning'
              );
            }
            return prev;
          }
        }
        return prev.filter((x) => x !== label);
      }
      return [...prev, label];
    });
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
        onNotify(
          'La fecha límite de 1ª Ronda no puede ser anterior al cierre de inscripciones.',
          'warning'
        );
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
    const prevPro = editingPro;

    const catObjs = selectedCats.map((lbl, idx) => {
      const existingCat = prevPro?.categories?.find(
        (c) => c.label.toLowerCase() === lbl.toLowerCase()
      );
      const chosenCap = Number(catDrawSizesMap[lbl]) || Number(drawSizePerCat) || 16;
      if (existingCat) {
        const hasPlayed = Object.keys(prevPro.matches || {}).some(
          (k) => k.startsWith(`${existingCat.id}__`) && prevPro.matches[k]?.status !== 'TBD'
        );
        return {
          ...existingCat,
          drawSize: existingCat.drawLocked ? existingCat.drawSize : chosenCap,
          entryFee: Math.max(0, Number(entryFee) || 0),
          matchFormat: hasPlayed ? existingCat.matchFormat : matchFormat,
        };
      }
      const firstRdKey =
        chosenCap === 32 ? 'R32' : chosenCap === 8 ? 'QF' : chosenCap === 4 ? 'SF' : 'R16';
      return {
        id: `cat-${idx + 1}-${lbl.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
        label: lbl,
        drawSize: chosenCap,
        entryFee: Math.max(0, Number(entryFee) || 0),
        matchFormat,
        participantsIds: [],
        pendingPaymentIds: [],
        waitlistIds: [],
        roundDeadlines: firstRoundDeadline ? { [firstRdKey]: firstRoundDeadline } : {},
      };
    });

    const maxDrawAcrossCats = Math.max(4, ...catObjs.map((c) => Number(c.drawSize) || 16));
    const effectiveConsolation = Boolean(hasConsolation && maxDrawAcrossCats >= 8);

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
            gems: `+${cleanGemChamp} 💎 Campeón${
              cleanGemFinal > 0 ? ` · +${cleanGemFinal} 💎 Finalista` : ''
            }`,
          }
        : {}),
    };

    const rootApproved = Array.from(new Set(catObjs.flatMap((c) => c.participantsIds || [])));
    const rootPending = Array.from(new Set(catObjs.flatMap((c) => c.pendingPaymentIds || [])));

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
      drawSize: maxDrawAcrossCats,
      minPlayersForDraw: 3,
      entryFee: Math.max(0, Number(entryFee) || 0),
      includesBalls,
      includesItems: [
        includesBalls ? 'Pelotas presurizadas incluidas' : 'Pelotas por acuerdo en cancha',
        `Formato: ${MATCH_FORMATS[matchFormat]?.label}`,
        modality === 'FLEXIBLE'
          ? 'Modalidad descentralizada (pactas tu horario antes del cierre de ronda)'
          : 'Programación presencial oficial en sede',
        ...(effectiveConsolation ? ['Mínimo 2 partidos garantizados (Copa de Plata · Consuelo)'] : []),
      ],
      hasConsolation: effectiveConsolation,
      banner: bannerUrl || ASSETS.torneoApertura,
      bannerUrl: bannerUrl || ASSETS.torneoApertura,
      prizes: prizesObj,
      participantsIds: editingTournament ? rootApproved : [],
      pendingPaymentIds: editingTournament ? rootPending : [],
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
        step === 1
          ? 'Datos y Afiche'
          : step === 2
          ? 'Categorías, Premios y Costos'
          : 'Cobro y Director'
      }`}
      icon={<IconBadge name="trophy" variant="gold" size={38} />}
      isWide
      isTopLayer
    >
      <form onSubmit={handleSubmit} className="tt-tmd-stack">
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

        {/* PASO 1 */}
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
                <select
                  className="tt-pay-select"
                  value={clubId}
                  onChange={(e) => setClubId(e.target.value)}
                >
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="tt-pay-field">
                <label>Superficie</label>
                <select
                  className="tt-pay-select"
                  value={surface}
                  onChange={(e) => setSurface(e.target.value)}
                >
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

            <div className="tt-banner-preview-box">
              <SmartImage
                src={bannerUrl}
                fallbackSrc={ASSETS.torneoApertura}
                alt="Vista previa afiche"
                style={{ width: 92, height: 62, borderRadius: 11, objectFit: 'cover', flexShrink: 0 }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleUploadBanner}
                />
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

        {/* PASO 2 */}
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
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  onClick={handleAddCustomCategory}
                >
                  + Añadir
                </button>
              </div>
            </div>

            <div className="tt-tmd-grid-3">
              <div className="tt-pay-field">
                <label>Cupo base</label>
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
                <select
                  className="tt-pay-select"
                  value={matchFormat}
                  onChange={(e) => setMatchFormat(e.target.value)}
                >
                  {Object.values(MATCH_FORMATS).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Cupos individuales por categoría (ej. 32 en 5ª A y 8 en Damas) */}
            {selectedCats.length > 1 && (
              <div className="tt-pay-field">
                <label>Cupo por categoría (opcional: ajusta si alguna tiene distinto tamaño)</label>
                <div className="tt-cat-cap-grid">
                  {selectedCats.map((lbl) => (
                    <div key={lbl} className="tt-cat-cap-row">
                      <span>{lbl}</span>
                      <select
                        value={Number(catDrawSizesMap[lbl]) || Number(drawSizePerCat) || 16}
                        onChange={(e) =>
                          setCatDrawSizesMap((prev) => ({
                            ...prev,
                            [lbl]: Number(e.target.value),
                          }))
                        }
                      >
                        <option value={4}>4 cupos</option>
                        <option value={8}>8 cupos</option>
                        <option value={16}>16 cupos</option>
                        <option value={32}>32 cupos</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              <label className="tt-tmd-check-inline">
                <input
                  type="checkbox"
                  checked={includesBalls}
                  onChange={(e) => setIncludesBalls(e.target.checked)}
                />
                <span>Incluye pelotas</span>
              </label>
              <label className="tt-tmd-check-inline">
                <input
                  type="checkbox"
                  checked={hasConsolation}
                  onChange={(e) => setHasConsolation(e.target.checked)}
                />
                <span>Incluir Copa de Plata (Consuelo · cuadros ≥ 8)</span>
              </label>
            </div>

            {/* CALCULADORA PRIVADA DE COSTOS Y BOLSA EN EFECTIVO */}
            <div className="tt-tmd-director-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="tt-tmd-kicker">
                  CALCULADORA DE COSTOS Y BOLSA EN EFECTIVO (PRIVADA)
                </span>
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
                      <input
                        type="number"
                        min={3}
                        max={32}
                        className="tt-input"
                        value={calcExpectedPlayers}
                        onChange={(e) => setCalcExpectedPlayers(Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="tt-pay-field">
                      <label>Aporte Sponsor (S/)</label>
                      <input
                        type="number"
                        min={0}
                        className="tt-input"
                        value={calcSponsorCash}
                        onChange={(e) => setCalcSponsorCash(Number(e.target.value) || 0)}
                      />
                    </div>
                  </div>

                  <div className="tt-tmd-grid-2">
                    <div className="tt-pay-field">
                      <label>
                        Costo Canchas (
                        {calcCourtMode === 'FIXED'
                          ? 'Fijo S/'
                          : `S/ × ${finPlan.estMatches} partidos`}
                        )
                      </label>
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
                      <select
                        className="tt-pay-select"
                        value={calcCourtMode}
                        onChange={(e) => setCalcCourtMode(e.target.value)}
                      >
                        <option value="FIXED">Monto fijo total</option>
                        <option value="PER_MATCH">Por partido jugado</option>
                      </select>
                    </div>
                  </div>

                  <div className="tt-tmd-grid-3">
                    <div className="tt-pay-field">
                      <label>Pelotas (S/)</label>
                      <input
                        type="number"
                        min={0}
                        className="tt-input"
                        value={calcBallsCost}
                        onChange={(e) => setCalcBallsCost(Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="tt-pay-field">
                      <label>Luz noche (S/)</label>
                      <input
                        type="number"
                        min={0}
                        className="tt-input"
                        value={calcLightsCost}
                        onChange={(e) => setCalcLightsCost(Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="tt-pay-field">
                      <label>Trofeos/Otros</label>
                      <input
                        type="number"
                        min={0}
                        className="tt-input"
                        value={calcTrophiesCost}
                        onChange={(e) => setCalcTrophiesCost(Number(e.target.value) || 0)}
                      />
                    </div>
                  </div>

                  <div className="tt-tmd-grid-2">
                    <div className="tt-pay-field">
                      <label>Margen Organizador (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={70}
                        className="tt-input"
                        value={calcMarginPct}
                        onChange={(e) => setCalcMarginPct(Number(e.target.value) || 0)}
                      />
                    </div>
                    <div className="tt-pay-field">
                      <label>Reparto de bolsa</label>
                      <select
                        className="tt-pay-select"
                        value={calcSplitMode}
                        onChange={(e) => setCalcSplitMode(e.target.value)}
                      >
                        <option value="70_30">70% Campeón / 30% Finalista</option>
                        <option value="60_25_15">60% / 25% / 15% Semis</option>
                      </select>
                    </div>
                  </div>

                  <div className={`tt-calc-result-box ${finPlan.isProfitable ? 'is-ok' : 'is-loss'}`}>
                    <div>
                      <small>
                        Ingresos: S/ {finPlan.grossIncome} · Costos: S/ {finPlan.totalCosts} · Margen:
                        S/ {finPlan.organizerReserve}
                      </small>
                      {finPlan.isProfitable ? (
                        <strong>
                          Bolsa neta: S/ {finPlan.prizePool} → 🏆 S/ {finPlan.champCash} Campeón
                          {finPlan.finalistCash > 0 ? ` · S/ ${finPlan.finalistCash} Finalista` : ''}
                        </strong>
                      ) : (
                        <strong>
                          ⚠ Déficit de S/ {finPlan.deficit} · Necesitas mínimo{' '}
                          {finPlan.breakEvenPlayers} inscritos para empatar
                        </strong>
                      )}
                    </div>
                    <div className="tt-tmd-winner-pair" style={{ marginTop: 6 }}>
                      <button
                        type="button"
                        className={calcPrizeStyle === 'SCALABLE' ? 'is-on' : ''}
                        onClick={() => setCalcPrizeStyle('SCALABLE')}
                      >
                        Escalable ("Hasta S/…")
                      </button>
                      <button
                        type="button"
                        className={calcPrizeStyle === 'GUARANTEED' ? 'is-on' : ''}
                        onClick={() => setCalcPrizeStyle('GUARANTEED')}
                      >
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

            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Trofeo / Medallas</label>
                <input
                  type="text"
                  className="tt-input"
                  value={prizeTrophy}
                  onChange={(e) => setPrizeTrophy(e.target.value)}
                  placeholder="Ej. Copa Oficial + Medalla"
                />
              </div>
              <div className="tt-pay-field">
                <label>Premio en Efectivo (opcional)</label>
                <input
                  type="text"
                  className="tt-input"
                  value={prizeCash}
                  onChange={(e) => setPrizeCash(e.target.value)}
                  placeholder="Ej. Hasta S/ 350 Campeón · S/ 150 Finalista"
                />
              </div>
            </div>

            <div className="tt-pay-field">
              <label>Premio Pro Shop / Auspiciadores (opcional)</label>
              <input
                type="text"
                className="tt-input"
                value={prizeProShop}
                onChange={(e) => setPrizeProShop(e.target.value)}
                placeholder="Ej. 2 Tarros Pro + Encordado"
              />
            </div>

            <div className="tt-tmd-grid-2">
              <div className="tt-pay-field">
                <label>Bono Gemas Campeón (💎)</label>
                <input
                  type="number"
                  min={0}
                  max={500}
                  className="tt-input"
                  value={gemsChamp}
                  onChange={(e) => setGemsChamp(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div className="tt-pay-field">
                <label>Bono Gemas Finalista (💎)</label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  className="tt-input"
                  value={gemsFinalist}
                  onChange={(e) => setGemsFinalist(Math.max(0, Number(e.target.value) || 0))}
                />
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
              <button
                type="button"
                className="tt-btn tt-btn-primary"
                style={{ flex: 1 }}
                onClick={() => setStep(3)}
              >
                Siguiente: Cobro y Publicar →
              </button>
            </div>
          </div>
        )}

        {/* PASO 3 */}
        {step === 3 && (
          <div className="tt-tmd-stack">
            <div className="tt-pay-field">
              <label>Modalidad de programación</label>
              <select
                className="tt-pay-select"
                value={modality}
                onChange={(e) => setModality(e.target.value)}
              >
                <option value="FLEXIBLE">
                  Descentralizado (Flexible · jugadores pactan y reportan)
                </option>
                <option value="PRESENCIAL">Presencial (Orden de Juego fija en sede)</option>
              </select>
            </div>

            <div className="tt-tmd-director-box">
              <span className="tt-tmd-kicker">CONTROL COMERCIAL Y DIRECTOR DE TORNEO</span>
              <div className="tt-pay-field">
                <label>Asignar Director de Torneo (gestiona llaves y árbitros)</label>
                <select
                  className="tt-pay-select"
                  value={directorId}
                  onChange={(e) => setDirectorId(e.target.value)}
                >
                  <option value="">— Solo yo (Admin Global) —</option>
                  {players
                    .filter((pl) => !pl.isTutorOnly)
                    .map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                </select>
              </div>

              {Number(entryFee) > 0 && (
                <>
                  <div className="tt-tmd-winner-pair">
                    <button
                      type="button"
                      className={paymentMode === 'TOTAL_TENIS' ? 'is-on' : ''}
                      onClick={() => setPaymentMode('TOTAL_TENIS')}
                    >
                      Cobro vía Yape TOTAL TENIS
                    </button>
                    <button
                      type="button"
                      className={paymentMode === 'ORGANIZER' ? 'is-on' : ''}
                      onClick={() => setPaymentMode('ORGANIZER')}
                    >
                      Cobro directo del Club
                    </button>
                  </div>

                  {paymentMode === 'ORGANIZER' && (
                    <div className="tt-tmd-grid-2">
                      <input
                        type="text"
                        className="tt-input"
                        value={customYape}
                        onChange={(e) => setCustomYape(e.target.value)}
                        placeholder="Yape / Plin del Club *"
                      />
                      <input
                        type="text"
                        className="tt-input"
                        value={customHolder}
                        onChange={(e) => setCustomHolder(e.target.value)}
                        placeholder="Titular de la cuenta"
                      />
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
              <textarea
                className="tt-input"
                rows={2}
                value={rulesText}
                onChange={(e) => setRulesText(e.target.value)}
              />
            </div>

            {!editingTournament && (
              <label className="tt-tmd-check-inline">
                <input
                  type="checkbox"
                  checked={launchGiantPopup}
                  onChange={(e) => setLaunchGiantPopup(e.target.checked)}
                />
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
   4. SOLICITUD DE TORNEO OFICIAL PARA CLUBES Y ACADEMIAS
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
    window.open(
      buildWhatsappLink(APP_CONFIG.supportWhatsApp, lines),
      '_blank',
      'noopener,noreferrer'
    );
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
        <input
          type="text"
          className="tt-input"
          value={clubName}
          onChange={(e) => setClubName(e.target.value)}
          placeholder="Nombre del Club o Sede"
          required
        />
        <input
          type="text"
          className="tt-input"
          value={dateEst}
          onChange={(e) => setDateEst(e.target.value)}
          placeholder="Fecha estimada (ej. 12 – 20 Dic)"
          required
        />
        <input
          type="text"
          className="tt-input"
          value={cats}
          onChange={(e) => setCats(e.target.value)}
          placeholder="Categorías"
        />
        <input
          type="text"
          className="tt-input"
          value={fee}
          onChange={(e) => setFee(e.target.value)}
          placeholder="Cuota aproximada S/"
        />
        <button type="submit" className="tt-btn tt-btn-primary" style={{ width: '100%' }}>
          <TTIcon name="whatsapp" size={17} /> Coordinar Publicación con TOTAL TENIS
        </button>
      </form>
    </ModalPortal>
  );
}
