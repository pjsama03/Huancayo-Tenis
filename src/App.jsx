import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './styles/tactile3d.css';

import * as PlayersData from './data/playersAndClubsData';
import * as StoreData from './data/storeAndTournamentsData';
import * as Engine from './utils/tenisEngine';
import {
  applyCategoryFloorResetToPlayers,
  buildWhatsappLink,
  createTuteladoProfile,
  dbToChallenge,
  dbToClub,
  dbToComplaint,
  dbToCoach,
  dbToPlayer,
  dbToProduct,
  dbToTournament,
  deleteCloudChallenge,
  deleteCloudPlayer,
  deleteCloudTournament,
  fetchAllCloudState,
  fetchPlayerGemLedger,
  formatPeruDate,
  getCloudSession,
  getEffectiveContactPhone,
  hoursLeftForAutoConfirm,
  insertGemLedgerEntry,
  isCloudReady,
  isScoreReadyForAutoConfirm,
  linkOneSignalUser,
  normalizePeruPhone,
  onCloudAuthStateChange,
  patchCloudSettingJson,
  patchCloudTournamentAtomic,
  purgeDemoPlayers,
  requestPushPermission,
  runWithLock,
  saveCloudSetting,
  sendPushNotification,
  signOutCloudAccount,
  startMinorEmancipation,
  submitOfficialComplaintRpc,
  submitWeatherReportRpc,
  subscribeToCloudRealtime,
  updateCloudComplaintStatus,
  updateCloudPassword,
  uploadCompressedMedia,
  upsertCloudChallenge,
  upsertCloudClub,
  upsertCloudPlayer,
  upsertCloudTournament,
} from './utils/cloudService';

import {
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from './components/AppIcons';
import { RetosDisputeModal, calculateMatchVictoryGems, formatDynamicDateAndTime } from './components/RetosParts';
import { evaluateCategoryEligibility, getTournamentProConfig, isGuestParticipantId, isPrivateTournament } from './utils/tournamentEngine';
import { getActiveOpenCourtSlots } from './components/RetosExtraParts';
import {
  applyWeeklyGemsCap,
  getPreMatchUploadLock,
  isChallengeReadyForAutoClose24h,
} from './utils/circuitLogicGuards';
import {
  SponsorInterstitialModal,
  normalizeSponsorsConfig,
  readCachedSponsorsConfig,
  writeCachedSponsorsConfig,
} from './components/SponsorPlacements';
import {
  EventAnnouncementModal,
  normalizeEventAnnouncement,
} from './components/EventAnnouncementModal';
import {
  RafflesPlayerModal,
  normalizeRafflesConfig,
} from './components/RafflesHub';
import {
  RAIN_PAUSE_MAX_DAYS,
  RAIN_PAUSE_MAX_MS,
  getRainPauseMeta,
} from './utils/rainShieldAndNative';
import SplashScreen from './components/SplashScreen';
import HeaderAndDrawer from './components/HeaderAndDrawer';
import BottomDock from './components/BottomDock';
import InstitutionalFooter from './components/InstitutionalFooter';

import RetosView from './pages/RetosView';
import RankingView from './pages/RankingView';
import TorneosView from './pages/TorneosView';
import SedesView from './pages/SedesView';
import PerfilView from './pages/PerfilView';

import ProShopAndGemsModal from './modals/ProShopAndGemsModal';
import HeadToHeadModal from './modals/HeadToHeadModal';
import StoriesStudioModal from './modals/StoriesStudioModal';
import NoticesAndNewsModal from './modals/NoticesAndNewsModal';
import VipCardAndScaleModal from './modals/VipCardAndScaleModal';
import AuthAndOnboardingModal from './modals/AuthAndOnboardingModal';
import LegalAndComplianceModal from './modals/LegalAndComplianceModal';
import PartnerStudioModal from './modals/PartnerStudioModal';
import AdminSuiteModal from './modals/AdminSuiteModal';
import OnboardingTutorialModal, {
  TUTORIAL_STORAGE_KEY,
} from './modals/OnboardingTutorialModal';
import SupportBotModal from './modals/SupportBotModal';

/* ==========================================================================
   CONFIGURACIÓN GLOBAL DEL MOTOR DE LA APP
   ========================================================================== */
export const APP_RUNTIME_CONFIG = {
  themeStorageKey: 'tt_theme_pref_v2',
  firstVisitKey: 'tt_visited_before_v2',
  rankMemoryKey: 'tt_rk_seen_ranks_v2',
  sessionStorageKey: 'tt_active_session_v2',
  defaultTab: 'retos',
  toastDurationMs: 3800,
  tickerMessages: [
    { id: 'tk-1', text: 'Tips gratis de la semana en cancha → Ver ahora', action: 'sedes' },
    { id: 'tk-2', text: 'Top 8 del Ranking clasifican al Master Top 8', action: 'master' },
    { id: 'tk-3', text: 'Reporta el estado dentro de tu sede y suma +3 Gemas', action: 'sedes' },
    { id: 'tk-4', text: 'Canjea tus Gemas por stock y beneficios en el Pro Shop', action: 'shop' },
    { id: 'tk-5', text: '🎁 Sorteos Gratis y Exclusivo VIP activos → Participar', action: 'raffles' },
  ],
};

const MONTHS_ES_SHORT = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

/* ==========================================================================
   PERSISTENCIA LOCAL DE SESIÓN ACTIVA (PERFILES RÁPIDOS, SANDBOX Y TUTELA)
   ========================================================================== */
function readSavedLocalSession() {
  try {
    const raw = window.localStorage.getItem(APP_RUNTIME_CONFIG.sessionStorageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.userId) return null;
    return {
      userId: String(parsed.userId),
      tutorParentId: parsed.tutorParentId ? String(parsed.tutorParentId) : null,
      isAdmin: Boolean(parsed.isAdmin),
      sandboxEmulating: Boolean(parsed.sandboxEmulating),
    };
  } catch {
    return null;
  }
}

function writeSavedLocalSession({
  userId,
  tutorParentId = null,
  isAdmin = false,
  sandboxEmulating = false,
}) {
  try {
    if (!userId) return;
    window.localStorage.setItem(
      APP_RUNTIME_CONFIG.sessionStorageKey,
      JSON.stringify({
        userId: String(userId),
        tutorParentId: tutorParentId ? String(tutorParentId) : null,
        isAdmin: Boolean(isAdmin),
        sandboxEmulating: Boolean(sandboxEmulating),
      })
    );
  } catch {
    // continuar si el navegador bloquea storage
  }
}

function clearSavedLocalSession() {
  try {
    window.localStorage.removeItem(APP_RUNTIME_CONFIG.sessionStorageKey);
  } catch {
    // continuar
  }
}


const SEEN_RANK_REVEALS_PREFIX = 'tt_seen_rank_reveals_v1_';

function readSeenRankReveals(playerId) {
  if (!playerId || typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${SEEN_RANK_REVEALS_PREFIX}${playerId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function markRankRevealSeen(playerId, challengeId) {
  if (!playerId || !challengeId || typeof window === 'undefined') return;
  try {
    const prev = readSeenRankReveals(playerId);
    if (prev.includes(challengeId)) return;
    const next = [challengeId, ...prev].slice(0, 50);
    window.localStorage.setItem(`${SEEN_RANK_REVEALS_PREFIX}${playerId}`, JSON.stringify(next));
  } catch {
    // ignorar cuota
  }
}

function hasRecoveryFlagInUrl() {
  if (typeof window === 'undefined') return false;
  const hash = String(window.location.hash || '').toLowerCase();
  const search = String(window.location.search || '').toLowerCase();
  return hash.includes('type=recovery') || search.includes('type=recovery');
}

function readPrivateRoomCodeFromUrl() {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search || '');
    const code = params.get('sala') || params.get('room') || '';
    return String(code).trim().toUpperCase();
  } catch {
    return '';
  }
}

function readTournamentDeepLinkFromUrl() {
  if (typeof window === 'undefined') return { tournamentId: null, categoryId: null };
  try {
    const params = new URLSearchParams(window.location.search || '');
    const tid = params.get('torneo') || params.get('tournament') || '';
    const cid = params.get('cat') || params.get('category') || '';
    return {
      tournamentId: tid ? String(tid).trim() : null,
      categoryId: cid ? String(cid).trim() : null,
    };
  } catch {
    return { tournamentId: null, categoryId: null };
  }
}

function readAuthErrorFromUrl() {
  if (typeof window === 'undefined') return null;
  const raw = `${window.location.hash || ''}&${window.location.search || ''}`.replace(/^#|\?/g, '');
  if (!raw.includes('error=')) return null;
  const params = new URLSearchParams(raw);
  const error = params.get('error');
  const code = params.get('error_code') || '';
  const desc = params.get('error_description') || '';
  if (!error) return null;
  return { error, code, desc };
}

/* ==========================================================================
   CINTA SUPERIOR AISLADA (NO RE-RENDERIZA App NI RESETEA SCROLL DE MODALES)
   ========================================================================== */
function SlimTickerBar({ onSelectTab, onOpenMaster, onOpenShop, onOpenRaffles }) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % APP_RUNTIME_CONFIG.tickerMessages.length);
    }, 5500);
    return () => window.clearInterval(id);
  }, []);

  const item = APP_RUNTIME_CONFIG.tickerMessages[idx];
  if (!item) return null;

  return (
    <div className="tt-slim-ticker-bar">
      <button
        type="button"
        className="tt-slim-ticker-btn"
        onClick={() => {
          triggerHaptic('light');
          if (item.action === 'shop') onOpenShop();
          else if (item.action === 'raffles' && onOpenRaffles) onOpenRaffles();
          else if (item.action === 'master') onOpenMaster();
          else onSelectTab(item.action);
        }}
      >
        <span className="tt-ticker-dot" aria-hidden="true" />
        <span key={item.id} className="tt-ticker-text">
          {item.text}
        </span>
      </button>
    </div>
  );
}

/* ==========================================================================
   SEMILLAS DE RESPALDO Y UTILIDADES DE TEMPORADA / TUTELA
   ========================================================================== */
function buildInitialPlayers() {
  const src = PlayersData.INITIAL_PLAYERS || PlayersData.DEMO_PLAYERS || [];
  return src.map((p) => ({
    ...p,
    gems: typeof p.gems === 'number' && p.gems >= 0 ? p.gems : p.isVip ? 220 : 35,
    unlockedScenarios: Array.isArray(p.unlockedScenarios) ? p.unlockedScenarios : ['default'],
    unlockedBadges: Array.isArray(p.unlockedBadges) ? p.unlockedBadges : [],
  }));
}

function buildInitialClubs() {
  return PlayersData.INITIAL_CLUBS || [];
}

function buildInitialCoaches() {
  return PlayersData.INITIAL_COACHES || StoreData.INITIAL_COACHES || [];
}

function buildInitialTournaments() {
  return StoreData.INITIAL_TOURNAMENTS || StoreData.TOURNAMENTS_CATALOG || [];
}

function buildInitialProducts() {
  return StoreData.PROSHOP_PRODUCTS || StoreData.INITIAL_PRODUCTS || [];
}

function buildInitialSnapshots(playersList) {
  if (PlayersData.INITIAL_SEASON_SNAPSHOTS?.seasons?.length) {
    return PlayersData.INITIAL_SEASON_SNAPSHOTS;
  }
  const year = new Date().getFullYear();
  const scoresT1 = {};
  const scoresT2 = {};
  const scoresT3 = {};
  (playersList || []).forEach((p) => {
    const base = Number(p.points) || 1200;
    scoresT1[p.id] = Math.max(200, Math.round(base * 0.88));
    scoresT2[p.id] = Math.max(200, Math.round(base * 0.93));
    scoresT3[p.id] = Math.max(200, Math.round(base * 0.97));
  });
  return {
    year,
    currentSeason: 4,
    durationDays: 90,
    autoAdvance: true,
    seasons: [
      { number: 1, label: 'Temporada 1', period: 'Ene – Mar', startDate: `${year}-01-01`, endDate: `${year}-03-31`, locked: true, scores: scoresT1 },
      { number: 2, label: 'Temporada 2', period: 'Abr – Jun', startDate: `${year}-04-01`, endDate: `${year}-06-30`, locked: true, scores: scoresT2 },
      { number: 3, label: 'Temporada 3', period: 'Jul – Sep', startDate: `${year}-07-01`, endDate: `${year}-09-30`, locked: true, scores: scoresT3 },
      { number: 4, label: 'Temporada 4', period: 'Oct – Dic', startDate: `${year}-10-01`, endDate: `${year}-12-31`, locked: false, scores: {} },
    ],
  };
}

