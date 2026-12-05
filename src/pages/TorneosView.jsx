import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ASSETS,
  EmptyStateCard,
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from '../components/AppIcons';
import {
  APP_CONFIG,
  CATEGORIES_SCALE,
  INITIAL_CLUBS,
  getCategoryByPoints,
  getClubById,
} from '../data/playersAndClubsData';
import {
  ANNUAL_MASTER_TOP8_REWARDS,
  SEASON_QUARTERLY_REWARDS,
} from '../data/storeAndTournamentsData';
import { computeMasterTop8Race } from '../utils/tenisEngine';
import { buildWhatsappLink, uploadCompressedMedia } from '../utils/cloudService';
import { EventAnnouncementEditorModal } from '../components/EventAnnouncementModal';
import {
  AdminPublishTournamentModal,
  CALIBRATION_MIN_MATCHES,
  CreatePrivateRoomModal,
  MATCH_FORMATS,
  PanoramicBracketTree,
  RequestOfficialTournamentModal,
  TournamentMatchDetailModal,
  buildProCategoryBracket,
  clearDownstreamMatchesForEdit,
  computeDaysLeftInfo,
  evaluateCategoryEligibility,
  formatTournamentLiveScore,
  generateOfficialCategoryDraw,
  getPlayerCalibrationCount,
  getTournamentEnrollmentSummary,
  getTournamentProConfig,
  isPlayerCalibrating,
  isPlayerOverqualifiedForCategory,
  isPrivateRoomExpired,
  isPrivateTournament,
  isTournamentDirector,
} from '../components/TorneosProParts';

const SEASON_SWINGS = [
  { id: 'swing-1', name: 'Apertura', club: 'T1 · Ene–Mar', season: 1 },
  { id: 'swing-2', name: 'Altura', club: 'T2 · Abr–Jun', season: 2 },
  { id: 'swing-3', name: 'Mantaro', club: 'T3 · Jul–Sep', season: 3 },
  { id: 'swing-4', name: 'Master Top 8', club: 'T4 · Oct–Dic', season: 4 },
];

const PAYMENT_CHANNELS = {
  yapePlin: APP_CONFIG.paymentYapePlin || '964 812 340',
  holder: APP_CONFIG.paymentHolder || 'TOTAL TENIS · Organización Oficial',
  bankName: APP_CONFIG.paymentBank || 'BCP Soles',
  bankAccount: APP_CONFIG.paymentBankAccount || '355-98412031-0-42',
  cci: APP_CONFIG.paymentCci || '002-355-198412031042-61',
};

const FALLBACK_TOURNAMENTS = [
  {
    id: 'torneo-apertura-16',
    name: 'Abierto de Arcilla · Copa Los Huancas',
    shortName: 'Copa Los Huancas',
    clubId: 'club-country',
    clubName: 'Country Club Los Huancas',
    surface: 'Arcilla',
    status: 'IN_PLAY',
    dateLabel: '14 – 24 NOV',
    categoryLabel: '4ª Cat. & 5ª A',
    drawSize: 16,
    minPlayersForDraw: 8,
    entryFee: 45,
    includesBalls: true,
    includesItems: [
      'Pelotas presurizadas nuevas en cada ronda',
      'Hidratación en zona de jugadores',
      'Puntaje oficial para Ranking y Master Top 8',
    ],
    hasConsolation: true,
    banner: ASSETS.torneoApertura,
    prizes: {
      trophy: 'Copa Oficial Campeón + Medalla Finalista',
      cash: 'S/ 400 Campeón · S/ 150 Finalista',
      proShop: 'Vale S/ 120 en Encordado y Accesorios',
      points: '+220 pts Oficiales al Campeón',
      gems: '+250 💎 Campeón · +120 💎 Finalista',
    },
    participantsIds: [],
    pendingPaymentIds: [],
    bracketResults: {},
  },
  {
    id: 'torneo-altura-16',
    name: 'Challenger de Altura · Academia Cutipa',
    shortName: 'Challenger de Altura',
    clubId: 'club-romina',
    clubName: 'Academia Romina Cutipa',
    surface: 'Arcilla',
    status: 'OPEN',
    dateLabel: '05 – 14 DIC',
    categoryLabel: '5ª A · 5ª B · Damas',
    drawSize: 16,
    minPlayersForDraw: 8,
    entryFee: 40,
    includesBalls: true,
    includesItems: [
      'Tarro de pelotas nuevas en fase final',
      'Mínimo 2 partidos garantizados (Ronda Consuelo)',
      'Registro oficial en Ranking y Carrera Top 8',
    ],
    hasConsolation: true,
    banner: ASSETS.torneoAltura,
    prizes: {
      trophy: 'Trofeo Challenger de Altura + Medallas',
      cash: 'S/ 300 Campeón · S/ 100 Finalista',
      proShop: '2 Tarros Pro + Overgrips Oficiales',
      points: '+180 pts Oficiales al Campeón',
      gems: '+200 💎 Campeón · +100 💎 Finalista',
    },
    participantsIds: [],
    pendingPaymentIds: [],
    bracketResults: {},
  },
  {
    id: 'torneo-relampago-8',
    name: 'Relámpago Nocturno · Club Tauro',
    shortName: 'Relámpago Nocturno',
    clubId: 'club-tauro',
    clubName: 'Club Tauro Tenis',
    surface: 'Arcilla · LED',
    status: 'UPCOMING',
    dateLabel: '19 – 21 DIC',
    categoryLabel: '3ª Cat. & Libre',
    drawSize: 8,
    minPlayersForDraw: 6,
    entryFee: 35,
    includesBalls: false,
    includesItems: [
      'Iluminación LED profesional incluida',
      'Formato compacto de fin de semana',
      'Pelotas por acuerdo en cancha',
    ],
    hasConsolation: false,
    banner: ASSETS.bienvenidaOscuro,
    prizes: {
      trophy: 'Trofeo Nocturno Tauro',
      cash: 'S/ 250 al Campeón',
      proShop: 'Vale S/ 80 en Pro Shop',
      points: '+150 pts Oficiales al Campeón',
      gems: '+160 💎 Campeón · +80 💎 Finalista',
    },
    participantsIds: [],
    pendingPaymentIds: [],
    bracketResults: {},
  },
];

function mapInitialSubTab(subTab) {
  if (subTab === 'master') return 'master';
  if (subTab === 'fama' || subTab === 'hof') return 'fama';
  if (subTab === 'privadas') return 'privadas';
  return 'torneos';
}

/* ==========================================================================
   RELOJ SPLIT-FLAP REAL (SINCRONIZADO AL endDate DEL CALENDARIO ADMIN)
   ========================================================================== */
function getRealSeasonTargetMs(seasonNumber, snapshotYear, customEndDate = null) {
  const now = Date.now();
  if (customEndDate) {
    const parsed = new Date(`${customEndDate}T23:59:59-05:00`).getTime();
    if (!Number.isNaN(parsed) && parsed > now) return parsed;
  }
  const y = Number(snapshotYear) || new Date().getFullYear();
  const quarterEndIsoMap = {
    1: `${y}-03-31T23:59:59-05:00`,
    2: `${y}-06-30T23:59:59-05:00`,
    3: `${y}-09-30T23:59:59-05:00`,
    4: `${y}-12-31T23:59:59-05:00`,
  };
  let target = new Date(quarterEndIsoMap[seasonNumber] || quarterEndIsoMap[4]).getTime();

  if (Number.isNaN(target) || target <= now) {
    const d = new Date();
    const curY = d.getFullYear();
    const curQ = Math.floor(d.getMonth() / 3) + 1;
    const endMap = {
      1: `${curY}-03-31T23:59:59-05:00`,
      2: `${curY}-06-30T23:59:59-05:00`,
      3: `${curY}-09-30T23:59:59-05:00`,
      4: `${curY}-12-31T23:59:59-05:00`,
    };
    target = new Date(endMap[curQ]).getTime();
  }
  return target;
}

function computeRemainingParts(targetMs) {
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  return {
    days: String(Math.floor(diffSec / 86400)).padStart(2, '0'),
    hours: String(Math.floor((diffSec % 86400) / 3600)).padStart(2, '0'),
    minutes: String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0'),
    seconds: String(diffSec % 60).padStart(2, '0'),
  };
}

function FlipUnit({ value, label }) {
  const prevRef = useRef(value);
  const [tickKey, setTickKey] = useState(0);

  useEffect(() => {
    if (prevRef.current !== value) {
      prevRef.current = value;
      setTickKey((k) => k + 1);
    }
  }, [value]);

  return (
    <div className="tt-flip-unit">
      <div className="tt-flip-card" key={tickKey}>
        <span className="tt-flip-num">{value}</span>
        <span className="tt-flip-hinge" aria-hidden="true" />
      </div>
      <span className="tt-flip-lbl">{label}</span>
    </div>
  );
}

function SeasonFlipCountdown({ seasonNumber = 4, year = 2026, customEndDate = null }) {
  const isCustomExpired = useMemo(() => {
    if (!customEndDate) return false;
    const clean = String(customEndDate).slice(0, 10);
    const parsed = new Date(`${clean}T23:59:59-05:00`).getTime();
    return !Number.isNaN(parsed) && parsed <= Date.now();
  }, [customEndDate]);
  const targetMs = useMemo(
    () => getRealSeasonTargetMs(seasonNumber, year, customEndDate),
    [seasonNumber, year, customEndDate]
  );
  const [parts, setParts] = useState(() => computeRemainingParts(targetMs));

  useEffect(() => {
    setParts(computeRemainingParts(targetMs));
    const timer = window.setInterval(() => setParts(computeRemainingParts(targetMs)), 1000);
    return () => window.clearInterval(timer);
  }, [targetMs]);

  if (isCustomExpired) {
    return (
      <div className="tt-season-closed-pill">
        Temporada {seasonNumber} cerrada · Esperando publicación oficial
      </div>
    );
  }
  return (
    <div className="tt-flip-strip" aria-label={`Tiempo restante de la Temporada ${seasonNumber}`}>
      <div className="tt-flip-meta">
        <span className="tt-flip-dot" />
        <strong>CIERRE TEMPORADA {seasonNumber}</strong>
      </div>
      <div className="tt-flip-clock">
        <FlipUnit value={parts.days} label="DÍAS" />
        <span className="tt-flip-sep">:</span>
        <FlipUnit value={parts.hours} label="HRS" />
        <span className="tt-flip-sep">:</span>
        <FlipUnit value={parts.minutes} label="MIN" />
        <span className="tt-flip-sep">:</span>
        <FlipUnit value={parts.seconds} label="SEG" />
      </div>
    </div>
  );
}

/* ==========================================================================
   MOTOR DE LLAVES REAL (OCTAVOS DE 16 -> CUARTOS -> SEMIS -> FINAL + CONSUELO)
   ========================================================================== */
function buildTournamentBracket(tournament, playersMap, allPlayers) {
  const drawSize = Number(tournament?.drawSize) === 8 ? 8 : 16;
  let ids = Array.isArray(tournament?.participantsIds) ? [...tournament.participantsIds] : [];
  if (ids.length === 0 && allPlayers.length > 0) {
    ids = allPlayers.slice(0, Math.min(drawSize, allPlayers.length)).map((p) => p.id);
  }

  const slotPlayers = Array.from({ length: drawSize }, (_, idx) => {
    const pid = ids[idx];
    return pid && playersMap[pid] ? playersMap[pid] : null;
  });

  const savedResults = tournament?.bracketResults || {};
  const resolveMatch = (matchId, pA, pB, roundLabel, defaultCourt, defaultScore) => {
    const saved = savedResults[matchId];
    const winnerSide =
      saved?.winnerSide ||
      (defaultScore && pA && pB ? (Number(pA.points || 0) >= Number(pB.points || 0) ? 'A' : 'B') : null);
    const score = saved?.score || (winnerSide ? defaultScore : null);
    const winner = winnerSide === 'A' ? pA : winnerSide === 'B' ? pB : null;
    const loser = winnerSide === 'A' ? pB : winnerSide === 'B' ? pA : null;
    return {
      id: matchId,
      roundLabel,
      court: saved?.court || defaultCourt,
      playerA: pA,
      playerB: pB,
      winnerSide,
      winner,
      loser,
      score,
      status: winner ? 'FINISHED' : pA && pB ? 'SCHEDULED' : 'TBD',
    };
  };

  const isStarted = tournament?.status === 'IN_PLAY' || tournament?.status === 'FINISHED';
  const sampleScores = [
    '6-3, 6-4',
    '7-5, 6-2',
    '6-4, 3-6, [10-7]',
    '6-2, 6-1',
    '7-6 (5), 6-4',
    '6-1, 6-3',
    '6-4, 6-4',
    '4-6, 6-3, [12-10]',
  ];

  let roundOf16 = [];
  let quarterFinals = [];

  if (drawSize === 16) {
    roundOf16 = Array.from({ length: 8 }, (_, idx) =>
      resolveMatch(
        `R16-${idx + 1}`,
        slotPlayers[idx * 2],
        slotPlayers[idx * 2 + 1],
        'Octavos de Final',
        `Cancha ${(idx % 3) + 1}`,
        isStarted && idx < 6 ? sampleScores[idx % sampleScores.length] : null
      )
    );
    quarterFinals = Array.from({ length: 4 }, (_, idx) =>
      resolveMatch(
        `QF-${idx + 1}`,
        roundOf16[idx * 2]?.winner || null,
        roundOf16[idx * 2 + 1]?.winner || null,
        'Cuartos de Final',
        `Cancha ${(idx % 2) + 1}`,
        isStarted && idx < 2 ? sampleScores[(idx + 2) % sampleScores.length] : null
      )
    );
  } else {
    quarterFinals = Array.from({ length: 4 }, (_, idx) =>
      resolveMatch(
        `QF-${idx + 1}`,
        slotPlayers[idx * 2],
        slotPlayers[idx * 2 + 1],
        'Cuartos de Final',
        `Cancha ${(idx % 2) + 1}`,
        isStarted && idx < 2 ? sampleScores[idx % sampleScores.length] : null
      )
    );
  }

  const semiFinals = Array.from({ length: 2 }, (_, idx) =>
    resolveMatch(
      `SF-${idx + 1}`,
      quarterFinals[idx * 2]?.winner || null,
      quarterFinals[idx * 2 + 1]?.winner || null,
      'Semifinal',
      'Cancha Central',
      tournament?.status === 'FINISHED' ? sampleScores[idx] : null
    )
  );

  const finalMatch = resolveMatch(
    'FINAL',
    semiFinals[0]?.winner || null,
    semiFinals[1]?.winner || null,
    'Gran Final',
    'Cancha Central',
    tournament?.status === 'FINISHED' ? '6-4, 7-6 (8-6)' : null
  );

  const firstRoundMatches = drawSize === 16 ? roundOf16 : quarterFinals;
  const consolationMatches = [];
  if (tournament?.hasConsolation) {
    const losers = firstRoundMatches.map((m) => m.loser);
    const pairCount = Math.floor(losers.length / 2);
    for (let i = 0; i < pairCount; i += 1) {
      consolationMatches.push(
        resolveMatch(
          `CONS-${i + 1}`,
          losers[i * 2] || null,
          losers[i * 2 + 1] || null,
          'Copa de Plata · Consuelo',
          `Cancha ${(i % 2) + 2}`,
          null
        )
      );
    }
  }

  return {
    drawSize,
    roundOf16,
    quarterFinals,
    semiFinals,
    finalMatch,
    consolationMatches,
    enrolledPlayers: ids.map((id) => playersMap[id]).filter(Boolean),
  };
}

