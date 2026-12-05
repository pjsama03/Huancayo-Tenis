import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

/* ==========================================================================
   TOTAL TENIS · GUARDIÁN AUTOMÁTICO DE LÓGICA Y CONTRATOS (v2 · $0)
   Se ejecuta en cada push en GitHub Actions (~5 s) junto con `npm run build`.
   Valida:
   1. Motor ELO, sets, tie-breaks y ventana 6 h (tenisEngine.js)
   2. Topes semanales de Gemas y candado pre-partido (circuitLogicGuards.js)
   3. Escudo de Lluvia 2 caminos, Open-Meteo 5 días, pausa 7 días y GPS (rainShieldAndNative.js)
   4. Contratos anti-regresión en App.jsx, RetosView.jsx, SedesView.jsx, index.html y keepalive
   ========================================================================== */

const results = [];

async function runTest(id, name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ id, name, ok: true, ms: Date.now() - t0, detail: 'OK' });
    console.log(`✅ [${id}] ${name}`);
  } catch (err) {
    const msg = err?.message || String(err);
    results.push({ id, name, ok: false, ms: Date.now() - t0, detail: msg });
    console.error(`❌ [${id}] ${name} -> ${msg}`);
  }
}

function readRepoFile(relPath) {
  const full = path.join(ROOT, relPath);
  assert.ok(fs.existsSync(full), `Falta archivo requerido: ${relPath}`);
  return fs.readFileSync(full, 'utf8');
}

function toLimaHourKey(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });
  const hh = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hh}:00`;
}

async function loadProjectModule(relPath) {
  const absPath = path.resolve(ROOT, relPath);
  try {
    return await import(`file://${absPath}`);
  } catch {
    const esbuild = await import('esbuild');
    const built = await esbuild.build({
      entryPoints: [absPath],
      bundle: true,
      format: 'esm',
      platform: 'node',
      write: false,
      logLevel: 'silent',
    });
    const code = built.outputFiles[0].text;
    const b64 = Buffer.from(code, 'utf8').toString('base64');
    return await import(`data:text/javascript;base64,${b64}`);
  }
}

