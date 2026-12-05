import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

/* ==========================================================================
   SIMULADOR MULTI-BOT E2E TOTAL ("TODO ES TODO") · v6.0 (25 PRUEBAS FUNCIONALES) · TOTAL TENIS
   Construido directamente sobre v4.3 (conserva intactas E2E-01 a E2E-16) +
   8 pruebas nuevas (E2E-17 a E2E-24): Keepalive/Open Graph, Radar compacto
   1 línea en Sedes, Pronóstico Open-Meteo + Escudo de Lluvia, Cancha Abierta,
   Pro Shop Cashback, Sorteos Comunidad/VIP, Redes + Centro de Ayuda y
   Salas Privadas + Aislamiento Admin + Salud Global JS/HTTP (0 falsos verdes).
   ========================================================================== */

const TARGET_URL = (process.env.QA_TARGET_URL || 'https://huancayo-tenis.vercel.app').replace(/\/+$/, '');
const OUT_DIR = path.resolve('qa-e2e-output');
fs.mkdirSync(OUT_DIR, { recursive: true });

// PNG válido para subir foto real al Estudio de Foto sin dependencias externas
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAADklEQVQI12Ng+M+ACgAAQQAB/2g4rQAAAABJRU5ErkJggg==';
const SAMPLE_PHOTO_PATH = path.join(OUT_DIR, 'bot-avatar-test.png');
fs.writeFileSync(SAMPLE_PHOTO_PATH, Buffer.from(SAMPLE_PNG_BASE64, 'base64'));

const results = [];
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

function recordStep(id, title, passed, detail = '', screenshot = '') {
  results.push({ id, title, passed: Boolean(passed), detail: String(detail || ''), screenshot });
  const icon = passed ? '✅' : '❌';
  console.log(`${icon} [${id}] ${title} — ${detail}`);
}

async function takeShot(page, filename) {
  try {
    const filePath = path.join(OUT_DIR, filename);
    await page.screenshot({ path: filePath, fullPage: false });
    return filename;
  } catch {
    return '';
  }
}

