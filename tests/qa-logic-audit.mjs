#!/usr/bin/env node
/* ==========================================================================
   TOTAL TENIS · AUDITORÍA AUTOMÁTICA DE REGLAS DE NEGOCIO (BLOQUE 3)
   Ejecutar desde la raíz del repositorio:
     node tests/qa-logic-audit.mjs
   ========================================================================== */
import assert from 'node:assert/strict';
import {
  PRE_MATCH_UPLOAD_GRACE_MINUTES,
  WEEKLY_GEMS_CAP_STANDARD,
  WEEKLY_GEMS_CAP_VIP,
  WELCOME_RULES_CARDS,
  applyWeeklyGemsCap,
  computeMonthlyActivityStatus,
  computeWeeklyMatchGems,
  getCategoryFloorPoints,
  getPeruDateParts,
  getPeruMondayStartMs,
  getPreMatchUploadLock,
  isChallengeReadyForAutoClose24h,
} from '../src/utils/circuitLogicGuards.js';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✅ PASS · ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  ❌ FAIL · ${name}`);
    console.error(`     ${err?.message || err}`);
  }
}

console.log('\n🎾 TOTAL TENIS · Auditoría Lógica Automática (Bloque 3)\n');

/* 1. BLOQUEO PRE-PARTIDO (15 MIN ANTES · ADMIN BYPASS) */
test('Bloquea subida de marcador 2 horas antes del partido para jugador normal', () => {
  const now = new Date('2026-12-01T16:00:00-05:00').getTime();
  const ch = { status: 'SCHEDULED', scheduledIso: '2026-12-01T18:00:00-05:00' };
  const res = getPreMatchUploadLock(ch, false, now);
  assert.equal(res.locked, true);
  assert.ok(res.minutesRemaining >= 100);
});

test('Bloquea subida de marcador 30 min antes del partido para jugador normal', () => {
  const now = new Date('2026-12-01T17:30:00-05:00').getTime();
  const ch = { status: 'SCHEDULED', scheduledIso: '2026-12-01T18:00:00-05:00' };
  const res = getPreMatchUploadLock(ch, false, now);
  assert.equal(res.locked, true);
  assert.equal(res.minutesRemaining, 30 - PRE_MATCH_UPLOAD_GRACE_MINUTES);
});

test('Habilita subida de marcador desde 15 min antes del inicio', () => {
  const now = new Date('2026-12-01T17:46:00-05:00').getTime();
  const ch = { status: 'SCHEDULED', scheduledIso: '2026-12-01T18:00:00-05:00' };
  const res = getPreMatchUploadLock(ch, false, now);
  assert.equal(res.locked, false);
});

test('Admin conserva pase libre incluso horas antes del partido', () => {
  const now = new Date('2026-12-01T10:00:00-05:00').getTime();
  const ch = { status: 'SCHEDULED', scheduledIso: '2026-12-01T18:00:00-05:00' };
  const res = getPreMatchUploadLock(ch, true, now);
  assert.equal(res.locked, false);
});

/* 2. AUTO-CIERRE REAL 24 H (SILENCIO POSITIVO) */
test('No auto-cierra marcador propuesto antes de las 24 h', () => {
  const now = new Date('2026-12-02T17:00:00-05:00').getTime();
  const ch = {
    status: 'SCORE_PROPOSED',
    liveScore: { _meta: { proposedAt: '2026-12-01T18:00:00-05:00' } },
  };
  assert.equal(isChallengeReadyForAutoClose24h(ch, now), false);
});

test('Auto-cierra marcador propuesto exactamente al cumplir 24 h', () => {
  const now = new Date('2026-12-02T18:05:00-05:00').getTime();
  const ch = {
    status: 'SCORE_PROPOSED',
    liveScore: { _meta: { proposedAt: '2026-12-01T18:00:00-05:00' } },
  };
  assert.equal(isChallengeReadyForAutoClose24h(ch, now), true);
});

test('Nunca auto-cierra un partido impugnado (DISPUTED)', () => {
  const now = new Date('2026-12-10T18:05:00-05:00').getTime();
  const ch = {
    status: 'DISPUTED',
    liveScore: { _meta: { proposedAt: '2026-12-01T18:00:00-05:00' } },
  };
  assert.equal(isChallengeReadyForAutoClose24h(ch, now), false);
});

/* 3. REINICIO SEMANAL DE GEMAS (LUNES 00:00 PERÚ) + TOPE 25 / 65 */
test('Lunes 00:00 hora Perú reinicia el contador semanal a 0', () => {
  const sundayMatch = {
    id: 'm-sun',
    status: 'FINISHED',
    mode: 'Por puntos',
    playerAId: 'p1',
    playerBId: 'p2',
    finishedAt: '2026-11-29T23:50:00-05:00', // Domingo noche Perú
    liveScore: { _meta: { gemsAwardedByPlayer: { p1: 25 } } },
  };
  const mondayMorning = new Date('2026-11-30T00:05:00-05:00'); // Lunes 00:05 Perú
  const stats = computeWeeklyMatchGems('p1', [sundayMatch], false, mondayMorning);
  assert.equal(stats.used, 0);
  assert.equal(stats.remaining, WEEKLY_GEMS_CAP_STANDARD);
});

test('Tope semanal Estándar frena estrictamente en 25 Gemas', () => {
  const mon = new Date('2026-12-02T15:00:00-05:00');
  const prevMatches = [
    {
      id: 'm1',
      status: 'FINISHED',
      mode: 'Por puntos',
      playerAId: 'p1',
      playerBId: 'p2',
      finishedAt: '2026-11-30T19:00:00-05:00',
      liveScore: { _meta: { gemsAwardedByPlayer: { p1: 20 } } },
    },
  ];
  const res = applyWeeklyGemsCap(10, 'p1', prevMatches, false, mon);
  assert.equal(res.awarded, 5);
  assert.equal(res.capped, true);
  assert.equal(res.usedAfter, WEEKLY_GEMS_CAP_STANDARD);
  assert.equal(res.remainingAfter, 0);
});

test('Tope semanal VIP permite hasta 65 Gemas y frena exactamente en 65', () => {
  const wed = new Date('2026-12-02T15:00:00-05:00');
  const prevMatches = [
    {
      id: 'm1',
      status: 'FINISHED',
      mode: 'Por puntos',
      playerAId: 'p1',
      playerBId: 'p2',
      finishedAt: '2026-12-01T19:00:00-05:00',
      liveScore: { _meta: { gemsAwardedByPlayer: { p1: 50 } } },
    },
  ];
  const res = applyWeeklyGemsCap(25, 'p1', prevMatches, true, wed);
  assert.equal(res.awarded, 15);
  assert.equal(res.capped, true);
  assert.equal(res.usedAfter, WEEKLY_GEMS_CAP_VIP);
});

test('Partidos amistosos nunca consumen el tope semanal de Gemas', () => {
  const wed = new Date('2026-12-02T15:00:00-05:00');
  const friendly = {
    id: 'm-f',
    status: 'FINISHED',
    mode: 'Amistoso',
    playerAId: 'p1',
    playerBId: 'p2',
    finishedAt: '2026-12-01T19:00:00-05:00',
    liveScore: { _meta: { gemsAwardedByPlayer: { p1: 25 } } },
  };
  const stats = computeWeeklyMatchGems('p1', [friendly], false, wed);
  assert.equal(stats.used, 0);
});

/* 4. PISOS DE CATEGORÍA (RESET DE TEMPORADA + PROTECCIÓN INACTIVIDAD) */
test('Pisos oficiales de categoría: 5000 / 4000 / 3000 / 2000 / 1000 / 300 / 0', () => {
  assert.equal(getCategoryFloorPoints(5420), 5000);
  assert.equal(getCategoryFloorPoints(4010), 4000);
  assert.equal(getCategoryFloorPoints(3999), 3000);
  assert.equal(getCategoryFloorPoints(2010), 2000);
  assert.equal(getCategoryFloorPoints(1500), 1000);
  assert.equal(getCategoryFloorPoints(650), 300);
  assert.equal(getCategoryFloorPoints(150), 0);
});

/* 5. ACTIVIDAD MENSUAL · DÍA 21 · ANTI-ESCASEZ · ANTI-ESQUIVE · PISO PROTECTOR */
const makePool = (count, basePts = 2500) =>
  Array.from({ length: count }, (_, i) => ({
    id: `r-${i + 1}`,
    points: basePts + i * 20,
    isPaused: false,
    isTutorOnly: false,
  }));

test('Día 15 no dispara alerta de inactividad todavía', () => {
  const me = { id: 'me', points: 2500, isPaused: false };
  const pool = [me, ...makePool(10, 2400)];
  const st = computeMonthlyActivityStatus(me, pool, [], new Date('2026-12-15T12:00:00-05:00'));
  assert.equal(st.quota, 4);
  assert.equal(st.showDay21Alert, false);
});

test('Día 21 con >2,000 pts y 1/4 partidos activa alerta y proyecta -35 pts', () => {
  const me = { id: 'me', points: 2500, isPaused: false };
  const pool = [me, ...makePool(10, 2400)];
  const matches = [
    {
      id: 'm1',
      status: 'FINISHED',
      mode: 'Por puntos',
      playerAId: 'me',
      playerBId: 'r-1',
      finishedAt: '2026-12-05T18:00:00-05:00',
    },
  ];
  const st = computeMonthlyActivityStatus(me, pool, matches, new Date('2026-12-21T12:00:00-05:00'));
  assert.equal(st.showDay21Alert, true);
  assert.equal(st.remainingMatches, 3);
  assert.equal(st.projectedPenalty, 35);
});

test('Piso protector: jugador en 2,010 pts pierde máximo -10 pts (no baja de categoría)', () => {
  const me = { id: 'me', points: 2010, isPaused: false };
  const pool = [me, ...makePool(10, 2100)];
  const st = computeMonthlyActivityStatus(me, pool, [], new Date('2026-12-25T12:00:00-05:00'));
  assert.equal(st.projectedPenalty, 10);
  assert.equal(st.floorPoints, 2000);
});

test('Ventana Anti-Escasez (<6 rivales en ±1,200) baja cuota mensual de 4 a 2 partidos', () => {
  const me = { id: 'me', points: 4800, isPaused: false };
  const pool = [me, ...makePool(3, 4500), ...makePool(20, 1200)];
  const st = computeMonthlyActivityStatus(me, pool, [], new Date('2026-12-22T12:00:00-05:00'));
  assert.equal(st.isScarcityReduced, true);
  assert.equal(st.quota, 2);
});

test('Anti-Esquive: 2 retos oficiales en días distintos declinados/vencidos eximen penalidad', () => {
  const me = { id: 'me', points: 2600, isPaused: false };
  const pool = [me, ...makePool(10, 2500)];
  const chs = [
    { id: 'c1', status: 'DECLINED', mode: 'Por puntos', playerAId: 'me', playerBId: 'r-1', scheduledIso: '2026-12-04T18:00:00-05:00' },
    { id: 'c2', status: 'EXPIRED_NO_RESULT', mode: 'Por puntos', playerAId: 'me', playerBId: 'r-2', scheduledIso: '2026-12-09T18:00:00-05:00' },
  ];
  const st = computeMonthlyActivityStatus(me, pool, chs, new Date('2026-12-24T12:00:00-05:00'));
  assert.equal(st.antiDodgeExempt, true);
  assert.equal(st.projectedPenalty, 0);
  assert.equal(st.showDay21Alert, false);
});

test('Escudo de Pausa (isPaused: true) exime completamente de penalidad y alerta', () => {
  const me = { id: 'me', points: 3500, isPaused: true };
  const pool = [me, ...makePool(10, 3400)];
  const st = computeMonthlyActivityStatus(me, pool, [], new Date('2026-12-26T12:00:00-05:00'));
  assert.equal(st.projectedPenalty, 0);
  assert.equal(st.showDay21Alert, false);
});

test('Tarjetas de bienvenida contienen exactamente 4 reglas claras', () => {
  assert.equal(WELCOME_RULES_CARDS.length, 4);
  assert.ok(getPeruDateParts(new Date('2026-12-01T12:00:00-05:00')).day === 1);
  assert.ok(getPeruMondayStartMs(new Date('2026-12-01T12:00:00-05:00')) > 0);
});

console.log(`\nResultado final: ${passed} PASS / ${failed} FAIL\n`);
if (failed > 0) process.exit(1);
