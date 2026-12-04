/* ==========================================================================
   TOTAL TENIS · ESCUDO DE LLUVIA HUANCAYO (OPEN-METEO $0) + APIS NATIVAS
   - Open-Meteo Combo Altura: lluvia horaria, memoria de arcilla (últimas 3h),
     Índice UV (3,259 msnm) y hora exacta del atardecer en America/Lima.
   - Validación GPS suave (Haversine local, 0 costo API Maps).
   - Seguridad anti-trampa de 2 caminos (lluvia verificada vs confirmación rival).
   - Pausa flexible por lluvia (hasta 7 días, a libre consideración de jugadores).
   - Screen Wake Lock API (Modo Árbitro) + Web Share API nativa.
   ========================================================================== */

export const RAIN_PAUSE_MAX_DAYS = 7;
export const RAIN_PAUSE_MAX_MS = RAIN_PAUSE_MAX_DAYS * 24 * 60 * 60 * 1000;
const WEATHER_CACHE_KEY = 'tt_openmeteo_hyo_v2';
const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000; // 15 min

// Coordenadas aproximadas de las sedes oficiales en Huancayo, Perú
export const CLUB_GPS_COORDS = {
  'club-country': { lat: -12.0432, lon: -75.2175, label: 'El Tambo · Los Huancas' },
  'club-romina': { lat: -12.0478, lon: -75.2134, label: 'El Tambo · Academia Cutipa' },
  'club-cutipa': { lat: -12.0478, lon: -75.2134, label: 'El Tambo · Academia Cutipa' },
  'club-tauro': { lat: -12.0655, lon: -75.2102, label: 'Huancayo Centro · Club Tauro' },
  'club-inkas': { lat: -12.0598, lon: -75.1972, label: 'San Carlos · Club Los Inkas' },
  default: { lat: -12.0651, lon: -75.2049, label: 'Huancayo, Perú' },
};

export function getClubCoords(clubId) {
  if (!clubId) return CLUB_GPS_COORDS.default;
  return CLUB_GPS_COORDS[clubId] || CLUB_GPS_COORDS.default;
}

/* --------------------------------------------------------------------------
   1. OPEN-METEO "COMBO ALTURA" (100 % GRATIS · SIN API KEY)
   -------------------------------------------------------------------------- */
function getPeruCurrentHourIsoKey(date = new Date()) {
  try {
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
    const rawH = String(map.hour || '00');
    const hh = rawH === '24' ? '00' : rawH.padStart(2, '0');
    const mm = String(map.month || '01').padStart(2, '0');
    const dd = String(map.day || '01').padStart(2, '0');
    return `${map.year}-${mm}-${dd}T${hh}:00`;
  } catch {
    return date.toISOString().slice(0, 13) + ':00';
  }
}

function formatIsoClockEs(isoStr) {
  if (!isoStr || typeof isoStr !== 'string') return '';
  const m = isoStr.match(/T(\d{2}):(\d{2})/);
  if (!m) return '';
  const h = Number(m[1]);
  const min = m[2];
  const suffix = h >= 12 ? 'p. m.' : 'a. m.';
  const h12 = h % 12 || 12;
  return `${h12}:${min} ${suffix}`;
}

export function getUvBadgeInfo(uvValue) {
  const uv = Number(uvValue) || 0;
  if (uv >= 11) return { uv: Math.round(uv), level: 'Extremo', tip: 'Bloqueador y gorra', tone: 'danger' };
  if (uv >= 8) return { uv: Math.round(uv), level: 'Muy alto', tip: 'Usa bloqueador SPF 50+', tone: 'gold' };
  if (uv >= 6) return { uv: Math.round(uv), level: 'Alto', tip: 'Protector recomendado', tone: 'gold' };
  if (uv >= 3) return { uv: Math.round(uv), level: 'Moderado', tip: 'Buena visibilidad', tone: 'sky' };
  return { uv: Math.round(uv), level: 'Bajo', tip: 'Ideal para jugar', tone: 'emerald' };
}