function addDaysIsoUtc(isoDate, deltaDays) {
  const [y, m, d] = String(isoDate || new Date().toISOString().slice(0, 10))
    .split('-')
    .map((n) => Number(n) || 1);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
    dt.getUTCDate()
  ).padStart(2, '0')}`;
}

function formatShortRangeEs(startIso, endIso) {
  const fmt = (iso) => {
    const p = String(iso || '').split('-');
    if (p.length !== 3) return '';
    return `${String(Number(p[2])).padStart(2, '0')} ${MONTHS_ES_SHORT[Math.max(0, Math.min(11, Number(p[1]) - 1))]}`;
  };
  return `${fmt(startIso)} – ${fmt(endIso)}`;
}

function buildAutonomousNextSeasonSnap(baseSnap, playersList) {
  const curNum = Math.max(1, Math.min(4, Number(baseSnap?.currentSeason) || 1));
  const year = Number(baseSnap?.year) || new Date().getFullYear();
  const durationDays = Math.max(14, Number(baseSnap?.durationDays) || 90);
  const list = Array.isArray(baseSnap?.seasons) ? baseSnap.seasons : [];

  const frozenScores = {};
  (playersList || []).forEach((p) => {
    if (!p.isTutorOnly) frozenScores[p.id] = Number(p.points) || 0;
  });

  const closedList = list.map((s) =>
    Number(s.number) === curNum
      ? { ...s, locked: true, closedAt: new Date().toISOString(), scores: frozenScores }
      : s
  );

  const isYearEnd = curNum >= 4;
  if (!isYearEnd) {
    return {
      ...baseSnap,
      year,
      currentSeason: curNum + 1,
      durationDays,
      autoAdvance: baseSnap?.autoAdvance !== false,
      seasons: closedList,
    };
  }

  const lastEnd = closedList.find((s) => Number(s.number) === 4)?.endDate || `${year}-12-31`;
  let cursorStart = addDaysIsoUtc(lastEnd, 1);
  const nextYearSeasons = [1, 2, 3, 4].map((num) => {
    const sStart = cursorStart;
    const sEnd = addDaysIsoUtc(sStart, durationDays - 1);
    cursorStart = addDaysIsoUtc(sEnd, 1);
    return {
      number: num,
      label: `Temporada ${num}`,
      startDate: sStart,
      endDate: sEnd,
      period: formatShortRangeEs(sStart, sEnd),
      locked: false,
      closedAt: null,
      scores: {},
    };
  });

  return {
    ...baseSnap,
    year: year + 1,
    currentSeason: 1,
    durationDays,
    autoAdvance: baseSnap?.autoAdvance !== false,
    seasons: nextYearSeasons,
  };
}

function resolvePushRecipients(targetIds = [], allPlayers = []) {
  const out = new Set();
  (targetIds || []).forEach((id) => {
    if (!id) return;
    out.add(String(id));
    const found = (allPlayers || []).find((p) => p.id === id);
    if (found?.isTutelado && found.tutorId) {
      out.add(String(found.tutorId));
    }
  });
  return Array.from(out);
}

function mergeListById(prevList, nextItem, prepend = true) {
  if (!nextItem?.id) return prevList;
  const exists = prevList.some((item) => item.id === nextItem.id);
  if (exists) {
    return prevList.map((item) => (item.id === nextItem.id ? { ...item, ...nextItem } : item));
  }
  return prepend ? [nextItem, ...prevList] : [...prevList, nextItem];
}

function sortPlayersForOfficialRanking(list) {
  return [...(list || [])]
    .filter((p) => Engine.isOfficiallyRankedPlayer(p))
    .sort((a, b) => {
      const diffPts = (Number(b.points) || 0) - (Number(a.points) || 0);
      if (diffPts !== 0) return diffPts;
      return (Number(b.wins) || 0) - (Number(a.wins) || 0);
    });
}

function snapshotPreMatchRankMap(playersList) {
  try {
    const ordered = sortPlayersForOfficialRanking(playersList);
    const rankMap = {};
    ordered.forEach((p, idx) => {
      rankMap[p.id] = idx + 1;
    });
    const raw = window.localStorage.getItem(APP_RUNTIME_CONFIG.rankMemoryKey);
    const prevAll = raw ? JSON.parse(raw) : {};
    window.localStorage.setItem(
      APP_RUNTIME_CONFIG.rankMemoryKey,
      JSON.stringify({ ...prevAll, 'ALL|ALL': rankMap })
    );
    return rankMap;
  } catch {
    return {};
  }
}

/* ==========================================================================
   COMPONENTE RAÍZ MAESTRO: App
   (SUPABASE REALTIME + PASSWORD RECOVERY + PASO 8F ÁRBITRO/6H + CANDADO 3D)
   ========================================================================== */
export default function App() {
  const scrollContainerRef = useRef(null);
  const toastTimerRef = useRef(null);
  const playersRef = useRef([]);
  const challengesRef = useRef([]);
  const tournamentsRef = useRef([]);
  const seasonAutoCloseKeyRef = useRef('');
  const liveScoreSyncTimersRef = useRef(new Map());

  const defaultSeeds = useMemo(() => {
    const seededPlayers = buildInitialPlayers();
    return {
      players: seededPlayers,
      clubs: buildInitialClubs(),
      coaches: buildInitialCoaches(),
      tournaments: buildInitialTournaments(),
      products: buildInitialProducts(),
      seasonSnapshots: buildInitialSnapshots(seededPlayers),
    };
  }, []);

  const initialSavedSession = useMemo(() => readSavedLocalSession(), []);
  const initialRecoveryUrl = useMemo(() => hasRecoveryFlagInUrl(), []);
  const initialAuthUrlError = useMemo(() => readAuthErrorFromUrl(), []);

  const [players, setPlayers] = useState(defaultSeeds.players);
  const [clubs, setClubs] = useState(defaultSeeds.clubs);
  const [coaches, setCoaches] = useState(defaultSeeds.coaches);
  const [challenges, setChallenges] = useState([]);
  const [tournaments, setTournaments] = useState(defaultSeeds.tournaments);
  const [products, setProducts] = useState(defaultSeeds.products);
  const [seasonSnapshots, setSeasonSnapshots] = useState(defaultSeeds.seasonSnapshots);
  const [currentUserId, setCurrentUserId] = useState(() => initialSavedSession?.userId || null);
  const [tutorParentId, setTutorParentId] = useState(() => initialSavedSession?.tutorParentId || null);
  const [gemLedger, setGemLedger] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [notices, setNotices] = useState([]);
  const [sponsorsConfig, setSponsorsConfig] = useState(() => readCachedSponsorsConfig());
  const [previewSponsorCampaign, setPreviewSponsorCampaign] = useState(null);
  const sponsorsConfigRef = useRef(null);
  const trackedImpressionsRef = useRef(new Set());
  const [cloudSynced, setCloudSynced] = useState(false);

  // Flujo real de recuperación de contraseña (al volver del enlace enviado por correo)
  const [passwordRecoveryOpen, setPasswordRecoveryOpen] = useState(() => initialRecoveryUrl);
  const [newRecoveryPass, setNewRecoveryPass] = useState('');
  const [confirmRecoveryPass, setConfirmRecoveryPass] = useState('');
  const [showRecoveryPass, setShowRecoveryPass] = useState(false);
  const [savingRecoveryPass, setSavingRecoveryPass] = useState(false);

  const [theme, setTheme] = useState(() => {
    try {
      return window.localStorage.getItem(APP_RUNTIME_CONFIG.themeStorageKey) || 'dark';
    } catch {
      return 'dark';
    }
  });
  const sunlightMode = false;
  const [performanceTier, setPerformanceTier] = useState('standard');

  const [showSplash, setShowSplash] = useState(() => !initialRecoveryUrl && !initialAuthUrlError);
  const [isFirstVisit] = useState(() => {
    try {
      return !window.localStorage.getItem(APP_RUNTIME_CONFIG.firstVisitKey);
    } catch {
      return false;
    }
  });
  const [activeTab, setActiveTab] = useState(() =>
    readPrivateRoomCodeFromUrl() || readTournamentDeepLinkFromUrl().tournamentId
      ? 'torneos'
      : APP_RUNTIME_CONFIG.defaultTab
  );
  const [torneosInitialSubTab, setTorneosInitialSubTab] = useState(() =>
    readPrivateRoomCodeFromUrl() ? 'privadas' : 'gira'
  );
  const [deepLinkTournamentId, setDeepLinkTournamentId] = useState(
    () => readTournamentDeepLinkFromUrl().tournamentId
  );
  const [deepLinkCategoryId, setDeepLinkCategoryId] = useState(
    () => readTournamentDeepLinkFromUrl().categoryId
  );
  const [deepLinkPrivateCode, setDeepLinkPrivateCode] = useState(() => readPrivateRoomCodeFromUrl());
  const [previewEventAnnouncement, setPreviewEventAnnouncement] = useState(null);
  const [eventAnnouncementOpen, setEventAnnouncementOpen] = useState(false);
  const [quickChallengeRival, setQuickChallengeRival] = useState(null);
  const [openCourtModalSignal, setOpenCourtModalSignal] = useState(0);
  const [openOfficialCreatorSignal, setOpenOfficialCreatorSignal] = useState(0);
  const [pendingRankReveal, setPendingRankReveal] = useState(null);
  const activeRevealChallengeIdRef = useRef(null);

  const [isAdminSession, setIsAdminSession] = useState(() => Boolean(initialSavedSession?.isAdmin));
  const [sandboxEmulating, setSandboxEmulating] = useState(() =>
    Boolean(initialSavedSession?.sandboxEmulating)
  );
  const [activePartner, setActivePartner] = useState(null);

  const [proShopModal, setProShopModal] = useState({ open: false, mode: 'shop' });
  const [h2hModal, setH2hModal] = useState({ open: false, playerA: null, playerB: null });
  const [storiesModal, setStoriesModal] = useState({ open: false, payload: null });
  const [noticesModal, setNoticesModal] = useState({ open: false, tab: 'notificaciones' });
  const [vipScaleModal, setVipScaleModal] = useState({ open: false, tab: 'vip' });
  const [authModal, setAuthModal] = useState({ open: false, mode: 'login' });
  const [legalModal, setLegalModal] = useState({ open: false, section: 'reclamaciones' });
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [rafflesModalOpen, setRafflesModalOpen] = useState(false);

  const [inspectPlayerId, setInspectPlayerId] = useState(null);
  const [dismissedIncomingIds, setDismissedIncomingIds] = useState([]);
  const [dismissedScoreIds, setDismissedScoreIds] = useState([]);
  const [disputeModalTarget, setDisputeModalTarget] = useState(null);
  const [isSubmittingDispute, setIsSubmittingDispute] = useState(false);
  const [busyActionId, setBusyActionId] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    challengesRef.current = challenges;
  }, [challenges]);

  useEffect(() => {
    tournamentsRef.current = tournaments;
  }, [tournaments]);

  useEffect(() => {
    sponsorsConfigRef.current = sponsorsConfig;
    if (sponsorsConfig) writeCachedSponsorsConfig(sponsorsConfig);
  }, [sponsorsConfig]);

  const handleTrackSponsorMetric = useCallback((campaignId, field) => {
    if (!campaignId || (field !== 'impressions' && field !== 'clicks')) return;
    if (field === 'impressions') {
      if (trackedImpressionsRef.current.has(campaignId)) return;
      trackedImpressionsRef.current.add(campaignId);
    }
    const base = normalizeSponsorsConfig(sponsorsConfigRef.current);
    let found = false;
    const nextCampaigns = base.campaigns.map((c) => {
      if (c.id !== campaignId) return c;
      found = true;
      return { ...c, [field]: (Number(c[field]) || 0) + 1 };
    });
    if (!found) return;
    const nextCfg = { ...base, campaigns: nextCampaigns };
    setSponsorsConfig(nextCfg);
    writeCachedSponsorsConfig(nextCfg);
    // Guardar métricas en su propia clave `sponsor_metrics` (cero riesgo de pisar sorteos, cancha abierta o cashback)
    patchCloudSettingJson('sponsor_metrics', (latest) => {
      const prev = latest && typeof latest === 'object' ? latest : {};
      const row = prev[campaignId] || {};
      return {
        ...prev,
        [campaignId]: {
          impressions: (Number(row.impressions) || 0) + (field === 'impressions' ? 1 : 0),
          clicks: (Number(row.clicks) || 0) + (field === 'clicks' ? 1 : 0),
        },
      };
    }).catch(() => {});
  }, []);

  const handleTrackSponsorImpression = useCallback(
    (campaignId) => handleTrackSponsorMetric(campaignId, 'impressions'),
    [handleTrackSponsorMetric]
  );

  const handleTrackSponsorClick = useCallback(
    (campaignId) => handleTrackSponsorMetric(campaignId, 'clicks'),
    [handleTrackSponsorMetric]
  );

  useEffect(() => {
    if (currentUserId) {
      writeSavedLocalSession({
        userId: currentUserId,
        tutorParentId,
        isAdmin: isAdminSession,
        sandboxEmulating,
      });
    }
  }, [currentUserId, tutorParentId, isAdminSession, sandboxEmulating]);

  const showToast = useCallback((message, type = 'info') => {
    if (!message) return;
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, type });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, APP_RUNTIME_CONFIG.toastDurationMs);
  }, []);

  const openAuthSheet = useCallback((mode = 'login') => {
    setAuthModal({ open: true, mode });
  }, []);

  useEffect(() => {
    if (!initialAuthUrlError) return;
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(null, '', window.location.pathname);
    }
    const isOtpExpired =
      initialAuthUrlError.code === 'otp_expired' ||
      String(initialAuthUrlError.desc || '').toLowerCase().includes('expired');
    showToast(
      isOtpExpired
        ? 'El enlace de correo expiró o ya fue consumido. Solicita uno nuevo ahora.'
        : 'El enlace de acceso no es válido. Solicita uno nuevo.',
      'warning'
    );
    setAuthModal({ open: true, mode: 'forgot' });
  }, [initialAuthUrlError, showToast]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onHashChange = () => {
      if (hasRecoveryFlagInUrl()) {
        setShowSplash(false);
        setAuthModal({ open: false, mode: 'login' });
        setPasswordRecoveryOpen(true);
        return;
      }
      const errObj = readAuthErrorFromUrl();
      if (errObj) {
        if (window.history?.replaceState) {
          window.history.replaceState(null, '', window.location.pathname);
        }
        const isOtpExpired =
          errObj.code === 'otp_expired' ||
          String(errObj.desc || '').toLowerCase().includes('expired');
        showToast(
          isOtpExpired
            ? 'El enlace de correo expiró o ya fue consumido. Solicita uno nuevo ahora.'
            : 'El enlace de acceso no es válido. Solicita uno nuevo.',
          'warning'
        );
        setShowSplash(false);
        setAuthModal({ open: true, mode: 'forgot' });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [showToast]);

  const requireAuth = useCallback(
    (actionLabel = 'realizar esta acción') => {
      if (currentUserId || isAdminSession) return true;
      triggerHaptic('warning');
      showToast(`Inicia sesión con tu cuenta para ${actionLabel}.`, 'warning');
      openAuthSheet('login');
      return false;
    },
    [currentUserId, isAdminSession, showToast, openAuthSheet]
  );

  /* ------------------------------------------------------------------------
     GUARDADO DE NUEVA CONTRASEÑA TRAS ABRIR EL ENLACE DEL CORREO
     ------------------------------------------------------------------------ */
  const handleSaveNewRecoveryPassword = useCallback(
    async (e) => {
      e.preventDefault();
      if (savingRecoveryPass) return;

      if (newRecoveryPass.length < 6) {
        triggerHaptic('warning');
        showToast('Tu nueva contraseña debe tener al menos 6 caracteres.', 'warning');
        return;
      }
      if (newRecoveryPass !== confirmRecoveryPass) {
        triggerHaptic('warning');
        showToast('Las contraseñas no coinciden. Escríbelas iguales.', 'warning');
        return;
      }

      setSavingRecoveryPass(true);
      try {
        await updateCloudPassword(newRecoveryPass);
        triggerHaptic('success');
        setPasswordRecoveryOpen(false);
        setNewRecoveryPass('');
        setConfirmRecoveryPass('');
        if (typeof window !== 'undefined' && window.history?.replaceState) {
          window.history.replaceState(null, '', window.location.pathname);
        }
        showToast('¡Contraseña actualizada! Ya puedes usar tu nueva clave.', 'success');
      } catch (err) {
        triggerHaptic('warning');
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('different from the old password')) {
          showToast('Elige una contraseña distinta a la que tenías antes.', 'warning');
        } else if (msg.includes('session') || msg.includes('expired')) {
          showToast('El enlace expiró. Solicita un nuevo correo de recuperación.', 'warning');
        } else {
          showToast(
            err?.message || 'No se pudo actualizar tu contraseña. Intenta solicitando otro enlace.',
            'warning'
          );
        }
      } finally {
        setSavingRecoveryPass(false);
      }
    },
    [savingRecoveryPass, newRecoveryPass, confirmRecoveryPass, showToast]
  );

  /* ------------------------------------------------------------------------
     1. TEMA Y RENDIMIENTO ADAPTATIVO
     ------------------------------------------------------------------------ */
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    html.setAttribute('data-theme', theme);
    html.setAttribute('data-sunlight', 'false');
    html.setAttribute('data-tier', performanceTier);

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'light' ? '#FAF9F5' : '#1E0734');
    }

    try {
      window.localStorage.setItem(APP_RUNTIME_CONFIG.themeStorageKey, theme);
    } catch {
      // continuar
    }
  }, [theme, performanceTier]);

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const lowMem = navigator.deviceMemory && navigator.deviceMemory <= 3;
    const lowCores = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (lowMem || lowCores || prefersReduced) {
      setPerformanceTier('lite');
    }
  }, []);

  /* ------------------------------------------------------------------------
     2. SINCRONIZACIÓN INICIAL SUPABASE + PASSWORD_RECOVERY + REALTIME
     ------------------------------------------------------------------------ */
  const resolveSessionPlayer = useCallback((session, list) => {
    if (!session?.user) return null;
    const authId = session.user.id;
    const email = String(session.user.email || '').trim().toLowerCase();
    return (
      (list || []).find((p) => p.authId && p.authId === authId) ||
      (list || []).find((p) => !p.isTutelado && p.email && p.email.toLowerCase() === email) ||
      null
    );
  }, []);

  useEffect(() => {
    let mounted = true;
    if (!isCloudReady) {
      setCloudSynced(true);
      return undefined;
    }

    (async () => {
      try {
        const [cloudData, session] = await Promise.all([
          fetchAllCloudState(defaultSeeds),
          getCloudSession(),
        ]);

        if (!mounted) return;

        let loadedPlayers = defaultSeeds.players;
        if (cloudData) {
          if (cloudData.players?.length) {
            loadedPlayers = cloudData.players;
            setPlayers(cloudData.players);
          }
          if (cloudData.clubs?.length) setClubs(cloudData.clubs);
          if (cloudData.coaches?.length) setCoaches(cloudData.coaches);
          if (Array.isArray(cloudData.challenges)) setChallenges(cloudData.challenges);
          if (Array.isArray(cloudData.tournaments)) setTournaments(cloudData.tournaments);
          if (cloudData.products?.length) setProducts(cloudData.products);
          if (Array.isArray(cloudData.complaints)) setComplaints(cloudData.complaints);
          if (cloudData.seasonSnapshots?.seasons?.length) {
            setSeasonSnapshots(cloudData.seasonSnapshots);
          }
          if (cloudData.sponsorsConfig) {
            const cleanSp = normalizeSponsorsConfig(cloudData.sponsorsConfig);
            const metricsMap = cloudData.sponsorMetrics && typeof cloudData.sponsorMetrics === 'object'
              ? cloudData.sponsorMetrics
              : null;
            const mergedSp = metricsMap
              ? {
                  ...cleanSp,
                  campaigns: (cleanSp.campaigns || []).map((c) => {
                    const m = metricsMap[c.id];
                    if (!m) return c;
                    return {
                      ...c,
                      impressions: Math.max(Number(c.impressions) || 0, Number(m.impressions) || 0),
                      clicks: Math.max(Number(c.clicks) || 0, Number(m.clicks) || 0),
                    };
                  }),
                }
              : cleanSp;
            setSponsorsConfig(mergedSp);
            writeCachedSponsorsConfig(mergedSp);
          }
        }

        const saved = readSavedLocalSession();
        const matched = resolveSessionPlayer(session, loadedPlayers);

        if (matched) {
          const savedChild =
            saved?.userId && saved.userId !== matched.id
              ? loadedPlayers.find(
                  (p) => p.id === saved.userId && p.isTutelado && p.tutorId === matched.id
                )
              : null;
          const activeProfile = savedChild || matched;
          setCurrentUserId(activeProfile.id);
          setTutorParentId(matched.isTutelado ? matched.tutorId : matched.id);
          setIsAdminSession(Boolean(matched.isAdmin || saved?.isAdmin));
          linkOneSignalUser(matched.id);
        } else if (saved?.userId) {
          const savedPlayer = loadedPlayers.find((p) => p.id === saved.userId);
          if (savedPlayer) {
            setCurrentUserId(savedPlayer.id);
            setTutorParentId(
              savedPlayer.isTutelado ? savedPlayer.tutorId : saved.tutorParentId || savedPlayer.id
            );
            setIsAdminSession(Boolean(savedPlayer.isAdmin || saved.isAdmin));
            linkOneSignalUser(
              savedPlayer.isTutelado && savedPlayer.tutorId ? savedPlayer.tutorId : savedPlayer.id
            );
          } else {
            clearSavedLocalSession();
            setCurrentUserId(null);
            setTutorParentId(null);
            setIsAdminSession(false);
          }
        }
      } catch (err) {
        console.error('[TOTAL TENIS] Error en carga inicial cloud:', err);
      } finally {
        if (mounted) setCloudSynced(true);
      }
    })();

    const unsubscribeAuth = onCloudAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setShowSplash(false);
        setAuthModal({ open: false, mode: 'login' });
        setPasswordRecoveryOpen(true);
      }
      if (event === 'SIGNED_OUT') {
        clearSavedLocalSession();
        setCurrentUserId(null);
        setTutorParentId(null);
        setIsAdminSession(false);
        return;
      }
      if (!session?.user) return;
      const matched = resolveSessionPlayer(session, playersRef.current);
      if (matched) {
        const saved = readSavedLocalSession();
        const savedChild =
          saved?.userId && saved.userId !== matched.id
            ? playersRef.current.find(
                (p) => p.id === saved.userId && p.isTutelado && p.tutorId === matched.id
              )
            : null;
        const activeProfile = savedChild || matched;
        setCurrentUserId(activeProfile.id);
        setTutorParentId(matched.isTutelado ? matched.tutorId : matched.id);
        setIsAdminSession(Boolean(matched.isAdmin || saved?.isAdmin));
        linkOneSignalUser(matched.id);
      }
    });

    const unsubscribeRealtime = subscribeToCloudRealtime({
      onProfileChange: (payload) => {
        if (!mounted) return;
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          if (oldId) setPlayers((prev) => prev.filter((p) => p.id !== oldId));
          return;
        }
        const next = dbToPlayer(payload.new);
        if (!next) return;
        setPlayers((prev) =>
          mergeListById(prev, next, false).sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0))
        );
      },
      onChallengeChange: (payload) => {
        if (!mounted) return;
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          if (oldId) setChallenges((prev) => prev.filter((c) => c.id !== oldId));
          return;
        }
        const next = dbToChallenge(payload.new);
        if (next) setChallenges((prev) => mergeListById(prev, next, true));
      },
      onTournamentChange: (payload) => {
        if (!mounted) return;
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          if (oldId) setTournaments((prev) => prev.filter((t) => t.id !== oldId));
          return;
        }
        const next = dbToTournament(payload.new);
        if (next) setTournaments((prev) => mergeListById(prev, next, true));
      },
      onClubChange: (payload) => {
        if (!mounted) return;
        const next = dbToClub(payload.new);
        if (next) setClubs((prev) => mergeListById(prev, next, false));
      },
      onCoachChange: (payload) => {
        if (!mounted) return;
        const next = dbToCoach(payload.new);
        if (next) setCoaches((prev) => mergeListById(prev, next, false));
      },
      onProductChange: (payload) => {
        if (!mounted) return;
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          if (oldId) setProducts((prev) => prev.filter((p) => p.id !== oldId));
          return;
        }
        const next = dbToProduct(payload.new);
        if (next) {
          setProducts((prev) =>
            mergeListById(prev, next, false).sort((a, b) => (a.sortOrder || 10) - (b.sortOrder || 10))
          );
        }
      },
      onComplaintChange: (payload) => {
        if (!mounted) return;
        if (payload.eventType === 'DELETE') {
          const oldId = payload.old?.id;
          const oldCode = payload.old?.code;
          setComplaints((prev) =>
            prev.filter((c) => c.id !== oldId && (!oldCode || c.code !== oldCode))
          );
          return;
        }
        const next = dbToComplaint(payload.new);
        if (!next) return;
        setComplaints((prev) => {
          const exists = prev.some((c) => (c.code && c.code === next.code) || (c.id && c.id === next.id));
          if (exists) {
            return prev.map((c) =>
              (c.code && c.code === next.code) || (c.id && c.id === next.id) ? { ...c, ...next } : c
            );
          }
          return [next, ...prev];
        });
      },
      onSettingChange: (payload) => {
        if (!mounted || !payload?.new) return;
        if (payload.new.key === 'season_snapshots' && payload.new.value) {
          setSeasonSnapshots(payload.new.value);
        }
        if (payload.new.key === 'sponsors_config') {
          const cleanSp = payload.new.value ? normalizeSponsorsConfig(payload.new.value) : null;
          setSponsorsConfig(cleanSp);
          if (cleanSp) writeCachedSponsorsConfig(cleanSp);
        }
      },
    });

    return () => {
      mounted = false;
      unsubscribeAuth();
      unsubscribeRealtime();
    };
  }, [defaultSeeds, resolveSessionPlayer]);

  useEffect(() => {
    if (!currentUserId) {
      setGemLedger([]);
      return;
    }
    const activeObj = playersRef.current.find((p) => p.id === currentUserId);
    linkOneSignalUser(activeObj?.isTutelado && activeObj.tutorId ? activeObj.tutorId : currentUserId);
    if (activeObj?.isAdmin) setIsAdminSession(true);

    let alive = true;
    fetchPlayerGemLedger(currentUserId)
      .then((rows) => {
        if (alive && Array.isArray(rows)) setGemLedger(rows);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [currentUserId]);

  /* ------------------------------------------------------------------------
     3. CIERRE AUTÓNOMO 00:00 (HORA PERÚ) + RESET AL PISO DE CATEGORÍA (300+)
     ------------------------------------------------------------------------ */
  useEffect(() => {
    if (!cloudSynced || !seasonSnapshots?.autoAdvance) return undefined;

    const checkAndCloseIfMidnightPassed = async () => {
      const curNum = Number(seasonSnapshots.currentSeason) || 1;
      const list = Array.isArray(seasonSnapshots.seasons) ? seasonSnapshots.seasons : [];
      const curObj = list.find((s) => Number(s.number) === curNum);
      if (!curObj || curObj.locked || !curObj.endDate) return;

      const todayPeru = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
      if (todayPeru <= curObj.endDate) return;

      const cycleKey = `${seasonSnapshots.year}-T${curNum}-${curObj.endDate}`;
      if (seasonAutoCloseKeyRef.current === cycleKey) return;
      seasonAutoCloseKeyRef.current = cycleKey;

      await runWithLock(`auto-close-season-${cycleKey}`, async () => {
        const nextSnap = buildAutonomousNextSeasonSnap(seasonSnapshots, playersRef.current);
        setSeasonSnapshots(nextSnap);
        try {
          await saveCloudSetting('season_snapshots', nextSnap);
          const resetList = await applyCategoryFloorResetToPlayers(playersRef.current);
          setPlayers(
            [...resetList].sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0))
          );
        } catch (err) {
          console.error('[TOTAL TENIS] Error en cierre autónomo 00:00:', err);
          seasonAutoCloseKeyRef.current = '';
        }
      });
    };

    checkAndCloseIfMidnightPassed();
    const timer = window.setInterval(checkAndCloseIfMidnightPassed, 60000);
    return () => window.clearInterval(timer);
  }, [cloudSynced, seasonSnapshots]);

  /* ------------------------------------------------------------------------
     3B. PASO 8F · AUTO-EXPIRACIÓN 6H SIN RESULTADO NI ÁRBITRO (SIN PENALIDAD)
     ------------------------------------------------------------------------ */
  useEffect(() => {
    if (!cloudSynced) return undefined;

    const sweepExpiredMatches = () => {
      const nowMs = Date.now();
      const expired = (challengesRef.current || []).filter((c) => {
        if (c.status === 'SCHEDULED' || c.status === 'IN_PLAY') {
          const rpMeta = getRainPauseMeta(c);
          if (rpMeta && !rpMeta.expired) return false;
          if (rpMeta && rpMeta.expired) return true;
          return Engine.isChallengeExpiredWithoutResult(c);
        }
        if (c.status === 'PENDING') {
          const raw = c.scheduledIso || c.scheduledAt;
          const schedMs = raw ? new Date(raw).getTime() : 0;
          return schedMs > 0 && !Number.isNaN(schedMs) && nowMs > schedMs;
        }
        return false;
      });
      if (!expired.length) return;

      setChallenges((prev) =>
        prev.map((c) =>
          expired.some((e) => e.id === c.id)
            ? { ...c, status: 'EXPIRED_NO_RESULT', pendingReschedule: null }
            : c
        )
      );

      if (currentUserId || isAdminSession) {
        expired.forEach((c) => {
          upsertCloudChallenge({
            ...c,
            status: 'EXPIRED_NO_RESULT',
            pendingReschedule: null,
          }).catch(() => {});
        });
      }
    };

    sweepExpiredMatches();
    const id = window.setInterval(sweepExpiredMatches, 300000);
    return () => window.clearInterval(id);
  }, [cloudSynced, currentUserId, isAdminSession]);

  /* ------------------------------------------------------------------------
     4. DERIVADOS DE ESTADO, TUTELA FAMILIAR Y DETECCIÓN MULTIUSUARIO
     ------------------------------------------------------------------------ */
  const currentUser = useMemo(
    () => players.find((p) => p.id === currentUserId) || null,
    [players, currentUserId]
  );

  const activeTutorParent = useMemo(() => {
    const parentId = currentUser?.isTutelado ? currentUser.tutorId : tutorParentId;
    if (!parentId) return null;
    return players.find((p) => p.id === parentId) || null;
  }, [players, currentUser, tutorParentId]);

  // Autoridad real para abrir la Suite Maestra (aunque estés emulando a un jugador)
  const hasAdminAuthority = Boolean(
    isAdminSession || currentUser?.isAdmin || activeTutorParent?.isAdmin
  );
  // Permisos en cancha/vistas: si estás emulando a un jugador en Sandbox, ves la app 100% como él (sin atajos admin)
  const effectiveIsAdmin = Boolean(hasAdminAuthority && !sandboxEmulating);

  const activePlayers = useMemo(() => players.filter((p) => !p.isPaused), [players]);
  const activeClubs = useMemo(() => clubs.filter((c) => c.active !== false), [clubs]);
  const inspectedPlayer = useMemo(
    () => players.find((p) => p.id === inspectPlayerId) || null,
    [players, inspectPlayerId]
  );

  const liveMatchesCount = useMemo(
    () =>
      challenges.filter(
        (c) => c.status === 'IN_PLAY' && !Engine.isChallengeExpiredWithoutResult(c)
      ).length,
    [challenges]
  );

  const incomingPendingChallenges = useMemo(() => {
    if (!currentUser?.id) return [];
    const nowMs = Date.now();
    return challenges.filter((c) => {
      if (c.status !== 'PENDING' || c.playerBId !== currentUser.id) return false;
      const raw = c.scheduledIso || c.scheduledAt;
      const schedMs = raw ? new Date(raw).getTime() : 0;
      return !(schedMs > 0 && !Number.isNaN(schedMs) && nowMs > schedMs);
    });
  }, [challenges, currentUser?.id]);

  // Paso 8F: soporta tanto confirmación rival clásica como DOBLE confirmación cuando cerró un Árbitro
  const pendingScoreConfirmations = useMemo(() => {
    if (!currentUser?.id) return [];
    return challenges.filter((c) => {
      if (c.status !== 'SCORE_PROPOSED') return false;
      const isA = c.playerAId === currentUser.id;
      const isB = c.playerBId === currentUser.id;
      if (!isA && !isB) return false;

      const meta = c.liveScore?._meta || {};
      if (meta.judgeSubmitted) {
        const conf = meta.confirmations || { a: false, b: false };
        if ((isA && !conf.a) || (isB && !conf.b)) return true;
        return isScoreReadyForAutoConfirm(c);
      }

      if (c.proposedBy !== currentUser.id) return true;
      return isScoreReadyForAutoConfirm(c);
    });
  }, [challenges, currentUser?.id]);

  const popupChallenge = useMemo(() => {
    if (showSplash || authModal.open || passwordRecoveryOpen || !currentUser?.id) return null;
    return incomingPendingChallenges.find((c) => !dismissedIncomingIds.includes(c.id)) || null;
  }, [
    showSplash,
    authModal.open,
    passwordRecoveryOpen,
    currentUser?.id,
    incomingPendingChallenges,
    dismissedIncomingIds,
  ]);

  const scoreConfirmChallenge = useMemo(() => {
    if (showSplash || authModal.open || passwordRecoveryOpen || popupChallenge || !currentUser?.id) {
      return null;
    }
    return pendingScoreConfirmations.find((c) => !dismissedScoreIds.includes(c.id)) || null;
  }, [
    showSplash,
    authModal.open,
    passwordRecoveryOpen,
    popupChallenge,
    currentUser?.id,
    pendingScoreConfirmations,
    dismissedScoreIds,
  ]);

  const activeTournamentsCount = useMemo(
    () =>
      tournaments.filter(
        (t) => !isPrivateTournament(t) && (t.status === 'OPEN' || t.status === 'IN_PLAY')
      ).length,
    [tournaments]
  );

  const unreadNoticesCount = useMemo(() => {
    const unreadCustom = notices.filter((n) => !n.read).length;
    return incomingPendingChallenges.length + pendingScoreConfirmations.length + unreadCustom;
  }, [incomingPendingChallenges.length, pendingScoreConfirmations.length, notices]);

  const scrollMainToTop = useCallback(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const focusMyPositionInRanking = useCallback((newRank) => {
    const scrollToTarget = () => {
      if (typeof document === 'undefined') return;
      if (newRank && newRank <= 3) {
        const top3 = document.querySelector('.tt-top3-stack-wrap');
        if (top3 && typeof top3.scrollIntoView === 'function') {
          top3.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
      }
      const myRow = document.getElementById('tt-my-ranking-row');
      if (myRow && typeof myRow.scrollIntoView === 'function') {
        myRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    window.setTimeout(scrollToTarget, 180);
  }, []);


  const handleCompleteRankReveal = useCallback(
    (challengeId) => {
      if (challengeId && currentUserId) {
        markRankRevealSeen(currentUserId, challengeId);
      }
      if (!challengeId || activeRevealChallengeIdRef.current === challengeId) {
        activeRevealChallengeIdRef.current = null;
      }
      setPendingRankReveal((prev) =>
        !challengeId || !prev || prev.challengeId === challengeId ? null : prev
      );
    },
    [currentUserId]
  );

  /* Detector personal de cambios en tu Ranking Oficial:
     - SOLO escucha tus propios partidos competitivos (mode !== 'Amistoso').
     - Si tu rival confirmó mientras estabas dentro de la app (Realtime) o mientras
       estabas desconectado (al volver a abrir la app), te lleva directo al Ranking
       una sola vez para mostrarte tu ascenso/descenso 3D. */
  useEffect(() => {
    if (
      !cloudSynced ||
      showSplash ||
      !currentUserId ||
      pendingRankReveal ||
      authModal.open ||
      passwordRecoveryOpen ||
      adminModalOpen ||
      partnerModalOpen ||
      disputeModalTarget ||
      popupChallenge ||
      scoreConfirmChallenge ||
      tutorialOpen ||
      supportModalOpen ||
      rafflesModalOpen
    ) {
      return;
    }

    const seenIds = readSeenRankReveals(currentUserId);
    const maxAgeMs = 14 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();

    const candidate = [...(challenges || [])]
      .filter((c) => {
        if (c.status !== 'FINISHED' || c.mode === 'Amistoso') return false;
        if (c.playerAId !== currentUserId && c.playerBId !== currentUserId) return false;
        const rev = c.liveScore?._meta?.rankReveal;
        if (!rev || !rev.players?.[currentUserId]) return false;
        if (seenIds.includes(c.id) || activeRevealChallengeIdRef.current === c.id) return false;
        const finMs = new Date(c.finishedAt || rev.finishedAt || 0).getTime();
        if (!finMs || Number.isNaN(finMs) || nowMs - finMs > maxAgeMs) return false;
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.finishedAt || b.liveScore?._meta?.rankReveal?.finishedAt || 0).getTime() -
          new Date(a.finishedAt || a.liveScore?._meta?.rankReveal?.finishedAt || 0).getTime()
      )[0];

    if (!candidate) return;

    const rev = candidate.liveScore._meta.rankReveal;
    activeRevealChallengeIdRef.current = candidate.id;
    setPendingRankReveal({
      ...rev,
      challengeId: candidate.id,
      focusPlayerId: currentUserId,
    });
    setActiveTab('ranking');
  }, [
    cloudSynced,
    showSplash,
    currentUserId,
    challenges,
    pendingRankReveal,
    authModal.open,
    passwordRecoveryOpen,
    adminModalOpen,
    partnerModalOpen,
    disputeModalTarget,
    popupChallenge,
    scoreConfirmChallenge,
    tutorialOpen,
  ]);

  const handleSelectTab = useCallback(
    (tabId) => {
      if (tabId === 'torneos') setTorneosInitialSubTab('gira');
      setActiveTab(tabId);
      scrollMainToTop();
    },
    [scrollMainToTop]
  );

  const handleOpenTournamentsAt = useCallback(
    (subTab = 'gira') => {
      setTorneosInitialSubTab(subTab);
      setActiveTab('torneos');
      scrollMainToTop();
    },
    [scrollMainToTop]
  );

  const handleConsumeQuickChallenge = useCallback(() => {
    setQuickChallengeRival(null);
    setPendingRankReveal(null);
    activeRevealChallengeIdRef.current = null;
  }, []);

  const handleFinishSplash = useCallback(() => {
    setShowSplash(false);
    try {
      window.localStorage.setItem(APP_RUNTIME_CONFIG.firstVisitKey, '1');
    } catch {
      // continuar
    }
  }, []);

  /* ------------------------------------------------------------------------
     5. GESTIÓN FAMILIAR (-18), EMANCIPACIÓN (+18) Y RESET AL PISO ADMIN
     ------------------------------------------------------------------------ */
  const handleCreateTutelado = useCallback(
    async (tutorPlayer, childData) => {
      if (!requireAuth('registrar un menor tutelado')) return null;
      const created = await createTuteladoProfile(tutorPlayer, childData);
      if (created?.id) {
        setPlayers((prev) =>
          mergeListById(prev, created, false).sort(
            (a, b) => (Number(b.points) || 0) - (Number(a.points) || 0)
          )
        );
      }
      return created;
    },
    [requireAuth]
  );

  const handleSwitchActiveProfile = useCallback(
    (targetProfileId) => {
      if (!requireAuth('cambiar de perfil')) return;
      if (!targetProfileId) return;
      const target = playersRef.current.find((p) => p.id === targetProfileId);
      if (!target) return;

      const rootParentId =
        tutorParentId || (currentUser?.isTutelado ? currentUser.tutorId : currentUser?.id);

      const allowed =
        target.id === rootParentId ||
        (target.isTutelado && target.tutorId === rootParentId) ||
        hasAdminAuthority;

      if (!allowed) {
        showToast('No tienes permisos para cambiar a esa cuenta.', 'warning');
        return;
      }

      if (!currentUser?.isTutelado && currentUser?.id) {
        setTutorParentId(currentUser.id);
      }
      setCurrentUserId(target.id);
      setDismissedIncomingIds([]);
      setDismissedScoreIds([]);
      triggerHaptic('medium');
      showToast(
        target.isTutelado
          ? `Gestionando subcuenta juvenil de ${target.name}.`
          : `Volviste a tu cuenta titular (${target.name.split(' ')[0]}).`,
        'info'
      );
    },
    [requireAuth, currentUser, tutorParentId, effectiveIsAdmin, showToast]
  );

  const handleStartEmancipation = useCallback(
    async (minorId) => {
      if (!requireAuth('emancipar una cuenta juvenil')) return null;
      const updated = await startMinorEmancipation(minorId);
      if (updated?.id) {
        setPlayers((prev) =>
          prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
        );
      }
      return updated;
    },
    [requireAuth]
  );

  const handleAdminResetFloorPoints = useCallback(async () => {
    const resetList = await applyCategoryFloorResetToPlayers(playersRef.current);
    setPlayers([...resetList].sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0)));
    return resetList;
  }, []);

  /* ------------------------------------------------------------------------
     6. ACCIONES CONECTADAS A SUPABASE + STORAGE + GEMAS 6-0, 6-0 + PASO 8F
     ------------------------------------------------------------------------ */
  const appendGemLedger = useCallback(
    async (entry, targetPlayerId = currentUserId) => {
      const localEntry = {
        id: `lg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        date: entry.date || formatPeruDate(new Date(), false) || 'Hoy',
        ...entry,
      };
      if (!targetPlayerId || targetPlayerId === currentUserId) {
        setGemLedger((prev) => [localEntry, ...prev]);
      }
      if (targetPlayerId) {
        try {
          await insertGemLedgerEntry({
            playerId: targetPlayerId,
            type: entry.type || 'credit',
            amount: Number(entry.amount) || 0,
            title: entry.title || 'Movimiento de Gemas',
            detail: entry.detail || '',
          });
        } catch {
          // no bloquear UI
        }
      }
    },
    [currentUserId]
  );

  const handleUpdatePlayer = useCallback(
    async (playerId, patch) => {
      if (!requireAuth('editar el perfil')) return;
      if (!playerId || !patch) return;
      const finalPatch = { ...patch };

      if (finalPatch.whatsapp !== undefined) {
        finalPatch.whatsapp = normalizePeruPhone(finalPatch.whatsapp);
      }

      if (
        finalPatch.avatar &&
        (String(finalPatch.avatar).startsWith('data:image/') || finalPatch.avatar instanceof Blob)
      ) {
        try {
          const uploadedUrl = await uploadCompressedMedia(finalPatch.avatar, 'avatars', playerId);
          if (uploadedUrl) {
            finalPatch.avatar = uploadedUrl;
            finalPatch.fullBodyPhoto = uploadedUrl;
          }
        } catch (err) {
          console.error('[TOTAL TENIS] Error subiendo foto a media:', err);
          showToast('No se pudo subir la foto a la nube. Intenta con otra imagen.', 'warning');
          return;
        }
      }

      const existing = playersRef.current.find((p) => p.id === playerId);
      const merged = existing ? { ...existing, ...finalPatch } : { id: playerId, ...finalPatch };

      setPlayers((prev) => prev.map((p) => (p.id === playerId ? merged : p)));

      try {
        await upsertCloudPlayer(merged);
      } catch (err) {
        console.error('[TOTAL TENIS] Error guardando perfil:', err);
        showToast('No se pudieron guardar los cambios en la nube.', 'warning');
      }
    },
    [requireAuth, showToast]
  );

  const handleCreateChallenge = useCallback(
    async (newChallenge) => {
      if (!requireAuth('lanzar un desafío')) return;
      if (!newChallenge?.id) return;
      const res = await runWithLock(`create-challenge-${newChallenge.id}`, async () => {
        setChallenges((prev) => mergeListById(prev, newChallenge, true));
        await upsertCloudChallenge(newChallenge);

        const challenger = playersRef.current.find((p) => p.id === newChallenge.playerAId);
        if (newChallenge.playerBId) {
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([newChallenge.playerBId], playersRef.current),
            title: '¡Nuevo desafío en TOTAL TENIS!',
            message: `${challenger?.name || 'Un jugador'} te retó en ${
              newChallenge.clubName || 'cancha'
            } (${newChallenge.dateLabel || ''} ${newChallenge.timeLabel || ''}).`,
            path: '/',
          });
        }
        requestPushPermission();
      });

      if (res.locked) return;
    },
    [requireAuth]
  );

  const handleUpdateChallenge = useCallback(
    async (challengeId, patch, options = {}) => {
      if (!requireAuth('modificar un encuentro')) return;
      if (!challengeId || !patch) return;
      const current = challengesRef.current.find((c) => c.id === challengeId);
      if (!current) return;

      const isParticipant =
        currentUser?.id &&
        (current.playerAId === currentUser.id || current.playerBId === currentUser.id);
      const isJudge = Boolean(currentUser?.id && current.judgeId === currentUser.id);
      const canActAsAdmin = Boolean(effectiveIsAdmin || (options?.forceAdmin && hasAdminAuthority));

      if (!isParticipant && !isJudge && !canActAsAdmin) {
        showToast('Solo los contendientes o el Árbitro designado pueden modificar este encuentro.', 'warning');
        return;
      }

      const updated = { ...current, ...patch };
      const isFastLiveScoreTap = Boolean(
        patch.liveScore &&
          !patch.judgeId &&
          !patch.pendingReschedule &&
          !patch.clubId &&
          !patch.scheduledIso &&
          !patch.liveScore?._meta?.rainRequest &&
          !patch.liveScore?._meta?.resumedFromRainAt &&
          patch.status !== 'DECLINED' &&
          patch.status !== 'SCHEDULED' &&
          patch.status !== 'FINISHED' &&
          patch.status !== 'DISPUTED'
      );

      // Actualización optimista inmediata para Modo Árbitro (cero toques perdidos en ráfaga)
      if (isFastLiveScoreTap) {
        challengesRef.current = challengesRef.current.map((c) =>
          c.id === challengeId ? updated : c
        );
        setChallenges(challengesRef.current);

        const prevTimer = liveScoreSyncTimersRef.current.get(challengeId);
        if (prevTimer) window.clearTimeout(prevTimer);
        const timerId = window.setTimeout(() => {
          liveScoreSyncTimersRef.current.delete(challengeId);
          const latest = challengesRef.current.find((c) => c.id === challengeId) || updated;
          upsertCloudChallenge(latest).catch((err) => {
            console.error('[TOTAL TENIS] Error sincronizando marcador en vivo:', err);
          });
        }, 260);
        liveScoreSyncTimersRef.current.set(challengeId, timerId);
        return;
      }

      await runWithLock(`update-challenge-${challengeId}`, async () => {
        challengesRef.current = challengesRef.current.map((c) =>
          c.id === challengeId ? updated : c
        );
        setChallenges(challengesRef.current);
        try {
          await upsertCloudChallenge(updated);
        } catch (err) {
          console.error('[TOTAL TENIS] Error actualizando reto:', err);
          showToast('Error sincronizando el reto. Intenta de nuevo.', 'warning');
          return;
        }

        if (patch.status === 'SCHEDULED' && current.status !== 'SCHEDULED') {
          const acceptor = playersRef.current.find((p) => p.id === current.playerBId);
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([current.playerAId], playersRef.current),
            title: '¡Desafío aceptado!',
            message: `${acceptor?.name || 'Tu rival'} aceptó el partido en ${current.clubName}.`,
            path: '/',
          });
        } else if (patch.status === 'DECLINED' && current.status !== 'DECLINED') {
          const targetId =
            currentUser?.id === current.playerAId ? current.playerBId : current.playerAId;
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([targetId], playersRef.current),
            title: 'Desafío cancelado',
            message: `El reto programado en ${current.clubName} fue cancelado.`,
            path: '/',
          });
        } else if (patch.judgeId && patch.judgeId !== current.judgeId) {
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([patch.judgeId], playersRef.current),
            title: 'Te designaron como Árbitro',
            message: `Tienes acceso exclusivo al Modo Árbitro en vivo en ${current.clubName}.`,
            path: '/',
          });
        } else if (patch.pendingReschedule?.newIso) {
          const otherId =
            currentUser?.id === current.playerAId ? current.playerBId : current.playerAId;
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([otherId], playersRef.current),
            title: 'Propuesta de cambio de hora',
            message: `${currentUser?.name || 'Tu rival'} propuso mover el partido a ${patch.pendingReschedule.dateLabel} · ${patch.pendingReschedule.timeLabel}.`,
            path: '/',
          });
        }
      });
    },
    [requireAuth, challenges, currentUser, effectiveIsAdmin, hasAdminAuthority, showToast]
  );

  const applyOfficialMatchResult = useCallback(
    async ({
      challenge,
      winnerSide,
      summary,
      deltaA,
      deltaB,
      newPointsA,
      newPointsB,
      liveScore,
      isWalkover = false,
      autoJumpToRanking = true,
    }) => {
      if (!challenge?.id) return;

      const lockRes = await runWithLock(`apply-result-${challenge.id}`, async () => {
        setBusyActionId(challenge.id);

        const preOrderedList = sortPlayersForOfficialRanking(playersRef.current);
        const preRankMap = snapshotPreMatchRankMap(playersRef.current);

        const winnerId = winnerSide === 'A' ? challenge.playerAId : challenge.playerBId;
        const effectiveScore = liveScore || challenge.liveScore || {};
        // Exclusivamente partidos competitivos/oficiales por puntos (Amistoso nunca mueve ni dispara ranking)
        const isOfficial = challenge.mode !== 'Amistoso';
        const finishedAtIso = new Date().toISOString();

        const finishedChallenge = {
          ...challenge,
          status: 'FINISHED',
          pendingReschedule: null,
          liveScore: effectiveScore,
          winnerId,
          scoreSummary: summary || challenge.scoreSummary || '',
          eloDeltaA: Number(deltaA) || 0,
          eloDeltaB: Number(deltaB) || 0,
          finishedAt: finishedAtIso,
        };

        const playerA = playersRef.current.find((p) => p.id === challenge.playerAId);
        const playerB = playersRef.current.find((p) => p.id === challenge.playerBId);

        const getCatRankIndex = (pts) => {
          const cat = PlayersData.getCategoryByPoints(pts);
          return (PlayersData.CATEGORIES_SCALE || []).findIndex((c) => c.id === cat?.id);
        };

        const buildUpdatedPlayer = (p, opponent, isA) => {
          if (!p) return null;
          const won = p.id === winnerId;
          const computedPoints = isA
            ? Number.isFinite(Number(newPointsA))
              ? Number(newPointsA)
              : Math.max(0, (Number(p.points) || 1200) + (Number(deltaA) || 0))
            : Number.isFinite(Number(newPointsB))
              ? Number(newPointsB)
              : Math.max(0, (Number(p.points) || 1200) + (Number(deltaB) || 0));

          const nextStreak = won ? (Number(p.streak) || 0) + 1 : 0;
          const nextCalib = Math.min(
            Engine.ELO_CONFIG?.CALIBRATION_MATCHES || 5,
            (Number(p.calibrationPlayed) || 0) + 1
          );

          const ledgerItems = [];
          let totalAwardedGems = 0;

          if (isOfficial && won) {
            const matchGems = calculateMatchVictoryGems(
              effectiveScore,
              Boolean(p.isVip),
              Boolean(isWalkover)
            );
            if (matchGems.awarded > 0) {
              totalAwardedGems += matchGems.awarded;
              ledgerItems.push({
                type: 'credit',
                amount: matchGems.awarded,
                title: matchGems.isDoubleBagel
                  ? 'Victoria perfecta 6-0, 6-0'
                  : 'Victoria oficial en cancha',
                detail: `${matchGems.tierLabel} · ${finishedChallenge.scoreSummary}`,
              });
            }

            if (!isWalkover && opponent) {
              const myCatIdx = getCatRankIndex(p.points);
              const oppCatIdx = getCatRankIndex(opponent.points);
              if (myCatIdx >= 0 && oppCatIdx > myCatIdx) {
                const giantBonus = p.isVip ? 25 : 10;
                totalAwardedGems += giantBonus;
                ledgerItems.push({
                  type: 'credit',
                  amount: giantBonus,
                  title: 'Bono Mata Gigantes',
                  detail: `Victoria ante categoría superior (${finishedChallenge.scoreSummary})`,
                });
              }
            }

            if (!isWalkover && nextStreak >= 3) {
              const streakBonus = p.isVip ? 13 : 5;
              totalAwardedGems += streakBonus;
              ledgerItems.push({
                type: 'credit',
                amount: streakBonus,
                title: `Bono por racha (${nextStreak} seguidas)`,
                detail: `Marcador ${finishedChallenge.scoreSummary}`,
              });
            }
          }

          const weeklyCapRes =
            totalAwardedGems > 0
              ? applyWeeklyGemsCap(
                  totalAwardedGems,
                  p.id,
                  challengesRef.current.filter((c) => c.id !== challenge.id),
                  Boolean(p.isVip)
                )
              : {
                  awarded: 0,
                  capped: false,
                  usedAfter: 0,
                  cap: p.isVip ? 65 : 25,
                };

          const finalAwardedGems = weeklyCapRes.awarded;
          let finalLedgerItems = ledgerItems;
          if (weeklyCapRes.capped) {
            finalLedgerItems =
              finalAwardedGems > 0
                ? [
                    {
                      type: 'credit',
                      amount: finalAwardedGems,
                      title: 'Victoria oficial (Tope semanal alcanzado)',
                      detail: `Acreditadas +${finalAwardedGems} 💎 hasta el tope semanal de ${weeklyCapRes.cap} 💎 (${finishedChallenge.scoreSummary})`,
                    },
                  ]
                : [];
          }

          return {
            updated: {
              ...p,
              points: computedPoints,
              wins: (Number(p.wins) || 0) + (won ? 1 : 0),
              losses: (Number(p.losses) || 0) + (won ? 0 : 1),
              streak: nextStreak,
              calibrationPlayed: nextCalib,
              rankTrend: won ? Math.max(1, (Number(p.rankTrend) || 0) + 1) : -1,
              gems: (Number(p.gems) || 0) + finalAwardedGems,
              weeklyGemsEarned: weeklyCapRes.usedAfter,
            },
            totalAwardedGems: finalAwardedGems,
            weeklyCapped: weeklyCapRes.capped,
            weeklyCapLimit: weeklyCapRes.cap,
            ledgerItems: finalLedgerItems,
          };
        };

        const resA = buildUpdatedPlayer(playerA, playerB, true);
        const resB = buildUpdatedPlayer(playerB, playerA, false);

        const nextPlayersList = playersRef.current
          .map((p) => {
            if (resA && p.id === resA.updated.id) return resA.updated;
            if (resB && p.id === resB.updated.id) return resB.updated;
            return p;
          })
          .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0));

        const postOrderedList = sortPlayersForOfficialRanking(nextPlayersList);
        const postRankMap = {};
        postOrderedList.forEach((p, idx) => {
          postRankMap[p.id] = idx + 1;
        });

        const rankRevealMeta = isOfficial
          ? {
              challengeId: challenge.id,
              finishedAt: finishedAtIso,
              scoreSummary: finishedChallenge.scoreSummary,
              winnerId,
              preOrderIds: preOrderedList.map((p) => p.id),
              players: {
                ...(challenge.playerAId
                  ? {
                      [challenge.playerAId]: {
                        oldRank: preRankMap[challenge.playerAId] || null,
                        newRank: postRankMap[challenge.playerAId] || null,
                        oldPoints: Number(playerA?.points) || 0,
                        newPoints: Number(resA?.updated?.points ?? playerA?.points) || 0,
                        pointsDelta: Number(deltaA) || 0,
                        gemsAwarded: Number(resA?.totalAwardedGems) || 0,
                        won: challenge.playerAId === winnerId,
                      },
                    }
                  : {}),
                ...(challenge.playerBId
                  ? {
                      [challenge.playerBId]: {
                        oldRank: preRankMap[challenge.playerBId] || null,
                        newRank: postRankMap[challenge.playerBId] || null,
                        oldPoints: Number(playerB?.points) || 0,
                        newPoints: Number(resB?.updated?.points ?? playerB?.points) || 0,
                        pointsDelta: Number(deltaB) || 0,
                        gemsAwarded: Number(resB?.totalAwardedGems) || 0,
                        won: challenge.playerBId === winnerId,
                      },
                    }
                  : {}),
              },
            }
          : null;

        const challengeToPersist = rankRevealMeta
          ? {
              ...finishedChallenge,
              liveScore: {
                ...(finishedChallenge.liveScore || {}),
                _meta: {
                  ...(finishedChallenge.liveScore?._meta || {}),
                  gemsAwardedByPlayer: {
                    ...(resA ? { [resA.updated.id]: resA.totalAwardedGems } : {}),
                    ...(resB ? { [resB.updated.id]: resB.totalAwardedGems } : {}),
                  },
                  rankReveal: rankRevealMeta,
                },
              },
            }
          : finishedChallenge;

        setChallenges((prev) =>
          prev.map((c) => (c.id === challenge.id ? challengeToPersist : c))
        );
        setPlayers(nextPlayersList);

        await Promise.all([
          upsertCloudChallenge(challengeToPersist),
          resA ? upsertCloudPlayer(resA.updated) : Promise.resolve(),
          resB ? upsertCloudPlayer(resB.updated) : Promise.resolve(),
        ]);

        if (resA?.ledgerItems?.length) {
          for (const entry of resA.ledgerItems) {
            await appendGemLedger(entry, resA.updated.id);
          }
        }
        if (resB?.ledgerItems?.length) {
          for (const entry of resB.ledgerItems) {
            await appendGemLedger(entry, resB.updated.id);
          }
        }

        const winnerGems =
          resA && resA.updated.id === winnerId
            ? resA.totalAwardedGems
            : resB && resB.updated.id === winnerId
              ? resB.totalAwardedGems
              : 0;

        sendPushNotification({
          targetPlayerIds: resolvePushRecipients(
            [challenge.playerAId, challenge.playerBId],
            playersRef.current
          ),
          title: 'Marcador oficial confirmado',
          message: `Resultado final ${finishedChallenge.scoreSummary}${
            winnerGems > 0 ? ` (+${winnerGems} 💎 para el ganador)` : ''
          }. Tu ranking ya se actualizó.`,
          path: '/',
        });

        setDismissedScoreIds((prev) => prev.filter((id) => id !== challenge.id));
        setBusyActionId(null);

        if (
          autoJumpToRanking &&
          isOfficial &&
          rankRevealMeta &&
          (effectiveIsAdmin ||
            (currentUserId &&
              (challenge.playerAId === currentUserId || challenge.playerBId === currentUserId)))
        ) {
          const isCurrentParticipant = Boolean(
            currentUserId &&
              (challenge.playerAId === currentUserId || challenge.playerBId === currentUserId)
          );
          const focusPlayerId = isCurrentParticipant ? currentUserId : winnerId;
          activeRevealChallengeIdRef.current = challenge.id;

          window.setTimeout(() => {
            setPendingRankReveal({
              ...rankRevealMeta,
              focusPlayerId,
            });
            setActiveTab('ranking');
          }, 240);
        }
      });

      if (lockRes.locked) {
        showToast('Ya estamos procesando este marcador, espera un segundo...', 'info');
      }
    },
    [appendGemLedger, currentUserId, effectiveIsAdmin, focusMyPositionInRanking, showToast]
  );

  // Paso 8F: soporta cierre por Árbitro (pasa a EN REVISIÓN para ambos jugadores)
  const handleFinalizeMatch = useCallback(
    async ({ challenge, eloResult, liveScore, isWalkover = false, submittedByJudge = false }) => {
      if (!requireAuth('registrar resultados')) return;
      if (!challenge || !eloResult?.ok) return;
      const pendingScoreTimer = liveScoreSyncTimersRef.current.get(challenge.id);
      if (pendingScoreTimer) {
        window.clearTimeout(pendingScoreTimer);
        liveScoreSyncTimersRef.current.delete(challenge.id);
      }

      const isParticipant =
        currentUser?.id &&
        (challenge.playerAId === currentUser.id || challenge.playerBId === currentUser.id);
      const isJudge = Boolean(currentUser?.id && challenge.judgeId === currentUser.id);

      if (!isParticipant && !isJudge && !effectiveIsAdmin) {
        showToast('Solo los contendientes, el Árbitro o el Comité pueden cargar resultados.', 'warning');
        return;
      }

      const preMatchLock = getPreMatchUploadLock(challenge, effectiveIsAdmin);
      if (preMatchLock.locked && !submittedByJudge) {
        triggerHaptic('warning');
        showToast(preMatchLock.reason, 'warning');
        return;
      }

      const canFinalizeImmediately =
        !submittedByJudge &&
        (effectiveIsAdmin ||
          (challenge.status === 'SCORE_PROPOSED' &&
            !challenge.liveScore?._meta?.judgeSubmitted &&
            challenge.proposedBy &&
            challenge.proposedBy !== currentUser?.id));

      if (canFinalizeImmediately) {
        await applyOfficialMatchResult({
          challenge,
          winnerSide: eloResult.winnerSide,
          summary: eloResult.summary,
          deltaA: eloResult.deltaA,
          deltaB: eloResult.deltaB,
          newPointsA: eloResult.newPointsA,
          newPointsB: eloResult.newPointsB,
          liveScore,
          isWalkover: Boolean(isWalkover),
          autoJumpToRanking: true,
        });
        return;
      }

      await runWithLock(`propose-score-${challenge.id}`, async () => {
        const winnerId = eloResult.winnerSide === 'A' ? challenge.playerAId : challenge.playerBId;
        const isJudgeFlow = Boolean(submittedByJudge || (isJudge && !isParticipant));
        const proposedChallenge = {
          ...challenge,
          status: 'SCORE_PROPOSED',
          proposedBy: currentUser?.id || '',
          judgeSubmitted: isJudgeFlow,
          confirmations: isJudgeFlow
            ? { a: false, b: false }
            : {
                a: currentUser?.id === challenge.playerAId,
                b: currentUser?.id === challenge.playerBId,
              },
          winnerId,
          scoreSummary: eloResult.summary,
          eloDeltaA: eloResult.deltaA,
          eloDeltaB: eloResult.deltaB,
          liveScore: {
            ...(liveScore || challenge.liveScore || {}),
            _meta: {
              ...(challenge.liveScore?._meta || {}),
              proposedAt: new Date().toISOString(),
              proposedBy: currentUser?.id || '',
              judgeSubmitted: isJudgeFlow,
              confirmations: isJudgeFlow
                ? { a: false, b: false }
                : {
                    a: currentUser?.id === challenge.playerAId,
                    b: currentUser?.id === challenge.playerBId,
                  },
              winnerSide: eloResult.winnerSide,
              newPointsA: eloResult.newPointsA,
              newPointsB: eloResult.newPointsB,
              isWalkover: Boolean(isWalkover),
            },
          },
        };

        setChallenges((prev) =>
          prev.map((c) => (c.id === challenge.id ? proposedChallenge : c))
        );
        await upsertCloudChallenge(proposedChallenge);

        if (isJudgeFlow) {
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients(
              [challenge.playerAId, challenge.playerBId],
              playersRef.current
            ),
            title: 'Marcador en revisión (Árbitro)',
            message: `El Árbitro cerró el partido con ${eloResult.summary}. Ambos jugadores deben confirmar o impugnar.`,
            path: '/',
          });
          showToast(
            'Marcador enviado a EN REVISIÓN. Ambos jugadores recibirán el aviso para confirmar.',
            'success'
          );
        } else {
          const rivalId =
            currentUser?.id === challenge.playerAId ? challenge.playerBId : challenge.playerAId;
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([rivalId], playersRef.current),
            title: 'Confirma tu marcador en TOTAL TENIS',
            message: `${currentUser?.name || 'Tu rival'} registró ${eloResult.summary}. Ábrelo para confirmar o impugnar.`,
            path: '/',
          });
          showToast(
            'Marcador enviado a tu rival. Cuando lo confirme (o tras 24h) se actualizarán puntos y Gemas.',
            'success'
          );
        }
      });
    },
    [requireAuth, currentUser, effectiveIsAdmin, applyOfficialMatchResult, showToast]
  );

  // Paso 8F: si cerró un Árbitro, exige confirmación de AMBOS jugadores antes de mover puntos
  const handleConfirmProposedScore = useCallback(
    async (ch) => {
      if (!requireAuth('confirmar un marcador')) return;
      if (!ch || ch.status !== 'SCORE_PROPOSED') return;
      const meta = ch.liveScore?._meta || {};
      const winnerSide = meta.winnerSide || (ch.winnerId === ch.playerAId ? 'A' : 'B');

      if (meta.judgeSubmitted && !effectiveIsAdmin && !isScoreReadyForAutoConfirm(ch)) {
        const isA = currentUser?.id === ch.playerAId;
        const isB = currentUser?.id === ch.playerBId;
        const prevConf = meta.confirmations || { a: false, b: false };
        const nextConf = {
          a: prevConf.a || isA,
          b: prevConf.b || isB,
        };

        if (!(nextConf.a && nextConf.b)) {
          await runWithLock(`partial-confirm-${ch.id}`, async () => {
            const updated = {
              ...ch,
              confirmations: nextConf,
              liveScore: {
                ...(ch.liveScore || {}),
                _meta: {
                  ...meta,
                  confirmations: nextConf,
                },
              },
            };
            setChallenges((prev) => prev.map((c) => (c.id === ch.id ? updated : c)));
            await upsertCloudChallenge(updated);
            const otherId = isA ? ch.playerBId : ch.playerAId;
            sendPushNotification({
              targetPlayerIds: resolvePushRecipients([otherId], playersRef.current),
              title: 'Falta tu confirmación de marcador',
              message: `${currentUser?.name || 'Tu rival'} ya confirmó el ${ch.scoreSummary} cerrado por el Árbitro.`,
              path: '/',
            });
            triggerHaptic('success');
            showToast(
              'Tu confirmación quedó registrada. Esperando confirmación de tu rival para cerrar puntos.',
              'success'
            );
          });
          return;
        }
      }

      await applyOfficialMatchResult({
        challenge: ch,
        winnerSide,
        summary: ch.scoreSummary,
        deltaA: ch.eloDeltaA,
        deltaB: ch.eloDeltaB,
        newPointsA: meta.newPointsA,
        newPointsB: meta.newPointsB,
        liveScore: ch.liveScore,
        isWalkover: Boolean(meta.isWalkover),
        autoJumpToRanking: true,
      });
      triggerHaptic('success');
    },
    [requireAuth, effectiveIsAdmin, currentUser, applyOfficialMatchResult, showToast]
  );

  // Bloque 3 · Auto-cierre real a las 24 h (Silencio Positivo para SCORE_PROPOSED)
  useEffect(() => {
    if (!cloudSynced || (!currentUserId && !isAdminSession)) return undefined;

    const sweepAutoClose24h = async () => {
      const readyList = (challengesRef.current || []).filter((c) => {
        if (!isChallengeReadyForAutoClose24h(c)) return false;
        if (isAdminSession) return true;
        return c.playerAId === currentUserId || c.playerBId === currentUserId;
      });
      if (!readyList.length) return;

      for (const ch of readyList) {
        const meta = ch.liveScore?._meta || {};
        const winnerSide = meta.winnerSide || (ch.winnerId === ch.playerAId ? 'A' : 'B');
        await applyOfficialMatchResult({
          challenge: ch,
          winnerSide,
          summary: ch.scoreSummary,
          deltaA: ch.eloDeltaA,
          deltaB: ch.eloDeltaB,
          newPointsA: meta.newPointsA,
          newPointsB: meta.newPointsB,
          liveScore: {
            ...(ch.liveScore || {}),
            _meta: {
              ...meta,
              autoConfirmed24hAt: new Date().toISOString(),
            },
          },
          isWalkover: Boolean(meta.isWalkover),
          autoJumpToRanking: false,
        });
      }
    };

    sweepAutoClose24h();
    const timerId = window.setInterval(sweepAutoClose24h, 300000);
    return () => window.clearInterval(timerId);
  }, [cloudSynced, currentUserId, isAdminSession, applyOfficialMatchResult]);

  const handleDisputeProposedScore = useCallback(
    (ch) => {
      if (!requireAuth('impugnar un marcador')) return;
      if (!ch) return;
      if (ch.status === 'DISPUTED') {
        showToast('Este partido ya está congelado en revisión por el Comité.', 'info');
        return;
      }
      setDismissedScoreIds((prev) => Array.from(new Set([...prev, ch.id])));
      setDisputeModalTarget(ch);
    },
    [requireAuth, showToast]
  );

  const handleSubmitDisputeWithReason = useCallback(
    async ({ challenge: ch, reasonCategory, reasonText, claimedScore }) => {
      if (!requireAuth('impugnar un marcador')) return;
      if (!ch) return;
      setIsSubmittingDispute(true);
      try {
        await runWithLock(`dispute-score-${ch.id}`, async () => {
          const fresh = challengesRef.current.find((c) => c.id === ch.id) || ch;
          if (fresh.status === 'FINISHED') {
            setDisputeModalTarget(null);
            showToast('Este marcador ya fue cerrado oficialmente y no puede impugnarse.', 'info');
            return;
          }
          if (fresh.status === 'DISPUTED') {
            setDisputeModalTarget(null);
            showToast('Este partido ya está congelado en revisión por el Comité.', 'info');
            return;
          }
          if (fresh.status !== 'SCORE_PROPOSED') {
            setDisputeModalTarget(null);
            showToast('Solo se pueden impugnar marcadores en estado pendiente de confirmación.', 'warning');
            return;
          }

          const disputedAt = new Date().toISOString();
          const disputedByName = currentUser?.name || 'Jugador';
          const disputeInfo = {
            reasonCategory: reasonCategory || 'Marcador equivocado',
            reasonText: String(reasonText || '').trim(),
            claimedScore: String(claimedScore || '').trim(),
            disputedById: currentUser?.id || '',
            disputedByName,
            disputedAt,
            proposedById: fresh.proposedBy || '',
            proposedScore: fresh.scoreSummary || '',
          };
          const formattedNote = `[${disputeInfo.reasonCategory}] ${disputeInfo.reasonText}${
            disputeInfo.claimedScore ? ` · Marcador reclamado: ${disputeInfo.claimedScore}` : ''
          } — Impugnado por ${disputedByName} (${formatPeruDate(disputedAt, true)})`;

          const updated = {
            ...fresh,
            status: 'DISPUTED',
            disputeNote: formattedNote,
            disputeInfo,
            liveScore: {
              ...(fresh.liveScore || {}),
              _meta: {
                ...(fresh.liveScore?._meta || {}),
                dispute: disputeInfo,
              },
            },
          };

          setChallenges((prev) => prev.map((c) => (c.id === ch.id ? updated : c)));
          setDismissedScoreIds((prev) => Array.from(new Set([...prev, ch.id])));
          await upsertCloudChallenge(updated);

          const otherId =
            currentUser?.id === ch.playerAId ? ch.playerBId : ch.playerAId;
          const adminIds = playersRef.current
            .filter((p) => p.isAdmin && p.id !== currentUser?.id)
            .map((p) => p.id);

          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([otherId], playersRef.current),
            title: '⚠️ Marcador impugnado · En revisión',
            message: `${disputedByName} impugnó el ${ch.scoreSummary || 'marcador'} ("${disputeInfo.reasonCategory}"). El Administrador revisará con ambos jugadores.`,
            path: '/',
          });

          if (adminIds.length > 0) {
            sendPushNotification({
              targetPlayerIds: adminIds,
              title: '⚖️ Nueva disputa en Suite Maestra',
              message: `${disputedByName} impugnó ${ch.scoreSummary || 'un partido'}: "${disputeInfo.reasonText.slice(0, 90)}"`,
              path: '/',
            });
          }

          triggerHaptic('warning');
          setDisputeModalTarget(null);
          showToast(
            'Impugnación enviada con tu motivo. El partido quedó congelado en revisión por el Comité.',
            'warning'
          );
        });
      } finally {
        setIsSubmittingDispute(false);
      }
    },
    [requireAuth, currentUser, showToast]
  );

  const handleQuickChallengeFromAnywhere = useCallback(
    (rival) => {
      if (!rival?.id) return;
      if (!currentUser) {
        showToast('Inicia sesión para desafiar a este jugador.', 'info');
        openAuthSheet('login');
        return;
      }
      if (currentUser.isTutorOnly) {
        triggerHaptic('warning');
        showToast(
          'Tu cuenta está en modo Solo Padre/Tutor. Cambia a la subcuenta de tu hijo en Perfil para lanzar retos.',
          'info'
        );
        return;
      }
      if (rival.id === currentUser.id) {
        showToast('No puedes enviarte un desafío a ti mismo.', 'info');
        return;
      }

      triggerHaptic('medium');
      setInspectPlayerId(null);
      setH2hModal({ open: false, playerA: null, playerB: null });
      setQuickChallengeRival(rival);
      setActiveTab('retos');
      scrollMainToTop();
    },
    [currentUser, openAuthSheet, scrollMainToTop, showToast]
  );

  const handleRequestTournamentInscription = useCallback(
    async ({ tournamentId, playerId, categoryIds = [] }) => {
      if (!requireAuth('inscribirte en un torneo')) return;
      if (!tournamentId || !playerId) return;

      await runWithLock(`req-tourney-${tournamentId}-${playerId}`, async () => {
        const playersMap = {};
        (playersRef.current || []).forEach((p) => {
          playersMap[p.id] = p;
        });
        const playerObj = playersMap[playerId] || null;
        let blockedReason = false;

        try {
          const updated = await patchCloudTournamentAtomic(
            tournamentId,
            (base) => {
              const pro = getTournamentProConfig(base, playersMap);
              const rawPickedIds =
                Array.isArray(categoryIds) && categoryIds.length > 0
                  ? categoryIds
                  : [pro.categories[0]?.id || 'cat-main'];
              const pickedIds = rawPickedIds.filter((cid) => {
                const catObj = pro.categories.find((c) => c.id === cid);
                if (!catObj) return false;
                return evaluateCategoryEligibility(catObj, playerObj, base, playersMap).allowed;
              });
              if (pickedIds.length === 0) {
                blockedReason = true;
                return null;
              }
              const nextCategories = pro.categories.map((c) =>
                pickedIds.includes(c.id)
                  ? {
                      ...c,
                      pendingPaymentIds: Array.from(
                        new Set([...(c.pendingPaymentIds || []), playerId])
                      ),
                    }
                  : c
              );
              return {
                ...base,
                pendingPaymentIds: Array.from(
                  new Set([...(base.pendingPaymentIds || []), playerId])
                ),
                bracketResults: {
                  ...(base.bracketResults || {}),
                  _pro: { ...pro, categories: nextCategories },
                },
              };
            },
            tournamentsRef.current.find((t) => t.id === tournamentId) || null
          );

          if (blockedReason) {
            showToast(
              'No puedes inscribirte en categorías inferiores a tu ranking, llenas o ya sorteadas.',
              'warning'
            );
            return;
          }
          if (updated) {
            tournamentsRef.current = mergeListById(tournamentsRef.current, updated, true);
            setTournaments(tournamentsRef.current);
          }
        } catch (err) {
          console.error('[TOTAL TENIS] Error guardando preinscripción:', err);
          showToast('Sin señal: no se pudo registrar tu solicitud. Intenta otra vez.', 'warning');
        }
      });
    },
    [requireAuth, showToast]
  );

  const handleAdminApproveTournamentPayment = useCallback(
    async (tournamentId, playerId, specificCategoryId = null) => {
      if (!tournamentId || !playerId) return;
      await runWithLock(`approve-tourney-${tournamentId}-${playerId}`, async () => {
        const playersMap = {};
        (playersRef.current || []).forEach((p) => {
          playersMap[p.id] = p;
        });
        const pl = playersMap[playerId] || null;
        let blockedLabels = '';
        let approvedLabels = '';
        let tourneyName = '';

        try {
          const updated = await patchCloudTournamentAtomic(
            tournamentId,
            (base) => {
              tourneyName = base.name || 'Torneo';
              const pro = getTournamentProConfig(base, playersMap);

              let targetCatIds = [];
              if (specificCategoryId && pro.categories.some((c) => c.id === specificCategoryId)) {
                targetCatIds = [specificCategoryId];
              } else {
                const pendingCats = pro.categories
                  .filter((c) => (c.pendingPaymentIds || []).includes(playerId))
                  .map((c) => c.id);
                if (pendingCats.length > 0) {
                  targetCatIds = pendingCats;
                } else {
                  const plCat = String(
                    PlayersData.getCategoryByPoints(pl?.points)?.name || ''
                  ).toLowerCase();
                  const matched = pro.categories.find((c) => {
                    const lbl = String(c.label || '').trim().toLowerCase();
                    return lbl && (plCat === lbl || plCat.startsWith(lbl) || lbl.startsWith(plCat));
                  });
                  targetCatIds = [matched?.id || pro.categories[0]?.id || 'cat-main'];
                }
              }

              const blockedCats = pro.categories.filter((c) => {
                if (!targetCatIds.includes(c.id)) return false;
                const validCount = (c.participantsIds || []).filter((id) =>
                  Boolean(playersMap[id] || pro.playerSnapshots?.[id])
                ).length;
                return (
                  Boolean(c.drawLocked) ||
                  validCount >= (Number(c.drawSize) || Number(base.drawSize) || 16)
                );
              });
              if (blockedCats.length === targetCatIds.length && blockedCats.length > 0) {
                blockedLabels = blockedCats.map((c) => c.label).join(', ');
                return null;
              }
              const allowedApproveIds = targetCatIds.filter(
                (cid) => !blockedCats.some((b) => b.id === cid)
              );

              const nextCategories = pro.categories.map((c) => {
                if (!allowedApproveIds.includes(c.id)) return c;
                return {
                  ...c,
                  pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId),
                  participantsIds: Array.from(new Set([...(c.participantsIds || []), playerId])),
                  waitlistIds: (c.waitlistIds || []).filter((id) => id !== playerId),
                  // Congelar puntaje al aprobar para evitar falso aviso de nivel superior si sube luego
                  enrolledPointsMap: {
                    ...(c.enrolledPointsMap || {}),
                    [playerId]: Number(pl?.points) || 0,
                  },
                };
              });

              approvedLabels = nextCategories
                .filter((c) => allowedApproveIds.includes(c.id))
                .map((c) => c.label)
                .join(', ');

              const nextSnaps = {
                ...(pro.playerSnapshots || {}),
                ...(pl
                  ? {
                      [playerId]: {
                        name: pl.name,
                        avatar: pl.avatar || '',
                        points: Number(pl.points) || 0,
                      },
                    }
                  : {}),
              };

              const allApproved = Array.from(
                new Set([
                  ...(base.participantsIds || []),
                  ...nextCategories.flatMap((c) => c.participantsIds || []),
                  playerId,
                ])
              );
              const remainingPendingInCats = new Set(
                nextCategories.flatMap((c) => c.pendingPaymentIds || [])
              );
              const allPending = Array.from(
                new Set([
                  ...(base.pendingPaymentIds || []).filter(
                    (id) => id !== playerId || remainingPendingInCats.has(id)
                  ),
                  ...Array.from(remainingPendingInCats),
                ])
              );

              return {
                ...base,
                pendingPaymentIds: allPending,
                participantsIds: allApproved,
                bracketResults: {
                  ...(base.bracketResults || {}),
                  _pro: {
                    ...pro,
                    playerSnapshots: nextSnaps,
                    categories: nextCategories,
                  },
                },
              };
            },
            tournamentsRef.current.find((t) => t.id === tournamentId) || null
          );

          if (blockedLabels) {
            showToast(`No se pudo aprobar: ${blockedLabels} ya está llena o sorteada.`, 'warning');
            return;
          }
          if (updated) {
            tournamentsRef.current = mergeListById(tournamentsRef.current, updated, true);
            setTournaments(tournamentsRef.current);
            sendPushNotification({
              targetPlayerIds: resolvePushRecipients([playerId], playersRef.current),
              title: '¡Cupo de torneo confirmado!',
              message: `Tu inscripción en ${tourneyName}${
                approvedLabels ? ` (${approvedLabels})` : ''
              } fue validada. Ya figuras en el cuadro oficial.`,
              path: '/',
            });
            showToast(
              'Pago validado. El jugador ya figura inscrito en su categoría en tiempo real.',
              'success'
            );
          }
        } catch (err) {
          console.error('[TOTAL TENIS] Error aprobando torneo:', err);
          showToast('Error guardando la aprobación en Supabase. Intenta nuevamente.', 'warning');
        }
      });
    },
    [showToast]
  );

  const handleAdminRejectTournamentPayment = useCallback(
    async (tournamentId, playerId, specificCategoryId = null) => {
      if (!tournamentId || !playerId) return;
      await runWithLock(`reject-tourney-${tournamentId}-${playerId}`, async () => {
        const playersMap = {};
        (playersRef.current || []).forEach((p) => {
          playersMap[p.id] = p;
        });
        let tourneyName = '';

        try {
          const updated = await patchCloudTournamentAtomic(
            tournamentId,
            (base) => {
              tourneyName = base.name || 'Torneo';
              const pro = getTournamentProConfig(base, playersMap);
              const nextCategories = pro.categories.map((c) => {
                if (specificCategoryId && c.id !== specificCategoryId) return c;
                return {
                  ...c,
                  pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId),
                };
              });
              const remainingPending = Array.from(
                new Set(nextCategories.flatMap((c) => c.pendingPaymentIds || []))
              );
              return {
                ...base,
                pendingPaymentIds: remainingPending,
                bracketResults: {
                  ...(base.bracketResults || {}),
                  _pro: { ...pro, categories: nextCategories },
                },
              };
            },
            tournamentsRef.current.find((t) => t.id === tournamentId) || null
          );
          if (updated) {
            tournamentsRef.current = mergeListById(tournamentsRef.current, updated, true);
            setTournaments(tournamentsRef.current);
            sendPushNotification({
              targetPlayerIds: resolvePushRecipients([playerId], playersRef.current),
              title: 'Actualización de inscripción',
              message: `Tu solicitud en ${tourneyName} no pudo ser validada. Escríbenos por WhatsApp si necesitas reenviar tu constancia.`,
              path: '/',
            });
          }
          showToast('Solicitud de pago rechazada y retirada de pendientes.', 'info');
        } catch (err) {
          console.error('[TOTAL TENIS] Error rechazando inscripción:', err);
          showToast('Error actualizando el rechazo en Supabase.', 'warning');
        }
      });
    },
    [showToast]
  );

  const handleAdminUpdateBracketResult = useCallback(async (tournamentId, matchId, resultObj) => {
    if (!tournamentId || !matchId) return;
    try {
      const updated = await patchCloudTournamentAtomic(
        tournamentId,
        (base) => ({
          ...base,
          bracketResults: { ...(base.bracketResults || {}), [matchId]: resultObj },
        }),
        tournamentsRef.current.find((t) => t.id === tournamentId) || null
      );
      if (updated) {
        tournamentsRef.current = mergeListById(tournamentsRef.current, updated, true);
        setTournaments(tournamentsRef.current);
      }
    } catch (err) {
      console.error('[TOTAL TENIS] Error guardando llave:', err);
    }
  }, []);

  const handleSaveTournament = useCallback(
    async (updatedTournament) => {
      if (!updatedTournament?.id) return;
      if (getTournamentProConfig(updatedTournament).isDemo) return;
      const prevList = tournamentsRef.current;
      tournamentsRef.current = mergeListById(prevList, updatedTournament, true);
      setTournaments(tournamentsRef.current);
      try {
        await upsertCloudTournament(updatedTournament);
      } catch (err) {
        console.error('[TOTAL TENIS] Error guardando torneo/sala:', err);
        tournamentsRef.current = prevList;
        setTournaments(prevList);
        showToast('Sin señal: no se pudo guardar el cambio en la nube. Intenta de nuevo.', 'warning');
      }
    },
    [showToast]
  );

  /* Escritura atómica para partidos en vivo (2 o más canchas a la vez jamás se pisan) */
  const handlePatchTournamentAtomic = useCallback(
    async (tournamentId, mutatorFn) => {
      if (!tournamentId || typeof mutatorFn !== 'function') return;
      const prevList = tournamentsRef.current;
      const localBase = prevList.find((t) => t.id === tournamentId) || null;
      if (localBase) {
        const optimistic = mutatorFn(localBase);
        if (optimistic) {
          tournamentsRef.current = mergeListById(prevList, optimistic, true);
          setTournaments(tournamentsRef.current);
        }
      }
      try {
        const saved = await patchCloudTournamentAtomic(tournamentId, mutatorFn, localBase);
        if (saved) {
          tournamentsRef.current = mergeListById(tournamentsRef.current, saved, true);
          setTournaments(tournamentsRef.current);
        }
      } catch (err) {
        console.error('[TOTAL TENIS] Error en actualización atómica de torneo:', err);
        tournamentsRef.current = prevList;
        setTournaments(prevList);
        showToast('Sin señal: no se pudo guardar el marcador en la nube. Reintenta.', 'warning');
      }
    },
    [showToast]
  );

  const handleDeleteTournament = useCallback(
    async (tournamentId) => {
      if (!tournamentId) return;
      const prevList = tournamentsRef.current;
      tournamentsRef.current = prevList.filter((t) => t.id !== tournamentId);
      setTournaments(tournamentsRef.current);
      try {
        await deleteCloudTournament(tournamentId);
      } catch (err) {
        console.error('[TOTAL TENIS] Error eliminando torneo/sala:', err);
        tournamentsRef.current = prevList;
        setTournaments(prevList);
        showToast('No se pudo eliminar en Supabase. Revisa tu conexión.', 'warning');
      }
    },
    [showToast]
  );

  const handleCancelTournamentInscription = useCallback(
    async (tournamentId, playerId) => {
      if (!tournamentId || !playerId) return;
      await runWithLock(`cancel-tourney-${tournamentId}-${playerId}`, async () => {
        try {
          const updated = await patchCloudTournamentAtomic(
            tournamentId,
            (base) => {
              const pro = getTournamentProConfig(base);
              const nextCats = pro.categories.map((c) => ({
                ...c,
                pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== playerId),
              }));
              const allPending = Array.from(
                new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))
              );
              return {
                ...base,
                pendingPaymentIds: allPending,
                bracketResults: {
                  ...(base.bracketResults || {}),
                  _pro: { ...pro, categories: nextCats },
                },
              };
            },
            tournamentsRef.current.find((t) => t.id === tournamentId) || null
          );
          if (updated) {
            tournamentsRef.current = mergeListById(tournamentsRef.current, updated, true);
            setTournaments(tournamentsRef.current);
          }
          showToast('Solicitud de inscripción cancelada.', 'info');
        } catch (err) {
          console.error('[TOTAL TENIS] Error cancelando inscripción:', err);
          showToast('No se pudo cancelar en la nube. Intenta otra vez.', 'warning');
        }
      });
    },
    [showToast]
  );

  /* Motor Oficial de ELO (escala unificada D=2200) + Reversión segura en ediciones + Anti-doble-pago de Gemas */
  const handleTournamentMatchOfficialResult = useCallback(
    async ({
      tournamentId,
      tournamentName,
      categoryId,
      categoryLabel,
      matchKey,
      isFinal,
      isWalkover,
      isConsolation,
      winnerId,
      loserId,
      scoreSummary,
      gemRewards,
    }) => {
      if (!tournamentId || !matchKey || !winnerId || !loserId) return;
      if (isGuestParticipantId(winnerId) || isGuestParticipantId(loserId)) return;

      await runWithLock(`tourney-res-${tournamentId}-${matchKey}`, async () => {
        const targetTourney = tournamentsRef.current.find((t) => t.id === tournamentId);
        if (!targetTourney || isPrivateTournament(targetTourney)) return;
        const pro = getTournamentProConfig(targetTourney);
        if (pro.isDemo) return;

        const prevEloEntry = targetTourney.bracketResults?._pro?._eloLedger?.[matchKey] || null;
        const gemsAlreadyAwarded = Boolean(
          targetTourney.bracketResults?._pro?._gemsAwardedCats?.[categoryId || 'cat-main']
        );

        // Si es exactamente el mismo ganador ya acreditado, evitar doble acreditación
        if (
          prevEloEntry &&
          prevEloEntry.winnerId === winnerId &&
          prevEloEntry.loserId === loserId &&
          Boolean(prevEloEntry.isWalkover) === Boolean(isWalkover)
        ) {
          return;
        }

        // 1. Si hubo un resultado previo distinto (Director corrigió ganador), revertirlo primero
        const touchedPlayersMap = {};
        const getWorkingPlayer = (pid) => {
          if (touchedPlayersMap[pid]) return touchedPlayersMap[pid];
          const found = playersRef.current.find((p) => p.id === pid);
          if (!found) return null;
          touchedPlayersMap[pid] = { ...found };
          return touchedPlayersMap[pid];
        };

        if (prevEloEntry && !prevEloEntry.isWalkover) {
          const oldW = getWorkingPlayer(prevEloEntry.winnerId);
          const oldL = getWorkingPlayer(prevEloEntry.loserId);
          if (oldW) {
            oldW.points = Math.max(0, (Number(oldW.points) || 0) - (Number(prevEloEntry.deltaWin) || 0));
            oldW.wins = Math.max(0, (Number(oldW.wins) || 0) - 1);
            oldW.calibrationPlayed = Math.max(0, (Number(oldW.calibrationPlayed) || 0) - 1);
          }
          if (oldL) {
            oldL.points = Math.max(0, (Number(oldL.points) || 0) - (Number(prevEloEntry.deltaLos) || 0));
            oldL.losses = Math.max(0, (Number(oldL.losses) || 0) - 1);
            oldL.calibrationPlayed = Math.max(0, (Number(oldL.calibrationPlayed) || 0) - 1);
          }
        }

        const winPl = getWorkingPlayer(winnerId);
        const losPl = getWorkingPlayer(loserId);
        if (!winPl || !losPl) return;

        // 2. ELO oficial unificado con la escala D=2200 de TOTAL TENIS (W.O. no altera ELO)
        let deltaWin = 0;
        let deltaLos = 0;
        if (!isWalkover) {
          const ptsWin = Number(winPl.points) || 1000;
          const ptsLos = Number(losPl.points) || 1000;
          const expectedWin = Engine.getExpectedProbability(ptsWin, ptsLos);
          const winPlayed = Engine.getPlayerOfficialMatches(winPl);
          const baseK =
            winPlayed < Engine.ELO_CONFIG.CALIBRATION_MATCHES
              ? Engine.ELO_CONFIG.K_CALIBRATION
              : Engine.ELO_CONFIG.K_CONSOLIDATED;
          const tourneyScale = isConsolation ? 0.3 : 0.45;
          const kEff = Math.round(baseK * tourneyScale);
          deltaWin = Math.max(12, Math.min(115, Math.round(kEff * (1 - expectedWin) * 0.85)));
          deltaLos = -Math.max(10, Math.min(90, Math.round(deltaWin * 0.78)));
        }

        const canAwardGems = Boolean(isFinal && !isConsolation && !gemsAlreadyAwarded);
        const champGems = canAwardGems ? Math.max(0, Number(gemRewards?.champion) || 0) : 0;
        const finalGems = canAwardGems ? Math.max(0, Number(gemRewards?.finalist) || 0) : 0;

        winPl.points = Math.max(0, (Number(winPl.points) || 0) + deltaWin);
        winPl.wins = (Number(winPl.wins) || 0) + (isWalkover ? 0 : 1);
        winPl.streak = isWalkover ? Number(winPl.streak) || 0 : (Number(winPl.streak) || 0) + 1;
        winPl.calibrationPlayed = (Number(winPl.calibrationPlayed) || 0) + (isWalkover ? 0 : 1);
        winPl.gems = (Number(winPl.gems) || 0) + champGems;

        losPl.points = Math.max(0, (Number(losPl.points) || 0) + deltaLos);
        losPl.losses = (Number(losPl.losses) || 0) + (isWalkover ? 0 : 1);
        losPl.streak = isWalkover ? Number(losPl.streak) || 0 : 0;
        losPl.calibrationPlayed = (Number(losPl.calibrationPlayed) || 0) + (isWalkover ? 0 : 1);
        losPl.gems = (Number(losPl.gems) || 0) + finalGems;

        const playersToSave = Object.values(touchedPlayersMap);
        playersRef.current = playersRef.current.map((p) => touchedPlayersMap[p.id] || p);
        setPlayers(playersRef.current);

        try {
          await Promise.all(playersToSave.map((p) => upsertCloudPlayer(p)));

          // Registrar en el torneo el ledger ELO + sello de Gemas de podio para cero duplicados
          const catKey = categoryId || 'cat-main';
          const stamped = await patchCloudTournamentAtomic(
            tournamentId,
            (base) => {
              const bPro = getTournamentProConfig(base);
              const nextLedger = {
                ...(base.bracketResults?._pro?._eloLedger || {}),
                [matchKey]: {
                  winnerId,
                  loserId,
                  deltaWin,
                  deltaLos,
                  isWalkover: Boolean(isWalkover),
                  at: new Date().toISOString(),
                },
              };
              const nextGemsAwarded = {
                ...(base.bracketResults?._pro?._gemsAwardedCats || {}),
                ...(canAwardGems ? { [catKey]: new Date().toISOString() } : {}),
              };
              return {
                ...base,
                bracketResults: {
                  ...(base.bracketResults || {}),
                  _pro: {
                    ...bPro,
                    _eloLedger: nextLedger,
                    _gemsAwardedCats: nextGemsAwarded,
                  },
                },
              };
            },
            targetTourney
          );
          if (stamped) {
            tournamentsRef.current = mergeListById(tournamentsRef.current, stamped, true);
            setTournaments(tournamentsRef.current);
          }

          if (champGems > 0) {
            insertGemLedgerEntry({
              playerId: winPl.id,
              type: 'EARN',
              amount: champGems,
              title: `Campeón ${categoryLabel || 'Torneo'} · ${tournamentName}`,
              detail: `Premio oficial de podio (${scoreSummary})`,
            }).catch(() => {});
          }
          if (finalGems > 0) {
            insertGemLedgerEntry({
              playerId: losPl.id,
              type: 'EARN',
              amount: finalGems,
              title: `Finalista ${categoryLabel || 'Torneo'} · ${tournamentName}`,
              detail: `Premio oficial de podio (${scoreSummary})`,
            }).catch(() => {});
          }
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([winnerId], playersRef.current),
            title: isFinal && !isConsolation ? `🏆 ¡Campeón de ${categoryLabel}!` : '🎾 ¡Avanzaste en la llave!',
            message:
              isFinal && !isConsolation
                ? `Ganaste ${tournamentName} (${scoreSummary})${deltaWin ? ` · +${deltaWin} pts` : ''}${champGems ? ` · +${champGems} 💎` : ''}.`
                : `Victoria validada en ${tournamentName} (${scoreSummary})${deltaWin ? ` · +${deltaWin} pts` : ''}.`,
            path: '/',
          }).catch(() => {});
        } catch (err) {
          console.error('[TOTAL TENIS] Error acreditando ELO/Gemas de torneo:', err);
        }
      });
    },
    []
  );

  const persistSponsorsMetaPatch = useCallback(async (patchObj) => {
    const baseSp = normalizeSponsorsConfig(sponsorsConfigRef.current);
    const localNext = { ...baseSp, ...patchObj };
    setSponsorsConfig(localNext);
    writeCachedSponsorsConfig(localNext);
    try {
      const merged = await patchCloudSettingJson(
        'sponsors_config',
        (latest) => ({ ...normalizeSponsorsConfig(latest), ...patchObj }),
        localNext
      );
      if (merged) {
        const clean = normalizeSponsorsConfig(merged);
        setSponsorsConfig(clean);
        writeCachedSponsorsConfig(clean);
        return clean;
      }
    } catch (err) {
      console.error('[TOTAL TENIS] Error guardando configuración operativa:', err);
    }
    return localNext;
  }, []);

  const handleSaveEventAnnouncement = useCallback(
    async (nextAnnouncement) => {
      const cleanAnn = normalizeEventAnnouncement(nextAnnouncement);
      await persistSponsorsMetaPatch({ eventAnnouncement: cleanAnn });
    },
    [persistSponsorsMetaPatch]
  );

  const persistOpenCourtSlots = useCallback(
    async (nextSlots) => {
      const cleaned = getActiveOpenCourtSlots(nextSlots);
      await persistSponsorsMetaPatch({ openCourtSlots: cleaned });
    },
    [persistSponsorsMetaPatch]
  );

  const handleAdminToggleComplaintStatus = useCallback(
    async (codeOrId, nextStatus) => {
      if (!codeOrId) return;
      const cleanStatus = nextStatus === 'ATENDIDA' ? 'ATENDIDA' : 'REGISTRADA';
      setComplaints((prev) =>
        prev.map((c) =>
          c.code === codeOrId || c.id === codeOrId ? { ...c, status: cleanStatus } : c
        )
      );
      try {
        await updateCloudComplaintStatus(codeOrId, cleanStatus);
        showToast(
          cleanStatus === 'ATENDIDA'
            ? `Reclamación ${codeOrId} marcada como ATENDIDA en Supabase.`
            : `Reclamación ${codeOrId} reabierta.`,
          'success'
        );
      } catch (err) {
        console.error('[TOTAL TENIS] Error actualizando reclamación:', err);
        showToast('No se pudo actualizar el estado de la reclamación en Supabase.', 'warning');
      }
    },
    [showToast]
  );

  const handleAdminResolveProShopOrder = useCallback(
    async (orderId, nextStatus = 'DELIVERED') => {
      const existing = Array.isArray(sponsorsConfigRef.current?.proShopOrders)
        ? sponsorsConfigRef.current.proShopOrders
        : [];
      const nextOrders = existing.map((o) =>
        o.id === orderId ? { ...o, status: nextStatus, resolvedAt: new Date().toISOString() } : o
      );
      await persistSponsorsMetaPatch({ proShopOrders: nextOrders });
      showToast('Pedido Pro Shop actualizado.', 'success');
    },
    [persistSponsorsMetaPatch, showToast]
  );

  const handleSaveRafflesConfig = useCallback(
    async (nextRaffles) => {
      const cleanRaffles = normalizeRafflesConfig(nextRaffles);
      await persistSponsorsMetaPatch({ rafflesConfig: cleanRaffles });
    },
    [persistSponsorsMetaPatch]
  );

  const handleEnterRaffle = useCallback(
    async ({ raffleKey, raffle, gemsCost = 0 }) => {
      if (!requireAuth('participar en un sorteo')) return;
      if (!currentUser?.id || !raffleKey) return;

      await runWithLock(`raffle-enter-${raffleKey}-${currentUser.id}`, async () => {
        const cfg = normalizeRafflesConfig(sponsorsConfigRef.current?.rafflesConfig);
        const target = cfg[raffleKey];
        if (!target || !target.active) {
          showToast('Este sorteo no está abierto en este momento.', 'warning');
          return;
        }

        const existingEntries = Array.isArray(target.entries) ? target.entries : [];
        const prevEntry = existingEntries.find((e) => e.playerId === currentUser.id);
        const prevTickets = Number(prevEntry?.tickets) || 0;
        if (prevTickets >= target.maxTicketsPerPlayer) {
          showToast(`Ya tienes el máximo de ${target.maxTicketsPerPlayer} opciones.`, 'info');
          return;
        }

        const cost = Math.max(0, Number(gemsCost ?? target.ticketGemsCost) || 0);
        const freshUser = playersRef.current.find((p) => p.id === currentUser.id) || currentUser;
        if (cost > 0 && (Number(freshUser.gems) || 0) < cost) {
          showToast('No tienes suficientes Gemas para sumar esta opción.', 'warning');
          return;
        }

        if (cost > 0) {
          const nextGems = Math.max(0, (Number(freshUser.gems) || 0) - cost);
          const updatedPlayer = { ...freshUser, gems: nextGems };
          setPlayers((prev) => prev.map((p) => (p.id === freshUser.id ? updatedPlayer : p)));
          await upsertCloudPlayer(updatedPlayer).catch(() => {});
          await appendGemLedger(
            {
              type: 'debit',
              amount: cost,
              title: `Sorteo: ${target.title}`,
              detail: `Opción #${prevTickets + 1} registrada en urna`,
            },
            freshUser.id
          );
        }

        const nextEntries = prevEntry
          ? existingEntries.map((e) =>
              e.playerId === currentUser.id
                ? { ...e, playerName: freshUser.name, tickets: prevTickets + 1, updatedAt: new Date().toISOString() }
                : e
            )
          : [
              ...existingEntries,
              {
                playerId: currentUser.id,
                playerName: freshUser.name,
                tickets: 1,
                updatedAt: new Date().toISOString(),
              },
            ];

        await persistSponsorsMetaPatch({
          rafflesConfig: {
            ...cfg,
            [raffleKey]: {
              ...target,
              entries: nextEntries,
            },
          },
        });

        showToast(
          `¡Listo! Ya tienes ${prevTickets + 1}/${target.maxTicketsPerPlayer} opciones en "${target.title}".`,
          'success'
        );
      });
    },
    [requireAuth, currentUser, appendGemLedger, persistSponsorsMetaPatch, showToast]
  );

  const handleAdminRunRaffleDraw = useCallback(
    async ({ winner, raffle, nextConfig }) => {
      if (nextConfig) {
        await persistSponsorsMetaPatch({ rafflesConfig: normalizeRafflesConfig(nextConfig) });
      }
      if (winner?.playerId) {
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([winner.playerId], playersRef.current),
          title: '🏆 ¡Ganaste un Sorteo Oficial de TOTAL TENIS!',
          message: `¡Felicidades ${winner.playerName}! Ganaste "${raffle?.title || 'Sorteo Oficial'}" (${winner.prizeText || ''}).`,
          path: '/',
        });
        showToast(`🏆 Ganador elegido: ${winner.playerName} (notificación Push enviada).`, 'success');
      }
    },
    [persistSponsorsMetaPatch, showToast]
  );

  const handleSubmitCashbackClaim = useCallback(
    async (claimData) => {
      if (!claimData?.id || !claimData?.playerId) return;
      const existing = Array.isArray(sponsorsConfigRef.current?.cashbackClaims)
        ? sponsorsConfigRef.current.cashbackClaims
        : [];
      const record = {
        ...claimData,
        status: 'PENDING',
        createdAt: claimData.createdAt || new Date().toISOString(),
      };
      await persistSponsorsMetaPatch({
        cashbackClaims: [record, ...existing].slice(0, 120),
      });

      const adminIds = playersRef.current
        .filter((p) => p.isAdmin && p.id !== claimData.playerId)
        .map((p) => p.id);
      if (adminIds.length > 0) {
        sendPushNotification({
          targetPlayerIds: adminIds,
          title: '💎 Nuevo reclamo Cashback Pro Shop',
          message: `${record.playerName} reclamó +${record.cashbackGems || 0} 💎 por ${record.brand} (${record.orderRef || record.id}).`,
          path: '/',
        });
      }
    },
    [persistSponsorsMetaPatch]
  );

  const handleAdminResolveCashbackClaim = useCallback(
    async (claimId, action, customGems = null) => {
      const existing = Array.isArray(sponsorsConfigRef.current?.cashbackClaims)
        ? sponsorsConfigRef.current.cashbackClaims
        : [];
      const target = existing.find((c) => c && c.id === claimId);
      if (!target || target.status !== 'PENDING') return;

      const resolvedGems =
        action === 'APPROVE'
          ? Math.max(1, Math.round(Number(customGems ?? target.cashbackGems) || 10))
          : 0;

      const nextClaims = existing.map((c) =>
        c.id === claimId
          ? {
              ...c,
              status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
              creditedGems: resolvedGems,
              resolvedAt: new Date().toISOString(),
            }
          : c
      );

      await persistSponsorsMetaPatch({ cashbackClaims: nextClaims });

      if (action === 'APPROVE') {
        const player = playersRef.current.find((p) => p.id === target.playerId);
        if (player) {
          const updatedPlayer = {
            ...player,
            gems: (Number(player.gems) || 0) + resolvedGems,
          };
          setPlayers((prev) => prev.map((p) => (p.id === player.id ? updatedPlayer : p)));
          await upsertCloudPlayer(updatedPlayer).catch(() => {});
          await appendGemLedger(
            {
              type: 'credit',
              amount: resolvedGems,
              title: `Cashback Pro Shop: ${target.brand || 'Marca Aliada'}`,
              detail: `${target.productName || 'Compra verificada'} · ${target.id}`,
            },
            player.id
          );
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([player.id], playersRef.current),
            title: `💎 ¡+${resolvedGems} Gemas acreditadas por Cashback!`,
            message: `Validamos tu compra de ${target.productName || target.brand}. Ya puedes ver tus Gemas en tu Bóveda.`,
            path: '/',
          });
        }
        showToast(`Cashback aprobado: +${resolvedGems} 💎 acreditadas a ${target.playerName}.`, 'success');
      } else {
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([target.playerId], playersRef.current),
          title: 'Actualización de reclamo Cashback',
          message: `No pudimos validar el comprobante ${target.id}. Escríbenos por Soporte si tienes otra captura.`,
          path: '/',
        });
        showToast(`Reclamo ${target.id} rechazado.`, 'info');
      }
    },
    [persistSponsorsMetaPatch, appendGemLedger, showToast]
  );

  const handleRainShieldAction = useCallback(
    async (ch, payload = {}) => {
      if (!requireAuth('usar el Escudo de Lluvia')) return;
      if (!ch?.id || !currentUser?.id) return;

      const action = payload.action;
      const rivalId = currentUser.id === ch.playerAId ? ch.playerBId : ch.playerAId;
      const baseScore = ch.liveScore || Engine.createEmptyLiveScore();
      const baseMeta = baseScore._meta || {};
      const nowIso = new Date().toISOString();

      if (action === 'CANCEL_RAIN') {
        const nextLiveScore = {
          ...baseScore,
          _meta: {
            ...baseMeta,
            rainRequest: null,
            rainPause: null,
            cancelMeta: {
              cancelledBy: currentUser.id,
              cancelledByName: currentUser.name,
              cancelType: 'RAIN_SHIELD',
              reason: payload.reason || 'Lluvia verificada en sede',
              source: payload.source || 'VERIFIED',
              cancelledAt: nowIso,
            },
          },
        };
        await handleUpdateChallenge(ch.id, {
          status: 'DECLINED',
          pendingReschedule: null,
          liveScore: nextLiveScore,
        });
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([rivalId], playersRef.current),
          title: '🌧️ Partido cancelado limpio por lluvia',
          message: `${currentUser.name} activó el Escudo de Lluvia en ${ch.clubName} (sin penalidad ni gasto de Comodín).`,
          path: '/',
        });
        triggerHaptic('info');
        showToast('Escudo de Lluvia aplicado: partido cancelado limpio (0 penalidad, 0 Comodín).', 'info');
        return;
      }

      if (action === 'REQUEST_RAIN_CONFIRM') {
        const draftScore = payload.liveScore || baseScore;
        const nextLiveScore = {
          ...draftScore,
          _meta: {
            ...(draftScore._meta || baseMeta),
            rainRequest: {
              requestedBy: currentUser.id,
              requestedByName: currentUser.name,
              mode: payload.mode || 'CANCEL',
              note: payload.note || 'Reporta lluvia / cancha mojada',
              requestedAt: nowIso,
            },
          },
        };
        await handleUpdateChallenge(ch.id, { liveScore: nextLiveScore });
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([rivalId], playersRef.current),
          title: '🌧️ Confirmación de lluvia en tu partido',
          message: `${currentUser.name} indica que llueve en ${ch.clubName}. Entra a Retos para confirmar si llueve o si está seco.`,
          path: '/',
        });
        triggerHaptic('medium');
        showToast('Solicitud enviada a tu rival para confirmar lluvia en cancha.', 'info');
        return;
      }

      if (action === 'RESPOND_RAIN_CONFIRM') {
        const req = baseMeta.rainRequest;
        if (!req) return;
        if (payload.accept) {
          if (req.mode === 'PAUSE') {
            const expiresIso = new Date(Date.now() + RAIN_PAUSE_MAX_MS).toISOString();
            const nextLiveScore = {
              ...baseScore,
              _meta: {
                ...baseMeta,
                rainRequest: null,
                rainPause: {
                  active: true,
                  pausedBy: currentUser.id,
                  pausedByName: currentUser.name,
                  pausedAt: nowIso,
                  expiresAt: expiresIso,
                  mutual: true,
                },
              },
            };
            await handleUpdateChallenge(ch.id, { status: 'SCHEDULED', liveScore: nextLiveScore });
            sendPushNotification({
              targetPlayerIds: resolvePushRecipients([req.requestedBy], playersRef.current),
              title: '🌧️ Pausa por lluvia confirmada (hasta 7 días)',
              message: `${currentUser.name} confirmó la lluvia. Marcador guardado a libre consideración de ambos.`,
              path: '/',
            });
            showToast(`Marcador guardado por lluvia (hasta ${RAIN_PAUSE_MAX_DAYS} días, sin obligación).`, 'success');
          } else {
            const nextLiveScore = {
              ...baseScore,
              _meta: {
                ...baseMeta,
                rainRequest: null,
                rainPause: null,
                cancelMeta: {
                  cancelledBy: req.requestedBy,
                  cancelledByName: req.requestedByName,
                  confirmedBy: currentUser.id,
                  cancelType: 'RAIN_SHIELD_MUTUAL',
                  reason: 'Lluvia confirmada por ambos jugadores (sin alterar clima público)',
                  cancelledAt: nowIso,
                },
              },
            };
            await handleUpdateChallenge(ch.id, {
              status: 'DECLINED',
              pendingReschedule: null,
              liveScore: nextLiveScore,
            });
            sendPushNotification({
              targetPlayerIds: resolvePushRecipients([req.requestedBy], playersRef.current),
              title: '🌧️ Lluvia confirmada · Salida limpia',
              message: `${currentUser.name} confirmó la lluvia en ${ch.clubName}. Partido cerrado sin penalidad.`,
              path: '/',
            });
            showToast('Lluvia confirmada entre ambos: salida 100 % limpia.', 'info');
          }
        } else {
          const nextLiveScore = {
            ...baseScore,
            _meta: { ...baseMeta, rainRequest: null },
          };
          await handleUpdateChallenge(ch.id, { liveScore: nextLiveScore });
          sendPushNotification({
            targetPlayerIds: resolvePushRecipients([req.requestedBy], playersRef.current),
            title: '☀️ En cancha no llueve · Partido en pie',
            message: `${currentUser.name} indicó que la sede está seca. El partido en ${ch.clubName} continúa programado.`,
            path: '/',
          });
          showToast('Indicaste que no llueve. El partido sigue en pie.', 'info');
        }
        return;
      }

      if (action === 'CHANGE_VENUE_DRY' && payload.newClubId && payload.newClubName) {
        const nextLiveScore = {
          ...baseScore,
          _meta: { ...baseMeta, rainRequest: null },
        };
        await handleUpdateChallenge(ch.id, {
          clubId: payload.newClubId,
          clubName: payload.newClubName,
          liveScore: nextLiveScore,
        });
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([rivalId], playersRef.current),
          title: '☀️ Cambio de sede por lluvia',
          message: `${currentUser.name} movió el partido a ${payload.newClubName} (sede seca disponible hoy).`,
          path: '/',
        });
        triggerHaptic('success');
        showToast(`Partido trasladado a ${payload.newClubName} sin gastar reprogramaciones.`, 'success');
        return;
      }

      if (action === 'PAUSE_RAIN_7D') {
        const frozenScore = payload.liveScore || baseScore;
        const expiresIso = new Date(Date.now() + RAIN_PAUSE_MAX_MS).toISOString();
        const nextLiveScore = {
          ...frozenScore,
          _meta: {
            ...(frozenScore._meta || baseMeta),
            rainRequest: null,
            rainPause: {
              active: true,
              pausedBy: currentUser.id,
              pausedByName: currentUser.name,
              pausedAt: nowIso,
              expiresAt: expiresIso,
            },
          },
        };
        await handleUpdateChallenge(ch.id, {
          status: 'SCHEDULED',
          liveScore: nextLiveScore,
        });
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([rivalId], playersRef.current),
          title: '🌧️ Partido pausado por lluvia (7 días)',
          message: `${currentUser.name} guardó el marcador actual por lluvia. Ustedes deciden si retomarlo en los próximos 7 días o cerrarlo limpio.`,
          path: '/',
        });
        triggerHaptic('success');
        showToast('Marcador pausado por lluvia (hasta 7 días, a libre consideración de ambos).', 'success');
        return;
      }

      if (action === 'RESUME_RAIN_PAUSE') {
        const nextScoreBase = payload.resetScore ? Engine.createEmptyLiveScore() : baseScore;
        const { dateText, timeText } = formatDynamicDateAndTime(nowIso);
        const nextLiveScore = {
          ...nextScoreBase,
          _meta: {
            ...(nextScoreBase._meta || {}),
            rainPause: null,
            rainRequest: null,
            resumedFromRainAt: nowIso,
          },
        };
        await handleUpdateChallenge(ch.id, {
          status: 'IN_PLAY',
          scheduledIso: nowIso,
          dateLabel: dateText,
          timeLabel: timeText,
          liveScore: nextLiveScore,
        });
        triggerHaptic('success');
        showToast(
          payload.resetScore
            ? 'Partido reiniciado desde 0-0 con ventana nueva de 6 h.'
            : 'Partido retomado desde el marcador guardado (ventana nueva de 6 h).',
          'success'
        );
      }
    },
    [requireAuth, currentUser, handleUpdateChallenge, showToast]
  );

  const handleRequestPauseShield = useCallback(
    async ({ playerId, playerName, playerPoints, seasonKey, reason, days = 30 }) => {
      if (!requireAuth('solicitar el Escudo de Pausa')) return;
      if (!playerId) return;
      const existingList = Array.isArray(sponsorsConfigRef.current?.pauseRequests)
        ? sponsorsConfigRef.current.pauseRequests
        : [];
      const already = existingList.find(
        (r) =>
          r &&
          r.playerId === playerId &&
          r.seasonKey === seasonKey &&
          (r.status === 'PENDING' || r.status === 'APPROVED')
      );
      if (already) {
        showToast('Ya tienes un Escudo de Pausa registrado para esta temporada.', 'info');
        return;
      }

      const newReq = {
        id: `pause-${Date.now()}`,
        playerId,
        playerName: playerName || currentUser?.name || 'Jugador',
        playerPoints: Number(playerPoints) || 0,
        seasonKey: seasonKey || '',
        reason: String(reason || 'Pausa solicitada').trim(),
        days: Number(days) || 30,
        status: 'PENDING',
        createdAt: new Date().toISOString(),
      };

      await persistSponsorsMetaPatch({
        pauseRequests: [newReq, ...existingList].slice(0, 80),
      });

      const adminIds = playersRef.current
        .filter((p) => p.isAdmin && p.id !== playerId)
        .map((p) => p.id);
      if (adminIds.length > 0) {
        sendPushNotification({
          targetPlayerIds: adminIds,
          title: '🛡 Nueva solicitud de Escudo de Pausa',
          message: `${newReq.playerName} solicitó pausa de ${newReq.days} días (${newReq.reason}).`,
          path: '/',
        });
      }
      showToast('Solicitud de Escudo de Pausa enviada al Comité. Te avisaremos pronto.', 'success');
    },
    [requireAuth, currentUser, persistSponsorsMetaPatch, showToast]
  );

  const handleAdminRespondPauseRequest = useCallback(
    async (requestId, action) => {
      const existingList = Array.isArray(sponsorsConfigRef.current?.pauseRequests)
        ? sponsorsConfigRef.current.pauseRequests
        : [];
      const target = existingList.find((r) => r.id === requestId);
      if (!target) return;

      const nowIso = new Date().toISOString();
      const nextStatus =
        action === 'APPROVE' ? 'APPROVED' : action === 'REACTIVATE' ? 'ENDED' : 'REJECTED';
      const nextList = existingList.map((r) =>
        r.id === requestId
          ? {
              ...r,
              status: nextStatus,
              resolvedAt: nowIso,
              expiresAt:
                action === 'APPROVE'
                  ? new Date(Date.now() + (Number(r.days) || 30) * 86400000).toISOString()
                  : r.expiresAt || null,
            }
          : r
      );

      await persistSponsorsMetaPatch({ pauseRequests: nextList });

      if (action === 'APPROVE') {
        await handleUpdatePlayer(target.playerId, { isPaused: true });
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([target.playerId], playersRef.current),
          title: '🛡 Escudo de Pausa activado (30 días)',
          message: 'Tus puntos están congelados sin descuento mensual. ¡Te esperamos pronto en cancha!',
          path: '/',
        });
        showToast(`Escudo de Pausa activado para ${target.playerName}.`, 'success');
      } else if (action === 'REACTIVATE') {
        await handleUpdatePlayer(target.playerId, { isPaused: false });
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([target.playerId], playersRef.current),
          title: '🎾 ¡Bienvenido de vuelta a cancha!',
          message: 'Tu cuenta fue reactivada en el Ranking Oficial de TOTAL TENIS.',
          path: '/',
        });
        showToast(`${target.playerName} fue reactivado en el ranking.`, 'success');
      } else {
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([target.playerId], playersRef.current),
          title: 'Actualización de solicitud de Pausa',
          message: 'Tu solicitud de Escudo de Pausa no fue aprobada. Escríbenos por Soporte si necesitas ayuda.',
          path: '/',
        });
        showToast(`Solicitud de ${target.playerName} rechazada.`, 'info');
      }
    },
    [persistSponsorsMetaPatch, handleUpdatePlayer, showToast]
  );

  const handleAdminApplyMonthlyInactivity = useCallback(
    async ({ monthKey, candidates = [] }) => {
      if (!monthKey || !Array.isArray(candidates) || candidates.length === 0) return;
      const appliedMap = sponsorsConfigRef.current?.inactivityAppliedMonths || {};
      if (appliedMap[monthKey]) {
        showToast(`El cierre de inactividad ${monthKey} ya fue ejecutado.`, 'info');
        return;
      }

      const updatesMap = new Map();
      let totalDeducted = 0;
      candidates.forEach((c) => {
        if (!c?.player?.id || !(Number(c.penalty) > 0)) return;
        const currPts = Number(c.player.points) || 0;
        const nextPts = Math.max(Number(c.floorPoints) || 0, currPts - Number(c.penalty));
        if (nextPts < currPts) {
          updatesMap.set(c.player.id, {
            nextPts,
            deducted: currPts - nextPts,
            floorPoints: Number(c.floorPoints) || 0,
          });
          totalDeducted += currPts - nextPts;
        }
      });

      if (updatesMap.size === 0) {
        showToast('No hubo jugadores con puntos por ajustar este mes.', 'info');
        return;
      }

      const nextPlayers = playersRef.current
        .map((p) => {
          const upd = updatesMap.get(p.id);
          return upd ? { ...p, points: upd.nextPts } : p;
        })
        .sort((a, b) => (Number(b.points) || 0) - (Number(a.points) || 0));

      setPlayers(nextPlayers);

      const affectedPlayers = nextPlayers.filter((p) => updatesMap.has(p.id));
      await Promise.all(
        affectedPlayers.map((p) => upsertCloudPlayer(p).catch(() => {}))
      );

      await persistSponsorsMetaPatch({
        inactivityAppliedMonths: {
          ...appliedMap,
          [monthKey]: {
            appliedAt: new Date().toISOString(),
            count: affectedPlayers.length,
            totalDeducted,
          },
        },
      });

      affectedPlayers.forEach((p) => {
        const upd = updatesMap.get(p.id);
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([p.id], playersRef.current),
          title: 'Cierre de actividad mensual · TOTAL TENIS',
          message: `Se aplicó un ajuste de -${upd.deducted} pts por inactividad mensual (tu piso protector de ${upd.floorPoints} pts te mantiene en tu categoría).`,
          path: '/',
        });
      });

      showToast(
        `Cierre ${monthKey} ejecutado: ${affectedPlayers.length} jugadores ajustados respetando piso de categoría.`,
        'success'
      );
    },
    [persistSponsorsMetaPatch, showToast]
  );

  const handlePublishOpenSlot = useCallback(
    async (slot) => {
      if (!requireAuth('publicar en Cancha Abierta')) return;
      if (!slot?.id) return;
      const currentList = getActiveOpenCourtSlots(sponsorsConfigRef.current?.openCourtSlots || []);
      const filtered = currentList.filter((s) => s.creatorId !== slot.creatorId);
      await persistOpenCourtSlots([slot, ...filtered]);
      showToast('¡Cupo publicado en Cancha Abierta! Los jugadores de tu nivel ya lo ven.', 'success');
    },
    [requireAuth, persistOpenCourtSlots, showToast]
  );

  const handleCancelOpenSlot = useCallback(
    async (slotId) => {
      if (!slotId) return;
      const currentList = getActiveOpenCourtSlots(sponsorsConfigRef.current?.openCourtSlots || []);
      await persistOpenCourtSlots(currentList.filter((s) => s.id !== slotId));
      showToast('Publicación retirada de Cancha Abierta.', 'info');
    },
    [persistOpenCourtSlots, showToast]
  );

  const handleClaimOpenSlot = useCallback(
    async (slot, creatorPhone = '') => {
      if (!requireAuth('tomar un cupo de Cancha Abierta')) return;
      if (!slot?.id || !currentUser?.id) return;

      const currentList = getActiveOpenCourtSlots(sponsorsConfigRef.current?.openCourtSlots || []);
      const stillOpen = currentList.find((s) => s.id === slot.id);
      if (!stillOpen) {
        showToast('Este cupo acaba de ser tomado por otro jugador.', 'warning');
        return;
      }

      if (slot.kind === 'DOUBLES_NEED_ONE') {
        await persistOpenCourtSlots(currentList.filter((s) => s.id !== slot.id));
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([slot.creatorId], playersRef.current),
          title: '🎾 ¡Se completó tu Dobles!',
          message: `${currentUser.name} tomó el 4º cupo para hoy (${slot.timeLabel}) en ${slot.clubName}.`,
          path: '/',
        });
        showToast('¡Cupo de Dobles tomado! Te abrimos WhatsApp para coordinar la cancha.', 'success');
        if (creatorPhone) {
          const msg = `Hola ${slot.creatorName}, acabo de tomar tu cupo de "Falta 1 para Dobles" en TOTAL TENIS (${slot.dateLabel} · ${slot.timeLabel} en ${slot.clubName}). ¡Nos vemos en cancha!`;
          window.open(buildWhatsappLink(creatorPhone, msg), '_blank', 'noopener,noreferrer');
        }
        return;
      }

      const conflict = Engine.findScheduleConflict(challengesRef.current, {
        challengerId: currentUser.id,
        rivalId: slot.creatorId,
        targetIso: slot.scheduledIso,
        blockMinutes: 90,
        onlyConfirmedForSelf: true,
      });
      if (conflict.conflict) {
        triggerHaptic('warning');
        const c = conflict.challenge;
        showToast(
          conflict.who === 'self'
            ? `No puedes tomar este cupo: ya tienes un partido a esa hora (${c.dateLabel} · ${c.timeLabel}).`
            : `${slot.creatorName} ya tiene otro partido confirmado a esa hora.`,
          'warning'
        );
        return;
      }

      const { dateText, timeText } = formatDynamicDateAndTime(slot.scheduledIso);
      const newChallenge = {
        id: `ch-${Date.now()}`,
        isDemo: false,
        playerAId: slot.creatorId,
        playerBId: currentUser.id,
        judgeId: null,
        judgeName: '',
        clubId: slot.clubId || 'custom',
        clubName: slot.clubName || 'Sede por definir',
        scheduledIso: slot.scheduledIso,
        dateLabel: dateText,
        timeLabel: timeText,
        mode: slot.kind === 'SINGLES_OFFICIAL' ? 'Por puntos' : 'Amistoso',
        ballsAgreement: 'Pelotas por acuerdo en cancha',
        status: 'SCHEDULED',
        rescheduleCount: 0,
        pendingReschedule: null,
        liveScore: Engine.createEmptyLiveScore(),
        winnerId: null,
      };

      await persistOpenCourtSlots(currentList.filter((s) => s.id !== slot.id));
      setChallenges((prev) => mergeListById(prev, newChallenge, true));
      await upsertCloudChallenge(newChallenge);

      sendPushNotification({
        targetPlayerIds: resolvePushRecipients([slot.creatorId], playersRef.current),
        title: '🎾 ¡Ya tienes rival de Cancha Abierta!',
        message: `${currentUser.name} aceptó tu partido (${dateText} · ${timeText}) en ${slot.clubName}.`,
        path: '/',
      });
      showToast(`¡Partido confirmado contra ${slot.creatorName}! Ya aparece en Hoy.`, 'success');
    },
    [requireAuth, currentUser, persistOpenCourtSlots, showToast]
  );

  const handleFairCancelChallenge = useCallback(
    async (ch, cancelInfo) => {
      if (!requireAuth('cancelar un encuentro')) return;
      if (!ch?.id || !currentUser?.id) return;

      const cancelMeta = {
        cancelledBy: currentUser.id,
        cancelledByName: currentUser.name,
        cancelType: cancelInfo?.cancelType || 'EARLY_NOTICE',
        reason: cancelInfo?.reason || 'Cancelado por el jugador',
        hoursBefore: cancelInfo?.hoursBefore ?? 12,
        seasonKey: cancelInfo?.seasonKey || '',
        cancelledAt: new Date().toISOString(),
      };

      const nextLiveScore = {
        ...(ch.liveScore || Engine.createEmptyLiveScore()),
        _meta: {
          ...(ch.liveScore?._meta || {}),
          cancelMeta,
        },
      };

      await handleUpdateChallenge(ch.id, {
        status: 'DECLINED',
        pendingReschedule: null,
        liveScore: nextLiveScore,
      });

      const rivalId = currentUser.id === ch.playerAId ? ch.playerBId : ch.playerAId;
      sendPushNotification({
        targetPlayerIds: resolvePushRecipients([rivalId], playersRef.current),
        title: 'Aviso de cancelación de partido',
        message: `${currentUser.name} canceló el duelo en ${ch.clubName} (${cancelMeta.reason}).`,
        path: '/',
      });

      triggerHaptic('info');
      showToast(
        cancelMeta.cancelType === 'EARLY_NOTICE'
          ? 'Partido cancelado con anticipación. Tu perfil sigue 100% limpio.'
          : cancelMeta.cancelType === 'WILDCARD_EXCUSE'
          ? 'Comodín de Imprevisto aplicado: avisamos a tu rival y tu historial quedó limpio.'
          : 'Partido cancelado y notificado a tu rival.',
        'info'
      );
    },
    [requireAuth, currentUser, handleUpdateChallenge, showToast]
  );

  const handleEventAnnouncementAction = useCallback(
    (ann) => {
      if (!ann) return;
      if (ann.actionType === 'tournament') {
        setTorneosInitialSubTab('gira');
        if (ann.tournamentId) setDeepLinkTournamentId(ann.tournamentId);
        setActiveTab('torneos');
        scrollMainToTop();
      } else if (ann.actionType === 'master') {
        handleOpenTournamentsAt('master');
      } else if (ann.actionType === 'shop') {
        setProShopModal({ open: true, mode: 'shop' });
      } else if (ann.actionType === 'sedes') {
        handleSelectTab('sedes');
      } else if (ann.actionType === 'retos') {
        handleSelectTab('retos');
      } else if (ann.actionType === 'url' && ann.targetUrl) {
        window.open(ann.targetUrl, '_blank', 'noopener,noreferrer');
      }
    },
    [handleOpenTournamentsAt, handleSelectTab, scrollMainToTop]
  );

  const handleReportClubWeather = useCallback(
    async ({ clubId, conditionKey }) => {
      if (!requireAuth('reportar el estado de una sede')) return;
      if (!clubId || !conditionKey) return;

      await runWithLock(`weather-${clubId}`, async () => {
        setClubs((prev) =>
          prev.map((c) =>
            c.id === clubId
              ? {
                  ...c,
                  climaBase: {
                    ...(c.climaBase || {}),
                    conditionKey,
                    updatedAt: new Date().toISOString(),
                  },
                }
              : c
          )
        );

        try {
          const rpcRes = await submitWeatherReportRpc({
            playerId: currentUserId,
            clubId,
            conditionKey,
          });

          const awarded = Number(rpcRes?.gems_awarded) || 0;
          if (currentUserId && awarded > 0) {
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === currentUserId
                  ? { ...p, gems: (Number(p.gems) || 0) + awarded }
                  : p
              )
            );
            setGemLedger((prev) => [
              {
                id: `lg-${Date.now()}`,
                type: 'credit',
                amount: awarded,
                title: 'Reporte de estado en sede',
                date: formatPeruDate(new Date(), false) || 'Hoy',
                detail: `Estado actualizado (${conditionKey})`,
              },
              ...prev,
            ]);
          }
          if (rpcRes?.message) {
            showToast(rpcRes.message, awarded > 0 ? 'success' : 'info');
          }

          if (conditionKey === 'lluvia' || conditionKey === 'llovizna') {
            const clubObj = clubs.find((c) => c.id === clubId);
            const nowMs = Date.now();
            const in3hMs = nowMs + 3 * 3600 * 1000;
            const affectedIds = new Set();
            (challengesRef.current || []).forEach((ch) => {
              if (ch.status !== 'SCHEDULED' && ch.status !== 'IN_PLAY') return;
              if (ch.clubId !== clubId && ch.clubName !== clubObj?.name) return;
              const rawTs = ch.scheduledIso || ch.scheduledAt;
              const ts = rawTs ? new Date(rawTs).getTime() : 0;
              if (ts >= nowMs - 3600 * 1000 && ts <= in3hMs) {
                if (ch.playerAId && ch.playerAId !== currentUserId) affectedIds.add(ch.playerAId);
                if (ch.playerBId && ch.playerBId !== currentUserId) affectedIds.add(ch.playerBId);
              }
            });
            if (affectedIds.size > 0) {
              sendPushNotification({
                targetPlayerIds: resolvePushRecipients(Array.from(affectedIds), playersRef.current),
                title: `🌧️ Aviso de lluvia en ${clubObj?.shortName || 'tu sede'}`,
                message: 'Reportan cancha mojada ahora. Abre Retos para reprogramar limpio o ver otra sede seca.',
                path: '/',
              });
            }
          }
        } catch (err) {
          console.error('[TOTAL TENIS] Error en reporte de clima:', err);
          const clubObj = clubs.find((c) => c.id === clubId);
          if (clubObj) {
            upsertCloudClub({
              ...clubObj,
              climaBase: { ...(clubObj.climaBase || {}), conditionKey },
            }).catch(() => {});
          }
          showToast('Estado de cancha actualizado.', 'info');
        }
      });
    },
    [requireAuth, currentUserId, clubs, showToast]
  );

  const handleDeductGemsForUnlock = useCallback(
    async ({ gemsCost, patchPlayer, ledgerTitle, ledgerDetail }) => {
      if (!requireAuth('canjear Gemas')) return;
      if (!currentUserId) return;
      const target = playersRef.current.find((p) => p.id === currentUserId);
      if (!target) return;

      const cost = Math.max(0, Number(gemsCost) || 0);
      const nextGems = Math.max(0, (Number(target.gems) || 0) - cost);
      const extraPatch =
        typeof patchPlayer === 'function' ? patchPlayer(target) : patchPlayer || {};
      const updated = { ...target, gems: nextGems, ...extraPatch };

      setPlayers((prev) => prev.map((p) => (p.id === currentUserId ? updated : p)));

      try {
        await upsertCloudPlayer(updated);
      } catch (err) {
        console.error('[TOTAL TENIS] Error guardando canje de gemas:', err);
      }

      if (cost > 0) {
        appendGemLedger(
          {
            type: 'debit',
            amount: cost,
            title: ledgerTitle,
            detail: ledgerDetail,
          },
          currentUserId
        );
      }
    },
    [requireAuth, currentUserId, appendGemLedger]
  );

  const handleRequestVipUpgrade = useCallback(
    ({ playerId }) => {
      if (!requireAuth('solicitar el Pase Socio VIP')) return;
      handleUpdatePlayer(playerId, { vipStatus: 'PENDING_PAYMENT' });
    },
    [requireAuth, handleUpdatePlayer]
  );

  const handleAdminApproveVip = useCallback(
    async (playerId, enableVip, bonusGems = 0) => {
      const target = playersRef.current.find((p) => p.id === playerId);
      if (!target) return;

      const updated = {
        ...target,
        isVip: enableVip,
        vipStatus: enableVip ? 'ACTIVE' : 'STANDARD',
        gems: (Number(target.gems) || 0) + (enableVip ? bonusGems : 0),
      };
      setPlayers((prev) => prev.map((p) => (p.id === playerId ? updated : p)));

      try {
        await upsertCloudPlayer(updated);
        if (enableVip && bonusGems > 0) {
          appendGemLedger(
            {
              type: 'credit',
              amount: bonusGems,
              title: 'Activación Pase Socio VIP',
              detail: 'Bono mensual acreditado',
            },
            playerId
          );
        }
        sendPushNotification({
          targetPlayerIds: resolvePushRecipients([playerId], playersRef.current),
          title: enableVip ? '¡Bienvenido a Socio VIP!' : 'Actualización de membresía',
          message: enableVip
            ? `Tu Pase Socio VIP está activo con +${bonusGems} Gemas acreditadas.`
            : 'Tu membresía VIP fue actualizada por el Comité.',
          path: '/',
        });
      } catch (err) {
        console.error('[TOTAL TENIS] Error aprobando VIP:', err);
      }

      showToast(
        enableVip
          ? `Pase Socio VIP activado (+${bonusGems} Gemas acreditadas).`
          : 'Membresía VIP desactivada.',
        'success'
      );
    },
    [appendGemLedger, showToast]
  );

  const handleRegisterComplete = useCallback(
    async (newPlayer) => {
      if (!newPlayer?.id) return;
      const cleanPlayer = {
        ...newPlayer,
        whatsapp: normalizePeruPhone(newPlayer.whatsapp || ''),
        isDemo: false,
      };
      setPlayers((prev) =>
        mergeListById(prev, cleanPlayer, true).sort(
          (a, b) => (Number(b.points) || 0) - (Number(a.points) || 0)
        )
      );
      setCurrentUserId(cleanPlayer.id);
      setTutorParentId(cleanPlayer.isTutelado ? cleanPlayer.tutorId : cleanPlayer.id);
      setIsAdminSession(Boolean(cleanPlayer.isAdmin));
      setActiveTab('perfil');
      linkOneSignalUser(cleanPlayer.id);
      requestPushPermission();

      try {
        await upsertCloudPlayer(cleanPlayer);
        if (Number(cleanPlayer.gems) > 0) {
          appendGemLedger(
            {
              type: 'credit',
              amount: Number(cleanPlayer.gems),
              title: 'Bono de bienvenida',
              detail: 'Registro en TOTAL TENIS',
            },
            cleanPlayer.id
          );
        }
      } catch (err) {
        console.error('[TOTAL TENIS] Error guardando nuevo jugador:', err);
      }

      // Correo automático de bienvenida (protegido a máx. 50/día para blindar 250/día de claves)
      if (cleanPlayer.email && !cleanPlayer.isDemo && !cleanPlayer.isTutelado) {
        const initCat = PlayersData.getCategoryByPoints(cleanPlayer.points)?.name || '5ª Categoría';
        fetch('/api/welcome-email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanPlayer.email,
            name: cleanPlayer.name,
            categoryName: initCat,
            points: cleanPlayer.points,
          }),
        }).catch(() => {});
      }

      try {
        if (!window.localStorage.getItem(TUTORIAL_STORAGE_KEY)) {
          window.setTimeout(() => setTutorialOpen(true), 650);
        }
      } catch {
        // continuar
      }
    },
    [appendGemLedger]
  );

  const handleLogout = useCallback(async () => {
    triggerHaptic('medium');
    clearSavedLocalSession();
    await signOutCloudAccount();
    setCurrentUserId(null);
    setTutorParentId(null);
    setIsAdminSession(false);
    setSandboxEmulating(false);
    setActivePartner(null);
    setQuickChallengeRival(null);
    setGemLedger([]);
    setDismissedIncomingIds([]);
    setDismissedScoreIds([]);
    setInspectPlayerId(null);
    setAdminModalOpen(false);
    setPartnerModalOpen(false);
    setSupportModalOpen(false);
    setRafflesModalOpen(false);
    setActiveTab((prev) => (prev === 'perfil' ? 'retos' : prev));
    showToast('Sesión cerrada. Puedes volver a entrar cuando quieras.', 'info');
  }, [showToast]);

  const popupChallenger = popupChallenge
    ? players.find((p) => p.id === popupChallenge.playerAId)
    : null;

  const scoreProposer = scoreConfirmChallenge
    ? players.find((p) => p.id === scoreConfirmChallenge.proposedBy)
    : null;
  const scoreWinner = scoreConfirmChallenge
    ? players.find((p) => p.id === scoreConfirmChallenge.winnerId)
    : null;
  const scoreIsJudgeSubmitted = Boolean(scoreConfirmChallenge?.liveScore?._meta?.judgeSubmitted);

  const popupChallengerPhone = getEffectiveContactPhone(popupChallenger, players);
  const popupWaText = popupChallenger?.isTutelado
    ? `Hola ${popupChallenger.tutorName || 'Padre/Madre'}, recibí el reto de ${popupChallenger.name} en TOTAL TENIS para ${popupChallenge?.clubName || ''} (${popupChallenge?.dateLabel || ''} ${popupChallenge?.timeLabel || ''}). ¿Coordinamos otra hora o sede?`
    : `Hola ${popupChallenger?.name || ''}, recibí tu reto en TOTAL TENIS para ${popupChallenge?.clubName || ''} (${popupChallenge?.dateLabel || ''} ${popupChallenge?.timeLabel || ''}). ¿Coordinamos otra hora o sede?`;

  return (
    <div className={`tt-app-viewport ${theme === 'light' ? 'is-light' : 'is-dark'}`}>
      {/* 1. SPLASH SCREEN / BIENVENIDA */}
      {showSplash && (
        <SplashScreen
          theme={theme}
          isFirstVisit={isFirstVisit}
          sponsorsConfig={sponsorsConfig}
          onFinish={handleFinishSplash}
          onComplete={handleFinishSplash}
          onEnterApp={handleFinishSplash}
        />
      )}

      {/* 2. CABECERA SUPERIOR EN FLUJO REAL + MENÚ LATERAL (3 RAYITAS) */}
      <HeaderAndDrawer
        currentUser={currentUser}
        theme={theme}
        sunlightMode={sunlightMode}
        activeTab={activeTab}
        unreadNoticesCount={unreadNoticesCount}
        sponsorsConfig={sponsorsConfig}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleSunlight={() => {}}
        onNavigateTab={handleSelectTab}
        onOpenProShop={() => setProShopModal({ open: true, mode: 'shop' })}
        onOpenShop={() => setProShopModal({ open: true, mode: 'shop' })}
        onOpenGemsVault={() => setProShopModal({ open: true, mode: 'vault' })}
        onOpenVault={() => setProShopModal({ open: true, mode: 'vault' })}
        onOpenNotices={(tab = 'notificaciones') => setNoticesModal({ open: true, tab })}
        onOpenVipScale={(tab = 'vip') => setVipScaleModal({ open: true, tab })}
        onOpenStories={(payload = null) => setStoriesModal({ open: true, payload })}
        onOpenAuth={openAuthSheet}
        onOpenPartnerPortal={() => {
          if (activePartner || effectiveIsAdmin) setPartnerModalOpen(true);
          else openAuthSheet('partner');
        }}
        onOpenLegal={(section = 'reclamaciones') => setLegalModal({ open: true, section })}
        onOpenTutorial={() => setTutorialOpen(true)}
        onOpenSupport={() => setSupportModalOpen(true)}
        onSecretAdminTrigger={() => setAdminModalOpen(true)}
        onLogout={handleLogout}
      />

      {/* 3. CINTA SUPERIOR AISLADA */}
      <SlimTickerBar
        onSelectTab={handleSelectTab}
        onOpenMaster={() => handleOpenTournamentsAt('master')}
        onOpenShop={() => setProShopModal({ open: true, mode: 'shop' })}
        onOpenRaffles={() => setRafflesModalOpen(true)}
      />

      {/* 3B. INDICADOR PERSISTENTE DE VISTA (MODO ADMIN vs VISTA JUGADOR) */}
      {hasAdminAuthority && (
        <div className="tt-admin-mode-shell" role="status" aria-live="polite">
          <div className={`tt-admin-mode-bar ${sandboxEmulating ? 'is-player-view' : 'is-admin-view'}`}>
            <div className="tt-amb-left">
              <span className="tt-amb-dot" aria-hidden="true" />
              <span className="tt-amb-txt">
                {sandboxEmulating ? (
                  <>
                    <b>VISTA JUGADOR</b> · {currentUser ? currentUser.name.split(' ')[0] : 'Visitante'}
                  </>
                ) : (
                  <>
                    <b>MODO ADMIN</b> · Solo tú ves controles
                  </>
                )}
              </span>
            </div>

            <div className="tt-amb-actions">
              <button
                type="button"
                className="tt-amb-btn is-toggle"
                onClick={() => {
                  triggerHaptic('medium');
                  const nextEmul = !sandboxEmulating;
                  setSandboxEmulating(nextEmul);
                  showToast(
                    nextEmul
                      ? 'Vista Jugador activada: ahora ves exactamente lo mismo que un jugador normal.'
                      : 'Modo Admin restaurado: controles de administrador visibles.',
                    'info'
                  );
                }}
              >
                {sandboxEmulating ? 'Volver Admin' : 'Ver Jugador'}
              </button>
              <button
                type="button"
                className="tt-amb-btn is-suite"
                onClick={() => {
                  triggerHaptic('light');
                  setAdminModalOpen(true);
                }}
              >
                Suite
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. CONTENEDOR CENTRAL SCROLLABLE */}
      <main ref={scrollContainerRef} className="tt-main-scroll">
        <div className="tt-main-inner">
          <div key={activeTab} className="tt-view-transition">
            {activeTab === 'retos' && (
              <RetosView
                players={activePlayers}
                clubs={activeClubs}
                challenges={challenges}
                currentUser={currentUser}
                isAdmin={effectiveIsAdmin}
                theme={theme}
                sunlightMode={sunlightMode}
                sponsorsConfig={sponsorsConfig}
                openCourtSlots={sponsorsConfig?.openCourtSlots || []}
                openCourtModalSignal={openCourtModalSignal}
                onConsumeOpenCourtSignal={() => setOpenCourtModalSignal(0)}
                onPublishOpenSlot={handlePublishOpenSlot}
                onCancelOpenSlot={handleCancelOpenSlot}
                onClaimOpenSlot={handleClaimOpenSlot}
                onFairCancelChallenge={handleFairCancelChallenge}
                onRainShieldAction={handleRainShieldAction}
                onTrackSponsorImpression={handleTrackSponsorImpression}
                onTrackSponsorClick={handleTrackSponsorClick}
                quickChallengeRival={quickChallengeRival}
                onConsumeQuickChallenge={handleConsumeQuickChallenge}
                onCreateChallenge={handleCreateChallenge}
                onUpdateChallenge={handleUpdateChallenge}
                onFinalizeMatch={handleFinalizeMatch}
                onConfirmProposedScore={handleConfirmProposedScore}
                onDisputeProposedScore={handleDisputeProposedScore}
                onOpenPlayerProfile={(p) => setInspectPlayerId(p.id)}
                onOpenStoriesWithMatch={(payload) => setStoriesModal({ open: true, payload })}
                onOpenAuth={openAuthSheet}
                onGoToTournaments={handleOpenTournamentsAt}
                onNotify={showToast}
              />
            )}

            {activeTab === 'ranking' && (
              <RankingView
                players={activePlayers}
                clubs={activeClubs}
                challenges={challenges}
                seasonSnapshots={seasonSnapshots}
                currentUser={currentUser}
                theme={theme}
                sunlightMode={sunlightMode}
                pendingRankReveal={pendingRankReveal}
                onRankRevealComplete={handleCompleteRankReveal}
                onOpenPlayerProfile={(p) => setInspectPlayerId(p.id)}
                onOpenHeadToHead={(rival) =>
                  setH2hModal({ open: true, playerA: currentUser, playerB: rival })
                }
                onQuickChallenge={handleQuickChallengeFromAnywhere}
                onGoToTournaments={handleOpenTournamentsAt}
              />
            )}

            {activeTab === 'torneos' && (
              <TorneosView
                players={players}
                clubs={clubs}
                tournaments={tournaments}
                seasonSnapshots={seasonSnapshots}
                currentUser={currentUser}
                isAdmin={effectiveIsAdmin}
                initialSubTab={torneosInitialSubTab}
                theme={theme}
                sunlightMode={sunlightMode}
                eventAnnouncement={sponsorsConfig?.eventAnnouncement || null}
                sponsorsConfig={sponsorsConfig}
                deepLinkTournamentId={deepLinkTournamentId}
                deepLinkCategoryId={deepLinkCategoryId}
                deepLinkPrivateCode={deepLinkPrivateCode}
                openOfficialCreatorSignal={openOfficialCreatorSignal}
                onConsumeTournamentDeepLink={() => {
                  setDeepLinkTournamentId(null);
                  setDeepLinkCategoryId(null);
                  setDeepLinkPrivateCode('');
                  if (
                    typeof window !== 'undefined' &&
                    (window.location.search.includes('sala=') ||
                      window.location.search.includes('torneo='))
                  ) {
                    window.history.replaceState(null, '', window.location.pathname);
                  }
                }}
                onRequestTournamentInscription={handleRequestTournamentInscription}
                onCancelTournamentInscription={handleCancelTournamentInscription}
                onAdminApproveInscription={handleAdminApproveTournamentPayment}
                onAdminRejectInscription={handleAdminRejectTournamentPayment}
                onAdminUpdateBracketResult={handleAdminUpdateBracketResult}
                onTournamentMatchOfficialResult={handleTournamentMatchOfficialResult}
                onSaveTournament={handleSaveTournament}
                onPatchTournamentAtomic={handlePatchTournamentAtomic}
                onDeleteTournament={handleDeleteTournament}
                onSaveEventAnnouncement={handleSaveEventAnnouncement}
                onPreviewEventAnnouncement={(draft) => setPreviewEventAnnouncement(draft)}
                onSaveMasterRewards={(cfg) => persistSponsorsMetaPatch({ masterRewardsConfig: cfg })}
                onOpenPlayerProfile={(p) => setInspectPlayerId(p.id)}
                onOpenHeadToHead={(rival) =>
                  setH2hModal({ open: true, playerA: currentUser, playerB: rival })
                }
                onOpenStoriesWithMatch={(payload) => setStoriesModal({ open: true, payload })}
                onOpenAuth={openAuthSheet}
                onNotify={showToast}
              />
            )}

            {activeTab === 'sedes' && (
              <SedesView
                clubs={activeClubs}
                coaches={coaches}
                currentUser={currentUser}
                theme={theme}
                sunlightMode={sunlightMode}
                onReportClubWeather={handleReportClubWeather}
                onUnlockMasterclassVideo={({ videoId, gemsCost, title }) =>
                  handleDeductGemsForUnlock({
                    gemsCost,
                    patchPlayer: (p) => ({
                      unlockedVideos: Array.from(new Set([...(p.unlockedVideos || []), videoId])),
                    }),
                    ledgerTitle: `Masterclass: ${title}`,
                    ledgerDetail: 'Video en cancha desbloqueado',
                  })
                }
                onOpenPartnerPortal={() => {
                  if (activePartner || effectiveIsAdmin) setPartnerModalOpen(true);
                  else openAuthSheet('partner');
                }}
                onOpenVipCard={() => setVipScaleModal({ open: true, tab: 'vip' })}
                onOpenAuth={openAuthSheet}
                onNotify={showToast}
              />
            )}

            {activeTab === 'perfil' && (
              <PerfilView
                player={currentUser}
                currentUser={currentUser}
                players={activePlayers}
                clubs={activeClubs}
                challenges={challenges}
                seasonSnapshots={seasonSnapshots}
                theme={theme}
                sunlightMode={sunlightMode}
                readOnly={false}
                activeTutorParent={activeTutorParent}
                pauseRequests={sponsorsConfig?.pauseRequests || []}
                onRequestPauseShield={handleRequestPauseShield}
                onOpenRaffles={() => setRafflesModalOpen(true)}
                onUpdateProfile={handleUpdatePlayer}
                onCreateTutelado={handleCreateTutelado}
                onSwitchActiveProfile={handleSwitchActiveProfile}
                onStartEmancipation={handleStartEmancipation}
                onUnlockScenario={({ scenarioId, gemsCost }) =>
                  handleDeductGemsForUnlock({
                    gemsCost,
                    patchPlayer: (p) => ({
                      unlockedScenarios: Array.from(
                        new Set([...(p.unlockedScenarios || ['default']), scenarioId])
                      ),
                    }),
                    ledgerTitle: 'Fondo de Perfil',
                    ledgerDetail: `Escenario "${scenarioId}" desbloqueado`,
                  })
                }
                onOpenVipCard={() => setVipScaleModal({ open: true, tab: 'vip' })}
                onOpenHeadToHead={(rival) =>
                  setH2hModal({ open: true, playerA: currentUser, playerB: rival })
                }
                onOpenStoriesWithMatch={(payload) => setStoriesModal({ open: true, payload })}
                onQuickChallenge={handleQuickChallengeFromAnywhere}
                onOpenAuth={openAuthSheet}
                onNotify={showToast}
              />
            )}
          </div>

          <InstitutionalFooter
            sponsorsConfig={sponsorsConfig}
            onNavigateTab={(tabId) => {
              if (tabId === 'torneos') handleOpenTournamentsAt('master');
              else handleSelectTab(tabId);
            }}
            onOpenProShop={(mode) => setProShopModal({ open: true, mode })}
            onOpenVipScale={(tab) => setVipScaleModal({ open: true, tab })}
            onOpenStories={() => setStoriesModal({ open: true, payload: null })}
            onOpenNews={(tab) => setNoticesModal({ open: true, tab })}
            onOpenPartnerPortal={() => {
              if (activePartner || effectiveIsAdmin) setPartnerModalOpen(true);
              else openAuthSheet('partner');
            }}
            onOpenLegal={(section) => setLegalModal({ open: true, section })}
            onOpenTutorial={() => setTutorialOpen(true)}
            onOpenSupport={() => setSupportModalOpen(true)}
            onOpenRaffles={() => setRafflesModalOpen(true)}
            onNotify={showToast}
          />
        </div>
      </main>

      {/* 5. BARRA DE NAVEGACIÓN INFERIOR (SELLADA INTACTA) */}
      <BottomDock
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onReselectActiveTab={scrollMainToTop}
        challengesCount={incomingPendingChallenges.length + pendingScoreConfirmations.length}
        liveMatchesCount={liveMatchesCount}
        activeTournamentsCount={activeTournamentsCount}
        theme={theme}
        sunlightMode={sunlightMode}
      />

      {/* MODAL DE RECUPERACIÓN REAL DE CONTRASEÑA (AL ABRIR EL ENLACE DEL CORREO) */}
      <ModalPortal
        isOpen={passwordRecoveryOpen}
        onClose={() => {
          if (!savingRecoveryPass) setPasswordRecoveryOpen(false);
        }}
        title="Crea tu Nueva Contraseña"
        subtitle="Acceso verificado desde tu correo · TOTAL TENIS"
        icon={<IconBadge name="shield" variant="emerald" size={38} />}
        isAuthLayer
      >
        <form onSubmit={handleSaveNewRecoveryPassword} className="tt-recovery-form">
          <p className="tt-recovery-copy">
            Tu enlace de recuperación fue validado correctamente. Escribe tu nueva contraseña para
            actualizar tu cuenta de TOTAL TENIS.
          </p>

          <label className="tt-recovery-field">
            <span>Nueva contraseña (mín. 6 caracteres)</span>
            <input
              type={showRecoveryPass ? 'text' : 'password'}
              className="tt-input"
              value={newRecoveryPass}
              onChange={(e) => setNewRecoveryPass(e.target.value)}
              placeholder="Escribe tu nueva clave"
              autoComplete="new-password"
              required
            />
          </label>

          <label className="tt-recovery-field">
            <span>Confirma tu nueva contraseña</span>
            <input
              type={showRecoveryPass ? 'text' : 'password'}
              className="tt-input"
              value={confirmRecoveryPass}
              onChange={(e) => setConfirmRecoveryPass(e.target.value)}
              placeholder="Repite la nueva clave"
              autoComplete="new-password"
              required
            />
          </label>

          <button
            type="button"
            className="tt-btn tt-btn-ghost tt-btn-sm"
            onClick={() => setShowRecoveryPass((v) => !v)}
          >
            {showRecoveryPass ? 'Ocultar contraseñas' : 'Ver contraseñas'}
          </button>

          <button
            type="submit"
            disabled={savingRecoveryPass}
            className="tt-btn tt-btn-primary"
            style={{ width: '100%' }}
          >
            {savingRecoveryPass ? 'Guardando nueva clave...' : 'Guardar Nueva Contraseña'}
          </button>
        </form>
      </ModalPortal>

      {/* MODAL DE FICHA DE RIVAL — 100% SOLO LECTURA */}
      <ModalPortal
        isOpen={Boolean(inspectedPlayer)}
        onClose={() => setInspectPlayerId(null)}
        title={inspectedPlayer?.name || 'Ficha de Jugador'}
        subtitle={
          inspectedPlayer
            ? `${PlayersData.getCategoryByPoints(inspectedPlayer.points).name} · ${
                inspectedPlayer.clubName || 'Independiente'
              }`
            : ''
        }
        icon={<IconBadge name="users" variant="emerald" size={38} />}
        isWide
      >
        {inspectedPlayer && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {currentUser && currentUser.id !== inspectedPlayer.id && (
              <div className="tt-rival-seg-bar">
                <span className="tt-rival-seg-active">Perfil & Bio</span>
                <button
                  type="button"
                  className="tt-rival-seg-btn"
                  onClick={() => {
                    const target = inspectedPlayer;
                    setInspectPlayerId(null);
                    setH2hModal({ open: true, playerA: currentUser, playerB: target });
                  }}
                >
                  Cara a Cara (H2H) →
                </button>
              </div>
            )}

            <PerfilView
              player={inspectedPlayer}
              currentUser={null}
              players={activePlayers}
              clubs={activeClubs}
              challenges={challenges}
              seasonSnapshots={seasonSnapshots}
              theme={theme}
              sunlightMode={sunlightMode}
              readOnly={true}
              onOpenHeadToHead={
                currentUser && currentUser.id !== inspectedPlayer.id
                  ? (rival) => {
                      setInspectPlayerId(null);
                      setH2hModal({ open: true, playerA: currentUser, playerB: rival });
                    }
                  : undefined
              }
              onQuickChallenge={
                !currentUser || currentUser.id !== inspectedPlayer.id
                  ? handleQuickChallengeFromAnywhere
                  : undefined
              }
              onOpenAuth={openAuthSheet}
              onNotify={showToast}
            />
          </div>
        )}
      </ModalPortal>

      {/* POP-UP AUTOMÁTICO DE RETO ENTRANTE */}
      <ModalPortal
        isOpen={Boolean(popupChallenge)}
        onClose={() => {
          if (popupChallenge) {
            setDismissedIncomingIds((prev) => [...prev, popupChallenge.id]);
          }
        }}
        title="¡Tienes un Nuevo Desafío!"
        subtitle="Confirmación oficial de partido · TOTAL TENIS"
        icon={<IconBadge name="challenge" variant="emerald" size={38} />}
        isTopLayer
      >
        {popupChallenge && (
          <div className="tt-incoming-popup-stack">
            <div className="tt-ip-rival-card">
              <SmartImage
                src={popupChallenger?.avatar}
                alt={popupChallenger?.name || 'Retador'}
                initials={popupChallenger?.name || 'TT'}
                style={{
                  width: 60,
                  height: 60,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  objectPosition: 'center top',
                  border: '2.5px solid #00DC7D',
                }}
              />
              <div>
                <strong>{popupChallenger?.name || 'Un rival del circuito'}</strong>
                <span>
                  {popupChallenge.clubName} · {popupChallenge.dateLabel} ·{' '}
                  {popupChallenge.timeLabel}
                </span>
                <small>
                  {popupChallenge.mode === 'Amistoso'
                    ? 'Partido Amistoso'
                    : 'Partido Oficial por puntos'}
                </small>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="tt-btn tt-btn-primary"
                onClick={() => {
                  if (Engine.isChallengeExpiredWithoutResult(popupChallenge)) {
                    triggerHaptic('warning');
                    showToast('La hora de este desafío ya venció. Coordina un nuevo reto.', 'warning');
                    setDismissedIncomingIds((prev) => [...prev, popupChallenge.id]);
                    return;
                  }
                  const conflict = Engine.findScheduleConflict(challenges, {
                    challengerId: currentUser?.id,
                    rivalId: popupChallenge.playerAId,
                    targetIso: popupChallenge.scheduledIso || popupChallenge.scheduledAt,
                    excludeChallengeId: popupChallenge.id,
                    blockMinutes: 90,
                    onlyConfirmedForSelf: true,
                  });
                  if (conflict.conflict) {
                    triggerHaptic('warning');
                    const c = conflict.challenge;
                    showToast(
                      conflict.who === 'self'
                        ? `No puedes aceptar: ya tienes un partido programado a esa hora (${c.dateLabel} · ${c.timeLabel}).`
                        : `Tu rival ya tiene otro partido confirmado a esa hora (${c.dateLabel} · ${c.timeLabel}).`,
                      'warning'
                    );
                    return;
                  }
                  triggerHaptic('success');
                  handleUpdateChallenge(popupChallenge.id, { status: 'SCHEDULED' });
                  setDismissedIncomingIds((prev) => [...prev, popupChallenge.id]);
                  requestPushPermission();
                  showToast('¡Desafío aceptado! Ya aparece en la Cartelera.', 'success');
                }}
              >
                Aceptar Desafío Ahora
              </button>

              {popupChallengerPhone && (
                <a
                  href={buildWhatsappLink(popupChallengerPhone, popupWaText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tt-btn tt-btn-secondary"
                  onClick={() => setDismissedIncomingIds((prev) => [...prev, popupChallenge.id])}
                >
                  <TTIcon name="whatsapp" size={17} />
                  {popupChallenger?.isTutelado
                    ? 'Contraproponer vía WhatsApp Tutor'
                    : 'Contraproponer Hora / Sede por WhatsApp'}
                </a>
              )}

              <button
                type="button"
                className="tt-btn tt-btn-ghost tt-btn-sm"
                onClick={() => setDismissedIncomingIds((prev) => [...prev, popupChallenge.id])}
              >
                Revisar más tarde
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* POP-UP DE DOBLE CONFIRMACIÓN DE MARCADOR (JUGADOR O ÁRBITRO) */}
      <ModalPortal
        isOpen={Boolean(scoreConfirmChallenge)}
        onClose={() => {
          if (scoreConfirmChallenge) {
            setDismissedScoreIds((prev) => [...prev, scoreConfirmChallenge.id]);
          }
        }}
        title={scoreIsJudgeSubmitted ? 'Revisión de Marcador (Árbitro)' : 'Confirma el Marcador'}
        subtitle={
          scoreIsJudgeSubmitted
            ? 'Validación requerida por ambos jugadores'
            : 'Validación oficial entre ambos jugadores'
        }
        icon={<IconBadge name="trophy" variant="emerald" size={38} />}
        isTopLayer
      >
        {scoreConfirmChallenge && (
          <div className="tt-incoming-popup-stack">
            <div className="tt-ip-rival-card">
              <div style={{ width: '100%' }}>
                <strong>
                  {scoreIsJudgeSubmitted
                    ? `El Árbitro (${scoreProposer?.name || scoreConfirmChallenge.judgeName || 'Oficial'}) cerró el partido`
                    : `${scoreProposer?.name || 'Tu rival'} cargó el resultado`}
                </strong>
                <span>
                  {scoreConfirmChallenge.clubName} · Marcador:{' '}
                  <b style={{ color: '#00DC7D' }}>{scoreConfirmChallenge.scoreSummary}</b>
                </span>
                <small>
                  Ganador registrado: {scoreWinner?.name || 'Por confirmar'} ·{' '}
                  {isScoreReadyForAutoConfirm(scoreConfirmChallenge)
                    ? 'Plazo de 24h cumplido (listo para validar)'
                    : `Auto-validación en ${hoursLeftForAutoConfirm(scoreConfirmChallenge)}h`}
                </small>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="tt-btn tt-btn-primary"
                disabled={busyActionId === scoreConfirmChallenge.id}
                onClick={() => handleConfirmProposedScore(scoreConfirmChallenge)}
              >
                {busyActionId === scoreConfirmChallenge.id
                  ? 'Confirmando puntos...'
                  : 'Confirmar Marcador Oficial'}
              </button>

              {(scoreIsJudgeSubmitted || scoreConfirmChallenge.proposedBy !== currentUser?.id) && (
                <button
                  type="button"
                  className="tt-btn tt-btn-secondary"
                  disabled={busyActionId === scoreConfirmChallenge.id}
                  onClick={() => handleDisputeProposedScore(scoreConfirmChallenge)}
                >
                  No estoy de acuerdo · Impugnar
                </button>
              )}

              <button
                type="button"
                className="tt-btn tt-btn-ghost tt-btn-sm"
                onClick={() =>
                  setDismissedScoreIds((prev) => [...prev, scoreConfirmChallenge.id])
                }
              >
                Revisar después
              </button>
            </div>
          </div>
        )}
      </ModalPortal>

      {/* MODAL DE IMPUGNACIÓN CON MOTIVO OBLIGATORIO (CONGELA EN REVISIÓN) */}
      <RetosDisputeModal
        challenge={disputeModalTarget}
        playerA={
          disputeModalTarget
            ? players.find((p) => p.id === disputeModalTarget.playerAId)
            : null
        }
        playerB={
          disputeModalTarget
            ? players.find((p) => p.id === disputeModalTarget.playerBId)
            : null
        }
        proposerName={
          disputeModalTarget
            ? players.find((p) => p.id === disputeModalTarget.proposedBy)?.name || ''
            : ''
        }
        isSubmitting={isSubmittingDispute}
        onSubmitDispute={handleSubmitDisputeWithReason}
        onClose={() => setDisputeModalTarget(null)}
      />

      {/* LOS 10 MODALES GLOBALES */}
      <ProShopAndGemsModal
        isOpen={proShopModal.open}
        initialMode={proShopModal.mode}
        onClose={() => setProShopModal((s) => ({ ...s, open: false }))}
        currentUser={currentUser}
        isAdmin={effectiveIsAdmin}
        products={products}
        clubs={activeClubs}
        gemLedger={gemLedger}
        theme={theme}
        onProductsUpdated={setProducts}
        onProShopRedeem={async ({ productId, gemsSpent, productName, ledgerEntry }) => {
          await handleDeductGemsForUnlock({
            gemsCost: gemsSpent,
            patchPlayer: {},
            ledgerTitle: `Pro Shop: ${productName}`,
            ledgerDetail: 'Canje en Almacén TOTAL TENIS',
          });
          if (currentUser?.id && Number(gemsSpent) > 0) {
            const existingOrders = Array.isArray(sponsorsConfigRef.current?.proShopOrders)
              ? sponsorsConfigRef.current.proShopOrders
              : [];
            const newOrder = {
              id: `ord-${Date.now()}`,
              productId: productId || '',
              productName: productName || 'Canje Pro Shop',
              playerId: currentUser.id,
              playerName: currentUser.name,
              playerWhatsapp: currentUser.whatsapp || '',
              gemsSpent: Number(gemsSpent) || 0,
              detail: ledgerEntry?.detail || 'Almacén TOTAL TENIS',
              status: 'PENDING',
              createdAt: new Date().toISOString(),
            };
            await persistSponsorsMetaPatch({
              proShopOrders: [newOrder, ...existingOrders].slice(0, 120),
            });
          }
        }}
        onSubmitCashbackClaim={handleSubmitCashbackClaim}
        onOpenRaffles={() => setRafflesModalOpen(true)}
        onOpenVipCard={() => setVipScaleModal({ open: true, tab: 'vip' })}
        onOpenAuth={openAuthSheet}
        onNotify={showToast}
      />

      <HeadToHeadModal
        isOpen={h2hModal.open}
        onClose={() => setH2hModal((s) => ({ ...s, open: false }))}
        initialPlayerA={h2hModal.playerA}
        initialPlayerB={h2hModal.playerB}
        currentUser={currentUser}
        players={activePlayers}
        clubs={activeClubs}
        challenges={challenges}
        theme={theme}
        onQuickChallenge={handleQuickChallengeFromAnywhere}
        onOpenStoriesWithMatch={(payload) => setStoriesModal({ open: true, payload })}
        onOpenPlayerProfile={(p) => setInspectPlayerId(p.id)}
      />

      <StoriesStudioModal
        isOpen={storiesModal.open}
        onClose={() => setStoriesModal({ open: false, payload: null })}
        initialPayload={storiesModal.payload}
        currentUser={currentUser}
        players={activePlayers}
        clubs={activeClubs}
        challenges={challenges}
        theme={theme}
        onNotify={showToast}
      />

      <NoticesAndNewsModal
        isOpen={noticesModal.open}
        initialTab={noticesModal.tab}
        onClose={() => setNoticesModal((s) => ({ ...s, open: false }))}
        currentUser={currentUser}
        players={activePlayers}
        clubs={activeClubs}
        challenges={challenges}
        tournaments={tournaments}
        notices={notices}
        openCourtSlots={sponsorsConfig?.openCourtSlots || []}
        onOpenOpenCourtBoard={() => {
          setActiveTab('retos');
          setOpenCourtModalSignal((s) => s + 1);
          scrollMainToTop();
        }}
        onAcceptChallenge={(ch) => {
          handleUpdateChallenge(ch.id, { status: 'SCHEDULED' });
          showToast('¡Desafío confirmado en Cartelera!', 'success');
        }}
        onDeclineChallenge={(ch) => {
          handleUpdateChallenge(ch.id, { status: 'DECLINED' });
          showToast('Desafío declinado.', 'info');
        }}
        onMarkAllRead={() => setNotices((prev) => prev.map((n) => ({ ...n, read: true })))}
        onNavigateTab={handleSelectTab}
        onNotify={showToast}
      />

      <VipCardAndScaleModal
        isOpen={vipScaleModal.open}
        initialTab={vipScaleModal.tab}
        onClose={() => setVipScaleModal((s) => ({ ...s, open: false }))}
        currentUser={currentUser}
        clubs={activeClubs}
        theme={theme}
        onRequestVipUpgrade={handleRequestVipUpgrade}
        onOpenAuth={openAuthSheet}
        onNotify={showToast}
      />

      <LegalAndComplianceModal
        isOpen={legalModal.open}
        initialSection={legalModal.section}
        onClose={() => setLegalModal((s) => ({ ...s, open: false }))}
        currentUser={currentUser}
        complaints={complaints}
        onOpenAuth={openAuthSheet}
        onSubmitComplaint={async (record) => {
          if (!requireAuth('registrar una reclamación')) return;
          try {
            const saved = await submitOfficialComplaintRpc({
              playerId: currentUser?.id || null,
              fullName: record.fullName || record.name || currentUser?.name || 'Consumidor',
              docType: record.docType || 'DNI',
              docNumber: record.docNumber || '',
              email: record.email || currentUser?.email || '',
              phone: record.phone || currentUser?.whatsapp || '',
              claimType: record.claimType || record.type || 'Reclamo',
              amount: record.amount || '',
              detail: record.detail || record.description || '',
              consumerRequest: record.consumerRequest || record.request || '',
            });
            setComplaints((prev) => [saved || record, ...prev]);
          } catch {
            setComplaints((prev) => [record, ...prev]);
          }
        }}
        onNotify={showToast}
      />

      <PartnerStudioModal
        isOpen={partnerModalOpen}
        onClose={() => setPartnerModalOpen(false)}
        partner={activePartner}
        players={activePlayers}
        clubs={clubs}
        coaches={coaches}
        theme={theme}
        onSaveCoachChanges={(updatedCoach) => {
          if (updatedCoach?.id) {
            setCoaches((prev) => mergeListById(prev, updatedCoach, false));
          }
        }}
        onSaveClubChanges={(clubId, updatedClub) => {
          if (clubId && updatedClub) {
            setClubs((prev) =>
              prev.map((c) => (c.id === clubId ? { ...c, ...updatedClub } : c))
            );
          }
        }}
        onUpdateClubWeather={handleReportClubWeather}
        onNotify={showToast}
      />

      <AdminSuiteModal
        isOpen={adminModalOpen}
        onClose={() => setAdminModalOpen(false)}
        isUnlockedInitially={hasAdminAuthority}
        players={players}
        clubs={clubs}
        challenges={challenges}
        tournaments={tournaments}
        complaints={complaints}
        seasonSnapshots={seasonSnapshots}
        sponsorsConfig={sponsorsConfig}
        pauseRequests={sponsorsConfig?.pauseRequests || []}
        inactivityAppliedMonths={sponsorsConfig?.inactivityAppliedMonths || {}}
        cashbackClaims={sponsorsConfig?.cashbackClaims || []}
        proShopOrders={sponsorsConfig?.proShopOrders || []}
        onAdminResolveCashbackClaim={handleAdminResolveCashbackClaim}
        onAdminResolveProShopOrder={handleAdminResolveProShopOrder}
        onAdminToggleComplaintStatus={handleAdminToggleComplaintStatus}
        onAdminRespondPauseRequest={handleAdminRespondPauseRequest}
        onAdminApplyMonthlyInactivity={handleAdminApplyMonthlyInactivity}
        onUnlockAdminSession={(val) => {
          setIsAdminSession(Boolean(val));
          if (!val) setSandboxEmulating(false);
        }}
        onSwitchSandboxUser={(p) => {
          setCurrentUserId(p.id);
          setTutorParentId(p.isTutelado ? p.tutorId : p.id);
          const emulateRealPlayer = !Boolean(p.isAdmin);
          setSandboxEmulating(emulateRealPlayer);
          setDismissedIncomingIds([]);
          setDismissedScoreIds([]);
          showToast(
            emulateRealPlayer
              ? `Vista Jugador Real activa: viendo la app exactamente como ${p.name} (sin privilegios Admin).`
              : `Volviste a tu cuenta Administradora (${p.name}).`,
            'info'
          );
        }}
        onAdminUpdatePlayer={handleUpdatePlayer}
        onAdminDeletePlayer={async (pid) => {
          setPlayers((prev) => prev.filter((p) => p.id !== pid));
          if (currentUserId === pid) {
            clearSavedLocalSession();
            setCurrentUserId(null);
          }
          // Limpiar al jugador eliminado de solicitudes pendientes y categorías aún no sorteadas (#39)
          const touchedTourneys = [];
          tournamentsRef.current = tournamentsRef.current.map((t) => {
            const pro = getTournamentProConfig(t);
            let changed = false;
            const nextCats = pro.categories.map((c) => {
              const hasPend = (c.pendingPaymentIds || []).includes(pid);
              const hasPart = !c.drawLocked && (c.participantsIds || []).includes(pid);
              if (!hasPend && !hasPart) return c;
              changed = true;
              return {
                ...c,
                pendingPaymentIds: (c.pendingPaymentIds || []).filter((id) => id !== pid),
                participantsIds: hasPart
                  ? (c.participantsIds || []).filter((id) => id !== pid)
                  : c.participantsIds,
              };
            });
            if (!changed) return t;
            const updatedT = {
              ...t,
              participantsIds: Array.from(new Set(nextCats.flatMap((c) => c.participantsIds || []))),
              pendingPaymentIds: Array.from(new Set(nextCats.flatMap((c) => c.pendingPaymentIds || []))),
              bracketResults: { ...(t.bracketResults || {}), _pro: { ...pro, categories: nextCats } },
            };
            touchedTourneys.push(updatedT);
            return updatedT;
          });
          if (touchedTourneys.length > 0) setTournaments(tournamentsRef.current);
          try {
            await deleteCloudPlayer(pid);
            await Promise.all(touchedTourneys.map((ut) => upsertCloudTournament(ut)));
          } catch (err) {
            console.error('[TOTAL TENIS] Error eliminando jugador:', err);
          }
          showToast('Cuenta eliminada definitivamente.', 'info');
        }}
        onAdminPurgeDemoPlayers={async () => {
          try {
            const removed = await purgeDemoPlayers();
            setPlayers((prev) => prev.filter((p) => !p.isDemo));
            showToast(`Se limpiaron ${removed} cuentas de prueba.`, 'success');
          } catch {
            showToast('No se pudieron limpiar las cuentas de prueba.', 'warning');
          }
        }}
        onAdminApproveVip={handleAdminApproveVip}
        onAdminApproveTournamentPayment={handleAdminApproveTournamentPayment}
        onAdminRejectTournamentPayment={handleAdminRejectTournamentPayment}
        onOpenOfficialTournamentCreator={() => {
          setAdminModalOpen(false);
          handleOpenTournamentsAt('gira');
          setOpenOfficialCreatorSignal((n) => n + 1);
        }}
        onAdminCreateTournament={async (newT) => {
          tournamentsRef.current = [newT, ...tournamentsRef.current];
          setTournaments(tournamentsRef.current);
          try {
            await upsertCloudTournament(newT);
          } catch (err) {
            console.error('[TOTAL TENIS] Error creando torneo:', err);
          }
        }}
        onAdminCloseSeason={async (nextSnap) => {
          setSeasonSnapshots(nextSnap);
          try {
            await saveCloudSetting('season_snapshots', nextSnap);
          } catch {
            // continuar
          }
        }}
        onAdminResetFloorPoints={handleAdminResetFloorPoints}
        onAdminResolveDispute={async (chId, action, payload = {}) => {
          const target = challengesRef.current.find((c) => c.id === chId);
          if (!target) return;
          const resolutionNote = String(payload?.adminNote || '').trim();

          if (action === 'CANCEL' || action === 'DISMISS') {
            await handleUpdateChallenge(
              chId,
              {
                status: 'DECLINED',
                adminResolutionNote:
                  resolutionNote || 'Marcador desestimado y encuentro anulado por el Comité.',
              },
              { forceAdmin: true }
            );
            sendPushNotification({
              targetPlayerIds: resolvePushRecipients(
                [target.playerAId, target.playerBId],
                playersRef.current
              ),
              title: 'Resolución del Comité · Partido anulado',
              message:
                resolutionNote ||
                `El Comité desestimó la disputa del encuentro en ${target.clubName} sin impacto en puntos.`,
              path: '/',
            });
            showToast('Marcador desestimado. Partido anulado sin impacto en puntos.', 'info');
            return;
          }

          if (action === 'REOPEN') {
            const nowIso = new Date().toISOString();
            const { dateText, timeText } = formatDynamicDateAndTime(nowIso);
            await handleUpdateChallenge(
              chId,
              {
                status: 'SCHEDULED',
                scheduledIso: nowIso,
                dateLabel: dateText,
                timeLabel: timeText,
                disputeNote: '',
                disputeInfo: null,
                proposedBy: '',
                scoreSummary: '',
                winnerId: null,
                liveScore: {
                  ...Engine.createEmptyLiveScore(),
                  _meta: {
                    reopenedByAdminAt: nowIso,
                  },
                },
                adminResolutionNote: resolutionNote || 'Reabierto como Programado por el Comité.',
              },
              { forceAdmin: true }
            );
            sendPushNotification({
              targetPlayerIds: resolvePushRecipients(
                [target.playerAId, target.playerBId],
                playersRef.current
              ),
              title: 'Partido reabierto por el Comité',
              message: `El partido en ${target.clubName} volvió a estado PROGRAMADO con ventana nueva de 6 h para cargar el resultado acordado.`,
              path: '/',
            });
            showToast('Partido reabierto en estado Programado (ventana nueva de 6 h).', 'success');
            return;
          }

          if (action === 'CORRECT') {
            const pA = playersRef.current.find((p) => p.id === target.playerAId);
            const pB = playersRef.current.find((p) => p.id === target.playerBId);
            if (!pA || !pB) return;

            const isOfficial = target.mode !== 'Amistoso';
            const isWalkover = Boolean(payload?.isWalkover);
            const walkoverWinnerSide = payload?.walkoverWinnerSide || null;
            const correctedScore = payload?.liveScore || Engine.createEmptyLiveScore();

            let eloRes;
            if (isOfficial) {
              eloRes = Engine.calculateOfficialMatchElo({
                playerA: pA,
                playerB: pB,
                liveScore: correctedScore,
                challenges,
                totalActivePlayers: Math.max(playersRef.current.length, 130),
                isWalkover,
                walkoverWinnerSide,
                refDate: target.scheduledIso || target.scheduledAt,
                challengeId: target.id,
              });
              if (!eloRes.ok) {
                showToast(eloRes.error || 'Marcador corregido inválido.', 'warning');
                return;
              }
            } else {
              const ev = Engine.evaluateMatchScore(correctedScore);
              if (!isWalkover && (!ev.valid || !ev.finished)) {
                showToast(ev.error || 'Marcador corregido inválido.', 'warning');
                return;
              }
              eloRes = {
                ok: true,
                winnerSide: isWalkover ? walkoverWinnerSide : ev.winnerSide,
                summary: isWalkover ? 'W.O.' : ev.summary,
                deltaA: 0,
                deltaB: 0,
                newPointsA: pA.points,
                newPointsB: pB.points,
              };
            }

            await applyOfficialMatchResult({
              challenge: {
                ...target,
                adminResolutionNote:
                  resolutionNote || `Marcador corregido por el Comité (${eloRes.summary}).`,
              },
              winnerSide: eloRes.winnerSide,
              summary: eloRes.summary,
              deltaA: eloRes.deltaA,
              deltaB: eloRes.deltaB,
              newPointsA: eloRes.newPointsA,
              newPointsB: eloRes.newPointsB,
              liveScore: {
                ...correctedScore,
                _meta: {
                  ...(target.liveScore?._meta || {}),
                  adminResolutionNote:
                    resolutionNote || `Marcador corregido por el Comité (${eloRes.summary}).`,
                },
              },
              isWalkover,
              autoJumpToRanking: false,
            });
            showToast(
              `Disputa resuelta con marcador oficial corregido: ${eloRes.summary}.`,
              'success'
            );
            return;
          }

          if (action === 'CONFIRM') {
            const meta = target.liveScore?._meta || {};
            const winnerSide = meta.winnerSide || (target.winnerId === target.playerAId ? 'A' : 'B');
            await applyOfficialMatchResult({
              challenge: {
                ...target,
                adminResolutionNote:
                  resolutionNote || 'Marcador propuesto confirmado por el Comité.',
              },
              winnerSide,
              summary: target.scoreSummary,
              deltaA: target.eloDeltaA,
              deltaB: target.eloDeltaB,
              newPointsA: meta.newPointsA,
              newPointsB: meta.newPointsB,
              liveScore: {
                ...(target.liveScore || {}),
                _meta: {
                  ...meta,
                  adminResolutionNote:
                    resolutionNote || 'Marcador propuesto confirmado por el Comité.',
                },
              },
              isWalkover: Boolean(meta.isWalkover),
              autoJumpToRanking: false,
            });
            showToast('Marcador propuesto confirmado oficialmente por el Comité.', 'success');
          }
        }}
        onAdminToggleClubActive={async (clubId, nextActive) => {
          const target = clubs.find((c) => c.id === clubId);
          if (!target) return;
          const updated = { ...target, active: nextActive };
          setClubs((prev) => prev.map((c) => (c.id === clubId ? updated : c)));
          try {
            await upsertCloudClub(updated);
          } catch {
            // continuar
          }
        }}
        onAdminSaveRaffles={handleSaveRafflesConfig}
        onAdminRunRaffleDraw={handleAdminRunRaffleDraw}
        onAdminSaveSponsors={async (cfg) => {
          const clean = normalizeSponsorsConfig(cfg);
          await persistSponsorsMetaPatch({
            titleSponsorActive: clean.titleSponsorActive,
            titleSponsorName: clean.titleSponsorName,
            titleSponsorUrl: clean.titleSponsorUrl,
            weatherSponsorActive: clean.weatherSponsorActive,
            weatherSponsorName: clean.weatherSponsorName,
            raffleSponsorActive: clean.raffleSponsorActive,
            rafflePrizeText: clean.rafflePrizeText,
            campaigns: clean.campaigns,
          });
        }}
        onPreviewSponsorInterstitial={(campaign) => {
          setAdminModalOpen(false);
          setPreviewSponsorCampaign(campaign);
        }}
        onAdminPurgeArchivedMatches={async () => {
          const finishedIds = challenges.filter((c) => c.status === 'FINISHED').map((c) => c.id);
          setChallenges((prev) => prev.filter((c) => c.status !== 'FINISHED'));
          await Promise.all(finishedIds.map((id) => deleteCloudChallenge(id).catch(() => {})));
        }}
        onNotify={showToast}
      />

      <OnboardingTutorialModal
        isOpen={tutorialOpen}
        onClose={() => setTutorialOpen(false)}
        onNavigateTab={handleSelectTab}
      />

      <SupportBotModal
        isOpen={supportModalOpen}
        onClose={() => setSupportModalOpen(false)}
        currentUser={currentUser}
        theme={theme}
        onNavigateTab={(tabId) => {
          if (tabId === 'torneos') handleOpenTournamentsAt('master');
          else handleSelectTab(tabId);
        }}
        onOpenProShop={(mode) => setProShopModal({ open: true, mode })}
        onOpenVipScale={(tab) => setVipScaleModal({ open: true, tab })}
        onOpenLegal={(section) => setLegalModal({ open: true, section })}
        onOpenPartnerPortal={() => {
          if (activePartner || effectiveIsAdmin) setPartnerModalOpen(true);
          else openAuthSheet('partner');
        }}
        onOpenAuth={openAuthSheet}
        onOpenTutorial={() => setTutorialOpen(true)}
      />

      <RafflesPlayerModal
        isOpen={rafflesModalOpen}
        onClose={() => setRafflesModalOpen(false)}
        rafflesConfig={sponsorsConfig?.rafflesConfig || null}
        currentUser={currentUser}
        players={players}
        challenges={challenges}
        theme={theme}
        onEnterRaffle={handleEnterRaffle}
        onOpenVipCard={() => setVipScaleModal({ open: true, tab: 'vip' })}
        onOpenAuth={openAuthSheet}
        onNotify={showToast}
      />

      {/* AUTH AL FINAL DEL ÁRBOL + CAPA MÁXIMA isAuthLayer */}
      <AuthAndOnboardingModal
        isOpen={authModal.open}
        initialMode={authModal.mode}
        isAuthLayer={true}
        onClose={() => setAuthModal((s) => ({ ...s, open: false }))}
        players={players}
        clubs={activeClubs}
        onLoginSuccess={(p) => {
          if (!p?.id) return;
          setPlayers((prev) => mergeListById(prev, p, false));
          setCurrentUserId(p.id);
          setTutorParentId(p.isTutelado ? p.tutorId : p.id);
          setIsAdminSession(Boolean(p.isAdmin));
          setSandboxEmulating(false);
          linkOneSignalUser(p.id);
          requestPushPermission();
        }}
        onRegisterComplete={handleRegisterComplete}
        onResetPassword={(playerId, newPass) => handleUpdatePlayer(playerId, { password: newPass })}
        onPartnerLoginSuccess={(partnerObj) => {
          setActivePartner(partnerObj);
          setPartnerModalOpen(true);
        }}
        onOpenLegalModal={(section) => setLegalModal({ open: true, section })}
        onNotify={showToast}
      />

      {/* POP-UP GIGANTE DE CAMPEONATO / EVENTO IMPORTANTE (ESTILO CLASH ROYALE · TODOS LO VEN) */}
      <EventAnnouncementModal
        announcement={sponsorsConfig?.eventAnnouncement || null}
        previewAnnouncement={previewEventAnnouncement}
        isSuppressed={Boolean(
          showSplash ||
            authModal.open ||
            passwordRecoveryOpen ||
            adminModalOpen ||
            partnerModalOpen ||
            popupChallenge ||
            scoreConfirmChallenge ||
            disputeModalTarget ||
            tutorialOpen ||
            supportModalOpen ||
            rafflesModalOpen
        )}
        onClosePreview={() => setPreviewEventAnnouncement(null)}
        onNavigateAction={handleEventAnnouncementAction}
        onVisibilityChange={setEventAnnouncementOpen}
      />

      {/* PATROCINADOR NIVEL 3: INTERSTICIAL PANTALLA COMPLETA (SOCIOS VIP EXENTOS) */}
      <SponsorInterstitialModal
        sponsorsConfig={sponsorsConfig}
        isVip={Boolean(currentUser?.isVip)}
        isSuppressed={Boolean(
          showSplash ||
            eventAnnouncementOpen ||
            authModal.open ||
            passwordRecoveryOpen ||
            adminModalOpen ||
            partnerModalOpen ||
            popupChallenge ||
            scoreConfirmChallenge ||
            disputeModalTarget ||
            tutorialOpen ||
            supportModalOpen ||
            rafflesModalOpen
        )}
        previewCampaign={previewSponsorCampaign}
        onClosePreview={() => setPreviewSponsorCampaign(null)}
        onOpenVipCard={() => setVipScaleModal({ open: true, tab: 'vip' })}
        onTrackImpression={handleTrackSponsorImpression}
        onTrackClick={handleTrackSponsorClick}
      />

      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={`tt-global-toast is-${toast.type}`}
          onClick={() => setToast(null)}
        >
          <span className="tt-toast-dot" aria-hidden="true" />
          <span>{toast.message}</span>
        </div>
      )}


      {false && sandboxEmulating && hasAdminAuthority && currentUser && (
        <div className="tt-sandbox-emul-pill" role="status">
          <span className="tt-sandbox-dot" aria-hidden="true" />
          <span className="tt-sandbox-txt">
            Vista real: <b>{currentUser.name.split(' ')[0]}</b>
          </span>
          <button
            type="button"
            className="tt-sandbox-btn"
            onClick={() => {
              triggerHaptic('light');
              setAdminModalOpen(true);
            }}
          >
            Suite
          </button>
          <button
            type="button"
            className="tt-sandbox-btn is-exit"
            onClick={() => {
              triggerHaptic('medium');
              setSandboxEmulating(false);
              showToast('Saliste de Vista Jugador Real. Privilegios Admin restaurados.', 'info');
            }}
          >
            Salir
          </button>
        </div>
      )}

      {!cloudSynced && (
        <div className="tt-cloud-sync-pill" aria-hidden="true">
          Sincronizando en vivo...
        </div>
      )}

      <style>{`
        .tt-app-viewport {
          position: fixed;
          inset: 0;
          height: 100dvh;
          width: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          background: var(--tt-bg, #160428);
          color: var(--tt-text, #FAF9F5);
        }
        .tt-recovery-form {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .tt-recovery-copy {
          margin: 0;
          font-size: 0.82rem;
          line-height: 1.45;
          color: var(--tt-text-muted);
        }
        .tt-recovery-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
          font-size: 0.76rem;
          font-weight: 800;
        }
        .tt-slim-ticker-bar {
          flex-shrink: 0;
          padding: 0 10px 6px;
          display: flex;
          justify-content: center;
          z-index: 20;
        }
        .tt-slim-ticker-btn {
          width: 100%;
          max-width: var(--tt-container-max, 760px);
          min-height: 29px;
          padding: 4px 12px;
          border-radius: 999px;
          background: rgba(0, 220, 125, 0.11);
          border: 1px solid rgba(0, 220, 125, 0.32);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          color: var(--tt-text);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          font-size: 0.71rem;
          font-weight: 800;
          white-space: nowrap;
          overflow: hidden;
          transition: transform 160ms cubic-bezier(0.22, 1.35, 0.36, 1);
        }
        .tt-slim-ticker-btn:active {
          transform: scale(0.98);
        }
        .tt-app-viewport.is-light .tt-slim-ticker-btn {
          background: #1E0734;
          border-color: #1E0734;
          color: #FAF9F5;
        }
        .tt-ticker-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #00DC7D;
          flex-shrink: 0;
        }
        .tt-ticker-text {
          overflow: hidden;
          text-overflow: ellipsis;
          animation: ttTickerFade 300ms ease;
        }
        @keyframes ttTickerFade {
          from { opacity: 0; transform: translateY(3px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .tt-main-scroll {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
        }
        .tt-main-inner {
          max-width: var(--tt-container-max, 760px);
          margin: 0 auto;
          padding: 6px 12px calc(108px + env(safe-area-inset-bottom, 0px));
        }
        .tt-view-transition {
          animation: ttViewFadeIn 220ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        @keyframes ttViewFadeIn {
          from { opacity: 0; transform: translateY(5px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .tt-rival-seg-bar {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px;
          padding: 4px;
          border-radius: 14px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
        }
        .tt-rival-seg-active {
          min-height: 36px;
          border-radius: 10px;
          background: #1E0734;
          color: #00DC7D;
          font-size: 0.76rem;
          font-weight: 900;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .tt-rival-seg-btn {
          min-height: 36px;
          border-radius: 10px;
          color: var(--tt-text);
          font-size: 0.76rem;
          font-weight: 800;
        }
        .tt-incoming-popup-stack {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .tt-ip-rival-card {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 13px;
          border-radius: 16px;
          background: var(--tt-surface-2);
          border: 1px solid rgba(0, 220, 125, 0.35);
        }
        .tt-ip-rival-card strong {
          display: block;
          font-size: 0.96rem;
        }
        .tt-ip-rival-card span {
          display: block;
          font-size: 0.76rem;
          color: var(--tt-text-muted);
          margin-top: 2px;
        }
        .tt-ip-rival-card small {
          display: inline-block;
          margin-top: 4px;
          font-size: 0.68rem;
          font-weight: 800;
          color: #00DC7D;
        }
        .tt-global-toast {
          position: fixed;
          left: 50%;
          top: calc(env(safe-area-inset-top, 0px) + 12px);
          transform: translateX(-50%);
          z-index: 9999;
          max-width: min(92vw, 440px);
          padding: 10px 16px;
          border-radius: 999px;
          background: rgba(20, 4, 36, 0.92);
          backdrop-filter: blur(18px) saturate(160%);
          -webkit-backdrop-filter: blur(18px) saturate(160%);
          color: #FAF9F5;
          border: 1px solid rgba(0, 220, 125, 0.52);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 14px 32px rgba(0, 0, 0, 0.45);
          display: inline-flex;
          align-items: center;
          gap: 9px;
          font-size: 0.78rem;
          font-weight: 800;
          cursor: pointer;
          animation: ttToastDrop 240ms cubic-bezier(0.22, 1.32, 0.36, 1);
        }
        .tt-global-toast.is-warning {
          border-color: #E5C16C;
        }
        .tt-global-toast.is-warning .tt-toast-dot {
          background: #E5C16C;
        }
        .tt-toast-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #00DC7D;
          flex-shrink: 0;
        }

        .tt-sandbox-emul-pill {
          position: fixed;
          left: 12px;
          bottom: calc(env(safe-area-inset-bottom, 0px) + 86px);
          z-index: 65;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 5px 8px 5px 10px;
          border-radius: 999px;
          background: rgba(18, 4, 34, 0.92);
          border: 1px solid rgba(56, 189, 248, 0.62);
          box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45);
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          color: #E0F2FE;
          font-size: 0.68rem;
          font-weight: 700;
        }
        .tt-sandbox-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #38BDF8;
          flex-shrink: 0;
        }
        .tt-sandbox-txt b { color: #FFFFFF; font-weight: 900; }
        .tt-sandbox-btn {
          padding: 3px 8px;
          border-radius: 999px;
          background: rgba(56, 189, 248, 0.2);
          border: 1px solid rgba(56, 189, 248, 0.45);
          color: #BAE6FD;
          font-size: 0.64rem;
          font-weight: 900;
          cursor: pointer;
        }
        .tt-sandbox-btn.is-exit {
          background: rgba(239, 68, 68, 0.2);
          border-color: rgba(248, 113, 113, 0.5);
          color: #FECACA;
        }

        .tt-cloud-sync-pill {
          position: fixed;
          right: 12px;
          bottom: calc(env(safe-area-inset-bottom, 0px) + 86px);
          z-index: 40;
          padding: 5px 10px;
          border-radius: 999px;
          background: rgba(20, 4, 36, 0.85);
          border: 1px solid rgba(0, 220, 125, 0.35);
          color: #7CF5C0;
          font-size: 0.66rem;
          font-weight: 800;
          pointer-events: none;
        }
        @keyframes ttToastDrop {
          from { opacity: 0; transform: translate(-50%, -14px); }
          to { opacity: 1; transform: translate(-50%, 0); }
        }
        .tt-card,
        .tt-torneos-view button:not(:disabled) {
          transition:
            transform 175ms cubic-bezier(0.22, 1.38, 0.36, 1),
            box-shadow 220ms ease,
            border-color 200ms ease;
        }

        /* INDICADOR PERSISTENTE MODO ADMIN / VISTA JUGADOR (EN FLUJO REAL) */
        .tt-admin-mode-shell {
          flex-shrink: 0;
          padding: 0 10px 6px;
          display: flex;
          justify-content: center;
          z-index: 21;
        }
        .tt-admin-mode-bar {
          width: 100%;
          max-width: var(--tt-container-max, 760px);
          min-height: 32px;
          padding: 4px 8px 4px 11px;
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 0.69rem;
          font-weight: 700;
          box-sizing: border-box;
        }
        .tt-admin-mode-bar.is-admin-view {
          background: linear-gradient(90deg, rgba(245, 158, 11, 0.22) 0%, rgba(30, 7, 52, 0.94) 100%);
          border: 1px solid rgba(245, 158, 11, 0.65);
          color: #FEF3C7;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
        }
        .tt-app-viewport.is-light .tt-admin-mode-bar.is-admin-view {
          background: linear-gradient(90deg, #FEF3C7 0%, #FFFBEB 100%);
          border-color: #D97706;
          color: #78350F;
          box-shadow: 0 3px 10px rgba(180, 83, 9, 0.14);
        }
        .tt-admin-mode-bar.is-player-view {
          background: linear-gradient(90deg, rgba(14, 165, 233, 0.24) 0%, rgba(18, 4, 34, 0.94) 100%);
          border: 1px solid rgba(56, 189, 248, 0.68);
          color: #E0F2FE;
        }
        .tt-app-viewport.is-light .tt-admin-mode-bar.is-player-view {
          background: linear-gradient(90deg, #E0F2FE 0%, #F0F9FF 100%);
          border-color: #0284C7;
          color: #0C4A6E;
        }
        .tt-amb-left {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          min-width: 0;
        }
        .tt-amb-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          flex-shrink: 0;
          background: #F59E0B;
          box-shadow: 0 0 8px rgba(245, 158, 11, 0.9);
        }
        .tt-admin-mode-bar.is-player-view .tt-amb-dot {
          background: #38BDF8;
          box-shadow: 0 0 8px rgba(56, 189, 248, 0.9);
        }
        .tt-amb-txt {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tt-amb-txt b {
          font-weight: 900;
          letter-spacing: 0.04em;
        }
        .tt-amb-actions {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          flex-shrink: 0;
        }
        .tt-amb-btn {
          min-height: 24px;
          padding: 0 9px;
          border-radius: 999px;
          font-size: 0.64rem;
          font-weight: 900;
          cursor: pointer;
          white-space: nowrap;
          transition: transform 110ms ease;
        }
        .tt-amb-btn:active {
          transform: scale(0.94);
        }
        .tt-admin-mode-bar.is-admin-view .tt-amb-btn.is-toggle {
          background: rgba(245, 158, 11, 0.25);
          border: 1px solid rgba(251, 191, 36, 0.6);
          color: #FEF3C7;
        }
        .tt-app-viewport.is-light .tt-admin-mode-bar.is-admin-view .tt-amb-btn.is-toggle {
          background: #FFFFFF;
          border-color: #D97706;
          color: #92400E;
        }
        .tt-admin-mode-bar.is-admin-view .tt-amb-btn.is-suite {
          background: #F59E0B;
          color: #1A1002;
        }
        .tt-admin-mode-bar.is-player-view .tt-amb-btn.is-toggle {
          background: #0284C7;
          color: #FFFFFF;
        }
        .tt-admin-mode-bar.is-player-view .tt-amb-btn.is-suite {
          background: rgba(56, 189, 248, 0.22);
          border: 1px solid rgba(56, 189, 248, 0.55);
          color: #BAE6FD;
        }
        .tt-app-viewport.is-light .tt-admin-mode-bar.is-player-view .tt-amb-btn.is-suite {
          background: #FFFFFF;
          border-color: #0284C7;
          color: #0369A1;
        }

        .tt-torneos-view button:not(:disabled):active {
          transform: scale(0.95);
        }
      `}</style>
    </div>
  );
}
