import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from '../AppIcons';
import { getCategoryByPoints } from '../../data/playersAndClubsData';
import {
  computeDaysLeftInfo,
  formatTournamentLiveScore,
  isGuestParticipantId,
} from '../../utils/tournamentEngine';

/* ==========================================================================
   1. TARJETA DE PARTIDO (LLAVES, GRUPOS Y COPA DE PLATA)
   ========================================================================== */
export function BracketMatchCard({
  match,
  animIndex = 0,
  isAdmin = false,
  onSelectAdminWinner,
  onOpenMatchDetail,
}) {
  if (!match) return null;
  const dlInfo = computeDaysLeftInfo(match.deadlineIso);
  const liveStr =
    match.status === 'IN_PLAY' && match.liveScore ? formatTournamentLiveScore(match.liveScore) : '';
  const srv = match.status === 'IN_PLAY' ? match.liveScore?.serverSide : null;

  const renderSlot = (player, side) => {
    const isBye = Boolean(player?.isBye);
    const realPlayer = isBye ? null : player;
    const isWinner = match.winnerSide === side && Boolean(realPlayer);
    const isLoser = Boolean(match.winnerSide) && match.winnerSide !== side && Boolean(realPlayer);
    const fallbackLabel = side === 'A' ? match.fallbackSourceA : match.fallbackSourceB;

    return (
      <div
        className={`tt-bm-slot ${isWinner ? 'is-winner' : ''} ${isLoser ? 'is-loser' : ''} ${
          isBye ? 'is-bye-slot' : ''
        }`}
        onClick={() => {
          if (onOpenMatchDetail && match.status !== 'BYE') {
            triggerHaptic('light');
            onOpenMatchDetail(match);
          }
        }}
      >
        <div className="tt-bm-player-left">
          {realPlayer ? (
            <SmartImage
              src={realPlayer.avatar}
              alt={realPlayer.name}
              initials={realPlayer.name}
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                objectFit: 'cover',
                objectPosition: 'center top',
                border: isWinner ? '2px solid #00DC7D' : '1.5px solid rgba(250, 249, 245, 0.25)',
                flexShrink: 0,
              }}
            />
          ) : (
            <span className="tt-bm-tbd-avatar">{isBye ? '—' : '?'}</span>
          )}
          <div style={{ minWidth: 0 }}>
            <strong className="tt-bm-name">
              {srv === side ? '🎾 ' : ''}
              {isBye
                ? 'BYE (Pase directo)'
                : realPlayer
                ? `${realPlayer._seed ? `[${realPlayer._seed}] ` : ''}${realPlayer.name}`
                : fallbackLabel || 'Por definir'}
            </strong>
            {realPlayer && (
              <small className="tt-bm-sub">
                {realPlayer.isGuest
                  ? 'Invitado · Sin registro'
                  : `${getCategoryByPoints(realPlayer.points).name} · ${Number(
                      realPlayer.points || 0
                    ).toLocaleString('es-PE')} pts`}
              </small>
            )}
          </div>
        </div>

        <div className="tt-bm-right">
          {isWinner && <span className="tt-bm-win-arrow">◀</span>}
          {isAdmin &&
            !onOpenMatchDetail &&
            match.playerA &&
            match.playerB &&
            !match.playerA.isBye &&
            !match.playerB.isBye &&
            !match.winner && (
              <button
                type="button"
                className="tt-bm-admin-pick"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerHaptic('success');
                  if (onSelectAdminWinner) onSelectAdminWinner(match.id, side);
                }}
              >
                Ganó
              </button>
            )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`tt-bm-card ${match.winner ? 'is-done' : ''} ${
        match.status === 'IN_PLAY' ? 'is-live-card' : ''
      } ${match.status === 'PENDING_VALIDATION' ? 'is-pending-val' : ''}`}
      style={{ '--tn-delay': `${Math.min(animIndex, 7) * 40}ms` }}
      onClick={() => {
        if (onOpenMatchDetail && match.status !== 'BYE') {
          triggerHaptic('light');
          onOpenMatchDetail(match);
        }
      }}
    >
      <div className="tt-bm-head">
        <span>
          {match.id} · {match.court}
          {match.judgeName ? ` · Árb. ${match.judgeName.split(' ')[0]}` : ''}
        </span>
        <span className={`tt-bm-state ${String(match.status || 'TBD').toLowerCase()}`}>
          {match.rainPaused
            ? '🌧 Pausa lluvia'
            : match.status === 'IN_PLAY'
            ? `● EN VIVO ${liveStr}`
            : match.status === 'PENDING_VALIDATION'
            ? `⏳ Validar (${match.proposedScore || ''})`
            : match.score === 'BYE'
            ? 'Pase directo'
            : match.score ||
              (dlInfo ? dlInfo.label : match.status === 'SCHEDULED' ? 'Programado' : 'Por definir')}
        </span>
      </div>
      {renderSlot(match.playerA, 'A')}
      <div className="tt-bm-divider" />
      {renderSlot(match.playerB, 'B')}
      {onOpenMatchDetail &&
        match.playerA &&
        match.playerB &&
        !match.playerA.isBye &&
        !match.playerB.isBye && (
          <div className="tt-bm-pro-foot">
            <span>
              {match.scheduledDate || match.scheduledTime
                ? `📅 ${match.scheduledDate || ''} ${match.scheduledTime || ''}`.trim()
                : dlInfo && match.status === 'SCHEDULED'
                ? `Límite: ${dlInfo.pretty}`
                : 'Toca para ver detalles / marcador'}
            </span>
            <b>Abrir ›</b>
          </div>
        )}
    </div>
  );
}