function BracketMatchCard({
  match,
  animIndex = 0,
  isAdmin,
  onSelectAdminWinner,
  onOpenPlayerProfile,
  onOpenMatchDetail,
}) {
  const dlInfo = computeDaysLeftInfo(match.deadlineIso);
  const liveStr =
    match.status === 'IN_PLAY' && match.liveScore ? formatTournamentLiveScore(match.liveScore) : '';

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
              {isBye ? 'BYE (Pase directo)' : realPlayer ? realPlayer.name : fallbackLabel || 'Por definir'}
            </strong>
            {realPlayer && (
              <small className="tt-bm-sub">
                {getCategoryByPoints(realPlayer.points).name} ·{' '}
                {Number(realPlayer.points || 0).toLocaleString('es-PE')} pts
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
                  onSelectAdminWinner(match.id, side);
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
        if (onOpenMatchDetail) {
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
        <span className={`tt-bm-state ${match.status.toLowerCase()}`}>
          {match.status === 'IN_PLAY'
            ? `● EN VIVO ${liveStr}`
            : match.status === 'PENDING_VALIDATION'
            ? `⏳ Validar (${match.proposedScore || ''})`
            : match.score || (dlInfo ? dlInfo.label : match.status === 'SCHEDULED' ? 'Programado' : 'Por definir')}
        </span>
      </div>
      {renderSlot(match.playerA, 'A')}
      <div className="tt-bm-divider" />
      {renderSlot(match.playerB, 'B')}
      {onOpenMatchDetail && match.playerA && match.playerB && !match.playerA.isBye && !match.playerB.isBye && (
        <div className="tt-bm-pro-foot">
          <span>
            {dlInfo && match.status === 'SCHEDULED' ? `Límite: ${dlInfo.pretty}` : 'Toca para ver detalles / marcador'}
          </span>
          <b>Abrir ›</b>
        </div>
      )}
    </div>
  );
}

function PrizeCollageShowcase({ prizes }) {
  if (!prizes) return null;
  const cards = [
    { key: 'trophy', label: 'TROFEO', value: prizes.trophy, icon: 'trophy', variant: 'gold' },
    { key: 'cash', label: 'EFECTIVO', value: prizes.cash, icon: 'crown', variant: 'emerald' },
    { key: 'proShop', label: 'PRO SHOP', value: prizes.proShop, icon: 'shop', variant: 'purple' },
    { key: 'points', label: 'PUNTOS', value: prizes.points, icon: 'chart', variant: 'emerald' },
    { key: 'gems', label: 'GEMAS', value: prizes.gems, icon: 'gem', variant: 'purple' },
  ].filter((c) => Boolean(c.value));

  return (
    <div className="tt-prize-collage-grid">
      {cards.map((c, idx) => (
        <div key={c.key} className={`tt-prize-tile ${idx === 0 ? 'is-featured' : ''}`}>
          <IconBadge name={c.icon} variant={c.variant} size={34} />
          <div style={{ minWidth: 0 }}>
            <span className="tt-prize-tile-label">{c.label}</span>
            <strong className="tt-prize-tile-val">{c.value}</strong>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ==========================================================================
   VISTA PRINCIPAL: TorneosView
   ========================================================================== */
export default function TorneosView({
  players = [],
  clubs = INITIAL_CLUBS,
  tournaments = [],
  hallOfFame = [],
  seasonSnapshots = null,
  currentUser = null,
  isAdmin = false,
  initialSubTab = 'gira',
  theme = 'dark',
  eventAnnouncement = null,
  sponsorsConfig = null,
  deepLinkTournamentId = null,
  deepLinkCategoryId = null,
  deepLinkPrivateCode = '',
  onConsumeTournamentDeepLink,
  onRequestTournamentInscription,
  onCancelTournamentInscription,
  onAdminApproveInscription,
  onAdminRejectInscription,
  onAdminUpdateBracketResult,
  onTournamentMatchOfficialResult,
  onSaveTournament,
  onDeleteTournament,
  onSaveEventAnnouncement,
  onPreviewEventAnnouncement,
  onSaveMasterRewards,
  onOpenPlayerProfile,
  onOpenHeadToHead,
  onOpenStoriesWithMatch,
  onOpenAuth,
  onNotify,
}) {
  const [activeTab, setActiveTab] = useState(() => mapInitialSubTab(initialSubTab));

  useEffect(() => {
    setActiveTab(mapInitialSubTab(initialSubTab));
  }, [initialSubTab]);

  const [officialFilter, setOfficialFilter] = useState('ALL'); // 'ALL' | 'IN_PLAY' | 'OPEN' | 'FINISHED'
  const [selectedTournamentId, setSelectedTournamentId] = useState(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState('cat-main');
  const [bracketViewMode, setBracketViewMode] = useState('tree'); // 'tree' | 'rounds'
  const [modalSection, setModalSection] = useState('cuadro');
  const [selectedRound, setSelectedRound] = useState('R16');
  const [activeMatchDetail, setActiveMatchDetail] = useState(null);
  const [drawMethodMode, setDrawMethodMode] = useState('SEEDED_RANDOM');
  const [drawStageMode, setDrawStageMode] = useState('KNOCKOUT');
  const [drawPreview, setDrawPreview] = useState(null);
  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [manualEnrollPlayerId, setManualEnrollPlayerId] = useState('');
  const [altReplaceTargetId, setAltReplaceTargetId] = useState(null);
  const [altReplaceNewId, setAltReplaceNewId] = useState('');
  const [confirmDeleteTourneyId, setConfirmDeleteTourneyId] = useState(null);

  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [showAllPrivateAdmin, setShowAllPrivateAdmin] = useState(false);
  const [createPrivateOpen, setCreatePrivateOpen] = useState(false);
  const [publishOfficialOpen, setPublishOfficialOpen] = useState(false);
  const [editingTournamentObj, setEditingTournamentObj] = useState(null);
  const [duplicateTournamentObj, setDuplicateTournamentObj] = useState(null);
  const [requestOfficialOpen, setRequestOfficialOpen] = useState(false);
  const [eventEditorOpen, setEventEditorOpen] = useState(false);
  const [uploadingGalleryPhoto, setUploadingGalleryPhoto] = useState(false);
  const galleryFileRef = useRef(null);

  const [paymentTournamentId, setPaymentTournamentId] = useState(null);
  const [chosenCategory, setChosenCategory] = useState('');
  const [chosenCategoriesMulti, setChosenCategoriesMulti] = useState([]);
  const [lastWhatsappUrl, setLastWhatsappUrl] = useState('');
  const [localPendingMap, setLocalPendingMap] = useState({});
  const [localBracketOverrides, setLocalBracketOverrides] = useState({});

  const [masterSubTab, setMasterSubTab] = useState('clasificados');
  const [masterDivFilter, setMasterDivFilter] = useState('ALL');
  const [editingMasterRewards, setEditingMasterRewards] = useState(false);
  const [masterRewardDraft1, setMasterRewardDraft1] = useState('');
  const [masterRewardDraft2, setMasterRewardDraft2] = useState('');
  const [masterRewardDraft3, setMasterRewardDraft3] = useState('');
  const [hofCategoryFilter, setHofCategoryFilter] = useState('ALL');

  const playersMap = useMemo(() => {
    const map = {};
    (players || []).forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [players]);

  // Cero resurrección de torneos demo cuando Supabase tiene 0 torneos reales (#40)
  const effectiveTournaments = useMemo(() => {
    const source = Array.isArray(tournaments) ? tournaments : [];
    return source.map((t) => ({
      ...t,
      bracketResults: { ...(t.bracketResults || {}), ...(localBracketOverrides[t.id] || {}) },
      pendingPaymentIds: Array.from(
        new Set([...(t.pendingPaymentIds || []), ...(localPendingMap[t.id] || [])])
      ),
    }));
  }, [tournaments, localBracketOverrides, localPendingMap]);

  // Orden inteligente de torneos oficiales: 1º EN CURSO, 2º ABIERTOS (fecha más próxima), 3º PRÓXIMOS, 4º FINALIZADOS (#53)
  const officialTournaments = useMemo(() => {
    const priority = { IN_PLAY: 0, OPEN: 1, UPCOMING: 2, FINISHED: 3 };
    return effectiveTournaments
      .filter((t) => !isPrivateTournament(t))
      .sort((a, b) => {
        const pa = priority[a.status] ?? 2;
        const pb = priority[b.status] ?? 2;
        if (pa !== pb) return pa - pb;
        const proA = getTournamentProConfig(a);
        const proB = getTournamentProConfig(b);
        const dA = proA.startDate || proA.inscriptionDeadline || '9999-12-31';
        const dB = proB.startDate || proB.inscriptionDeadline || '9999-12-31';
        return a.status === 'FINISHED' ? dB.localeCompare(dA) : dA.localeCompare(dB);
      });
  }, [effectiveTournaments]);

  // Filtro "Inscripciones" incluye torneos que AÚN tienen categorías abiertas aunque otra ya sorteó (#86)
  const isTournamentAcceptingInscriptions = (t) => {
    if (t.status === 'FINISHED') return false;
    const pro = getTournamentProConfig(t, playersMap);
    if (pro.inscriptionDeadline && computeDaysLeftInfo(pro.inscriptionDeadline)?.expired) return false;
    const summary = getTournamentEnrollmentSummary(t, playersMap);
    return summary.openCategoriesCount > 0 || t.status === 'OPEN' || t.status === 'UPCOMING';
  };

  const filteredOfficialTournaments = useMemo(() => {
    if (officialFilter === 'ALL') return officialTournaments;
    if (officialFilter === 'OPEN') {
      return officialTournaments.filter((t) => isTournamentAcceptingInscriptions(t));
    }
    return officialTournaments.filter((t) => t.status === officialFilter);
  }, [officialTournaments, officialFilter, playersMap]);

  const privateTournaments = useMemo(
    () => effectiveTournaments.filter((t) => isPrivateTournament(t) && !isPrivateRoomExpired(t)),
    [effectiveTournaments]
  );

  // Admin solo ve sus propias salas por defecto; interruptor opcional para moderar todas (#71)
  const myPrivateTournaments = useMemo(() => {
    if (!currentUser?.id) return [];
    return privateTournaments.filter((t) => {
      if (isAdmin && showAllPrivateAdmin) return true;
      const pro = getTournamentProConfig(t, playersMap);
      const enrolled = pro.categories.some((c) => (c.participantsIds || []).includes(currentUser.id));
      return pro.creatorId === currentUser.id || enrolled;
    });
  }, [privateTournaments, currentUser?.id, isAdmin, showAllPrivateAdmin, playersMap]);

  const myCreatedActivePrivateCount = useMemo(() => {
    if (!currentUser?.id) return 0;
    return privateTournaments.filter((t) => {
      const pro = getTournamentProConfig(t, playersMap);
      return pro.creatorId === currentUser.id && t.status !== 'FINISHED';
    }).length;
  }, [privateTournaments, currentUser?.id, playersMap]);

  const selectedTournament = useMemo(
    () => effectiveTournaments.find((t) => t.id === selectedTournamentId) || null,
    [effectiveTournaments, selectedTournamentId]
  );

  // Modal de Pago sincronizado en tiempo real por ID (#103)
  const paymentTournament = useMemo(
    () => effectiveTournaments.find((t) => t.id === paymentTournamentId) || null,
    [effectiveTournaments, paymentTournamentId]
  );

  const activePro = useMemo(
    () => (selectedTournament ? getTournamentProConfig(selectedTournament, playersMap) : null),
    [selectedTournament, playersMap]
  );

  const activeCategoryObj = useMemo(() => {
    if (!activePro) return null;
    return activePro.categories.find((c) => c.id === selectedCategoryId) || activePro.categories[0] || null;
  }, [activePro, selectedCategoryId]);

  const activeBracket = useMemo(
    () =>
      selectedTournament && activeCategoryObj
        ? buildProCategoryBracket(selectedTournament, activeCategoryObj, playersMap, players)
        : null,
    [selectedTournament, activeCategoryObj, playersMap, players]
  );

  const isSelectedDirector = useMemo(
    () => isTournamentDirector(selectedTournament, currentUser, isAdmin),
    [selectedTournament, currentUser, isAdmin]
  );

  // Todos mis próximos cruces (soporta jugar en 2 categorías a la vez #35)
  const myNextMatchesInTournament = useMemo(() => {
    if (!currentUser?.id || !selectedTournament || !activePro) return [];
    const list = [];
    for (const cat of activePro.categories) {
      const br = buildProCategoryBracket(selectedTournament, cat, playersMap, players);
      const found = br.allMatches.find(
        (m) =>
          (m.status === 'IN_PLAY' || m.status === 'SCHEDULED' || m.status === 'PENDING_VALIDATION') &&
          ((m.playerA && !m.playerA.isBye && m.playerA.id === currentUser.id) ||
            (m.playerB && !m.playerB.isBye && m.playerB.id === currentUser.id))
      );
      if (found) list.push({ match: found, catLabel: cat.label, catId: cat.id });
    }
    return list;
  }, [currentUser?.id, selectedTournament, activePro, playersMap, players]);

  // Todos los partidos EN VIVO AHORA y Orden de Juego del torneo (#28, #60)
  const tournamentLiveAndScheduled = useMemo(() => {
    if (!selectedTournament || !activePro) return { live: [], scheduled: [] };
    const live = [];
    const scheduled = [];
    activePro.categories.forEach((cat) => {
      const br = buildProCategoryBracket(selectedTournament, cat, playersMap, players);
      br.allMatches.forEach((m) => {
        if (m.status === 'IN_PLAY') live.push({ match: m, catLabel: cat.label, catId: cat.id });
        if (m.scheduledDate || m.scheduledTime) {
          scheduled.push({ match: m, catLabel: cat.label, catId: cat.id });
        }
      });
    });
    scheduled.sort((a, b) =>
      `${a.match.scheduledDate || '9999'} ${a.match.scheduledTime || '99:99'}`.localeCompare(
        `${b.match.scheduledDate || '9999'} ${b.match.scheduledTime || '99:99'}`
      )
    );
    return { live, scheduled };
  }, [selectedTournament, activePro, playersMap, players]);

  const liveActiveMatchDetail = useMemo(() => {
    if (!activeMatchDetail || !activeBracket) return null;
    const all = [...activeBracket.allMatches, ...(activeBracket.consolationMatches || [])];
    return all.find((m) => m.compositeKey === activeMatchDetail.compositeKey) || activeMatchDetail;
  }, [activeMatchDetail, activeBracket]);

  // Teletransporte directo desde Pop-up Gigante o enlace ?torneo=ID&cat=CAT_ID (#112)
  useEffect(() => {
    if (!deepLinkTournamentId) return;
    const found = effectiveTournaments.find((t) => t.id === deepLinkTournamentId);
    if (found) {
      const pro = getTournamentProConfig(found, playersMap);
      const targetCat =
        (deepLinkCategoryId && pro.categories.find((c) => c.id === deepLinkCategoryId)) ||
        pro.categories[0];
      setActiveTab(pro.visibility === 'PRIVATE' ? 'privadas' : 'torneos');
      setSelectedTournamentId(found.id);
      setSelectedCategoryId(targetCat?.id || 'cat-main');
      setModalSection(targetCat?.drawLocked ? 'cuadro' : 'participantes');
      if (onConsumeTournamentDeepLink) onConsumeTournamentDeepLink();
    }
  }, [deepLinkTournamentId, deepLinkCategoryId, effectiveTournaments, playersMap, onConsumeTournamentDeepLink]);

  const safeSnapshots = useMemo(() => {
    if (seasonSnapshots?.seasons?.length) return seasonSnapshots;
    return {
      year: new Date().getFullYear(),
      currentSeason: 4,
      seasons: [
        { number: 1, label: 'T1', period: 'Ene – Mar', locked: true, scores: {} },
        { number: 2, label: 'T2', period: 'Abr – Jun', locked: true, scores: {} },
        { number: 3, label: 'T3', period: 'Jul – Sep', locked: true, scores: {} },
        { number: 4, label: 'T4', period: 'Oct – Dic', locked: false, scores: {} },
      ],
    };
  }, [seasonSnapshots]);

  const currentSeasonObj = useMemo(
    () =>
      safeSnapshots.seasons.find((s) => Number(s.number) === Number(safeSnapshots.currentSeason)) ||
      safeSnapshots.seasons[safeSnapshots.seasons.length - 1],
    [safeSnapshots]
  );

  // Master Top 8 con filtro por División (General | Varones | Damas | +40 Senior #55)
  const masterRaceAll = useMemo(() => {
    const engDiv =
      masterDivFilter === 'Varones' || masterDivFilter === 'Damas' ? masterDivFilter : 'ALL';
    let rows = computeMasterTop8Race(safeSnapshots, players, engDiv, 'ALL');
    if (masterDivFilter === 'SENIOR_40') {
      rows = rows
        .filter((r) => (Number(r.player?.age) || 0) >= 40)
        .map((r, idx) => ({ ...r, raceRank: idx + 1, qualifiesMasterTop8: idx < 8 }));
    }
    return rows;
  }, [safeSnapshots, players, masterDivFilter]);

  const masterTop8Qualifiers = useMemo(() => masterRaceAll.slice(0, 8), [masterRaceAll]);

  const masterGroups = useMemo(() => {
    const q = masterTop8Qualifiers;
    return {
      groupA: [q[0], q[3], q[4], q[7]].filter(Boolean),
      groupB: [q[1], q[2], q[5], q[6]].filter(Boolean),
    };
  }, [masterTop8Qualifiers]);

  const effectiveMasterRewards = useMemo(() => {
    const custom = sponsorsConfig?.masterRewardsConfig;
    if (!custom || !Array.isArray(custom.podium) || custom.podium.length === 0) {
      return ANNUAL_MASTER_TOP8_REWARDS;
    }
    return {
      ...ANNUAL_MASTER_TOP8_REWARDS,
      podium: ANNUAL_MASTER_TOP8_REWARDS.podium.map((base, idx) => ({
        ...base,
        rewards: custom.podium[idx]?.rewards?.length ? custom.podium[idx].rewards : base.rewards,
      })),
    };
  }, [sponsorsConfig]);

  // Salón de la Fama 100 % REAL (lee campeones coronados en torneos oficiales + hallOfFame real · CERO títulos inventados #7)
  const effectiveHallOfFame = useMemo(() => {
    const realFromTournaments = [];
    officialTournaments.forEach((t) => {
      const pro = getTournamentProConfig(t, playersMap);
      pro.categories.forEach((cat) => {
        const br = buildProCategoryBracket(t, cat, playersMap, players);
        if (br.champion && !br.champion.isBye) {
          realFromTournaments.push({
            id: `hof-real-${t.id}-${cat.id}`,
            dateBadge: t.dateLabel || String(pro.startDate || '').slice(0, 7) || 'OFICIAL',
            tournamentName: `${t.name} · ${t.clubName}`,
            surface: t.surface || 'Arcilla',
            category: cat.label,
            wins: br.champion.wins || 0,
            losses: br.champion.losses || 0,
            champion: br.champion,
          });
        }
      });
    });

    const externalHof = Array.isArray(hallOfFame) ? hallOfFame.filter((item) => Boolean(item?.champion)) : [];
    const seen = new Set();
    return [...realFromTournaments, ...externalHof].filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [officialTournaments, hallOfFame, playersMap, players]);

  const hofCategoryOptions = useMemo(() => {
    const base = ['ALL', '2ª Libre', '3ª', '4ª', '5ª A', '5ª B', 'Noveles', 'Damas', '+40 Senior'];
    effectiveHallOfFame.forEach((item) => {
      if (item.category && !base.includes(item.category)) base.push(item.category);
    });
    return base;
  }, [effectiveHallOfFame]);

  const filteredHallOfFame = useMemo(
    () =>
      hofCategoryFilter === 'ALL'
        ? effectiveHallOfFame
        : effectiveHallOfFame.filter((item) =>
            String(item.category || '').toLowerCase().includes(hofCategoryFilter.toLowerCase())
          ),
    [effectiveHallOfFame, hofCategoryFilter]
  );

  const persistTournamentUpdate = (updatedTournament) => {
    if (!updatedTournament?.id) return;
    if (onSaveTournament) {
      onSaveTournament(updatedTournament);
    } else {
      setLocalBracketOverrides((prev) => ({
        ...prev,
        [updatedTournament.id]: updatedTournament.bracketResults || {},
      }));
    }
  };

  const resolveInitialRoundKeyForCat = (tournament, catObj) => {
    if (!tournament || !catObj) return 'R16';
    const br = buildProCategoryBracket(tournament, catObj, playersMap, players);
    return br.roundsOrder[0]?.key || 'R16';
  };

  const handleOpenTournamentModal = (tournament, defaultSection = null, targetCatId = null) => {
    triggerHaptic('light');
    const pro = getTournamentProConfig(tournament, playersMap);
    const explicitCat = targetCatId ? pro.categories.find((c) => c.id === targetCatId) : null;
    const myEnrolledCat = currentUser?.id
      ? pro.categories.find((c) => (c.participantsIds || []).includes(currentUser.id))
      : null;
    const myPrimaryCat = currentUser
      ? pro.categories.find((c) => evaluateCategoryEligibility(c, currentUser, tournament, playersMap).isPrimary)
      : null;
    const firstWithPlayers = pro.categories.find((c) => (c.participantsIds || []).length > 0);
    const firstCat = explicitCat || myEnrolledCat || myPrimaryCat || firstWithPlayers || pro.categories[0];
    setSelectedTournamentId(tournament.id);
    setSelectedCategoryId(firstCat?.id || 'cat-main');
    setDrawPreview(null);
    setPlayerSearchQuery('');
    setConfirmDeleteTourneyId(null);
    const smartSection = defaultSection || (firstCat?.drawLocked ? 'cuadro' : 'participantes');
    setModalSection(smartSection);
    setSelectedRound(resolveInitialRoundKeyForCat(tournament, firstCat));
  };

  const handleOpenPaymentModal = (tournament) => {
    if (!currentUser) {
      if (onNotify) onNotify('Inicia sesión para solicitar tu inscripción.', 'info');
      if (onOpenAuth) onOpenAuth('login');
      return;
    }
    const pro = getTournamentProConfig(tournament, playersMap);
    if (pro.inscriptionDeadline) {
      const dl = computeDaysLeftInfo(pro.inscriptionDeadline);
      if (dl?.expired) {
        triggerHaptic('warning');
        if (onNotify) onNotify('Las inscripciones de este torneo ya cerraron.', 'warning');
        return;
      }
    }
    triggerHaptic('medium');
    const myCatName = getCategoryByPoints(currentUser.points).name;
    setChosenCategory(myCatName);
    if (currentUser.isTutorOnly) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Cambia al perfil juvenil de tu hijo en Perfil para inscribirlo.', 'warning');
      return;
    }
    const eligibleCats = pro.categories.filter(
      (c) => evaluateCategoryEligibility(c, currentUser, tournament, playersMap).allowed
    );
    if (!isPlayerCalibrating(currentUser) && eligibleCats.length === 0) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(
          `No hay categorías abiertas disponibles para tu nivel (${myCatName}) en este torneo.`,
          'warning'
        );
      }
      return;
    }
    const primaryEligible =
      eligibleCats.find(
        (c) => evaluateCategoryEligibility(c, currentUser, tournament, playersMap).isPrimary
      ) || eligibleCats[0];
    setChosenCategoriesMulti(primaryEligible ? [primaryEligible.id] : []);
    setLastWhatsappUrl('');
    setPaymentTournamentId(tournament.id);
  };

  const handleCopyText = async (text, label) => {
    triggerHaptic('light');
    try {
      await navigator.clipboard.writeText(text);
      if (onNotify) onNotify(`${label} copiado.`, 'success');
    } catch {
      if (onNotify) onNotify(`${label}: ${text}`, 'info');
    }
  };

  const handleSendPaymentVoucher = () => {
    if (!paymentTournament || !currentUser) return;
    const pro = getTournamentProConfig(paymentTournament, playersMap);
    const rawPicked =
      chosenCategoriesMulti.length > 0
        ? chosenCategoriesMulti
        : [pro.categories[0]?.id || 'cat-main'];
    const pickedIds = rawPicked.filter((cid) => {
      const cObj = pro.categories.find((c) => c.id === cid);
      return cObj ? evaluateCategoryEligibility(cObj, currentUser, paymentTournament, playersMap).allowed : false;
    });
    if (pickedIds.length === 0) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify('Selecciona al menos una categoría habilitada para tu ranking y división.', 'warning');
      }
      return;
    }
    const pickedLabels = pro.categories
      .filter((c) => pickedIds.includes(c.id))
      .map((c) => c.label);
    const totalFee = (Number(paymentTournament.entryFee) || 0) * Math.max(1, pickedIds.length);

    const nextCategories = pro.categories.map((c) =>
      pickedIds.includes(c.id)
        ? {
            ...c,
            pendingPaymentIds: Array.from(new Set([...(c.pendingPaymentIds || []), currentUser.id])),
          }
        : c
    );

    const updatedTournament = {
      ...paymentTournament,
      pendingPaymentIds: Array.from(
        new Set([...(paymentTournament.pendingPaymentIds || []), currentUser.id])
      ),
      bracketResults: {
        ...(paymentTournament.bracketResults || {}),
        _pro: {
          ...pro,
          categories: nextCategories,
        },
      },
    };

    if (onRequestTournamentInscription) {
      onRequestTournamentInscription({
        tournamentId: paymentTournament.id,
        playerId: currentUser.id,
        categoryIds: pickedIds,
        category: pickedLabels.join(', ') || chosenCategory,
        amount: totalFee,
      });
    } else if (onSaveTournament) {
      onSaveTournament(updatedTournament);
    } else {
      setLocalPendingMap((prev) => ({
        ...prev,
        [paymentTournament.id]: Array.from(
          new Set([...(prev[paymentTournament.id] || []), currentUser.id])
        ),
      }));
    }

    const payDest =
      pro.paymentConfig?.mode === 'ORGANIZER' && pro.commissionWhatsapp
        ? pro.commissionWhatsapp
        : APP_CONFIG.supportWhatsApp;

    const waMsg = [
      `Hola organización de ${pro.organizerName || 'TOTAL TENIS'}, solicito validación de mi inscripción:`,
      `• Torneo: ${paymentTournament.name}`,
      `• Jugador: ${currentUser.name} (${currentUser.credentialId || 'Socio'})`,
      `• Categoría(s): ${pickedLabels.join(', ') || chosenCategory}`,
      `• Monto abonado: S/ ${totalFee}.00`,
      'Adjunto la constancia de mi Yape / Plin / Depósito.',
    ].join('\n');

    if (totalFee === 0) {
      triggerHaptic('success');
      if (onNotify) {
        onNotify('¡Solicitud gratuita registrada! El Director confirmará tu cupo en el cuadro.', 'success');
      }
      setPaymentTournamentId(null);
      return;
    }

    const waUrl = buildWhatsappLink(payDest, waMsg);
    setLastWhatsappUrl(waUrl);
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    triggerHaptic('success');
    if (onNotify) {
      onNotify('Solicitud en "Pago en Verificación". Te confirmaremos al validar.', 'success');
    }
    setPaymentTournamentId(null);
  };

  const handleCancelMyPendingRequest = (tournament) => {
    if (!tournament || !currentUser?.id) return;
    if (onCancelTournamentInscription) {
      onCancelTournamentInscription(tournament.id, currentUser.id);
      return;
    }
    const pro = getTournamentProConfig(tournament, playersMap);
    const nextCats = pro.categories.map((c) => ({
      ...c,
      pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== currentUser.id),
    }));
    const allPending = Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || [])));
    persistTournamentUpdate({
      ...tournament,
      pendingPaymentIds: allPending,
      bracketResults: {
        ...(tournament.bracketResults || {}),
        _pro: { ...pro, categories: nextCats },
      },
    });
    triggerHaptic('info');
    if (onNotify) onNotify('Tu solicitud pendiente fue cancelada. Ya puedes elegir otra categoría.', 'info');
  };

  const handleJoinCategoryWaitlist = (catId) => {
    if (!selectedTournament || !activePro || !currentUser?.id) return;
    const nextCats = activePro.categories.map((c) =>
      c.id === catId
        ? { ...c, waitlistIds: Array.from(new Set([...(c.waitlistIds || []), currentUser.id])) }
        : c
    );
    persistTournamentUpdate({
      ...selectedTournament,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    });
    triggerHaptic('success');
    if (onNotify) onNotify('Te anotamos en la Lista de Espera de esta categoría.', 'success');
  };

  const handleDirectorManualEnroll = () => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    const pid = manualEnrollPlayerId;
    if (!pid || !playersMap[pid]) return;
    if (activeCategoryObj.drawLocked) {
      if (onNotify) onNotify('La categoría ya fue sorteada. Usa Reemplazar Suplente si alguien se retiró.', 'warning');
      return;
    }
    const pl = playersMap[pid];
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? {
            ...c,
            participantsIds: Array.from(new Set([...(c.participantsIds || []), pid])),
            pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== pid),
            waitlistIds: (c.waitlistIds || []).filter((id) => id !== pid),
            enrolledPointsMap: { ...(c.enrolledPointsMap || {}), [pid]: Number(pl.points) || 0 },
          }
        : c
    );
    const allApproved = Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || [])));
    const allPending = Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || [])));
    const nextSnaps = {
      ...(activePro.playerSnapshots || {}),
      [pid]: { name: pl.name, avatar: pl.avatar || '', points: Number(pl.points) || 0 },
    };
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: allApproved,
      pendingPaymentIds: allPending,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    setManualEnrollPlayerId('');
    triggerHaptic('success');
    if (onNotify) onNotify(`${pl.name} inscrito manualmente en ${activeCategoryObj.label}.`, 'success');
  };

  const handleDirectorReplaceWithAlternate = (oldPlayerId, newPlayerId) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    if (!oldPlayerId || !newPlayerId || !playersMap[newPlayerId]) return;
    const newPl = playersMap[newPlayerId];
    const nextSlots = Array.isArray(activeCategoryObj.drawSlots)
      ? activeCategoryObj.drawSlots.map((tok) => (tok === oldPlayerId ? newPlayerId : tok))
      : null;
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? {
            ...c,
            drawSlots: nextSlots,
            participantsIds: Array.from(
              new Set([
                ...(c.participantsIds || []).filter((id) => id !== oldPlayerId),
                newPlayerId,
              ])
            ),
            waitlistIds: (c.waitlistIds || []).filter((id) => id !== newPlayerId),
            enrolledPointsMap: { ...(c.enrolledPointsMap || {}), [newPlayerId]: Number(newPl.points) || 0 },
          }
        : c
    );
    const allApproved = Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || [])));
    const nextSnaps = {
      ...(activePro.playerSnapshots || {}),
      [newPlayerId]: { name: newPl.name, avatar: newPl.avatar || '', points: Number(newPl.points) || 0 },
    };
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: allApproved,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    setAltReplaceTargetId(null);
    setAltReplaceNewId('');
    triggerHaptic('success');
    if (onNotify) onNotify(`Suplente ${newPl.name} ingresó al cuadro sin alterar los demás cruces.`, 'success');
  };

  const handleToggleCloseCategoryInscriptions = () => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    const nextClosed = !activeCategoryObj.inscriptionsClosed;
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id ? { ...c, inscriptionsClosed: nextClosed } : c
    );
    persistTournamentUpdate({
      ...selectedTournament,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    });
    triggerHaptic('medium');
    if (onNotify) {
      onNotify(
        nextClosed
          ? `Inscripciones cerradas en ${activeCategoryObj.label}.`
          : `Inscripciones reabiertas en ${activeCategoryObj.label}.`,
        'info'
      );
    }
  };

  const handleToggleFinishTournament = () => {
    if (!selectedTournament || !isSelectedDirector) return;
    const nextSt = selectedTournament.status === 'FINISHED' ? 'IN_PLAY' : 'FINISHED';
    persistTournamentUpdate({ ...selectedTournament, status: nextSt });
    if (nextSt === 'FINISHED' && eventAnnouncement?.tournamentId === selectedTournament.id && onSaveEventAnnouncement) {
      onSaveEventAnnouncement({ ...eventAnnouncement, active: false });
    }
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        nextSt === 'FINISHED' ? 'Campeonato marcado como FINALIZADO.' : 'Campeonato reactivado EN CURSO.',
        'success'
      );
    }
  };

  const handleDeleteCurrentTournament = () => {
    if (!selectedTournament || !isSelectedDirector) return;
    if (confirmDeleteTourneyId !== selectedTournament.id) {
      triggerHaptic('warning');
      setConfirmDeleteTourneyId(selectedTournament.id);
      return;
    }
    const delId = selectedTournament.id;
    const delName = selectedTournament.name;
    setConfirmDeleteTourneyId(null);
    setSelectedTournamentId(null);
    if (eventAnnouncement?.tournamentId === delId && onSaveEventAnnouncement) {
      onSaveEventAnnouncement({ ...eventAnnouncement, active: false });
    }
    if (onDeleteTournament) {
      onDeleteTournament(delId);
    }
    triggerHaptic('success');
    if (onNotify) onNotify(`"${delName}" eliminado correctamente.`, 'info');
  };

  const handleLeavePrivateRoom = () => {
    if (!selectedTournament || !activePro || !currentUser?.id) return;
    if (activePro.drawLocked) {
      if (onNotify) onNotify('La sala ya fue sorteada; pide al anfitrión que te retire.', 'warning');
      return;
    }
    const nextCats = activePro.categories.map((c) => ({
      ...c,
      participantsIds: (c.participantsIds || []).filter((id) => id !== currentUser.id),
    }));
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: (selectedTournament.participantsIds || []).filter((id) => id !== currentUser.id),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    });
    setSelectedTournamentId(null);
    triggerHaptic('info');
    if (onNotify) onNotify('Saliste de la sala privada.', 'info');
  };

  const handleExportTournamentCsv = () => {
    if (!selectedTournament || !activePro) return;
    const rows = [['Categoria', 'Jugador', 'Nivel', 'Puntos', 'Club', 'Estado', 'Cuota_S']];
    activePro.categories.forEach((c) => {
      const fee = Number(c.entryFee ?? selectedTournament.entryFee) || 0;
      (c.participantsIds || []).forEach((pid) => {
        const pl = playersMap[pid];
        if (!pl) return;
        rows.push([c.label, pl.name, getCategoryByPoints(pl.points).name, pl.points || 0, pl.clubName || '', 'APROBADO', fee]);
      });
      (c.pendingPaymentIds || []).forEach((pid) => {
        const pl = playersMap[pid];
        if (!pl) return;
        rows.push([c.label, pl.name, getCategoryByPoints(pl.points).name, pl.points || 0, pl.clubName || '', 'PENDIENTE', fee]);
      });
    });
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedTournament.shortName || 'torneo'}-inscritos.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    triggerHaptic('success');
    if (onNotify) onNotify('Excel (.csv) de inscritos y tesorería descargado.', 'success');
  };

  const handlePrintBracketSheet = () => {
    if (!selectedTournament || !activeCategoryObj || !activeBracket) return;
    const htmlRows = activeBracket.roundsOrder
      .map(
        (rd) =>
          `<div style="min-width:190px;margin-right:16px"><h4>${rd.label}</h4>${rd.matches
            .map(
              (m) =>
                `<div style="border:1px solid #333;padding:6px;margin-bottom:8px;border-radius:6px;font-size:12px">
                  <div style="font-size:10px;color:#555">${m.id} ${m.score ? `· <b>${m.score}</b>` : ''}</div>
                  <div>${m.playerA?.isBye ? 'BYE' : m.playerA?.name || m.fallbackSourceA || 'Por definir'}</div>
                  <div>${m.playerB?.isBye ? 'BYE' : m.playerB?.name || m.fallbackSourceB || 'Por definir'}</div>
                </div>`
            )
            .join('')}</div>`
      )
      .join('');
    const w = window.open('', '_blank', 'width=960,height=700');
    if (!w) return;
    w.document.write(
      `<html><head><title>${selectedTournament.name} - ${activeCategoryObj.label}</title></head><body style="font-family:sans-serif;padding:20px"><h2>${selectedTournament.name} · ${activeCategoryObj.label}</h2><p>${selectedTournament.clubName} · ${selectedTournament.dateLabel}</p><div style="display:flex;align-items:flex-start">${htmlRows}</div><script>window.print();</script></body></html>`
    );
    w.document.close();
  };

  const handleLaunchMasterTop8Tournament = () => {
    if (!isAdmin) return;
    if (masterTop8Qualifiers.length < 4) {
      if (onNotify) onNotify('Se necesitan al menos 4 jugadores clasificados en la carrera para lanzar el Master.', 'warning');
      return;
    }
    const qIds = masterTop8Qualifiers.map((r) => r.player.id);
    const drawRes = generateOfficialCategoryDraw(qIds, playersMap, 8, 'SEEDED_RANDOM', 'GROUP_STAGE');
    const snaps = {};
    masterTop8Qualifiers.forEach((r) => {
      snaps[r.player.id] = { name: r.player.name, avatar: r.player.avatar || '', points: Number(r.player.points) || 0 };
    });
    const masterTourney = {
      id: `master-top8-${safeSnapshots.year || new Date().getFullYear()}`,
      name: `Master Top 8 Oficial · ${safeSnapshots.year || new Date().getFullYear()}`,
      shortName: `Master Top 8 ${safeSnapshots.year || new Date().getFullYear()}`,
      clubId: clubs[0]?.id || 'club-country',
      clubName: 'Sede Oficial TOTAL TENIS',
      surface: 'Arcilla',
      status: 'IN_PLAY',
      dateLabel: `DIC ${safeSnapshots.year || new Date().getFullYear()}`,
      categoryLabel: masterDivFilter === 'ALL' ? 'Top 8 General' : `Top 8 ${masterDivFilter}`,
      drawSize: 8,
      minPlayersForDraw: 4,
      entryFee: 0,
      includesBalls: true,
      hasConsolation: false,
      includesItems: ['Inscripción gratuita por mérito anual', '2 Grupos de 4 + Gran Final'],
      banner: ASSETS.torneoMasterTop8,
      bannerUrl: ASSETS.torneoMasterTop8,
      prizes: { trophy: 'Copa Mayor de Maestro TOTAL TENIS', points: 'Evento Oficial de Maestros' },
      participantsIds: qIds,
      pendingPaymentIds: [],
      bracketResults: {
        _pro: {
          visibility: 'PUBLIC',
          discipline: 'SINGLES',
          organizerName: 'TOTAL TENIS · Circuito Oficial',
          modality: 'PRESENCIAL',
          matchFormat: 'BEST_3',
          playerSnapshots: snaps,
          categories: [
            {
              id: 'cat-master',
              label: masterDivFilter === 'ALL' ? 'Master Top 8' : `Master ${masterDivFilter}`,
              drawSize: 8,
              entryFee: 0,
              matchFormat: 'BEST_3',
              stageMode: 'GROUP_STAGE',
              groups: drawRes.groups,
              drawLocked: true,
              drawMethod: 'SEEDED_RANDOM',
              drawSeededAt: drawRes.seededAt,
              drawSlots: drawRes.slots,
              seedMap: drawRes.seedMap,
              participantsIds: qIds,
              pendingPaymentIds: [],
            },
          ],
          matches: {},
          gallery: [],
          createdAt: new Date().toISOString(),
        },
      },
    };
    persistTournamentUpdate(masterTourney);
    setActiveTab('torneos');
    handleOpenTournamentModal(masterTourney, 'cuadro', 'cat-master');
    triggerHaptic('success');
    if (onNotify) onNotify('¡Master Top 8 Oficial lanzado en vivo con Grupos A y B!', 'success');
  };

  // Unirse a Sala Privada por código estilo videojuego (TT-XXXX)
  const handleJoinPrivateByCode = (rawCode) => {
    const clean = String(rawCode || joinCodeInput || '')
      .trim()
      .toUpperCase();
    if (!clean) {
      if (onNotify) onNotify('Ingresa el código de la sala (ej. TT-4829).', 'info');
      return;
    }
    if (!currentUser) {
      if (onNotify) onNotify('Inicia sesión para unirte a una sala privada.', 'info');
      if (onOpenAuth) onOpenAuth('login');
      return;
    }

    const target = privateTournaments.find(
      (t) => getTournamentProConfig(t).accessCode === clean
    );
    if (!target) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`No encontramos ninguna sala activa con la clave "${clean}".`, 'warning');
      return;
    }

    const pro = getTournamentProConfig(target);
    const cat = pro.categories[0];
    const enrolled = Array.isArray(cat?.participantsIds) ? cat.participantsIds : [];

    if (enrolled.includes(currentUser.id)) {
      setJoinCodeInput('');
      handleOpenTournamentModal(target, 'cuadro');
      if (onNotify) onNotify(`Ya estás dentro de "${target.name}".`, 'info');
      return;
    }

    if (pro.drawLocked || target.status === 'IN_PLAY' || target.status === 'FINISHED') {
      triggerHaptic('warning');
      handleOpenTournamentModal(target, 'cuadro');
      if (onNotify) onNotify('Esta sala ya sorteó sus llaves. Puedes ver los resultados en vivo.', 'info');
      return;
    }

    if (enrolled.length >= (Number(cat?.drawSize) || 16)) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Esta sala privada ya alcanzó su cupo máximo.', 'warning');
      return;
    }

    const nextIds = Array.from(new Set([...enrolled, currentUser.id]));
    const updated = {
      ...target,
      participantsIds: nextIds,
      bracketResults: {
        ...(target.bracketResults || {}),
        _pro: {
          ...pro,
          categories: pro.categories.map((c, idx) =>
            idx === 0 ? { ...c, participantsIds: nextIds } : c
          ),
        },
      },
    };

    persistTournamentUpdate(updated);
    setJoinCodeInput('');
    triggerHaptic('success');
    handleOpenTournamentModal(updated, 'participantes');
    if (onNotify) onNotify(`¡Ingresaste a "${target.name}" con éxito!`, 'success');
  };

  // Auto-unirse si llega por enlace ?sala=TT-XXXX
  useEffect(() => {
    if (!deepLinkPrivateCode || !currentUser?.id) return;
    setActiveTab('privadas');
    setJoinCodeInput(deepLinkPrivateCode);
    const exists = privateTournaments.some(
      (t) => getTournamentProConfig(t).accessCode === deepLinkPrivateCode.toUpperCase()
    );
    if (exists) {
      handleJoinPrivateByCode(deepLinkPrivateCode);
      if (onConsumeTournamentDeepLink) onConsumeTournamentDeepLink();
    }
  }, [deepLinkPrivateCode, currentUser?.id, privateTournaments.length]);

  // Guardar parche de partido en vivo / validación Director / asignación de Árbitro
  const handleSaveProMatchPatch = (compositeKey, matchPatch, metaOpts = {}) => {
    if (!selectedTournament || !activePro) return;
    let baseMatches = activePro.matches || {};
    if (metaOpts.cascadeReset && metaOpts.catId && metaOpts.editedMatchId) {
      baseMatches = clearDownstreamMatchesForEdit(baseMatches, metaOpts.catId, metaOpts.editedMatchId);
    }
    const prevMatch = baseMatches[compositeKey] || {};
    const nextMatch = { ...prevMatch, ...matchPatch, updatedAt: new Date().toISOString() };
    const nextMatches = { ...baseMatches, [compositeKey]: nextMatch };

    const isFinalFinish = compositeKey.endsWith('__FINAL') && nextMatch.status === 'FINISHED';
    const activeCatsForFinish = activePro.categories.filter(
      (c) => (c.participantsIds || []).length >= 2 || c.drawLocked
    );
    const allActiveCatsFinished =
      activeCatsForFinish.length > 0 &&
      activeCatsForFinish.every((c) => {
        const fin = nextMatches[`${c.id}__FINAL`];
        return Boolean(fin && fin.status === 'FINISHED' && fin.winnerSide);
      });
    const nextStatus =
      isFinalFinish && allActiveCatsFinished
        ? 'FINISHED'
        : selectedTournament.status === 'OPEN' &&
          (nextMatch.status === 'IN_PLAY' || nextMatch.status === 'FINISHED')
        ? 'IN_PLAY'
        : selectedTournament.status;

    const updated = {
      ...selectedTournament,
      status: nextStatus,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: {
          ...activePro,
          matches: nextMatches,
        },
      },
    };
    persistTournamentUpdate(updated);
    if (
      metaOpts.notifyAdvance &&
      !isPrivateTournament(selectedTournament) &&
      onTournamentMatchOfficialResult &&
      metaOpts.winnerId &&
      metaOpts.loserId
    ) {
      const catId = compositeKey.split('__')[0];
      const catObj = activePro.categories.find((c) => c.id === catId);
      const gemRewards = catObj?.gemRewards || activePro.gemRewards || { champion: 0, finalist: 0 };
      onTournamentMatchOfficialResult({
        tournamentId: selectedTournament.id,
        tournamentName: selectedTournament.name,
        categoryId: catId,
        categoryLabel: catObj?.label || '',
        matchKey: compositeKey,
        matchId: metaOpts.matchObj?.id || compositeKey.split('__')[1] || '',
        isFinal: isFinalFinish,
        isWalkover: Boolean(metaOpts.isWalkover),
        winnerId: metaOpts.winnerId,
        loserId: metaOpts.loserId,
        scoreSummary: metaOpts.scoreSummary || nextMatch.score || '',
        gemRewards,
      });
    }
  };

  // Aprobar pago / participante en la categoría activa (Director o Admin · escritura atómica única)
  const handleDirectorApprovePlayerInCategory = (playerId, catId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    if (onAdminApproveInscription && !isPrivateTournament(selectedTournament)) {
      onAdminApproveInscription(selectedTournament.id, playerId, catId);
      return;
    }
    const nextCats = activePro.categories.map((c) => {
      if (c.id !== catId) return c;
      return {
        ...c,
        pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId),
        participantsIds: Array.from(new Set([...(c.participantsIds || []), playerId])),
      };
    });
    const allApproved = Array.from(
      new Set(nextCats.flatMap((c) => c.participantsIds || []))
    );
    const allPending = Array.from(
      new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))
    );

    const updated = {
      ...selectedTournament,
      participantsIds: allApproved,
      pendingPaymentIds: allPending,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    };
    persistTournamentUpdate(updated);
    if (onNotify) {
      onNotify('Participante aprobado en la categoría.', 'success');
    }
  };

  // Expulsar participante en Sala Privada antes del sorteo (anti-colados)
  const handleKickPrivateParticipant = (playerId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    const nextCats = activePro.categories.map((c) => ({
      ...c,
      participantsIds: (c.participantsIds || []).filter((id) => id !== playerId),
    }));
    const updated = {
      ...selectedTournament,
      participantsIds: (selectedTournament.participantsIds || []).filter((id) => id !== playerId),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    };
    persistTournamentUpdate(updated);
    triggerHaptic('medium');
    if (onNotify) onNotify('Jugador retirado de la sala privada.', 'info');
  };

  // Rechazar pago pendiente en la categoría activa (Director o Admin)
  const handleDirectorRejectPlayerInCategory = (playerId, catId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    if (onAdminRejectInscription && !isPrivateTournament(selectedTournament)) {
      onAdminRejectInscription(selectedTournament.id, playerId, catId);
      return;
    }
    const nextCats = activePro.categories.map((c) =>
      c.id === catId
        ? { ...c, pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId) }
        : c
    );
    const allPending = Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || [])));
    const updated = {
      ...selectedTournament,
      pendingPaymentIds: allPending,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    };
    persistTournamentUpdate(updated);
    triggerHaptic('medium');
    if (onNotify) onNotify('Solicitud de inscripción rechazada.', 'info');
  };

  // Retirar inscrito de una categoría antes de su sorteo (Oficial o Privada)
  const handleDirectorRemovePlayerFromCategory = (playerId, catId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    const catObj = activePro.categories.find((c) => c.id === catId);
    if (catObj?.drawLocked) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Esta categoría ya fue sorteada; reabre inscripciones si aún no hay partidos jugados.', 'warning');
      return;
    }
    const nextCats = activePro.categories.map((c) =>
      c.id === catId
        ? {
            ...c,
            participantsIds: (c.participantsIds || []).filter((id) => id !== playerId),
            pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId),
          }
        : c
    );
    const allApproved = Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || [])));
    const allPending = Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || [])));
    const updated = {
      ...selectedTournament,
      participantsIds: allApproved,
      pendingPaymentIds: allPending,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    };
    persistTournamentUpdate(updated);
    triggerHaptic('medium');
    if (onNotify) onNotify('Jugador retirado de la categoría.', 'info');
  };

  // Mover inscrito de una categoría a otra antes del sorteo (ej. corregir a su categoría real)
  const handleDirectorMovePlayerCategory = (playerId, fromCatId, toCatId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector || !toCatId || fromCatId === toCatId) return;
    const fromCat = activePro.categories.find((c) => c.id === fromCatId);
    const toCat = activePro.categories.find((c) => c.id === toCatId);
    if (!fromCat || !toCat) return;
    if (fromCat.drawLocked || toCat.drawLocked) {
      triggerHaptic('warning');
      if (onNotify) onNotify('No se puede mover entre categorías ya sorteadas.', 'warning');
      return;
    }
    const toRealCount = (toCat.participantsIds || []).filter((id) => Boolean(playersMap[id])).length;
    if (toRealCount >= (Number(toCat.drawSize) || 16)) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`La categoría ${toCat.label} ya está llena.`, 'warning');
      return;
    }
    const nextCats = activePro.categories.map((c) => {
      if (c.id === fromCatId) {
        return {
          ...c,
          participantsIds: (c.participantsIds || []).filter((id) => id !== playerId),
        };
      }
      if (c.id === toCatId) {
        return {
          ...c,
          pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId),
          participantsIds: Array.from(new Set([...(c.participantsIds || []), playerId])),
        };
      }
      return c;
    });
    const allApproved = Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || [])));
    const allPending = Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || [])));
    const updated = {
      ...selectedTournament,
      participantsIds: allApproved,
      pendingPaymentIds: allPending,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    };
    persistTournamentUpdate(updated);
    triggerHaptic('success');
    if (onNotify) onNotify(`Jugador movido a ${toCat.label}.`, 'success');
  };

  const handleGenerateDrawPreview = (methodOverride = null, stageOverride = null) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    const validIds = (activeCategoryObj.participantsIds || []).filter((id) => Boolean(playersMap[id]));
    if (validIds.length < 3) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`Se necesitan mínimo 3 jugadores inscritos en ${activeCategoryObj.label} (Triangular) o 4+ (Llaves).`, 'warning');
      return;
    }
    if (activeBracket && activeBracket.playedMatchesCount > 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Esta categoría ya tiene partidos jugados y no puede re-sortearse.', 'warning');
      return;
    }
    const method = methodOverride || drawMethodMode || 'SEEDED_RANDOM';
    const stage = stageOverride || drawStageMode || 'KNOCKOUT';
    const previewRes = generateOfficialCategoryDraw(
      validIds,
      playersMap,
      activeCategoryObj.drawSize,
      method,
      stage
    );
    setDrawPreview({ catId: activeCategoryObj.id, result: previewRes });
    triggerHaptic('light');
  };

  const handleDrawAndStartCategory = (methodOverride = null, explicitResult = null) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    const validIds = (activeCategoryObj.participantsIds || []).filter((id) => Boolean(playersMap[id]));
    if (validIds.length < 3) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`Se necesitan mínimo 3 jugadores inscritos en ${activeCategoryObj.label} para sortear.`, 'warning');
      return;
    }
    if (activeBracket && activeBracket.playedMatchesCount > 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Esta categoría ya tiene partidos jugados y no puede re-sortearse.', 'warning');
      return;
    }
    const method = methodOverride || drawMethodMode || 'SEEDED_RANDOM';
    const drawResult =
      explicitResult ||
      generateOfficialCategoryDraw(
        validIds,
        playersMap,
        activeCategoryObj.drawSize,
        method,
        drawStageMode
      );
    const nextSnaps = { ...(activePro.playerSnapshots || {}) };
    validIds.forEach((pid) => {
      const pl = playersMap[pid];
      if (pl) {
        nextSnaps[pid] = { name: pl.name, avatar: pl.avatar || '', points: Number(pl.points) || 0 };
      }
    });
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? {
            ...c,
            drawLocked: true,
            stageMode: drawResult.stageMode || 'KNOCKOUT',
            groups: drawResult.groups || [],
            drawMethod: drawResult.method,
            drawSeededAt: drawResult.seededAt,
            drawSlots: drawResult.slots,
            seedMap: drawResult.seedMap,
          }
        : c
    );
    const allCatsLocked = nextCats.every((c) => Boolean(c.drawLocked));
    const updated = {
      ...selectedTournament,
      status: selectedTournament.status === 'FINISHED' ? 'FINISHED' : 'IN_PLAY',
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: {
          ...activePro,
          playerSnapshots: nextSnaps,
          drawLocked: activePro.visibility === 'PRIVATE' ? true : allCatsLocked,
          categories: nextCats,
        },
      },
    };
    persistTournamentUpdate(updated);
    setDrawPreview(null);
    triggerHaptic('success');
    const firstKey =
      drawResult.stageMode === 'GROUP_STAGE'
        ? drawResult.groups?.[0]?.id || 'G1'
        : drawResult.drawSize === 32
        ? 'R32'
        : drawResult.drawSize === 4
        ? 'SF'
        : drawResult.drawSize === 8
        ? 'QF'
        : 'R16';
    setSelectedRound(firstKey);
    setModalSection('cuadro');
    if (onNotify) {
      onNotify(
        `¡Cuadro oficial de ${activeCategoryObj.label} publicado! (${validIds.length} jugadores · ${
          drawResult.stageMode === 'GROUP_STAGE'
            ? 'Fase de Grupos / Triangular'
            : drawResult.method === 'PURE_RANDOM'
            ? 'Azar puro'
            : 'Cabezas de serie + Azar'
        }).`,
        'success'
      );
    }
  };

  // Reabrir inscripciones de SOLO esta categoría (solo permitido si 0 partidos jugados)
  const handleReopenCategoryInscriptions = () => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    if (activeBracket && activeBracket.playedMatchesCount > 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('No se puede reabrir: ya existen partidos jugados en esta categoría.', 'warning');
      return;
    }
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? {
            ...c,
            drawLocked: false,
            drawSlots: null,
            drawMethod: '',
            drawSeededAt: null,
            seedMap: {},
          }
        : c
    );
    const anyStillDrawn = nextCats.some((c) => Boolean(c.drawLocked));
    const updated = {
      ...selectedTournament,
      status: anyStillDrawn ? 'IN_PLAY' : 'OPEN',
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: {
          ...activePro,
          drawLocked: false,
          categories: nextCats,
        },
      },
    };
    persistTournamentUpdate(updated);
    triggerHaptic('info');
    if (onNotify) onNotify(`Inscripciones reabiertas en ${activeCategoryObj.label}.`, 'info');
  };

  // Actualizar fecha límite por ronda (Director / Admin)
  const handleUpdateRoundDeadline = (roundKey, dateIso) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? { ...c, roundDeadlines: { ...(c.roundDeadlines || {}), [roundKey]: dateIso } }
        : c
    );
    persistTournamentUpdate({
      ...selectedTournament,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    });
  };

  // Subir foto a Galería del Torneo (Director / Admin)
  const handleUploadTournamentPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedTournament || !activePro) return;
    setUploadingGalleryPhoto(true);
    try {
      const url = await uploadCompressedMedia(
        file,
        'tournaments',
        `tn-gal-${selectedTournament.id}-${Date.now()}`
      );
      if (url) {
        const prevCount = (activePro.gallery || []).length;
        const nextGallery = [
          { url, caption: `${selectedTournament.shortName} · Foto oficial` },
          ...(activePro.gallery || []),
        ].slice(0, 16);
        if (prevCount >= 16 && onNotify) {
          onNotify('Límite de 16 fotos alcanzado: se reemplazó la más antigua.', 'info');
        }
        persistTournamentUpdate({
          ...selectedTournament,
          bracketResults: {
            ...(selectedTournament.bracketResults || {}),
            _pro: { ...activePro, gallery: nextGallery },
          },
        });
        triggerHaptic('success');
        if (onNotify) onNotify('Foto añadida a la galería del torneo.', 'success');
      }
    } catch {
      if (onNotify) onNotify('No pudimos subir esa foto.', 'warning');
    } finally {
      setUploadingGalleryPhoto(false);
      e.target.value = '';
    }
  };

  const handleDeleteTournamentPhoto = (idxToRemove) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    const nextGallery = (activePro.gallery || []).filter((_, i) => i !== idxToRemove);
    persistTournamentUpdate({
      ...selectedTournament,
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, gallery: nextGallery },
      },
    });
    triggerHaptic('info');
    if (onNotify) onNotify('Foto eliminada de la galería.', 'info');
  };

  const handleAdminPickWinner = (matchId, side) => {
    if (!isAdmin || !selectedTournament) return;
    const score = '6-4, 6-3';
    if (onAdminUpdateBracketResult) {
      onAdminUpdateBracketResult(selectedTournament.id, matchId, { winnerSide: side, score });
    } else {
      setLocalBracketOverrides((prev) => ({
        ...prev,
        [selectedTournament.id]: { ...(prev[selectedTournament.id] || {}), [matchId]: { winnerSide: side, score } },
      }));
    }
    if (onNotify) onNotify(`Resultado validado en llave ${matchId}.`, 'success');
  };

  const getUserTournamentStatus = (t) => {
    if (!currentUser?.id) return 'NONE';
    const summary = getTournamentEnrollmentSummary(t, playersMap);
    if (summary.enrolledIds.includes(currentUser.id) || (t.participantsIds || []).includes(currentUser.id)) {
      return 'ENROLLED';
    }
    if (summary.pendingIds.includes(currentUser.id) || (t.pendingPaymentIds || []).includes(currentUser.id)) {
      return 'PENDING_PAYMENT';
    }
    return 'NONE';
  };

  const progressPct = Math.min(100, Math.round(((Number(safeSnapshots.currentSeason) || 1) / 4) * 100));
  const activeTabIdx =
    activeTab === 'torneos' ? 0 : activeTab === 'privadas' ? 1 : activeTab === 'master' ? 2 : 3;

  return (
    <section
      className={`tt-torneos-view ${theme === 'light' ? 'is-light' : 'is-dark'}`}
      aria-label="Torneos Oficiales y Master Top 8 TOTAL TENIS"
    >
      <header className="tt-season-strip">
        <div className="tt-sp-top">
          <div>
            <span className="tt-sp-eyebrow">
              CIRCUITO {safeSnapshots.year} · TEMPORADA {safeSnapshots.currentSeason}/4
              {currentSeasonObj?.period ? ` · ${currentSeasonObj.period}` : ''}
            </span>
            <h1 className="tt-sp-title">GIRA Y TORNEOS</h1>
          </div>
          <span className="tt-sp-pct-pill">{progressPct}% DEL AÑO</span>
        </div>

        <div className="tt-swings-track" aria-label="Avance de las 4 Giras">
          {SEASON_SWINGS.map((sw) => {
            const isDone = sw.season < Number(safeSnapshots.currentSeason);
            const isActive = sw.season === Number(safeSnapshots.currentSeason);
            return (
              <div key={sw.id} className={`tt-swing-step ${isDone ? 'is-done' : isActive ? 'is-active' : ''}`}>
                <div className="tt-swing-bar" />
                <strong>{sw.name}</strong>
              </div>
            );
          })}
        </div>
      </header>

      <div className="tt-tn-subtabs is-four" role="tablist" aria-label="Secciones de Torneos">
        <span
          className={`tt-tn-subtab-slider is-four ${activeTab === 'master' ? 'is-champagne' : ''}`}
          aria-hidden="true"
          style={{ transform: `translateX(${activeTabIdx * 100}%)` }}
        />
        <button type="button" role="tab" aria-selected={activeTab === 'torneos'} className={`tt-tn-subtab ${activeTab === 'torneos' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setActiveTab('torneos'); }}>
          Oficiales
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'privadas'} className={`tt-tn-subtab ${activeTab === 'privadas' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setActiveTab('privadas'); }}>
          Privadas
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'master'} className={`tt-tn-subtab is-champagne ${activeTab === 'master' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('medium'); setActiveTab('master'); }}>
          Master Top 8
        </button>
        <button type="button" role="tab" aria-selected={activeTab === 'fama'} className={`tt-tn-subtab ${activeTab === 'fama' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setActiveTab('fama'); }}>
          Salón Fama
        </button>
      </div>

      {/* VISTA 1: TORNEOS OFICIALES (MULTI-CATEGORÍA + FILTROS + CONTROL ADMIN) */}
      {activeTab === 'torneos' && (
        <div key="tn-list" className="tt-tn-stack tt-tn-panel-reveal">
          {isAdmin && (
            <div className="tt-tn-admin-box">
              <span className="tt-tn-admin-kicker">
                SOLO ADMIN · LOS JUGADORES NO VEN ESTOS BOTONES
              </span>
              <div className="tt-tn-admin-bar">
                <button
                  type="button"
                  className="tt-btn tt-btn-primary tt-btn-sm"
                  style={{ flex: 1.2 }}
                  onClick={() => {
                    triggerHaptic('medium');
                    setEditingTournamentObj(null);
                    setDuplicateTournamentObj(null);
                    setPublishOfficialOpen(true);
                  }}
                >
                  + Publicar Campeonato Oficial
                </button>
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => {
                    triggerHaptic('light');
                    setEventEditorOpen(true);
                  }}
                >
                  {eventAnnouncement?.active ? '● Pop-up Activo' : 'Pop-up Evento'}
                </button>
              </div>
            </div>
          )}

          <div className="tt-hof-filters" role="tablist" aria-label="Filtrar torneos por estado">
            {[
              { id: 'ALL', label: `Todos (${officialTournaments.length})` },
              {
                id: 'IN_PLAY',
                label: `En Curso (${officialTournaments.filter((x) => x.status === 'IN_PLAY').length})`,
              },
              {
                id: 'OPEN',
                label: `Inscripciones (${
                  officialTournaments.filter((x) => isTournamentAcceptingInscriptions(x)).length
                })`,
              },
              {
                id: 'FINISHED',
                label: `Finalizados (${officialTournaments.filter((x) => x.status === 'FINISHED').length})`,
              },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`tt-hof-chip ${officialFilter === f.id ? 'is-active' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setOfficialFilter(f.id);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filteredOfficialTournaments.length === 0 ? (
            <EmptyStateCard
              theme={theme}
              title="Sin campeonatos en este estado"
              description="Cambia el filtro para ver todos los torneos oficiales del circuito."
              actionLabel="Ver todos"
              onAction={() => setOfficialFilter('ALL')}
            />
          ) : (
          <div className="tt-tournaments-grid">
            {filteredOfficialTournaments.map((t, idx) => {
              const tPro = getTournamentProConfig(t, playersMap);
              const tSummary = getTournamentEnrollmentSummary(t, playersMap);
              const tFmt = MATCH_FORMATS[tPro.matchFormat]?.shortLabel || '';
              const club = getClubById(clubs, t.clubId);
              const catStats = tPro.categories.map((c) => {
                const bd = tSummary.categoryBreakdown.find((x) => x.id === c.id) || {
                  id: c.id,
                  label: c.label,
                  drawSize: Number(c.drawSize) || Number(t.drawSize) || 16,
                  enrolledCount: 0,
                  spotsLeft: Number(c.drawSize) || 16,
                  fillPct: 0,
                  drawLocked: Boolean(c.drawLocked),
                  state: 'OPEN',
                };
                const elig = evaluateCategoryEligibility(c, currentUser, t, playersMap);
                return {
                  ...bd,
                  elig,
                  userEnrolled: Boolean(currentUser?.id && (c.participantsIds || []).includes(currentUser.id)),
                  userPending: Boolean(currentUser?.id && (c.pendingPaymentIds || []).includes(currentUser.id)),
                };
              });
              const myEnrolledCats = catStats.filter((c) => c.userEnrolled);
              const myPendingCats = catStats.filter((c) => c.userPending);
              const myEligibleOpenCats = catStats.filter((c) => c.elig.allowed);
              const focusCat =
                myEnrolledCats[0] ||
                myPendingCats[0] ||
                catStats.find((c) => c.elig.isPrimary) ||
                myEligibleOpenCats[0] ||
                (catStats.length === 1 ? catStats[0] : null);
              const isMultiCat = catStats.length > 1;
              const enrolledCount = focusCat ? focusCat.enrolledCount : tSummary.enrolledCount;
              const totalCapacity = focusCat ? focusCat.drawSize : tSummary.totalCapacity;
              const spotsLeft = focusCat ? focusCat.spotsLeft : tSummary.spotsLeft;
              const fillPct = focusCat ? focusCat.fillPct : tSummary.fillPct;
              const canEnrollAny = currentUser
                ? myEligibleOpenCats.length > 0
                : tSummary.openCategoriesCount > 0;
              const userStatus = getUserTournamentStatus(t);
              const statusChip =
                t.status === 'IN_PLAY'
                  ? { label: 'EN CURSO', cls: 'is-live' }
                  : t.status === 'OPEN'
                  ? { label: 'INSCRIPCIONES ABIERTAS', cls: 'is-open' }
                  : t.status === 'FINISHED'
                  ? { label: 'FINALIZADO', cls: 'is-done' }
                  : { label: 'PRÓXIMAMENTE', cls: 'is-soon' };

              return (
                <article key={t.id} className="tt-tcard" style={{ '--tn-delay': `${idx * 65}ms` }}>
                  <div className="tt-tcard-hero" onClick={() => handleOpenTournamentModal(t, 'cuadro')}>
                    <SmartImage src={t.banner || t.bannerUrl} fallbackSrc={ASSETS.torneoApertura} alt={t.name} className="tt-tcard-img" />
                    <div className="tt-tcard-scrim" />
                    <div className="tt-tcard-top-badges">
                      <span className={`tt-tcard-status ${statusChip.cls}`}>
                        {statusChip.cls === 'is-live' && <i className="tt-live-tiny" />}
                        {statusChip.label}
                      </span>
                      <span className="tt-tcard-date-glass">{t.dateLabel}</span>
                    </div>
                    <div className="tt-tcard-hero-bottom">
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span className="tt-tcard-surface">{t.surface} · Cuadro de {t.drawSize}</span>
                        <h2 className="tt-tcard-title">{t.name}</h2>
                      </div>
                      {club?.logo && (
                        <div className="tt-tcard-club-logo">
                          <SmartImage src={club.logo} alt={club.shortName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="tt-tcard-body">
                    <div className="tt-tcard-specs-row">
                      <span className="tt-spec-chip is-fee">S/ {t.entryFee}</span>
                      {tFmt && <span className="tt-spec-chip is-ok">{tFmt}</span>}
                      {tPro.modality === 'FLEXIBLE' && <span className="tt-spec-chip">Flexible</span>}
                      {tPro.categories.length > 1 ? (
                        <span className="tt-spec-chip">{tPro.categories.length} categorías</span>
                      ) : (
                        <span className="tt-spec-chip">{t.categoryLabel}</span>
                      )}
                      {t.includesBalls && <span className="tt-spec-chip is-ok">Con pelotas</span>}
                      {t.hasConsolation && <span className="tt-spec-chip">Ronda Consuelo</span>}
                    </div>
                    {tPro.organizerName && (
                      <small className="tt-tcard-org-line">
                        Organiza: <b>{tPro.organizerName}</b>
                        {tPro.directorName ? ` · Dir. ${tPro.directorName.split(' ')[0]}` : ''}
                      </small>
                    )}

                    <div className="tt-spots-box">
                      {isMultiCat ? (
                        <>
                          <div className="tt-spots-head">
                            {focusCat ? (
                              <>
                                <span>
                                  {currentUser ? `Tu cat. (${focusCat.label})` : `Cat. ${focusCat.label}`}:{' '}
                                  <strong>{focusCat.enrolledCount}</strong>/{focusCat.drawSize}
                                </span>
                                <span>
                                  {focusCat.state === 'FINISHED'
                                    ? 'Finalizada'
                                    : focusCat.state === 'IN_PLAY'
                                    ? 'Sorteada · En juego'
                                    : focusCat.spotsLeft > 0
                                    ? `Quedan ${focusCat.spotsLeft}`
                                    : 'Cuadro lleno'}
                                </span>
                              </>
                            ) : (
                              <>
                                <span>
                                  <strong>{tSummary.openCategoriesCount}</strong>/{catStats.length} categorías abiertas
                                </span>
                                <span>{tSummary.enrolledCount} inscritos reales</span>
                              </>
                            )}
                          </div>
                          {focusCat && (
                            <div className="tt-spots-track">
                              <div className="tt-spots-fill" style={{ width: `${focusCat.fillPct}%` }} />
                            </div>
                          )}
                          <div className="tt-card-cats-mini-rail" aria-label="Cupos reales por categoría">
                            {catStats.map((cs) => (
                              <button
                                key={cs.id}
                                type="button"
                                className={`tt-card-cat-mini ${cs.userEnrolled ? 'is-mine' : ''} ${
                                  cs.elig.isPrimary && !cs.userEnrolled ? 'is-primary' : ''
                                } ${cs.state === 'IN_PLAY' ? 'is-drawn' : ''} ${
                                  cs.state === 'FULL' || cs.state === 'FINISHED' ? 'is-closed' : ''
                                } ${currentUser && !cs.elig.allowed && !cs.userEnrolled && !cs.userPending ? 'is-locked' : ''}`}
                                onClick={() => handleOpenTournamentModal(t, 'cuadro', cs.id)}
                                title={`${cs.label}: ${cs.enrolledCount}/${cs.drawSize}${cs.elig.reason ? ` · ${cs.elig.reason}` : ''}`}
                              >
                                <b>{cs.label}</b>
                                <span>
                                  {cs.state === 'IN_PLAY'
                                    ? 'Sorteada'
                                    : cs.state === 'FINISHED'
                                    ? 'Fin'
                                    : `${cs.enrolledCount}/${cs.drawSize}`}
                                </span>
                              </button>
                            ))}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="tt-spots-head">
                            <span><strong>{enrolledCount}</strong>/{totalCapacity} cupos</span>
                            <span>
                              {focusCat?.state === 'IN_PLAY'
                                ? 'Sorteado · En juego'
                                : spotsLeft > 0
                                ? `Quedan ${spotsLeft}`
                                : 'Cuadro lleno'}
                            </span>
                          </div>
                          <div className="tt-spots-track"><div className="tt-spots-fill" style={{ width: `${fillPct}%` }} /></div>
                        </>
                      )}
                    </div>

                    <div className="tt-tcard-prize-strip">
                      <TTIcon name="trophy" size={15} style={{ color: '#E5C16C', flexShrink: 0 }} />
                      <span>{t.prizes?.cash || t.prizes?.trophy}</span>
                    </div>

                    <div className="tt-tcard-actions">
                      <button type="button" className="tt-btn tt-btn-ghost tt-btn-sm" style={{ flex: 1 }} onClick={() => handleOpenTournamentModal(t, 'cuadro')}>
                        Llaves y Premios
                      </button>
                      {t.status !== 'FINISHED' && (
                        <>
                          {userStatus === 'ENROLLED' && !canEnrollAny ? (
                            <span className="tt-enrolled-pill">
                              <TTIcon name="check" size={14} /> Inscrito
                              {myEnrolledCats.length > 0 ? ` (${myEnrolledCats.map((c) => c.label).join(', ')})` : ''}
                            </span>
                          ) : userStatus === 'ENROLLED' && canEnrollAny ? (
                            <button
                              type="button"
                              className="tt-btn tt-btn-secondary tt-btn-sm"
                              onClick={() => handleOpenPaymentModal(t)}
                              title="Puedes inscribirte también en una categoría superior"
                            >
                              + Otra cat.
                            </button>
                          ) : userStatus === 'PENDING_PAYMENT' ? (
                            <span className="tt-verifying-pill">
                              <TTIcon name="clock" size={14} /> Verificando
                              {myPendingCats.length > 0 ? ` (${myPendingCats.map((c) => c.label).join(', ')})` : ''}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="tt-btn tt-btn-primary tt-btn-sm"
                              disabled={!canEnrollAny && !isPlayerCalibrating(currentUser)}
                              onClick={() => handleOpenPaymentModal(t)}
                            >
                              {isPlayerCalibrating(currentUser)
                                ? 'Inscribirme'
                                : !canEnrollAny
                                ? 'Cerrado / Sin cupo'
                                : Number(t.entryFee) === 0
                                ? 'Inscribirme Gratis'
                                : 'Inscribirme'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          )}

          {!isAdmin && (
            <button
              type="button"
              className="tt-priv-official-cta"
              onClick={() => {
                triggerHaptic('light');
                setRequestOfficialOpen(true);
              }}
            >
              <div>
                <strong>¿Organizas un campeonato de club en Huancayo?</strong>
                <small>
                  Solicita tu cuenta de Director de Torneo con llaves interactivas, Modo Árbitro en vivo y difusión oficial.
                </small>
              </div>
              <span>Solicitar ›</span>
            </button>
          )}
        </div>
      )}

      {/* VISTA 1B: SALAS PRIVADAS (ESTILO VIDEOJUEGO CON CLAVE + CREADOR ANTI-SPAM) */}
      {activeTab === 'privadas' && (
        <div key="tn-privadas" className="tt-tn-stack tt-tn-panel-reveal">
          {deepLinkPrivateCode && !currentUser && (
            <div className="tt-my-next-match-banner" style={{ cursor: 'pointer' }} onClick={() => onOpenAuth && onOpenAuth('login')}>
              <div>
                <span className="tt-mnm-kicker">INVITACIÓN A SALA PRIVADA</span>
                <strong>Clave {deepLinkPrivateCode} detectada</strong>
                <small>Inicia sesión o crea tu cuenta gratis para entrar automáticamente a esta sala.</small>
              </div>
              <span className="tt-mnm-go">Entrar ›</span>
            </div>
          )}
          {isAdmin && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className={`tt-hof-chip ${showAllPrivateAdmin ? 'is-active' : ''}`}
                onClick={() => setShowAllPrivateAdmin((v) => !v)}
              >
                {showAllPrivateAdmin ? 'Viendo todas las salas (Admin)' : 'Solo mis salas · Ver todas (Admin)'}
              </button>
            </div>
          )}
          <div className="tt-priv-hero-card">
            <div className="tt-priv-hero-top">
              <span className="tt-priv-kicker">TORNEOS ENTRE AMIGOS · ESTILO VIDEOJUEGO</span>
              <h2>Salas Privadas con Clave</h2>
              <p>
                Arma un mini-torneo desde 4 jugadores con llaves automáticas, BYE y Modo Árbitro en
                vivo. Cero cobro y cero impacto en Ranking Oficial.
              </p>
            </div>

            <div className="tt-priv-join-row">
              <input
                type="text"
                className="tt-input tt-priv-code-input"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                placeholder="Clave ej. TT-4829"
                maxLength={10}
                aria-label="Código de sala privada"
              />
              <button
                type="button"
                className="tt-btn tt-btn-primary tt-btn-sm"
                onClick={() => handleJoinPrivateByCode(joinCodeInput)}
              >
                Unirme con Clave
              </button>
            </div>

            <button
              type="button"
              className="tt-btn tt-btn-secondary"
              style={{ width: '100%' }}
              onClick={() => {
                if (!currentUser) {
                  if (onNotify) onNotify('Inicia sesión para crear una sala privada.', 'info');
                  if (onOpenAuth) onOpenAuth('login');
                  return;
                }
                triggerHaptic('medium');
                setCreatePrivateOpen(true);
              }}
            >
              + Crear Nueva Sala Privada ({myCreatedActivePrivateCount}/
              {currentUser?.isVip ? 3 : 1} activa)
            </button>
          </div>

          {myPrivateTournaments.length === 0 ? (
            <EmptyStateCard
              theme={theme}
              title="Aún no estás en ninguna sala privada"
              description="Pide la clave a tu grupo de tenis para unirte, o crea tu propia sala en 20 segundos."
            />
          ) : (
            <div className="tt-tournaments-grid">
              {myPrivateTournaments.map((room) => {
                const rPro = getTournamentProConfig(room, playersMap);
                const rCat = rPro.categories[0];
                const rCount = (rCat?.participantsIds || []).filter((id) => Boolean(playersMap[id])).length;
                const rMax = Number(rCat?.drawSize) || 8;
                const inviteUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/?sala=${encodeURIComponent(rPro.accessCode)}`
                    : '';

                return (
                  <article key={room.id} className="tt-priv-room-card">
                    <div className="tt-priv-rc-head">
                      <div>
                        <span className="tt-priv-code-pill">CLAVE: {rPro.accessCode}</span>
                        <h3>{room.name}</h3>
                        <small>
                          {room.clubName} · {MATCH_FORMATS[rPro.matchFormat]?.shortLabel} ·{' '}
                          {rCount}/{rMax} jugadores
                        </small>
                      </div>
                      <span className={`tt-tcard-status ${room.status === 'IN_PLAY' ? 'is-live' : 'is-open'}`}>
                        {room.status === 'FINISHED'
                          ? 'FINALIZADO'
                          : room.status === 'IN_PLAY'
                          ? 'EN JUEGO'
                          : 'ABIERTA'}
                      </span>
                    </div>

                    <div className="tt-priv-rc-actions">
                      <button
                        type="button"
                        className="tt-btn tt-btn-primary tt-btn-sm"
                        style={{ flex: 1.2 }}
                        onClick={() => handleOpenTournamentModal(room, 'cuadro')}
                      >
                        Abrir Sala y Llaves
                      </button>
                      <button
                        type="button"
                        className="tt-btn tt-btn-secondary tt-btn-sm"
                        onClick={() => handleCopyText(rPro.accessCode, 'Clave de sala')}
                      >
                        Copiar Clave
                      </button>
                      <a
                        href={buildWhatsappLink(
                          '',
                          `¡Únete a mi torneo privado "${room.name}" en TOTAL TENIS!\nClave de sala: ${rPro.accessCode}\nEntra directo aquí: ${inviteUrl}`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tt-btn tt-btn-ghost tt-btn-sm"
                        aria-label="Invitar por WhatsApp"
                      >
                        <TTIcon name="whatsapp" size={16} />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <button
            type="button"
            className="tt-priv-official-cta"
            onClick={() => {
              triggerHaptic('light');
              setRequestOfficialOpen(true);
            }}
          >
            <div>
              <strong>¿Organizas un campeonato de club con inscripciones públicas?</strong>
              <small>Solicita Cuenta Especial de Director, llaves en vivo y difusión oficial ›</small>
            </div>
          </button>
        </div>
      )}

      {/* VISTA 2: MASTER TOP 8 */}
      {activeTab === 'master' && (
        <div key="tn-master" className="tt-tn-stack tt-tn-master-reveal">
          <div className="tt-master-compact-hero">
            <SmartImage src={ASSETS.torneoMasterTop8} fallbackSrc={ASSETS.torneoApertura} alt="Master Top 8 Finals" className="tt-master-hero-bg" />
            <div className="tt-master-hero-scrim" />

            <div className="tt-mch-top">
              <div className="tt-mch-brand">
                <SmartImage src={ASSETS.trofeoMasterTop8} alt="Copa Master Top 8" className="tt-mch-trophy" />
                <div>
                  <span className="tt-mch-tag">SOLO POR MÉRITO · S/ 0 INSCRIPCIÓN</span>
                  <h2 className="tt-mch-title">MASTER TOP 8 · {safeSnapshots.year}</h2>
                </div>
              </div>
            </div>

            <SeasonFlipCountdown
              seasonNumber={safeSnapshots.currentSeason}
              year={safeSnapshots.year}
              customEndDate={currentSeasonObj?.endDate || null}
            />

            <div className="tt-hof-filters" role="tablist" aria-label="División Master Top 8" style={{ position: 'relative', zIndex: 2 }}>
              {[
                { id: 'ALL', label: 'General' },
                { id: 'Varones', label: 'Varones' },
                { id: 'Damas', label: 'Damas' },
                { id: 'SENIOR_40', label: '+40 Senior' },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`tt-hof-chip ${masterDivFilter === d.id ? 'is-active' : ''}`}
                  onClick={() => {
                    triggerHaptic('light');
                    setMasterDivFilter(d.id);
                  }}
                >
                  {d.label}
                </button>
              ))}
            </div>

            {isAdmin && (
              <button
                type="button"
                className="tt-btn tt-btn-primary tt-btn-sm"
                style={{ width: '100%', position: 'relative', zIndex: 2 }}
                onClick={handleLaunchMasterTop8Tournament}
              >
                🏆 Lanzar Master Top 8 Oficial Jugable (2 Grupos de 4 + Final)
              </button>
            )}

            <div className="tt-master-pills-bar">
              {[
                { id: 'clasificados', label: 'Top 8 Hoy' },
                { id: 'grupos', label: 'Grupos A y B' },
                { id: 'resumen', label: 'Formato' },
                { id: 'premios', label: 'Premios' },
              ].map((mTab) => (
                <button
                  key={mTab.id}
                  type="button"
                  className={`tt-master-pill ${masterSubTab === mTab.id ? 'is-active' : ''}`}
                  onClick={() => { triggerHaptic('light'); setMasterSubTab(mTab.id); }}
                >
                  {mTab.label}
                </button>
              ))}
            </div>
          </div>

          {masterSubTab === 'clasificados' && (
            <div className="tt-master-q-list">
              {masterTop8Qualifiers.length === 0 ? (
                <EmptyStateCard theme={theme} title="Carrera anual en marcha" description="Apenas se confirmen partidos verás aquí a los 8 clasificados." />
              ) : (
                masterTop8Qualifiers.map((row, idx) => (
                  <div
                    key={row.player.id}
                    className={`tt-master-q-row ${idx < 3 ? 'is-podium' : ''}`}
                    style={{ '--tn-delay': `${idx * 40}ms` }}
                    onClick={() => { triggerHaptic('light'); if (onOpenPlayerProfile) onOpenPlayerProfile(row.player); }}
                  >
                    <span className="tt-master-q-num">#{row.raceRank}</span>
                    <SmartImage
                      src={row.player.avatar}
                      alt={row.player.name}
                      initials={row.player.name}
                      style={{
                        width: 44,
                        height: 52,
                        borderRadius: 12,
                        objectFit: 'cover',
                        objectPosition: 'center top',
                        border: idx === 0 ? '2px solid #E5C16C' : '1.5px solid var(--tt-border-medium)',
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong>{row.player.name}</strong>
                      <small>{row.category.name}</small>
                    </div>
                    <div className="tt-master-q-pts">
                      <strong>{row.totalAnnual.toLocaleString('es-PE')}</strong>
                      <span>PTS AÑO</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {masterSubTab === 'grupos' && (
            <div className="tt-master-groups-grid">
              {[
                { key: 'A', title: 'GRUPO A · MANTARO', rows: masterGroups.groupA },
                { key: 'B', title: 'GRUPO B · HUAYTAPALLANA', rows: masterGroups.groupB },
              ].map((grp) => (
                <div key={grp.key} className="tt-group-card">
                  <div className="tt-group-card-head">
                    <strong>{grp.title}</strong>
                    <span>Top 2 avanzan</span>
                  </div>
                  <div className="tt-group-rows">
                    {grp.rows.map((row, idx) => (
                      <div
                        key={row.player.id}
                        className={`tt-group-row ${idx < 2 ? 'is-advancing' : ''}`}
                        onClick={() => { triggerHaptic('light'); if (onOpenPlayerProfile) onOpenPlayerProfile(row.player); }}
                      >
                        <span className="tt-group-seed">#{row.raceRank}</span>
                        <SmartImage src={row.player.avatar} alt={row.player.name} initials={row.player.name} style={{ width: 34, height: 34, borderRadius: '50%', objectFit: 'cover', objectPosition: 'center top', flexShrink: 0 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <strong>{row.player.name}</strong>
                          <small>{row.category.name}</small>
                        </div>
                        <strong className="tt-group-pts-val">{row.totalAnnual.toLocaleString('es-PE')}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {masterSubTab === 'resumen' && (
            <div className="tt-master-phases-grid">
              {[
                { num: '01', icon: 'chart', title: 'Suma T1 + T2 + T3 + T4', desc: 'Los 8 primeros del año clasifican sin pagar inscripción.' },
                { num: '02', icon: 'users', title: '2 Grupos de 4', desc: 'Todos contra todos en fase de grupos (3 partidos mínimos).' },
                { num: '03', icon: 'trophy', title: 'Semis y Gran Final', desc: 'Cruces #1 vs #2 hasta coronar al Maestro del Año.' },
              ].map((ph, i) => (
                <article key={ph.num} className="tt-phase-tile" style={{ '--tn-delay': `${i * 65}ms` }}>
                  <div className="tt-phase-top">
                    <span className="tt-phase-num">{ph.num}</span>
                    <IconBadge name={ph.icon} variant="gold" size={32} />
                  </div>
                  <h3>{ph.title}</h3>
                  <p>{ph.desc}</p>
                </article>
              ))}
            </div>
          )}

          {masterSubTab === 'premios' && (
            <div className="tt-master-rewards-wrap">
              <div className="tt-mr-card is-annual">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="tt-mr-kicker is-gold">{effectiveMasterRewards.badge}</span>
                  {isAdmin && onSaveMasterRewards && (
                    <button
                      type="button"
                      className="tt-copy-chip"
                      onClick={() => {
                        if (!editingMasterRewards) {
                          setMasterRewardDraft1((effectiveMasterRewards.podium[0]?.rewards || []).join(' · '));
                          setMasterRewardDraft2((effectiveMasterRewards.podium[1]?.rewards || []).join(' · '));
                          setMasterRewardDraft3((effectiveMasterRewards.podium[2]?.rewards || []).join(' · '));
                        }
                        setEditingMasterRewards((v) => !v);
                      }}
                    >
                      {editingMasterRewards ? 'Cerrar' : 'Editar Premios'}
                    </button>
                  )}
                </div>
                <h3>{effectiveMasterRewards.title}</h3>
                {editingMasterRewards && isAdmin ? (
                  <div className="tt-tmd-stack" style={{ marginTop: 8 }}>
                    <input type="text" className="tt-input" value={masterRewardDraft1} onChange={(e) => setMasterRewardDraft1(e.target.value)} placeholder="Premios #1 Campeón (separados por ·)" />
                    <input type="text" className="tt-input" value={masterRewardDraft2} onChange={(e) => setMasterRewardDraft2(e.target.value)} placeholder="Premios #2 Finalista (separados por ·)" />
                    <input type="text" className="tt-input" value={masterRewardDraft3} onChange={(e) => setMasterRewardDraft3(e.target.value)} placeholder="Premios #3 Semifinalista (separados por ·)" />
                    <button
                      type="button"
                      className="tt-btn tt-btn-primary tt-btn-sm"
                      onClick={() => {
                        const split = (txt) => txt.split('·').map((s) => s.trim()).filter(Boolean);
                        onSaveMasterRewards({
                          podium: [
                            { place: 1, rewards: split(masterRewardDraft1) },
                            { place: 2, rewards: split(masterRewardDraft2) },
                            { place: 3, rewards: split(masterRewardDraft3) },
                          ],
                          updatedAt: new Date().toISOString(),
                        });
                        setEditingMasterRewards(false);
                        triggerHaptic('success');
                        if (onNotify) onNotify('Premios del Master Top 8 actualizados en vivo.', 'success');
                      }}
                    >
                      Guardar Premios Master Top 8
                    </button>
                  </div>
                ) : (
                  <div className="tt-mr-podium">
                    {effectiveMasterRewards.podium.map((p) => (
                      <div key={p.place} className="tt-mr-item">
                        <strong>{p.label}</strong>
                        <span>{p.rewards.join(' · ')}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="tt-mr-card">
                <span className="tt-mr-kicker">{SEASON_QUARTERLY_REWARDS.badge}</span>
                <h3>{SEASON_QUARTERLY_REWARDS.title}</h3>
                <div className="tt-mr-podium">
                  {SEASON_QUARTERLY_REWARDS.podium.map((p) => (
                    <div key={p.place} className="tt-mr-item">
                      <strong>{p.label}</strong>
                      <span>{p.physicalItems.join(' + ')} · {p.gemsRangeLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VISTA 3: SALÓN DE LA FAMA */}
      {activeTab === 'fama' && (
        <div key="tn-fama" className="tt-tn-stack tt-tn-panel-reveal">
          <div className="tt-hof-filters">
            {hofCategoryOptions.map((catLabel) => (
              <button
                key={catLabel}
                type="button"
                className={`tt-hof-chip ${hofCategoryFilter === catLabel ? 'is-active' : ''}`}
                onClick={() => { triggerHaptic('light'); setHofCategoryFilter(catLabel); }}
              >
                {catLabel === 'ALL' ? 'Todos' : catLabel}
              </button>
            ))}
          </div>

          {filteredHallOfFame.length === 0 ? (
            <EmptyStateCard theme={theme} title="Sin campeones en esta categoría" description="Selecciona otra categoría para ver los títulos registrados." actionLabel="Ver todos" onAction={() => setHofCategoryFilter('ALL')} />
          ) : (
            <div className="tt-hof-visual-grid">
              {filteredHallOfFame.map((entry, idx) => {
                const champ = entry.champion;
                const total = (Number(entry.wins) || 0) + (Number(entry.losses) || 0);
                const eff = total > 0 ? Math.round((entry.wins / total) * 100) : 100;
                const club = getClubById(clubs, champ?.clubId);
                const surname = (champ?.name || 'CAMPEÓN').split(' ').slice(-1)[0].toUpperCase();

                return (
                  <article
                    key={entry.id}
                    className="tt-hof-card"
                    style={{ '--tn-delay': `${idx * 60}ms` }}
                    onClick={() => { triggerHaptic('light'); if (onOpenPlayerProfile && champ) onOpenPlayerProfile(champ); }}
                  >
                    <div className="tt-hof-portrait">
                      <SmartImage src={champ?.fullBodyPhoto || champ?.avatar} alt={champ?.name || 'Campeón'} initials={champ?.name || 'TT'} style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }} />
                      <span className="tt-hof-crown-pill"><TTIcon name="trophy" size={12} /> CAMPEÓN</span>
                    </div>
                    <div className="tt-hof-body">
                      <div className="tt-hof-meta-row">
                        <span className="tt-hof-cat-tag">{entry.category}</span>
                        <span className="tt-hof-date-tag">{entry.dateBadge || entry.year}</span>
                      </div>
                      <strong className="tt-hof-surname">{surname}</strong>
                      <span className="tt-hof-fullname">{champ?.name}{club ? ` · ${club.shortName}` : ''}</span>
                      <span className="tt-hof-tourney">{entry.tournamentName}</span>
                      <div className="tt-hof-foot">
                        <div className="tt-hof-stats">
                          <span className="is-rec">{entry.wins}V–{entry.losses}D</span>
                          <span className="is-pct">{eff}%</span>
                        </div>
                        {onOpenHeadToHead && (!currentUser || currentUser.id !== champ?.id) && (
                          <button type="button" className="tt-hof-h2h-btn" onClick={(e) => { e.stopPropagation(); triggerHaptic('light'); onOpenHeadToHead(champ); }}>
                            H2H
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: FICHA DEL TORNEO + LLAVES */}
      <ModalPortal
        isOpen={Boolean(selectedTournament && activeBracket)}
        onClose={() => setSelectedTournamentId(null)}
        title={selectedTournament?.name || 'Torneo Oficial'}
        subtitle={selectedTournament ? `${selectedTournament.clubName} · ${selectedTournament.dateLabel} · S/ ${selectedTournament.entryFee}` : ''}
        icon={<IconBadge name="trophy" variant="gold" size={38} />}
        isWide
      >
        {selectedTournament && activeBracket && activePro && activeCategoryObj && (
          <div className="tt-tmodal-wrap">
            {/* Barra rápida de acciones (Compartir enlace directo + Control Admin/Director/Anfitrión) */}
            <div className="tt-m1-top-actions">
              <button
                type="button"
                className="tt-copy-chip"
                onClick={() => {
                  const url =
                    typeof window !== 'undefined'
                      ? activePro.visibility === 'PRIVATE'
                        ? `${window.location.origin}/?sala=${encodeURIComponent(activePro.accessCode)}`
                        : `${window.location.origin}/?torneo=${encodeURIComponent(selectedTournament.id)}&cat=${encodeURIComponent(activeCategoryObj.id)}`
                      : '';
                  handleCopyText(url, 'Enlace directo del torneo');
                }}
              >
                🔗 Compartir enlace
              </button>

              {activePro.visibility === 'PRIVATE' && !isSelectedDirector && !activePro.drawLocked && currentUser && (
                <button type="button" className="tt-copy-chip is-danger-chip" onClick={handleLeavePrivateRoom}>
                  Salir de la sala
                </button>
              )}

              {isSelectedDirector && (
                <>
                  {activePro.visibility !== 'PRIVATE' && isAdmin && (
                    <>
                      <button
                        type="button"
                        className="tt-copy-chip"
                        onClick={() => {
                          setEditingTournamentObj(selectedTournament);
                          setDuplicateTournamentObj(null);
                          setPublishOfficialOpen(true);
                        }}
                      >
                        ✎ Editar
                      </button>
                      <button
                        type="button"
                        className="tt-copy-chip"
                        onClick={() => {
                          setEditingTournamentObj(null);
                          setDuplicateTournamentObj(selectedTournament);
                          setPublishOfficialOpen(true);
                        }}
                      >
                        ⧉ Duplicar
                      </button>
                    </>
                  )}
                  <button type="button" className="tt-copy-chip" onClick={handleToggleFinishTournament}>
                    {selectedTournament.status === 'FINISHED' ? '↺ Reactivar' : '✓ Finalizar'}
                  </button>
                  {onDeleteTournament && (
                    <button
                      type="button"
                      className="tt-copy-chip is-danger-chip"
                      onClick={handleDeleteCurrentTournament}
                    >
                      {confirmDeleteTourneyId === selectedTournament.id ? '¿Confirmar borrar?' : '🗑 Eliminar'}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Clave visible si es Sala Privada */}
            {activePro.visibility === 'PRIVATE' && (
              <div className="tt-priv-modal-banner">
                <div>
                  <small>SALA PRIVADA · SIN IMPACTO EN ELO</small>
                  <strong>Clave: {activePro.accessCode}</strong>
                </div>
                <button
                  type="button"
                  className="tt-copy-chip"
                  onClick={() => handleCopyText(activePro.accessCode, 'Clave de sala')}
                >
                  Copiar
                </button>
              </div>
            )}

            {/* Franja EN VIVO AHORA (salta directo a cualquier partido en cancha #60) */}
            {tournamentLiveAndScheduled.live.length > 0 && (
              <div className="tt-live-now-rail">
                {tournamentLiveAndScheduled.live.map(({ match: lm, catLabel, catId }) => (
                  <button
                    key={lm.compositeKey}
                    type="button"
                    className="tt-live-now-chip"
                    onClick={() => {
                      triggerHaptic('medium');
                      setSelectedCategoryId(catId);
                      setActiveMatchDetail(lm);
                    }}
                  >
                    <span className="tt-live-dot-pulse" />
                    <b>EN VIVO · {catLabel}:</b> {lm.playerA?.name?.split(' ')[0]} vs {lm.playerB?.name?.split(' ')[0]} ({formatTournamentLiveScore(lm.liveScore) || '0-0'})
                  </button>
                ))}
              </div>
            )}

            {/* Tarjetas destacadas: TODOS MIS PRÓXIMOS CRUCES (#35) */}
            {myNextMatchesInTournament.map((item) => (
              <button
                key={item.match.compositeKey}
                type="button"
                className="tt-my-next-match-banner"
                onClick={() => {
                  triggerHaptic('medium');
                  setSelectedCategoryId(item.catId);
                  setActiveMatchDetail(item.match);
                }}
              >
                <div>
                  <span className="tt-mnm-kicker">
                    TU PRÓXIMO CRUCE · {item.catLabel} · {item.match.roundLabel}
                  </span>
                  <strong>
                    {item.match.playerA?.name} vs {item.match.playerB?.name}
                  </strong>
                  <small>
                    {item.match.scheduledDate
                      ? `📅 ${item.match.scheduledDate} ${item.match.scheduledTime || ''} · ${item.match.court}`
                      : 'Toca para coordinar por WhatsApp, reportar resultado o ver H2H'}
                  </small>
                </div>
                <span className="tt-mnm-go">Abrir ›</span>
              </button>
            ))}

            {/* Selector Multi-Categoría (igual al que ya conocen en Huancayo) */}
            {activePro.categories.length > 1 && (
              <div className="tt-cat-selector-rail" role="tablist" aria-label="Categorías del torneo">
                {activePro.categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={activeCategoryObj.id === cat.id}
                    className={`tt-cat-pill-pro ${activeCategoryObj.id === cat.id ? 'is-on' : ''}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedCategoryId(cat.id);
                      setDrawPreview(null);
                      setSelectedRound(resolveInitialRoundKeyForCat(selectedTournament, cat));
                    }}
                  >
                    <span>{cat.label}</span>
                    <small>
                      {(cat.participantsIds || []).filter((id) => Boolean(playersMap[id])).length}
                      {cat.drawLocked ? ' · ✓' : ''}
                      {isSelectedDirector && (cat.pendingPaymentIds || []).length > 0
                        ? ` · ⏳${cat.pendingPaymentIds.length}`
                        : ''}
                    </small>
                  </button>
                ))}
              </div>
            )}

            <div className="tt-tmodal-tabs">
              <button type="button" className={`tt-tmodal-tab ${modalSection === 'cuadro' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setModalSection('cuadro'); }}>Llaves</button>
              {selectedTournament.hasConsolation && activeBracket.consolationMatches.length > 0 && (
                <button type="button" className={`tt-tmodal-tab ${modalSection === 'consuelo' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setModalSection('consuelo'); }}>Consuelo</button>
              )}
              <button type="button" className={`tt-tmodal-tab ${modalSection === 'participantes' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setModalSection('participantes'); }}>
                Inscritos ({activeBracket.enrolledPlayers.length}/{activeCategoryObj.drawSize})
              </button>
              <button type="button" className={`tt-tmodal-tab ${modalSection === 'info' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setModalSection('info'); }}>Info & Fotos</button>
              {activePro.visibility !== 'PRIVATE' && (
                <button type="button" className={`tt-tmodal-tab ${modalSection === 'premios' ? 'is-active' : ''}`} onClick={() => { triggerHaptic('light'); setModalSection('premios'); }}>Premios</button>
              )}
            </div>

            {modalSection === 'cuadro' && (
              <div className="tt-bracket-section">
                {activeBracket.champion && (
                  <div className="tt-cat-champ-banner">
                    <TTIcon name="trophy" size={18} style={{ color: '#E5C16C', flexShrink: 0 }} />
                    <div>
                      <small>CAMPEÓN DE {activeCategoryObj.label.toUpperCase()}</small>
                      <strong>{activeBracket.champion.name}</strong>
                    </div>
                  </div>
                )}

                {!activeBracket.isDrawn ? (
                  <div className="tt-await-draw-card">
                    <span className="tt-await-kicker">
                      CATEGORÍA INDEPENDIENTE · {activeCategoryObj.label.toUpperCase()}
                    </span>
                    <strong>
                      {activeBracket.enrolledPlayers.length >= activeCategoryObj.drawSize
                        ? `Cuadro lleno (${activeBracket.enrolledPlayers.length}/${activeCategoryObj.drawSize}) · Listo para sorteo`
                        : `Inscripciones abiertas (${activeBracket.enrolledPlayers.length}/${activeCategoryObj.drawSize} cupos)`}
                    </strong>
                    <p>
                      Cada categoría se sortea de manera independiente apenas cierre su fecha límite
                      o se complete su cuadro. Las llaves oficiales y BYEs aparecerán aquí al ejecutar el sorteo.
                    </p>
                    <div className="tt-await-actions">
                      <button
                        type="button"
                        className="tt-btn tt-btn-secondary tt-btn-sm"
                        onClick={() => setModalSection('participantes')}
                      >
                        Ver Inscritos ({activeBracket.enrolledPlayers.length}/{activeCategoryObj.drawSize})
                      </button>
                      {isSelectedDirector && (
                        <button
                          type="button"
                          className="tt-btn tt-btn-primary tt-btn-sm"
                          disabled={activeBracket.enrolledPlayers.length < 3}
                          onClick={() => {
                            setModalSection('participantes');
                            handleGenerateDrawPreview(drawMethodMode, drawStageMode);
                          }}
                        >
                          Preparar Sorteo ({activeCategoryObj.label})
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                <div className="tt-bracket-toolbar">
                  <div className="tt-bview-switch" role="tablist">
                    <button
                      type="button"
                      className={bracketViewMode === 'tree' ? 'is-on' : ''}
                      onClick={() => {
                        triggerHaptic('light');
                        setBracketViewMode('tree');
                      }}
                    >
                      Árbol
                    </button>
                    <button
                      type="button"
                      className={bracketViewMode === 'rounds' ? 'is-on' : ''}
                      onClick={() => {
                        triggerHaptic('light');
                        setBracketViewMode('rounds');
                      }}
                    >
                      Tarjetas
                    </button>
                  </div>
                  <small className="tt-bt-live-hint">
                    ● En vivo Realtime · Toca cualquier partido
                  </small>
                </div>

                {/* Buscador rápido por jugador + Botón Imprimir Cuadro (#34, #35) */}
                <div className="tt-bracket-search-row">
                  <input
                    type="search"
                    className="tt-input tt-bsearch-input"
                    value={playerSearchQuery}
                    onChange={(e) => setPlayerSearchQuery(e.target.value)}
                    placeholder="Buscar jugador en este cuadro..."
                  />
                  {isSelectedDirector && (
                    <button type="button" className="tt-copy-chip" onClick={handlePrintBracketSheet}>
                      🖨 Imprimir
                    </button>
                  )}
                </div>

                {activeBracket.stageMode === 'GROUP_STAGE' && activeBracket.groupTables?.length > 0 && (
                  <div className="tt-group-tables-stack">
                    {activeBracket.groupTables.map((gt) => (
                      <div key={gt.id} className="tt-group-table-card">
                        <strong>{gt.label} · Tabla de Posiciones</strong>
                        <div className="tt-gt-rows">
                          {gt.standings.map((st, sIdx) => (
                            <div key={st.player.id} className={`tt-gt-row ${sIdx < 2 ? 'is-qual' : ''}`}>
                              <span>#{sIdx + 1}</span>
                              <b>{st.player.name}</b>
                              <small>{st.played} PJ · {st.wins}G-{st.losses}P</small>
                              <strong>{st.pts} pts</strong>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {bracketViewMode === 'tree' ? (
                  <PanoramicBracketTree
                    roundsOrder={
                      playerSearchQuery.trim()
                        ? activeBracket.roundsOrder.map((rd) => ({
                            ...rd,
                            matches: rd.matches.filter((m) =>
                              `${m.playerA?.name || ''} ${m.playerB?.name || ''}`
                                .toLowerCase()
                                .includes(playerSearchQuery.trim().toLowerCase())
                            ),
                          }))
                        : activeBracket.roundsOrder
                    }
                    highlightPlayerId={currentUser?.id || null}
                    onSelectMatch={(m) => setActiveMatchDetail(m)}
                  />
                ) : (
                  <>
                    <div className="tt-rounds-pills">
                      {activeBracket.roundsOrder.map((rd) => (
                        <button
                          key={rd.key}
                          type="button"
                          className={`tt-round-pill ${rd.key === 'FINAL' ? 'is-final' : ''} ${
                            selectedRound === rd.key ? 'is-active' : ''
                          }`}
                          onClick={() => setSelectedRound(rd.key)}
                        >
                          {rd.short}
                        </button>
                      ))}
                    </div>

                    <div key={selectedRound} className="tt-bracket-matches-grid">
                      {(
                        activeBracket.roundsOrder.find((r) => r.key === selectedRound)?.matches ||
                        activeBracket.roundsOrder[0]?.matches ||
                        []
                      ).map((m, idx) => (
                        <BracketMatchCard
                          key={m.compositeKey}
                          match={m}
                          animIndex={idx}
                          isAdmin={isSelectedDirector}
                          onSelectAdminWinner={handleAdminPickWinner}
                          onOpenPlayerProfile={onOpenPlayerProfile}
                          onOpenMatchDetail={(matchObj) => setActiveMatchDetail(matchObj)}
                        />
                      ))}
                    </div>
                  </>
                )}
                  </>
                )}
              </div>
            )}

            {modalSection === 'consuelo' && selectedTournament.hasConsolation && (
              <div className="tt-bracket-matches-grid">
                {activeBracket.consolationMatches.map((m, idx) => (
                  <BracketMatchCard
                    key={m.compositeKey}
                    match={m}
                    animIndex={idx}
                    isAdmin={isSelectedDirector}
                    onSelectAdminWinner={handleAdminPickWinner}
                    onOpenPlayerProfile={onOpenPlayerProfile}
                    onOpenMatchDetail={(matchObj) => setActiveMatchDetail(matchObj)}
                  />
                ))}
              </div>
            )}

            {modalSection === 'participantes' && (
              <div className="tt-participants-section">
                {isSelectedDirector && (
                  <div className="tt-director-bar-box is-draw-panel">
                    <div style={{ width: '100%' }}>
                      <strong>
                        {activePro.visibility === 'PRIVATE'
                          ? `Sorteo de Sala · ${activeCategoryObj.label}`
                          : `Sorteo Independiente · ${activeCategoryObj.label}`}
                      </strong>
                      <small>
                        {activeBracket.isDrawn
                          ? `✓ Cuadro sorteado (${
                              activeBracket.drawMethod === 'PURE_RANDOM'
                                ? 'Azar puro'
                                : 'Cabezas de serie + Azar'
                            }) · ${activeBracket.playedMatchesCount} partido(s) jugado(s).`
                          : `${activeBracket.enrolledPlayers.length}/${activeCategoryObj.drawSize} inscritos en esta categoría (mín. 4 para sortear; las demás categorías siguen abiertas).`}
                      </small>
                    </div>

                    {(!activeBracket.isDrawn || activeBracket.playedMatchesCount === 0) && (
                      <>
                      <div className="tt-draw-controls-row">
                        <select
                          className="tt-pay-select tt-draw-method-sel"
                          value={drawMethodMode}
                          onChange={(e) => setDrawMethodMode(e.target.value)}
                          aria-label="Método de sorteo"
                        >
                          <option value="SEEDED_RANDOM">Cabezas de serie + Azar</option>
                          <option value="PURE_RANDOM">Azar Puro</option>
                        </select>
                        {activeBracket.enrolledPlayers.length <= 8 && (
                          <select
                            className="tt-pay-select tt-draw-method-sel"
                            value={drawStageMode}
                            onChange={(e) => setDrawStageMode(e.target.value)}
                            aria-label="Sistema de juego"
                          >
                            <option value="KNOCKOUT">Llaves directas</option>
                            <option value="GROUP_STAGE">Triangular / Grupos</option>
                          </select>
                        )}
                        <button
                          type="button"
                          className="tt-btn tt-btn-primary tt-btn-sm"
                          disabled={activeBracket.enrolledPlayers.length < 3}
                          onClick={() => handleGenerateDrawPreview(drawMethodMode, drawStageMode)}
                        >
                          {activeBracket.isDrawn ? 'Vista previa Re-sorteo' : 'Vista Previa Sorteo'}
                        </button>
                        {!activeBracket.isDrawn && (
                          <button
                            type="button"
                            className="tt-btn tt-btn-ghost tt-btn-sm"
                            onClick={handleToggleCloseCategoryInscriptions}
                          >
                            {activeCategoryObj.inscriptionsClosed ? 'Abrir Insc.' : 'Cerrar Insc.'}
                          </button>
                        )}
                        {activeBracket.isDrawn && activeBracket.playedMatchesCount === 0 && (
                          <button
                            type="button"
                            className="tt-btn tt-btn-ghost tt-btn-sm"
                            onClick={handleReopenCategoryInscriptions}
                          >
                            Reabrir
                          </button>
                        )}
                      </div>

                      {drawPreview && drawPreview.catId === activeCategoryObj.id && (
                        <div className="tt-draw-preview-box">
                          <strong>
                            👁 Vista Previa ({drawPreview.result.stageMode === 'GROUP_STAGE'
                              ? 'Grupos / Triangular'
                              : `Cuadro de ${drawPreview.result.drawSize}`}) · Aún NO publicado
                          </strong>
                          <small>
                            {drawPreview.result.stageMode === 'GROUP_STAGE'
                              ? drawPreview.result.groups
                                  .map((g) => `${g.label}: ${g.playerIds.map((id) => playersMap[id]?.name?.split(' ')[0] || id).join(', ')}`)
                                  .join(' | ')
                              : `Cabezas de serie sembrados: ${Object.keys(drawPreview.result.seedMap || {}).length}. Puedes mezclar de nuevo antes de publicar.`}
                          </small>
                          <div style={{ display: 'flex', gap: 7, marginTop: 6, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="tt-btn tt-btn-secondary tt-btn-sm"
                              onClick={() => handleGenerateDrawPreview(drawMethodMode, drawStageMode)}
                            >
                              ↻ Mezclar otra vez
                            </button>
                            <button
                              type="button"
                              className="tt-btn tt-btn-primary tt-btn-sm"
                              style={{ flex: 1 }}
                              onClick={() => handleDrawAndStartCategory(drawMethodMode, drawPreview.result)}
                            >
                              ✓ Publicar Cuadro Oficial
                            </button>
                          </div>
                        </div>
                      )}

                      {!activeBracket.isDrawn && (
                        <div className="tt-manual-enroll-row">
                          <select
                            className="tt-pay-select"
                            style={{ flex: 1 }}
                            value={manualEnrollPlayerId}
                            onChange={(e) => setManualEnrollPlayerId(e.target.value)}
                          >
                            <option value="">+ Inscribir jugador en mesa (pago efectivo / pase)...</option>
                            {players
                              .filter(
                                (pl) =>
                                  !pl.isTutorOnly &&
                                  !(activeCategoryObj.participantsIds || []).includes(pl.id)
                              )
                              .map((pl) => (
                                <option key={pl.id} value={pl.id}>
                                  {pl.name} ({getCategoryByPoints(pl.points).name} · {Number(pl.points || 0)} pts)
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            className="tt-btn tt-btn-secondary tt-btn-sm"
                            disabled={!manualEnrollPlayerId}
                            onClick={handleDirectorManualEnroll}
                          >
                            Inscribir
                          </button>
                        </div>
                      )}
                      </>
                    )}
                  </div>
                )}

                {isSelectedDirector && (activeCategoryObj.pendingPaymentIds || []).length > 0 && (
                  <div className="tt-admin-pending-box">
                    <strong>
                      Pagos por aprobar en {activeCategoryObj.label} (
                      {activeCategoryObj.pendingPaymentIds.length})
                    </strong>
                    {activeCategoryObj.pendingPaymentIds.map((pid) => {
                      const p = playersMap[pid];
                      if (!p) return null;
                      const isOver = isPlayerOverqualifiedForCategory(activeCategoryObj, p);
                      return (
                        <div key={pid} className="tt-admin-pending-row">
                          <div style={{ minWidth: 0 }}>
                            <span style={{ display: 'block', fontWeight: 800 }}>{p.name}</span>
                            <small style={{ color: isOver ? '#FCA5A5' : 'var(--tt-text-muted)' }}>
                              {getCategoryByPoints(p.points).name} · {Number(p.points || 0).toLocaleString('es-PE')} pts
                              {isOver ? ' · ⚠ Nivel superior' : ''}
                            </small>
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="tt-btn tt-btn-primary tt-btn-sm"
                              onClick={() => {
                                triggerHaptic('success');
                                handleDirectorApprovePlayerInCategory(pid, activeCategoryObj.id);
                              }}
                            >
                              Aprobar
                            </button>
                            <button
                              type="button"
                              className="tt-btn tt-btn-ghost tt-btn-sm"
                              onClick={() => handleDirectorRejectPlayerInCategory(pid, activeCategoryObj.id)}
                            >
                              Rechazar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeBracket.enrolledPlayers.length === 0 ? (
                  <EmptyStateCard
                    theme={theme}
                    title={`Sin inscritos aún en ${activeCategoryObj.label}`}
                    description="Apenas se aprueben jugadores aparecerán aquí con foto y categoría real."
                  />
                ) : (
                  <div className="tt-enrolled-grid">
                    {activeBracket.enrolledPlayers.map((p, idx) => {
                      const overqualified =
                        activePro.visibility !== 'PRIVATE' &&
                        isPlayerOverqualifiedForCategory(activeCategoryObj, p);
                      const canEditSlot =
                        isSelectedDirector &&
                        !activeBracket.isDrawn &&
                        (activePro.visibility !== 'PRIVATE' || p.id !== activePro.creatorId);
                      const moveTargets = activePro.categories.filter(
                        (c) => c.id !== activeCategoryObj.id && !c.drawLocked
                      );
                      return (
                        <div key={p.id} className={`tt-enrolled-row ${overqualified ? 'is-overqualified' : ''}`} onClick={() => { triggerHaptic('light'); if (onOpenPlayerProfile) onOpenPlayerProfile(p); }}>
                          <span className="tt-enrolled-num">{idx + 1}</span>
                          <SmartImage src={p.avatar} alt={p.name} initials={p.name} style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover', objectPosition: 'center top', flexShrink: 0 }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong>{p.name}</strong>
                            <small>
                              {getCategoryByPoints(p.points).name}
                              {overqualified ? ' · ⚠ Nivel superior' : ''}
                            </small>
                          </div>
                          <span className="tt-enrolled-pts">{Number(p.points || 0).toLocaleString('es-PE')}</span>
                          {canEditSlot && (
                            <div
                              className="tt-enrolled-dir-actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {activePro.visibility !== 'PRIVATE' && moveTargets.length > 0 && (
                                <select
                                  className="tt-move-cat-sel"
                                  defaultValue=""
                                  aria-label={`Mover a ${p.name} de categoría`}
                                  onChange={(e) => {
                                    const destId = e.target.value;
                                    if (destId) {
                                      handleDirectorMovePlayerCategory(p.id, activeCategoryObj.id, destId);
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
                                title="Retirar de esta categoría"
                                onClick={() => {
                                  if (activePro.visibility === 'PRIVATE') {
                                    handleKickPrivateParticipant(p.id);
                                  } else {
                                    handleDirectorRemovePlayerFromCategory(p.id, activeCategoryObj.id);
                                  }
                                }}
                              >
                                ✕
                              </button>
                            </div>
                          )}
                          {isSelectedDirector && activeBracket.isDrawn && activeBracket.playedMatchesCount === 0 && (
                            <div className="tt-enrolled-dir-actions" onClick={(e) => e.stopPropagation()}>
                              {altReplaceTargetId === p.id ? (
                                <>
                                  <select
                                    className="tt-move-cat-sel"
                                    value={altReplaceNewId}
                                    onChange={(e) => setAltReplaceNewId(e.target.value)}
                                  >
                                    <option value="">Suplente…</option>
                                    {players
                                      .filter((pl) => !pl.isTutorOnly && !(activeCategoryObj.participantsIds || []).includes(pl.id))
                                      .map((pl) => (
                                        <option key={pl.id} value={pl.id}>{pl.name}</option>
                                      ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="tt-copy-chip"
                                    disabled={!altReplaceNewId}
                                    onClick={() => handleDirectorReplaceWithAlternate(p.id, altReplaceNewId)}
                                  >
                                    OK
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="tt-copy-chip"
                                  title="Reemplazar por suplente sin desarmar el cuadro"
                                  onClick={() => {
                                    setAltReplaceTargetId(p.id);
                                    setAltReplaceNewId('');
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
            )}

            {modalSection === 'info' && (
              <div className="tt-tmodal-prizes-stack">
                <div className="tt-includes-box">
                  <strong>Datos del Campeonato</strong>
                  <ul>
                    <li><TTIcon name="club" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} /><span><b>Organiza:</b> {activePro.organizerName}</span></li>
                    <li><TTIcon name="mapPin" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} /><span><b>Sede:</b> {selectedTournament.clubName}</span></li>
                    <li><TTIcon name="trophy" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} /><span><b>Formato:</b> {MATCH_FORMATS[activePro.matchFormat]?.label}</span></li>
                    <li><TTIcon name="clock" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} /><span><b>Modalidad:</b> {activePro.modality === 'FLEXIBLE' ? 'Descentralizado (Flexible con fechas límite)' : 'Presencial en sede'}</span></li>
                    {activePro.directorName && (
                      <li><TTIcon name="shield" size={14} style={{ color: '#E5C16C', flexShrink: 0 }} /><span><b>Director de Torneo:</b> {activePro.directorName}</span></li>
                    )}
                  </ul>
                </div>

                {activePro.categories.length > 0 && activePro.visibility !== 'PRIVATE' && (
                  <div className="tt-includes-box">
                    <strong>Cupos libres por categoría</strong>
                    <ul>
                      {activePro.categories.map((c) => {
                        const realCount = (c.participantsIds || []).filter((id) => Boolean(playersMap[id])).length;
                        const free = Math.max(0, (Number(c.drawSize) || 16) - realCount);
                        return (
                          <li key={c.id}>
                            <TTIcon name="check" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} />
                            <span><b>{c.label}:</b> {free} {free === 1 ? 'cupo libre' : 'cupos libres'} ({realCount}/{c.drawSize})</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {isSelectedDirector && (
                  <div className="tt-includes-box">
                    <strong>Fechas límite por ronda ({activeCategoryObj.label})</strong>
                    <div className="tt-deadlines-grid">
                      {activeBracket.roundsOrder.map((rd) => (
                        <label key={rd.key} className="tt-dl-input-row">
                          <span>{rd.short}</span>
                          <input
                            type="date"
                            className="tt-input"
                            value={activeCategoryObj.roundDeadlines?.[rd.key] || ''}
                            onChange={(e) => handleUpdateRoundDeadline(rd.key, e.target.value)}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="tt-includes-box">
                  <strong>Reglas de los partidos</strong>
                  <p style={{ margin: '6px 0 0', fontSize: '0.77rem', color: 'var(--tt-text-muted)', lineHeight: 1.48 }}>
                    {activePro.rulesText}
                  </p>
                </div>

                <div className="tt-includes-box">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong>Galería de Fotos ({(activePro.gallery || []).length})</strong>
                    {isSelectedDirector && (
                      <>
                        <input
                          ref={galleryFileRef}
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={handleUploadTournamentPhoto}
                        />
                        <button
                          type="button"
                          className="tt-copy-chip"
                          disabled={uploadingGalleryPhoto}
                          onClick={() => galleryFileRef.current?.click()}
                        >
                          {uploadingGalleryPhoto ? 'Subiendo...' : '+ Subir Foto'}
                        </button>
                      </>
                    )}
                  </div>
                  {(activePro.gallery || []).length > 0 ? (
                    <div className="tt-tn-gallery-rail">
                      {activePro.gallery.map((g, i) => (
                        <figure key={i} className="tt-tn-gal-tile" style={{ position: 'relative' }}>
                          <SmartImage src={g.url} alt={g.caption || 'Foto torneo'} style={{ width: '100%', height: 118, objectFit: 'cover', display: 'block' }} />
                          {isSelectedDirector && (
                            <button
                              type="button"
                              className="tt-gal-del-btn"
                              aria-label="Eliminar foto"
                              onClick={() => handleDeleteTournamentPhoto(i)}
                            >
                              ✕
                            </button>
                          )}
                        </figure>
                      ))}
                    </div>
                  ) : (
                    <small style={{ display: 'block', marginTop: 6, color: 'var(--tt-text-muted)' }}>
                      El Director del Torneo podrá subir fotos del evento y del podio aquí.
                    </small>
                  )}
                </div>

                {tournamentLiveAndScheduled.scheduled.length > 0 && (
                  <div className="tt-includes-box">
                    <strong>📅 Orden de Juego Programado ({tournamentLiveAndScheduled.scheduled.length})</strong>
                    <div className="tt-oop-list">
                      {tournamentLiveAndScheduled.scheduled.map(({ match: sm, catLabel, catId }) => (
                        <button
                          key={sm.compositeKey}
                          type="button"
                          className="tt-oop-row"
                          onClick={() => {
                            setSelectedCategoryId(catId);
                            setActiveMatchDetail(sm);
                          }}
                        >
                          <span><b>{sm.scheduledDate} {sm.scheduledTime}</b> · {sm.court} ({catLabel})</span>
                          <small>{sm.playerA?.name || 'TBD'} vs {sm.playerB?.name || 'TBD'}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isSelectedDirector && activePro.visibility !== 'PRIVATE' && (() => {
                  const totalApprovedEntries = activePro.categories.reduce(
                    (acc, c) => acc + (c.participantsIds || []).filter((id) => Boolean(playersMap[id])).length,
                    0
                  );
                  const totalPendingEntries = activePro.categories.reduce(
                    (acc, c) => acc + (c.pendingPaymentIds || []).filter((id) => Boolean(playersMap[id])).length,
                    0
                  );
                  const collectedSoles = totalApprovedEntries * (Number(selectedTournament.entryFee) || 0);
                  const pendingSoles = totalPendingEntries * (Number(selectedTournament.entryFee) || 0);
                  return (
                    <div className="tt-includes-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong>💼 Tesorería del Torneo (Solo Organizador)</strong>
                        <button type="button" className="tt-copy-chip" onClick={handleExportTournamentCsv}>
                          ⬇ Excel (.csv)
                        </button>
                      </div>
                      <small style={{ display: 'block', marginTop: 6, color: 'var(--tt-text-muted)' }}>
                        Aprobados: <b>{totalApprovedEntries}</b> (<b>S/ {collectedSoles}</b>) · Por verificar:{' '}
                        <b>{totalPendingEntries}</b> (S/ {pendingSoles})
                      </small>
                    </div>
                  );
                })()}
              </div>
            )}

            {modalSection === 'premios' && (
              <div className="tt-tmodal-prizes-stack">
                <PrizeCollageShowcase prizes={selectedTournament.prizes} />
                <div className="tt-includes-box">
                  <strong>Incluye tu inscripción (S/ {selectedTournament.entryFee})</strong>
                  <ul>
                    {(selectedTournament.includesItems || []).map((line, i) => (
                      <li key={i}><TTIcon name="check" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} /><span>{line}</span></li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {selectedTournament.status !== 'FINISHED' && activePro.visibility !== 'PRIVATE' && (() => {
              const m1Status = getUserTournamentStatus(selectedTournament);
              const eligibleMore = activePro.categories.some(
                (c) => evaluateCategoryEligibility(c, currentUser, selectedTournament, playersMap).allowed
              );
              const isCalib = isPlayerCalibrating(currentUser);
              const isClosedAll = !eligibleMore && !isCalib;
              const isFullActiveCat =
                !activeCategoryObj.drawLocked &&
                activeBracket.enrolledPlayers.length >= Number(activeCategoryObj.drawSize || 16);
              return (
                <div className="tt-tmodal-foot" style={{ flexDirection: 'column', gap: 8 }}>
                  {m1Status === 'ENROLLED' && !eligibleMore ? (
                    <div className="tt-enrolled-pill" style={{ width: '100%', justifyContent: 'center' }}>
                      <TTIcon name="check" size={16} /> Ya estás inscrito en este torneo
                    </div>
                  ) : m1Status === 'ENROLLED' && eligibleMore ? (
                    <button
                      type="button"
                      className="tt-btn tt-btn-secondary"
                      style={{ width: '100%' }}
                      onClick={() => {
                        const target = selectedTournament;
                        setSelectedTournamentId(null);
                        handleOpenPaymentModal(target);
                      }}
                    >
                      + Inscribirme en otra categoría superior
                    </button>
                  ) : m1Status === 'PENDING_PAYMENT' ? (
                    <div style={{ display: 'flex', gap: 8, width: '100%', flexWrap: 'wrap' }}>
                      <div className="tt-verifying-pill" style={{ flex: 1, justifyContent: 'center' }}>
                        <TTIcon name="clock" size={15} /> Pago en verificación
                      </div>
                      <button
                        type="button"
                        className="tt-btn tt-btn-ghost tt-btn-sm"
                        onClick={() => handleCancelMyPendingRequest(selectedTournament)}
                      >
                        Cancelar solicitud
                      </button>
                    </div>
                  ) : isFullActiveCat && currentUser && !(activeCategoryObj.waitlistIds || []).includes(currentUser.id) ? (
                    <button
                      type="button"
                      className="tt-btn tt-btn-secondary"
                      style={{ width: '100%' }}
                      onClick={() => handleJoinCategoryWaitlist(activeCategoryObj.id)}
                    >
                      Anotarme en Lista de Espera ({activeCategoryObj.label})
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="tt-btn tt-btn-primary"
                      style={{ width: '100%' }}
                      disabled={isClosedAll}
                      onClick={() => {
                        const target = selectedTournament;
                        setSelectedTournamentId(null);
                        handleOpenPaymentModal(target);
                      }}
                    >
                      {isClosedAll
                        ? 'Inscripciones cerradas o sin cupo para tu categoría'
                        : Number(selectedTournament.entryFee) === 0
                        ? 'Inscribirme Gratis'
                        : `Inscribirme · S/ ${selectedTournament.entryFee}.00`}
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        )}
      </ModalPortal>

      {/* MODAL 2: INSCRIPCIÓN MULTI-CATEGORÍA (SINCRONIZADO REALTIME + GRATIS S/0 + CALIBRANDO) */}
      <ModalPortal
        isOpen={Boolean(paymentTournament)}
        onClose={() => setPaymentTournamentId(null)}
        title="Inscripción al Torneo"
        subtitle={paymentTournament?.name || ''}
        icon={<IconBadge name="trophy" variant="emerald" size={38} />}
        isTopLayer
      >
        {paymentTournament && (() => {
          const payPro = getTournamentProConfig(paymentTournament, playersMap);
          const payChan = payPro.paymentConfig || PAYMENT_CHANNELS;
          const catCount = Math.max(1, chosenCategoriesMulti.length);
          const totalAmount = (Number(paymentTournament.entryFee) || 0) * catCount;
          const userCalibrating = isPlayerCalibrating(currentUser);
          const calibPlayed = getPlayerCalibrationCount(currentUser);
          const dirWhatsapp = payPro.commissionWhatsapp || APP_CONFIG.supportWhatsApp;

          if (userCalibrating) {
            const leftPj = Math.max(1, CALIBRATION_MIN_MATCHES - calibPlayed);
            return (
              <div className="tt-pay-modal-stack">
                <div className="tt-tmd-director-alert">
                  <strong>⚠ Aún estás calibrando tu categoría ({calibPlayed}/{CALIBRATION_MIN_MATCHES} partidos)</strong>
                  <small>
                    Para mantener cuadros justos sin desniveles, la auto-inscripción se activa al
                    completar tus {CALIBRATION_MIN_MATCHES} partidos oficiales. Te faltan {leftPj} partido{leftPj === 1 ? '' : 's'}.
                  </small>
                </div>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--tt-text-muted)', lineHeight: 1.45 }}>
                  Si ya juegas en club y el Director conoce tu nivel, puedes pedirle un <b>pase directo en mesa</b> por WhatsApp para que te ubique en tu categoría real:
                </p>
                <a
                  href={buildWhatsappLink(
                    dirWhatsapp,
                    `Hola Director de ${paymentTournament.name}, soy ${currentUser?.name} (${currentUser?.clubName || 'Huancayo'}). Aún tengo ${calibPlayed}/${CALIBRATION_MIN_MATCHES} partidos en la app y quisiera solicitar pase manual para inscribirme en mi categoría real.`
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
                  onClick={() => setPaymentTournamentId(null)}
                >
                  Entendido · Completar mis partidos
                </button>
              </div>
            );
          }

          return (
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
                <span className={`tt-pay-balls-tag ${paymentTournament.includesBalls ? 'is-yes' : ''}`}>
                  {paymentTournament.includesBalls ? 'Con pelotas nuevas' : 'Sin pelotas'}
                </span>
              </div>

              <div className="tt-pay-field">
                <label>
                  Elige tu(s) categoría(s) · Tu nivel:{' '}
                  <b>{currentUser ? `${getCategoryByPoints(currentUser.points).name} (${Number(currentUser.points || 0).toLocaleString('es-PE')} pts)` : ''}</b>
                </label>
                <small className="tt-elig-rule-note">
                  Puedes jugar tu categoría o subir a una superior. Las categorías inferiores a tu ranking o ya sorteadas están bloqueadas.
                </small>
                <div className="tt-tmd-cats-wrap">
                  {payPro.categories.map((c) => {
                    const elig = evaluateCategoryEligibility(c, currentUser, paymentTournament, playersMap);
                    const checked = elig.allowed && chosenCategoriesMulti.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={!elig.allowed}
                        className={`tt-tmd-cat-chip ${checked ? 'is-on' : ''} ${!elig.allowed ? 'is-blocked' : ''}`}
                        onClick={() => {
                          if (!elig.allowed) return;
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
                  <p className="tt-pay-holder">Titular: {payChan.holder || PAYMENT_CHANNELS.holder}</p>
                  <div className="tt-pay-row">
                    <div><small>Yape / Plin</small><strong>{payChan.yapePlin || PAYMENT_CHANNELS.yapePlin}</strong></div>
                    <button type="button" className="tt-copy-chip" onClick={() => handleCopyText(payChan.yapePlin || PAYMENT_CHANNELS.yapePlin, 'Yape / Plin')}>Copiar</button>
                  </div>
                  {payChan.bankAccount && payChan.bankAccount !== payChan.yapePlin && (
                    <div className="tt-pay-row">
                      <div><small>{payChan.bankName || PAYMENT_CHANNELS.bankName}</small><strong>{payChan.bankAccount}</strong></div>
                      <button type="button" className="tt-copy-chip" onClick={() => handleCopyText(payChan.bankAccount, 'Cuenta')}>Copiar</button>
                    </div>
                  )}
                </div>
              )}

              <button type="button" className="tt-btn tt-btn-primary" style={{ width: '100%' }} onClick={handleSendPaymentVoucher}>
                {totalAmount === 0 ? (
                  'Confirmar Inscripción Gratuita'
                ) : (
                  <><TTIcon name="whatsapp" size={18} /> Enviar Constancia por WhatsApp</>
                )}
              </button>
            </div>
          );
        })()}
      </ModalPortal>

      {/* MODAL 3: DETALLE DE CRUCE + MODO ÁRBITRO EN VIVO + VALIDACIÓN DIRECTOR */}
      <TournamentMatchDetailModal
        match={liveActiveMatchDetail}
        tournament={selectedTournament}
        categoryLabel={activeCategoryObj?.label || ''}
        categoryFormat={activeCategoryObj?.matchFormat || ''}
        players={players}
        currentUser={currentUser}
        isDirector={isSelectedDirector}
        onClose={() => setActiveMatchDetail(null)}
        onSaveMatchPatch={handleSaveProMatchPatch}
        onOpenPlayerProfile={onOpenPlayerProfile}
        onOpenHeadToHead={onOpenHeadToHead}
        onOpenStoriesWithMatch={onOpenStoriesWithMatch}
        onNotify={onNotify}
      />

      {/* MODAL 4: CREADOR DE SALA PRIVADA CON CLAVE */}
      <CreatePrivateRoomModal
        isOpen={createPrivateOpen}
        onClose={() => setCreatePrivateOpen(false)}
        currentUser={currentUser}
        clubs={clubs}
        existingPrivateCount={myCreatedActivePrivateCount}
        existingRoomCodes={privateTournaments.map((pt) => getTournamentProConfig(pt).accessCode).filter(Boolean)}
        onCreateRoom={(room) => {
          persistTournamentUpdate(room);
          triggerHaptic('success');
          handleOpenTournamentModal(room, 'participantes');
          if (onNotify) {
            onNotify(
              `¡Sala creada! Comparte la clave ${getTournamentProConfig(room).accessCode} con tus amigos.`,
              'success'
            );
          }
        }}
        onNotify={onNotify}
      />

      {/* MODAL 5: ASISTENTE 3 PASOS ADMIN (PUBLICAR / EDITAR / DUPLICAR + CALCULADORA COSTOS) */}
      <AdminPublishTournamentModal
        isOpen={publishOfficialOpen}
        onClose={() => {
          setPublishOfficialOpen(false);
          setEditingTournamentObj(null);
          setDuplicateTournamentObj(null);
        }}
        clubs={clubs}
        players={players}
        editingTournament={editingTournamentObj}
        duplicateFrom={duplicateTournamentObj}
        onPublish={(newT, launchPopup, isEdit) => {
          persistTournamentUpdate(newT);
          if (launchPopup && onSaveEventAnnouncement) {
            onSaveEventAnnouncement({
              id: `ev-${newT.id}`,
              active: true,
              badge: '🏆 NUEVO CAMPEONATO',
              title: newT.name,
              subtitle: `${newT.clubName} · ${newT.dateLabel} · S/ ${newT.entryFee}`,
              description: `Categorías: ${newT.categoryLabel}. Inscríbete o sigue las llaves y el marcador punto a punto en vivo.`,
              imageUrl: newT.banner || ASSETS.torneoApertura,
              ctaLabel: 'Ir al Torneo e Inscribirme',
              actionType: 'tournament',
              tournamentId: newT.id,
              frequency: 'daily',
              expiresAt: getTournamentProConfig(newT).inscriptionDeadline || '',
              updatedAt: new Date().toISOString(),
            });
          }
          triggerHaptic('success');
          if (onNotify) {
            onNotify(
              launchPopup
                ? 'Campeonato Oficial publicado y Pop-up Gigante ACTIVADO.'
                : 'Campeonato Oficial publicado correctamente.',
              'success'
            );
          }
        }}
        onNotify={onNotify}
      />

      {/* MODAL 6: EDITOR POP-UP GIGANTE DE EVENTO (ADMIN) */}
      <EventAnnouncementEditorModal
        isOpen={eventEditorOpen}
        onClose={() => setEventEditorOpen(false)}
        announcement={eventAnnouncement}
        tournaments={officialTournaments}
        onSave={onSaveEventAnnouncement}
        onPreview={(draft) => {
          setEventEditorOpen(false);
          if (onPreviewEventAnnouncement) onPreviewEventAnnouncement(draft);
        }}
        onNotify={onNotify}
      />

      {/* MODAL 7: SOLICITUD DE TORNEO OFICIAL PARA CLUBES / ORGANIZADORES */}
      <RequestOfficialTournamentModal
        isOpen={requestOfficialOpen}
        onClose={() => setRequestOfficialOpen(false)}
        currentUser={currentUser}
      />

      <style>{`
        .tt-torneos-view { display: flex; flex-direction: column; gap: 13px; }
        .tt-season-strip { border-radius: 20px; padding: 14px 15px; background: var(--tt-surface); border: 1px solid var(--tt-border); box-shadow: inset 0 1px 0 rgba(255,255,255,0.1), var(--tt-shadow-sm); display: flex; flex-direction: column; gap: 10px; }
        .tt-sp-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .tt-sp-eyebrow { display: block; font-size: 0.6rem; font-weight: 900; letter-spacing: 0.09em; color: var(--tt-emerald-text); }
        .tt-sp-title { margin: 2px 0 0; font-family: var(--tt-font-display); font-style: italic; font-weight: 900; font-size: 1.48rem; line-height: 1; color: var(--tt-text); }
        .tt-sp-pct-pill { padding: 5px 10px; border-radius: 999px; background: var(--tt-surface-2); border: 1px solid var(--tt-border-medium); color: var(--tt-text); font-size: 0.65rem; font-weight: 900; white-space: nowrap; }
        .tt-swings-track { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }
        .tt-swing-step { display: flex; flex-direction: column; gap: 4px; }
        .tt-swing-bar { height: 5px; border-radius: 999px; background: var(--tt-surface-2); }
        .tt-swing-step.is-done .tt-swing-bar { background: rgba(0, 220, 125, 0.45); }
        .tt-torneos-view.is-light .tt-swing-step.is-done .tt-swing-bar { background: rgba(30, 7, 52, 0.35); }
        .tt-swing-step.is-active .tt-swing-bar { background: #00DC7D; box-shadow: 0 0 10px rgba(0, 220, 125, 0.55); }
        .tt-torneos-view.is-light .tt-swing-step.is-active .tt-swing-bar { background: #1E0734; box-shadow: none; }
        .tt-swing-step strong { font-size: 0.66rem; font-weight: 800; color: var(--tt-text-muted); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tt-swing-step.is-active strong { color: var(--tt-text); font-weight: 900; }

        .tt-tn-subtabs { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); padding: 4px; border-radius: 17px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); box-shadow: inset 0 1px 0 rgba(255,255,255,0.1); }
        .tt-tn-subtab-slider { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc((100% - 8px) / 3); border-radius: 12px; background: linear-gradient(135deg, #00DC7D 0%, #00B365 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,0.42), 0 6px 16px rgba(0, 220, 125, 0.28); transition: transform 320ms cubic-bezier(0.22, 1.24, 0.36, 1), background 300ms ease; pointer-events: none; z-index: 0; }
        .tt-tn-subtab-slider.is-champagne { background: linear-gradient(135deg, #F5E1A4 0%, #CCA046 100%); box-shadow: inset 0 1px 0 rgba(255,255,255,0.5), 0 6px 16px rgba(204, 160, 70, 0.34); }
        .tt-torneos-view.is-light .tt-tn-subtab-slider:not(.is-champagne) { background: #1E0734; }
        .tt-tn-subtab { position: relative; z-index: 1; min-height: 40px; border-radius: 12px; font-size: 0.78rem; font-weight: 800; color: var(--tt-text-muted); }
        .tt-tn-subtab.is-active { color: #10021E; font-weight: 900; }
        .tt-torneos-view.is-light .tt-tn-subtab.is-active:not(.is-champagne) { color: #00DC7D; }
        .tt-tn-subtab.is-champagne.is-active { color: #1B1202; }

        .tt-tn-stack { display: flex; flex-direction: column; gap: 13px; }
        .tt-tn-panel-reveal { animation: ttTnReveal 320ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        .tt-tn-master-reveal { animation: ttMasterIn 380ms cubic-bezier(0.22, 1.12, 0.36, 1) both; }
        @keyframes ttTnReveal { from { opacity: 0; transform: translateY(9px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes ttMasterIn { from { opacity: 0; transform: scale(0.98) translateY(10px); } to { opacity: 1; transform: scale(1) translateY(0); } }

        .tt-tournaments-grid { display: grid; grid-template-columns: 1fr; gap: 14px; }
        @media (min-width: 760px) { .tt-tournaments-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        .tt-tcard { border-radius: 23px; overflow: hidden; background: var(--tt-surface); border: 1px solid var(--tt-border); box-shadow: inset 0 1px 0 rgba(255,255,255,0.1), var(--tt-shadow-sm); display: flex; flex-direction: column; animation: ttTnReveal 340ms cubic-bezier(0.22, 1, 0.36, 1) both; animation-delay: var(--tn-delay, 0ms); }
        .tt-tcard-hero { position: relative; min-height: 178px; cursor: pointer; display: flex; flex-direction: column; justify-content: space-between; padding: 13px 14px; background: #160428; overflow: hidden; }
        .tt-tcard-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .tt-tcard-scrim { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(16,4,30,0.45) 0%, rgba(16,4,30,0.18) 44%, rgba(14,3,26,0.94) 100%); }
        .tt-tcard-top-badges { position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .tt-tcard-status { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 0.63rem; font-weight: 900; letter-spacing: 0.06em; }
        .tt-tcard-status.is-live { background: #00DC7D; color: #10021E; }
        .tt-tcard-status.is-open { background: #FAF9F5; color: #1E0734; }
        .tt-tcard-status.is-soon { background: rgba(250,249,245,0.18); color: #FAF9F5; backdrop-filter: blur(8px); }
        .tt-tcard-status.is-done { background: rgba(148,163,184,0.25); color: #FAF9F5; }
        .tt-live-tiny { width: 6px; height: 6px; border-radius: 50%; background: #10021E; animation: ttLivePulse 1.6s infinite; }
        .tt-tcard-date-glass { padding: 4px 10px; border-radius: 999px; background: rgba(16,4,30,0.78); border: 1px solid rgba(250,249,245,0.22); color: #FAF9F5; font-size: 0.66rem; font-weight: 800; }
        .tt-tcard-hero-bottom { position: relative; z-index: 2; display: flex; align-items: flex-end; justify-content: space-between; gap: 10px; }
        .tt-tcard-surface { display: block; font-size: 0.68rem; font-weight: 700; color: rgba(250,249,245,0.8); margin-bottom: 2px; }
        .tt-tcard-title { margin: 0; font-family: var(--tt-font-display); font-weight: 900; font-size: 1.24rem; line-height: 1.06; color: #FAF9F5; }
        .tt-tcard-club-logo { width: 44px; height: 44px; border-radius: 13px; background: #FFFFFF; border: 2px solid #FAF9F5; overflow: hidden; flex-shrink: 0; }
        .tt-tcard-body { padding: 13px; display: flex; flex-direction: column; gap: 10px; }
        .tt-tcard-specs-row { display: flex; flex-wrap: wrap; gap: 6px; }
        .tt-spec-chip { padding: 4px 9px; border-radius: 999px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); font-size: 0.69rem; font-weight: 700; color: var(--tt-text-secondary); }
        .tt-spec-chip.is-fee { background: #FAF9F5; color: #1E0734; border-color: transparent; font-weight: 900; }
        .tt-torneos-view.is-light .tt-spec-chip.is-fee { background: #1E0734; color: #FAF9F5; }
        .tt-spec-chip.is-ok { border-color: rgba(0,220,125,0.35); color: var(--tt-emerald-text); }
        .tt-spots-box { display: flex; flex-direction: column; gap: 5px; }
        .tt-spots-head { display: flex; justify-content: space-between; font-size: 0.72rem; color: var(--tt-text-muted); }
        .tt-spots-head strong { color: var(--tt-text); }
        .tt-spots-track { height: 6px; border-radius: 999px; background: var(--tt-surface-2); overflow: hidden; }
        .tt-spots-fill { height: 100%; border-radius: 999px; background: #00DC7D; transition: width 480ms ease; }
        .tt-torneos-view.is-light .tt-spots-fill { background: #1E0734; }
        .tt-tcard-prize-strip { display: flex; align-items: center; gap: 8px; padding: 9px 11px; border-radius: 12px; background: var(--tt-surface-2); font-size: 0.74rem; font-weight: 700; }
        .tt-tcard-actions { display: flex; align-items: center; gap: 8px; }
        .tt-enrolled-pill, .tt-verifying-pill { min-height: 40px; padding: 0 13px; border-radius: 12px; display: inline-flex; align-items: center; gap: 6px; font-size: 0.76rem; font-weight: 800; }
        .tt-enrolled-pill { background: rgba(0,220,125,0.14); border: 1px solid rgba(0,220,125,0.45); color: var(--tt-emerald-text); }
        .tt-verifying-pill { background: rgba(229,193,108,0.16); border: 1px solid rgba(229,193,108,0.48); color: #E5C16C; }
        .tt-torneos-view.is-light .tt-verifying-pill { color: #8A5D10; }

        .tt-master-compact-hero { position: relative; border-radius: 24px; overflow: hidden; padding: 15px; background: #160428; color: #FAF9F5; border: 1px solid rgba(229,193,108,0.4); box-shadow: 0 16px 36px rgba(8,1,18,0.42); display: flex; flex-direction: column; gap: 13px; }
        .tt-master-hero-bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0.36; }
        .tt-master-hero-scrim { position: absolute; inset: 0; background: linear-gradient(155deg, rgba(22,4,40,0.92) 0%, rgba(28,7,48,0.8) 55%, rgba(14,2,26,0.97) 100%); }
        .tt-mch-top { position: relative; z-index: 2; }
        .tt-mch-brand { display: flex; align-items: center; gap: 11px; }
        .tt-mch-trophy { width: 46px; height: 46px; object-fit: contain; flex-shrink: 0; }
        .tt-mch-tag { display: block; font-size: 0.6rem; font-weight: 900; letter-spacing: 0.1em; color: #E5C16C; }
        .tt-mch-title { margin: 2px 0 0; font-family: var(--tt-font-display); font-style: italic; font-weight: 900; font-size: 1.56rem; line-height: 1; }

        .tt-flip-strip { position: relative; z-index: 2; padding: 10px 12px; border-radius: 16px; background: rgba(12,2,22,0.72); border: 1px solid rgba(250,249,245,0.14); backdrop-filter: blur(10px); display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
        .tt-flip-meta { display: inline-flex; align-items: center; gap: 7px; font-size: 0.64rem; letter-spacing: 0.08em; }
        .tt-flip-dot { width: 7px; height: 7px; border-radius: 50%; background: #00DC7D; animation: ttLivePulse 1.8s infinite; }
        .tt-flip-clock { display: inline-flex; align-items: flex-start; gap: 5px; margin-left: auto; }
        .tt-flip-unit { display: flex; flex-direction: column; align-items: center; gap: 3px; }
        .tt-flip-card { position: relative; min-width: 38px; height: 36px; padding: 0 5px; border-radius: 8px; background: linear-gradient(180deg, #2B0D4B 0%, #21083B 49%, #140425 51%, #1D0734 100%); border: 1px solid rgba(250,249,245,0.18); display: inline-flex; align-items: center; justify-content: center; animation: ttFlipTick 360ms cubic-bezier(0.22,1.15,0.36,1) both; }
        @keyframes ttFlipTick { 0% { transform: rotateX(-38deg); opacity: 0.72; } 100% { transform: rotateX(0); opacity: 1; } }
        .tt-flip-num { font-family: var(--tt-font-display); font-size: 1.24rem; font-weight: 900; line-height: 1; color: #FAF9F5; font-variant-numeric: tabular-nums; }
        .tt-flip-hinge { position: absolute; left: 0; right: 0; top: 50%; height: 1.5px; background: rgba(8,1,16,0.88); pointer-events: none; }
        .tt-flip-lbl { font-size: 0.5rem; font-weight: 900; letter-spacing: 0.08em; color: rgba(250,249,245,0.6); }
        .tt-flip-sep { font-family: var(--tt-font-display); font-size: 1.05rem; color: #E5C16C; padding-top: 6px; font-weight: 900; }

        .tt-master-pills-bar { position: relative; z-index: 2; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
        .tt-master-pill { min-height: 34px; padding: 0 6px; border-radius: 10px; background: rgba(250,249,245,0.1); border: 1px solid rgba(250,249,245,0.16); color: rgba(250,249,245,0.84); font-size: 0.71rem; font-weight: 800; white-space: nowrap; }
        .tt-master-pill.is-active { background: #FAF9F5; border-color: #FAF9F5; color: #1E0734; font-weight: 900; }

        .tt-master-q-list { display: flex; flex-direction: column; gap: 8px; }
        .tt-master-q-row { display: flex; align-items: center; gap: 11px; padding: 10px 13px; border-radius: 17px; background: var(--tt-surface); border: 1px solid var(--tt-border); cursor: pointer; }
        .tt-master-q-row.is-podium { border-color: rgba(229,193,108,0.38); }
        .tt-master-q-num { font-family: var(--tt-font-display); font-size: 1.32rem; font-weight: 900; min-width: 28px; }
        .tt-master-q-row.is-podium .tt-master-q-num { color: #E5C16C; }
        .tt-torneos-view.is-light .tt-master-q-row.is-podium .tt-master-q-num { color: #9A6B16; }
        .tt-master-q-row strong { display: block; font-size: 0.9rem; }
        .tt-master-q-row small { font-size: 0.72rem; color: var(--tt-text-muted); }
        .tt-master-q-pts { text-align: right; }
        .tt-master-q-pts strong { font-family: var(--tt-font-display); font-size: 1.2rem; color: var(--tt-emerald-text); }
        .tt-master-q-pts span { font-size: 0.54rem; font-weight: 800; color: var(--tt-text-muted); }

        .tt-master-groups-grid, .tt-master-rewards-wrap { display: grid; grid-template-columns: 1fr; gap: 12px; }
        @media (min-width: 720px) { .tt-master-groups-grid, .tt-master-rewards-wrap { grid-template-columns: 1fr 1fr; } }
        .tt-group-card { border-radius: 20px; background: var(--tt-surface); border: 1px solid var(--tt-border); overflow: hidden; }
        .tt-group-card-head { padding: 11px 14px; background: #1E0734; color: #FAF9F5; display: flex; justify-content: space-between; align-items: center; }
        .tt-group-card-head strong { font-size: 0.76rem; color: #E5C16C; }
        .tt-group-card-head span { font-size: 0.68rem; opacity: 0.76; }
        .tt-group-row { display: flex; align-items: center; gap: 10px; padding: 10px 13px; border-bottom: 1px solid var(--tt-border); cursor: pointer; }
        .tt-group-row:last-child { border-bottom: none; }
        .tt-group-row.is-advancing { box-shadow: inset 3px 0 0 #00DC7D; }
        .tt-group-seed { font-family: var(--tt-font-display); font-size: 1.1rem; font-weight: 900; min-width: 24px; color: var(--tt-text-muted); }
        .tt-group-row strong { display: block; font-size: 0.86rem; }
        .tt-group-row small { display: block; font-size: 0.7rem; color: var(--tt-text-muted); }
        .tt-group-pts-val { font-family: var(--tt-font-display); font-size: 1.08rem; color: var(--tt-emerald-text); }

        .tt-master-phases-grid { display: grid; grid-template-columns: 1fr; gap: 10px; }
        @media (min-width: 680px) { .tt-master-phases-grid { grid-template-columns: repeat(3, 1fr); } }
        .tt-phase-tile { border-radius: 19px; padding: 14px; background: var(--tt-surface); border: 1px solid var(--tt-border); display: flex; flex-direction: column; gap: 6px; }
        .tt-phase-top { display: flex; align-items: center; justify-content: space-between; }
        .tt-phase-num { font-family: var(--tt-font-display); font-size: 1.4rem; font-weight: 900; color: #E5C16C; line-height: 1; }
        .tt-phase-tile h3 { margin: 2px 0 0; font-size: 0.92rem; font-weight: 900; }
        .tt-phase-tile p { margin: 0; font-size: 0.76rem; line-height: 1.38; color: var(--tt-text-muted); }

        .tt-mr-card { border-radius: 20px; padding: 15px; background: var(--tt-surface); border: 1px solid var(--tt-border); display: flex; flex-direction: column; gap: 8px; }
        .tt-mr-card.is-annual { border-color: rgba(229,193,108,0.45); }
        .tt-mr-kicker { font-size: 0.62rem; font-weight: 900; letter-spacing: 0.08em; color: var(--tt-emerald-text); }
        .tt-mr-kicker.is-gold { color: #E5C16C; }
        .tt-torneos-view.is-light .tt-mr-kicker.is-gold { color: #9A6B16; }
        .tt-mr-card h3 { margin: 0; font-size: 0.96rem; }
        .tt-mr-podium { display: flex; flex-direction: column; gap: 7px; }
        .tt-mr-item { padding: 9px 11px; border-radius: 13px; background: var(--tt-surface-2); display: flex; flex-direction: column; gap: 2px; font-size: 0.76rem; }

        .tt-hof-filters { display: flex; gap: 7px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
        .tt-hof-filters::-webkit-scrollbar { display: none; }
        .tt-hof-chip { flex-shrink: 0; min-height: 34px; padding: 0 13px; border-radius: 999px; font-size: 0.74rem; font-weight: 700; background: var(--tt-surface-2); border: 1px solid var(--tt-border); color: var(--tt-text-muted); }
        .tt-hof-chip.is-active { background: #FAF9F5; border-color: #FAF9F5; color: #1E0734; font-weight: 900; }
        .tt-torneos-view.is-light .tt-hof-chip.is-active { background: #1E0734; border-color: #1E0734; color: #00DC7D; }
        .tt-hof-visual-grid { display: grid; grid-template-columns: 1fr; gap: 11px; }
        @media (min-width: 680px) { .tt-hof-visual-grid { grid-template-columns: repeat(2, 1fr); } }
        .tt-hof-card { border-radius: 22px; padding: 12px; background: var(--tt-surface); border: 1px solid var(--tt-border); display: flex; gap: 12px; cursor: pointer; }
        .tt-hof-portrait { position: relative; width: 92px; min-height: 116px; border-radius: 16px; overflow: hidden; border: 2px solid rgba(229,193,108,0.75); background: #160428; flex-shrink: 0; }
        .tt-hof-crown-pill { position: absolute; left: 5px; right: 5px; bottom: 5px; padding: 3px 5px; border-radius: 8px; background: rgba(16,4,30,0.88); color: #E5C16C; font-size: 0.54rem; font-weight: 900; display: inline-flex; align-items: center; justify-content: center; gap: 3px; }
        .tt-hof-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
        .tt-hof-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
        .tt-hof-cat-tag { padding: 2px 8px; border-radius: 999px; background: var(--tt-surface-2); font-size: 0.62rem; font-weight: 800; }
        .tt-hof-date-tag { font-size: 0.64rem; font-weight: 800; color: var(--tt-text-muted); }
        .tt-hof-surname { font-family: var(--tt-font-display); font-size: 1.42rem; font-weight: 900; line-height: 0.98; margin-top: 2px; }
        .tt-hof-fullname { font-size: 0.74rem; font-weight: 700; color: var(--tt-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tt-hof-tourney { font-size: 0.7rem; color: var(--tt-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tt-hof-foot { margin-top: auto; padding-top: 7px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .tt-hof-stats { display: inline-flex; align-items: center; gap: 6px; font-size: 0.68rem; font-weight: 900; }
        .tt-hof-stats .is-rec { padding: 3px 8px; border-radius: 8px; background: rgba(0,220,125,0.14); color: var(--tt-emerald-text); }
        .tt-hof-stats .is-pct { color: var(--tt-text-muted); }
        .tt-hof-h2h-btn { padding: 4px 10px; border-radius: 8px; border: 1px solid var(--tt-border-medium); color: var(--tt-text); font-size: 0.66rem; font-weight: 800; }

        .tt-tmodal-wrap, .tt-bracket-section, .tt-participants-section, .tt-tmodal-prizes-stack, .tt-pay-modal-stack { display: flex; flex-direction: column; gap: 12px; }
        .tt-tmodal-tabs, .tt-rounds-pills { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
        .tt-tmodal-tab { flex-shrink: 0; min-height: 36px; padding: 0 13px; border-radius: 11px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); color: var(--tt-text-muted); font-size: 0.75rem; font-weight: 800; }
        .tt-tmodal-tab.is-active { background: #1E0734; border-color: #00DC7D; color: #00DC7D; }
        .tt-round-pill { flex-shrink: 0; min-height: 33px; padding: 0 12px; border-radius: 999px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); color: var(--tt-text-muted); font-size: 0.72rem; font-weight: 800; }
        .tt-round-pill.is-active { background: rgba(0,220,125,0.16); border-color: #00DC7D; color: var(--tt-emerald-text); }
        .tt-round-pill.is-final.is-active { background: linear-gradient(135deg, #F5E1A4 0%, #CCA046 100%); border-color: transparent; color: #1B1202; }
        .tt-bracket-matches-grid, .tt-enrolled-grid, .tt-prize-collage-grid { display: grid; grid-template-columns: 1fr; gap: 9px; }
        @media (min-width: 640px) { .tt-bracket-matches-grid, .tt-enrolled-grid, .tt-prize-collage-grid { grid-template-columns: 1fr 1fr; } }
        .tt-bm-card { border-radius: 16px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); overflow: hidden; }
        .tt-bm-card.is-done { border-color: rgba(0,220,125,0.34); }
        .tt-bm-head { padding: 7px 11px; background: rgba(24,6,43,0.22); border-bottom: 1px solid var(--tt-border); display: flex; justify-content: space-between; font-size: 0.68rem; font-weight: 800; color: var(--tt-text-muted); }
        .tt-bm-state.finished { color: var(--tt-emerald-text); }
        .tt-bm-slot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; cursor: pointer; }
        .tt-bm-slot.is-winner { background: rgba(0,220,125,0.11); }
        .tt-bm-slot.is-loser { opacity: 0.6; }
        .tt-bm-divider { height: 1px; background: var(--tt-border); }
        .tt-bm-player-left { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .tt-bm-tbd-avatar { width: 30px; height: 30px; border-radius: 50%; background: var(--tt-surface); border: 1px dashed var(--tt-border); display: inline-flex; align-items: center; justify-content: center; font-size: 0.78rem; font-weight: 800; color: var(--tt-text-muted); flex-shrink: 0; }
        .tt-bm-name { display: block; font-size: 0.82rem; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .tt-bm-sub { display: block; font-size: 0.66rem; color: var(--tt-text-muted); }
        .tt-bm-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
        .tt-bm-win-arrow { color: #00DC7D; font-size: 0.8rem; font-weight: 900; }
        .tt-bm-admin-pick { padding: 3px 8px; border-radius: 999px; background: #00DC7D; color: #10021E; font-size: 0.66rem; font-weight: 900; }
        .tt-enrolled-row { display: flex; align-items: center; gap: 9px; padding: 9px 11px; border-radius: 14px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); cursor: pointer; }
        .tt-enrolled-num { font-family: var(--tt-font-display); font-size: 1rem; font-weight: 900; min-width: 22px; color: var(--tt-text-muted); }
        .tt-enrolled-row strong { display: block; font-size: 0.82rem; }
        .tt-enrolled-row small { display: block; font-size: 0.68rem; color: var(--tt-text-muted); }
        .tt-enrolled-pts { font-size: 0.74rem; font-weight: 800; color: var(--tt-emerald-text); }
        .tt-admin-pending-box { padding: 12px; border-radius: 14px; background: rgba(229,193,108,0.14); border: 1px solid rgba(229,193,108,0.45); display: flex; flex-direction: column; gap: 8px; font-size: 0.8rem; }
        .tt-admin-pending-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .tt-prize-tile { display: flex; align-items: center; gap: 11px; padding: 12px; border-radius: 15px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); }
        .tt-prize-tile.is-featured { grid-column: 1 / -1; border-color: rgba(229,193,108,0.45); }
        .tt-prize-tile-label { display: block; font-size: 0.6rem; font-weight: 900; letter-spacing: 0.08em; color: var(--tt-text-muted); }
        .tt-prize-tile-val { display: block; font-size: 0.84rem; font-weight: 800; margin-top: 2px; }
        .tt-includes-box { padding: 13px; border-radius: 15px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); font-size: 0.8rem; }
        .tt-includes-box ul { margin: 8px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
        .tt-includes-box li { display: flex; align-items: flex-start; gap: 7px; font-size: 0.77rem; color: var(--tt-text-muted); }
        .tt-tmodal-foot { padding-top: 6px; border-top: 1px solid var(--tt-border); }
        .tt-pay-hero-box { padding: 14px; border-radius: 18px; background: linear-gradient(135deg, #24093F 0%, #130322 100%); color: #FAF9F5; border: 1px solid rgba(0,220,125,0.35); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
        .tt-pay-hero-box span { display: block; font-size: 0.64rem; font-weight: 800; opacity: 0.74; }
        .tt-pay-hero-box strong { font-family: var(--tt-font-display); font-size: 1.85rem; line-height: 1; color: #00DC7D; }
        .tt-pay-balls-tag { padding: 6px 11px; border-radius: 999px; background: rgba(250,249,245,0.14); font-size: 0.72rem; font-weight: 800; }
        .tt-pay-balls-tag.is-yes { background: rgba(0,220,125,0.2); color: #7CF5C0; }
        .tt-pay-field { display: flex; flex-direction: column; gap: 6px; }
        .tt-pay-field label { font-size: 0.74rem; font-weight: 800; color: var(--tt-text-muted); }
        .tt-pay-select { min-height: 44px; padding: 0 12px; border-radius: 13px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); color: var(--tt-text); font-size: 16px; font-weight: 700; }
        .tt-pay-channels-box { padding: 13px; border-radius: 16px; background: var(--tt-surface-2); border: 1px solid var(--tt-border); display: flex; flex-direction: column; gap: 9px; }
        .tt-pay-channels-title { font-size: 0.65rem; font-weight: 900; letter-spacing: 0.09em; color: var(--tt-emerald-text); }
        .tt-pay-holder { margin: -4px 0 2px; font-size: 0.74rem; color: var(--tt-text-muted); }
        .tt-pay-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; border-radius: 12px; background: var(--tt-surface); border: 1px solid var(--tt-border); }
        .tt-pay-row small { display: block; font-size: 0.65rem; color: var(--tt-text-muted); }
        .tt-pay-row strong { font-size: 0.88rem; }
        .tt-copy-chip { padding: 6px 11px; border-radius: 999px; background: rgba(0,220,125,0.16); color: var(--tt-emerald-text); font-size: 0.72rem; font-weight: 800; }
        
        /* ==================================================================
           TORNEOS PRO V2: 4 PESTAÑAS, ÁRBOL PANORÁMICO, ÁRBITRO Y SALAS PRIVADAS
           ================================================================== */
        .tt-tn-subtabs.is-four {
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
        .tt-tn-subtab-slider.is-four {
          width: calc((100% - 8px) / 4);
        }
        .tt-tn-subtabs.is-four .tt-tn-subtab {
          font-size: 0.72rem;
          padding: 0 4px;
          white-space: nowrap;
        }
        .tt-tn-admin-bar {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }
        .tt-tcard-org-line {
          display: block;
          font-size: 0.7rem;
          color: var(--tt-text-muted);
          margin-top: -3px;
        }

        /* SALAS PRIVADAS (ESTILO VIDEOJUEGO) */
        .tt-priv-hero-card {
          padding: 15px;
          border-radius: 22px;
          background: linear-gradient(145deg, #270A46 0%, #140324 100%);
          border: 1.5px solid rgba(0, 220, 125, 0.45);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 5px 0 #0D0219;
          color: #FAF9F5;
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .tt-priv-kicker {
          display: block;
          font-size: 0.6rem;
          font-weight: 900;
          letter-spacing: 0.09em;
          color: #7CF5C0;
        }
        .tt-priv-hero-top h2 {
          margin: 3px 0 4px;
          font-family: var(--tt-font-display);
          font-size: 1.46rem;
          line-height: 1;
        }
        .tt-priv-hero-top p {
          margin: 0;
          font-size: 0.76rem;
          line-height: 1.42;
          color: rgba(250, 249, 245, 0.82);
        }
        .tt-priv-join-row {
          display: flex;
          gap: 8px;
          align-items: center;
        }
        .tt-priv-code-input {
          flex: 1;
          min-width: 120px;
          font-weight: 900;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .tt-priv-room-card {
          padding: 13px;
          border-radius: 19px;
          background: var(--tt-surface);
          border: 1px solid var(--tt-border);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), var(--tt-shadow-sm);
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .tt-priv-rc-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-priv-code-pill {
          display: inline-block;
          padding: 3px 8px;
          border-radius: 7px;
          background: rgba(0, 220, 125, 0.16);
          border: 1px solid rgba(0, 220, 125, 0.45);
          color: var(--tt-emerald-text);
          font-size: 0.62rem;
          font-weight: 900;
          letter-spacing: 0.06em;
        }
        .tt-priv-rc-head h3 {
          margin: 5px 0 2px;
          font-size: 0.98rem;
          font-weight: 900;
        }
        .tt-priv-rc-head small {
          display: block;
          font-size: 0.71rem;
          color: var(--tt-text-muted);
        }
        .tt-priv-rc-actions {
          display: flex;
          gap: 7px;
          align-items: center;
        }
        .tt-priv-official-cta {
          width: 100%;
          padding: 12px 14px;
          border-radius: 16px;
          background: var(--tt-surface-2);
          border: 1.5px dashed rgba(229, 193, 108, 0.5);
          color: var(--tt-text);
          text-align: left;
          cursor: pointer;
        }
        .tt-priv-official-cta strong {
          display: block;
          font-size: 0.8rem;
          color: #E5C16C;
        }
        .tt-torneos-view.is-light .tt-priv-official-cta strong {
          color: #8A5D10;
        }
        .tt-priv-official-cta small {
          display: block;
          font-size: 0.7rem;
          color: var(--tt-text-muted);
          margin-top: 2px;
        }

        /* BANNER CLAVE + TU PRÓXIMO CRUCE + SELECTOR MULTI-CATEGORÍA */
        .tt-priv-modal-banner {
          padding: 10px 12px;
          border-radius: 14px;
          background: rgba(0, 220, 125, 0.12);
          border: 1px solid rgba(0, 220, 125, 0.4);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .tt-priv-modal-banner small {
          display: block;
          font-size: 0.58rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          color: var(--tt-emerald-text);
        }
        .tt-priv-modal-banner strong {
          font-family: var(--tt-font-display);
          font-size: 1.15rem;
          letter-spacing: 0.06em;
        }
        .tt-my-next-match-banner {
          width: 100%;
          padding: 12px 13px;
          border-radius: 16px;
          background: linear-gradient(135deg, rgba(0, 220, 125, 0.2) 0%, #240A42 70%);
          border: 1.5px solid rgba(0, 220, 125, 0.65);
          color: #FAF9F5;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          text-align: left;
          cursor: pointer;
        }
        .tt-mnm-kicker {
          display: block;
          font-size: 0.59rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          color: #7CF5C0;
          text-transform: uppercase;
        }
        .tt-my-next-match-banner strong {
          display: block;
          font-size: 0.88rem;
          margin-top: 2px;
        }
        .tt-my-next-match-banner small {
          display: block;
          font-size: 0.68rem;
          color: rgba(250, 249, 245, 0.78);
          margin-top: 2px;
        }
        .tt-mnm-go {
          padding: 6px 11px;
          border-radius: 10px;
          background: #00DC7D;
          color: #0D0219;
          font-size: 0.72rem;
          font-weight: 900;
          white-space: nowrap;
        }

        .tt-cat-selector-rail {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          padding-bottom: 3px;
          scrollbar-width: none;
        }
        .tt-cat-selector-rail::-webkit-scrollbar {
          display: none;
        }
        .tt-cat-pill-pro {
          flex-shrink: 0;
          min-height: 36px;
          padding: 0 12px;
          border-radius: 999px;
          background: var(--tt-surface-2);
          border: 1.5px solid var(--tt-border);
          color: var(--tt-text-muted);
          font-size: 0.74rem;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
        }
        .tt-cat-pill-pro small {
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.12);
          font-size: 0.64rem;
        }
        .tt-cat-pill-pro.is-on {
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          border-color: rgba(168, 255, 218, 0.8);
          color: #0D0219;
          font-weight: 900;
        }
        .tt-cat-pill-pro.is-on small {
          background: rgba(13, 2, 25, 0.22);
          color: #0D0219;
        }

        /* CONMUTADOR ÁRBOL vs TARJETAS */
        .tt-bracket-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .tt-bview-switch {
          display: inline-flex;
          gap: 4px;
          padding: 4px;
          border-radius: 12px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
        }
        .tt-bview-switch button {
          padding: 5px 12px;
          border-radius: 8px;
          font-size: 0.72rem;
          font-weight: 800;
          color: var(--tt-text-muted);
        }
        .tt-bview-switch button.is-on {
          background: #1E0734;
          color: #00DC7D;
          font-weight: 900;
        }
        .tt-bt-live-hint {
          font-size: 0.68rem;
          font-weight: 800;
          color: var(--tt-emerald-text);
        }

        /* ÁRBOL PANORÁMICO SIN RECORTES + CONECTORES */
        .tt-ptree-scroll {
          width: 100%;
          overflow-x: auto;
          padding: 8px 12px 14px;
          border-radius: 18px;
          background: rgba(13, 2, 25, 0.45);
          border: 1px solid var(--tt-border);
          -webkit-overflow-scrolling: touch;
          box-sizing: border-box;
        }
        .tt-torneos-view.is-light .tt-ptree-scroll {
          background: #F4F0FA;
        }
        .tt-ptree-board {
          display: flex;
          align-items: stretch;
          gap: 22px;
          min-width: max-content;
          padding-right: 12px;
        }
        .tt-ptree-col {
          width: 212px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          flex-shrink: 0;
        }
        .tt-ptree-col-head {
          padding: 5px 10px;
          border-radius: 9px;
          background: rgba(0, 220, 125, 0.14);
          border: 1px solid rgba(0, 220, 125, 0.35);
          color: var(--tt-emerald-text);
          font-size: 0.64rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          text-align: center;
        }
        .tt-ptree-col-head.is-final {
          background: rgba(229, 193, 108, 0.22);
          border-color: rgba(229, 193, 108, 0.55);
          color: #E5C16C;
        }
        .tt-torneos-view.is-light .tt-ptree-col-head.is-final {
          color: #8A5D10;
        }
        .tt-ptree-col-body {
          flex: 1;
          display: flex;
          flex-direction: column;
          justify-content: space-around;
          gap: 12px;
        }
        .tt-ptree-match {
          position: relative;
          width: 100%;
          border-radius: 14px;
          overflow: visible;
          background: linear-gradient(180deg, #2A0F4A 0%, #1A0632 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.16);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.28);
          color: #FAF9F5;
          text-align: left;
          cursor: pointer;
          padding: 0;
        }
        .tt-torneos-view.is-light .tt-ptree-match {
          background: #FFFFFF;
          border-color: rgba(30, 7, 52, 0.18);
          color: #1E0734;
        }
        .tt-ptree-match.has-connector::after {
          content: '';
          position: absolute;
          top: 50%;
          right: -22px;
          width: 22px;
          height: 2px;
          background: rgba(0, 220, 125, 0.45);
          pointer-events: none;
        }
        .tt-ptree-match.is-in_play {
          border-color: #00DC7D;
          box-shadow: 0 0 16px rgba(0, 220, 125, 0.35);
        }
        .tt-ptree-match.is-pending_validation {
          border-color: #E5C16C;
        }
        .tt-ptree-m-top {
          padding: 5px 9px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.1);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 0.6rem;
          font-weight: 800;
          opacity: 0.85;
        }
        .tt-ptree-live {
          color: #22F397;
          font-weight: 900;
        }
        .tt-ptree-val {
          color: #F4DA92;
          font-weight: 900;
        }
        .tt-ptree-score {
          color: #7CF5C0;
          font-weight: 900;
        }
        .tt-ptree-dl {
          padding: 1px 6px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.16);
          font-size: 0.56rem;
        }
        .tt-ptree-dl.is-exp {
          background: rgba(239, 68, 68, 0.25);
          color: #FCA5A5;
        }
        .tt-ptree-slot {
          padding: 7px 9px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          font-size: 0.74rem;
          font-weight: 800;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }
        .tt-ptree-slot:last-of-type {
          border-bottom: none;
        }
        .tt-ptree-slot.is-win {
          background: rgba(0, 220, 125, 0.15);
          color: #7CF5C0;
        }
        .tt-torneos-view.is-light .tt-ptree-slot.is-win {
          color: #007A44;
        }
        .tt-ptree-slot.is-bye {
          opacity: 0.55;
          font-style: italic;
        }
        .tt-ptree-pname {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tt-ptree-foot {
          padding: 4px 9px 6px;
          font-size: 0.58rem;
          opacity: 0.72;
          border-top: 1px solid rgba(255, 255, 255, 0.08);
        }

        /* TARJETA MATCH PRO + DETALLE + MODO ÁRBITRO EN VIVO */
        .tt-bm-card.is-live-card {
          border-color: #00DC7D;
          box-shadow: 0 0 18px rgba(0, 220, 125, 0.25);
        }
        .tt-bm-card.is-pending-val {
          border-color: #E5C16C;
        }
        .tt-bm-slot.is-bye-slot {
          opacity: 0.55;
          font-style: italic;
        }
        .tt-bm-pro-foot {
          padding: 6px 11px;
          background: rgba(0, 220, 125, 0.08);
          border-top: 1px solid var(--tt-border);
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.66rem;
          color: var(--tt-text-muted);
        }
        .tt-bm-pro-foot b {
          color: var(--tt-emerald-text);
        }

        .tt-tmd-stack {
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .tt-tmd-meta-strip {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .tt-tmd-pill {
          padding: 4px 10px;
          border-radius: 999px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          font-size: 0.66rem;
          font-weight: 900;
        }
        .tt-tmd-pill.is-in_play {
          background: rgba(0, 220, 125, 0.18);
          border-color: #00DC7D;
          color: var(--tt-emerald-text);
        }
        .tt-tmd-pill.is-pending_validation,
        .tt-tmd-pill.is-warn {
          background: rgba(229, 193, 108, 0.18);
          border-color: #E5C16C;
          color: #E5C16C;
        }
        .tt-tmd-vs-box {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }
        .tt-tmd-player-col {
          padding: 12px 10px;
          border-radius: 16px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 5px;
          cursor: pointer;
        }
        .tt-tmd-player-col.is-win {
          border-color: #00DC7D;
          background: rgba(0, 220, 125, 0.1);
        }
        .tt-tmd-player-col strong { font-size: 0.84rem; }
        .tt-tmd-player-col small { font-size: 0.66rem; color: var(--tt-text-muted); }
        .tt-tmd-qmark {
          width: 54px;
          height: 54px;
          border-radius: 50%;
          border: 1.5px dashed var(--tt-border);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 1.2rem;
          font-weight: 900;
          color: var(--tt-text-muted);
        }
        .tt-tmd-quick-row {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .tt-tmd-live-board {
          padding: 13px;
          border-radius: 18px;
          background: linear-gradient(155deg, #250A42 0%, #140324 100%);
          border: 1.5px solid rgba(0, 220, 125, 0.55);
          color: #FAF9F5;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .tt-tmd-lb-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 0.72rem;
        }
        .tt-tmd-lb-head strong { color: #7CF5C0; }
        .tt-tmd-lb-head small { opacity: 0.78; }
        .tt-tmd-score-big {
          text-align: center;
          font-family: var(--tt-font-display);
          font-size: 1.95rem;
          font-weight: 900;
          letter-spacing: 0.03em;
          padding: 8px;
          border-radius: 13px;
          background: rgba(0, 0, 0, 0.35);
          color: #FAF9F5;
        }
        .tt-tmd-ref-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
        }
        .tt-tmd-ref-btn {
          min-height: 44px;
          padding: 0 10px;
          border-radius: 12px;
          font-size: 0.75rem;
          font-weight: 900;
          cursor: pointer;
          transition: transform 100ms ease;
        }
        .tt-tmd-ref-btn:active { transform: translateY(2px) scale(0.97); }
        .tt-tmd-ref-btn.is-a,
        .tt-tmd-ref-btn.is-b {
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          color: #0D0219;
          box-shadow: 0 3px 0 #007540;
        }
        .tt-tmd-ref-btn.is-sub {
          background: rgba(255, 255, 255, 0.12);
          border: 1px solid rgba(255, 255, 255, 0.22);
          color: #FAF9F5;
        }
        .tt-tmd-ref-foot {
          display: flex;
          gap: 8px;
          align-items: center;
        }
        .tt-tmd-director-alert {
          padding: 12px;
          border-radius: 15px;
          background: rgba(229, 193, 108, 0.16);
          border: 1.5px solid rgba(229, 193, 108, 0.55);
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 0.78rem;
        }
        .tt-tmd-director-box {
          padding: 12px;
          border-radius: 16px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .tt-tmd-kicker {
          font-size: 0.6rem;
          font-weight: 900;
          letter-spacing: 0.09em;
          color: #E5C16C;
        }
        .tt-tmd-judge-row {
          display: flex;
          gap: 8px;
          align-items: center;
        }
        .tt-tmd-manual-box {
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding-top: 6px;
          border-top: 1px solid var(--tt-border);
        }
        .tt-tmd-winner-pair {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 7px;
        }
        .tt-tmd-winner-pair.is-three {
          grid-template-columns: repeat(3, 1fr);
        }
        .tt-tmd-winner-pair button {
          min-height: 38px;
          padding: 0 8px;
          border-radius: 11px;
          background: var(--tt-surface);
          border: 1px solid var(--tt-border);
          color: var(--tt-text);
          font-size: 0.73rem;
          font-weight: 800;
          cursor: pointer;
        }
        .tt-tmd-winner-pair button.is-on {
          background: #00DC7D;
          border-color: #00DC7D;
          color: #0D0219;
          font-weight: 900;
        }
        .tt-tmd-cats-wrap {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .tt-tmd-cat-chip {
          min-height: 34px;
          padding: 0 11px;
          border-radius: 999px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          color: var(--tt-text-muted);
          font-size: 0.72rem;
          font-weight: 800;
          cursor: pointer;
        }
        .tt-tmd-cat-chip.is-on {
          background: #00DC7D;
          border-color: #00DC7D;
          color: #0D0219;
          font-weight: 900;
        }
        .tt-tmd-grid-2 {
          display: grid;
          grid-template-columns: 1fr;
          gap: 9px;
        }
        .tt-tmd-grid-3 {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 8px;
        }
        @media (min-width: 520px) {
          .tt-tmd-grid-2 { grid-template-columns: 1fr 1fr; }
        }
        .tt-tmd-check-inline {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 0.76rem;
          font-weight: 800;
          cursor: pointer;
        }
        .tt-tmd-check-inline input {
          width: 18px;
          height: 18px;
          accent-color: #00DC7D;
        }
        .tt-director-bar-box {
          padding: 12px;
          border-radius: 15px;
          background: rgba(0, 220, 125, 0.12);
          border: 1px solid rgba(0, 220, 125, 0.42);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .tt-director-bar-box strong { display: block; font-size: 0.82rem; }
        .tt-director-bar-box small { display: block; font-size: 0.7rem; opacity: 0.8; }
        .tt-kick-mini-btn {
          width: 26px;
          height: 26px;
          border-radius: 50%;
          background: rgba(239, 68, 68, 0.2);
          color: #FCA5A5;
          font-size: 0.72rem;
          font-weight: 900;
          flex-shrink: 0;
        }
        .tt-deadlines-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
          margin-top: 8px;
        }
        .tt-dl-input-row {
          display: flex;
          flex-direction: column;
          gap: 4px;
          font-size: 0.7rem;
          font-weight: 800;
        }
        .tt-tn-gallery-rail {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          margin-top: 9px;
          padding-bottom: 4px;
        }
        .tt-tn-gal-tile {
          margin: 0;
          flex-shrink: 0;
          width: 168px;
          border-radius: 13px;
          overflow: hidden;
          border: 1px solid var(--tt-border);
        }


        .tt-tn-admin-box {
          padding: 9px 10px 10px;
          border-radius: 17px;
          background: rgba(245, 158, 11, 0.1);
          border: 1.5px dashed rgba(245, 158, 11, 0.58);
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .tt-torneos-view.is-light .tt-tn-admin-box {
          background: #FFFBEB;
          border-color: #D97706;
        }
        .tt-tn-admin-kicker {
          display: block;
          font-size: 0.58rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          color: #FCD34D;
        }
        .tt-torneos-view.is-light .tt-tn-admin-kicker {
          color: #92400E;
        }

        /* CUPOS POR CATEGORÍA EN TARJETA + SORTEO INDEPENDIENTE + ELEGIBILIDAD */
        .tt-card-cats-mini-rail {
          display: flex;
          gap: 5px;
          overflow-x: auto;
          padding-top: 3px;
          scrollbar-width: none;
        }
        .tt-card-cats-mini-rail::-webkit-scrollbar { display: none; }
        .tt-card-cat-mini {
          flex-shrink: 0;
          padding: 4px 8px;
          border-radius: 9px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          color: var(--tt-text-secondary);
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 0.65rem;
          cursor: pointer;
        }
        .tt-card-cat-mini b { font-weight: 900; color: var(--tt-text); }
        .tt-card-cat-mini span { opacity: 0.82; font-weight: 700; }
        .tt-card-cat-mini.is-primary {
          border-color: rgba(0, 220, 125, 0.55);
          background: rgba(0, 220, 125, 0.12);
        }
        .tt-card-cat-mini.is-mine {
          border-color: #00DC7D;
          background: rgba(0, 220, 125, 0.22);
          color: var(--tt-emerald-text);
        }
        .tt-card-cat-mini.is-drawn {
          border-color: rgba(229, 193, 108, 0.55);
          color: #E5C16C;
        }
        .tt-torneos-view.is-light .tt-card-cat-mini.is-drawn { color: #8A5D10; }
        .tt-card-cat-mini.is-locked { opacity: 0.52; }
        .tt-card-cat-mini.is-closed { opacity: 0.65; }

        .tt-await-draw-card {
          padding: 16px 14px;
          border-radius: 18px;
          background: var(--tt-surface-2);
          border: 1.5px dashed rgba(0, 220, 125, 0.42);
          display: flex;
          flex-direction: column;
          gap: 7px;
        }
        .tt-await-kicker {
          font-size: 0.6rem;
          font-weight: 900;
          letter-spacing: 0.09em;
          color: var(--tt-emerald-text);
        }
        .tt-await-draw-card strong { font-size: 0.92rem; }
        .tt-await-draw-card p {
          margin: 0;
          font-size: 0.76rem;
          line-height: 1.44;
          color: var(--tt-text-muted);
        }
        .tt-await-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-top: 4px;
        }

        .tt-cat-champ-banner {
          padding: 11px 13px;
          border-radius: 15px;
          background: linear-gradient(135deg, rgba(229, 193, 108, 0.22) 0%, #240A42 100%);
          border: 1.5px solid rgba(229, 193, 108, 0.62);
          color: #FAF9F5;
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .tt-cat-champ-banner small {
          display: block;
          font-size: 0.58rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          color: #F4DA92;
        }
        .tt-cat-champ-banner strong { font-size: 0.94rem; }

        .tt-director-bar-box.is-draw-panel {
          flex-direction: column;
          align-items: stretch;
          gap: 9px;
        }
        .tt-draw-controls-row {
          display: flex;
          gap: 7px;
          flex-wrap: wrap;
          align-items: center;
        }
        .tt-draw-method-sel {
          flex: 1;
          min-width: 185px;
          min-height: 38px;
          font-size: 0.78rem;
        }
        .tt-enrolled-row.is-overqualified {
          border-color: rgba(248, 113, 113, 0.55);
          background: rgba(239, 68, 68, 0.08);
        }
        .tt-enrolled-dir-actions {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }
        .tt-move-cat-sel {
          height: 28px;
          padding: 0 6px;
          border-radius: 8px;
          background: var(--tt-surface);
          border: 1px solid var(--tt-border-medium);
          color: var(--tt-text);
          font-size: 0.68rem;
          font-weight: 800;
        }
        .tt-elig-rule-note {
          display: block;
          font-size: 0.7rem;
          line-height: 1.38;
          color: var(--tt-text-muted);
          margin-top: -2px;
        }
        .tt-tmd-cat-chip.is-blocked {
          opacity: 0.48;
          cursor: not-allowed;
          text-decoration: line-through;
        }

        html[data-tier='lite'] .tt-flip-card, html[data-tier='lite'] .tt-tcard, html[data-tier='lite'] .tt-hof-card { animation: none !important; }

        /* === NUEVOS ESTILOS TORNEOS PRO V3 (R32, GRUPOS, WIZARD, CALCULADORA Y MODO CLARO) === */
        .tt-season-closed-pill {
          padding: 10px 14px;
          border-radius: 14px;
          background: rgba(229, 193, 108, 0.16);
          border: 1px solid rgba(229, 193, 108, 0.45);
          color: #F3DC9B;
          font-size: 0.78rem;
          font-weight: 800;
          text-align: center;
        }
        .tt-m1-top-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .tt-copy-chip.is-danger-chip {
          background: rgba(239, 68, 68, 0.16);
          border-color: rgba(248, 113, 113, 0.45);
          color: #FCA5A5;
        }
        .tt-live-now-rail { display: flex; gap: 7px; overflow-x: auto; padding: 2px 0; scrollbar-width: none; }
        .tt-live-now-rail::-webkit-scrollbar { display: none; }
        .tt-live-now-chip {
          flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px;
          padding: 7px 11px; border-radius: 999px;
          background: rgba(0, 220, 125, 0.16); border: 1px solid rgba(0, 220, 125, 0.5);
          color: #FAF9F5; font-size: 0.7rem; font-weight: 700; cursor: pointer;
        }
        .tt-live-dot-pulse { width: 8px; height: 8px; border-radius: 50%; background: #00DC7D; box-shadow: 0 0 8px #00DC7D; }
        .tt-ptree-wrap { display: flex; flex-direction: column; gap: 8px; }
        .tt-ptree-jump-bar { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
        .tt-ptree-jump-bar::-webkit-scrollbar { display: none; }
        .tt-ptree-jump-chip {
          flex-shrink: 0; padding: 6px 12px; border-radius: 999px;
          background: rgba(255, 255, 255, 0.08); border: 1px solid var(--tt-border);
          color: var(--tt-text); font-size: 0.72rem; font-weight: 800; cursor: pointer;
        }
        .tt-ptree-jump-chip.is-on { background: #00DC7D; border-color: #00DC7D; color: #140324; }
        .tt-ptree-jump-chip.is-final.is-on { background: #E5C16C; border-color: #E5C16C; color: #1A1002; }
        .tt-ptree-col-body.is-top-align { justify-content: flex-start; gap: 10px; }
        .tt-ptree-match.is-my-match { border-color: #00DC7D !important; box-shadow: 0 0 0 2px rgba(0, 220, 125, 0.25); }
        .tt-ptree-match.is-static { cursor: default; opacity: 0.74; }
        .tt-bracket-search-row { display: flex; gap: 7px; align-items: center; }
        .tt-bsearch-input { flex: 1; min-height: 36px !important; font-size: 0.78rem !important; padding: 6px 11px !important; }
        .tt-group-tables-stack { display: flex; flex-direction: column; gap: 10px; margin-bottom: 6px; }
        .tt-group-table-card {
          padding: 12px; border-radius: 16px; background: rgba(255, 255, 255, 0.04);
          border: 1px solid var(--tt-border); display: flex; flex-direction: column; gap: 7px;
        }
        .tt-group-table-card > strong { font-size: 0.8rem; color: #E5C16C; }
        .tt-gt-rows { display: flex; flex-direction: column; gap: 5px; }
        .tt-gt-row {
          display: grid; grid-template-columns: 28px 1fr auto auto; align-items: center;
          gap: 8px; padding: 7px 9px; border-radius: 10px; background: rgba(255, 255, 255, 0.04); font-size: 0.74rem;
        }
        .tt-gt-row.is-qual { border-left: 3px solid #00DC7D; }
        .tt-draw-preview-box {
          margin-top: 8px; padding: 11px; border-radius: 14px;
          background: rgba(0, 220, 125, 0.1); border: 1.5px dashed rgba(0, 220, 125, 0.5);
          display: flex; flex-direction: column; gap: 4px; font-size: 0.74rem;
        }
        .tt-manual-enroll-row { display: flex; gap: 7px; margin-top: 8px; align-items: center; }
        .tt-gal-del-btn {
          position: absolute; top: 6px; right: 6px; width: 24px; height: 24px; border-radius: 50%;
          border: none; background: rgba(15, 2, 26, 0.86); color: #FCA5A5; font-size: 0.72rem; font-weight: 900; cursor: pointer;
        }
        .tt-oop-list { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
        .tt-oop-row {
          width: 100%; text-align: left; padding: 9px 11px; border-radius: 11px;
          background: rgba(255, 255, 255, 0.05); border: 1px solid var(--tt-border);
          color: var(--tt-text); display: flex; flex-direction: column; gap: 2px; font-size: 0.73rem; cursor: pointer;
        }
        .tt-wiz-steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
        .tt-wiz-step {
          padding: 8px 6px; border-radius: 11px; border: 1px solid var(--tt-border);
          background: rgba(255, 255, 255, 0.05); color: var(--tt-text-muted); font-size: 0.72rem; font-weight: 800; cursor: pointer;
        }
        .tt-wiz-step.is-on { background: #00DC7D; border-color: #00DC7D; color: #140324; }
        .tt-wiz-step.is-done { border-color: rgba(0, 220, 125, 0.5); color: #00DC7D; }
        .tt-banner-preview-box {
          display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 14px;
          border: 1px solid var(--tt-border); background: rgba(255, 255, 255, 0.04);
        }
        .tt-calc-result-box { padding: 11px; border-radius: 13px; display: flex; flex-direction: column; gap: 4px; font-size: 0.74rem; }
        .tt-calc-result-box.is-ok { background: rgba(0, 220, 125, 0.12); border: 1px solid rgba(0, 220, 125, 0.45); }
        .tt-calc-result-box.is-loss { background: rgba(239, 68, 68, 0.14); border: 1px solid rgba(248, 113, 113, 0.55); color: #FCA5A5; }
        .tt-quick-set-row { display: flex; align-items: center; gap: 8px; font-size: 0.75rem; }
        .tt-quick-set-row label { flex: 1; display: flex; flex-direction: column; gap: 2px; }
        .tt-qset-num { text-align: center; font-weight: 900; min-height: 38px !important; }
        .tt-quick-preview-line { padding: 8px 10px; border-radius: 10px; background: rgba(0, 220, 125, 0.12); font-size: 0.75rem; }
        .tt-torneos-view.is-light .tt-tmd-kicker,
        .tt-torneos-view.is-light .tt-await-kicker { color: #007A45; }
        .tt-torneos-view.is-light .tt-copy-chip.is-danger-chip { background: #FEE2E2; border-color: #FCA5A5; color: #B91C1C; }
        .tt-torneos-view.is-light .tt-live-now-chip { background: #ECFDF5; color: #065F46; }
        .tt-torneos-view.is-light .tt-season-closed-pill { background: #FEF3C7; color: #92400E; }
      `}</style>
    </section>
  );
}