export function interpretOpenMeteoPayload(raw, coordsLabel = 'Huancayo') {
  if (!raw?.hourly?.time?.length) return null;

  const times = raw.hourly.time;
  const precip = raw.hourly.precipitation || [];
  const probs = raw.hourly.precipitation_probability || [];
  const uvs = raw.hourly.uv_index || [];
  const winds = raw.hourly.wind_speed_10m || [];
  const temps = raw.hourly.temperature_2m || [];

  const nowKey = getPeruCurrentHourIsoKey(new Date());
  let nowIdx = times.findIndex((t) => t === nowKey);
  if (nowIdx < 0) {
    nowIdx = Math.min(3, Math.max(0, times.length - 1));
  }

  // Memoria de arcilla: mm acumulados en las 3 horas previas
  let past3hRainMm = 0;
  for (let i = Math.max(0, nowIdx - 3); i < nowIdx; i += 1) {
    past3hRainMm += Number(precip[i]) || 0;
  }
  past3hRainMm = Math.round(past3hRainMm * 10) / 10;

  const currentRainMm = Math.round((Number(precip[nowIdx]) || 0) * 10) / 10;
  const currentProb = Math.round(Number(probs[nowIdx]) || 0);
  const currentTemp = Number.isFinite(Number(temps[nowIdx])) ? Math.round(Number(temps[nowIdx])) : 18;
  const currentUv = Number(uvs[nowIdx]) || 0;
  const currentWindKmh = Math.round(Number(winds[nowIdx]) || 0);

  // Ventana próximas 3 horas
  let next3hMaxProb = currentProb;
  let next3hRainMm = currentRainMm;
  const hourlyMap = {};
  times.forEach((t, idx) => {
    hourlyMap[t] = {
      time: t,
      rainMm: Math.round((Number(precip[idx]) || 0) * 10) / 10,
      prob: Math.round(Number(probs[idx]) || 0),
      temp: Number.isFinite(Number(temps[idx])) ? Math.round(Number(temps[idx])) : null,
      uv: Number(uvs[idx]) || 0,
      windKmh: Math.round(Number(winds[idx]) || 0),
    };
  });

  for (let i = nowIdx; i <= Math.min(times.length - 1, nowIdx + 3); i += 1) {
    const pVal = Math.round(Number(probs[i]) || 0);
    if (pVal > next3hMaxProb) next3hMaxProb = pVal;
    if (i > nowIdx) next3hRainMm += Number(precip[i]) || 0;
  }
  next3hRainMm = Math.round(next3hRainMm * 10) / 10;

  const todayDateIso = nowKey.slice(0, 10);
  const dailyTimes = Array.isArray(raw?.daily?.time) ? raw.daily.time : [];
  const todayDailyIdx = dailyTimes.indexOf(todayDateIso);
  const sunsetIso = Array.isArray(raw?.daily?.sunset)
    ? raw.daily.sunset[todayDailyIdx >= 0 ? todayDailyIdx : 0] || ''
    : '';
  const sunsetLabel = formatIsoClockEs(sunsetIso) || '6:10 p. m.';

  let clayStatusKey = 'seco';
  let clayStatusLabel = 'Cancha seca · Óptima';
  let clayNote = `Sin lluvia reciente · ${currentTemp}°C`;

  if (currentRainMm >= 0.8) {
    clayStatusKey = 'lluvia';
    clayStatusLabel = 'Lluvia activa en zona';
    clayNote = `${currentRainMm} mm/h ahora · Riesgo de encharcamiento`;
  } else if (currentRainMm >= 0.2 || (currentProb >= 70 && next3hRainMm >= 0.5)) {
    clayStatusKey = 'llovizna';
    clayStatusLabel = 'Llovizna / Prob. alta';
    clayNote = `${next3hMaxProb}% prob. próximas 3 h`;
  } else if (past3hRainMm >= 2.0) {
    clayStatusKey = 'humeda';
    clayStatusLabel = 'Arcilla húmeda (llovió hace poco)';
    clayNote = `Cayeron ${past3hRainMm} mm en las últimas 3 h · Secando`;
  } else if (next3hMaxProb >= 60) {
    clayStatusKey = 'llovizna';
    clayStatusLabel = `Riesgo de lluvia (${next3hMaxProb}%)`;
    clayNote = 'Revisa el cielo antes de salir al club';
  }

  const isVerifiedRainByRadar =
    currentRainMm >= 0.5 || past3hRainMm >= 2.0 || (next3hMaxProb >= 70 && next3hRainMm >= 0.5);

  return {
    fetchedAt: Date.now(),
    locationLabel: coordsLabel,
    currentTemp,
    currentRainMm,
    currentProb,
    past3hRainMm,
    next3hMaxProb,
    next3hRainMm,
    currentUv,
    uvInfo: getUvBadgeInfo(currentUv),
    currentWindKmh,
    sunsetIso,
    sunsetLabel,
    clayStatusKey,
    clayStatusLabel,
    clayNote,
    isVerifiedRainByRadar,
    hourlyMap,
  };
}

