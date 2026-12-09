import React, { useEffect, useMemo, useRef, useState } from 'react';
import '../styles/torneos.css';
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
  MATCH_FORMATS,
  buildProCategoryBracket,
  clearDownstreamMatchesForEdit,
  computeDaysLeftInfo,
  evaluateCategoryEligibility,
  formatTournamentLiveScore,
  generateOfficialCategoryDraw,
  getGroupProposals,
  getMaxSeedsForDraw,
  getTournamentEnrollmentSummary,
  getTournamentProConfig,
  isGuestParticipantId,
  isPlayerCalibrating,
  isPrivateRoomExpired,
  isPrivateTournament,
  isTournamentDirector,
  parseGuestListText,
} from '../utils/tournamentEngine';
import {
  BracketMatchCard,
  GroupStageTablesAndMatches,
  PanoramicBracketTree,
  TournamentDrawCeremonyModal,
  TournamentPrintableSheetModal,
} from '../components/torneos/TournamentBracketAndDraw';
import {
  TournamentParticipantsPanel,
  TournamentPaymentModal,
} from '../components/torneos/TournamentParticipantsPanel';
import {
  AdminPublishTournamentModal,
  CreatePrivateRoomModal,
  RequestOfficialTournamentModal,
  TournamentMatchDetailModal,
} from '../components/torneos/TournamentMatchAndModals';
import {
  DEMO_SCENARIO_CATALOG,
  buildDemoTournamentScenario,
} from '../components/torneos/tournamentDemoScenarios';

const SEASON_SWINGS = [
  { id: 'swing-1', name: 'Apertura', club: 'T1 · Ene–Mar', season: 1 },
  { id: 'swing-2', name: 'Altura', club: 'T2 · Abr–Jun', season: 2 },
  { id: 'swing-3', name: 'Mantaro', club: 'T3 · Jul–Sep', season: 3 },
  { id: 'swing-4', name: 'Master Top 8', club: 'T4 · Oct–Dic', season: 4 },
];

const FOLLOWED_ROOMS_STORAGE_KEY = 'tt_followed_private_rooms_v1';

function readFollowedRoomCodes() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FOLLOWED_ROOMS_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.map((c) => String(c || '').toUpperCase()).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function saveFollowedRoomCodes(codes = []) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      FOLLOWED_ROOMS_STORAGE_KEY,
      JSON.stringify(Array.from(new Set(codes)).slice(0, 20))
    );
  } catch {
    // continuar
  }
}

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