async function main() {
  const Engine = await loadProjectModule('src/utils/tenisEngine.js');
  const Guards = await loadProjectModule('src/utils/circuitLogicGuards.js');
  const Rain = await loadProjectModule('src/utils/rainShieldAndNative.js');

  /* ------------------------------------------------------------------------
     BLOQUE A: MOTOR DE TENIS Y ELO (tenisEngine.js)
     ------------------------------------------------------------------------ */
  await runTest('ENG-01', 'Bloqueo estricto de marcador imposible (7-7)', () => {
    const bad = {
      set1: { a: 7, b: 7, tbA: 0, tbB: 0, locked: true },
      set2: { a: 6, b: 3, tbA: 0, tbB: 0, locked: true },
      set3: { a: 0, b: 0, locked: false },
    };
    const ev = Engine.evaluateMatchScore(bad);
    assert.equal(ev.valid, false, 'Un set 7-7 nunca debe ser válido');
  });

  await runTest('ENG-02', 'Marcador oficial válido en 2 sets (6-4, 6-3)', () => {
    const good = {
      set1: { a: 6, b: 4, tbA: 0, tbB: 0, locked: true },
      set2: { a: 6, b: 3, tbA: 0, tbB: 0, locked: true },
      set3: { a: 0, b: 0, locked: false },
    };
    const ev = Engine.evaluateMatchScore(good);
    assert.equal(ev.valid, true);
    assert.equal(ev.finished, true);
    assert.equal(ev.winnerSide, 'A');
  });

  await runTest('ENG-03', 'Marcador oficial válido en Super Tie-Break (6-4, 4-6, 10-7)', () => {
    const stb = {
      set1: { a: 6, b: 4, tbA: 0, tbB: 0, locked: true },
      set2: { a: 4, b: 6, tbA: 0, tbB: 0, locked: true },
      set3: { a: 10, b: 7, locked: true },
    };
    const ev = Engine.evaluateMatchScore(stb);
    assert.equal(ev.valid, true);
    assert.equal(ev.finished, true);
    assert.equal(ev.winnerSide, 'A');
  });

  await runTest('ENG-04', 'Cálculo ELO oficial suma al ganador y resta al perdedor', () => {
    const pA = { id: 'pA', name: 'Ana', points: 1500, wins: 5, losses: 3, calibrationPlayed: 8 };
    const pB = { id: 'pB', name: 'Beto', points: 1500, wins: 5, losses: 3, calibrationPlayed: 8 };
    const score = {
      set1: { a: 6, b: 3, tbA: 0, tbB: 0, locked: true },
      set2: { a: 6, b: 4, tbA: 0, tbB: 0, locked: true },
      set3: { a: 0, b: 0, locked: false },
    };
    const res = Engine.calculateOfficialMatchElo({
      playerA: pA,
      playerB: pB,
      liveScore: score,
      challenges: [],
      totalActivePlayers: 130,
    });
    assert.equal(res.ok, true);
    assert.ok(res.deltaA > 0, `deltaA debería ser > 0, fue ${res.deltaA}`);
    assert.ok(res.deltaB < 0, `deltaB debería ser < 0, fue ${res.deltaB}`);
  });

  await runTest('ENG-05', 'Expiración 6 h sin resultado detectada correctamente', () => {
    const oldMatch = {
      id: 'ch-old',
      status: 'SCHEDULED',
      scheduledIso: new Date(Date.now() - 7 * 3600 * 1000).toISOString(),
    };
    const freshMatch = {
      id: 'ch-fresh',
      status: 'SCHEDULED',
      scheduledIso: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
    };
    assert.equal(Engine.isChallengeExpiredWithoutResult(oldMatch), true);
    assert.equal(Engine.isChallengeExpiredWithoutResult(freshMatch), false);
  });

  await runTest('ENG-06', 'Bloqueo estricto de incremento imposible (6-4 cerrado y 6-6 exige Tie-Break)', () => {
    assert.equal(Engine.canIncrementRegularGame({ a: 6, b: 4, locked: true }, 'A'), false);
    assert.equal(Engine.canIncrementRegularGame({ a: 6, b: 6, locked: false }, 'A'), false);
    assert.equal(Engine.canIncrementRegularGame({ a: 5, b: 5, locked: false }, 'A'), true);
  });

  /* ------------------------------------------------------------------------
     BLOQUE B: GUARDAS DE CIRCUITO (circuitLogicGuards.js)
     ------------------------------------------------------------------------ */
  await runTest('GRD-01', 'Candado pre-partido bloquea subir resultado 3 h antes', () => {
    const futureCh = {
      id: 'ch-fut',
      status: 'SCHEDULED',
      scheduledIso: new Date(Date.now() + 3 * 3600 * 1000).toISOString(),
    };
    const lock = Guards.getPreMatchUploadLock(futureCh, false);
    assert.equal(lock.locked, true);

    const nowCh = {
      id: 'ch-now',
      status: 'IN_PLAY',
      scheduledIso: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    };
    const open = Guards.getPreMatchUploadLock(nowCh, false);
    assert.equal(open.locked, false);
  });

  await runTest('GRD-02', 'Tope semanal de Gemas respeta límite Estándar y VIP', () => {
    const wkStd = Guards.computeWeeklyMatchGems('u1', [], false);
    const wkVip = Guards.computeWeeklyMatchGems('u1', [], true);
    assert.ok(wkStd.cap > 0, 'Cap estándar debe ser positivo');
    assert.ok(wkVip.cap >= wkStd.cap, 'Cap VIP debe ser >= Estándar');
    assert.equal(wkStd.remaining, wkStd.cap);
  });

  /* ------------------------------------------------------------------------
     BLOQUE C: ESCUDO DE LLUVIA HUANCAYO + OPEN-METEO 5 DÍAS + PAUSA 7 DÍAS
     ------------------------------------------------------------------------ */
  await runTest('RAIN-01', 'Open-Meteo interpreta lluvia activa + Memoria de Arcilla + atardecer de hoy', () => {
    const now = new Date();
    const times = [];
    const precip = [];
    const probs = [];
    const uvs = [];
    const winds = [];
    const temps = [];

    // Simular past_days=1 + forecast_days=5 (144 horas)
    const startMs = now.getTime() - 24 * 3600 * 1000;
    for (let h = 0; h < 144; h += 1) {
      const dt = new Date(startMs + h * 3600 * 1000);
      times.push(toLimaHourKey(dt));
      precip.push(h === 24 ? 1.2 : h >= 21 && h < 24 ? 0.9 : 0);
      probs.push(h === 24 ? 85 : h === 96 ? 70 : 15);
      uvs.push(9);
      winds.push(12);
      temps.push(16);
    }

    const todayIso = toLimaHourKey(now).slice(0, 10);
    const yestIso = toLimaHourKey(new Date(now.getTime() - 24 * 3600 * 1000)).slice(0, 10);

    const parsed = Rain.interpretOpenMeteoPayload(
      {
        hourly: {
          time: times,
          precipitation: precip,
          precipitation_probability: probs,
          uv_index: uvs,
          wind_speed_10m: winds,
          temperature_2m: temps,
        },
        daily: {
          time: [yestIso, todayIso],
          sunset: [`${yestIso}T18:10`, `${todayIso}T18:14`],
        },
      },
      'Huancayo'
    );

    assert.ok(parsed, 'Payload Open-Meteo debe interpretarse');
    assert.equal(parsed.isVerifiedRainByRadar, true);
    assert.equal(parsed.sunsetLabel, '6:14 p. m.', 'Debe usar el atardecer de HOY, no ayer');
    assert.equal(parsed.uvInfo.level, 'Muy alto');

    // Verificar pronóstico horario 3 días adelante (72 h)
    const in3DaysIso = new Date(now.getTime() + 72 * 3600 * 1000).toISOString();
    const fc3d = Rain.getMatchHourForecast(parsed, in3DaysIso);
    assert.ok(fc3d, 'Debe existir pronóstico horario a 3 días vista');
    assert.equal(fc3d.isRainRisk, true, 'Probabilidad 70% a 3 días debe marcar riesgo de lluvia');
  });

  await runTest('RAIN-02', 'Seguridad 2 caminos: sede seca + radar seco exige confirmación rival', () => {
    const ch = {
      id: 'ch-dry',
      clubId: 'club-country',
      clubName: 'Country Club Los Huancas',
      scheduledIso: new Date().toISOString(),
    };
    const dryClubs = [
      { id: 'club-country', name: 'Country Club Los Huancas', climaBase: { conditionKey: 'seco' } },
      { id: 'club-tauro', name: 'Club Tauro Tenis', climaBase: { conditionKey: 'seco' } },
    ];
    const dryEval = Rain.evaluateRainShieldEligibility({
      challenge: ch,
      clubs: dryClubs,
      radarData: { isVerifiedRainByRadar: false, hourlyMap: {} },
    });
    assert.equal(dryEval.isVerifiedRain, false, 'Sede seca sin radar de lluvia debe exigir confirmación rival');
    assert.equal(dryEval.source, 'DRY');

    const wetClubs = [
      { id: 'club-country', name: 'Country Club Los Huancas', climaBase: { conditionKey: 'lluvia', updatedAt: new Date().toISOString() } },
    ];
    const wetEval = Rain.evaluateRainShieldEligibility({
      challenge: ch,
      clubs: wetClubs,
      radarData: { isVerifiedRainByRadar: false, hourlyMap: {} },
    });
    assert.equal(wetEval.isVerifiedRain, true, 'Lluvia reportada en sede debe activar camino verificado');
    assert.equal(wetEval.source, 'CLUB');
  });

  await runTest('RAIN-03', 'Pausa flexible 7 días: activa dentro de plazo y expirada tras 7 días', () => {
    const activeCh = {
      liveScore: {
        _meta: {
          rainPause: {
            active: true,
            pausedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
          },
        },
      },
    };
    assert.equal(Rain.isMatchRainPausedActive(activeCh), true);
    assert.ok(Rain.getRainPauseMeta(activeCh).daysLeft >= 4);

    const expiredCh = {
      liveScore: {
        _meta: {
          rainPause: {
            active: true,
            pausedAt: new Date(Date.now() - 9 * 24 * 3600 * 1000).toISOString(),
            expiresAt: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
          },
        },
      },
    };
    assert.equal(Rain.isMatchRainPausedActive(expiredCh), false);
    assert.equal(Rain.getRainPauseMeta(expiredCh).expired, true);
  });

  await runTest('RAIN-04', 'Sedes secas alternativas excluye sede actual y genera enlace Google Maps', () => {
    const clubs = [
      { id: 'club-romina', name: 'Academia Romina Cutipa', climaBase: { conditionKey: 'lluvia' } },
      { id: 'club-inkas', name: 'Club Los Inkas', climaBase: { conditionKey: 'seco' } },
      { id: 'club-tauro', name: 'Club Tauro Tenis', climaBase: { conditionKey: 'humeda' } },
    ];
    const alts = Rain.findDryAlternativeClubs('club-romina', clubs, null);
    assert.equal(alts.length, 2);
    assert.equal(alts[0].id, 'club-inkas', 'Sede seca debe ir primero que húmeda');
    assert.ok(alts[0].mapsUrl.includes('google.com/maps'), 'Debe incluir enlace Google Maps');
  });

  await runTest('RAIN-05', 'Distancia GPS Haversine en Huancayo es precisa', () => {
    const coords = Rain.getClubCoords('club-country');
    const distSame = Rain.getDistanceToClubKm(coords, 'club-country');
    const distTauro = Rain.getDistanceToClubKm(coords, 'club-tauro');
    assert.equal(distSame, 0);
    assert.ok(distTauro > 1 && distTauro < 8, `Distancia esperada 1-8 km, fue ${distTauro}`);
  });

  await runTest('RAIN-06', 'Lluvia de HOY no marca como lloviendo un partido de dentro de 2 días', () => {
    const futureCh = {
      id: 'ch-in-2d',
      clubId: 'club-country',
      clubName: 'Country Club Los Huancas',
      scheduledIso: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    };
    const wetTodayClubs = [
      { id: 'club-country', name: 'Country Club Los Huancas', climaBase: { conditionKey: 'lluvia', updatedAt: new Date().toISOString() } },
    ];
    const evalFut = Rain.evaluateRainShieldEligibility({
      challenge: futureCh,
      clubs: wetTodayClubs,
      radarData: { isVerifiedRainByRadar: true, past3hRainMm: 4.5, hourlyMap: {} },
    });
    assert.equal(evalFut.isVerifiedRain, false, 'Un partido en 48 h no debe heredar la lluvia de hoy');
  });

  /* ------------------------------------------------------------------------
     BLOQUE D: AUDITORÍA ANTI-REGRESIÓN DE CONTRATOS EN CÓDIGO FUENTE
     ------------------------------------------------------------------------ */
  await runTest('CTR-01', 'rainShieldAndNative.js solicita forecast_days=5 a Open-Meteo', () => {
    const src = readRepoFile('src/utils/rainShieldAndNative.js');
    assert.ok(src.includes('forecast_days=5'), 'Debe usar forecast_days=5 para pronóstico multi-día');
    assert.ok(!src.includes('forecast_hours=12'), 'No debe quedar limitado a forecast_hours=12');
  });

  await runTest('CTR-02', 'App.jsx renueva scheduledIso al retomar pausa por lluvia (anti-expiración 6 h)', () => {
    const src = readRepoFile('src/App.jsx');
    const idx = src.indexOf("action === 'RESUME_RAIN_PAUSE'");
    assert.ok(idx > 0, 'App.jsx debe manejar RESUME_RAIN_PAUSE');
    const block = src.slice(idx, idx + 900);
    assert.ok(block.includes('scheduledIso: nowIso'), 'RESUME_RAIN_PAUSE debe renovar scheduledIso a nowIso');
    assert.ok(src.includes('handleAdminResolveCashbackClaim'), 'App.jsx debe conectar aprobación Cashback Admin');
    assert.ok(src.includes('handleSubmitCashbackClaim'), 'App.jsx debe conectar reclamo Cashback Pro Shop');
  });

  await runTest('CTR-03', 'RetosView.jsx valida 2 caminos al pausar desde marcador + conserva CSS crítico', () => {
    const src = readRepoFile('src/pages/RetosView.jsx');
    assert.ok(src.includes('requestScreenWakeLock'), 'RetosView debe incluir Screen Wake Lock en Modo Árbitro');
    assert.ok(src.includes('newChallengeWeatherHint'), 'RetosView debe mostrar pronóstico automático al pactar reto');
    assert.ok(src.includes('proactiveRainAlertMatch'), 'RetosView debe vigilar lluvia en próximos partidos');
    assert.ok(src.includes('.tt-match-card {'), 'No se debe perder el CSS de MatchPosterCard (.tt-match-card)');
    assert.ok(src.includes('.tt-disputed-freeze-box {'), 'No se debe perder el CSS de disputas');
    const evalMatches = src.match(/evaluateRainShieldEligibility\(/g) || [];
    assert.ok(evalMatches.length >= 3, 'El botón Pausar por lluvia dentro del marcador debe verificar 2 caminos');
  });

  await runTest('CTR-04', 'SedesView.jsx usa barra de clima plegada de 1 línea (.tt-rain-slim-shell)', () => {
    const src = readRepoFile('src/pages/SedesView.jsx');
    assert.ok(src.includes('tt-rain-slim-shell'), 'SedesView debe usar la barra compacta de clima');
    assert.ok(src.includes('radarDetailsOpen'), 'El detalle de clima debe iniciar plegado');
  });

  await runTest('CTR-05', 'index.html incluye Open Graph WhatsApp + endpoint Supabase Keepalive activo', () => {
    const html = readRepoFile('index.html');
    assert.ok(html.includes('property="og:image"'), 'index.html debe tener og:image');
    assert.ok(html.includes('property="og:title"'), 'index.html debe tener og:title');
    assert.ok(html.includes('OneSignalSDK.page.js'), 'index.html debe conservar OneSignal');
    const ka = readRepoFile('api/supabase-keepalive.js');
    assert.ok(ka.includes('app_settings'), 'api/supabase-keepalive.js debe consultar app_settings');
  });

  await runTest('CTR-06', 'App.jsx blinda Impugnación (anti-sobrescritura FINISHED, forceAdmin y REOPEN 6 h)', () => {
    const src = readRepoFile('src/App.jsx');
    const dispIdx = src.indexOf('const handleSubmitDisputeWithReason');
    assert.ok(dispIdx > 0, 'Debe existir handleSubmitDisputeWithReason');
    const dispBlock = src.slice(dispIdx, dispIdx + 1200);
    assert.ok(
      dispBlock.includes("fresh.status === 'FINISHED'") && dispBlock.includes("fresh.status !== 'SCORE_PROPOSED'"),
      'handleSubmitDisputeWithReason debe validar que el partido siga en SCORE_PROPOSED'
    );
    const reopenIdx = src.indexOf("if (action === 'REOPEN')");
    assert.ok(reopenIdx > 0, 'onAdminResolveDispute debe manejar REOPEN');
    const reopenBlock = src.slice(reopenIdx, reopenIdx + 950);
    assert.ok(reopenBlock.includes('scheduledIso: nowIso'), 'REOPEN debe renovar scheduledIso a nowIso (ventana nueva 6 h)');
    assert.ok(reopenBlock.includes('forceAdmin: true'), 'REOPEN debe pasar forceAdmin: true para operar incluso desde Vista Jugador');
  });

  await runTest('CTR-07', 'index.html usa solo rutas .png reales (0 errores 404 por .jpg)', () => {
    const html = readRepoFile('index.html');
    assert.ok(!html.includes('/assets/torneo-apertura.jpg'), 'torneo-apertura debe ser .png');
    assert.ok(!html.includes('/assets/torneo-master-top8.jpg'), 'torneo-master-top8 debe ser .png');
    assert.ok(!html.includes('/assets/torneo-altura.jpg'), 'torneo-altura debe ser .png');
    assert.ok(html.includes('/assets/torneo-apertura.png'), 'og:image debe apuntar a /assets/torneo-apertura.png');
  });

  await runTest('CTR-08', 'TorneosView.jsx usa conteo real único (cero fórmula falsa drawSize - 5)', () => {
    const src = readRepoFile('src/pages/TorneosView.jsx');
    assert.ok(src.includes('getTournamentEnrollmentSummary'), 'TorneosView debe usar getTournamentEnrollmentSummary');
    assert.ok(!src.includes('t.drawSize - 5'), 'Eliminada la fórmula falsa drawSize - 5 que pintaba 11/16');
  });

  await runTest('CTR-09', 'TorneosProParts.jsx reconcilia aprobados a su categoría y no inventa jugadores en llaves vacías', () => {
    const src = readRepoFile('src/components/TorneosProParts.jsx');
    assert.ok(src.includes('export function getTournamentEnrollmentSummary'), 'Debe exportar getTournamentEnrollmentSummary');
    assert.ok(src.includes('matchPlayerToCategoryIndex'), 'Debe reconciliar aprobados raíz con su categoría');
    assert.ok(!src.includes('allPlayers.slice(0, Math.min(legacyDraw'), 'No debe rellenar llaves vacías con jugadores falsos');
  });

  await runTest('CTR-10', 'App.jsx aprueba torneos atómicamente en _pro.categories y separa sponsor_metrics', () => {
    const src = readRepoFile('src/App.jsx');
    assert.ok(src.includes('const tournamentsRef = useRef([]);'), 'App.jsx debe mantener tournamentsRef fresco');
    const appIdx = src.indexOf('const handleAdminApproveTournamentPayment');
    assert.ok(appIdx > 0, 'Debe existir handleAdminApproveTournamentPayment');
    const appBlock = src.slice(appIdx, appIdx + 2400);
    assert.ok(appBlock.includes('getTournamentProConfig') && appBlock.includes('nextCategories'), 'Aprobación debe actualizar _pro.categories en la misma escritura');
    assert.ok(src.includes("patchCloudSettingJson('sponsor_metrics'"), 'Las métricas de sponsors deben vivir en sponsor_metrics sin pisar sponsors_config');
    assert.ok(src.includes('proShopOrders'), 'Canjes Pro Shop con Gemas deben registrarse en proShopOrders');
  });

  await runTest('CTR-11', 'cloudService.js persiste Reclamaciones en Supabase + Realtime + patchCloudSettingJson', () => {
    const src = readRepoFile('src/utils/cloudService.js');
    assert.ok(src.includes('export async function patchCloudSettingJson'), 'Debe exportar patchCloudSettingJson');
    assert.ok(src.includes('export async function updateCloudComplaintStatus'), 'Debe exportar updateCloudComplaintStatus');
    assert.ok(src.includes("table: 'complaints'"), 'subscribeToCloudRealtime debe escuchar la tabla complaints');
  });

  /* ------------------------------------------------------------------------
     RESUMEN FINAL + EXPORTACIÓN A GITHUB STEP SUMMARY
     ------------------------------------------------------------------------ */
  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);

  console.log(`\n================================================`);
  console.log(`TOTAL TENIS · GUARDIÁN LÓGICO: ${passed}/${results.length} VERDE`);
  console.log(`================================================\n`);

  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = [
      `## 🛡️ Guardián Automático TOTAL TENIS (${passed}/${results.length} VERDE)`,
      '',
      '| ID | Prueba | Estado | Tiempo | Detalle |',
      '| :--- | :--- | :---: | :---: | :--- |',
      ...results.map(
        (r) =>
          `| \`${r.id}\` | ${r.name} | ${r.ok ? '✅' : '❌'} | ${r.ms} ms | ${String(r.detail).replace(/\|/g, '/')} |`
      ),
      '',
    ];
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
  }

  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('❌ Error fatal ejecutando qa-logic-audit:', err);
  process.exit(1);
});