export async function fetchHuancayoRadarWeather(clubId = 'default', forceRefresh = false) {
  const coords = getClubCoords(clubId);
  const cacheBucket = `${WEATHER_CACHE_KEY}_${clubId || 'default'}`;

  if (!forceRefresh && typeof window !== 'undefined') {
    try {
      const cachedRaw = window.sessionStorage.getItem(cacheBucket);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed?.fetchedAt && Date.now() - parsed.fetchedAt < WEATHER_CACHE_TTL_MS) {
          return parsed;
        }
      }
    } catch {
      // continuar
    }
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}` +
      `&hourly=temperature_2m,precipitation_probability,precipitation,uv_index,wind_speed_10m` +
      `&daily=sunset&timezone=America%2FLima&past_days=1&forecast_days=5`;

    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    const summary = interpretOpenMeteoPayload(json, coords.label);

    if (summary && typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(cacheBucket, JSON.stringify(summary));
      } catch {
        // continuar
      }
    }
    return summary;
  } catch {
    return null;
  }
}

export function getMatchHourForecast(radarData, scheduledIso) {
  if (!radarData?.hourlyMap || !scheduledIso) return null;
  const dt = new Date(scheduledIso);
  if (Number.isNaN(dt.getTime())) return null;
  const key = getPeruCurrentHourIsoKey(dt);
  const slot = radarData.hourlyMap[key];
  if (!slot) return null;
  return {
    ...slot,
    isRainRisk: slot.rainMm >= 0.4 || slot.prob >= 60,
    sunsetLabel: radarData.sunsetLabel,
    past3hRainMm: radarData.past3hRainMm,
  };
}

/* --------------------------------------------------------------------------
   2. GEOLOCALIZACIÓN SUAVE (DISTANCIA AL CLUB · SIN API DE GOOGLE MAPS)
   -------------------------------------------------------------------------- */
export function computeHaversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function requestSoftUserLocation(timeoutMs = 5500) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      () => resolve(null),
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 300000 }
    );
  });
}

export function getDistanceToClubKm(userCoords, clubId) {
  if (!userCoords || !clubId) return null;
  const target = getClubCoords(clubId);
  return computeHaversineKm(userCoords.lat, userCoords.lon, target.lat, target.lon);
}

/* --------------------------------------------------------------------------
   3. ESCUDO DE LLUVIA: SEGURIDAD 2 CAMINOS + SEDES SECAS + PAUSA 7 DÍAS
   -------------------------------------------------------------------------- */
export function evaluateRainShieldEligibility({ challenge, clubs = [], radarData = null }) {
  const club = (clubs || []).find(
    (c) => c.id === challenge?.clubId || c.name === challenge?.clubName
  );
  const condKey = String(club?.climaBase?.conditionKey || 'seco').toLowerCase();
  const updatedMs = club?.climaBase?.updatedAt ? new Date(club.climaBase.updatedAt).getTime() : 0;
  const clubReportRecent =
    !updatedMs || Number.isNaN(updatedMs) || Date.now() - updatedMs <= 4 * 3600 * 1000;

  const schedRaw = challenge?.scheduledIso || challenge?.scheduledAt;
  const schedMs = schedRaw ? new Date(schedRaw).getTime() : 0;
  const hoursUntilMatch =
    schedMs && !Number.isNaN(schedMs) ? (schedMs - Date.now()) / (3600 * 1000) : 0;
  const isNearOrLive = hoursUntilMatch <= 4;

  const clubReportsRain =
    isNearOrLive && (condKey === 'lluvia' || condKey === 'llovizna') && clubReportRecent;
  const radarReportsRain = isNearOrLive && Boolean(radarData?.isVerifiedRainByRadar);

  const matchSlot = getMatchHourForecast(radarData, schedRaw);
  const matchHourRain = Boolean(matchSlot?.isRainRisk);

  if (clubReportsRain) {
    return {
      isVerifiedRain: true,
      source: 'CLUB',
      sourceLabel: `Confirmado en sede (${condKey === 'lluvia' ? 'Lluvia' : 'Llovizna'})`,
    };
  }
  if (radarReportsRain || matchHourRain) {
    return {
      isVerifiedRain: true,
      source: 'RADAR',
      sourceLabel:
        isNearOrLive && radarData?.past3hRainMm >= 2.0
          ? `Radar Open-Meteo: ${radarData.past3hRainMm} mm recientes (arcilla húmeda)`
          : `Radar Open-Meteo: ${matchSlot?.prob || radarData?.next3hMaxProb || 70}% prob. lluvia`,
    };
  }
  return {
    isVerifiedRain: false,
    source: 'DRY',
    sourceLabel: 'La sede figura seca · Requiere confirmación de tu rival',
  };
}

export function findDryAlternativeClubs(currentClubId, clubs = [], userCoords = null) {
  return (clubs || [])
    .filter((c) => c && c.active !== false && c.id !== currentClubId)
    .filter((c) => {
      const k = String(c.climaBase?.conditionKey || 'seco').toLowerCase();
      return k === 'seco' || k === 'humeda';
    })
    .map((c) => ({
      id: c.id,
      name: c.name,
      shortName: c.shortName || c.name,
      district: c.district || 'Huancayo',
      conditionKey: String(c.climaBase?.conditionKey || 'seco').toLowerCase(),
      distanceKm: userCoords ? getDistanceToClubKm(userCoords, c.id) : null,
      mapsUrl:
        c.mapsUrl ||
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
          `${c.name || 'Club de Tenis'} Huancayo Peru`
        )}`,
    }))
    .sort((a, b) => {
      if (a.conditionKey !== b.conditionKey) return a.conditionKey === 'seco' ? -1 : 1;
      if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
      return 0;
    });
}