/* ==========================================================================
   2. ÁRBOL PANORÁMICO HORIZONTAL (4 / 8 / 16 / 32 + SALTO RÁPIDO + CONSUELO)
   ========================================================================== */
export function PanoramicBracketTree({
  roundsOrder = [],
  onSelectMatch,
  highlightPlayerId = null,
}) {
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

  if (!Array.isArray(roundsOrder) || roundsOrder.length === 0) return null;

  return (
    <div className="tt-ptree-wrap">
      {roundsOrder.length > 2 && (
        <div className="tt-ptree-jump-bar" role="navigation" aria-label="Saltar a ronda">
          {roundsOrder.map((rd) => (
            <button
              key={rd.key}
              type="button"
              className={`tt-ptree-jump-chip ${focusedRoundKey === rd.key ? 'is-on' : ''} ${
                rd.key === 'FINAL' || rd.key === 'CONS_FINAL' || rd.key === 'PLATA_FINAL'
                  ? 'is-final'
                  : ''
              }`}
              onClick={() => jumpToRound(rd.key)}
            >
              {rd.short}
            </button>
          ))}
        </div>
      )}

      <div
        ref={scrollRef}
        className="tt-ptree-scroll"
        role="region"
        aria-label="Árbol completo de llaves"
      >
        <div className={`tt-ptree-board ${roundsOrder.length >= 5 ? 'is-r32' : ''}`}>
          {roundsOrder.map((rd, colIdx) => (
            <div
              key={rd.key}
              ref={(el) => {
                if (el) colRefs.current[rd.key] = el;
              }}
              className="tt-ptree-col"
            >
              <div
                className={`tt-ptree-col-head ${
                  rd.key === 'FINAL' || rd.key === 'CONS_FINAL' || rd.key === 'PLATA_FINAL'
                    ? 'is-final'
                    : ''
                }`}
              >
                <span>{rd.label}</span>
              </div>
              <div
                className={`tt-ptree-col-body ${roundsOrder.length >= 5 ? 'is-top-align' : ''}`}
              >
                {(rd.matches || []).map((m) => {
                  const dl = computeDaysLeftInfo(m.deadlineIso);
                  const liveTxt =
                    m.status === 'IN_PLAY' && m.liveScore
                      ? formatTournamentLiveScore(m.liveScore)
                      : null;
                  const isInteractive =
                    m.status !== 'BYE' && !(m.status === 'TBD' && !m.playerA && !m.playerB);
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
                      className={`tt-ptree-match is-${String(m.status || 'TBD').toLowerCase()} ${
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
   3. ROUND ROBIN BASE 4: TABLAS OFICIALES ITF + CALENDARIO POR FECHAS
   ========================================================================== */
export function GroupStageTablesAndMatches({
  groupTables = [],
  playoffMode = 'SF_4',
  searchQuery = '',
  isDirector = false,
  onSelectMatch,
}) {
  const [selectedGroupId, setSelectedGroupId] = useState('ALL');

  useEffect(() => {
    setSelectedGroupId('ALL');
  }, [groupTables.length, groupTables[0]?.id]);

  if (!Array.isArray(groupTables) || groupTables.length === 0) return null;

  const cleanQ = String(searchQuery || '').trim().toLowerCase();
  const visibleGroups =
    selectedGroupId === 'ALL'
      ? groupTables
      : groupTables.filter((g) => g.id === selectedGroupId);

  const qualifiersPerGroup =
    playoffMode === 'DIRECT_TABLE'
      ? 1
      : playoffMode === 'FINAL_2' && groupTables.length >= 2
      ? 1
      : playoffMode === 'SF_4' && groupTables.length === 4
      ? 1
      : 2;

  return (
    <div className="tt-group-tables-stack">
      {groupTables.length > 1 && (
        <div className="tt-rounds-pills" role="tablist" aria-label="Filtrar grupos">
          <button
            type="button"
            className={`tt-round-pill ${selectedGroupId === 'ALL' ? 'is-active' : ''}`}
            onClick={() => {
              triggerHaptic('light');
              setSelectedGroupId('ALL');
            }}
          >
            Todos ({groupTables.length})
          </button>
          {groupTables.map((gt) => (
            <button
              key={gt.id}
              type="button"
              className={`tt-round-pill ${selectedGroupId === gt.id ? 'is-active' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setSelectedGroupId(gt.id);
              }}
            >
              {gt.label} {gt.completed ? '✓' : ''}
            </button>
          ))}
        </div>
      )}

      {visibleGroups.map((gt) => {
        const filteredRounds = (gt.scheduleRounds || [])
          .map((rd) => ({
            ...rd,
            matches: cleanQ
              ? rd.matches.filter((m) =>
                  `${m.playerA?.name || ''} ${m.playerB?.name || ''}`
                    .toLowerCase()
                    .includes(cleanQ)
                )
              : rd.matches,
          }))
          .filter((rd) => !cleanQ || rd.matches.length > 0);

        return (
          <div key={gt.id} className="tt-group-table-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong>
                {gt.label} · Tabla ITF ({gt.standings.length} jugadores)
              </strong>
              <small style={{ fontSize: '0.66rem', color: 'var(--tt-text-muted)' }}>
                {gt.completed ? '✓ Grupo cerrado' : 'Desempate: Pts → H2H → Sets → Games'}
              </small>
            </div>

            <div className="tt-itf-table-wrap">
              <table className="tt-itf-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Jugador</th>
                    <th className="is-num">PJ</th>
                    <th className="is-num">G-P</th>
                    <th className="is-num">Sets</th>
                    <th className="is-num">Games</th>
                    <th className="is-num">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {gt.standings.map((st, sIdx) => {
                    const fmtSigned = (v) => (v > 0 ? `+${v}` : String(v));
                    return (
                      <tr
                        key={st.player.id}
                        className={sIdx < qualifiersPerGroup ? 'is-qual' : ''}
                      >
                        <td><b>{sIdx + 1}</b></td>
                        <td>
                          <b>
                            {st.player._seed ? `[${st.player._seed}] ` : ''}
                            {st.player.name}
                          </b>
                          {st.player.isGuest && <span className="tt-guest-mini-pill">Inv.</span>}
                        </td>
                        <td className="is-num">{st.played}</td>
                        <td className="is-num">{st.wins}-{st.losses}</td>
                        <td className="is-num">{fmtSigned(st.setsDiff)}</td>
                        <td className="is-num">{fmtSigned(st.gamesDiff)}</td>
                        <td className="is-pts">{st.pts}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Calendario organizado por Fechas (Circle Method) */}
            {filteredRounds.map((rd) => (
              <div key={`${gt.id}-rd-${rd.roundNum}`} className="tt-matchday-group">
                <div className="tt-matchday-head">
                  <span>{gt.label} · Fecha {rd.roundNum}</span>
                  {rd.restingPlayer && (
                    <span className="tt-matchday-rest">
                      Descansa: {rd.restingPlayer.name.split(' ')[0]}
                    </span>
                  )}
                </div>
                <div className="tt-bracket-matches-grid">
                  {rd.matches.map((m, mIdx) => (
                    <BracketMatchCard
                      key={m.compositeKey}
                      match={m}
                      animIndex={mIdx}
                      isAdmin={isDirector}
                      onOpenMatchDetail={onSelectMatch}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/* ==========================================================================
   4. HOJA IMPRIMIBLE / WHATSAPP COMPATIBLE CON IPHONE SAFARI Y PWA
   ========================================================================== */
export function TournamentPrintableSheetModal({
  isOpen = false,
  tournament = null,
  categoryLabel = '',
  bracket = null,
  onClose,
  onNotify,
}) {
  if (!isOpen || !tournament || !bracket) return null;

  const buildWhatsappSummary = () => {
    const lines = [
      `🏆 *${tournament.name}*`,
      `📍 ${tournament.clubName} · ${categoryLabel}`,
      '',
    ];
    if (bracket.stageMode === 'GROUP_STAGE' && bracket.groupTables?.length > 0) {
      bracket.groupTables.forEach((gt) => {
        lines.push(`*${gt.label}*`);
        gt.standings.forEach((st, i) => {
          lines.push(`  ${i + 1}. ${st.player.name} (${st.wins}G-${st.losses}P · ${st.pts} pts)`);
        });
        lines.push('');
      });
    }
    const roundsToPrint =
      bracket.stageMode === 'GROUP_STAGE' ? bracket.playoffRounds || [] : bracket.roundsOrder || [];
    roundsToPrint.forEach((rd) => {
      lines.push(`*${rd.label}*`);
      rd.matches.forEach((m) => {
        const a = m.playerA?.isBye ? 'BYE' : m.playerA?.name || m.fallbackSourceA || 'Por definir';
        const b = m.playerB?.isBye ? 'BYE' : m.playerB?.name || m.fallbackSourceB || 'Por definir';
        const sc = m.score ? ` → *${m.score}*` : '';
        lines.push(`• ${m.id}: ${a} vs ${b}${sc}`);
      });
      lines.push('');
    });
    return lines.join('\n').trim();
  };

  const handleCopyForWhatsapp = async () => {
    const txt = buildWhatsappSummary();
    try {
      await navigator.clipboard.writeText(txt);
      triggerHaptic('success');
      if (onNotify) onNotify('Cuadro copiado en formato limpio para pegar en WhatsApp.', 'success');
    } catch {
      if (onNotify) onNotify('Selecciona el texto y cópialo manualmente.', 'info');
    }
  };

  const handlePrintNow = () => {
    triggerHaptic('light');
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const textSummary = buildWhatsappSummary();

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title="Exportar / Imprimir Cuadro"
      subtitle={`${tournament.name} · ${categoryLabel}`}
      icon={<IconBadge name="trophy" variant="gold" size={38} />}
      isWide
      isTopLayer
    >
      <div className="tt-tmd-stack">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="tt-btn tt-btn-primary tt-btn-sm"
            style={{ flex: 1 }}
            onClick={handleCopyForWhatsapp}
          >
            <TTIcon name="whatsapp" size={16} /> Copiar Cuadro para WhatsApp
          </button>
          <button
            type="button"
            className="tt-btn tt-btn-secondary tt-btn-sm"
            onClick={handlePrintNow}
          >
            🖨 Imprimir / PDF
          </button>
        </div>

        <pre
          style={{
            margin: 0,
            padding: 12,
            borderRadius: 14,
            background: 'var(--tt-surface-2)',
            border: '1px solid var(--tt-border)',
            fontSize: '0.74rem',
            lineHeight: 1.48,
            whiteSpace: 'pre-wrap',
            maxHeight: '50vh',
            overflowY: 'auto',
            fontFamily: 'inherit',
          }}
        >
          {textSummary}
        </pre>
      </div>
    </ModalPortal>
  );
}

/* ==========================================================================
   5. CEREMONIA PROFESIONAL DE SORTEO ANIMADO (BOMBO ATP + CASCADA)
   Soporta Llaves 4 / 8 / 16 / 32 y Grupos Base 4 (3 a 32 jugadores)
   ========================================================================== */
export function TournamentDrawCeremonyModal({
  isOpen = false,
  tournamentName = '',
  categoryLabel = '',
  drawResult = null,
  playersMap = {},
  snapshots = {},
  onReshuffle,
  onConfirmPublish,
  onClose,
}) {
  const [phase, setPhase] = useState('SPINNING'); // 'SEEDS' | 'SPINNING' | 'REVEALING' | 'DONE'
  const [drumText, setDrumText] = useState('Preparando bombo...');
  const [revealedCount, setRevealedCount] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [spinSeedKey, setSpinSeedKey] = useState(0);

  const resolveLabel = (pid) => {
    if (!pid) return 'Por definir';
    if (pid === '__BYE__') return 'BYE · Pase directo';
    const pl = playersMap?.[pid] || snapshots?.[pid];
    return pl?.name || 'Participante';
  };

  const isGuestId = (pid) => {
    if (!pid || pid === '__BYE__') return false;
    if (playersMap?.[pid]) return false;
    return Boolean(snapshots?.[pid]?.isGuest || isGuestParticipantId(pid));
  };

  const participantNamesPool = useMemo(() => {
    if (!drawResult) return [];
    const ids = Array.isArray(drawResult.slots)
      ? drawResult.slots.filter((id) => id && id !== '__BYE__')
      : [];
    return ids.map((id) => resolveLabel(id));
  }, [drawResult, playersMap, snapshots]);

  const seedEntries = useMemo(() => {
    const sm = drawResult?.seedMap || {};
    return Object.entries(sm)
      .map(([pid, num]) => ({ pid, num: Number(num), name: resolveLabel(pid) }))
      .sort((a, b) => a.num - b.num);
  }, [drawResult, playersMap, snapshots]);

  const pairsList = useMemo(() => {
    if (!drawResult) return [];
    if (drawResult.stageMode === 'GROUP_STAGE') {
      return (drawResult.groups || []).map((g, idx) => ({
        key: g.id || `G-${idx}`,
        isGroup: true,
        label: g.label || `Grupo ${idx + 1}`,
        members: (g.playerIds || []).map((pid) => ({
          pid,
          name: resolveLabel(pid),
          seed: drawResult.seedMap?.[pid] || null,
          isGuest: isGuestId(pid),
        })),
      }));
    }
    const slots = drawResult.slots || [];
    const count = Math.floor(slots.length / 2);
    return Array.from({ length: count }, (_, idx) => {
      const aId = slots[idx * 2];
      const bId = slots[idx * 2 + 1];
      return {
        key: `M-${idx + 1}`,
        isGroup: false,
        matchNum: idx + 1,
        aId,
        bId,
        aName: resolveLabel(aId),
        bName: resolveLabel(bId),
        aSeed: drawResult.seedMap?.[aId] || null,
        bSeed: drawResult.seedMap?.[bId] || null,
        aGuest: isGuestId(aId),
        bGuest: isGuestId(bId),
        isByeMatch: aId === '__BYE__' || bId === '__BYE__',
      };
    });
  }, [drawResult, playersMap, snapshots]);

  useEffect(() => {
    if (!isOpen || !drawResult) return undefined;
    const isLite =
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-tier') === 'lite';

    if (isLite) {
      setPhase('DONE');
      setRevealedCount(pairsList.length);
      setProgressPct(100);
      return undefined;
    }

    const timers = [];
    const intervals = [];
    const hasSeeds = seedEntries.length > 0;
    const totalItems = Math.max(1, pairsList.length);

    setRevealedCount(0);
    setProgressPct(hasSeeds ? 14 : 20);
    setPhase(hasSeeds ? 'SEEDS' : 'SPINNING');

    const startSpinDelay = hasSeeds ? 1050 : 0;
    const spinDuration = 1750;

    const spinStarter = window.setTimeout(() => {
      setPhase('SPINNING');
      let tick = 0;
      const pool = participantNamesPool.length > 0 ? participantNamesPool : ['Sorteando...'];
      const spinIv = window.setInterval(() => {
        tick += 1;
        setDrumText(pool[tick % pool.length]);
        setProgressPct(Math.min(68, 22 + Math.round((tick / 18) * 46)));
        if (tick % 4 === 0) triggerHaptic('light');
      }, 90);
      intervals.push(spinIv);

      const revealStarter = window.setTimeout(() => {
        window.clearInterval(spinIv);
        setPhase('REVEALING');
        const stepMs = Math.max(85, Math.min(180, Math.floor(1450 / totalItems)));
        let shown = 0;
        const revIv = window.setInterval(() => {
          shown += 1;
          setRevealedCount(shown);
          setProgressPct(Math.min(100, 68 + Math.round((shown / totalItems) * 32)));
          if (shown <= 4 || shown === totalItems) triggerHaptic('light');
          if (shown >= totalItems) {
            window.clearInterval(revIv);
            setPhase('DONE');
            setProgressPct(100);
            triggerHaptic('success');
          }
        }, stepMs);
        intervals.push(revIv);
      }, spinDuration);
      timers.push(revealStarter);
    }, startSpinDelay);
    timers.push(spinStarter);

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      intervals.forEach((iv) => window.clearInterval(iv));
    };
  }, [isOpen, drawResult?.seededAt, spinSeedKey]);

  const handleSkipAnimation = () => {
    triggerHaptic('light');
    setPhase('DONE');
    setRevealedCount(pairsList.length);
    setProgressPct(100);
  };

  const handleReshuffleClick = () => {
    triggerHaptic('medium');
    setSpinSeedKey((k) => k + 1);
    if (onReshuffle) onReshuffle();
  };

  if (!drawResult) return null;

  const totalPlayers = participantNamesPool.length;
  const isGroupStage = drawResult.stageMode === 'GROUP_STAGE';
  const methodLabel =
    drawResult.method === 'PURE_RANDOM' || seedEntries.length === 0
      ? 'Azar Puro (sin cabezas de serie)'
      : `Cabezas de serie (${seedEntries.length}) + Azar`;

  return (
    <ModalPortal
      isOpen={Boolean(isOpen && drawResult)}
      onClose={onClose}
      title="Ceremonia de Sorteo"
      subtitle={`${tournamentName} · ${categoryLabel}`}
      icon={<IconBadge name="trophy" variant="gold" size={38} />}
      isWide
      isTopLayer
    >
      <div className="tt-draw-ceremony">
        <div className="tt-dc-stage-card">
          <div className="tt-dc-stage-top">
            <span className="tt-dc-badge">
              {phase === 'DONE'
                ? '✓ SORTEO LISTO'
                : phase === 'SEEDS'
                ? '★ FIJANDO CABEZAS DE SERIE'
                : phase === 'REVEALING'
                ? '⚡ REVELANDO CRUCES'
                : '🎲 BOMBO EN VIVO'}
            </span>
            {phase !== 'DONE' && (
              <button type="button" className="tt-dc-skip-btn" onClick={handleSkipAnimation}>
                Saltar animación ›
              </button>
            )}
          </div>

          <div className="tt-dc-drum-window">
            {phase === 'SEEDS' ? (
              <div className="tt-dc-seeds-showcase">
                <small>POSICIONES PROTEGIDAS DE SEMBRADOS</small>
                <div className="tt-dc-seeds-pills">
                  {seedEntries.map((s) => (
                    <span key={s.pid} className="tt-dc-seed-pill">
                      ★ #{s.num} {s.name}
                    </span>
                  ))}
                </div>
              </div>
            ) : phase === 'SPINNING' ? (
              <div className="tt-dc-spinner-box">
                <span className="tt-dc-ball-orb" aria-hidden="true">🎾</span>
                <strong className="tt-dc-drum-name">{drumText}</strong>
                <small>Mezclando {totalPlayers} participantes · {methodLabel}</small>
              </div>
            ) : (
              <div className="tt-dc-done-banner">
                <strong>
                  {phase === 'DONE'
                    ? isGroupStage
                      ? `¡${pairsList.length} ${pairsList.length === 1 ? 'Grupo sorteado' : 'Grupos sorteados'}! (${totalPlayers} jugadores)`
                      : `¡Cuadro de ${drawResult.drawSize} sorteado!`
                    : `Armando ${isGroupStage ? 'grupos' : 'llaves'}... (${revealedCount}/${pairsList.length})`}
                </strong>
                <small>
                  {totalPlayers} participantes · {methodLabel}
                  {!isGroupStage && drawResult.drawSize > totalPlayers
                    ? ` · ${drawResult.drawSize - totalPlayers} BYE(s)`
                    : ''}
                </small>
              </div>
            )}
          </div>

          <div className="tt-dc-progress-track">
            <div className="tt-dc-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        {(phase === 'REVEALING' || phase === 'DONE') && (
          <div className="tt-dc-results-grid">
            {pairsList.slice(0, revealedCount).map((item) =>
              item.isGroup ? (
                <div key={item.key} className="tt-dc-pair-card is-group">
                  <div className="tt-dc-pair-head">
                    <b>{item.label}</b>
                    <span>{item.members.length} jugadores</span>
                  </div>
                  <div className="tt-dc-group-members">
                    {item.members.map((mb) => (
                      <div key={mb.pid} className="tt-dc-slot-line">
                        <span>
                          {mb.seed ? <b className="tt-dc-seed-tag">[{mb.seed}]</b> : null}
                          {mb.name}
                        </span>
                        {mb.isGuest && <em className="tt-dc-guest-tag">Invitado</em>}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  key={item.key}
                  className={`tt-dc-pair-card ${item.isByeMatch ? 'is-bye' : ''}`}
                >
                  <div className="tt-dc-pair-head">
                    <b>Llave {item.matchNum}</b>
                    <span>{item.isByeMatch ? 'Pase directo' : '1ª Ronda'}</span>
                  </div>
                  <div className="tt-dc-slot-line">
                    <span className={item.aId === '__BYE__' ? 'is-muted' : ''}>
                      {item.aSeed ? <b className="tt-dc-seed-tag">[{item.aSeed}]</b> : null}
                      {item.aName}
                    </span>
                    {item.aGuest && <em className="tt-dc-guest-tag">Invitado</em>}
                  </div>
                  <div className="tt-dc-vs-divider">vs</div>
                  <div className="tt-dc-slot-line">
                    <span className={item.bId === '__BYE__' ? 'is-muted' : ''}>
                      {item.bSeed ? <b className="tt-dc-seed-tag">[{item.bSeed}]</b> : null}
                      {item.bName}
                    </span>
                    {item.bGuest && <em className="tt-dc-guest-tag">Invitado</em>}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        <div className="tt-dc-actions-row">
          <button
            type="button"
            className="tt-btn tt-btn-secondary tt-btn-sm"
            onClick={handleReshuffleClick}
          >
            ↻ Sortear de nuevo
          </button>
          <button
            type="button"
            className="tt-btn tt-btn-primary"
            style={{ flex: 1 }}
            disabled={phase !== 'DONE'}
            onClick={() => {
              triggerHaptic('success');
              if (onConfirmPublish) onConfirmPublish(drawResult);
            }}
          >
            {phase === 'DONE' ? '✓ Publicar Llaves' : 'Sorteando...'}
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