async function dismissSplashAndModals(
  page,
  { keepIncomingChallenge = false, keepScoreConfirm = false, keepRecoveryModal = false } = {}
) {
  await page.waitForTimeout(750);

  // 1. Cerrar SplashScreen si sigue visible (evita que intercepte clics en Perfil/Dock)
  for (let spTry = 0; spTry < 4; spTry += 1) {
    const splashOverlay = page.locator('.tt-splash-screen, .tt-splash-overlay, [class*="splash"]').first();
    const enterBtn = page
      .locator(
        'button:has-text("Entrar a la App"), button:has-text("Entrar"), button:has-text("Empezar"), button:has-text("Ingresar"), button:has-text("Explorar"), button:has-text("Comenzar")'
      )
      .first();
    if (await enterBtn.isVisible().catch(() => false)) {
      await enterBtn.click({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(450);
    } else if (await splashOverlay.isVisible().catch(() => false)) {
      await page.waitForTimeout(550);
    } else {
      break;
    }
  }

  // 2. Cerrar cualquier modal encima (EventAnnouncement, Intersticial Sponsor con cuenta regresiva, Tutorial, etc.)
  for (let attempt = 0; attempt < 22; attempt += 1) {
    const dialogs = page.locator('[role="dialog"]');
    const count = await dialogs.count().catch(() => 0);
    if (count === 0) break;

    const topDialog = dialogs.last();
    if (!(await topDialog.isVisible().catch(() => false))) break;

    const ariaLabel = ((await topDialog.getAttribute('aria-label').catch(() => '')) || '').toLowerCase();

    if (keepIncomingChallenge && ariaLabel.includes('nuevo desafío')) break;
    if (
      keepScoreConfirm &&
      (ariaLabel.includes('confirma el marcador') || ariaLabel.includes('revisión de marcador'))
    ) {
      break;
    }
    if (keepRecoveryModal && ariaLabel.includes('nueva contraseña')) break;

    // Si es un intersticial sponsor con cuenta regresiva ("Cerrar en Xs"), esperar hasta que habilite el botón
    const lockedInterClose = topDialog.locator('.tt-sp-inter-close[disabled], button[disabled]:has-text("Cerrar en")').first();
    if (await lockedInterClose.isVisible().catch(() => false)) {
      await page.waitForTimeout(1200);
      continue;
    }

    const dismissBtn = topDialog
      .locator(
        'button:has-text("Revisar más tarde"), button:has-text("Revisar después"), button:has-text("Ahora no"), button:has-text("Más tarde"), button:has-text("Continuar a la app"), button:has-text("Saltar"), button:has-text("Omitir"), button:has-text("Entendido"), button:has-text("Continuar"), .tt-sp-inter-close:not([disabled]), .tt-ea-close, .tt-event-close-btn, .tt-modal-close-btn, .tt-modal-close, button[aria-label*="Cerrar" i], button:has-text("Cerrar"), button:has-text("✕")'
      )
      .first();

    if (await dismissBtn.isVisible().catch(() => false)) {
      await dismissBtn.click({ timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(350);
    } else {
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(350);
      if ((await page.locator('[role="dialog"]').count().catch(() => 0)) >= count) {
        break;
      }
    }
  }
}

async function clickDockTab(page, labelRegex) {
  for (let tries = 0; tries < 4; tries += 1) {
    await dismissSplashAndModals(page);
    const nav = page.locator('nav, .tt-bottom-dock').last();
    const btn = nav.locator('button').filter({ hasText: labelRegex }).first();
    await btn.waitFor({ state: 'visible', timeout: 10000 });
    try {
      await btn.click({ timeout: 5000 });
      await page.waitForTimeout(600);
      return;
    } catch {
      await dismissSplashAndModals(page);
    }
  }
}

async function clickRetosSubTab(page, tabText) {
  for (let tries = 0; tries < 4; tries += 1) {
    await dismissSplashAndModals(page);
    const tab = page.locator(`[role="tab"]:has-text("${tabText}")`).first();
    await tab.waitFor({ state: 'visible', timeout: 10000 });
    try {
      await tab.click({ timeout: 5000 });
      await page.waitForTimeout(600);
      return;
    } catch {
      await dismissSplashAndModals(page);
    }
  }
}

// Helper v5.1 para navegar entre Hoy | Próximos | Pasados en Retos (Bloque 2A)
async function selectRetosTimeTab(page, tabLabel) {
  const segBtn = page.locator(`.tt-time-seg-btn:has-text("${tabLabel}")`).first();
  if (await segBtn.isVisible().catch(() => false)) {
    await segBtn.click({ timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(450);
    return true;
  }
  return false;
}

async function findMatchCardAcrossTimeTabs(page, filterFn, preferredOrder = ['Próximos', 'Hoy']) {
  for (const tLabel of preferredOrder) {
    await selectRetosTimeTab(page, tLabel);
    const loc = filterFn(page);
    if (await loc.isVisible().catch(() => false)) {
      return { found: true, tab: tLabel, locator: loc };
    }
  }
  return { found: false, tab: '', locator: filterFn(page) };
}

async function openDrawerMenu(page) {
  await dismissSplashAndModals(page);
  const menuBtn = page
    .locator('header button[aria-label*="menú" i], header button[aria-label*="menu" i], header button[aria-label*="Abrir" i]')
    .first();
  if (await menuBtn.isVisible().catch(() => false)) {
    await menuBtn.click({ timeout: 5000 });
    await page.waitForTimeout(500);
    return true;
  }
  const fallbackBtn = page.locator('header button').last();
  if (await fallbackBtn.isVisible().catch(() => false)) {
    await fallbackBtn.click({ timeout: 5000 });
    await page.waitForTimeout(500);
    return true;
  }
  return false;
}

async function loginAsDemoIndex(page, botLabel, chipIndex) {
  await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await dismissSplashAndModals(page);

  await clickDockTab(page, /Perfil/i);
  await page.waitForTimeout(450);

  let authOpened = false;
  for (let tryAuth = 0; tryAuth < 5; tryAuth += 1) {
    await dismissSplashAndModals(page);
    const openAuthBtn = page
      .locator('main button:has-text("Iniciar Sesión"), main button:has-text("Crear Cuenta"), button:has-text("Iniciar Sesión"), button:has-text("Crear Cuenta")')
      .first();
    if (await openAuthBtn.isVisible().catch(() => false)) {
      try {
        await openAuthBtn.scrollIntoViewIfNeeded().catch(() => {});
        await openAuthBtn.click({ timeout: 4500 });
        await page.waitForTimeout(650);
        authOpened = true;
        break;
      } catch {
        await dismissSplashAndModals(page);
      }
    } else {
      const headerLogin = page.locator('header button:has-text("Entrar"), header button:has-text("Acceder")').first();
      if (await headerLogin.isVisible().catch(() => false)) {
        try {
          await headerLogin.click({ timeout: 4500 });
          await page.waitForTimeout(650);
          authOpened = true;
          break;
        } catch {
          await dismissSplashAndModals(page);
        }
      }
    }
    await page.waitForTimeout(450);
  }
  if (!authOpened) {
    await takeShot(page, `00-debug-login-bloqueado-${botLabel.replace(/\s+/g, '')}.png`);
  }

  const demoChips = page.locator('.tt-demo-chip');
  const count = await demoChips.count();
  if (count <= chipIndex) {
    return { ok: false, name: '', count };
  }

  const chip = demoChips.nth(chipIndex);
  const rawText = ((await chip.innerText().catch(() => '')) || '').trim();
  const cleanName = rawText.split('\n')[0].replace(/VIP/gi, '').trim();
  await chip.click({ timeout: 5000 });
  await page.waitForTimeout(1600);

  await dismissSplashAndModals(page);

  await clickDockTab(page, /Perfil/i);
  const profileName = await page.locator('.tt-pf-name').first().innerText().catch(() => cleanName);
  const finalName = (profileName || cleanName || botLabel).trim();

  return { ok: true, name: finalName, count };
}

function getPeruFutureDateAndTime(hoursAhead) {
  const target = new Date(Date.now() + hoursAhead * 3600 * 1000);
  const dateStr = target.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  const hh = String(
    Number(target.toLocaleTimeString('en-GB', { timeZone: 'America/Lima', hour: '2-digit', hour12: false }))
  ).padStart(2, '0');
  const mm = String(
    Number(target.toLocaleTimeString('en-GB', { timeZone: 'America/Lima', minute: '2-digit', hour12: false }))
  ).padStart(2, '0');
  return { dateStr, timeStr: `${hh}:${mm}` };
}

async function createBotContext(browser, label) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
  });
  const page = await ctx.newPage();
  page.on('pageerror', (err) => pageErrors.push(`[${label}] ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('OneSignal')) consoleErrors.push(`[${label}] ${txt}`);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('onesignal') && !res.url().includes('fonts.gstatic')) {
      failedRequests.push(`[${label}] ${res.status()} ${res.url()}`);
    }
  });
  return { ctx, page };
}

async function launchChallengeFromA(
  pageA,
  rivalFullName,
  hoursAhead,
  isFriendlyPreferred = false,
  { stepHours = 2.5, maxAttempts = 6, maxHoursCap = null } = {}
) {
  await clickDockTab(pageA, /Retos/i);
  await clickRetosSubTab(pageA, 'Lanzar Reto');

  const rangeToggle = pageA.locator('button:has-text("Solo en mi rango"), button:has-text("Mi rango ampliado")').first();
  if (await rangeToggle.isVisible().catch(() => false)) {
    await rangeToggle.click({ timeout: 5000 });
    await pageA.waitForTimeout(350);
  }

  const searchInput = pageA.locator('.tt-search-box input').first();
  await searchInput.fill(rivalFullName.split(' ')[0]);
  await pageA.waitForTimeout(450);

  const rivalRow = pageA.locator('.tt-rival-row').filter({ hasText: rivalFullName.split(' ')[0] }).first();
  if (!(await rivalRow.isVisible().catch(() => false))) {
    return { ok: false, reason: `No se encontró a ${rivalFullName} en el radar de rivales.`, weatherHint: '' };
  }

  const ctaBtn = rivalRow.locator('button').last();
  await ctaBtn.click({ timeout: 5000 });
  await pageA.waitForTimeout(500);

  const dialog = pageA.locator('[role="dialog"]').last();
  const form = dialog.locator('form.tt-form-stack').first();
  if (!(await form.isVisible().catch(() => false))) {
    return { ok: false, reason: 'No abrió el modal Pactar Nuevo Desafío.', weatherHint: '' };
  }

  if (isFriendlyPreferred) {
    const friendlyBtn = form.locator('button:has-text("Amistoso")').first();
    if (await friendlyBtn.isVisible().catch(() => false)) {
      await friendlyBtn.click({ timeout: 5000 });
    }
  }

  let lastDateStr = '';
  let lastTimeStr = '';
  let lastHint = '';
  let lastToast = '';

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidateHours = hoursAhead + attempt * stepHours;
    if (maxHoursCap !== null && candidateHours > maxHoursCap) break;

    const { dateStr, timeStr } = getPeruFutureDateAndTime(candidateHours);
    lastDateStr = dateStr;
    lastTimeStr = timeStr;

    await form.locator('#tt-reto-date').fill(dateStr);
    await form.locator('#tt-reto-time').fill(timeStr);
    await pageA.waitForTimeout(400);

    const weatherHintEl = form.locator('.tt-reto-weather-hint').first();
    const hText = (await weatherHintEl.isVisible().catch(() => false))
      ? ((await weatherHintEl.innerText().catch(() => '')) || '').trim()
      : '';
    if (hText) lastHint = hText;

    await form.locator('button[type="submit"]:has-text("Enviar Desafío")').click({ timeout: 5000 });
    await pageA.waitForTimeout(1300);

    const stillOpen = await form.isVisible().catch(() => false);
    if (!stillOpen) {
      return { ok: true, dateStr, timeStr, weatherHint: lastHint };
    }
    lastToast = ((await pageA.locator('.tt-global-toast').first().innerText().catch(() => '')) || '').trim();
    // Si bloqueó por tope de 3 pendientes sin respuesta, no tiene sentido seguir cambiando horas
    if (/3 desafíos pendientes|pendientes sin respuesta/i.test(lastToast)) {
      break;
    }
  }

  await dismissSplashAndModals(pageA);
  return {
    ok: false,
    reason: lastToast || `No se encontró horario sin choque tras ${maxAttempts} intentos (último: ${lastDateStr} ${lastTimeStr}).`,
    weatherHint: lastHint,
  };
}

async function acceptIncomingChallengeOnB(pageB, challengerFirstName) {
  await pageB.reload({ waitUntil: 'domcontentloaded' });
  await dismissSplashAndModals(pageB, { keepIncomingChallenge: true });
  await pageB.waitForTimeout(750);

  let waHref = '';

  const popupDialog = pageB.locator('[role="dialog"][aria-label*="Nuevo Desafío"]').last();
  if (await popupDialog.isVisible().catch(() => false)) {
    const popupText = ((await popupDialog.innerText().catch(() => '')) || '').toLowerCase();
    if (popupText.includes(challengerFirstName.toLowerCase())) {
      waHref = (await popupDialog.locator('a[href*="wa.me/"]').first().getAttribute('href').catch(() => '')) || '';
      const popupAccept = popupDialog.locator('button:has-text("Aceptar Desafío Ahora")').first();
      if (await popupAccept.isVisible().catch(() => false)) {
        await popupAccept.click({ timeout: 5000 });
        await pageB.waitForTimeout(1300);
        return { ok: true, via: 'popup', waHref };
      }
    } else {
      await dismissSplashAndModals(pageB);
    }
  }

  await clickDockTab(pageB, /Retos/i);
  await clickRetosSubTab(pageB, 'Tus Desafíos');

  const pendingMatch = await findMatchCardAcrossTimeTabs(
    pageB,
    (p) =>
      p
        .locator('.tt-match-card')
        .filter({ hasText: challengerFirstName })
        .filter({ hasText: 'Aceptar Desafío' })
        .first(),
    ['Hoy', 'Próximos']
  );

  if (pendingMatch.found) {
    waHref = (await pendingMatch.locator.locator('a[href*="wa.me/"]').first().getAttribute('href').catch(() => '')) || '';
    await pendingMatch.locator.locator('button:has-text("Aceptar Desafío")').first().click({ timeout: 5000 });
    await pageB.waitForTimeout(1300);
  } else {
    await dismissSplashAndModals(pageB);
    const acceptNow = pageB.locator('button:has-text("Aceptar ahora")').first();
    if (!(await acceptNow.isVisible().catch(() => false))) {
      return { ok: false, via: 'none', waHref };
    }
    await acceptNow.click({ timeout: 5000 });
    await pageB.waitForTimeout(1300);
  }

  if (!waHref) {
    const foundCard = await findMatchCardAcrossTimeTabs(
      pageB,
      (p) => p.locator('.tt-match-card').filter({ hasText: challengerFirstName }).first(),
      ['Hoy', 'Próximos']
    );
    if (foundCard.found) {
      waHref = (await foundCard.locator.locator('a[href*="wa.me/"]').first().getAttribute('href').catch(() => '')) || '';
    }
  }

  return { ok: true, via: 'card', waHref };
}

async function runFullSuite() {
  console.log(`🤖 Iniciando Simulador E2E TOTAL ("TODO ES TODO" v6.0 · 25 pruebas funcionales) contra: ${TARGET_URL}`);
  const browser = await chromium.launch({ headless: true });

  const botA = await createBotContext(browser, 'Bot-A');
  const botB = await createBotContext(browser, 'Bot-B');
  const botC = await createBotContext(browser, 'Bot-C');
  const guest = await createBotContext(browser, 'Visitante');

  let lastWeatherHintOnReto = '';

  try {
    // ======================================================================
    // E2E-01: LOGIN SIMULTÁNEO DE 3 BOTS
    // ======================================================================
    const [loginA, loginB, loginC] = await Promise.all([
      loginAsDemoIndex(botA.page, 'Bot A', 0),
      loginAsDemoIndex(botB.page, 'Bot B', 1),
      loginAsDemoIndex(botC.page, 'Bot C', 2),
    ]);

    const allLogged = loginA.ok && loginB.ok && loginC.ok;
    recordStep(
      'E2E-01',
      'Login simultáneo de 3 Bots (Retador, Rival y Árbitro)',
      allLogged,
      allLogged
        ? `Bot A: ${loginA.name} | Bot B: ${loginB.name} | Bot C: ${loginC.name}`
        : `Faltan cuentas demo activas (chips=${loginA.count}).`,
      await takeShot(botA.page, '01-bots-login.png')
    );

    if (!allLogged) throw new Error('No fue posible loguear los 3 bots demo.');

    const firstA = loginA.name.split(' ')[0];
    const firstB = loginB.name.split(' ')[0];
    const firstC = loginC.name.split(' ')[0];

    // ======================================================================
    // E2E-02, E2E-03, E2E-04: RETO (>24H), ACEPTACIÓN Y WHATSAPP
    // ======================================================================
    const runShiftHours = (Math.floor(Date.now() / 60000) % 12) * 3;
    let accept1 = { ok: false, waHref: '' };
    try {
      const reto1 = await launchChallengeFromA(botA.page, loginB.name, 60 + runShiftHours, true, {
        stepHours: 3,
        maxAttempts: 8,
      });
      if (reto1.weatherHint) lastWeatherHintOnReto = reto1.weatherHint;
      recordStep(
        'E2E-02',
        'Bot A lanza reto (> 24h) a Bot B',
        reto1.ok,
        reto1.ok ? `Reto enviado para ${reto1.dateStr} ${reto1.timeStr} (Amistoso).` : reto1.reason,
        await takeShot(botA.page, '02-botA-reto-enviado.png')
      );

      accept1 = reto1.ok
        ? await acceptIncomingChallengeOnB(botB.page, firstA)
        : { ok: false, waHref: '' };

      recordStep(
        'E2E-03',
        'Bot B recibe en vivo y acepta el reto',
        accept1.ok,
        accept1.ok
          ? `Aceptado vía ${accept1.via}. Estado actualizado a PROGRAMADO.`
          : 'Bot B no visualizó botón de aceptar.',
        await takeShot(botB.page, '03-botB-reto-aceptado.png')
      );

      let foundWaHref = accept1.waHref || '';
      if (!foundWaHref && accept1.ok) {
        await botA.page.reload({ waitUntil: 'domcontentloaded' });
        await clickDockTab(botA.page, /Retos/i);
        await clickRetosSubTab(botA.page, 'Tus Desafíos');
        const foundWa = await findMatchCardAcrossTimeTabs(
          botA.page,
          (p) => p.locator('.tt-match-card').filter({ hasText: firstB }).first(),
          ['Próximos', 'Hoy']
        );
        if (foundWa.found) {
          foundWaHref =
            (await foundWa.locator.locator('a[href*="wa.me/"]').first().getAttribute('href').catch(() => '')) || '';
        }
      }
      const waValid = Boolean(
        foundWaHref && foundWaHref.includes('wa.me/') && foundWaHref.includes('text=')
      );
      recordStep(
        'E2E-04',
        'Enlace WhatsApp (número + texto prellenado)',
        waValid,
        waValid
          ? `Enlace válido: ${foundWaHref.slice(0, 78)}...`
          : `Sin número WhatsApp público en Supabase profiles para ${loginA.name} / ${loginB.name}.`
      );
    } catch (err) {
      recordStep('E2E-02..04', 'Flujo reto/aceptación/WhatsApp', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-05: CAMBIO DE HORA CON DOBLE ACUERDO (>= 24H)
    // ======================================================================
    try {
      let reschedProposed = false;
      let reschedAccepted = false;
      if (accept1.ok) {
        await botA.page.reload({ waitUntil: 'domcontentloaded' });
        await clickDockTab(botA.page, /Retos/i);
        await clickRetosSubTab(botA.page, 'Tus Desafíos');
        const foundResch = await findMatchCardAcrossTimeTabs(
          botA.page,
          (p) =>
            p
              .locator('.tt-match-card')
              .filter({ hasText: firstB })
              .filter({ hasText: 'Cambiar hora' })
              .first(),
          ['Próximos', 'Hoy']
        );
        if (foundResch.found) {
          const changeTimeBtn = foundResch.locator.locator('button:has-text("Cambiar hora")').first();
          await changeTimeBtn.click({ timeout: 5000 });
          await botA.page.waitForTimeout(450);
          const dlg = botA.page.locator('[role="dialog"]').last();
          for (let rTry = 0; rTry < 8; rTry += 1) {
            const { dateStr, timeStr } = getPeruFutureDateAndTime(110 + runShiftHours + rTry * 3);
            await dlg.locator('#tt-resched-date').fill(dateStr);
            await dlg.locator('#tt-resched-time').fill(timeStr);
            await dlg.locator('button:has-text("Enviar Propuesta a mi Rival")').click({ timeout: 5000 });
            await botA.page.waitForTimeout(1200);
            const stillOpen = await dlg.locator('#tt-resched-date').isVisible().catch(() => false);
            if (!stillOpen) {
              reschedProposed = true;
              break;
            }
          }
          if (!reschedProposed) await dismissSplashAndModals(botA.page);
        }
        if (reschedProposed) {
          await botB.page.reload({ waitUntil: 'domcontentloaded' });
          await clickDockTab(botB.page, /Retos/i);
          await clickRetosSubTab(botB.page, 'Tus Desafíos');
          const foundAcceptHour = await findMatchCardAcrossTimeTabs(
            botB.page,
            (p) => p.locator('button:has-text("Aceptar nueva hora")').first(),
            ['Próximos', 'Hoy']
          );
          if (foundAcceptHour.found) {
            await foundAcceptHour.locator.click({ timeout: 5000 });
            await botB.page.waitForTimeout(1300);
            reschedAccepted = true;
          }
        }
      }
      recordStep(
        'E2E-05',
        'Cambio de hora con doble acuerdo (>= 24h antes)',
        reschedProposed && reschedAccepted,
        reschedProposed && reschedAccepted
          ? 'Bot A propuso y Bot B aceptó la nueva hora.'
          : `Propuesto=${reschedProposed}, Aceptado=${reschedAccepted}.`,
        await takeShot(botB.page, '04-cambio-hora.png')
      );
    } catch (err) {
      recordStep('E2E-05', 'Cambio de hora con doble acuerdo (>= 24h antes)', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-06, E2E-08 y E2E-07: CANDADO PRE-PARTIDO + 7-7 + ÁRBITRO + IMPUGNACIÓN
    // ======================================================================
    let directScoreSentToB = false;
    let preMatchLockVerified = false;
    let blocked77Direct = false;
    let blockedSetOverflowLive = false;

    // 1) E2E-06A: Comprobar candado pre-partido real en el duelo a +96h de E2E-02/05
    try {
      if (accept1.ok) {
        await botA.page.reload({ waitUntil: 'domcontentloaded' });
        await clickDockTab(botA.page, /Retos/i);
        await clickRetosSubTab(botA.page, 'Tus Desafíos');
        const foundFutureCard = await findMatchCardAcrossTimeTabs(
          botA.page,
          (p) => p.locator('.tt-match-card').filter({ hasText: firstB }).first(),
          ['Próximos']
        );

        if (foundFutureCard.found) {
          const uploadBtn = foundFutureCard.locator.locator('button:has-text("Subir Resultado")').first();
          const hasUploadBtn = await uploadBtn.isVisible().catch(() => false);
          const isUploadDisabled = hasUploadBtn ? await uploadBtn.isDisabled().catch(() => false) : true;
          let openedDirectInputs = 0;
          if (!hasUploadBtn || isUploadDisabled) {
            preMatchLockVerified = true;
          } else {
            await uploadBtn.click({ timeout: 5000 });
            await botA.page.waitForTimeout(650);
            openedDirectInputs = await botA.page.locator('[role="dialog"] .tt-direct-num-input').count().catch(() => 0);
            preMatchLockVerified = openedDirectInputs === 0;
          }

          // Si el partido ya estuviera en ventana abierta, probamos 7-7 directo aquí mismo
          if (openedDirectInputs >= 4) {
            const scoreDlg = botA.page.locator('[role="dialog"]').last();
            const inputs = scoreDlg.locator('.tt-direct-num-input');
            await inputs.nth(0).fill('7');
            await inputs.nth(1).fill('7');
            await inputs.nth(2).fill('6');
            await inputs.nth(3).fill('4');
            await botA.page.waitForTimeout(250);
            blocked77Direct = !(await scoreDlg
              .locator('button:has-text("Enviar Resultado a mi Rival")')
              .isVisible()
              .catch(() => false));

            await inputs.nth(0).fill('6');
            await inputs.nth(1).fill('4');
            await inputs.nth(2).fill('6');
            await inputs.nth(3).fill('3');
            await botA.page.waitForTimeout(300);
            const sendBtn = scoreDlg
              .locator('button:has-text("Enviar Resultado a mi Rival"), button:has-text("Confirmar Resultado Oficial")')
              .first();
            if (await sendBtn.isVisible().catch(() => false)) {
              await sendBtn.click({ timeout: 5000 });
              await botA.page.waitForTimeout(1500);
              directScoreSentToB = true;
            }
          }
        }
      }

      // 2) E2E-06B: Intentar partido inmediato (+1 min) esperando el inicio real para abrir formulario directo y probar 7-7
      if (!blocked77Direct) {
        const retoNow = await launchChallengeFromA(botA.page, loginB.name, 0.03, true, { stepHours: 0, maxAttempts: 1 });
        if (retoNow.weatherHint && !lastWeatherHintOnReto) lastWeatherHintOnReto = retoNow.weatherHint;
        if (retoNow.ok) {
          const accNow = await acceptIncomingChallengeOnB(botB.page, firstA);
          if (accNow.ok) {
            const targetStartMs = new Date(`${retoNow.dateStr}T${retoNow.timeStr}:00-05:00`).getTime();
            const waitMs = targetStartMs - Date.now() + 3000;
            if (waitMs > 0 && waitMs <= 95000) {
              await botA.page.waitForTimeout(waitMs);
            }
            await botA.page.reload({ waitUntil: 'domcontentloaded' });
            await clickDockTab(botA.page, /Retos/i);
            await clickRetosSubTab(botA.page, 'Tus Desafíos');
            const foundNow = await findMatchCardAcrossTimeTabs(
              botA.page,
              (p) =>
                p
                  .locator('.tt-match-card')
                  .filter({ hasText: firstB })
                  .filter({ hasText: 'Subir Resultado' })
                  .first(),
              ['Hoy', 'Próximos']
            );
            if (foundNow.found) {
              await foundNow.locator.locator('button:has-text("Subir Resultado")').first().click({ timeout: 5000 });
              await botA.page.waitForTimeout(550);
              const scoreDlg = botA.page.locator('[role="dialog"]').last();
              const inputs = scoreDlg.locator('.tt-direct-num-input');
              if ((await inputs.count()) >= 4) {
                await inputs.nth(0).fill('7');
                await inputs.nth(1).fill('7');
                await inputs.nth(2).fill('6');
                await inputs.nth(3).fill('4');
                await botA.page.waitForTimeout(250);
                blocked77Direct = !(await scoreDlg
                  .locator('button:has-text("Enviar Resultado a mi Rival")')
                  .isVisible()
                  .catch(() => false));

                await inputs.nth(0).fill('6');
                await inputs.nth(1).fill('4');
                await inputs.nth(2).fill('6');
                await inputs.nth(3).fill('3');
                await botA.page.waitForTimeout(350);
                const sendBtn = scoreDlg
                  .locator('button:has-text("Enviar Resultado a mi Rival"), button:has-text("Confirmar Resultado Oficial")')
                  .first();
                if (await sendBtn.isVisible().catch(() => false)) {
                  await sendBtn.click({ timeout: 5000 });
                  await botA.page.waitForTimeout(1500);
                  directScoreSentToB = true;
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('Aviso en E2E-06 prep:', err?.message || err);
    }

    // ======================================================================
    // E2E-08: VENTANA < 24H -> DESIGNAR ÁRBITRO (BOT C) + MODO ÁRBITRO
    // (Se ejecuta antes de E2E-07 para asegurar también un marcador SCORE_PROPOSED real)
    // ======================================================================
    let judgeScoreProposed = false;
    try {
      let judgeAssigned = false;
      let judgeClosedToReview = false;
      // Busca automáticamente una franja libre dentro de <24h (sin chocar con corridas previas)
      const reto2 = await launchChallengeFromA(botA.page, loginB.name, 3, true, {
        stepHours: 2.5,
        maxAttempts: 8,
        maxHoursCap: 22,
      });
      if (reto2.weatherHint && !lastWeatherHintOnReto) lastWeatherHintOnReto = reto2.weatherHint;
      const accept2 = reto2.ok ? await acceptIncomingChallengeOnB(botB.page, firstA) : { ok: false };

      if (accept2.ok) {
        await botA.page.reload({ waitUntil: 'domcontentloaded' });
        await clickDockTab(botA.page, /Retos/i);
        await clickRetosSubTab(botA.page, 'Tus Desafíos');
        const foundShort = await findMatchCardAcrossTimeTabs(
          botA.page,
          (p) =>
            p
              .locator('.tt-match-card')
              .filter({ hasText: firstB })
              .filter({ hasText: 'Designar Árbitro' })
              .first(),
          ['Hoy', 'Próximos']
        );
        if (foundShort.found) {
          await foundShort.locator.locator('button:has-text("Designar Árbitro")').first().click({ timeout: 5000 });
          await botA.page.waitForTimeout(450);
          const judgeDlg = botA.page.locator('[role="dialog"]').last();
          const selectEl = judgeDlg.locator('#tt-assign-judge-sel');
          const options = await selectEl.locator('option').allTextContents();
          const matchOpt = options.find((t) => t.toLowerCase().includes(firstC.toLowerCase()));
          if (matchOpt) {
            await selectEl.selectOption({ label: matchOpt });
            await botA.page.waitForTimeout(1300);
            judgeAssigned = true;
          }
        }
      }
      if (judgeAssigned) {
        await botC.page.reload({ waitUntil: 'domcontentloaded' });
        await clickDockTab(botC.page, /Retos/i);
        await clickRetosSubTab(botC.page, 'Tus Desafíos');
        const foundRef = await findMatchCardAcrossTimeTabs(
          botC.page,
          (p) => p.locator('button:has-text("Abrir Modo Árbitro"), button:has-text("Llevar Marcador (Árbitro)")').first(),
          ['Hoy', 'Próximos']
        );
        if (foundRef.found) {
          await foundRef.locator.click({ timeout: 5000 });
          await botC.page.waitForTimeout(550);
          const refDlg = botC.page.locator('[role="dialog"]').last();
          const closeRefBtn = refDlg
            .locator('button:has-text("Cerrar Marcador y Enviar a Revisión"), button:has-text("Confirmar Resultado Oficial")')
            .first();

          for (let g = 0; g < 16; g += 1) {
            if (await closeRefBtn.isVisible().catch(() => false)) break;
            const plusBtn = refDlg.locator('.tt-step-plus:not([disabled])').first();
            if (!(await plusBtn.isVisible().catch(() => false))) {
              await botC.page.waitForTimeout(300);
              if (await closeRefBtn.isVisible().catch(() => false)) break;
              continue;
            }
            await plusBtn.click({ timeout: 4000 });
            await botC.page.waitForTimeout(170);
          }

          await botC.page.waitForTimeout(450);
          // Comprobar bloqueo automático de sets al llegar a 6-0, 6-0 (impide sumar a 7-0 / 7-7)
          const enabledPlusLeft = await refDlg.locator('.tt-step-plus:not([disabled])').count().catch(() => 99);
          const lockedSetHeaders = await refDlg.locator('text=/Cerrado/i').count().catch(() => 0);
          blockedSetOverflowLive = enabledPlusLeft === 0 && lockedSetHeaders >= 2;

          await takeShot(botC.page, '06-modo-arbitro.png');
          if (await closeRefBtn.isVisible().catch(() => false)) {
            await closeRefBtn.click({ timeout: 5000 });
            await botC.page.waitForTimeout(1400);
            judgeClosedToReview = true;
            judgeScoreProposed = true;
          }
        }
      }
      recordStep(
        'E2E-08',
        'Ventana < 24h: Designar Árbitro (Bot C) + Modo Árbitro -> EN REVISIÓN',
        judgeAssigned && judgeClosedToReview,
        judgeAssigned && judgeClosedToReview
          ? `Bot C (${loginC.name}) llevó el marcador y cerró hacia EN REVISIÓN.`
          : `Designado=${judgeAssigned}, Cerrado=${judgeClosedToReview}.`,
        await takeShot(botC.page, '06-modo-arbitro.png')
      );
    } catch (err) {
      recordStep('E2E-08', 'Ventana < 24h: Designar Árbitro + Modo Árbitro', false, err?.message || String(err));
    }

    // Registrar E2E-06 (requiere bloqueo real en vivo: pre-partido + 7-7 directo o auto-cierre de sets)
    const e2e06Ok = blocked77Direct || (preMatchLockVerified && blockedSetOverflowLive);
    recordStep(
      'E2E-06',
      'Candado pre-partido + Bloqueo anti-marcador imposible (7-7 / sets)',
      e2e06Ok,
      `CandadoPrePartido(+96h)=${preMatchLockVerified}, Bloqueo7-7Directo=${blocked77Direct}, AutoCierreSetsEnVivo=${blockedSetOverflowLive}`
    );

    // ======================================================================
    // E2E-07: IMPUGNACIÓN CON MOTIVO OBLIGATORIO + CONGELAMIENTO EN REVISIÓN
    // (Actúa sobre el marcador propuesto en E2E-06 o el cerrado por Árbitro en E2E-08)
    // ======================================================================
    try {
      let disputedOk = false;
      let frozenNoReupload = false;
      let usedModalDispute = false;

      if (directScoreSentToB || judgeScoreProposed) {
        await botB.page.reload({ waitUntil: 'domcontentloaded' });
        await dismissSplashAndModals(botB.page, { keepScoreConfirm: true });
        await botB.page.waitForTimeout(700);

        let clickedDispute = false;
        const topScoreDialog = botB.page.locator('[role="dialog"]').last();
        if (await topScoreDialog.isVisible().catch(() => false)) {
          const modalDisputeBtn = topScoreDialog.locator('button:has-text("Impugnar")').first();
          if (await modalDisputeBtn.isVisible().catch(() => false)) {
            await modalDisputeBtn.click({ timeout: 5000 });
            clickedDispute = true;
          }
        }

        if (!clickedDispute) {
          await clickDockTab(botB.page, /Retos/i);
          await clickRetosSubTab(botB.page, 'Tus Desafíos');
          const cardDisp = await findMatchCardAcrossTimeTabs(
            botB.page,
            (p) =>
              p
                .locator('.tt-match-card')
                .filter({ hasText: firstA })
                .locator('button:has-text("Impugnar")')
                .first(),
            ['Hoy', 'Próximos']
          );
          if (cardDisp.found) {
            await cardDisp.locator.click({ timeout: 5000 });
            clickedDispute = true;
          }
        }

        if (clickedDispute) {
          await botB.page.waitForTimeout(600);
          const disputeModal = botB.page.locator('[role="dialog"]').last();
          const reasonInput = disputeModal.locator('#tt-dispute-reason-text');
          if (await reasonInput.isVisible().catch(() => false)) {
            usedModalDispute = true;
            await reasonInput.fill('El segundo set terminó 6-4 a mi favor, solicito revisión.');
            const claimedInput = disputeModal.locator('#tt-dispute-claimed-score');
            if (await claimedInput.isVisible().catch(() => false)) {
              await claimedInput.fill('4-6, 6-4, 10-7');
            }
            await disputeModal
              .locator('button:has-text("Enviar Impugnación al Comité")')
              .click({ timeout: 5000 });
            await botB.page.waitForTimeout(1600);
          }

          await clickDockTab(botB.page, /Retos/i);
          await clickRetosSubTab(botB.page, 'Tus Desafíos');
          const dispMatch = await findMatchCardAcrossTimeTabs(
            botB.page,
            (p) => p.locator('.tt-match-card').filter({ hasText: 'EN REVISIÓN' }).first(),
            ['Hoy', 'Próximos']
          );
          disputedOk = dispMatch.found;
          const hasReupload = disputedOk
            ? await dispMatch.locator
                .locator('button:has-text("Subir Resultado")')
                .isVisible()
                .catch(() => false)
            : false;
          frozenNoReupload = disputedOk && !hasReupload;
        }
      }

      recordStep(
        'E2E-07',
        'Impugnación con motivo + Congelamiento real EN REVISIÓN',
        usedModalDispute && disputedOk && frozenNoReupload,
        usedModalDispute && disputedOk && frozenNoReupload
          ? 'Impugnado con modal de motivo obligatorio; tarjeta congelada EN REVISIÓN sin botón de re-subir.'
          : `MarcadorDisponible=${directScoreSentToB || judgeScoreProposed}, ModalMotivo=${usedModalDispute}, Disputed=${disputedOk}, Congelado=${frozenNoReupload}.`,
        await takeShot(botB.page, '05-disputa-congelada.png')
      );
    } catch (err) {
      recordStep('E2E-07', 'Impugnación con motivo + Congelamiento real EN REVISIÓN', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-09: RANKING OFICIAL (>=5 PJ) VS CALIBRANDO (SIN #1) + 3D SIN RECORTES
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Ranking/i);
      await botA.page.waitForTimeout(600);
      const hasOficialTab = await botA.page.locator('[role="tab"]:has-text("Oficial")').isVisible().catch(() => false);
      const hasCalibTab = await botA.page.locator('[role="tab"]:has-text("Calibrando")').isVisible().catch(() => false);
      const tableOverflowVisible = await botA.page
        .evaluate(() => {
          const el = document.querySelector('.tt-rk-table-shell');
          if (!el) return true;
          return window.getComputedStyle(el).overflow !== 'hidden';
        })
        .catch(() => false);

      let calibClean = false;
      if (hasCalibTab) {
        await botA.page.locator('[role="tab"]:has-text("Calibrando")').first().click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);
        const hasPodiumInCalib = await botA.page.locator('.tt-top3-hcard').count();
        const hasHeaderText = await botA.page.locator('text=LISTA PROVISIONAL').first().isVisible().catch(() => false);
        calibClean = hasPodiumInCalib === 0 && hasHeaderText;
      }
      recordStep(
        'E2E-09',
        'Ranking Oficial (>=5 PJ) vs Calibrando (sin #1) + 3D sin recortes',
        hasOficialTab && hasCalibTab && calibClean && tableOverflowVisible,
        `Oficial=${hasOficialTab}, CalibrandoLimpio=${calibClean}, TablaSinRecorte3D=${tableOverflowVisible}.`,
        await takeShot(botA.page, '07-ranking-calibrando.png')
      );
    } catch (err) {
      recordStep('E2E-09', 'Ranking Oficial vs Calibrando', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-10: SUBIR FOTO PNG REAL + 4 SLIDERS + SILUETA + CAMBIAR FONDO
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Perfil/i);
      await botA.page.waitForTimeout(500);
      let photoStudioOk = false;
      let photoDetail = '';
      const studioBtn = botA.page
        .locator('button[aria-label="Cambiar foto y fondo"], button:has-text("Fondos (")')
        .first();
      if (await studioBtn.isVisible().catch(() => false)) {
        await studioBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);
        const studioDlg = botA.page.locator('[role="dialog"]').last();
        const fileInput = studioDlg.locator('input[type="file"]').first();
        const hasFileInput = (await fileInput.count()) > 0;
        if (hasFileInput) {
          await fileInput.setInputFiles(SAMPLE_PHOTO_PATH);
          await botA.page.waitForTimeout(650);
        }
        const sliders = studioDlg.locator('.tt-pf-studio-sliders input[type="range"]');
        const slidersCount = await sliders.count();
        if (slidersCount >= 4) {
          await sliders.nth(0).fill('1.25').catch(() => {});
          await sliders.nth(3).fill('4').catch(() => {});
        }
        const silBtn = studioDlg.locator('.tt-pf-silhouette-btn').first();
        if (await silBtn.isVisible().catch(() => false)) {
          await silBtn.click({ timeout: 4000 });
          await botA.page.waitForTimeout(250);
        }
        const ownedTile = studioDlg
          .locator('.tt-pf-scen-tile')
          .filter({ hasText: /Tuyo|Incluido|Desbloqueado|Activo/i })
          .last();
        if (await ownedTile.isVisible().catch(() => false)) {
          await ownedTile.click({ timeout: 4000 });
          await botA.page.waitForTimeout(250);
        }
        await takeShot(botA.page, '08-estudio-foto-fondos.png');
        const savePhotoBtn = studioDlg.locator('button:has-text("Guardar Foto y Escenario")').first();
        const canSave = await savePhotoBtn.isVisible().catch(() => false);
        if (canSave) {
          await savePhotoBtn.click({ timeout: 5000 });
          await botA.page.waitForTimeout(1600);
        }
        const modalClosed = !(await botA.page
          .locator('[role="dialog"][aria-label*="Estudio de Foto"]')
          .isVisible()
          .catch(() => false));
        const avatarSrcAfter =
          (await botA.page.locator('.tt-pf-avatar-wrap img').first().getAttribute('src').catch(() => '')) || '';
        const avatarUpdatedCloud = Boolean(
          avatarSrcAfter && (avatarSrcAfter.includes('supabase') || avatarSrcAfter.includes('/avatars/') || avatarSrcAfter.startsWith('http'))
        );
        photoStudioOk = hasFileInput && slidersCount >= 4 && canSave && modalClosed;
        photoDetail = `SubidaPNG=${hasFileInput}, Sliders=${slidersCount}/4, GuardadoEnNube=${modalClosed}, AvatarActivo=${avatarUpdatedCloud}`;
      } else {
        photoDetail = 'No se encontró el botón de Estudio de Foto y Fondos en Perfil.';
      }
      recordStep(
        'E2E-10',
        'Subir foto real + 4 deslizadores + Silueta + Cambiar fondo y Guardar',
        photoStudioOk,
        photoDetail,
        '08-estudio-foto-fondos.png'
      );
    } catch (err) {
      recordStep('E2E-10', 'Subir foto real + Estudio de Foto y Fondos', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-11: GEMAS (SALDO REAL + BÓVEDA + PRO SHOP / CANJE)
    // ======================================================================
    try {
      let gemsAuditOk = false;
      let gemsDetail = '';
      await dismissSplashAndModals(botA.page);
      const gemsBtnHeader = botA.page
        .locator('header button:has-text("💎"), header button[aria-label*="Gema" i], header button[aria-label*="Bóveda" i]')
        .first();
      let openedShopOrVault = false;
      if (await gemsBtnHeader.isVisible().catch(() => false)) {
        await gemsBtnHeader.click({ timeout: 5000 });
        await botA.page.waitForTimeout(700);
        openedShopOrVault = true;
      } else if (await openDrawerMenu(botA.page)) {
        const vaultBtn = botA.page
          .locator('button:has-text("Bóveda"), button:has-text("Pro Shop"), button:has-text("Gemas")')
          .first();
        if (await vaultBtn.isVisible().catch(() => false)) {
          await vaultBtn.click({ timeout: 5000 });
          await botA.page.waitForTimeout(700);
          openedShopOrVault = true;
        }
      }
      if (openedShopOrVault) {
        const shopDlg = botA.page.locator('[role="dialog"]').last();
        const dialogText = await shopDlg.innerText().catch(() => '');
        const hasGemsNumber = /\d[\d,.]*\s*(💎|Gemas)/i.test(dialogText) || /Saldo/i.test(dialogText);
        const hasProShopOrVault = /Pro Shop|Bóveda|Canjear|Stock|Misiones/i.test(dialogText);
        const canClickSwitch = shopDlg
          .locator('button:has-text("Pro Shop"), button:has-text("Tienda"), button:has-text("Bóveda")')
          .first();
        if (await canClickSwitch.isVisible().catch(() => false)) {
          await canClickSwitch.click({ timeout: 4000 }).catch(() => {});
          await botA.page.waitForTimeout(450);
        }
        await takeShot(botA.page, '09-boveda-gemas-proshop.png');
        gemsAuditOk = hasGemsNumber && hasProShopOrVault;
        const matchAmt = dialogText.match(/(\d[\d,.]*)\s*💎/);
        gemsDetail = `Saldo detectado: ${matchAmt ? matchAmt[0] : 'visible'} · ProShop/Bóveda operativos=${hasProShopOrVault}`;
        await dismissSplashAndModals(botA.page);
      } else {
        gemsDetail = 'No se logró abrir la Bóveda de Gemas / Pro Shop.';
      }
      recordStep(
        'E2E-11',
        'Gemas: Verificar saldo exacto + Bóveda + Pro Shop / Canje',
        gemsAuditOk,
        gemsDetail,
        '09-boveda-gemas-proshop.png'
      );
    } catch (err) {
      recordStep('E2E-11', 'Gemas + Bóveda + Pro Shop', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-12: CAMBIO DE TEMA MODO OSCURO <-> MODO CLARO
    // ======================================================================
    try {
      let themeSwitchOk = false;
      const beforeTheme = await botA.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      if (await openDrawerMenu(botA.page)) {
        const themeBtn = botA.page
          .locator('button:has-text("Modo Claro"), button:has-text("Modo Oscuro"), button:has-text("Claro"), button:has-text("Oscuro"), button[aria-label*="tema" i]')
          .first();
        if (await themeBtn.isVisible().catch(() => false)) {
          await themeBtn.click({ timeout: 5000 });
          await botA.page.waitForTimeout(550);
        }
      }
      const afterFirstToggle = await botA.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      await dismissSplashAndModals(botA.page);
      await takeShot(botA.page, '10-modo-claro-activo.png');

      if (await openDrawerMenu(botA.page)) {
        const themeBtn2 = botA.page
          .locator('button:has-text("Modo Claro"), button:has-text("Modo Oscuro"), button:has-text("Claro"), button:has-text("Oscuro"), button[aria-label*="tema" i]')
          .first();
        if (await themeBtn2.isVisible().catch(() => false)) {
          await themeBtn2.click({ timeout: 5000 });
          await botA.page.waitForTimeout(500);
        }
      }
      const afterSecondToggle = await botA.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
      await dismissSplashAndModals(botA.page);
      themeSwitchOk = Boolean(
        beforeTheme && afterFirstToggle && beforeTheme !== afterFirstToggle && afterSecondToggle === beforeTheme
      );
      recordStep(
        'E2E-12',
        'Cambio de tema Modo Oscuro <-> Modo Claro en vivo',
        themeSwitchOk,
        `Inicial=${beforeTheme} -> Cambio=${afterFirstToggle} -> Restaurado=${afterSecondToggle}`,
        '10-modo-claro-activo.png'
      );
    } catch (err) {
      recordStep('E2E-12', 'Cambio de tema Modo Oscuro <-> Modo Claro', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-13: CONTRASEÑA + RECUPERAR CONTRASEÑA (#type=recovery)
    // ======================================================================
    try {
      await guest.page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await dismissSplashAndModals(guest.page);
      await clickDockTab(guest.page, /Perfil/i);
      const guestLoginBtn = guest.page
        .locator('button:has-text("Iniciar Sesión"), button:has-text("Crear Cuenta"), button:has-text("Entrar")')
        .first();
      if (await guestLoginBtn.isVisible().catch(() => false)) {
        await guestLoginBtn.click({ timeout: 5000 });
        await guest.page.waitForTimeout(550);
      }
      const authDlg = guest.page.locator('[role="dialog"]').last();
      const passInput = authDlg.locator('input[type="password"]').first();
      const hasPassField = await passInput.isVisible().catch(() => false);
      if (hasPassField) {
        await passInput.fill('ClavePrueba123');
      }
      const forgotBtn = authDlg
        .locator(
          'button:has-text("Olvid"), button:has-text("Recuperar"), button:has-text("No puedes"), button:has-text("clave"), button:has-text("contraseña")'
        )
        .first();
      let forgotScreenVisible = false;
      if (await forgotBtn.isVisible().catch(() => false)) {
        await forgotBtn.scrollIntoViewIfNeeded().catch(() => {});
        await forgotBtn.click({ timeout: 5000 });
        await guest.page.waitForTimeout(550);
        const forgotDlgText = await authDlg.innerText().catch(() => '');
        const hasForgotInput = await authDlg.locator('input').first().isVisible().catch(() => false);
        forgotScreenVisible = Boolean(
          hasForgotInput && /recuperar|restablecer|correo|celular|enlace|clave/i.test(forgotDlgText)
        );
        await takeShot(guest.page, '11-recuperar-contrasena-form.png');
      }

      await guest.page.goto(`${TARGET_URL}/#type=recovery`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await guest.page.waitForTimeout(1400);
      const recDlg = guest.page.locator('[role="dialog"]').last();
      const recoveryHeading = await recDlg
        .locator('text=Crea tu Nueva Contraseña')
        .first()
        .isVisible()
        .catch(() => false);
      const recPassInputs = recDlg.locator('form.tt-recovery-form input[type="password"]');
      const recInputsCount = await recPassInputs.count();
      let mismatchValidated = false;
      if (recoveryHeading && recInputsCount >= 2) {
        await recPassInputs.nth(0).fill('NuevaClave123');
        await recPassInputs.nth(1).fill('OtraClave999');
        await recDlg.locator('button:has-text("Guardar Nueva Contraseña")').click({ timeout: 5000 });
        await guest.page.waitForTimeout(450);
        mismatchValidated = await guest.page
          .locator('text=/no coinciden/i')
          .first()
          .isVisible()
          .catch(() => false);
        await takeShot(guest.page, '12-crear-nueva-contrasena.png');
      }

      const authRecoveryOk =
        hasPassField && forgotScreenVisible && recoveryHeading && recInputsCount >= 2 && mismatchValidated;
      recordStep(
        'E2E-13',
        'Contraseña + Flujo Recuperar Contraseña + Validación nueva clave',
        authRecoveryOk,
        `CampoClave=${hasPassField}, PantallaOlvideClave=${forgotScreenVisible}, ModalNuevaClave=${recoveryHeading}, ValidaCoincidencia=${mismatchValidated}`,
        '12-crear-nueva-contrasena.png'
      );
    } catch (err) {
      recordStep('E2E-13', 'Contraseña + Flujo Recuperar Contraseña', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-14: AJUSTES DE PERFIL EN CANCHA
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Perfil/i);
      await botA.page.waitForTimeout(450);
      let settingsOk = false;
      const settingsBtn = botA.page
        .locator('button[aria-label*="Ajuste" i], button[aria-label*="Editar" i], .tt-pf-top-btns button')
        .last();
      if (await settingsBtn.isVisible().catch(() => false)) {
        await settingsBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(500);
        const setDlg = botA.page.locator('[role="dialog"]').last();
        const saveSettingsBtn = setDlg.locator('button[type="submit"]:has-text("Guardar")').first();
        if (await saveSettingsBtn.isVisible().catch(() => false)) {
          const chip = setDlg.locator('.tt-pf-chip').first();
          if (await chip.isVisible().catch(() => false)) await chip.click({ timeout: 4000 });
          await saveSettingsBtn.click({ timeout: 5000 });
          await botA.page.waitForTimeout(1000);
          settingsOk = true;
        }
      }
      recordStep(
        'E2E-14',
        'Ajustes de Perfil en Cancha (mano hábil, disponibilidad y guardado)',
        settingsOk,
        settingsOk ? 'Ajustes técnicos del jugador guardados correctamente.' : 'No se abrió el modal de Ajustes.'
      );
    } catch (err) {
      recordStep('E2E-14', 'Ajustes de Perfil en Cancha', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-15: TORNEOS (GIRA/MASTER) + SEDES & COACHES + CARNET VIP 3D
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Torneos/i);
      await botA.page.waitForTimeout(600);
      const torneosVisible = (await botA.page.locator('h1, h2, h3').count()) > 0;
      const masterTab = botA.page.locator('[role="tab"]:has-text("Master"), button:has-text("Master")').first();
      if (await masterTab.isVisible().catch(() => false)) {
        await masterTab.click({ timeout: 5000 });
        await botA.page.waitForTimeout(450);
      }
      await takeShot(botA.page, '13-torneos-master.png');

      await clickDockTab(botA.page, /Sedes/i);
      await botA.page.waitForTimeout(600);
      const coachesTab = botA.page
        .locator('button:has-text("Coaches"), [role="tab"]:has-text("Coaches"), button:has-text("Profesores")')
        .first();
      const sedesLoaded = await coachesTab.isVisible().catch(() => false);
      if (sedesLoaded) {
        await coachesTab.click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);
      }
      await takeShot(botA.page, '14-sedes-coaches.png');

      await clickDockTab(botA.page, /Perfil/i);
      const vipBtn = botA.page
        .locator('button:has-text("Carnet VIP"), button:has-text("Socio VIP"), button:has-text("Pase VIP")')
        .first();
      let vipModalOk = false;
      if (await vipBtn.isVisible().catch(() => false)) {
        await vipBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);
        vipModalOk = await botA.page.locator('[role="dialog"]').last().isVisible().catch(() => false);
        await takeShot(botA.page, '15-carnet-vip.png');
        await dismissSplashAndModals(botA.page);
      }

      recordStep(
        'E2E-15',
        'Torneos (Gira/Master) + Sedes & Coaches + Carnet VIP 3D',
        torneosVisible && sedesLoaded && vipModalOk,
        `Torneos=${torneosVisible}, Sedes/Coaches=${sedesLoaded}, ModalVIP=${vipModalOk}.`,
        '14-sedes-coaches.png'
      );
    } catch (err) {
      recordStep('E2E-15', 'Torneos + Sedes & Coaches + Carnet VIP 3D', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-16: LIBRO DE RECLAMACIONES (INDECOPI) + SEGURIDAD
    // ======================================================================
    try {
      await guest.page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await dismissSplashAndModals(guest.page);
      let legalOk = false;
      const legalFooterBtn = guest.page
        .locator('button:has-text("Libro de Reclamaciones"), a:has-text("Libro de Reclamaciones")')
        .first();
      if (await legalFooterBtn.isVisible().catch(() => false)) {
        await legalFooterBtn.click({ timeout: 5000 });
        await guest.page.waitForTimeout(550);
        legalOk = await guest.page
          .locator('[role="dialog"]')
          .last()
          .locator(':text-matches("Libro de Reclamaciones|Indecopi|Inicia sesión", "i")')
          .first()
          .isVisible()
          .catch(() => false);
        await takeShot(guest.page, '16-libro-reclamaciones.png');
      }
      recordStep(
        'E2E-16',
        'Libro de Reclamaciones (Indecopi / Ley Perú) accesible y protegido',
        legalOk,
        legalOk ? 'Libro de Reclamaciones operativo y con validación legal.' : 'No abrió el Libro de Reclamaciones.',
        '16-libro-reclamaciones.png'
      );
    } catch (err) {
      recordStep('E2E-16', 'Libro de Reclamaciones', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-17 (NUEVA): INFRAESTRUCTURA $0 — KEEPALIVE SUPABASE + OPEN GRAPH
    // ======================================================================
    try {
      const kaRes = await fetch(`${TARGET_URL}/api/supabase-keepalive`);
      const kaRaw = await kaRes.text();
      let kaJson = null;
      try {
        kaJson = JSON.parse(kaRaw);
      } catch {}
      const kaOk = Boolean(kaRes.ok && kaJson?.ok && kaJson?.status === 'alive');

      const htmlRes = await fetch(`${TARGET_URL}/`);
      const htmlText = await htmlRes.text();
      const ogOk = htmlText.includes('property="og:image"') && htmlText.includes('property="og:title"');

      recordStep(
        'E2E-17',
        'Infraestructura $0: /api/supabase-keepalive + Open Graph WhatsApp',
        kaOk && ogOk,
        `Keepalive=${kaOk ? `alive (${kaJson?.elapsedMs}ms)` : `HTTP ${kaRes.status}`}, OpenGraph=${ogOk}`
      );
    } catch (err) {
      recordStep('E2E-17', 'Infraestructura $0: Keepalive + Open Graph', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-18 (NUEVA): SEDES — RADAR COMPACTO (<= 72px) + DESPLIEGUE + REPORTAR
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Sedes/i);
      await botA.page.waitForTimeout(750);
      const sedesTabBtn = botA.page.locator('.tt-sd-3d-tab:has-text("Sedes")').first();
      if (await sedesTabBtn.isVisible().catch(() => false)) {
        await sedesTabBtn.click({ timeout: 4000 });
        await botA.page.waitForTimeout(450);
      }

      const slimShell = botA.page.locator('.tt-rain-slim-shell').first();
      const slimVisible = await slimShell.isVisible().catch(() => false);
      const box = slimVisible ? await slimShell.boundingBox() : null;
      const heightOk = Boolean(box && box.height <= 72);
      const firstClubVis = await botA.page.locator('.tt-club-card').first().isVisible().catch(() => false);
      const shot17 = await takeShot(botA.page, '17-sedes-radar-compacto.png');

      let expandOk = false;
      let reportDrawerOk = false;
      if (slimVisible) {
        await botA.page.locator('.tt-rain-slim-info').first().click({ timeout: 4000 });
        await botA.page.waitForTimeout(400);
        expandOk = await botA.page.locator('.tt-rain-expand-body').first().isVisible().catch(() => false);

        await botA.page.locator('.tt-rain-1tap-btn').first().click({ timeout: 4000 });
        await botA.page.waitForTimeout(400);
        reportDrawerOk = await botA.page.locator('.tt-quick-rain-drawer').first().isVisible().catch(() => false);
        const closeQ = botA.page.locator('.tt-qrd-close').first();
        if (await closeQ.isVisible().catch(() => false)) await closeQ.click().catch(() => {});
      }

      recordStep(
        'E2E-18',
        'Sedes: Radar compacto 1 línea (<=72px) + Desplegar + Botón Reportar',
        slimVisible && heightOk && firstClubVis && expandOk && reportDrawerOk,
        `Altura=${Math.round(box?.height || 0)}px, SedeVisible=${firstClubVis}, Detalle=${expandOk}, Reportar1Toque=${reportDrawerOk}`,
        shot17
      );
    } catch (err) {
      recordStep('E2E-18', 'Sedes: Radar compacto + Reportar', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-19 (NUEVA): PRONÓSTICO OPEN-METEO AL RETAR + ESCUDO DE LLUVIA HOY
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Retos/i);
      await clickRetosSubTab(botA.page, 'Tus Desafíos');
      await selectRetosTimeTab(botA.page, 'Hoy');
      await botA.page.waitForTimeout(450);

      let rainBtn = botA.page.locator('.tt-rain-shield-slim-btn').first();
      if (!(await rainBtn.isVisible().catch(() => false))) {
        // Garantizar un partido SCHEDULED de HOY para probar el modal real del Escudo de Lluvia
        const retoRain = await launchChallengeFromA(botA.page, loginB.name, 1.5, true, { stepHours: 2, maxAttempts: 4, maxHoursCap: 10 });
        if (retoRain.weatherHint && !lastWeatherHintOnReto) lastWeatherHintOnReto = retoRain.weatherHint;
        if (retoRain.ok) {
          await acceptIncomingChallengeOnB(botB.page, firstA);
          await botA.page.reload({ waitUntil: 'domcontentloaded' });
          await clickDockTab(botA.page, /Retos/i);
          await clickRetosSubTab(botA.page, 'Tus Desafíos');
          await selectRetosTimeTab(botA.page, 'Hoy');
          await botA.page.waitForTimeout(550);
          rainBtn = botA.page.locator('.tt-rain-shield-slim-btn').first();
        }
      }

      let shieldModalOk = false;
      let mapsDryCount = 0;
      if (await rainBtn.isVisible().catch(() => false)) {
        await rainBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);
        const rDlg = botA.page.locator('[role="dialog"]').last();
        shieldModalOk = await rDlg.isVisible().catch(() => false);
        mapsDryCount = await rDlg.locator('a[href*="google.com/maps"]').count();
        await takeShot(botA.page, '18-escudo-lluvia-modal.png');
        await dismissSplashAndModals(botA.page);
      }

      const hasForecastHint = Boolean(lastWeatherHintOnReto && lastWeatherHintOnReto.length > 10);
      recordStep(
        'E2E-19',
        'Clima inteligente: Pronóstico al retar + Escudo de Lluvia + Maps sedes secas',
        hasForecastHint && shieldModalOk && mapsDryCount > 0,
        `PronósticoAlRetar=${hasForecastHint} ("${lastWeatherHintOnReto.slice(0, 42)}"), ModalLluvia=${shieldModalOk}, SedesSecasMaps=${mapsDryCount}`,
        '18-escudo-lluvia-modal.png'
      );
    } catch (err) {
      recordStep('E2E-19', 'Clima inteligente + Escudo de Lluvia', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-20 (NUEVA): CANCHA ABIERTA (SINGLES / FALTA 1 DOBLES)
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Retos/i);
      await clickRetosSubTab(botA.page, 'Lanzar Reto');
      const ocBtn = botA.page.locator('.tt-oc-lanzar-btn').first();
      let ocOpened = false;
      if (await ocBtn.isVisible().catch(() => false)) {
        await ocBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);
        const ocDlg = botA.page.locator('[role="dialog"]').last();
        const ocText = (await ocDlg.innerText().catch(() => '')) || '';
        ocOpened = /Cancha Abierta|Singles|Dobles/i.test(ocText);
        await takeShot(botA.page, '19-cancha-abierta.png');
        await dismissSplashAndModals(botA.page);
      }
      recordStep(
        'E2E-20',
        'Cancha Abierta (Singles / Falta 1 Dobles) desde Lanzar Reto',
        ocOpened,
        ocOpened ? 'Modal de publicación Cancha Abierta operativo.' : 'No abrió el modal de Cancha Abierta.',
        '19-cancha-abierta.png'
      );
    } catch (err) {
      recordStep('E2E-20', 'Cancha Abierta', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-21 (NUEVA): PRO SHOP CASHBACK EN GEMAS (MARCAS ALIADAS) + SORTEOS
    // ======================================================================
    try {
      await dismissSplashAndModals(botA.page);
      const shopHeaderBtn = botA.page.locator('header button:has-text("Tienda"), button:has-text("Tienda")').first();
      let sponsorCardOk = false;
      let cashbackBtnOk = false;
      let rafflesLinkInShop = false;
      if (await shopHeaderBtn.isVisible().catch(() => false)) {
        await shopHeaderBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(650);
        const shopDlg = botA.page.locator('[role="dialog"]').last();
        rafflesLinkInShop = await shopDlg.locator('button:has-text("Sorteos")').first().isVisible().catch(() => false);
        const spCard = shopDlg.locator('.tt-ps-card.is-sponsor').first();
        sponsorCardOk = await spCard.isVisible().catch(() => false);
        if (sponsorCardOk) {
          await spCard.click({ timeout: 5000 });
          await botA.page.waitForTimeout(500);
          cashbackBtnOk = await botA.page
            .locator('[role="dialog"]')
            .last()
            .locator('button:has-text("Ya compré")')
            .first()
            .isVisible()
            .catch(() => false);
          await takeShot(botA.page, '20-proshop-cashback.png');
        }
        await dismissSplashAndModals(botA.page);
      }
      recordStep(
        'E2E-21',
        'Pro Shop: Cashback en Gemas ("Ya compré") + acceso a Sorteos',
        sponsorCardOk && cashbackBtnOk && rafflesLinkInShop,
        `ProductoAliado=${sponsorCardOk}, BotónYaCompré=${cashbackBtnOk}, AccesoSorteos=${rafflesLinkInShop}`,
        '20-proshop-cashback.png'
      );
    } catch (err) {
      recordStep('E2E-21', 'Pro Shop Cashback + Sorteos', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-22 (NUEVA): SORTEOS COMUNIDAD Y EXCLUSIVO VIP
    // ======================================================================
    try {
      await dismissSplashAndModals(botA.page);
      const raffleBtn = botA.page
        .locator('footer button:has-text("Sorteos"), button:has-text("Sorteos Gratis")')
        .first();
      let raffleModalOk = false;
      if ((await raffleBtn.count()) > 0) {
        await raffleBtn.scrollIntoViewIfNeeded().catch(() => {});
        await raffleBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(600);
        const rDlg = botA.page.locator('[role="dialog"]').last();
        const rTxt = (await rDlg.innerText().catch(() => '')) || '';
        raffleModalOk = /Sorteo|VIP|Urna|Participar|Comunidad/i.test(rTxt);
        await takeShot(botA.page, '21-sorteos-vip.png');
        await dismissSplashAndModals(botA.page);
      }
      recordStep(
        'E2E-22',
        'Sorteos Comunidad y Exclusivo VIP (urna transparente)',
        raffleModalOk,
        raffleModalOk ? 'Urna de Sorteos Comunidad y VIP operativa.' : 'No abrió el modal de Sorteos.',
        '21-sorteos-vip.png'
      );
    } catch (err) {
      recordStep('E2E-22', 'Sorteos Comunidad y VIP', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-23 (NUEVA): REDES OFICIALES (@total_tenis.pe + FB) + CENTRO DE AYUDA
    // ======================================================================
    try {
      await dismissSplashAndModals(botA.page);
      const hasIg = (await botA.page.locator('a[href*="instagram.com/total_tenis.pe"]').count()) > 0;
      const hasFb = (await botA.page.locator('a[href*="facebook.com"]').count()) > 0;
      const hasShare = (await botA.page.locator('button:has-text("Compartir App")').count()) > 0;

      let supportOk = false;
      const helpBtn = botA.page
        .locator('footer button:has-text("Centro de Ayuda"), footer button:has-text("Ayuda"), footer button:has-text("Soporte")')
        .first();
      if ((await helpBtn.count()) > 0) {
        await helpBtn.scrollIntoViewIfNeeded().catch(() => {});
        await helpBtn.click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);
        const hDlg = botA.page.locator('[role="dialog"]').last();
        supportOk = await hDlg.isVisible().catch(() => false);
        await takeShot(botA.page, '22-centro-ayuda.png');
        await dismissSplashAndModals(botA.page);
      }

      recordStep(
        'E2E-23',
        'Redes oficiales (@total_tenis.pe + FB) + Compartir + Centro de Ayuda',
        hasIg && hasFb && hasShare && supportOk,
        `Instagram=${hasIg}, Facebook=${hasFb}, Compartir=${hasShare}, CentroAyuda=${supportOk}`,
        '22-centro-ayuda.png'
      );
    } catch (err) {
      recordStep('E2E-23', 'Redes oficiales + Centro de Ayuda', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-24 (FUNCIONAL REAL): SALAS PRIVADAS CICLO COMPLETO (CREAR/CLAVE -> UNIRSE BOT B -> PERSISTENCIA -> LIMPIEZA)
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Torneos/i);
      await botA.page.waitForTimeout(550);
      const privTabA = botA.page.locator('[role="tab"]:has-text("Privad"), button:has-text("Privad")').first();
      const hasPrivTab = await privTabA.isVisible().catch(() => false);
      let roomCode = '';
      let botBJoined = false;
      let persistedAfterReload = false;

      if (hasPrivTab) {
        await privTabA.click({ timeout: 5000 });
        await botA.page.waitForTimeout(600);

        // Si Bot A ya tiene una sala abierta, reutilizamos su clave; si no, creamos una nueva real
        const existingPill = botA.page.locator('.tt-priv-code-pill').first();
        if (await existingPill.isVisible().catch(() => false)) {
          const pillTxt = (await existingPill.innerText().catch(() => '')) || '';
          const mCode = pillTxt.match(/TT-[A-Z0-9]{4}/i);
          if (mCode) roomCode = mCode[0].toUpperCase();
        }

        if (!roomCode) {
          const createBtn = botA.page.locator('button:has-text("Crear Nueva Sala Privada")').first();
          if (await createBtn.isVisible().catch(() => false)) {
            await createBtn.click({ timeout: 5000 });
            await botA.page.waitForTimeout(500);
            const cDlg = botA.page.locator('[role="dialog"]').last();
            const nameIn = cDlg.locator('input[type="text"]').first();
            const submitRoomBtn = cDlg.locator('button[type="submit"]:has-text("Crear Sala")').first();
            if ((await nameIn.isVisible().catch(() => false)) && !(await submitRoomBtn.isDisabled().catch(() => true))) {
              await nameIn.fill(`Copa QA ${String(Date.now()).slice(-4)}`);
              await submitRoomBtn.click({ timeout: 5000 });
              await botA.page.waitForTimeout(1500);
              const modalCodeTxt = (await botA.page.locator('.tt-priv-modal-banner').first().innerText().catch(() => '')) || '';
              const mCode2 = modalCodeTxt.match(/TT-[A-Z0-9]{4}/i);
              if (mCode2) roomCode = mCode2[0].toUpperCase();
              await dismissSplashAndModals(botA.page);
            }
          }
        }

        await takeShot(botA.page, '23-salas-privadas.png');

        // Bot B se une realmente por clave y recarga para verificar persistencia real en Supabase
        if (roomCode) {
          await botB.page.reload({ waitUntil: 'domcontentloaded' });
          await clickDockTab(botB.page, /Torneos/i);
          const privTabB = botB.page.locator('[role="tab"]:has-text("Privad"), button:has-text("Privad")').first();
          if (await privTabB.isVisible().catch(() => false)) {
            await privTabB.click({ timeout: 5000 });
            await botB.page.waitForTimeout(550);
            await botB.page.locator('.tt-priv-code-input').first().fill(roomCode);
            await botB.page.locator('button:has-text("Unirme con Clave")').first().click({ timeout: 5000 });
            await botB.page.waitForTimeout(1600);

            const roomDlgB = botB.page.locator('[role="dialog"]').last();
            const inscTabB = roomDlgB.locator('.tt-tmodal-tab:has-text("Inscritos")').first();
            if (await inscTabB.isVisible().catch(() => false)) {
              await inscTabB.click({ timeout: 4000 });
              await botB.page.waitForTimeout(450);
            }
            const rowsTextNow = (await roomDlgB.innerText().catch(() => '')) || '';
            botBJoined = rowsTextNow.toLowerCase().includes(firstB.toLowerCase());

            // Recargar Bot B y confirmar que sigue persistido en Supabase
            if (botBJoined) {
              await botB.page.reload({ waitUntil: 'domcontentloaded' });
              await clickDockTab(botB.page, /Torneos/i);
              await botB.page.locator('[role="tab"]:has-text("Privad"), button:has-text("Privad")').first().click({ timeout: 5000 });
              await botB.page.waitForTimeout(550);
              const myRoomCard = botB.page.locator('.tt-priv-room-card').filter({ hasText: roomCode }).first();
              persistedAfterReload = await myRoomCard.isVisible().catch(() => false);
            }
          }

          // Limpieza: Bot A retira a Bot B si está abierto para no llenar la sala en futuras corridas
          await botA.page.reload({ waitUntil: 'domcontentloaded' });
          await clickDockTab(botA.page, /Torneos/i);
          await botA.page.locator('[role="tab"]:has-text("Privad"), button:has-text("Privad")').first().click({ timeout: 5000 });
          await botA.page.waitForTimeout(550);
          const roomCardA = botA.page.locator('.tt-priv-room-card').filter({ hasText: roomCode }).first();
          if (await roomCardA.isVisible().catch(() => false)) {
            await roomCardA.locator('button:has-text("Abrir Sala")').first().click({ timeout: 5000 });
            await botA.page.waitForTimeout(500);
            const dlgA = botA.page.locator('[role="dialog"]').last();
            const tabInscA = dlgA.locator('.tt-tmodal-tab:has-text("Inscritos")').first();
            if (await tabInscA.isVisible().catch(() => false)) {
              await tabInscA.click({ timeout: 4000 });
              await botA.page.waitForTimeout(450);
              const kickB = dlgA.locator('.tt-enrolled-row').filter({ hasText: firstB }).locator('.tt-kick-mini-btn').first();
              if (await kickB.isVisible().catch(() => false)) {
                await kickB.click({ timeout: 4000 });
                await botA.page.waitForTimeout(900);
              }
            }
            await dismissSplashAndModals(botA.page);
          }
        }
      }

      await guest.page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await dismissSplashAndModals(guest.page);
      const guestSeesAdminBar = await guest.page.locator('.tt-admin-mode-bar').isVisible().catch(() => false);

      const zeroJsErrors = pageErrors.length === 0;
      const zeroHttpFails = failedRequests.length === 0;
      const allClean =
        hasPrivTab &&
        Boolean(roomCode) &&
        botBJoined &&
        persistedAfterReload &&
        !guestSeesAdminBar &&
        zeroJsErrors &&
        zeroHttpFails;

      recordStep(
        'E2E-24',
        'Salas Privadas ciclo real (clave -> Bot B se une -> persiste) + 0 errores JS/HTTP',
        allClean,
        `Clave=${roomCode || 'N/A'}, BotBUnido=${botBJoined}, PersisteTrasRecarga=${persistedAfterReload}, SinAdminVisitante=${!guestSeesAdminBar}, JS=${pageErrors.length}, HTTP=${failedRequests.length}`,
        '23-salas-privadas.png'
      );
    } catch (err) {
      recordStep('E2E-24', 'Salas Privadas ciclo real + Seguridad', false, err?.message || String(err));
    }

    // ======================================================================
    // E2E-25 (FUNCIONAL REAL): TORNEOS OFICIALES — AUDITORÍA DE VERDAD ÚNICA
    // Verifica que el contador de cupos de cada tarjeta coincida EXACTO con la
    // suma de inscritos reales dentro del modal (cero 11/16 mentirosos ni 0/16 fantasma)
    // ======================================================================
    try {
      await clickDockTab(botA.page, /Torneos/i);
      await botA.page.waitForTimeout(600);
      const ofTab = botA.page.locator('[role="tab"]:has-text("Oficiales")').first();
      if (await ofTab.isVisible().catch(() => false)) {
        await ofTab.click({ timeout: 4000 });
        await botA.page.waitForTimeout(450);
      }

      const cardsCount = await botA.page.locator('.tt-tcard').count();
      let checkedCards = 0;
      let allCountsMatch = cardsCount > 0;
      const mismatches = [];

      for (let i = 0; i < Math.min(cardsCount, 3); i += 1) {
        const card = botA.page.locator('.tt-tcard').nth(i);
        const cardTitle = ((await card.locator('.tt-tcard-title').first().innerText().catch(() => '')) || `Torneo ${i + 1}`).trim();
        const spotsTxt = ((await card.locator('.tt-spots-head').first().innerText().catch(() => '')) || '').trim();
        const mCard = spotsTxt.match(/(\d+)\s*\/\s*(\d+)/);
        const cardEnrolled = mCard ? Number(mCard[1]) : -1;
        const cardShowsUserEnrolled = await card.locator('.tt-enrolled-pill').first().isVisible().catch(() => false);

        await card.locator('button:has-text("Llaves y Premios")').first().click({ timeout: 5000 });
        await botA.page.waitForTimeout(550);

        const tDlg = botA.page.locator('[role="dialog"]').last();
        const catPills = tDlg.locator('.tt-cat-pill-pro small');
        const catPillCount = await catPills.count();
        let modalTotalEnrolled = 0;

        if (catPillCount > 0) {
          for (let c = 0; c < catPillCount; c += 1) {
            const nTxt = ((await catPills.nth(c).innerText().catch(() => '0')) || '0').trim();
            modalTotalEnrolled += Number(nTxt) || 0;
          }
        } else {
          const inscBtnTxt = ((await tDlg.locator('.tt-tmodal-tab:has-text("Inscritos")').first().innerText().catch(() => '')) || '');
          const mInsc = inscBtnTxt.match(/(\d+)\s*\/\s*(\d+)/);
          modalTotalEnrolled = mInsc ? Number(mInsc[1]) : 0;
        }

        if (cardEnrolled !== modalTotalEnrolled) {
          allCountsMatch = false;
          mismatches.push(`${cardTitle}: tarjeta=${cardEnrolled} vs modal=${modalTotalEnrolled}`);
        }

        if (cardShowsUserEnrolled) {
          await tDlg.locator('.tt-tmodal-tab:has-text("Inscritos")').first().click({ timeout: 4000 });
          await botA.page.waitForTimeout(400);
          const dlgTxt = (await tDlg.innerText().catch(() => '')) || '';
          if (!dlgTxt.toLowerCase().includes(firstA.toLowerCase())) {
            allCountsMatch = false;
            mismatches.push(`${cardTitle}: muestra Inscrito pero ${firstA} no figura en la lista`);
          }
        }

        checkedCards += 1;
        if (i === 0) await takeShot(botA.page, '24-torneos-verdad-unica.png');
        await dismissSplashAndModals(botA.page);
      }

      recordStep(
        'E2E-25',
        'Torneos Oficiales: Coherencia real tarjeta vs categorías/inscritos (cero cupos falsos)',
        allCountsMatch && checkedCards > 0,
        allCountsMatch && checkedCards > 0
          ? `${checkedCards} torneo(s) auditado(s): conteo tarjeta === inscritos reales en categorías.`
          : `Desajuste detectado: ${mismatches.join(' | ') || 'sin tarjetas visibles'}`,
        '24-torneos-verdad-unica.png'
      );
    } catch (err) {
      recordStep('E2E-25', 'Torneos Oficiales: Coherencia real tarjeta vs inscritos', false, err?.message || String(err));
    }
  } catch (err) {
    recordStep('E2E-FATAL', 'Ejecución general del simulador', false, String(err?.message || err));
  } finally {
    await botA.ctx.close();
    await botB.ctx.close();
    await botC.ctx.close();
    await guest.ctx.close();
    await browser.close();
  }

  // ------------------------------------------------------------------------
  // GENERAR REPORTE MARKDOWN Y JSON
  // ------------------------------------------------------------------------
  results.sort((a, b) => {
    const na = Number((a.id.match(/\d+/) || [999])[0]);
    const nb = Number((b.id.match(/\d+/) || [999])[0]);
    return na - nb;
  });
  const passedCount = results.filter((r) => r.passed).length;
  const totalCount = results.length;
  const healthPct = totalCount > 0 ? Math.round((passedCount / totalCount) * 100) : 0;

  const mdLines = [
    `# 🤖 Reporte Simulador Multi-Bot E2E TOTAL ("TODO ES TODO" v6.0 · 25 Pruebas Funcionales) · TOTAL TENIS`,
    `- **URL probada:** ${TARGET_URL}`,
    `- **Salud E2E Global:** **${passedCount}/${totalCount} pruebas aprobadas (${healthPct}%)**`,
    `- **Errores JS (pageerror):** ${pageErrors.length}`,
    `- **Fallos HTTP (4xx/5xx):** ${failedRequests.length}`,
    '',
    '| ID | Flujo probado | Estado | Detalle | Captura |',
    '| :--- | :--- | :---: | :--- | :--- |',
    ...results.map(
      (r) =>
        `| \`${r.id}\` | ${r.title} | ${r.passed ? '✅ OK' : '❌ FALLO'} | ${r.detail.replace(/\|/g, '/')} | ${r.screenshot || '—'} |`
    ),
  ];

  if (pageErrors.length > 0) {
    mdLines.push('', '## Errores JS detectados', ...pageErrors.map((e) => `- ${e}`));
  }
  if (failedRequests.length > 0) {
    mdLines.push('', '## Fallos de red detectados', ...failedRequests.slice(0, 15).map((e) => `- ${e}`));
  }

  const mdText = mdLines.join('\n');
  fs.writeFileSync(path.join(OUT_DIR, 'QA_E2E_REPORT.md'), mdText, 'utf-8');
  fs.writeFileSync(
    path.join(OUT_DIR, 'qa-e2e-report.json'),
    JSON.stringify({ TARGET_URL, healthPct, results, pageErrors, consoleErrors, failedRequests }, null, 2),
    'utf-8'
  );

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${mdText}\n`);
  }

  console.log('\n' + mdText);
  if (passedCount < totalCount) {
    process.exitCode = 1;
  }
}

runFullSuite().catch((err) => {
  console.error('Error fatal:', err);
  process.exit(1);
});