function PrizeCollageShowcase({ prizes }) {
  if (!prizes) return null;
  const cards = [
    { key: 'trophy', label: 'TROFEO', value: prizes.trophy, icon: 'trophy', variant: 'gold' },
    { key: 'cash', label: 'EFECTIVO', value: prizes.cash, icon: 'crown', variant: 'emerald' },
    { key: 'proShop', label: 'PRO SHOP', value: prizes.proShop, icon: 'shop', variant: 'purple' },
    { key: 'points', label: 'PUNTOS', value: prizes.points, icon: 'chart', variant: 'emerald' },
    { key: 'gems', label: 'GEMAS', value: prizes.gems, icon: 'gem', variant: 'purple' },
  ].filter((c) => Boolean(c.value));

  if (cards.length === 0) return null;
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
   VISTA PRINCIPAL: TorneosView PRO V4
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
  sunlightMode = false,
  eventAnnouncement = null,
  sponsorsConfig = null,
  deepLinkTournamentId = null,
  deepLinkCategoryId = null,
  deepLinkPrivateCode = '',
  openOfficialCreatorSignal = 0,
  onConsumeTournamentDeepLink,
  onRequestTournamentInscription,
  onCancelTournamentInscription,
  onAdminApproveInscription,
  onAdminRejectInscription,
  onAdminUpdateBracketResult,
  onTournamentMatchOfficialResult,
  onSaveTournament,
  onPatchTournamentAtomic,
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

  // Abrir creador oficial directo si llegó desde Suite Maestra Admin
  useEffect(() => {
    if (openOfficialCreatorSignal > 0 && isAdmin) {
      setActiveTab('torneos');
      setEditingTournamentObj(null);
      setDuplicateTournamentObj(null);
      setPublishOfficialOpen(true);
    }
  }, [openOfficialCreatorSignal, isAdmin]);

  const [officialFilter, setOfficialFilter] = useState('ALL');
  const [selectedTournamentId, setSelectedTournamentId] = useState(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState('cat-main');
  const [bracketViewMode, setBracketViewMode] = useState('tree'); // 'tree' | 'rounds'
  const [cupViewMode, setCupViewMode] = useState('gold'); // 'gold' | 'silver'
  const [modalSection, setModalSection] = useState('cuadro'); // 'cuadro' | 'participantes' | 'info'
  const [selectedRound, setSelectedRound] = useState('R16');
  const [activeMatchDetail, setActiveMatchDetail] = useState(null);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Estado de sorteo (Azar Puro por defecto · Sembrados opcionales · Grupos Base 4)
  const [drawMethodMode, setDrawMethodMode] = useState('PURE_RANDOM');
  const [drawStageMode, setDrawStageMode] = useState('KNOCKOUT');
  const [selectedGroupProposalId, setSelectedGroupProposalId] = useState('');
  const [manualSeedIds, setManualSeedIds] = useState([]);
  const [drawPreview, setDrawPreview] = useState(null);
  const [ceremonyOpen, setCeremonyOpen] = useState(false);
  const [printableSheetOpen, setPrintableSheetOpen] = useState(false);

  const [playerSearchQuery, setPlayerSearchQuery] = useState('');
  const [confirmDeleteTourneyId, setConfirmDeleteTourneyId] = useState(null);

  // Simulador Demo 100 % local (0 escrituras en Supabase)
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const [demoTournament, setDemoTournament] = useState(null);

  // Salas privadas y seguimiento local para espectadores sin login
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [followedCodes, setFollowedCodes] = useState(() => readFollowedRoomCodes());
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
  const [chosenCategoriesMulti, setChosenCategoriesMulti] = useState([]);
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

  const isTournamentAcceptingInscriptions = (t) => {
    if (t.status === 'FINISHED') return false;
    const pro = getTournamentProConfig(t, playersMap);
    if (pro.inscriptionDeadline && computeDaysLeftInfo(pro.inscriptionDeadline)?.expired) {
      return false;
    }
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
    () =>
      effectiveTournaments.filter(
        (t) => isPrivateTournament(t) && !isPrivateRoomExpired(t, currentUser?.id)
      ),
    [effectiveTournaments, currentUser?.id]
  );

  // Salas privadas visibles: las mías (creador o inscrito) + las que sigo por clave (incluso sin login!)
  const myPrivateTournaments = useMemo(() => {
    const followedSet = new Set(followedCodes);
    return privateTournaments.filter((t) => {
      if (isAdmin && showAllPrivateAdmin) return true;
      const pro = getTournamentProConfig(t, playersMap);
      if (pro.accessCode && followedSet.has(pro.accessCode.toUpperCase())) return true;
      if (!currentUser?.id) return false;
      const enrolled = pro.categories.some((c) => (c.participantsIds || []).includes(currentUser.id));
      return pro.creatorId === currentUser.id || enrolled;
    });
  }, [privateTournaments, currentUser?.id, isAdmin, showAllPrivateAdmin, playersMap, followedCodes]);

  const myCreatedActivePrivateCount = useMemo(() => {
    if (!currentUser?.id) return 0;
    return privateTournaments.filter((t) => {
      const pro = getTournamentProConfig(t, playersMap);
      return pro.creatorId === currentUser.id && t.status !== 'FINISHED';
    }).length;
  }, [privateTournaments, currentUser?.id, playersMap]);

  const selectedTournament = useMemo(() => {
    if (demoTournament && selectedTournamentId === demoTournament.id) {
      return demoTournament;
    }
    return effectiveTournaments.find((t) => t.id === selectedTournamentId) || null;
  }, [demoTournament, effectiveTournaments, selectedTournamentId]);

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
    return (
      activePro.categories.find((c) => c.id === selectedCategoryId) ||
      activePro.categories[0] ||
      null
    );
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

  const isDemoActive = Boolean(activePro?.isDemo);

  const myNextMatchesInTournament = useMemo(() => {
    if (!currentUser?.id || !selectedTournament || !activePro) return [];
    const list = [];
    for (const cat of activePro.categories) {
      const br = buildProCategoryBracket(selectedTournament, cat, playersMap, players);
      const found = br.allMatches.find(
        (m) =>
          (m.status === 'IN_PLAY' ||
            m.status === 'SCHEDULED' ||
            m.status === 'PENDING_VALIDATION') &&
          ((m.playerA && !m.playerA.isBye && m.playerA.id === currentUser.id) ||
            (m.playerB && !m.playerB.isBye && m.playerB.id === currentUser.id))
      );
      if (found) list.push({ match: found, catLabel: cat.label, catId: cat.id });
    }
    return list;
  }, [currentUser?.id, selectedTournament, activePro, playersMap, players]);

  const tournamentLiveAndScheduled = useMemo(() => {
    if (!selectedTournament || !activePro) return { live: [], scheduled: [] };
    const live = [];
    const scheduled = [];
    activePro.categories.forEach((cat) => {
      const br = buildProCategoryBracket(selectedTournament, cat, playersMap, players);
      [...br.allMatches, ...(br.consolationMatches || [])].forEach((m) => {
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

  // Deep link ?torneo=ID&cat=CAT_ID (abre directo incluso sin iniciar sesión!)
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
  }, [
    deepLinkTournamentId,
    deepLinkCategoryId,
    effectiveTournaments,
    playersMap,
    onConsumeTournamentDeepLink,
  ]);

  // Deep link ?sala=TT-XXXX (ABRE EN MODO ESPECTADOR SIN LOGIN Y SIN AUTO-INSCRIBIR!)
  useEffect(() => {
    if (!deepLinkPrivateCode) return;
    const clean = String(deepLinkPrivateCode).trim().toUpperCase();
    setActiveTab('privadas');
    setJoinCodeInput(clean);
    const target = privateTournaments.find(
      (t) => getTournamentProConfig(t).accessCode === clean
    );
    if (target) {
      rememberFollowedRoom(clean);
      handleOpenTournamentModal(target);
      if (onConsumeTournamentDeepLink) onConsumeTournamentDeepLink();
    }
  }, [deepLinkPrivateCode, privateTournaments.length]);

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

    const externalHof = Array.isArray(hallOfFame)
      ? hallOfFame.filter((item) => Boolean(item?.champion))
      : [];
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

  /* ------------------------------------------------------------------------
     PERSISTENCIA UNIFICADA (AISLA DEMO 100% LOCAL · USA ATÓMICO EN NUBE)
     ------------------------------------------------------------------------ */
  const persistTournamentUpdate = (updatedTournament) => {
    if (!updatedTournament?.id) return;
    if (getTournamentProConfig(updatedTournament).isDemo) {
      setDemoTournament(updatedTournament);
      return;
    }
    if (onSaveTournament) {
      onSaveTournament(updatedTournament);
    } else {
      setLocalBracketOverrides((prev) => ({
        ...prev,
        [updatedTournament.id]: updatedTournament.bracketResults || {},
      }));
    }
  };

  const rememberFollowedRoom = (code) => {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return;
    setFollowedCodes((prev) => {
      if (prev.includes(clean)) return prev;
      const next = [clean, ...prev].slice(0, 20);
      saveFollowedRoomCodes(next);
      return next;
    });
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
      ? pro.categories.find(
          (c) => evaluateCategoryEligibility(c, currentUser, tournament, playersMap).isPrimary
        )
      : null;
    const firstWithPlayers = pro.categories.find((c) => (c.participantsIds || []).length > 0);
    const firstCat =
      explicitCat || myEnrolledCat || myPrimaryCat || firstWithPlayers || pro.categories[0];

    setSelectedTournamentId(tournament.id);
    setSelectedCategoryId(firstCat?.id || 'cat-main');
    setDrawPreview(null);
    setCeremonyOpen(false);
    setManualSeedIds([]);
    setDrawMethodMode('PURE_RANDOM');
    setDrawStageMode(firstCat?.stageMode === 'GROUP_STAGE' ? 'GROUP_STAGE' : 'KNOCKOUT');
    setSelectedGroupProposalId(firstCat?.groupProposalId || '');
    setCupViewMode('gold');
    setMoreMenuOpen(false);
    setPlayerSearchQuery('');
    setConfirmDeleteTourneyId(null);

    const smartSection = defaultSection || (firstCat?.drawLocked ? 'cuadro' : 'participantes');
    setModalSection(smartSection);
    setSelectedRound(resolveInitialRoundKeyForCat(tournament, firstCat));
  };

  /* Lanzar o reiniciar un escenario del Simulador Demo (0 escrituras en Supabase) */
  const handleLaunchDemoScenario = (scenarioId) => {
    const scMeta =
      DEMO_SCENARIO_CATALOG.find((s) => s.id === scenarioId) || DEMO_SCENARIO_CATALOG[0];
    const built = buildDemoTournamentScenario(scMeta.id, players, currentUser);
    setDemoTournament(built);
    setDemoPickerOpen(false);
    handleOpenTournamentModal(built, scMeta.defaultSection);
    triggerHaptic('success');
    if (onNotify) {
      onNotify(`Modo Demo activado: ${scMeta.title}. Todo es local, nada toca tu base real.`, 'info');
    }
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
    if (currentUser.isTutorOnly) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify('Cambia al perfil juvenil de tu hijo en Perfil para inscribirlo.', 'warning');
      }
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
      return cObj
        ? evaluateCategoryEligibility(cObj, currentUser, paymentTournament, playersMap).allowed
        : false;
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

    if (onRequestTournamentInscription) {
      onRequestTournamentInscription({
        tournamentId: paymentTournament.id,
        playerId: currentUser.id,
        categoryIds: pickedIds,
        category: pickedLabels.join(', '),
        amount: totalFee,
      });
    } else {
      setLocalPendingMap((prev) => ({
        ...prev,
        [paymentTournament.id]: Array.from(
          new Set([...(prev[paymentTournament.id] || []), currentUser.id])
        ),
      }));
    }

    if (totalFee === 0) {
      triggerHaptic('success');
      if (onNotify) {
        onNotify('¡Solicitud gratuita registrada! El Director confirmará tu cupo.', 'success');
      }
      setPaymentTournamentId(null);
      return;
    }

    const payDest =
      pro.paymentConfig?.mode === 'ORGANIZER' && pro.commissionWhatsapp
        ? pro.commissionWhatsapp
        : APP_CONFIG.supportWhatsApp;
    const waMsg = [
      `Hola organización de ${pro.organizerName || 'TOTAL TENIS'}, solicito validación de mi inscripción:`,
      `• Torneo: ${paymentTournament.name}`,
      `• Jugador: ${currentUser.name} (${currentUser.credentialId || 'Socio'})`,
      `• Categoría(s): ${pickedLabels.join(', ')}`,
      `• Monto abonado: S/ ${totalFee}.00`,
      'Adjunto la constancia de mi Yape / Plin / Depósito.',
    ].join('\n');

    window.open(buildWhatsappLink(payDest, waMsg), '_blank', 'noopener,noreferrer');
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
    if (onNotify) onNotify('Tu solicitud pendiente fue cancelada.', 'info');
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

  /* Buscar / Abrir Sala Privada por código (CERO LOGIN OBLIGATORIO · CERO AUTO-INSCRIPCIÓN!) */
  const handleOpenPrivateByCode = (rawCode) => {
    const clean = String(rawCode || joinCodeInput || '')
      .trim()
      .toUpperCase();
    if (!clean) {
      if (onNotify) onNotify('Ingresa la clave del torneo (ej. TT-4829).', 'info');
      return;
    }
    const target = privateTournaments.find(
      (t) => getTournamentProConfig(t).accessCode === clean
    );
    if (!target) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`No encontramos ningún torneo activo con la clave "${clean}".`, 'warning');
      return;
    }
    rememberFollowedRoom(clean);
    setJoinCodeInput('');
    triggerHaptic('success');
    handleOpenTournamentModal(target);
  };

  /* Inscripción explícita del jugador en Sala Privada (solo cuando pulsa "+ Unirme como jugador") */
  const handleExplicitJoinPrivateRoom = () => {
    if (!selectedTournament || !activePro) return;
    if (!currentUser) {
      if (onNotify) onNotify('Inicia sesión para sumarte como jugador a este torneo.', 'info');
      if (onOpenAuth) onOpenAuth('login');
      return;
    }
    if (currentUser.isTutorOnly) {
      if (onNotify) onNotify('Cambia a la subcuenta juvenil en Perfil para inscribirte.', 'warning');
      return;
    }
    const cat = activeCategoryObj || activePro.categories[0];
    const enrolled = Array.isArray(cat?.participantsIds) ? cat.participantsIds : [];
    if (enrolled.includes(currentUser.id)) return;
    if (cat?.drawLocked || selectedTournament.status === 'FINISHED') {
      if (onNotify) onNotify('Este torneo ya sorteó sus llaves.', 'warning');
      return;
    }
    const validCount = enrolled.filter((id) =>
      Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
    ).length;
    if (validCount >= (Number(cat?.drawSize) || 16)) {
      if (onNotify) onNotify('Este torneo ya completó todos sus cupos.', 'warning');
      return;
    }
    const nextIds = Array.from(new Set([...enrolled, currentUser.id]));
    const nextSnaps = {
      ...(activePro.playerSnapshots || {}),
      [currentUser.id]: {
        name: currentUser.name,
        avatar: currentUser.avatar || '',
        points: Number(currentUser.points) || 0,
      },
    };
    const nextCats = activePro.categories.map((c) =>
      c.id === cat.id ? { ...c, participantsIds: nextIds } : c
    );
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    triggerHaptic('success');
    if (onNotify) onNotify(`¡Listo! Ya figuras como jugador en "${selectedTournament.name}".`, 'success');
  };

  /* ------------------------------------------------------------------------
     ACCIONES DEL PANEL DE PARTICIPANTES (MODO PROFESOR + DIRECTOR)
     ------------------------------------------------------------------------ */
  const handleManualEnrollPlayer = (pid) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    if (!pid || !playersMap[pid]) return;
    if (activeCategoryObj.drawLocked) {
      if (onNotify) {
        onNotify('Ya fue sorteado. Usa ALT (Suplente) si alguien se retiró.', 'warning');
      }
      return;
    }
    const maxCap = Number(activeCategoryObj.drawSize) || Number(selectedTournament.drawSize) || 16;
    const currentValidCount = (activeCategoryObj.participantsIds || []).filter((id) =>
      Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
    ).length;
    if (currentValidCount >= maxCap) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`Cupo lleno (${maxCap}/${maxCap}) en ${activeCategoryObj.label}.`, 'warning');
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
    const nextSnaps = {
      ...(activePro.playerSnapshots || {}),
      [pid]: { name: pl.name, avatar: pl.avatar || '', points: Number(pl.points) || 0 },
    };
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      pendingPaymentIds: Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    triggerHaptic('success');
    if (onNotify) onNotify(`${pl.name} inscrito en ${activeCategoryObj.label}.`, 'success');
  };

  const handleAddSingleGuest = (rawName) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return false;
    if (activePro.visibility !== 'PRIVATE' || activeCategoryObj.drawLocked) return false;
    const cleanName = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 42);
    if (cleanName.length < 2) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Escribe al menos 2 letras para el nombre.', 'warning');
      return false;
    }
    const maxCap = Number(activeCategoryObj.drawSize) || Number(selectedTournament.drawSize) || 16;
    const currentIds = activeCategoryObj.participantsIds || [];
    const currentValidCount = currentIds.filter((id) =>
      Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
    ).length;
    if (currentValidCount >= maxCap) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`Cupo lleno (${maxCap}/${maxCap}).`, 'warning');
      return false;
    }
    const existingNames = new Set(
      currentIds
        .map((id) =>
          (playersMap[id]?.name || activePro.playerSnapshots?.[id]?.name || '').trim().toLowerCase()
        )
        .filter(Boolean)
    );
    if (existingNames.has(cleanName.toLowerCase())) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`"${cleanName}" ya está en la lista.`, 'warning');
      return false;
    }
    const matchedReg = players.find(
      (pl) => !pl.isTutorOnly && pl.name && pl.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const newId = matchedReg
      ? matchedReg.id
      : `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const nextSnaps = {
      ...(activePro.playerSnapshots || {}),
      [newId]: matchedReg
        ? {
            name: matchedReg.name,
            avatar: matchedReg.avatar || '',
            points: Number(matchedReg.points) || 0,
          }
        : { name: cleanName, avatar: '', points: 0, isGuest: true },
    };
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? { ...c, participantsIds: Array.from(new Set([...(c.participantsIds || []), newId])) }
        : c
    );
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    triggerHaptic('success');
    const newTotal = currentValidCount + 1;
    if (onNotify) {
      onNotify(
        newTotal === maxCap
          ? `¡${cleanName} añadió el último cupo (${newTotal}/${maxCap})! Ya puedes pulsar "Sortear Cuadro".`
          : matchedReg
          ? `${matchedReg.name} coincidió con una cuenta real y fue vinculado.`
          : `"${cleanName}" añadido (${newTotal}/${maxCap}).`,
        'success'
      );
    }
    return true;
  };

  const handleImportBulkGuests = (rawText) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return false;
    if (activePro.visibility !== 'PRIVATE' || activeCategoryObj.drawLocked) return false;
    const parsedNames = parseGuestListText(rawText);
    if (parsedNames.length === 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Pega al menos un nombre válido (uno por línea).', 'warning');
      return false;
    }
    const maxCap = Number(activeCategoryObj.drawSize) || Number(selectedTournament.drawSize) || 16;
    const currentIds = [...(activeCategoryObj.participantsIds || [])];
    const currentValidCount = currentIds.filter((id) =>
      Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
    ).length;
    let slotsAvailable = Math.max(0, maxCap - currentValidCount);
    if (slotsAvailable === 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`Cupo lleno (${maxCap}/${maxCap}).`, 'warning');
      return false;
    }

    const existingNames = new Set(
      currentIds
        .map((id) =>
          (playersMap[id]?.name || activePro.playerSnapshots?.[id]?.name || '').trim().toLowerCase()
        )
        .filter(Boolean)
    );
    const nextSnaps = { ...(activePro.playerSnapshots || {}) };
    const addedIds = [];
    let matchedCount = 0;
    let skippedDup = 0;

    parsedNames.forEach((nm, idx) => {
      if (slotsAvailable <= 0) return;
      const lower = nm.toLowerCase();
      if (existingNames.has(lower)) {
        skippedDup += 1;
        return;
      }
      const reg = players.find(
        (pl) => !pl.isTutorOnly && pl.name && pl.name.trim().toLowerCase() === lower
      );
      const id = reg
        ? reg.id
        : `guest-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      if (currentIds.includes(id) || addedIds.includes(id)) {
        skippedDup += 1;
        return;
      }
      nextSnaps[id] = reg
        ? { name: reg.name, avatar: reg.avatar || '', points: Number(reg.points) || 0 }
        : { name: nm, avatar: '', points: 0, isGuest: true };
      if (reg) matchedCount += 1;
      existingNames.add(lower);
      addedIds.push(id);
      slotsAvailable -= 1;
    });

    if (addedIds.length === 0) {
      if (onNotify) onNotify('Todos los nombres pegados ya estaban en la lista.', 'info');
      return false;
    }

    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? { ...c, participantsIds: Array.from(new Set([...(c.participantsIds || []), ...addedIds])) }
        : c
    );
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        `¡${addedIds.length} participante(s) cargados!${
          matchedCount > 0 ? ` (${matchedCount} vinculados a cuentas de la app)` : ''
        }${skippedDup > 0 ? ` · ${skippedDup} repetidos omitidos` : ''}`,
        'success'
      );
    }
    return true;
  };

  const handleLinkGuestToRealPlayer = (guestId, realPlayerId) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    if (!guestId || !realPlayerId || !playersMap[realPlayerId]) return;
    const realPl = playersMap[realPlayerId];
    if ((activeCategoryObj.participantsIds || []).includes(realPlayerId)) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`${realPl.name} ya está en este torneo.`, 'warning');
      return;
    }
    const swapId = (id) => (id === guestId ? realPlayerId : id);
    const nextCats = activePro.categories.map((c) => {
      if (c.id !== activeCategoryObj.id) return c;
      const nextSeedMap = { ...(c.seedMap || {}) };
      if (nextSeedMap[guestId] !== undefined) {
        nextSeedMap[realPlayerId] = nextSeedMap[guestId];
        delete nextSeedMap[guestId];
      }
      return {
        ...c,
        participantsIds: Array.from(new Set((c.participantsIds || []).map(swapId))),
        drawSlots: Array.isArray(c.drawSlots) ? c.drawSlots.map(swapId) : c.drawSlots,
        groups: Array.isArray(c.groups)
          ? c.groups.map((g) => ({ ...g, playerIds: (g.playerIds || []).map(swapId) }))
          : c.groups,
        seedMap: nextSeedMap,
      };
    });
    const nextMatches = { ...(activePro.matches || {}) };
    Object.keys(nextMatches).forEach((k) => {
      const m = nextMatches[k];
      if (!m) return;
      if (m._pAId === guestId || m._pBId === guestId) {
        nextMatches[k] = {
          ...m,
          _pAId: m._pAId === guestId ? realPlayerId : m._pAId,
          _pBId: m._pBId === guestId ? realPlayerId : m._pBId,
        };
      }
    });
    const nextSnaps = { ...(activePro.playerSnapshots || {}) };
    delete nextSnaps[guestId];
    nextSnaps[realPlayerId] = {
      name: realPl.name,
      avatar: realPl.avatar || '',
      points: Number(realPl.points) || 0,
    };
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, matches: nextMatches, playerSnapshots: nextSnaps },
      },
    });
    setManualSeedIds((prev) => prev.map(swapId));
    triggerHaptic('success');
    if (onNotify) onNotify(`Invitado vinculado a la cuenta de ${realPl.name}.`, 'success');
  };

  /* Suplente (ALT) compatible con LLAVES, GRUPOS BASE 4 e INVITADOS */
  const handleReplaceAlternate = (oldPlayerId, newRealPlayerId = null, guestAltName = '') => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    let newId = newRealPlayerId;
    let newSnap = null;
    let displayName = '';

    if (newRealPlayerId && playersMap[newRealPlayerId]) {
      const pl = playersMap[newRealPlayerId];
      newSnap = { name: pl.name, avatar: pl.avatar || '', points: Number(pl.points) || 0 };
      displayName = pl.name;
    } else if (guestAltName && activePro.visibility === 'PRIVATE') {
      newId = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      newSnap = { name: guestAltName.slice(0, 42), avatar: '', points: 0, isGuest: true };
      displayName = guestAltName;
    } else {
      return;
    }

    const swapId = (id) => (id === oldPlayerId ? newId : id);
    const nextCats = activePro.categories.map((c) => {
      if (c.id !== activeCategoryObj.id) return c;
      const nextSeedMap = { ...(c.seedMap || {}) };
      if (nextSeedMap[oldPlayerId] !== undefined) {
        nextSeedMap[newId] = nextSeedMap[oldPlayerId];
        delete nextSeedMap[oldPlayerId];
      }
      return {
        ...c,
        participantsIds: Array.from(new Set((c.participantsIds || []).map(swapId))),
        drawSlots: Array.isArray(c.drawSlots) ? c.drawSlots.map(swapId) : c.drawSlots,
        groups: Array.isArray(c.groups)
          ? c.groups.map((g) => ({ ...g, playerIds: (g.playerIds || []).map(swapId) }))
          : c.groups,
        seedMap: nextSeedMap,
        waitlistIds: (c.waitlistIds || []).filter((id) => id !== newId),
        enrolledPointsMap: { ...(c.enrolledPointsMap || {}), [newId]: Number(newSnap.points) || 0 },
      };
    });
    const nextSnaps = { ...(activePro.playerSnapshots || {}), [newId]: newSnap };
    if (isGuestParticipantId(oldPlayerId)) delete nextSnaps[oldPlayerId];
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    triggerHaptic('success');
    if (onNotify) onNotify(`Suplente ${displayName} ingresó sin alterar el cuadro ni los grupos.`, 'success');
  };

  const handleToggleManualSeed = (pid) => {
    if (!activeBracket || !activeCategoryObj) return;
    const maxSeeds = getMaxSeedsForDraw(
      activeBracket.enrolledPlayers.length,
      activeCategoryObj.drawSize
    );
    setManualSeedIds((prev) => {
      if (prev.includes(pid)) {
        triggerHaptic('light');
        return prev.filter((id) => id !== pid);
      }
      if (prev.length >= maxSeeds) {
        triggerHaptic('warning');
        if (onNotify) {
          onNotify(`Máximo ${maxSeeds} cabeza(s) de serie para este tamaño de cuadro.`, 'warning');
        }
        return prev;
      }
      triggerHaptic('light');
      return [...prev, pid];
    });
  };

  const handleDirectorApprovePlayerInCategory = (playerId, catId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    if (onAdminApproveInscription && !isPrivateTournament(selectedTournament) && !isDemoActive) {
      onAdminApproveInscription(selectedTournament.id, playerId, catId);
      return;
    }
    const pl = playersMap[playerId];
    const nextCats = activePro.categories.map((c) =>
      c.id === catId
        ? {
            ...c,
            pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId),
            participantsIds: Array.from(new Set([...(c.participantsIds || []), playerId])),
            enrolledPointsMap: { ...(c.enrolledPointsMap || {}), [playerId]: Number(pl?.points) || 0 },
          }
        : c
    );
    const nextSnaps = {
      ...(activePro.playerSnapshots || {}),
      ...(pl ? { [playerId]: { name: pl.name, avatar: pl.avatar || '', points: Number(pl.points) || 0 } } : {}),
    };
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      pendingPaymentIds: Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    if (onNotify) onNotify('Participante aprobado en la categoría.', 'success');
  };

  const handleDirectorRejectPlayerInCategory = (playerId, catId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    if (onAdminRejectInscription && !isPrivateTournament(selectedTournament) && !isDemoActive) {
      onAdminRejectInscription(selectedTournament.id, playerId, catId);
      return;
    }
    const nextCats = activePro.categories.map((c) =>
      c.id === catId
        ? { ...c, pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId) }
        : c
    );
    persistTournamentUpdate({
      ...selectedTournament,
      pendingPaymentIds: Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    });
    triggerHaptic('medium');
    if (onNotify) onNotify('Solicitud rechazada.', 'info');
  };

  const handleRemovePlayerFromCategory = (playerId, catId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector) return;
    const catObj = activePro.categories.find((c) => c.id === catId);
    if (catObj?.drawLocked) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Ya está sorteado; reabre si aún no hay partidos jugados.', 'warning');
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
    const nextSnaps = { ...(activePro.playerSnapshots || {}) };
    if (isGuestParticipantId(playerId)) delete nextSnaps[playerId];
    setManualSeedIds((prev) => prev.filter((id) => id !== playerId));
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      pendingPaymentIds: Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats, playerSnapshots: nextSnaps },
      },
    });
    triggerHaptic('medium');
    if (onNotify) onNotify('Participante retirado.', 'info');
  };

  const handleDirectorMovePlayerCategory = (playerId, fromCatId, toCatId) => {
    if (!selectedTournament || !activePro || !isSelectedDirector || !toCatId || fromCatId === toCatId) {
      return;
    }
    const fromCat = activePro.categories.find((c) => c.id === fromCatId);
    const toCat = activePro.categories.find((c) => c.id === toCatId);
    if (!fromCat || !toCat || fromCat.drawLocked || toCat.drawLocked) {
      triggerHaptic('warning');
      if (onNotify) onNotify('No se puede mover entre categorías ya sorteadas.', 'warning');
      return;
    }
    const toRealCount = (toCat.participantsIds || []).filter((id) =>
      Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
    ).length;
    if (toRealCount >= (Number(toCat.drawSize) || 16)) {
      triggerHaptic('warning');
      if (onNotify) onNotify(`La categoría ${toCat.label} ya está llena.`, 'warning');
      return;
    }
    const nextCats = activePro.categories.map((c) => {
      if (c.id === fromCatId) {
        return { ...c, participantsIds: (c.participantsIds || []).filter((id) => id !== playerId) };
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
    persistTournamentUpdate({
      ...selectedTournament,
      participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
      pendingPaymentIds: Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))),
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, categories: nextCats },
      },
    });
    triggerHaptic('success');
    if (onNotify) onNotify(`Jugador movido a ${toCat.label}.`, 'success');
  };

  /* ------------------------------------------------------------------------
     SORTEO CON CEREMONIA ANIMADA + PUBLICACIÓN + REAPERTURA LIMPIA
     ------------------------------------------------------------------------ */
  const handleLaunchDrawCeremony = () => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    const validIds = (activeCategoryObj.participantsIds || []).filter((id) =>
      Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
    );
    if (validIds.length < 3) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(`Se necesitan mínimo 3 participantes en ${activeCategoryObj.label} para sortear.`, 'warning');
      }
      return;
    }
    if (activeBracket && activeBracket.playedMatchesCount > 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('Ya hay partidos jugados y no se puede re-sortear.', 'warning');
      return;
    }
    const proposals = getGroupProposals(validIds.length);
    const effProposalId =
      drawStageMode === 'GROUP_STAGE'
        ? selectedGroupProposalId || proposals[0]?.id || null
        : null;
    const activeManualSeeds =
      drawMethodMode === 'SEEDED_RANDOM'
        ? manualSeedIds.filter((id) => validIds.includes(id))
        : [];
    const previewRes = generateOfficialCategoryDraw(
      validIds,
      playersMap,
      activeCategoryObj.drawSize,
      drawMethodMode,
      drawStageMode,
      activeManualSeeds,
      effProposalId
    );
    setDrawPreview({ catId: activeCategoryObj.id, result: previewRes });
    setCeremonyOpen(true);
    triggerHaptic('medium');
  };

  const handlePublishDrawnCategory = (explicitResult) => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector || !explicitResult) {
      return;
    }
    const validIds = (activeCategoryObj.participantsIds || []).filter((id) =>
      Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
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
            stageMode: explicitResult.stageMode || 'KNOCKOUT',
            groups: explicitResult.groups || [],
            groupProposalId: explicitResult.groupProposalId || '',
            playoffMode: explicitResult.playoffMode || '',
            drawMethod: explicitResult.method,
            drawSeededAt: explicitResult.seededAt,
            drawSlots: explicitResult.slots,
            seedMap: explicitResult.seedMap,
          }
        : c
    );
    const allCatsLocked = nextCats.every((c) => Boolean(c.drawLocked));
    persistTournamentUpdate({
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
    });
    setDrawPreview(null);
    setCeremonyOpen(false);
    setCupViewMode('gold');
    const firstKey =
      explicitResult.stageMode === 'GROUP_STAGE'
        ? explicitResult.groups?.[0]?.id || 'G1'
        : explicitResult.drawSize === 32
        ? 'R32'
        : explicitResult.drawSize === 4
        ? 'SF'
        : explicitResult.drawSize === 8
        ? 'QF'
        : 'R16';
    setSelectedRound(firstKey);
    setModalSection('cuadro');
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        `¡Cuadro de ${activeCategoryObj.label} publicado! (${validIds.length} participantes · ${
          explicitResult.stageMode === 'GROUP_STAGE'
            ? `${explicitResult.groups?.length || 1} grupo(s) Base 4`
            : `Llave de ${explicitResult.drawSize}`
        }).`,
        'success'
      );
    }
  };

  /* Reabrir inscripciones limpiando residuos de grupos y llaves (arregla Bug #24!) */
  const handleReopenCategoryInscriptions = () => {
    if (!selectedTournament || !activePro || !activeCategoryObj || !isSelectedDirector) return;
    if (activeBracket && activeBracket.playedMatchesCount > 0) {
      triggerHaptic('warning');
      if (onNotify) onNotify('No se puede reabrir: ya hay partidos jugados.', 'warning');
      return;
    }
    const nextCats = activePro.categories.map((c) =>
      c.id === activeCategoryObj.id
        ? {
            ...c,
            drawLocked: false,
            stageMode: 'KNOCKOUT',
            groups: [],
            groupProposalId: '',
            playoffMode: '',
            drawSlots: null,
            drawMethod: '',
            drawSeededAt: null,
            seedMap: {},
          }
        : c
    );
    const anyStillDrawn = nextCats.some((c) => Boolean(c.drawLocked));
    persistTournamentUpdate({
      ...selectedTournament,
      status: anyStillDrawn ? 'IN_PLAY' : 'OPEN',
      bracketResults: {
        ...(selectedTournament.bracketResults || {}),
        _pro: { ...activePro, drawLocked: false, categories: nextCats },
      },
    });
    triggerHaptic('info');
    if (onNotify) onNotify(`Inscripciones reabiertas en ${activeCategoryObj.label}.`, 'info');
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

  /* Guardado ATÓMICO de partido en vivo (2 canchas a la vez jamás se sobrescriben!) */
  const handleSaveProMatchPatch = (compositeKey, matchPatch, metaOpts = {}) => {
    if (!selectedTournament || !activePro) return;
    const mutator = (baseTourney) => {
      const basePro = getTournamentProConfig(baseTourney, playersMap);
      let baseMatches = basePro.matches || {};
      if (metaOpts.cascadeReset && metaOpts.catId && metaOpts.editedMatchId) {
        baseMatches = clearDownstreamMatchesForEdit(
          baseMatches,
          metaOpts.catId,
          metaOpts.editedMatchId,
          metaOpts.drawSize || activeBracket?.drawSize || 16
        );
      }
      const prevMatch = baseMatches[compositeKey] || {};
      const nextMatch = { ...prevMatch, ...matchPatch, updatedAt: new Date().toISOString() };
      const nextMatches = { ...baseMatches, [compositeKey]: nextMatch };

      const isFinalFinish = compositeKey.endsWith('__FINAL') && nextMatch.status === 'FINISHED';
      const activeCatsForFinish = basePro.categories.filter(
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
          : baseTourney.status === 'OPEN' &&
            (nextMatch.status === 'IN_PLAY' || nextMatch.status === 'FINISHED')
          ? 'IN_PLAY'
          : baseTourney.status;

      return {
        ...baseTourney,
        status: nextStatus,
        bracketResults: {
          ...(baseTourney.bracketResults || {}),
          _pro: { ...basePro, matches: nextMatches },
        },
      };
    };

    if (isDemoActive) {
      setDemoTournament((prev) => (prev ? mutator(prev) : prev));
      return;
    }

    if (onPatchTournamentAtomic) {
      onPatchTournamentAtomic(selectedTournament.id, mutator);
    } else {
      persistTournamentUpdate(mutator(selectedTournament));
    }

    const isFinalFinish = compositeKey.endsWith('__FINAL') && matchPatch.status === 'FINISHED';
    if (
      metaOpts.notifyAdvance &&
      !isPrivateTournament(selectedTournament) &&
      !isDemoActive &&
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
        isConsolation: Boolean(metaOpts.isConsolation),
        winnerId: metaOpts.winnerId,
        loserId: metaOpts.loserId,
        scoreSummary: metaOpts.scoreSummary || matchPatch.score || '',
        gemRewards,
      });
    }
  };

  /* Acciones generales del torneo (menú "⋯") */
  const handleToggleFinishTournament = () => {
    if (!selectedTournament || !isSelectedDirector) return;
    const nextSt = selectedTournament.status === 'FINISHED' ? 'IN_PLAY' : 'FINISHED';
    persistTournamentUpdate({ ...selectedTournament, status: nextSt });
    if (
      !isDemoActive &&
      nextSt === 'FINISHED' &&
      eventAnnouncement?.tournamentId === selectedTournament.id &&
      onSaveEventAnnouncement
    ) {
      onSaveEventAnnouncement({ ...eventAnnouncement, active: false });
    }
    setMoreMenuOpen(false);
    triggerHaptic('success');
    if (onNotify) {
      onNotify(
        nextSt === 'FINISHED'
          ? 'Torneo marcado como FINALIZADO.'
          : 'Torneo reactivado EN CURSO.',
        'success'
      );
    }
  };

  const handleDeleteCurrentTournament = () => {
    if (!selectedTournament || !isSelectedDirector) return;
    if (isDemoActive) {
      setDemoTournament(null);
      setSelectedTournamentId(null);
      setMoreMenuOpen(false);
      return;
    }
    if (confirmDeleteTourneyId !== selectedTournament.id) {
      triggerHaptic('warning');
      setConfirmDeleteTourneyId(selectedTournament.id);
      return;
    }
    const delId = selectedTournament.id;
    const delName = selectedTournament.name;
    setConfirmDeleteTourneyId(null);
    setSelectedTournamentId(null);
    setMoreMenuOpen(false);
    if (eventAnnouncement?.tournamentId === delId && onSaveEventAnnouncement) {
      onSaveEventAnnouncement({ ...eventAnnouncement, active: false });
    }
    if (onDeleteTournament) onDeleteTournament(delId);
    triggerHaptic('success');
    if (onNotify) onNotify(`"${delName}" eliminado correctamente.`, 'info');
  };

  const handleLeavePrivateRoom = () => {
    if (!selectedTournament || !activePro || !currentUser?.id) return;
    if (activePro.drawLocked) {
      if (onNotify) onNotify('Ya fue sorteado; pide al organizador que te retire.', 'warning');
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
    if (onNotify) onNotify('Saliste de la sala.', 'info');
  };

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
        if (onNotify) onNotify('Foto añadida a la galería.', 'success');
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
    if (onNotify) onNotify('Foto eliminada.', 'info');
  };

  const handleExportTournamentCsv = () => {
    if (!selectedTournament || !activePro) return;
    const rows = [['Categoria', 'Jugador', 'Nivel', 'Puntos', 'Club', 'Estado', 'Cuota_S']];
    activePro.categories.forEach((c) => {
      const fee = Number(c.entryFee ?? selectedTournament.entryFee) || 0;
      (c.participantsIds || []).forEach((pid) => {
        const pl = playersMap[pid];
        const snap = activePro.playerSnapshots?.[pid];
        if (!pl && !snap) return;
        if (pl) {
          rows.push([
            c.label,
            pl.name,
            getCategoryByPoints(pl.points).name,
            pl.points || 0,
            pl.clubName || '',
            'APROBADO',
            fee,
          ]);
        } else {
          rows.push([c.label, snap.name || 'Invitado', 'Invitado', 0, '', 'INVITADO', fee]);
        }
      });
      (c.pendingPaymentIds || []).forEach((pid) => {
        const pl = playersMap[pid];
        if (!pl) return;
        rows.push([
          c.label,
          pl.name,
          getCategoryByPoints(pl.points).name,
          pl.points || 0,
          pl.clubName || '',
          'PENDIENTE',
          fee,
        ]);
      });
    });
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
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
    if (onNotify) onNotify('Excel (.csv) descargado.', 'success');
  };

  const handleLaunchMasterTop8Tournament = () => {
    if (!isAdmin) return;
    if (masterTop8Qualifiers.length < 4) {
      if (onNotify) {
        onNotify('Se necesitan al menos 4 clasificados en la carrera para lanzar el Master.', 'warning');
      }
      return;
    }
    const qIds = masterTop8Qualifiers.map((r) => r.player.id);
    const drawRes = generateOfficialCategoryDraw(
      qIds,
      playersMap,
      8,
      'SEEDED_RANDOM',
      'GROUP_STAGE',
      [],
      `G2-${qIds.length}-SF`
    );
    const snaps = {};
    masterTop8Qualifiers.forEach((r) => {
      snaps[r.player.id] = {
        name: r.player.name,
        avatar: r.player.avatar || '',
        points: Number(r.player.points) || 0,
      };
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
      includesItems: ['Inscripción gratuita por mérito anual', '2 Grupos de 4 + Semis + Gran Final'],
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
              groupProposalId: drawRes.groupProposalId,
              playoffMode: 'SF_4',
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
    if (onNotify) onNotify('¡Master Top 8 lanzado con Grupos A y B + Semis cruzadas!', 'success');
  };

  const handleAdminPickWinner = (matchId, side) => {
    if (!isAdmin || !selectedTournament) return;
    const score = '6-4, 6-3';
    if (onAdminUpdateBracketResult && !isDemoActive) {
      onAdminUpdateBracketResult(selectedTournament.id, matchId, { winnerSide: side, score });
    } else {
      setLocalBracketOverrides((prev) => ({
        ...prev,
        [selectedTournament.id]: {
          ...(prev[selectedTournament.id] || {}),
          [matchId]: { winnerSide: side, score },
        },
      }));
    }
    if (onNotify) onNotify(`Resultado validado en llave ${matchId}.`, 'success');
  };

  const getUserTournamentStatus = (t) => {
    if (!currentUser?.id) return 'NONE';
    const summary = getTournamentEnrollmentSummary(t, playersMap);
    if (
      summary.enrolledIds.includes(currentUser.id) ||
      (t.participantsIds || []).includes(currentUser.id)
    ) {
      return 'ENROLLED';
    }
    if (
      summary.pendingIds.includes(currentUser.id) ||
      (t.pendingPaymentIds || []).includes(currentUser.id)
    ) {
      return 'PENDING_PAYMENT';
    }
    return 'NONE';
  };

  const progressPct = Math.min(
    100,
    Math.round(((Number(safeSnapshots.currentSeason) || 1) / 4) * 100)
  );
  const activeTabIdx =
    activeTab === 'torneos' ? 0 : activeTab === 'privadas' ? 1 : activeTab === 'master' ? 2 : 3;

  const isCoachOrAdmin = Boolean(
    isAdmin || currentUser?.isAdmin || currentUser?.isCoach || currentUser?.role === 'COACH'
  );
  const maxPrivateRoomsAllowed = isCoachOrAdmin ? 8 : currentUser?.isVip ? 3 : 1;

  // Rondas activas según Copa de Oro / Copa de Plata
  const activeDisplayRounds = useMemo(() => {
    if (!activeBracket) return [];
    if (cupViewMode === 'silver' && activeBracket.consolationRounds?.length > 0) {
      return activeBracket.consolationRounds;
    }
    if (activeBracket.stageMode === 'GROUP_STAGE') {
      return activeBracket.playoffRounds || [];
    }
    return activeBracket.roundsOrder || [];
  }, [activeBracket, cupViewMode]);

  return (
    <section
      className={`tt-torneos-view ${theme === 'light' ? 'is-light' : 'is-dark'} ${
        sunlightMode ? 'is-sunlight' : ''
      }`}
      aria-label="Torneos Oficiales, Profesores y Master Top 8 TOTAL TENIS"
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
              <div
                key={sw.id}
                className={`tt-swing-step ${isDone ? 'is-done' : isActive ? 'is-active' : ''}`}
              >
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
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'torneos'}
          className={`tt-tn-subtab ${activeTab === 'torneos' ? 'is-active' : ''}`}
          onClick={() => {
            triggerHaptic('light');
            setActiveTab('torneos');
          }}
        >
          Oficiales
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'privadas'}
          className={`tt-tn-subtab ${activeTab === 'privadas' ? 'is-active' : ''}`}
          onClick={() => {
            triggerHaptic('light');
            setActiveTab('privadas');
          }}
        >
          Privados
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'master'}
          className={`tt-tn-subtab is-champagne ${activeTab === 'master' ? 'is-active' : ''}`}
          onClick={() => {
            triggerHaptic('medium');
            setActiveTab('master');
          }}
        >
          Master Top 8
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'fama'}
          className={`tt-tn-subtab ${activeTab === 'fama' ? 'is-active' : ''}`}
          onClick={() => {
            triggerHaptic('light');
            setActiveTab('fama');
          }}
        >
          Salón Fama
        </button>
      </div>

      {/* ====================================================================
          VISTA 1: TORNEOS OFICIALES
         ==================================================================== */}
      {activeTab === 'torneos' && (
        <div key="tn-list" className="tt-tn-stack tt-tn-panel-reveal">
          {isAdmin && (
            <div className="tt-tn-admin-box">
              <span className="tt-tn-admin-kicker">
                PANEL ADMIN · SOLO VISIBLE PARA ORGANIZADORES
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
                  + Publicar Campeonato
                </button>
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  onClick={() => {
                    triggerHaptic('light');
                    setEventEditorOpen(true);
                  }}
                >
                  {eventAnnouncement?.active ? '● Pop-up' : 'Pop-up'}
                </button>
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary tt-btn-sm"
                  onClick={() => {
                    triggerHaptic('light');
                    setDemoPickerOpen(true);
                  }}
                >
                  🎬 Demo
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
                label: `Finalizados (${
                  officialTournaments.filter((x) => x.status === 'FINISHED').length
                })`,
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
              title="Sin campeonatos en este filtro"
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
                    userEnrolled: Boolean(
                      currentUser?.id && (c.participantsIds || []).includes(currentUser.id)
                    ),
                    userPending: Boolean(
                      currentUser?.id && (c.pendingPaymentIds || []).includes(currentUser.id)
                    ),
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
                    <div
                      className="tt-tcard-hero"
                      onClick={() => handleOpenTournamentModal(t)}
                    >
                      <SmartImage
                        src={t.banner || t.bannerUrl}
                        fallbackSrc={ASSETS.torneoApertura}
                        alt={t.name}
                        className="tt-tcard-img"
                      />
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
                          <span className="tt-tcard-surface">
                            {t.surface} · Hasta {t.drawSize}
                          </span>
                          <h2 className="tt-tcard-title">{t.name}</h2>
                        </div>
                        {club?.logo && (
                          <div className="tt-tcard-club-logo">
                            <SmartImage
                              src={club.logo}
                              alt={club.shortName}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="tt-tcard-body">
                      <div className="tt-tcard-specs-row">
                        <span className="tt-spec-chip is-fee">
                          {Number(t.entryFee) === 0 ? 'GRATIS' : `S/ ${t.entryFee}`}
                        </span>
                        {tFmt && <span className="tt-spec-chip is-ok">{tFmt}</span>}
                        {tPro.modality === 'FLEXIBLE' && <span className="tt-spec-chip">Flexible</span>}
                        {tPro.categories.length > 1 ? (
                          <span className="tt-spec-chip">{tPro.categories.length} categorías</span>
                        ) : (
                          <span className="tt-spec-chip">{t.categoryLabel}</span>
                        )}
                        {t.includesBalls && <span className="tt-spec-chip is-ok">Con pelotas</span>}
                        {t.hasConsolation && <span className="tt-spec-chip">Copa de Plata</span>}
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
                                    {currentUser
                                      ? `Tu cat. (${focusCat.label})`
                                      : `Cat. ${focusCat.label}`}
                                    : <strong>{focusCat.enrolledCount}</strong>/{focusCat.drawSize}
                                  </span>
                                  <span>
                                    {focusCat.state === 'FINISHED'
                                      ? 'Finalizada'
                                      : focusCat.state === 'IN_PLAY'
                                      ? 'En juego'
                                      : focusCat.spotsLeft > 0
                                      ? `Quedan ${focusCat.spotsLeft}`
                                      : 'Lleno'}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span>
                                    <strong>{tSummary.openCategoriesCount}</strong>/{catStats.length}{' '}
                                    categorías abiertas
                                  </span>
                                  <span>{tSummary.enrolledCount} inscritos</span>
                                </>
                              )}
                            </div>
                            {focusCat && (
                              <div className="tt-spots-track">
                                <div className="tt-spots-fill" style={{ width: `${focusCat.fillPct}%` }} />
                              </div>
                            )}
                            <div className="tt-card-cats-mini-rail" aria-label="Cupos por categoría">
                              {catStats.map((cs) => (
                                <button
                                  key={cs.id}
                                  type="button"
                                  className={`tt-card-cat-mini ${cs.userEnrolled ? 'is-mine' : ''} ${
                                    cs.elig.isPrimary && !cs.userEnrolled ? 'is-primary' : ''
                                  } ${cs.state === 'IN_PLAY' ? 'is-drawn' : ''} ${
                                    cs.state === 'FULL' || cs.state === 'FINISHED' ? 'is-closed' : ''
                                  } ${
                                    currentUser &&
                                    !cs.elig.allowed &&
                                    !cs.userEnrolled &&
                                    !cs.userPending
                                      ? 'is-locked'
                                      : ''
                                  }`}
                                  onClick={() => handleOpenTournamentModal(t, null, cs.id)}
                                >
                                  <b>{cs.label}</b>
                                  <span>
                                    {cs.state === 'IN_PLAY'
                                      ? 'En juego'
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
                              <span>
                                <strong>{enrolledCount}</strong>/{totalCapacity} cupos
                              </span>
                              <span>
                                {focusCat?.state === 'IN_PLAY'
                                  ? 'En juego'
                                  : spotsLeft > 0
                                  ? `Quedan ${spotsLeft}`
                                  : 'Cuadro lleno'}
                              </span>
                            </div>
                            <div className="tt-spots-track">
                              <div className="tt-spots-fill" style={{ width: `${fillPct}%` }} />
                            </div>
                          </>
                        )}
                      </div>

                      <div className="tt-tcard-prize-strip">
                        <TTIcon name="trophy" size={15} style={{ color: '#E5C16C', flexShrink: 0 }} />
                        <span>{t.prizes?.cash || t.prizes?.trophy}</span>
                      </div>

                      <div className="tt-tcard-actions">
                        <button
                          type="button"
                          className="tt-btn tt-btn-ghost tt-btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => handleOpenTournamentModal(t)}
                        >
                          Ver Cuadro e Inscritos
                        </button>
                        {t.status !== 'FINISHED' && (
                          <>
                            {userStatus === 'ENROLLED' && !canEnrollAny ? (
                              <span className="tt-enrolled-pill">
                                <TTIcon name="check" size={14} /> Inscrito
                              </span>
                            ) : userStatus === 'ENROLLED' && canEnrollAny ? (
                              <button
                                type="button"
                                className="tt-btn tt-btn-secondary tt-btn-sm"
                                onClick={() => handleOpenPaymentModal(t)}
                              >
                                + Otra cat.
                              </button>
                            ) : userStatus === 'PENDING_PAYMENT' ? (
                              <span className="tt-verifying-pill">
                                <TTIcon name="clock" size={14} /> Verificando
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
                                  ? 'Sin cupo'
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
                  Pide tu cuenta de Director de Torneo con cuadros en vivo, Modo Árbitro y difusión oficial ›
                </small>
              </div>
            </button>
          )}
        </div>
      )}

      {/* ====================================================================
          VISTA 1B: TORNEOS PRIVADOS Y HERRAMIENTA DE PROFESORES
         ==================================================================== */}
      {activeTab === 'privadas' && (
        <div key="tn-privadas" className="tt-tn-stack tt-tn-panel-reveal">
          {isAdmin && (
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="tt-hof-chip"
                onClick={() => {
                  triggerHaptic('light');
                  setDemoPickerOpen(true);
                }}
              >
                🎬 Abrir Simulador Demo (15/16 · Grupos · 32)
              </button>
              <button
                type="button"
                className={`tt-hof-chip ${showAllPrivateAdmin ? 'is-active' : ''}`}
                onClick={() => setShowAllPrivateAdmin((v) => !v)}
              >
                {showAllPrivateAdmin ? 'Viendo todas las salas (Admin)' : 'Solo mis salas (Admin)'}
              </button>
            </div>
          )}

          <div className="tt-priv-hero-card">
            <div className="tt-priv-hero-top">
              <span className="tt-priv-kicker">
                PARA PROFESORES, ACADEMIAS Y GRUPOS · HASTA 32 PARTICIPANTES
              </span>
              <h2>Torneos Privados e Internos</h2>
              <p>
                Crea un torneo en 1 minuto con Llaves o Grupos Base 4, añade alumnos sin cuenta o
                pega tu lista de WhatsApp y haz el sorteo animado en vivo. S/ 0 y sin impacto en el
                Ranking ELO.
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
                aria-label="Clave del torneo privado"
              />
              <button
                type="button"
                className="tt-btn tt-btn-primary tt-btn-sm"
                onClick={() => handleOpenPrivateByCode(joinCodeInput)}
              >
                Ver / Entrar
              </button>
            </div>

            <button
              type="button"
              className="tt-btn tt-btn-secondary"
              style={{ width: '100%' }}
              onClick={() => {
                if (!currentUser) {
                  if (onNotify) {
                    onNotify('Inicia sesión para crear un torneo privado o de profesor.', 'info');
                  }
                  if (onOpenAuth) onOpenAuth('login');
                  return;
                }
                triggerHaptic('medium');
                setCreatePrivateOpen(true);
              }}
            >
              + Crear Torneo Privado / Profesor ({myCreatedActivePrivateCount}/
              {maxPrivateRoomsAllowed} activas)
            </button>
          </div>

          {myPrivateTournaments.length === 0 ? (
            <EmptyStateCard
              theme={theme}
              title="Aún no sigues ningún torneo privado"
              description="Ingresa la clave de un torneo para seguirlo en vivo (sin cuenta), o crea tu propio torneo de academia hasta 32 jugadores."
            />
          ) : (
            <div className="tt-tournaments-grid">
              {myPrivateTournaments.map((room) => {
                const rPro = getTournamentProConfig(room, playersMap);
                const rCat = rPro.categories[0];
                const rCount = (rCat?.participantsIds || []).filter((id) =>
                  Boolean(playersMap[id] || rPro.playerSnapshots?.[id])
                ).length;
                const rMax = Number(rCat?.drawSize) || 16;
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
                      <span
                        className={`tt-tcard-status ${
                          room.status === 'IN_PLAY' ? 'is-live' : 'is-open'
                        }`}
                      >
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
                        onClick={() => handleOpenTournamentModal(room)}
                      >
                        Abrir Torneo
                      </button>
                      <button
                        type="button"
                        className="tt-btn tt-btn-secondary tt-btn-sm"
                        onClick={() => handleCopyText(rPro.accessCode, 'Clave')}
                      >
                        Copiar Clave
                      </button>
                      <a
                        href={buildWhatsappLink(
                          '',
                          `Sigue las llaves en vivo de "${room.name}" en TOTAL TENIS:\nClave: ${rPro.accessCode}\nEntra directo aquí (sin registro): ${inviteUrl}`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tt-btn tt-btn-ghost tt-btn-sm"
                        aria-label="Compartir por WhatsApp"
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
              <strong>¿Tu club organiza un campeonato público con puntos ELO?</strong>
              <small>Solicita tu Cuenta de Director con llaves en vivo y difusión oficial ›</small>
            </div>
          </button>
        </div>
      )}

      {/* ====================================================================
          VISTA 2: MASTER TOP 8
         ==================================================================== */}
      {activeTab === 'master' && (
        <div key="tn-master" className="tt-tn-stack tt-tn-master-reveal">
          <div className="tt-master-compact-hero">
            <SmartImage
              src={ASSETS.torneoMasterTop8}
              fallbackSrc={ASSETS.torneoApertura}
              alt="Master Top 8 Finals"
              className="tt-master-hero-bg"
            />
            <div className="tt-master-hero-scrim" />

            <div className="tt-mch-top">
              <div className="tt-mch-brand">
                <SmartImage
                  src={ASSETS.trofeoMasterTop8}
                  alt="Copa Master Top 8"
                  className="tt-mch-trophy"
                />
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

            <div
              className="tt-hof-filters"
              role="tablist"
              aria-label="División Master Top 8"
              style={{ position: 'relative', zIndex: 2 }}
            >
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
                🏆 Lanzar Master Top 8 Oficial Jugable (2 Grupos de 4 + Semis + Final)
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
                  onClick={() => {
                    triggerHaptic('light');
                    setMasterSubTab(mTab.id);
                  }}
                >
                  {mTab.label}
                </button>
              ))}
            </div>
          </div>

          {masterSubTab === 'clasificados' && (
            <div className="tt-master-q-list">
              {masterTop8Qualifiers.length === 0 ? (
                <EmptyStateCard
                  theme={theme}
                  title="Carrera anual en marcha"
                  description="Apenas se confirmen partidos verás aquí a los 8 clasificados."
                />
              ) : (
                masterTop8Qualifiers.map((row, idx) => (
                  <div
                    key={row.player.id}
                    className={`tt-master-q-row ${idx < 3 ? 'is-podium' : ''}`}
                    style={{ '--tn-delay': `${idx * 40}ms` }}
                    onClick={() => {
                      triggerHaptic('light');
                      if (onOpenPlayerProfile) onOpenPlayerProfile(row.player);
                    }}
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
                        border:
                          idx === 0
                            ? '2px solid #E5C16C'
                            : '1.5px solid var(--tt-border-medium)',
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
                        onClick={() => {
                          triggerHaptic('light');
                          if (onOpenPlayerProfile) onOpenPlayerProfile(row.player);
                        }}
                      >
                        <span className="tt-group-seed">#{row.raceRank}</span>
                        <SmartImage
                          src={row.player.avatar}
                          alt={row.player.name}
                          initials={row.player.name}
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: '50%',
                            objectFit: 'cover',
                            objectPosition: 'center top',
                            flexShrink: 0,
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <strong>{row.player.name}</strong>
                          <small>{row.category.name}</small>
                        </div>
                        <strong className="tt-group-pts-val">
                          {row.totalAnnual.toLocaleString('es-PE')}
                        </strong>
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
                {
                  num: '01',
                  icon: 'chart',
                  title: 'Suma T1 + T2 + T3 + T4',
                  desc: 'Los 8 primeros del año clasifican sin pagar inscripción.',
                },
                {
                  num: '02',
                  icon: 'users',
                  title: '2 Grupos de 4',
                  desc: 'Todos contra todos en fase de grupos (3 partidos mínimos).',
                },
                {
                  num: '03',
                  icon: 'trophy',
                  title: 'Semis y Gran Final',
                  desc: 'Cruces #1 vs #2 hasta coronar al Maestro del Año.',
                },
              ].map((ph, i) => (
                <article
                  key={ph.num}
                  className="tt-phase-tile"
                  style={{ '--tn-delay': `${i * 65}ms` }}
                >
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
                          setMasterRewardDraft1(
                            (effectiveMasterRewards.podium[0]?.rewards || []).join(' · ')
                          );
                          setMasterRewardDraft2(
                            (effectiveMasterRewards.podium[1]?.rewards || []).join(' · ')
                          );
                          setMasterRewardDraft3(
                            (effectiveMasterRewards.podium[2]?.rewards || []).join(' · ')
                          );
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
                    <input
                      type="text"
                      className="tt-input"
                      value={masterRewardDraft1}
                      onChange={(e) => setMasterRewardDraft1(e.target.value)}
                      placeholder="Premios #1 Campeón (separados por ·)"
                    />
                    <input
                      type="text"
                      className="tt-input"
                      value={masterRewardDraft2}
                      onChange={(e) => setMasterRewardDraft2(e.target.value)}
                      placeholder="Premios #2 Finalista (separados por ·)"
                    />
                    <input
                      type="text"
                      className="tt-input"
                      value={masterRewardDraft3}
                      onChange={(e) => setMasterRewardDraft3(e.target.value)}
                      placeholder="Premios #3 Semifinalista (separados por ·)"
                    />
                    <button
                      type="button"
                      className="tt-btn tt-btn-primary tt-btn-sm"
                      onClick={() => {
                        const split = (txt) =>
                          txt
                            .split('·')
                            .map((s) => s.trim())
                            .filter(Boolean);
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
                        if (onNotify) onNotify('Premios del Master Top 8 actualizados.', 'success');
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
                      <span>
                        {p.physicalItems.join(' + ')} · {p.gemsRangeLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          VISTA 3: SALÓN DE LA FAMA
         ==================================================================== */}
      {activeTab === 'fama' && (
        <div key="tn-fama" className="tt-tn-stack tt-tn-panel-reveal">
          <div className="tt-hof-filters">
            {hofCategoryOptions.map((catLabel) => (
              <button
                key={catLabel}
                type="button"
                className={`tt-hof-chip ${hofCategoryFilter === catLabel ? 'is-active' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setHofCategoryFilter(catLabel);
                }}
              >
                {catLabel === 'ALL' ? 'Todos' : catLabel}
              </button>
            ))}
          </div>

          {filteredHallOfFame.length === 0 ? (
            <EmptyStateCard
              theme={theme}
              title="Sin campeones en esta categoría"
              description="Cuando termine el próximo torneo oficial verás aquí a sus campeones."
              actionLabel={hofCategoryFilter !== 'ALL' ? 'Ver todos' : undefined}
              onAction={hofCategoryFilter !== 'ALL' ? () => setHofCategoryFilter('ALL') : undefined}
            />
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
                    onClick={() => {
                      if (!champ || champ.isGuest) return;
                      triggerHaptic('light');
                      if (onOpenPlayerProfile) onOpenPlayerProfile(champ);
                    }}
                  >
                    <div className="tt-hof-portrait">
                      <SmartImage
                        src={champ?.fullBodyPhoto || champ?.avatar}
                        alt={champ?.name || 'Campeón'}
                        initials={champ?.name || 'TT'}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          objectPosition: 'center top',
                        }}
                      />
                      <span className="tt-hof-crown-pill">
                        <TTIcon name="trophy" size={12} /> CAMPEÓN
                      </span>
                    </div>
                    <div className="tt-hof-body">
                      <div className="tt-hof-meta-row">
                        <span className="tt-hof-cat-tag">{entry.category}</span>
                        <span className="tt-hof-date-tag">{entry.dateBadge || entry.year}</span>
                      </div>
                      <strong className="tt-hof-surname">{surname}</strong>
                      <span className="tt-hof-fullname">
                        {champ?.name}
                        {club ? ` · ${club.shortName}` : ''}
                      </span>
                      <span className="tt-hof-tourney">{entry.tournamentName}</span>
                      <div className="tt-hof-foot">
                        <div className="tt-hof-stats">
                          <span className="is-rec">
                            {entry.wins}V–{entry.losses}D
                          </span>
                          <span className="is-pct">{eff}%</span>
                        </div>
                        {currentUser &&
                          onOpenHeadToHead &&
                          champ &&
                          !champ.isGuest &&
                          currentUser.id !== champ.id && (
                            <button
                              type="button"
                              className="tt-hof-h2h-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('light');
                                onOpenHeadToHead(champ);
                              }}
                            >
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

      {/* ====================================================================
          MODAL 1: FICHA LIMPIA DEL TORNEO (CUADRO / INSCRITOS / INFO Y PREMIOS)
         ==================================================================== */}
      <ModalPortal
        isOpen={Boolean(selectedTournament && activeBracket)}
        onClose={() => {
          setSelectedTournamentId(null);
          setMoreMenuOpen(false);
        }}
        title={selectedTournament?.name || 'Torneo'}
        subtitle={
          selectedTournament
            ? `${selectedTournament.clubName} · ${selectedTournament.dateLabel}${
                activePro?.visibility === 'PRIVATE'
                  ? ' · Sin ELO'
                  : Number(selectedTournament.entryFee) === 0
                  ? ' · Gratis'
                  : ` · S/ ${selectedTournament.entryFee}`
              }`
            : ''
        }
        icon={<IconBadge name="trophy" variant="gold" size={38} />}
        isWide
      >
        {selectedTournament && activeBracket && activePro && activeCategoryObj && (
          <div className="tt-tmodal-wrap">
            {/* Banner exclusivo si está corriendo el Simulador Demo */}
            {isDemoActive && (
              <div className="tt-demo-banner">
                <div>
                  <small>MODO DEMO EN VIVO · 0 CAMBIOS EN TU BASE REAL</small>
                  <strong>Prueba añadir jugadores, sortear y marcar puntos libremente</strong>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="tt-copy-chip"
                    onClick={() =>
                      handleLaunchDemoScenario(
                        selectedTournament.bracketResults?._pro?.demoScenarioId ||
                          'DEMO_READY_15_OF_16'
                      )
                    }
                  >
                    ↺ Reiniciar
                  </button>
                  <button
                    type="button"
                    className="tt-copy-chip is-danger-chip"
                    onClick={() => {
                      setDemoTournament(null);
                      setSelectedTournamentId(null);
                    }}
                  >
                    Salir Demo
                  </button>
                </div>
              </div>
            )}

            {/* Cabecera limpia: Compartir + Exportar + Menú discreto "..." para Director */}
            <div className="tt-tmodal-header-bar">
              <div className="tt-m1-top-actions">
                {!isDemoActive && (
                  <button
                    type="button"
                    className="tt-copy-chip"
                    onClick={() => {
                      const url =
                        typeof window !== 'undefined'
                          ? activePro.visibility === 'PRIVATE'
                            ? `${window.location.origin}/?sala=${encodeURIComponent(
                                activePro.accessCode
                              )}`
                            : `${window.location.origin}/?torneo=${encodeURIComponent(
                                selectedTournament.id
                              )}&cat=${encodeURIComponent(activeCategoryObj.id)}`
                          : '';
                      handleCopyText(url, 'Enlace directo del torneo');
                    }}
                  >
                    🔗 Compartir enlace
                  </button>
                )}

                {activeBracket.isDrawn && (
                  <button
                    type="button"
                    className="tt-copy-chip"
                    onClick={() => {
                      triggerHaptic('light');
                      setPrintableSheetOpen(true);
                    }}
                  >
                    🖨 Cuadro / WhatsApp
                  </button>
                )}

                {activePro.visibility === 'PRIVATE' &&
                  !isSelectedDirector &&
                  !activePro.drawLocked &&
                  currentUser &&
                  (activeCategoryObj.participantsIds || []).includes(currentUser.id) && (
                    <button
                      type="button"
                      className="tt-copy-chip is-danger-chip"
                      onClick={handleLeavePrivateRoom}
                    >
                      Salir de la sala
                    </button>
                  )}
              </div>

              {isSelectedDirector && (
                <div className="tt-more-menu-wrap">
                  <button
                    type="button"
                    className="tt-copy-chip"
                    aria-expanded={moreMenuOpen}
                    onClick={() => {
                      triggerHaptic('light');
                      setMoreMenuOpen((v) => !v);
                      setConfirmDeleteTourneyId(null);
                    }}
                  >
                    ⋯ Opciones
                  </button>
                  {moreMenuOpen && (
                    <div className="tt-more-menu-pop">
                      {activePro.visibility !== 'PRIVATE' && isAdmin && !isDemoActive && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              setEditingTournamentObj(selectedTournament);
                              setDuplicateTournamentObj(null);
                              setPublishOfficialOpen(true);
                            }}
                          >
                            ✎ Editar campeonato
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              setEditingTournamentObj(null);
                              setDuplicateTournamentObj(selectedTournament);
                              setPublishOfficialOpen(true);
                            }}
                          >
                            ⧉ Duplicar campeonato
                          </button>
                        </>
                      )}
                      <button type="button" onClick={handleToggleFinishTournament}>
                        {selectedTournament.status === 'FINISHED'
                          ? '↺ Reactivar torneo'
                          : '✓ Marcar como finalizado'}
                      </button>
                      {(onDeleteTournament || isDemoActive) && (
                        <button
                          type="button"
                          className="is-danger"
                          onClick={handleDeleteCurrentTournament}
                        >
                          {confirmDeleteTourneyId === selectedTournament.id
                            ? '¿Confirmar eliminar?'
                            : '🗑 Eliminar torneo'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Franja Espectador sin cuenta o Invitado en Sala Privada abierta */}
            {!currentUser && !isDemoActive && (
              <div className="tt-spectator-bar">
                <div>
                  <strong>Viendo en vivo (sin cuenta)</strong>
                  <small>Puedes seguir grupos, llaves y resultados. Si juegas, entra con tu cuenta.</small>
                </div>
                <button
                  type="button"
                  className="tt-btn tt-btn-primary tt-btn-sm"
                  onClick={() => onOpenAuth && onOpenAuth('login')}
                >
                  Iniciar sesión
                </button>
              </div>
            )}

            {currentUser &&
              activePro.visibility === 'PRIVATE' &&
              !isSelectedDirector &&
              !activeCategoryObj.drawLocked &&
              !(activeCategoryObj.participantsIds || []).includes(currentUser.id) &&
              activeBracket.enrolledPlayers.length < Number(activeCategoryObj.drawSize || 16) && (
                <div className="tt-spectator-bar">
                  <div>
                    <strong>¿Vas a jugar en este torneo?</strong>
                    <small>Estás mirando como espectador. Toca para sumarte a la lista.</small>
                  </div>
                  <button
                    type="button"
                    className="tt-btn tt-btn-primary tt-btn-sm"
                    onClick={handleExplicitJoinPrivateRoom}
                  >
                    + Unirme como jugador
                  </button>
                </div>
              )}

            {/* Clave visible en Sala Privada */}
            {activePro.visibility === 'PRIVATE' && !isDemoActive && (
              <div className="tt-priv-modal-banner">
                <div>
                  <small>TORNEO PRIVADO / PROFESOR · SIN ELO</small>
                  <strong>Clave: {activePro.accessCode}</strong>
                </div>
                <button
                  type="button"
                  className="tt-copy-chip"
                  onClick={() => handleCopyText(activePro.accessCode, 'Clave')}
                >
                  Copiar
                </button>
              </div>
            )}

            {/* Partidos EN VIVO AHORA */}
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
                    <b>EN VIVO · {catLabel}:</b> {lm.playerA?.name?.split(' ')[0]} vs{' '}
                    {lm.playerB?.name?.split(' ')[0]} ({formatTournamentLiveScore(lm.liveScore) || '0-0'})
                  </button>
                ))}
              </div>
            )}

            {/* Mis próximos cruces */}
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
                    TU PRÓXIMO PARTIDO · {item.catLabel} · {item.match.roundLabel}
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

            {/* Selector Multi-Categoría */}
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
                      setCupViewMode('gold');
                      setDrawStageMode(cat.stageMode === 'GROUP_STAGE' ? 'GROUP_STAGE' : 'KNOCKOUT');
                      setSelectedRound(resolveInitialRoundKeyForCat(selectedTournament, cat));
                    }}
                  >
                    <span>{cat.label}</span>
                    <small>
                      {(cat.participantsIds || []).filter((id) =>
                        Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
                      ).length}
                      {cat.drawLocked ? ' · ✓' : ''}
                      {isSelectedDirector && (cat.pendingPaymentIds || []).length > 0
                        ? ` · ⏳${cat.pendingPaymentIds.length}`
                        : ''}
                    </small>
                  </button>
                ))}
              </div>
            )}

            {/* 3 Pestañas limpias y claras */}
            <div className="tt-tmodal-tabs">
              <button
                type="button"
                className={`tt-tmodal-tab ${modalSection === 'cuadro' ? 'is-active' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setModalSection('cuadro');
                }}
              >
                {activeBracket.stageMode === 'GROUP_STAGE' ? 'Grupos y Playoff' : 'Llaves'}
              </button>
              <button
                type="button"
                className={`tt-tmodal-tab ${modalSection === 'participantes' ? 'is-active' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setModalSection('participantes');
                }}
              >
                Inscritos ({activeBracket.enrolledPlayers.length}/{activeCategoryObj.drawSize})
              </button>
              <button
                type="button"
                className={`tt-tmodal-tab ${modalSection === 'info' ? 'is-active' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setModalSection('info');
                }}
              >
                {activePro.visibility === 'PRIVATE' ? 'Info y Fotos' : 'Info y Premios'}
              </button>
            </div>

            {/* SUB-VISTA A: CUADRO / GRUPOS + COPA DE ORO Y COPA DE PLATA */}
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
                      {activeCategoryObj.label.toUpperCase()} · AÚN SIN SORTEAR
                    </span>
                    <strong>
                      {activeBracket.enrolledPlayers.length >= activeCategoryObj.drawSize
                        ? `¡Cuadro lleno (${activeBracket.enrolledPlayers.length}/${activeCategoryObj.drawSize})! Listo para el sorteo`
                        : `Inscripciones abiertas (${activeBracket.enrolledPlayers.length}/${activeCategoryObj.drawSize} cupos)`}
                    </strong>
                    <p>
                      Apenas se complete el grupo o el organizador ejecute el sorteo, verás aquí las
                      llaves o los grupos Base 4 en vivo.
                    </p>
                    <div className="tt-await-actions">
                      <button
                        type="button"
                        className="tt-btn tt-btn-secondary tt-btn-sm"
                        onClick={() => setModalSection('participantes')}
                      >
                        Ver Inscritos ({activeBracket.enrolledPlayers.length}/
                        {activeCategoryObj.drawSize})
                      </button>
                      {isSelectedDirector && (
                        <button
                          type="button"
                          className="tt-btn tt-btn-primary tt-btn-sm"
                          disabled={activeBracket.enrolledPlayers.length < 3}
                          onClick={handleLaunchDrawCeremony}
                        >
                          🎲 Sortear Cuadro
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Barra de vista: Copa Oro / Plata + Árbol / Tarjetas */}
                    <div className="tt-bracket-toolbar">
                      {selectedTournament.hasConsolation &&
                        activeBracket.consolationRounds?.length > 0 && (
                          <div className="tt-cup-switch" role="tablist" aria-label="Copa">
                            <button
                              type="button"
                              className={cupViewMode === 'gold' ? 'is-on-gold' : ''}
                              onClick={() => {
                                triggerHaptic('light');
                                setCupViewMode('gold');
                              }}
                            >
                              🏆 Copa Oro
                            </button>
                            <button
                              type="button"
                              className={cupViewMode === 'silver' ? 'is-on-silver' : ''}
                              onClick={() => {
                                triggerHaptic('light');
                                setCupViewMode('silver');
                              }}
                            >
                              🥈 Copa Plata
                            </button>
                          </div>
                        )}

                      {activeDisplayRounds.length > 0 && (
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
                      )}
                    </div>

                    {/* Buscador rápido */}
                    <div className="tt-bracket-search-row">
                      <input
                        type="search"
                        className="tt-input tt-bsearch-input"
                        value={playerSearchQuery}
                        onChange={(e) => setPlayerSearchQuery(e.target.value)}
                        placeholder="Buscar jugador en este torneo..."
                      />
                    </div>

                    {/* Si es Grupos Base 4 y estamos en Copa Oro, mostrar tablas ITF + Fechas */}
                    {cupViewMode === 'gold' &&
                      activeBracket.stageMode === 'GROUP_STAGE' &&
                      activeBracket.groupTables?.length > 0 && (
                        <GroupStageTablesAndMatches
                          groupTables={activeBracket.groupTables}
                          playoffMode={activeBracket.playoffMode}
                          searchQuery={playerSearchQuery}
                          isDirector={isSelectedDirector}
                          onSelectMatch={(m) => setActiveMatchDetail(m)}
                        />
                      )}

                    {/* Llaves eliminatorias (Cuadro Principal, Playoff de Grupos o Copa de Plata) */}
                    {activeDisplayRounds.length > 0 && (
                      <>
                        {cupViewMode === 'gold' && activeBracket.stageMode === 'GROUP_STAGE' && (
                          <strong style={{ fontSize: '0.84rem', color: '#E5C16C', marginTop: 4 }}>
                            🏆 Fase Eliminatoria (Playoff)
                          </strong>
                        )}
                        {bracketViewMode === 'tree' ? (
                          <PanoramicBracketTree
                            roundsOrder={
                              playerSearchQuery.trim()
                                ? activeDisplayRounds.map((rd) => ({
                                    ...rd,
                                    matches: rd.matches.filter((m) =>
                                      `${m.playerA?.name || ''} ${m.playerB?.name || ''}`
                                        .toLowerCase()
                                        .includes(playerSearchQuery.trim().toLowerCase())
                                    ),
                                  }))
                                : activeDisplayRounds
                            }
                            highlightPlayerId={currentUser?.id || null}
                            onSelectMatch={(m) => setActiveMatchDetail(m)}
                          />
                        ) : (
                          <>
                            <div className="tt-rounds-pills">
                              {activeDisplayRounds.map((rd) => (
                                <button
                                  key={rd.key}
                                  type="button"
                                  className={`tt-round-pill ${
                                    rd.key === 'FINAL' ||
                                    rd.key === 'CONS_FINAL' ||
                                    rd.key === 'PLATA_FINAL'
                                      ? 'is-final'
                                      : ''
                                  } ${selectedRound === rd.key ? 'is-active' : ''}`}
                                  onClick={() => setSelectedRound(rd.key)}
                                >
                                  {rd.short}
                                </button>
                              ))}
                            </div>
                            <div key={`${cupViewMode}-${selectedRound}`} className="tt-bracket-matches-grid">
                              {(
                                activeDisplayRounds.find((r) => r.key === selectedRound)?.matches ||
                                activeDisplayRounds[0]?.matches ||
                                []
                              )
                                .filter(
                                  (m) =>
                                    !playerSearchQuery.trim() ||
                                    `${m.playerA?.name || ''} ${m.playerB?.name || ''}`
                                      .toLowerCase()
                                      .includes(playerSearchQuery.trim().toLowerCase())
                                )
                                .map((m, idx) => (
                                  <BracketMatchCard
                                    key={m.compositeKey}
                                    match={m}
                                    animIndex={idx}
                                    isAdmin={isSelectedDirector}
                                    onSelectAdminWinner={handleAdminPickWinner}
                                    onOpenMatchDetail={(matchObj) => setActiveMatchDetail(matchObj)}
                                  />
                                ))}
                            </div>
                          </>
                        )}
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {/* SUB-VISTA B: PARTICIPANTES + MODO PROFESOR + ASISTENTE SORTEO */}
            {modalSection === 'participantes' && (
              <TournamentParticipantsPanel
                tournament={selectedTournament}
                pro={activePro}
                categoryObj={activeCategoryObj}
                bracket={activeBracket}
                players={players}
                playersMap={playersMap}
                currentUser={currentUser}
                isDirector={isSelectedDirector}
                theme={theme}
                drawMethodMode={drawMethodMode}
                setDrawMethodMode={setDrawMethodMode}
                drawStageMode={drawStageMode}
                setDrawStageMode={setDrawStageMode}
                selectedGroupProposalId={selectedGroupProposalId}
                setSelectedGroupProposalId={setSelectedGroupProposalId}
                manualSeedIds={manualSeedIds}
                onToggleManualSeed={handleToggleManualSeed}
                onClearManualSeeds={() => setManualSeedIds([])}
                onLaunchDrawCeremony={handleLaunchDrawCeremony}
                onToggleCloseInscriptions={handleToggleCloseCategoryInscriptions}
                onReopenInscriptions={handleReopenCategoryInscriptions}
                onAddSingleGuest={handleAddSingleGuest}
                onImportBulkGuests={handleImportBulkGuests}
                onManualEnrollPlayer={handleManualEnrollPlayer}
                onLinkGuestToRealPlayer={handleLinkGuestToRealPlayer}
                onApprovePendingPlayer={handleDirectorApprovePlayerInCategory}
                onRejectPendingPlayer={handleDirectorRejectPlayerInCategory}
                onMovePlayerCategory={handleDirectorMovePlayerCategory}
                onRemovePlayer={handleRemovePlayerFromCategory}
                onReplaceAlternate={handleReplaceAlternate}
                onOpenPlayerProfile={onOpenPlayerProfile}
              />
            )}

            {/* SUB-VISTA C: INFO, PREMIOS, REGLAS, GALERÍA, ORDEN DE JUEGO Y TESORERÍA */}
            {modalSection === 'info' && (
              <div className="tt-tmodal-prizes-stack">
                {activePro.visibility !== 'PRIVATE' && (
                  <PrizeCollageShowcase prizes={selectedTournament.prizes} />
                )}

                <div className="tt-includes-box">
                  <strong>Datos del Torneo</strong>
                  <ul>
                    <li>
                      <TTIcon name="club" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} />
                      <span>
                        <b>Organiza:</b> {activePro.organizerName}
                      </span>
                    </li>
                    <li>
                      <TTIcon name="mapPin" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} />
                      <span>
                        <b>Sede:</b> {selectedTournament.clubName}
                      </span>
                    </li>
                    <li>
                      <TTIcon name="trophy" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} />
                      <span>
                        <b>Formato:</b> {MATCH_FORMATS[activePro.matchFormat]?.label}
                      </span>
                    </li>
                    <li>
                      <TTIcon name="clock" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} />
                      <span>
                        <b>Modalidad:</b>{' '}
                        {activePro.modality === 'FLEXIBLE'
                          ? 'Descentralizado (Flexible con fechas límite)'
                          : 'Presencial en sede'}
                      </span>
                    </li>
                    {activePro.directorName && (
                      <li>
                        <TTIcon name="shield" size={14} style={{ color: '#E5C16C', flexShrink: 0 }} />
                        <span>
                          <b>Director:</b> {activePro.directorName}
                        </span>
                      </li>
                    )}
                  </ul>
                </div>

                {(selectedTournament.includesItems || []).length > 0 && (
                  <div className="tt-includes-box">
                    <strong>
                      {activePro.visibility === 'PRIVATE'
                        ? 'Detalles del torneo interno'
                        : `Incluye tu inscripción (S/ ${selectedTournament.entryFee})`}
                    </strong>
                    <ul>
                      {(selectedTournament.includesItems || []).map((line, i) => (
                        <li key={i}>
                          <TTIcon name="check" size={14} style={{ color: '#00DC7D', flexShrink: 0 }} />
                          <span>{line}</span>
                        </li>
                      ))}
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
                  <p
                    style={{
                      margin: '6px 0 0',
                      fontSize: '0.77rem',
                      color: 'var(--tt-text-muted)',
                      lineHeight: 1.48,
                    }}
                  >
                    {activePro.rulesText}
                  </p>
                </div>

                {/* Galería */}
                <div className="tt-includes-box">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong>Galería de Fotos ({(activePro.gallery || []).length})</strong>
                    {isSelectedDirector && !isDemoActive && (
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
                          <SmartImage
                            src={g.url}
                            alt={g.caption || 'Foto torneo'}
                            style={{ width: '100%', height: 118, objectFit: 'cover', display: 'block' }}
                          />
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
                      El organizador puede subir fotos del torneo y del podio aquí.
                    </small>
                  )}
                </div>

                {/* Orden de Juego */}
                {tournamentLiveAndScheduled.scheduled.length > 0 && (
                  <div className="tt-includes-box">
                    <strong>
                      📅 Orden de Juego ({tournamentLiveAndScheduled.scheduled.length})
                    </strong>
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
                          <span>
                            <b>
                              {sm.scheduledDate} {sm.scheduledTime}
                            </b>{' '}
                            · {sm.court} ({catLabel})
                          </span>
                          <small>
                            {sm.playerA?.name || 'Por definir'} vs{' '}
                            {sm.playerB?.name || 'Por definir'}
                          </small>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tesorería y Excel (Director / Profesor) */}
                {isSelectedDirector &&
                  (() => {
                    const totalApprovedEntries = activePro.categories.reduce(
                      (acc, c) =>
                        acc +
                        (c.participantsIds || []).filter((id) =>
                          Boolean(playersMap[id] || activePro.playerSnapshots?.[id])
                        ).length,
                      0
                    );
                    const totalPendingEntries = activePro.categories.reduce(
                      (acc, c) =>
                        acc + (c.pendingPaymentIds || []).filter((id) => Boolean(playersMap[id])).length,
                      0
                    );
                    const collectedSoles =
                      totalApprovedEntries * (Number(selectedTournament.entryFee) || 0);
                    const pendingSoles =
                      totalPendingEntries * (Number(selectedTournament.entryFee) || 0);
                    return (
                      <div className="tt-includes-box">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong>
                            {activePro.visibility === 'PRIVATE'
                              ? '📋 Exportar Lista de Participantes'
                              : '💼 Tesorería del Torneo (Solo Organizador)'}
                          </strong>
                          <button
                            type="button"
                            className="tt-copy-chip"
                            onClick={handleExportTournamentCsv}
                          >
                            ⬇ Excel (.csv)
                          </button>
                        </div>
                        {activePro.visibility !== 'PRIVATE' && (
                          <small
                            style={{ display: 'block', marginTop: 6, color: 'var(--tt-text-muted)' }}
                          >
                            Aprobados: <b>{totalApprovedEntries}</b> (<b>S/ {collectedSoles}</b>) · Por
                            verificar: <b>{totalPendingEntries}</b> (S/ {pendingSoles})
                          </small>
                        )}
                      </div>
                    );
                  })()}
              </div>
            )}

            {/* Pie de acción rápida para Torneos Oficiales */}
            {selectedTournament.status !== 'FINISHED' &&
              activePro.visibility !== 'PRIVATE' &&
              (() => {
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
                    ) : isFullActiveCat &&
                      currentUser &&
                      !(activeCategoryObj.waitlistIds || []).includes(currentUser.id) ? (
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

      {/* MODAL 2: INSCRIPCIÓN MULTI-CATEGORÍA */}
      <TournamentPaymentModal
        tournament={paymentTournament}
        currentUser={currentUser}
        playersMap={playersMap}
        chosenCategoriesMulti={chosenCategoriesMulti}
        setChosenCategoriesMulti={setChosenCategoriesMulti}
        onCopyText={handleCopyText}
        onSendVoucher={handleSendPaymentVoucher}
        onClose={() => setPaymentTournamentId(null)}
      />

      {/* MODAL 3: DETALLE DE CRUCE + MODO ÁRBITRO EN VIVO */}
      <TournamentMatchDetailModal
        match={liveActiveMatchDetail}
        tournament={selectedTournament}
        categoryLabel={activeCategoryObj?.label || ''}
        categoryFormat={activeCategoryObj?.matchFormat || ''}
        categoryDrawSize={activeBracket?.drawSize || activeCategoryObj?.drawSize || 16}
        players={players}
        currentUser={currentUser}
        isDirector={isSelectedDirector}
        sunlightMode={sunlightMode}
        onClose={() => setActiveMatchDetail(null)}
        onSaveMatchPatch={handleSaveProMatchPatch}
        onOpenPlayerProfile={onOpenPlayerProfile}
        onOpenHeadToHead={onOpenHeadToHead}
        onOpenStoriesWithMatch={onOpenStoriesWithMatch}
        onNotify={onNotify}
      />

      {/* MODAL 3B: CEREMONIA PROFESIONAL DE SORTEO ANIMADO */}
      <TournamentDrawCeremonyModal
        isOpen={Boolean(ceremonyOpen && drawPreview && selectedTournament && activeCategoryObj)}
        tournamentName={selectedTournament?.name || ''}
        categoryLabel={activeCategoryObj?.label || ''}
        drawResult={drawPreview?.result || null}
        playersMap={playersMap}
        snapshots={activePro?.playerSnapshots || {}}
        onReshuffle={handleLaunchDrawCeremony}
        onConfirmPublish={handlePublishDrawnCategory}
        onClose={() => setCeremonyOpen(false)}
      />

      {/* MODAL 3C: HOJA IMPRIMIBLE / WHATSAPP COMPATIBLE CON IPHONE SAFARI */}
      <TournamentPrintableSheetModal
        isOpen={printableSheetOpen}
        tournament={selectedTournament}
        categoryLabel={activeCategoryObj?.label || ''}
        bracket={activeBracket}
        onClose={() => setPrintableSheetOpen(false)}
        onNotify={onNotify}
      />

      {/* MODAL 4: CREADOR DE TORNEO PRIVADO / MODO PROFESOR */}
      <CreatePrivateRoomModal
        isOpen={createPrivateOpen}
        onClose={() => setCreatePrivateOpen(false)}
        currentUser={currentUser}
        isAdmin={isAdmin}
        clubs={clubs}
        existingPrivateCount={myCreatedActivePrivateCount}
        existingRoomCodes={privateTournaments
          .map((pt) => getTournamentProConfig(pt).accessCode)
          .filter(Boolean)}
        onCreateRoom={(room) => {
          const code = getTournamentProConfig(room).accessCode;
          rememberFollowedRoom(code);
          persistTournamentUpdate(room);
          triggerHaptic('success');
          handleOpenTournamentModal(room, 'participantes');
          if (onNotify) {
            onNotify(
              `¡Torneo creado! Clave ${code} lista. Añade participantes y lanza el sorteo en vivo.`,
              'success'
            );
          }
        }}
        onNotify={onNotify}
      />

      {/* MODAL 5: ASISTENTE 3 PASOS ADMIN (PUBLICAR / EDITAR / DUPLICAR) */}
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
              subtitle: `${newT.clubName} · ${newT.dateLabel} · ${
                Number(newT.entryFee) === 0 ? 'GRATIS' : `S/ ${newT.entryFee}`
              }`,
              description: `Categorías: ${newT.categoryLabel}. Sigue los inscritos, llaves y marcador en vivo.`,
              imageUrl: newT.banner || ASSETS.torneoApertura,
              ctaLabel: 'Ir al Torneo',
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
              isEdit
                ? 'Cambios del campeonato guardados.'
                : launchPopup
                ? 'Campeonato publicado y Pop-up Gigante ACTIVADO.'
                : 'Campeonato Oficial publicado.',
              'success'
            );
          }
        }}
        onNotify={onNotify}
      />

      {/* MODAL 6: EDITOR POP-UP GIGANTE (ADMIN) */}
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

      {/* MODAL 7: SOLICITUD DE TORNEO OFICIAL */}
      <RequestOfficialTournamentModal
        isOpen={requestOfficialOpen}
        onClose={() => setRequestOfficialOpen(false)}
        currentUser={currentUser}
      />

      {/* MODAL 8: SIMULADOR DEMO DE VENTAS (SOLO ADMIN · 0 ESCRITURAS EN SUPABASE) */}
      <ModalPortal
        isOpen={demoPickerOpen}
        onClose={() => setDemoPickerOpen(false)}
        title="Simulador Demo de Torneos"
        subtitle="Presenta la app a clubes y profesores sin tocar tu base real"
        icon={<IconBadge name="trophy" variant="gold" size={38} />}
        isWide
        isTopLayer
      >
        <div className="tt-tmd-stack">
          <p style={{ margin: 0, fontSize: '0.77rem', color: 'var(--tt-text-muted)', lineHeight: 1.45 }}>
            Elige un escenario listo para enseñar. Todo corre en memoria en este teléfono: cero
            datos en Supabase, cero ELO y puedes reiniciarlo en 1 toque las veces que quieras.
          </p>
          <div className="tt-demo-picker-grid">
            {DEMO_SCENARIO_CATALOG.map((sc) => (
              <button
                key={sc.id}
                type="button"
                className="tt-demo-scenario-card"
                onClick={() => handleLaunchDemoScenario(sc.id)}
              >
                <span className="tt-demo-sc-badge">{sc.badge}</span>
                <strong>{sc.title}</strong>
                <p>{sc.desc}</p>
              </button>
            ))}
          </div>
        </div>
      </ModalPortal>
    </section>
  );
}