export function getRainPauseMeta(challenge) {
  const rp = challenge?.liveScore?._meta?.rainPause;
  if (!rp || !rp.active) return null;
  const expiresMs = rp.expiresAt ? new Date(rp.expiresAt).getTime() : 0;
  const nowMs = Date.now();
  if (expiresMs && !Number.isNaN(expiresMs) && nowMs > expiresMs) {
    return { ...rp, expired: true, daysLeft: 0 };
  }
  const daysLeft = expiresMs
    ? Math.max(1, Math.ceil((expiresMs - nowMs) / (24 * 3600 * 1000)))
    : RAIN_PAUSE_MAX_DAYS;
  return { ...rp, expired: false, daysLeft };
}

export function isMatchRainPausedActive(challenge) {
  const meta = getRainPauseMeta(challenge);
  return Boolean(meta && !meta.expired);
}

/* --------------------------------------------------------------------------
   4. SCREEN WAKE LOCK API (MODO ÁRBITRO · PANTALLA SIEMPRE ENCENDIDA)
   -------------------------------------------------------------------------- */
export async function requestScreenWakeLock() {
  if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
    return null;
  }
  try {
    return await navigator.wakeLock.request('screen');
  } catch {
    return null;
  }
}

export async function releaseScreenWakeLock(sentinel) {
  if (!sentinel) return;
  try {
    await sentinel.release();
  } catch {
    // ignorar
  }
}

/* --------------------------------------------------------------------------
   5. WEB SHARE API NATIVA (COMPARTIR EN 1 TOQUE · FALLBACK PORTAPAPELES)
   -------------------------------------------------------------------------- */
export async function shareNativeOrCopy({ title = 'TOTAL TENIS', text = '', url = '' }) {
  const finalUrl = url || (typeof window !== 'undefined' ? window.location.origin : '');
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url: finalUrl });
      return { ok: true, method: 'native' };
    } catch (err) {
      if (err?.name === 'AbortError') return { ok: false, method: 'cancelled' };
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text ? `${text}\n${finalUrl}` : finalUrl);
      return { ok: true, method: 'clipboard' };
    }
  } catch {
    // continuar
  }
  return { ok: false, method: 'unsupported' };
}
