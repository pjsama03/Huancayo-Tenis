import React, { useEffect, useMemo, useState } from 'react';
import {
  ASSETS,
  EmptyStateCard,
  IconBadge,
  ModalPortal,
  SmartImage,
  TTIcon,
  triggerHaptic,
} from '../components/AppIcons';
import { APP_CONFIG, INITIAL_CLUBS } from '../data/playersAndClubsData';
import { buildWhatsappLink, incrementCoachMetric } from '../utils/cloudService';
import {
  fetchHuancayoRadarWeather,
  findDryAlternativeClubs,
  getDistanceToClubKm,
  requestSoftUserLocation,
} from '../utils/rainShieldAndNative';

/* ==========================================================================
   ESTADOS DE CLIMA EN VIVO (CON TUS 4 ACTIVOS 3D OFICIALES)
   ========================================================================== */
const WEATHER_CONDITIONS = [
  {
    key: 'seco',
    label: 'Cancha Seca',
    shortLabel: 'Seca',
    temp: '21°C',
    note: 'Condición óptima · Lista para jugar',
    image: ASSETS.climaSeco,
    tone: 'emerald',
  },
  {
    key: 'humeda',
    label: 'Arcilla Húmeda',
    shortLabel: 'Húmeda',
    temp: '17°C',
    note: 'Bote lento · Se juega con normalidad',
    image: ASSETS.climaHumedad,
    tone: 'sky',
  },
  {
    key: 'llovizna',
    label: 'Llovizna Ligera',
    shortLabel: 'Llovizna',
    temp: '14°C',
    note: 'Precaución · Verificar con recepción',
    image: ASSETS.climaLlovizna,
    tone: 'gold',
  },
  {
    key: 'lluvia',
    label: 'Lluvia / Pausa',
    shortLabel: 'Lluvia',
    temp: '12°C',
    note: 'Canchas detenidas · Aplica reprogramación',
    image: ASSETS.climaLluvia,
    tone: 'danger',
  },
];


/* ==========================================================================
   FILTROS UNIVERSALES + SELLO DE FRESCURA (CONTRATO EXACTO CON PartnerStudio)
   ========================================================================== */
const COACH_LEVEL_FILTERS = [
  { id: 'ALL', label: 'Todos los niveles' },
  { id: 'cero', label: 'Desde Cero / 5ª P' },
  { id: 'intermedio', label: 'Intermedio (5ª B–A)' },
  { id: 'avanzado', label: 'Avanzado (4ª–2ª)' },
];

const COACH_AGE_FILTERS = [
  { id: 'ALL', label: 'Todas las edades' },
  { id: 'ninos', label: 'Niños (6–12)' },
  { id: 'juveniles', label: 'Juveniles (13–17)' },
  { id: 'adultos', label: 'Adultos (+18)' },
  { id: 'senior', label: 'Senior (+40)' },
];

const CLUB_VITRINA_FILTERS = [
  { id: 'ALL', label: 'Todo' },
  { id: 'bebidas', label: 'Bebidas' },
  { id: 'alimentos', label: 'Alimentos' },
  { id: 'alquiler', label: 'Alquiler' },
  { id: 'tienda', label: 'Pelotas' },
  { id: 'servicio', label: 'Servicios' },
];

const LEVEL_LABELS = {
  todos: 'Todos los niveles',
  cero: 'Desde Cero / 5ª P',
  intermedio: 'Intermedio (5ª B–A)',
  avanzado: 'Avanzado (4ª–2ª)',
};

const AGE_LABELS = {
  todas: 'Todas las edades',
  ninos: 'Niños (6–12)',
  juveniles: 'Juveniles (13–17)',
  adultos: 'Adultos (+18)',
  senior: 'Senior (+40)',
};

const SRV_CAT_LABELS = {
  bebidas: 'Agua / Bebidas',
  alimentos: 'Alimentos / Café',
  alquiler: 'Alquiler Equipo',
  tienda: 'Pelotas / Tienda',
  servicio: 'Servicio en Sede',
};

function getFreshnessInfo(isoStr) {
  if (!isoStr) return { text: 'Agenda activa', isToday: false };
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return { text: 'Agenda activa', isToday: false };
  const now = new Date();
  const todayPeru = now.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  const targetPeru = dt.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
  const timeEs = dt.toLocaleTimeString('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  if (todayPeru === targetPeru) {
    return { text: `Actualizado hoy · ${timeEs}`, isToday: true };
  }
  const diffDays = Math.max(1, Math.round((now.getTime() - dt.getTime()) / (24 * 3600 * 1000)));
  if (diffDays === 1) return { text: 'Actualizado ayer', isToday: false };
  if (diffDays <= 7) return { text: `Actualizado hace ${diffDays} días`, isToday: false };
  return { text: 'Agenda verificada', isToday: false };
}

const DEFAULT_CLUB_VITRINA = [
  {
    id: 'srv-agua',
    category: 'bebidas',
    title: 'Agua mineral / Isotónico frío',
    desc: 'Botella helada lista en recepción',
    price: 5,
    vipPrice: 4,
    photoUrl: '',
    available: true,
  },
  {
    id: 'srv-alquiler',
    category: 'alquiler',
    title: 'Alquiler de Raqueta Pro',
    desc: 'Grip renovado + 3 pelotas de práctica',
    price: 15,
    vipPrice: 10,
    photoUrl: '',
    available: true,
  },
  {
    id: 'srv-pelotas',
    category: 'tienda',
    title: 'Tarro de Pelotas Presurizadas (x3)',
    desc: 'Bote oficial para arcilla en altura',
    price: 38,
    vipPrice: 34,
    photoUrl: '',
    available: true,
  },
  {
    id: 'srv-cafe',
    category: 'alimentos',
    title: 'Snack deportivo & Café pasado',
    desc: 'Plátano, barra energética o sándwich en terraza',
    price: 12,
    vipPrice: 10,
    photoUrl: '',
    available: true,
  },
];

/* ==========================================================================
   SEEDS DE ENRIQUECIMIENTO (HIDRATACIÓN ANTI-VACÍOS SI SUPABASE TIENE [])
   Si el club o coach edita algo en Estudio Aliado, sus datos de Supabase ganan.
   (Sin "Código VIP": los beneficios VIP se validan con Carnet Digital 3D).
   ========================================================================== */
const CLUB_ENRICHMENT_MAP = {
  'club-country': {
    logo: ASSETS.clubCountry,
    cover: ASSETS.sedeCountry,
    district: 'El Tambo',
    address: 'Av. Mariscal Castilla Km 4.5, El Tambo, Huancayo',
    hours: '06:00 a. m. – 10:00 p. m.',
    surface: 'Arcilla Profesional',
    courtsCount: 6,
    dayRate: 36,
    nightRate: 46,
    vipDayRate: 28,
    vipNightRate: 38,
    whatsapp: '51964812340',
    bookingUrl: '',
    freeHoursToday: 'Hoy · 05:00 p. m. y 07:00 p. m.',
    gallery: [
      { url: ASSETS.sedeCountry, caption: 'Cancha Central de Arcilla · Vista Panorámica' },
      { url: ASSETS.torneoApertura, caption: 'Pistas iluminadas para retos nocturnos' },
      { url: ASSETS.torneoDoblesValle, caption: 'Zona de partidos oficiales y dobles' },
    ],
    videos: [
      {
        id: 'v-country-1',
        title: 'Recorrido Cancha Central Los Huancas',
        duration: '0:28',
        url: ASSETS.videoCircuito1,
        poster: ASSETS.sedeCountry,
      },
    ],
    facilities: [
      { icon: 'club', title: '6 canchas de arcilla', detail: 'Mantenimiento diario con polvo fino' },
      { icon: 'sun', title: 'Iluminación LED pro', detail: 'Partidos nocturnos hasta las 10:00 p. m.' },
      { icon: 'shield', title: 'Estacionamiento privado', detail: 'Vigilancia y vestuarios con ducha' },
      { icon: 'shop', title: 'Cafetería & Terraza', detail: 'Hidratación y vista a la cancha central' },
    ],
    promos: [
      {
        id: 'pr-c1',
        tag: 'HORAS VALLE',
        title: 'Mañanas Activas · 20% OFF',
        schedule: 'Lun a Vie · 09:00 a. m. – 12:00 p. m.',
        priceText: 'S/ 29 / hora',
      },
      {
        id: 'pr-c2',
        tag: 'DOBLES',
        title: 'Bono 2 Horas Dobles + Agua',
        schedule: 'Mar y Jue · 02:00 p. m. – 05:00 p. m.',
        priceText: 'S/ 62 total',
      },
    ],
    vipBenefits: [
      'Tarifa preferencial VIP desde S/ 28 en horario diurno',
      'Prioridad de reserva en canchas iluminadas (6–9 p. m.)',
      'Descuento en tarros de pelotas y encordado en sede',
    ],
    internalEvents: [
      {
        id: 'ev-c1',
        title: 'Noche de Dobles Los Huancas',
        date: 'Este Viernes · 7:00 p. m.',
        spots: '10 / 16 cupos',
        pct: 63,
        fee: 'S/ 25',
      },
    ],
  },
  'club-romina': {
    logo: ASSETS.clubRomina,
    cover: ASSETS.sedeRomina,
    district: 'El Tambo',
    address: 'Prolongación Nemesio Ráez 420, El Tambo, Huancayo',
    hours: '06:30 a. m. – 09:30 p. m.',
    surface: 'Arcilla Formativa',
    courtsCount: 3,
    dayRate: 30,
    nightRate: 40,
    vipDayRate: 24,
    vipNightRate: 34,
    whatsapp: '51964201001',
    bookingUrl: '',
    freeHoursToday: 'Hoy · 04:00 p. m. – 06:00 p. m.',
    gallery: [
      { url: ASSETS.sedeRomina, caption: 'Canchas de arcilla · Academia Romina Cutipa' },
      { url: ASSETS.portadaTipsSemana, caption: 'Zona de entrenamiento técnico y canastos' },
      { url: ASSETS.torneoAltura, caption: 'Ambiente de competencia en altura' },
    ],
    videos: [
      {
        id: 'v-romina-club',
        title: 'Tour Academia Romina Cutipa en Cancha',
        duration: '0:32',
        url: ASSETS.videoCircuito2,
        poster: ASSETS.sedeRomina,
      },
    ],
    facilities: [
      { icon: 'club', title: '3 pistas de arcilla', detail: 'Piso compacto ideal para entrenamiento' },
      { icon: 'video', title: 'Cancha con video análisis', detail: 'Soporte para grabar saque y derecha' },
      { icon: 'users', title: 'Academia formativa', detail: 'Grupos por categoría y sparring' },
      { icon: 'shield', title: 'Zona de calentamiento', detail: 'Conos, escaleras y estación de agua' },
    ],
    promos: [
      {
        id: 'pr-r1',
        tag: 'HORAS VALLE',
        title: 'Turno Mediodía Entrenamiento',
        schedule: 'Lun a Vie · 11:00 a. m. – 02:30 p. m.',
        priceText: 'S/ 24 / hora',
      },
      {
        id: 'pr-r2',
        tag: 'PACK 4H',
        title: 'Bono Mensual de Práctica (4 hrs)',
        schedule: 'Horario diurno flexible',
        priceText: 'S/ 96 pack',
      },
    ],
    vipBenefits: [
      'Ahorro directo de S/ 6 por hora en cada reserva',
      'Primera evaluación técnica de 15 min incluida con Academia',
      'Acceso prioritario a clínicas de fin de semana',
    ],
    internalEvents: [
      {
        id: 'ev-r1',
        title: 'Clínica Abierta de Topspin & Saque',
        date: 'Sábado · 10:00 a. m.',
        spots: '6 / 8 cupos',
        pct: 75,
        fee: 'S/ 35',
      },
    ],
  },
  'club-tauro': {
    logo: ASSETS.clubTauro,
    cover: ASSETS.sedeTauro,
    district: 'Huancayo Centro',
    address: 'Av. Ferrocarril Norte 1180, Huancayo',
    hours: '07:00 a. m. – 10:00 p. m.',
    surface: 'Arcilla Competitiva',
    courtsCount: 4,
    dayRate: 32,
    nightRate: 42,
    vipDayRate: 26,
    vipNightRate: 36,
    whatsapp: '51964501220',
    bookingUrl: '',
    freeHoursToday: 'Hoy · 08:00 p. m. (LED)',
    gallery: [
      { url: ASSETS.sedeTauro, caption: 'Canchas competitivas · Club Tauro Tenis' },
      { url: ASSETS.torneoMasterTop8, caption: 'Iluminación nocturna LED de torneo' },
    ],
    videos: [
      {
        id: 'v-tauro-1',
        title: 'Ambiente de Retos Nocturnos · Club Tauro',
        duration: '0:25',
        url: ASSETS.videoCircuito3,
        poster: ASSETS.sedeTauro,
      },
    ],
    facilities: [
      { icon: 'club', title: '4 canchas rápidas', detail: 'Arcilla firme con líneas reglamentarias' },
      { icon: 'sun', title: 'Reflectores LED', detail: 'Visibilidad nítida para partidos nocturnos' },
      { icon: 'trophy', title: 'Sede de Relámpagos', detail: 'Torneos cortos todos los meses' },
      { icon: 'shield', title: 'Ubicación céntrica', detail: 'Acceso rápido y zona de descanso' },
    ],
    promos: [
      {
        id: 'pr-t1',
        tag: 'NOCTURNO',
        title: 'Cierre Nocturno (9 p. m. – 10 p. m.)',
        schedule: 'Lun a Jue · Último turno LED',
        priceText: 'S/ 35 / hora',
      },
    ],
    vipBenefits: [
      'Tarifa fija VIP S/ 26 día · S/ 36 noche con luz LED',
      'Sin recargo al reprogramar por lluvia con 2 horas de aviso',
      'Inscripción preferencial en Relámpagos Nocturnos',
    ],
    internalEvents: [
      {
        id: 'ev-t1',
        title: 'Americano Nocturno de 4ª y 5ª A',
        date: 'Jueves · 8:00 p. m.',
        spots: '12 / 16 cupos',
        pct: 75,
        fee: 'S/ 30',
      },
    ],
  },
  'club-inkas': {
    logo: ASSETS.clubInkas,
    cover: ASSETS.sedeInkas,
    district: 'San Carlos',
    address: 'Jr. Los Eucaliptos 290, San Carlos, Huancayo',
    hours: '06:30 a. m. – 08:30 p. m.',
    surface: 'Arcilla Campestre',
    courtsCount: 3,
    dayRate: 28,
    nightRate: 38,
    vipDayRate: 22,
    vipNightRate: 32,
    whatsapp: '51964708811',
    bookingUrl: '',
    freeHoursToday: 'Mañana · 07:00 a. m. – 10:00 a. m.',
    gallery: [
      { url: ASSETS.sedeInkas, caption: 'Canchas rodeadas de eucaliptos · Los Inkas' },
      { url: ASSETS.torneoAltura, caption: 'Vista despejada de mañana en San Carlos' },
    ],
    videos: [
      {
        id: 'v-inkas-1',
        title: 'Mañanas de Arcilla en Club Los Inkas',
        duration: '0:24',
        url: ASSETS.videoCircuito4,
        poster: ASSETS.sedeInkas,
      },
    ],
    facilities: [
      { icon: 'club', title: '3 pistas rodeadas de verde', detail: 'Entorno natural protegido del viento' },
      { icon: 'sun', title: 'Sol de mañana ideal', detail: 'Temperatura agradable desde las 7 a. m.' },
      { icon: 'users', title: 'Ambiente familiar', detail: 'Área social y espacio para acompañantes' },
      { icon: 'shield', title: 'Parqueo interior', detail: 'Ingreso seguro directo a las canchas' },
    ],
    promos: [
      {
        id: 'pr-i1',
        tag: 'MAÑANA',
        title: 'Madrugadores Los Inkas',
        schedule: 'Lun a Vie · 06:30 a. m. – 09:00 a. m.',
        priceText: 'S/ 22 / hora',
      },
    ],
    vipBenefits: [
      'Tarifa Socio VIP desde S/ 22 la hora en turno diurno',
      'Descuento en reservas continuas de fin de semana',
      'Acceso libre a zona de calentamiento y peloteo en frontón',
    ],
    internalEvents: [
      {
        id: 'ev-i1',
        title: 'Encuentro Social Damas & Mixto',
        date: 'Domingo · 9:30 a. m.',
        spots: '8 / 12 cupos',
        pct: 67,
        fee: 'S/ 25',
      },
    ],
  },
};

const COACH_ENRICHMENT_LIST = [
  {
    id: 'coach-romina',
    matchKeys: ['romina', 'cutipa'],
    name: 'Romina Cutipa',
    role: 'Head Coach · Directora de Academia',
    clubName: 'Academia Romina Cutipa',
    whatsapp: '51964201001',
    photo: ASSETS.portadaTipsSemana,
    coverUrl: ASSETS.sedeRomina,
    accent: '#00DC7D',
    experience: '10 años',
    studentsCount: '65+ alumnos',
    rating: '4.9',
    availableToday: true,
    bio: 'Especialista en técnica limpia sobre arcilla, corrección biomecánica de derecha/revés y preparación competitiva para damas y varones.',
    specialties: ['Técnica & Biomecánica', 'Topspin en Arcilla', 'Táctica Competitiva'],
    gallery: [
      { url: ASSETS.portadaTipsSemana, caption: 'Corrección de empuñadura y punto de impacto' },
      { url: ASSETS.sedeRomina, caption: 'Sesión en Academia Romina Cutipa' },
      { url: ASSETS.portadaAcademiaTv, caption: 'Trabajo de efecto y control en altura' },
    ],
    videos: [
      {
        id: 'vid-romina-1',
        title: 'Tip Gratis: Cómo controlar la pelota en altura',
        duration: '0:42',
        url: ASSETS.videoCoachRomina,
        poster: ASSETS.portadaTipsSemana,
        isFree: true,
        gemsCost: 0,
      },
      {
        id: 'vid-romina-2',
        title: 'Masterclass: Derecha pesada con Topspin',
        duration: '2:15',
        url: ASSETS.videoCircuito2,
        poster: ASSETS.portadaAcademiaTv,
        isFree: false,
        gemsCost: 45,
      },
    ],
    packages: [
      {
        id: 'pk-r1',
        type: 'PRIVADA 1 A 1',
        tag: 'MÁS PEDIDA',
        title: 'Sesión Técnica Personalizada (60 min)',
        level: 'todos',
        ageGroup: 'adultos',
        desc: 'Diagnóstico + corrección en vivo + video corto de feedback.',
        priceRegular: 60,
        priceVip: 50,
        spotsFilled: null,
        spotsMax: null,
      },
      {
        id: 'pk-r2',
        type: 'GRUPAL',
        tag: '3/4 CUPOS',
        title: 'Entrenamiento Grupal Nivel 5ª A / 4ª',
        level: 'intermedio',
        ageGroup: 'adultos',
        desc: 'Peloteo intenso, situaciones de partido y juego de pies.',
        priceRegular: 30,
        priceVip: 25,
        spotsFilled: 3,
        spotsMax: 4,
      },
      {
        id: 'pk-r3',
        type: 'PACK MENSUAL',
        tag: 'AHORRA S/ 80',
        title: 'Plan Pro 8 Clases Privadas / Mes',
        level: 'cero',
        ageGroup: 'ninos',
        desc: 'Seguimiento mensual de ascenso de categoría + video análisis.',
        priceRegular: 400,
        priceVip: 350,
        spotsFilled: null,
        spotsMax: null,
      },
    ],
    schedule: [
      { id: 'hs-r1', day: 'Hoy', time: '05:00 p. m.', status: 'open' },
      { id: 'hs-r2', day: 'Hoy', time: '07:00 p. m.', status: 'open' },
      { id: 'hs-r3', day: 'Mañana', time: '08:00 a. m.', status: 'open' },
      { id: 'hs-r4', day: 'Mañana', time: '06:00 p. m.', status: 'few' },
      { id: 'hs-r5', day: 'Jueves', time: '07:00 p. m.', status: 'open' },
      { id: 'hs-r6', day: 'Sábado', time: '09:00 a. m.', status: 'open' },
    ],
  },
  {
    id: 'coach-rodrigo',
    matchKeys: ['rodrigo', 'quispe', 'villavicencio'],
    name: 'Rodrigo Quispe',
    role: 'Coach Competitivo · Ex Top Regional',
    clubName: 'Country Club Los Huancas',
    whatsapp: '51964202002',
    photo: ASSETS.portadaAcademiaTv,
    coverUrl: ASSETS.sedeCountry,
    accent: '#E5C16C',
    experience: '8 años',
    studentsCount: '48+ alumnos',
    rating: '4.9',
    availableToday: true,
    bio: 'Enfoque 100 % práctico para ganar partidos reales: construcción de puntos, primer saque consistente y sparring de ritmo alto.',
    specialties: ['Sparring Competitivo', 'Primer Saque', 'Mentalidad en Tie-Break'],
    gallery: [
      { url: ASSETS.portadaAcademiaTv, caption: 'Entrenamiento de impacto y aceleración' },
      { url: ASSETS.sedeCountry, caption: 'Cancha Central Country Club Los Huancas' },
    ],
    videos: [
      {
        id: 'vid-rodrigo-1',
        title: 'Tip Gratis: 3 claves para no fallar el 2º saque',
        duration: '0:38',
        url: ASSETS.videoCoachRodrigo,
        poster: ASSETS.portadaAcademiaTv,
        isFree: true,
        gemsCost: 0,
      },
      {
        id: 'vid-rodrigo-2',
        title: 'Masterclass: Cómo cerrar partidos en 3er set',
        duration: '2:40',
        url: ASSETS.videoCircuito1,
        poster: ASSETS.sedeCountry,
        isFree: false,
        gemsCost: 50,
      },
    ],
    packages: [
      {
        id: 'pk-rd1',
        type: 'SPARRING + COACH',
        tag: 'COMPETITIVO',
        title: 'Sparring Táctico + Corrección (60 min)',
        level: 'avanzado',
        ageGroup: 'adultos',
        desc: 'Sets con lectura táctica real para preparar retos oficiales.',
        priceRegular: 65,
        priceVip: 55,
        spotsFilled: null,
        spotsMax: null,
      },
      {
        id: 'pk-rd2',
        type: 'CLÍNICA SAQUE',
        tag: '2/4 CUPOS',
        title: 'Clínica Intensiva de Saque y Resto',
        level: 'intermedio',
        ageGroup: 'juveniles',
        desc: 'Mecánica de lanzamiento, slice abierto y devolución profunda.',
        priceRegular: 35,
        priceVip: 28,
        spotsFilled: 2,
        spotsMax: 4,
      },
      {
        id: 'pk-rd3',
        type: 'PACK 4 SESIONES',
        tag: 'AHORRA S/ 40',
        title: 'Pack Quincenal Ascenso de Categoría',
        level: 'avanzado',
        ageGroup: 'adultos',
        desc: '4 sesiones privadas enfocadas en tu siguiente categoría.',
        priceRegular: 220,
        priceVip: 190,
        spotsFilled: null,
        spotsMax: null,
      },
    ],
    schedule: [
      { id: 'hs-rd1', day: 'Hoy', time: '06:00 p. m.', status: 'open' },
      { id: 'hs-rd2', day: 'Mañana', time: '07:00 a. m.', status: 'open' },
      { id: 'hs-rd3', day: 'Mañana', time: '08:00 p. m.', status: 'open' },
      { id: 'hs-rd4', day: 'Viernes', time: '05:00 p. m.', status: 'few' },
      { id: 'hs-rd5', day: 'Sábado', time: '10:30 a. m.', status: 'open' },
    ],
  },
  {
    id: 'coach-carlos',
    matchKeys: ['carlos', 'mendoza', 'mendez'],
    name: 'Carlos Mendoza',
    role: 'Coach Formativo · Especialista Principiantes',
    clubName: 'Club Tauro Tenis',
    whatsapp: '51964203003',
    photo: ASSETS.sedeTauro,
    coverUrl: ASSETS.torneoDoblesValle,
    accent: '#DE8566',
    experience: '7 años',
    studentsCount: '52+ alumnos',
    rating: '4.8',
    availableToday: false,
    bio: 'Metodología clara y sin frustración para pasar de nivel cero a jugar tus primeros partidos completos en menos de 6 semanas.',
    specialties: ['Desde Cero (5ª P / 5ª B)', 'Juego de Pies', 'Dobles Recreativo'],
    gallery: [
      { url: ASSETS.sedeTauro, caption: 'Pistas de arcilla Club Tauro Tenis' },
      { url: ASSETS.torneoDoblesValle, caption: 'Clases grupales de iniciación y dobles' },
    ],
    videos: [
      {
        id: 'vid-carlos-1',
        title: 'Tip Gratis: Empuñadura fácil para empezar hoy',
        duration: '0:45',
        url: ASSETS.videoCoach3,
        poster: ASSETS.sedeTauro,
        isFree: true,
        gemsCost: 0,
      },
    ],
    packages: [
      {
        id: 'pk-c1',
        type: 'INICIACIÓN',
        tag: 'NIVEL CERO',
        title: 'Clase Inicial 1 a 1 (Raqueta incluida)',
        level: 'cero',
        ageGroup: 'todas',
        desc: 'Te prestamos raqueta y pelotas para que pruebes sin invertir.',
        priceRegular: 50,
        priceVip: 42,
        spotsFilled: null,
        spotsMax: null,
      },
      {
        id: 'pk-c2',
        type: 'GRUPAL MIXTO',
        tag: '3/6 CUPOS',
        title: 'Grupo Recreativo Tardes',
        level: 'cero',
        ageGroup: 'adultos',
        desc: 'Ambiente amigable, drills dinámicos y puntos cortos.',
        priceRegular: 25,
        priceVip: 20,
        spotsFilled: 3,
        spotsMax: 6,
      },
    ],
    schedule: [
      { id: 'hs-c1', day: 'Mañana', time: '04:00 p. m.', status: 'open' },
      { id: 'hs-c2', day: 'Miércoles', time: '06:00 p. m.', status: 'open' },
      { id: 'hs-c3', day: 'Viernes', time: '06:00 p. m.', status: 'open' },
      { id: 'hs-c4', day: 'Domingo', time: '09:00 a. m.', status: 'open' },
    ],
  },
  {
    id: 'coach-diego',
    matchKeys: ['diego', 'salazar', 'inkas', 'andres'],
    name: 'Diego Salazar',
    role: 'Preparador Físico & Coach de Cancha',
    clubName: 'Club Los Inkas',
    whatsapp: '51964204004',
    photo: ASSETS.sedeInkas,
    coverUrl: ASSETS.torneoAltura,
    accent: '#60A5FA',
    experience: '6 años',
    studentsCount: '35+ alumnos',
    rating: '4.8',
    availableToday: true,
    bio: 'Combina tenis de fondo con agilidad, prevención de lesiones y resistencia física adaptada a la altura de Huancayo.',
    specialties: ['Físico en Altura', 'Prevención de Lesiones', 'Revés & Defensa'],
    gallery: [
      { url: ASSETS.sedeInkas, caption: 'Entrenamiento matutino en Club Los Inkas' },
      { url: ASSETS.torneoAltura, caption: 'Acondicionamiento en arcilla' },
    ],
    videos: [
      {
        id: 'vid-diego-1',
        title: 'Tip Gratis: Calentamiento de 3 min antes de sacar',
        duration: '0:40',
        url: ASSETS.videoCoach4,
        poster: ASSETS.sedeInkas,
        isFree: true,
        gemsCost: 0,
      },
    ],
    packages: [
      {
        id: 'pk-d1',
        type: 'TENIS + FÍSICO',
        tag: 'INTEGRAL',
        title: 'Sesión Técnica + Desplazamiento (60 min)',
        level: 'intermedio',
        ageGroup: 'senior',
        desc: 'Mejora tu llegada a bolas abiertas y cuida rodillas/hombro.',
        priceRegular: 55,
        priceVip: 45,
        spotsFilled: null,
        spotsMax: null,
      },
      {
        id: 'pk-d2',
        type: 'PACK 6 CLASES',
        tag: 'AHORRA S/ 45',
        title: 'Bono Físico & Cancha (6 sesiones)',
        level: 'todos',
        ageGroup: 'adultos',
        desc: 'Ideal para preparar torneos de fin de semana.',
        priceRegular: 285,
        priceVip: 245,
        spotsFilled: null,
        spotsMax: null,
      },
    ],
    schedule: [
      { id: 'hs-d1', day: 'Hoy', time: '04:30 p. m.', status: 'open' },
      { id: 'hs-d2', day: 'Jueves', time: '07:30 a. m.', status: 'open' },
      { id: 'hs-d3', day: 'Sábado', time: '08:00 a. m.', status: 'open' },
    ],
  },
];

/* ==========================================================================
   HELPERS DE HIDRATACIÓN SEGURA (RESPETA SUPABASE · RELLENA SI LLEGA VACÍO)
   ========================================================================== */
function appendUtm(url = '', sourceTag = 'club') {
  const clean = String(url || '').trim();
  if (!/^https?:\/\//i.test(clean)) return '';
  try {
    const u = new URL(clean);
    if (!u.searchParams.has('utm_source')) {
      u.searchParams.set('utm_source', 'totaltenis');
      u.searchParams.set('utm_medium', sourceTag);
    }
    return u.toString();
  } catch {
    return clean;
  }
}

function getWeatherObj(key) {
  const norm = String(key || 'seco').toLowerCase();
  return (
    WEATHER_CONDITIONS.find((w) => w.key === norm) ||
    WEATHER_CONDITIONS.find((w) => norm.includes(w.key)) ||
    WEATHER_CONDITIONS[0]
  );
}

function enrichClub(raw, idx = 0) {
  const id = raw?.id || `club-${idx + 1}`;
  const lookupKey =
    id === 'club-cutipa'
      ? 'club-romina'
      : CLUB_ENRICHMENT_MAP[id]
      ? id
      : Object.keys(CLUB_ENRICHMENT_MAP)[idx % 4];
  const seed = CLUB_ENRICHMENT_MAP[lookupKey] || CLUB_ENRICHMENT_MAP['club-country'];

  const rawGallery =
    Array.isArray(raw?.gallery) && raw.gallery.length > 0
      ? raw.gallery
      : Array.isArray(raw?.galeria) && raw.galeria.length > 0
      ? raw.galeria
      : seed.gallery;

  const gallery = rawGallery.map((g, i) =>
    typeof g === 'string'
      ? { url: g, caption: `${raw?.name || 'Sede'} · Vista ${i + 1}` }
      : { url: g.url || g.image || seed.cover, caption: g.caption || g.title || '' }
  );

  const videos = Array.isArray(raw?.videos) && raw.videos.length > 0 ? raw.videos : seed.videos;

  const rawPromos =
    Array.isArray(raw?.promos) && raw.promos.length > 0
      ? raw.promos
      : Array.isArray(raw?.promosHorasValle) && raw.promosHorasValle.length > 0
      ? raw.promosHorasValle
      : seed.promos;

  const rawEvents =
    Array.isArray(raw?.internalEvents) && raw.internalEvents.length > 0
      ? raw.internalEvents
      : Array.isArray(raw?.torneosInternos) && raw.torneosInternos.length > 0
      ? raw.torneosInternos
      : seed.internalEvents;

  const rawVip =
    Array.isArray(raw?.vipBenefits) && raw.vipBenefits.length > 0
      ? raw.vipBenefits
      : seed.vipBenefits;

  const rawServices =
    Array.isArray(raw?.services) && raw.services.length > 0
      ? raw.services.map((s, i) =>
          typeof s === 'string'
            ? {
                id: `srv-${i}`,
                category: 'servicio',
                title: s,
                desc: 'Disponible en sede',
                price: 0,
                vipPrice: 0,
                photoUrl: '',
                available: true,
              }
            : {
                id: s.id || `srv-${i}`,
                category: s.category || 'servicio',
                title: s.title || s.name || 'Producto / Servicio',
                desc: s.desc || s.detail || '',
                price: Number(s.price) || 0,
                vipPrice: Number(s.vipPrice) || 0,
                photoUrl: s.photoUrl || s.image || '',
                available: s.available !== false,
              }
        )
      : DEFAULT_CLUB_VITRINA;

  const rates = raw?.rates || raw?.tarifas || {};
  const dayRate =
    Number(raw?.dayRate ?? rates.day ?? rates.diaRegular ?? rates.dia ?? seed.dayRate) ||
    seed.dayRate;
  const nightRate =
    Number(raw?.nightRate ?? rates.night ?? rates.nocheRegular ?? rates.noche ?? seed.nightRate) ||
    seed.nightRate;
  const vipDayRate =
    Number(raw?.vipDayRate ?? rates.vipDay ?? rates.diaVip ?? rates.vipDia ?? seed.vipDayRate) ||
    Math.max(15, dayRate - 6);
  const vipNightRate =
    Number(
      raw?.vipNightRate ?? rates.vipNight ?? rates.nocheVip ?? rates.vipNoche ?? seed.vipNightRate
    ) || Math.max(20, nightRate - 8);

  const condKey = raw?.climaBase?.conditionKey || raw?.weatherCondition || raw?.weather || 'seco';
  const weather = getWeatherObj(condKey);
  const updatedAt = raw?.updatedAt || rates.updatedAt || raw?.climaBase?.updatedAt || null;

  const mapsUrl =
    raw?.mapsUrl ||
    raw?.googleMapsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${raw?.name || 'Club de Tenis'} Huancayo Peru`
    )}`;

  return {
    id,
    name: raw?.name || 'Sede Oficial',
    shortName: raw?.shortName || raw?.name || 'Sede',
    district: raw?.district || seed.district,
    address: raw?.address || seed.address,
    hours: raw?.hours || raw?.schedule || seed.hours,
    surface: raw?.surface || seed.surface,
    courtsCount: Number(raw?.courtsCount) || seed.courtsCount,
    logo: raw?.logoUrl || raw?.logo || seed.logo,
    cover: raw?.coverUrl || raw?.cover || raw?.image || seed.cover,
    whatsapp: raw?.whatsapp || raw?.phone || seed.whatsapp,
    mapsUrl,
    bookingUrl:
      raw?.bookingUrl || rates.bookingUrl || raw?.externalBookingUrl || seed.bookingUrl || '',
    freeHoursToday: raw?.freeHoursToday ?? rates.freeHoursToday ?? seed.freeHoursToday ?? '',
    updatedAt,
    freshness: getFreshnessInfo(updatedAt),
    dayRate,
    nightRate,
    vipDayRate,
    vipNightRate,
    weather,
    gallery,
    videos,
    services: rawServices,
    facilities: seed.facilities,
    promos: rawPromos,
    vipBenefits: rawVip,
    internalEvents: rawEvents,
  };
}

function enrichCoach(raw, idx = 0) {
  const hay = `${raw?.id || ''} ${raw?.name || ''}`.toLowerCase();
  const seed =
    COACH_ENRICHMENT_LIST.find((s) => s.matchKeys.some((k) => hay.includes(k))) ||
    COACH_ENRICHMENT_LIST[idx % COACH_ENRICHMENT_LIST.length];

  const rawVideos =
    Array.isArray(raw?.videos) && raw.videos.length > 0
      ? raw.videos
      : Array.isArray(raw?.videosEnCancha) && raw.videosEnCancha.length > 0
      ? raw.videosEnCancha
      : seed.videos;

  const videos = rawVideos
    .filter((v) => !v.isTextTip)
    .map((v, i) => ({
      id: v.id || `${raw?.id || seed.id}-v-${i}`,
      title: v.title || v.titulo || 'Clip en cancha',
      duration: v.duration || v.duracion || '0:45',
      url: v.url || v.src || v.videoUrl || seed.videos[0]?.url || ASSETS.videoCoachRomina,
      poster: v.poster || v.thumbnail || raw?.coverUrl || seed.photo,
      isFree: v.isFree !== false && !(Number(v.gemsCost) > 0),
      gemsCost: Number(v.gemsCost) || 0,
    }));

  const textTips = rawVideos
    .filter((v) => v.isTextTip)
    .map((t, i) => ({
      id: t.id || `tip-${i}`,
      title: t.title || 'Tip del Coach',
      summary: t.summary || '',
    }));

  const rawPackages =
    Array.isArray(raw?.packages) && raw.packages.length > 0
      ? raw.packages
      : Array.isArray(raw?.modalidades) && raw.modalidades.length > 0
      ? raw.modalidades
      : Array.isArray(raw?.programs) && raw.programs.length > 0
      ? raw.programs
      : seed.packages;

  const packagesFromDb = rawPackages.map((pk, i) => ({
    id: pk.id || `pk-${i}`,
    type: String(pk.type || pk.tipo || 'SESIÓN').toUpperCase(),
    tag: String(pk.tag || pk.badge || '').toUpperCase(),
    title: pk.title || pk.name || pk.nombre || 'Sesión Técnica',
    desc: pk.desc || pk.description || pk.detalle || 'Entrenamiento práctico en cancha.',
    level: pk.level || 'todos',
    ageGroup: pk.ageGroup || 'todas',
    photoUrl: pk.photoUrl || '',
    priceRegular: Number(pk.priceRegular ?? pk.price ?? pk.precio ?? 60) || 60,
    priceVip:
      Number(
        pk.priceVip ??
          pk.vipPrice ??
          pk.precioVip ??
          Math.max(20, (Number(pk.priceRegular ?? pk.price ?? 60) || 60) - 10)
      ) || 50,
    spotsFilled: pk.spotsFilled ?? pk.spotsUsed ?? pk.inscritos ?? null,
    spotsMax: pk.spotsMax ?? pk.spotsTotal ?? pk.cupos ?? null,
  }));

  const groupPackages = (Array.isArray(raw?.groups) ? raw.groups : [])
    .filter((g) => g && g.label)
    .map((g, i) => ({
      id: g.id || `grp-pk-${i}`,
      type: 'GRUPAL',
      tag: `${Number(g.spotsUsed ?? g.spotsFilled ?? 0)}/${Number(g.spotsTotal ?? g.spotsMax ?? 4)} CUPOS`,
      title: g.label,
      desc: `${g.day || 'Turno semanal'}${g.time ? ` · ${g.time}` : ''}`,
      level: g.level || 'todos',
      ageGroup: g.ageGroup || 'todas',
      photoUrl: g.photoUrl || '',
      priceRegular: Number(g.price) || 30,
      priceVip: Number(g.vipPrice) || 25,
      spotsFilled: Number(g.spotsUsed ?? g.spotsFilled ?? 0),
      spotsMax: Number(g.spotsTotal ?? g.spotsMax ?? 4),
    }));

  const existingTitles = new Set(packagesFromDb.map((p) => p.title.toLowerCase()));
  const packages = [
    ...packagesFromDb,
    ...groupPackages.filter((gp) => !existingTitles.has(gp.title.toLowerCase())),
  ];

  const rawSchedule =
    Array.isArray(raw?.schedule) && raw.schedule.length > 0
      ? raw.schedule
      : Array.isArray(raw?.horariosSemanales) && raw.horariosSemanales.length > 0
      ? raw.horariosSemanales
      : seed.schedule;

  const schedule = rawSchedule.map((slot, i) => ({
    id: slot.id || `sl-${i}`,
    day: slot.day || slot.dia || 'Esta semana',
    time: slot.time || slot.hora || slot.schedule || '06:00 p. m.',
    status: slot.status || 'open',
    level: slot.level || 'todos',
    ageGroup: slot.ageGroup || 'todas',
    updatedAt: slot.updatedAt || null,
  }));

  const rawSpecialties =
    Array.isArray(raw?.specialties) && raw.specialties.length > 0
      ? raw.specialties
      : Array.isArray(raw?.especialidades) && raw.especialidades.length > 0
      ? raw.especialidades
      : seed.specialties;

  const rawGallery =
    Array.isArray(raw?.gallery) && raw.gallery.length > 0 ? raw.gallery : seed.gallery;

  const minPrice = Math.min(...packages.map((p) => p.priceRegular));
  const minVipPrice = Math.min(...packages.map((p) => p.priceVip));

  const levelsSet = new Set();
  const agesSet = new Set();
  [...packages, ...schedule].forEach((item) => {
    if (item.level) levelsSet.add(item.level);
    if (item.ageGroup) agesSet.add(item.ageGroup);
  });
  if (levelsSet.size === 0) levelsSet.add('todos');
  if (agesSet.size === 0) agesSet.add('todas');

  const hasGroups = packages.some((p) => p.spotsMax && p.spotsMax > 1);
  const updatedAt =
    raw?.updatedAt ||
    schedule.find((s) => s.updatedAt)?.updatedAt ||
    packages.find((p) => p.updatedAt)?.updatedAt ||
    null;

  return {
    id: raw?.id || seed.id,
    name: raw?.name || seed.name,
    role: raw?.role || raw?.title || seed.role,
    clubName: raw?.clubName || raw?.club || seed.clubName,
    whatsapp: raw?.whatsapp || raw?.phone || seed.whatsapp,
    photo: raw?.photoUrl || raw?.photo || raw?.avatar || seed.photo,
    coverUrl: raw?.coverUrl || seed.coverUrl || raw?.photoUrl || raw?.photo || seed.photo,
    accent: raw?.accent || raw?.accentColor || raw?.temaColor || seed.accent,
    experience: raw?.experience || seed.experience,
    studentsCount: raw?.studentsCount || seed.studentsCount,
    rating: raw?.rating || seed.rating,
    freeSlotToday: raw?.freeSlotToday || '',
    availableToday:
      raw?.availableToday !== undefined ? Boolean(raw.availableToday) : seed.availableToday,
    updatedAt,
    freshness: getFreshnessInfo(updatedAt),
    bio: raw?.bio || raw?.description || seed.bio,
    specialties: rawSpecialties,
    gallery: rawGallery,
    videos,
    textTips,
    packages,
    schedule,
    levelsCovered: Array.from(levelsSet),
    agesCovered: Array.from(agesSet),
    hasGroups,
    minPrice,
    minVipPrice,
  };
}

/* ==========================================================================
   VISTA PRINCIPAL: SedesView
   (CLUBES & COACHES FLAGSHIP · OPEN-METEO COMBO ALTURA + BOTÓN LLUVIA 1 TOQUE
    + GPS SUAVE + SEDE SECA GOOGLE MAPS + ACABADO 3D TÁCTIL + LIQUID GLASS)
   ========================================================================== */
export default function SedesView({
  clubs = INITIAL_CLUBS,
  coaches = [],
  currentUser = null,
  theme = 'dark',
  onReportClubWeather,
  onUnlockMasterclassVideo,
  onOpenPartnerPortal,
  onOpenVipCard,
  onOpenAuth,
  onNotify,
}) {
  const [activeTab, setActiveTab] = useState('sedes'); // 'sedes' | 'coaches'

  // Open-Meteo "Combo Altura" Huancayo ($0) + GPS suave + Reporte Rápido 1 toque
  const [radarWeather, setRadarWeather] = useState(null);
  const [radarLoading, setRadarLoading] = useState(false);
  const [userCoords, setUserCoords] = useState(null);
  const [quickRainOpen, setQuickRainOpen] = useState(false);
  const [radarDetailsOpen, setRadarDetailsOpen] = useState(false);
  const [quickRainClubId, setQuickRainClubId] = useState('');
  const [reportingWeather, setReportingWeather] = useState(false);

  // Filtros interactivos de Coaches (1 toque: Nivel, Edad, Libre hoy, Grupales)
  const [coachSearch, setCoachSearch] = useState('');
  const [coachLevelFilter, setCoachLevelFilter] = useState('ALL');
  const [coachAgeFilter, setCoachAgeFilter] = useState('ALL');
  const [coachOnlyToday, setCoachOnlyToday] = useState(false);
  const [coachOnlyGroups, setCoachOnlyGroups] = useState(false);

  // Estado Modal Club
  const [selectedClubId, setSelectedClubId] = useState(null);
  const [clubMediaMode, setClubMediaMode] = useState('photos'); // 'photos' | 'video'
  const [clubSlideIdx, setClubSlideIdx] = useState(0);
  const [clubInnerTab, setClubInnerTab] = useState('canchas'); // 'canchas' | 'vitrina' | 'vip' | 'reservar'
  const [clubVitrinaCat, setClubVitrinaCat] = useState('ALL');

  // Estado Modal Coach
  const [selectedCoachId, setSelectedCoachId] = useState(null);
  const [coachMediaMode, setCoachMediaMode] = useState('videos'); // 'videos' | 'photos'
  const [coachInnerTab, setCoachInnerTab] = useState('packs'); // 'packs' | 'horarios'
  const [selectedPackId, setSelectedPackId] = useState(null);
  const [selectedSlotId, setSelectedSlotId] = useState(null);
  const [playingVideo, setPlayingVideo] = useState(null);

  const isVip = Boolean(currentUser?.isVip);
  const isLight = theme === 'light';
  const modeClass = isLight ? 'is-light' : 'is-dark';

  const unlockedVideos = useMemo(
    () => (Array.isArray(currentUser?.unlockedVideos) ? currentUser.unlockedVideos : []),
    [currentUser?.unlockedVideos]
  );

  const enrichedClubs = useMemo(() => {
    const src = Array.isArray(clubs) && clubs.length > 0 ? clubs : INITIAL_CLUBS;
    return src.map((c, idx) => enrichClub(c, idx));
  }, [clubs]);

  const enrichedCoaches = useMemo(() => {
    const src =
      Array.isArray(coaches) && coaches.length > 0 ? coaches : COACH_ENRICHMENT_LIST;
    return src.map((c, idx) => enrichCoach(c, idx));
  }, [coaches]);

  // Carga automática de Open-Meteo Combo Altura Huancayo (cache 15 min)
  useEffect(() => {
    let alive = true;
    setRadarLoading(true);
    fetchHuancayoRadarWeather(selectedClubId || 'default', false)
      .then((data) => {
        if (alive && data) setRadarWeather(data);
      })
      .finally(() => {
        if (alive) setRadarLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedClubId]);

  const handleRefreshRadar = () => {
    triggerHaptic('light');
    setRadarLoading(true);
    fetchHuancayoRadarWeather(selectedClubId || 'default', true)
      .then((data) => {
        if (data) {
          setRadarWeather(data);
          if (onNotify) onNotify('Radar Open-Meteo Huancayo actualizado.', 'success');
        }
      })
      .finally(() => setRadarLoading(false));
  };

  const handleRequestGpsDistance = async () => {
    triggerHaptic('light');
    const coords = await requestSoftUserLocation();
    if (coords) {
      setUserCoords(coords);
      if (onNotify) onNotify('Ubicación detectada: distancias a sedes activadas.', 'success');
    } else if (onNotify) {
      onNotify('No pudimos leer tu GPS. Puedes ver igual todas las sedes y abrir Google Maps.', 'info');
    }
  };

  const dryAlternativeClubs = useMemo(
    () => findDryAlternativeClubs(selectedClubId || '', clubs, userCoords),
    [selectedClubId, clubs, userCoords]
  );

  const rainyClubsCount = useMemo(
    () =>
      enrichedClubs.filter(
        (c) => c.weather.key === 'lluvia' || c.weather.key === 'llovizna'
      ).length,
    [enrichedClubs]
  );

  const filteredCoaches = useMemo(() => {
    const q = coachSearch.trim().toLowerCase();
    return enrichedCoaches.filter((c) => {
      if (coachOnlyToday && !c.availableToday) return false;
      if (coachOnlyGroups && !c.hasGroups) return false;
      if (
        coachLevelFilter !== 'ALL' &&
        !c.levelsCovered.includes('todos') &&
        !c.levelsCovered.includes(coachLevelFilter)
      ) {
        return false;
      }
      if (
        coachAgeFilter !== 'ALL' &&
        !c.agesCovered.includes('todas') &&
        !c.agesCovered.includes(coachAgeFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = `${c.name} ${c.clubName} ${c.role} ${c.specialties.join(' ')} ${c.packages
          .map((p) => p.title)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    enrichedCoaches,
    coachSearch,
    coachLevelFilter,
    coachAgeFilter,
    coachOnlyToday,
    coachOnlyGroups,
  ]);

  const hasCoachFiltersActive = Boolean(
    coachSearch.trim() ||
      coachLevelFilter !== 'ALL' ||
      coachAgeFilter !== 'ALL' ||
      coachOnlyToday ||
      coachOnlyGroups
  );

  const selectedClub = useMemo(
    () => enrichedClubs.find((c) => c.id === selectedClubId) || null,
    [enrichedClubs, selectedClubId]
  );

  const selectedCoach = useMemo(
    () => enrichedCoaches.find((c) => c.id === selectedCoachId) || null,
    [enrichedCoaches, selectedCoachId]
  );

  useEffect(() => {
    if (!selectedCoach) return;
    setSelectedPackId(selectedCoach.packages[0]?.id || null);
    const firstOpen =
      selectedCoach.schedule.find((s) => s.status !== 'full') || selectedCoach.schedule[0];
    setSelectedSlotId(firstOpen?.id || null);
    setCoachMediaMode('videos');
    setCoachInnerTab('packs');
    setPlayingVideo(null);
  }, [selectedCoachId]);

  const openClubModal = (club) => {
    triggerHaptic('medium');
    setSelectedClubId(club.id);
    setClubMediaMode('photos');
    setClubSlideIdx(0);
    setClubInnerTab('canchas');
    setClubVitrinaCat('ALL');
  };

  const openCoachModal = (coach) => {
    triggerHaptic('medium');
    setSelectedCoachId(coach.id);
    if (coach?.id) incrementCoachMetric(coach.id, 'profile_views').catch(() => {});
  };

  const handleWeatherTap = async (club, condKey) => {
    if (reportingWeather) return;
    if (!currentUser) {
      triggerHaptic('light');
      if (onNotify) {
        onNotify('Inicia sesión para reportar el estado de cancha y ganar +3 Gemas.', 'info');
      }
      if (onOpenAuth) onOpenAuth('login');
      return;
    }

    setReportingWeather(true);
    try {
      // Validación GPS suave (Admin exento para poder gestionar o probar desde cualquier ciudad)
      if (!currentUser?.isAdmin) {
        let coords = userCoords;
        if (!coords) {
          coords = await requestSoftUserLocation(3200);
          if (coords) setUserCoords(coords);
        }
        if (coords) {
          const distKm = getDistanceToClubKm(coords, club.id);
          if (distKm !== null && distKm > 12) {
            triggerHaptic('warning');
            if (onNotify) {
              onNotify(
                `Tu GPS indica que estás a ${distKm} km de ${club.shortName}. Reporta solo si estás en o cerca de la sede.`,
                'warning'
              );
            }
            return;
          }
        }
      }

      triggerHaptic('success');
      if (onReportClubWeather) {
        onReportClubWeather({ clubId: club.id, conditionKey: condKey });
      }
      setQuickRainOpen(false);
    } finally {
      setReportingWeather(false);
    }
  };

  const handlePlayCoachVideo = (video) => {
    triggerHaptic('medium');
    const isUnlocked =
      video.isFree || isVip || unlockedVideos.includes(video.id) || video.gemsCost <= 0;

    if (isUnlocked) {
      setPlayingVideo(video);
      return;
    }

    if (!currentUser) {
      if (onNotify) onNotify('Inicia sesión para desbloquear esta Masterclass con Gemas.', 'info');
      if (onOpenAuth) onOpenAuth('login');
      return;
    }

    const myGems = Number(currentUser.gems) || 0;
    if (myGems < video.gemsCost) {
      triggerHaptic('warning');
      if (onNotify) {
        onNotify(
          `Te faltan ${video.gemsCost - myGems} 💎 para esta Masterclass (Gratis con Socio VIP).`,
          'warning'
        );
      }
      return;
    }

    if (onUnlockMasterclassVideo) {
      onUnlockMasterclassVideo({
        videoId: video.id,
        gemsCost: video.gemsCost,
        title: video.title,
      });
    }
    setPlayingVideo(video);
    triggerHaptic('success');
    if (onNotify) onNotify('¡Masterclass desbloqueada! Disfruta la sesión.', 'success');
  };

  const handleReserveCoachClass = () => {
    if (!selectedCoach) return;
    if (selectedCoach.id) incrementCoachMetric(selectedCoach.id, 'whatsapp_clicks').catch(() => {});
    const pack =
      selectedCoach.packages.find((p) => p.id === selectedPackId) || selectedCoach.packages[0];
    const slot =
      selectedCoach.schedule.find((s) => s.id === selectedSlotId) || selectedCoach.schedule[0];
    const effectivePrice = isVip ? pack?.priceVip : pack?.priceRegular;

    const lines = [
      `Hola Coach ${selectedCoach.name}, te escribo desde TOTAL TENIS:`,
      pack ? `• Clase / Modalidad: ${pack.title}` : '',
      pack?.level ? `• Nivel: ${LEVEL_LABELS[pack.level] || pack.level}` : '',
      pack?.ageGroup ? `• Edad: ${AGE_LABELS[pack.ageGroup] || pack.ageGroup}` : '',
      slot ? `• Horario que me interesa: ${slot.day} · ${slot.time}` : '',
      effectivePrice
        ? `• Tarifa vista en app: S/ ${effectivePrice} (${isVip ? 'Socio VIP' : 'Regular'})`
        : '',
      currentUser?.name ? `• Alumno: ${currentUser.name}` : '',
      '¿Tienes disponibilidad para confirmar?',
    ].filter(Boolean);

    triggerHaptic('success');
    window.open(
      buildWhatsappLink(selectedCoach.whatsapp || APP_CONFIG.supportWhatsApp, lines.join('\n')),
      '_blank',
      'noopener,noreferrer'
    );
  };

  const activePack = selectedCoach
    ? selectedCoach.packages.find((p) => p.id === selectedPackId) || selectedCoach.packages[0]
    : null;
  const activeSlot = selectedCoach
    ? selectedCoach.schedule.find((s) => s.id === selectedSlotId) || selectedCoach.schedule[0]
    : null;

  const filteredClubVitrina = useMemo(() => {
    if (!selectedClub) return [];
    const list = selectedClub.services || [];
    if (clubVitrinaCat === 'ALL') return list;
    return list.filter((s) => s.category === clubVitrinaCat);
  }, [selectedClub, clubVitrinaCat]);

  return (
    <section
      className={`tt-sedes-view ${modeClass}`}
      aria-label="Sedes Oficiales y Entrenadores TOTAL TENIS"
    >
      {/* ====================================================================
1. CONMUTADOR PRINCIPAL 3D TÁCTIL (SEDES OFICIALES | COACHES PRO)
          ==================================================================== */}
      <div className="tt-sd-3d-dock" role="tablist" aria-label="Sedes o Entrenadores">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sedes'}
          className={`tt-sd-3d-tab ${activeTab === 'sedes' ? 'is-active' : ''}`}
          onClick={() => {
            triggerHaptic('light');
            setActiveTab('sedes');
          }}
        >
          <TTIcon name="club" size={16} />
          <span>Sedes ({enrichedClubs.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'coaches'}
          className={`tt-sd-3d-tab ${activeTab === 'coaches' ? 'is-active' : ''}`}
          onClick={() => {
            triggerHaptic('light');
            setActiveTab('coaches');
          }}
        >
          <TTIcon name="users" size={16} />
          <span>Coaches ({enrichedCoaches.length})</span>
        </button>
      </div>

      {/* ====================================================================
1B. RADAR OPEN-METEO "COMBO ALTURA" HUANCAYO + BOTÓN DE LLUVIA 1 TOQUE
          ==================================================================== */}
      {activeTab === 'sedes' && (
        <div className={`tt-rain-slim-shell ${radarDetailsOpen || quickRainOpen ? 'is-open' : ''}`}>
          <div className="tt-rain-slim-bar">
            <button
              type="button"
              className="tt-rain-slim-info"
              onClick={() => {
                triggerHaptic('light');
                setQuickRainOpen(false);
                setRadarDetailsOpen((v) => !v);
              }}
            >
              <span className="tt-rain-slim-dot" aria-hidden="true" />
              <span className="tt-rain-slim-txt">
                {radarWeather ? (
                  <>
                    <b>{radarWeather.currentTemp}°C</b> · {radarWeather.clayStatusLabel}
                    {radarWeather.next3hMaxProb >= 30 ? ` (${radarWeather.next3hMaxProb}%)` : ''}
                  </>
                ) : radarLoading ? (
                  'Clima Huancayo...'
                ) : (
                  'Radar clima Huancayo'
                )}
              </span>
              <span className="tt-rain-slim-chev">{radarDetailsOpen ? '▴' : '▾'}</span>
            </button>

            <button
              type="button"
              className={`tt-rain-1tap-btn ${quickRainOpen ? 'is-on' : ''}`}
              onClick={() => {
                triggerHaptic('medium');
                setRadarDetailsOpen(false);
                const userHasListedClub = enrichedClubs.some((c) => c.id === currentUser?.clubId);
                setQuickRainClubId(
                  userHasListedClub ? currentUser.clubId : enrichedClubs[0]?.id || ''
                );
                setQuickRainOpen((v) => !v);
              }}
            >
              🌧️ Reportar
            </button>
          </div>

          {radarDetailsOpen && (
            <div className="tt-rain-expand-body tt-sd-enter">
              <div className="tt-rain-expand-head">
                <small className="tt-rain-radar-sub" style={{ margin: 0 }}>
                  {radarWeather
                    ? `${radarWeather.clayNote} · Últimas 3 h: ${radarWeather.past3hRainMm} mm`
                    : 'Open-Meteo Huancayo en vivo.'}
                </small>
                <button
                  type="button"
                  className="tt-rain-mini-btn"
                  onClick={handleRefreshRadar}
                  disabled={radarLoading}
                  aria-label="Actualizar radar"
                >
                  {radarLoading ? '...' : '↻'}
                </button>
              </div>

              {radarWeather && (
                <div className="tt-rain-metrics-strip">
                  <span className={`tt-rm-chip is-${radarWeather.uvInfo?.tone || 'sky'}`}>
                    ☀️ UV {radarWeather.uvInfo?.uv} ({radarWeather.uvInfo?.level})
                  </span>
                  <span className="tt-rm-chip">
                    🌧️ Próx. 3 h: {radarWeather.next3hMaxProb}%
                  </span>
                  <span className="tt-rm-chip">
                    💨 {radarWeather.currentWindKmh} km/h
                  </span>
                  <span className="tt-rm-chip">
                    🌇 Luz {radarWeather.sunsetLabel}
                  </span>
                  <button
                    type="button"
                    className="tt-rm-chip is-gps"
                    onClick={handleRequestGpsDistance}
                  >
                    📍 {userCoords ? 'GPS activo' : 'Distancias'}
                  </button>
                </div>
              )}

              {rainyClubsCount > 0 && dryAlternativeClubs.length > 0 && (
                <div className="tt-dry-rescue-strip">
                  <span>☀️ Sedes secas disponibles hoy:</span>
                  <div className="tt-dry-rescue-links">
                    {dryAlternativeClubs.slice(0, 3).map((alt) => (
                      <a
                        key={alt.id}
                        href={alt.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tt-dry-rescue-pill"
                      >
                        {alt.shortName}
                        {alt.distanceKm !== null ? ` (${alt.distanceKm} km)` : ''} · Maps ↗
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {quickRainOpen && (
            <div className="tt-quick-rain-drawer tt-sd-enter">
              <div className="tt-qrd-head">
                <strong>Reportar estado en sede (+3 💎 · avisa a partidos de hoy)</strong>
                <button
                  type="button"
                  className="tt-qrd-close"
                  onClick={() => setQuickRainOpen(false)}
                >
                  ✕
                </button>
              </div>
              <div className="tt-qrd-clubs">
                {enrichedClubs.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`tt-qrd-club-pill ${quickRainClubId === c.id ? 'is-on' : ''}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setQuickRainClubId(c.id);
                    }}
                  >
                    {c.shortName}
                  </button>
                ))}
              </div>
              <div className="tt-weather-grid">
                {WEATHER_CONDITIONS.map((wc) => {
                  const targetClub =
                    enrichedClubs.find((c) => c.id === quickRainClubId) || enrichedClubs[0];
                  const active = targetClub?.weather?.key === wc.key;
                  return (
                    <button
                      key={`qr-${wc.key}`}
                      type="button"
                      className={`tt-weather-3d-tile ${active ? 'is-active' : ''}`}
                      onClick={() => targetClub && handleWeatherTap(targetClub, wc.key)}
                    >
                      <SmartImage
                        src={wc.image}
                        alt={wc.shortLabel}
                        style={{ width: 28, height: 28, objectFit: 'contain' }}
                      />
                      <span>{wc.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
2. CINTA ESTUDIO ALIADO 3D (B2B DIRECTO PARA CLUBES Y COACHES)
          ==================================================================== */}
      {onOpenPartnerPortal && (
        <button
          type="button"
          className="tt-partner-3d-strip"
          onClick={() => {
            triggerHaptic('medium');
            onOpenPartnerPortal();
          }}
        >
          <IconBadge name="settings" variant="purple" size={34} />
          <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
            <strong>¿Gestionas un Club o eres Coach?</strong>
            <small>Actualiza tarifas, horarios libres, fotos y videos desde Estudio Aliado</small>
          </div>
          <span className="tt-partner-strip-cta">Entrar ›</span>
        </button>
      )}

      {/* ====================================================================
          3A. CATÁLOGO DE SEDES OFICIALES (TARJETAS 3D CON VOLUMEN Y BRILLO)
          ==================================================================== */}
      {activeTab === 'sedes' && (
        <div key="tab-sedes" className="tt-sd-grid tt-sd-enter">
          {enrichedClubs.length === 0 ? (
            <EmptyStateCard
              theme={theme}
              title="Sin sedes disponibles"
              description="Pronto sumaremos más clubes aliados al circuito."
            />
          ) : (
            enrichedClubs.map((club, idx) => {
              const distKm = userCoords ? getDistanceToClubKm(userCoords, club.id) : null;
              return (
                <article
                  key={club.id}
                  className="tt-club-card"
                  style={{ '--sd-delay': `${idx * 55}ms` }}
                  onClick={() => openClubModal(club)}
                >
                  <div className="tt-cc-hero">
                    <SmartImage
                      src={club.cover}
                      fallbackSrc={ASSETS.torneoApertura}
                      alt={club.name}
                      priority={idx < 2}
                      className="tt-cc-bg"
                    />
                    <div className="tt-cc-scrim" />

                    <div className="tt-cc-top-row">
                      <span className={`tt-cc-weather-pill is-${club.weather.tone}`}>
                        <SmartImage
                          src={club.weather.image}
                          alt={club.weather.shortLabel}
                          style={{ width: 18, height: 18, objectFit: 'contain' }}
                        />
                        <span>
                          {club.weather.shortLabel} ·{' '}
                          {radarWeather ? `${radarWeather.currentTemp}°C` : club.weather.temp}
                        </span>
                      </span>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        {distKm !== null && (
                          <span className="tt-fresh-badge">📍 {distKm} km</span>
                        )}
                        {club.freshness.isToday && (
                          <span className="tt-fresh-badge is-today">● Hoy</span>
                        )}
                        {club.videos.length > 0 && (
                          <span className="tt-cc-video-chip">
                            <TTIcon name="play" size={12} />
                            Video Tour
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="tt-cc-bottom-row">
                      <div className="tt-cc-crest">
                        <SmartImage
                          src={club.logo}
                          alt={club.shortName}
                          initials={club.shortName}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span className="tt-cc-district">
                          {club.district} · {club.courtsCount} canchas · {club.surface}
                        </span>
                        <h2 className="tt-cc-title">{club.name}</h2>
                      </div>
                    </div>
                  </div>

                  <div className="tt-cc-body">
                    {club.freeHoursToday && (
                      <div className="tt-cc-free-strip">
                        <span className="tt-free-dot" />
                        <strong>Libre:</strong>
                        <span>{club.freeHoursToday}</span>
                      </div>
                    )}

                    <div className="tt-cc-rates-strip">
                      <div className="tt-cc-rate-tile">
                        <small>DÍA</small>
                        <strong>S/ {club.dayRate}</strong>
                      </div>
                      <div className="tt-cc-rate-tile">
                        <small>NOCHE LED</small>
                        <strong>S/ {club.nightRate}</strong>
                      </div>
                      <div className="tt-cc-rate-tile is-vip">
                        <small>SOCIO VIP</small>
                        <strong>
                          S/ {club.vipDayRate}–{club.vipNightRate}
                        </strong>
                      </div>
                    </div>

                    <div className="tt-cc-foot">
                      <span className="tt-cc-promo-hint">
                        {club.promos[0]
                          ? `${club.promos[0].tag}: ${club.promos[0].priceText}`
                          : club.hours}
                        {club.services.length > 0 ? ` · Vitrina (${club.services.length})` : ''}
                      </span>
                      <span className="tt-cc-open-3d">Explorar Sede ›</span>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* ====================================================================
          3B. VITRINA DE COACHES PRO (FILTROS POR NIVEL/EDAD + TARJETAS 3D)
          ==================================================================== */}
      {activeTab === 'coaches' && (
        <div key="tab-coaches" className="tt-coaches-wrap tt-sd-enter">
          <div className="tt-co-filter-panel">
            <div className="tt-co-search-row">
              <div className="tt-co-search-box">
                <TTIcon name="search" size={16} style={{ opacity: 0.65, flexShrink: 0 }} />
                <input
                  type="search"
                  value={coachSearch}
                  onChange={(e) => setCoachSearch(e.target.value)}
                  placeholder="Buscar profesor, sede o tipo de clase..."
                  aria-label="Buscar entrenador"
                />
                {coachSearch && (
                  <button
                    type="button"
                    className="tt-co-clear-x"
                    aria-label="Limpiar búsqueda"
                    onClick={() => setCoachSearch('')}
                  >
                    ✕
                  </button>
                )}
              </div>

              <button
                type="button"
                className={`tt-co-quick-toggle ${coachOnlyToday ? 'is-on' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setCoachOnlyToday((v) => !v);
                }}
              >
                <i />
                <span>Libre hoy</span>
              </button>

              <button
                type="button"
                className={`tt-co-quick-toggle ${coachOnlyGroups ? 'is-on' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setCoachOnlyGroups((v) => !v);
                }}
              >
                <span>Grupales</span>
              </button>
            </div>

            <div className="tt-co-filter-group">
              <span className="tt-co-filter-lbl">NIVEL:</span>
              <div className="tt-co-pills-rail">
                {COACH_LEVEL_FILTERS.map((lv) => (
                  <button
                    key={lv.id}
                    type="button"
                    className={`tt-co-filter-pill ${coachLevelFilter === lv.id ? 'is-on' : ''}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setCoachLevelFilter(lv.id);
                    }}
                  >
                    {lv.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="tt-co-filter-group">
              <span className="tt-co-filter-lbl">EDAD:</span>
              <div className="tt-co-pills-rail">
                {COACH_AGE_FILTERS.map((ag) => (
                  <button
                    key={ag.id}
                    type="button"
                    className={`tt-co-filter-pill is-age ${coachAgeFilter === ag.id ? 'is-on' : ''}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setCoachAgeFilter(ag.id);
                    }}
                  >
                    {ag.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredCoaches.length === 0 ? (
            <EmptyStateCard
              theme={theme}
              title={
                hasCoachFiltersActive
                  ? 'Ningún coach coincide con esos filtros'
                  : 'Sin entrenadores publicados'
              }
              description={
                hasCoachFiltersActive
                  ? 'Prueba ampliando el nivel o la edad para ver todos los profesores y horarios disponibles.'
                  : 'Pronto sumaremos entrenadores oficiales al directorio.'
              }
              actionLabel={hasCoachFiltersActive ? 'Ver todos los Coaches' : undefined}
              onAction={
                hasCoachFiltersActive
                  ? () => {
                      setCoachSearch('');
                      setCoachLevelFilter('ALL');
                      setCoachAgeFilter('ALL');
                      setCoachOnlyToday(false);
                      setCoachOnlyGroups(false);
                    }
                  : undefined
              }
            />
          ) : (
            <div className="tt-sd-grid">
              {filteredCoaches.map((coach, idx) => (
                <article
                  key={coach.id}
                  className="tt-coach-card"
                  style={{ '--sd-delay': `${idx * 55}ms`, '--coach-accent': coach.accent }}
                  onClick={() => openCoachModal(coach)}
                >
                  <div className="tt-co-hero">
                    <SmartImage
                      src={coach.coverUrl}
                      fallbackSrc={ASSETS.portadaTipsSemana}
                      alt={coach.name}
                      className="tt-co-bg"
                    />
                    <div className="tt-co-scrim" />

                    <div className="tt-co-top-row">
                      {coach.availableToday ? (
                        <span className="tt-co-avail-pill is-today">
                          <i />
                          {coach.freeSlotToday ? coach.freeSlotToday : 'Libre hoy'}
                        </span>
                      ) : (
                        <span className="tt-co-avail-pill">Ver horarios</span>
                      )}

                      <div className="tt-co-top-right-group">
                        <span
                          className={`tt-fresh-badge ${coach.freshness.isToday ? 'is-today' : ''}`}
                        >
                          {coach.freshness.isToday ? '● Actualizado hoy' : coach.freshness.text}
                        </span>
                        <span className="tt-co-media-pill">
                          <TTIcon name="video" size={12} />
                          {coach.videos.length} {coach.videos.length === 1 ? 'video' : 'videos'}
                        </span>
                      </div>
                    </div>

                    <div className="tt-co-bottom-with-avatar">
                      <div className="tt-co-avatar-ring">
                        <SmartImage
                          src={coach.photo}
                          fallbackSrc={ASSETS.portadaTipsSemana}
                          alt={coach.name}
                          initials={coach.name}
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            objectPosition: 'center top',
                          }}
                        />
                      </div>
                      <div className="tt-co-bottom-row">
                        <span className="tt-co-role">{coach.role}</span>
                        <h2 className="tt-co-name">{coach.name}</h2>
                        <span className="tt-co-club">
                          <TTIcon name="mapPin" size={12} />
                          {coach.clubName}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="tt-co-body">
                    <div className="tt-co-tags-row">
                      {coach.levelsCovered.slice(0, 2).map((lv) => (
                        <span key={`lv-${lv}`} className="tt-co-tag is-level">
                          {LEVEL_LABELS[lv] || lv}
                        </span>
                      ))}
                      {coach.agesCovered.slice(0, 2).map((ag) => (
                        <span key={`ag-${ag}`} className="tt-co-tag is-age">
                          {AGE_LABELS[ag] || ag}
                        </span>
                      ))}
                      {coach.specialties.slice(0, 2).map((sp) => (
                        <span key={sp} className="tt-co-tag">
                          {sp}
                        </span>
                      ))}
                    </div>

                    <div className="tt-co-foot">
                      <div className="tt-co-price-group">
                        <small>Desde S/ {coach.minPrice}</small>
                        <strong>VIP S/ {coach.minVipPrice}</strong>
                      </div>
                      <span className="tt-co-cta-3d">Ver Clases & Videos ›</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          MODAL 1: INTERIOR 3D DE CLUB (VIDEO TOUR + FOTOS + TABS 3D + SIN CÓDIGO VIP)
          ==================================================================== */}
      <ModalPortal
        isOpen={Boolean(selectedClub)}
        onClose={() => setSelectedClubId(null)}
        title={selectedClub?.name || 'Sede Oficial'}
        subtitle={
          selectedClub
            ? `${selectedClub.district} · ${selectedClub.surface} · ${selectedClub.freshness.text}`
            : ''
        }
        icon={
          selectedClub ? (
            <div className="tt-modal-crest">
              <SmartImage
                src={selectedClub.logo}
                alt={selectedClub.shortName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          ) : null
        }
        isWide
      >
        {selectedClub && (
          <div className={`tt-club-modal-stack ${modeClass}`}>
            {/* 1. VISOR SUPERIOR MULTIMEDIA: FOTOS | VIDEO TOUR */}
            <div className="tt-cm-stage">
              {clubMediaMode === 'video' && selectedClub.videos[0] ? (
                <div className="tt-cm-video-wrap">
                  <video
                    key={selectedClub.videos[0].url}
                    src={selectedClub.videos[0].url}
                    poster={selectedClub.videos[0].poster || selectedClub.cover}
                    controls
                    playsInline
                    autoPlay
                    muted
                    className="tt-cm-video-el"
                  />
                </div>
              ) : (
                <>
                  <SmartImage
                    src={
                      selectedClub.gallery[clubSlideIdx % selectedClub.gallery.length]?.url ||
                      selectedClub.cover
                    }
                    fallbackSrc={selectedClub.cover}
                    alt={selectedClub.name}
                    priority
                    className="tt-cm-photo"
                  />
                  <div className="tt-cm-photo-scrim" />

                  {selectedClub.gallery.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="tt-cm-arrow is-left"
                        aria-label="Foto anterior"
                        onClick={() => {
                          triggerHaptic('light');
                          setClubSlideIdx(
                            (prev) =>
                              (prev - 1 + selectedClub.gallery.length) %
                              selectedClub.gallery.length
                          );
                        }}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="tt-cm-arrow is-right"
                        aria-label="Foto siguiente"
                        onClick={() => {
                          triggerHaptic('light');
                          setClubSlideIdx((prev) => (prev + 1) % selectedClub.gallery.length);
                        }}
                      >
                        ›
                      </button>
                    </>
                  )}

                  <div className="tt-cm-caption">
                    <span>
                      {selectedClub.gallery[clubSlideIdx % selectedClub.gallery.length]?.caption ||
                        selectedClub.name}
                    </span>
                    {selectedClub.gallery.length > 1 && (
                      <div className="tt-cm-dots">
                        {selectedClub.gallery.map((_, i) => (
                          <i
                            key={i}
                            className={
                              i === clubSlideIdx % selectedClub.gallery.length ? 'is-on' : ''
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Switch flotante 3D: Fotos | Video Tour */}
              {selectedClub.videos.length > 0 && (
                <div className="tt-cm-media-pill" role="tablist">
                  <button
                    type="button"
                    className={clubMediaMode === 'photos' ? 'is-on' : ''}
                    onClick={() => {
                      triggerHaptic('light');
                      setClubMediaMode('photos');
                    }}
                  >
                    <TTIcon name="camera" size={13} />
                    Fotos ({selectedClub.gallery.length})
                  </button>
                  <button
                    type="button"
                    className={clubMediaMode === 'video' ? 'is-on' : ''}
                    onClick={() => {
                      triggerHaptic('medium');
                      setClubMediaMode('video');
                    }}
                  >
                    <TTIcon name="play" size={13} />
                    Video Tour
                  </button>
                </div>
              )}
            </div>

            {/* 2. PESTAÑAS INTERNAS 3D TÁCTILES DEL CLUB */}
            <div className="tt-sd-3d-dock is-four" role="tablist">
              {[
                { id: 'canchas', label: 'Canchas' },
                { id: 'vitrina', label: `Vitrina (${selectedClub.services.length})` },
                { id: 'vip', label: 'VIP & Clima' },
                { id: 'reservar', label: 'Reservar' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={clubInnerTab === t.id}
                  className={`tt-sd-3d-tab is-compact ${clubInnerTab === t.id ? 'is-active' : ''}`}
                  onClick={() => {
                    triggerHaptic('light');
                    setClubInnerTab(t.id);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* PESTAÑA A: CANCHAS, HORAS LIBRES HOY, TARIFAS 3D, PROMOS LUMINOSAS Y BENTO */}
            {clubInnerTab === 'canchas' && (
              <div key="cm-canchas" className="tt-cm-panel tt-sd-enter">
                {selectedClub.freeHoursToday && (
                  <div className="tt-cc-free-strip is-inside">
                    <span className="tt-free-dot" />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong>Horas libres publicadas: {selectedClub.freeHoursToday}</strong>
                      <small style={{ display: 'block', opacity: 0.78 }}>
                        {selectedClub.freshness.text}
                      </small>
                    </div>
                  </div>
                )}

                <div className="tt-rates-showcase">
                  <div className="tt-rate-3d-box">
                    <span>DÍA REGULAR</span>
                    <strong>S/ {selectedClub.dayRate}</strong>
                    <small>por hora</small>
                  </div>
                  <div className="tt-rate-3d-box">
                    <span>NOCHE LED</span>
                    <strong>S/ {selectedClub.nightRate}</strong>
                    <small>con luz</small>
                  </div>
                  <div className="tt-rate-3d-box is-vip">
                    <span>SOCIO VIP</span>
                    <strong>
                      S/ {selectedClub.vipDayRate}–{selectedClub.vipNightRate}
                    </strong>
                    <small>ahorra S/ {selectedClub.dayRate - selectedClub.vipDayRate}/h</small>
                  </div>
                </div>

                {selectedClub.promos.length > 0 && (
                  <div className="tt-cm-section">
                    <span className="tt-sd-kicker">PROMOCIONES ACTIVAS EN SEDE</span>
                    <div className="tt-promos-grid">
                      {selectedClub.promos.map((pr, i) => (
                        <div key={pr.id || i} className="tt-promo-3d-card">
                          <div className="tt-pgc-head">
                            <span className="tt-pgc-tag">{pr.tag || 'PROMO'}</span>
                            <strong className="tt-pgc-price">{pr.priceText || pr.price}</strong>
                          </div>
                          <strong className="tt-pgc-title">{pr.title}</strong>
                          <small>{pr.schedule || pr.detail}</small>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="tt-cm-section">
                  <span className="tt-sd-kicker">EXPERIENCIA EN SEDE</span>
                  <div className="tt-bento-facilities">
                    {selectedClub.facilities.map((fac, i) => (
                      <div key={i} className="tt-bento-fac-card">
                        <IconBadge
                          name={fac.icon}
                          variant={i % 2 === 0 ? 'emerald' : 'purple'}
                          size={36}
                        />
                        <div style={{ minWidth: 0 }}>
                          <strong>{fac.title}</strong>
                          <small>{fac.detail}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}


            {/* PESTAÑA A2: VITRINA DEL CLUB (BEBIDAS, ALIMENTOS, ALQUILER, PELOTAS Y SERVICIOS) */}
            {clubInnerTab === 'vitrina' && (
              <div key="cm-vitrina" className="tt-cm-panel tt-sd-enter">
                <div className="tt-co-pills-rail">
                  {CLUB_VITRINA_FILTERS.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`tt-co-filter-pill ${clubVitrinaCat === cat.id ? 'is-on' : ''}`}
                      onClick={() => {
                        triggerHaptic('light');
                        setClubVitrinaCat(cat.id);
                      }}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {filteredClubVitrina.length === 0 ? (
                  <EmptyStateCard
                    theme={theme}
                    title="Sin artículos en esta categoría"
                    description="Prueba tocando «Todo» para ver todo lo disponible en recepción."
                    actionLabel="Ver toda la vitrina"
                    onAction={() => setClubVitrinaCat('ALL')}
                  />
                ) : (
                  <div className="tt-vitrina-grid">
                    {filteredClubVitrina.map((item) => (
                      <div
                        key={item.id}
                        className={`tt-vitrina-card ${item.available === false ? 'is-out' : ''}`}
                      >
                        {item.photoUrl && (
                          <div className="tt-vitrina-photo">
                            <SmartImage
                              src={item.photoUrl}
                              alt={item.title}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          </div>
                        )}
                        <div className="tt-vitrina-body">
                          <div className="tt-pgc-head">
                            <span className="tt-vitrina-cat-pill">
                              {SRV_CAT_LABELS[item.category] || 'En sede'}
                            </span>
                            {item.available === false && (
                              <span className="tt-vitrina-out-tag">AGOTADO</span>
                            )}
                          </div>
                          <strong className="tt-vitrina-title">{item.title}</strong>
                          {item.desc && <small className="tt-vitrina-desc">{item.desc}</small>}

                          <div className="tt-vitrina-foot">
                            <div className="tt-vitrina-prices">
                              <strong>{item.price > 0 ? `S/ ${item.price}` : 'Consultar'}</strong>
                              {item.vipPrice > 0 && <span>VIP S/ {item.vipPrice}</span>}
                            </div>
                            <a
                              href={buildWhatsappLink(
                                selectedClub.whatsapp,
                                `Hola ${selectedClub.name}, te escribo desde TOTAL TENIS. Quiero consultar/separar: ${item.title}${
                                  isVip && item.vipPrice > 0
                                    ? ` (Socio VIP S/ ${item.vipPrice})`
                                    : ''
                                }.`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tt-vitrina-wa-btn"
                            >
                              <TTIcon name="whatsapp" size={14} />
                              <span>Pedir</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* PESTAÑA B: GOLDEN TICKET VIP + EVENTOS INTERNOS + CLIMA EN VIVO (+3 💎) */}
            {clubInnerTab === 'vip' && (
              <div key="cm-vip" className="tt-cm-panel tt-sd-enter">
                <div className="tt-golden-ticket-card">
                  <span className="tt-gt-sheen" aria-hidden="true" />
                  <div className="tt-gt-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <SmartImage
                        src={ASSETS.goldenTicket}
                        fallbackSrc={ASSETS.logo}
                        alt="Golden Ticket VIP"
                        style={{ width: 34, height: 34, objectFit: 'contain' }}
                      />
                      <div>
                        <span className="tt-gt-kicker">GOLDEN TICKET · SOCIO VIP</span>
                        <strong>Beneficios en {selectedClub.shortName}</strong>
                      </div>
                    </div>
                    {onOpenVipCard && (
                      <button
                        type="button"
                        className="tt-sd-3d-btn is-gold is-mini"
                        onClick={() => {
                          triggerHaptic('medium');
                          onOpenVipCard();
                        }}
                      >
                        Mi Carnet
                      </button>
                    )}
                  </div>

                  <div className="tt-gt-perks-grid">
                    {selectedClub.vipBenefits.map((perk, idx) => (
                      <div key={idx} className="tt-gt-perk-chip">
                        <TTIcon name="crown" size={13} style={{ color: '#E5C16C', flexShrink: 0 }} />
                        <span>{perk}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedClub.internalEvents.length > 0 && (
                  <div className="tt-cm-section">
                    <span className="tt-sd-kicker">EVENTOS Y AMERICANOS DEL CLUB</span>
                    {selectedClub.internalEvents.map((ev, i) => (
                      <div key={ev.id || i} className="tt-internal-event-card">
                        <div className="tt-iec-top">
                          <div>
                            <strong>{ev.title}</strong>
                            <small>{ev.date}</small>
                          </div>
                          <span className="tt-iec-fee">{ev.fee || 'Abierto'}</span>
                        </div>
                        <div className="tt-iec-bar-row">
                          <div className="tt-iec-track">
                            <div style={{ width: `${ev.pct || 65}%` }} />
                          </div>
                          <span>{ev.spots}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="tt-weather-box">
                  <div className="tt-wb-head">
                    <div>
                      <span className="tt-sd-kicker">ESTADO DE CANCHA EN VIVO · +3 💎</span>
                      <strong>
                        {selectedClub.weather.label} (
                        {radarWeather ? `${radarWeather.currentTemp}°C` : selectedClub.weather.temp})
                      </strong>
                      <small>{selectedClub.weather.note}</small>
                    </div>
                    <SmartImage
                      src={selectedClub.weather.image}
                      alt={selectedClub.weather.label}
                      style={{ width: 44, height: 44, objectFit: 'contain', flexShrink: 0 }}
                    />
                  </div>

                  {radarWeather && (
                    <div className="tt-wb-radar-note">
                      <span>
                        🛰️ Open-Meteo: {radarWeather.past3hRainMm} mm (últimas 3 h) ·{' '}
                        {radarWeather.next3hMaxProb}% prob. lluvia · UV {radarWeather.uvInfo?.uv} ·
                        Atardece {radarWeather.sunsetLabel}
                      </span>
                    </div>
                  )}

                  <div className="tt-weather-grid">
                    {WEATHER_CONDITIONS.map((wc) => {
                      const active = selectedClub.weather.key === wc.key;
                      return (
                        <button
                          key={wc.key}
                          type="button"
                          className={`tt-weather-3d-tile ${active ? 'is-active' : ''}`}
                          onClick={() => handleWeatherTap(selectedClub, wc.key)}
                        >
                          <SmartImage
                            src={wc.image}
                            alt={wc.shortLabel}
                            style={{ width: 32, height: 32, objectFit: 'contain' }}
                          />
                          <span>{wc.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                  {(selectedClub.weather.key === 'lluvia' ||
                    selectedClub.weather.key === 'llovizna') &&
                    dryAlternativeClubs.length > 0 && (
                      <div className="tt-dry-rescue-strip" style={{ marginTop: 4 }}>
                        <span>☀️ Alternativas secas hoy:</span>
                        <div className="tt-dry-rescue-links">
                          {dryAlternativeClubs.slice(0, 3).map((alt) => (
                            <a
                              key={`m-${alt.id}`}
                              href={alt.mapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="tt-dry-rescue-pill"
                            >
                              {alt.shortName} · Google Maps ↗
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            )}

            {/* PESTAÑA C: RESERVAR (WHATSAPP + MAPS + CARNET VIP 3D · SIN CÓDIGO VIP) */}
            {clubInnerTab === 'reservar' && (
              <div key="cm-reservar" className="tt-cm-panel tt-sd-enter">
                <div className="tt-address-3d-card">
                  <IconBadge name="mapPin" variant="emerald" size={38} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{selectedClub.address}</strong>
                    <small>{selectedClub.hours}</small>
                  </div>
                </div>

                <div className="tt-vip-pass-reminder">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                    <IconBadge name="crown" variant="gold" size={34} />
                    <div style={{ minWidth: 0 }}>
                      <strong>¿Eres Socio VIP?</strong>
                      <small>
                        Solo muestra tu Carnet Digital 3D en recepción al llegar para aplicar tu tarifa preferencial.
                      </small>
                    </div>
                  </div>
                  {onOpenVipCard && (
                    <button
                      type="button"
                      className="tt-sd-3d-btn is-gold is-mini"
                      onClick={() => {
                        triggerHaptic('medium');
                        onOpenVipCard();
                      }}
                    >
                      Ver Carnet
                    </button>
                  )}
                </div>

                {selectedClub.bookingUrl && (
                  <a
                    href={appendUtm(selectedClub.bookingUrl, selectedClub.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tt-sd-3d-btn is-sky"
                    style={{ width: '100%' }}
                  >
                    <TTIcon name="externalLink" size={16} />
                    Reservar en Web Oficial del Club
                  </a>
                )}

                <div className="tt-club-action-pair">
                  <a
                    href={selectedClub.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tt-sd-3d-btn is-secondary"
                    style={{ flex: 1 }}
                  >
                    <TTIcon name="mapPin" size={16} />
                    Google Maps
                  </a>
                  <a
                    href={buildWhatsappLink(
                      selectedClub.whatsapp,
                      `Hola ${selectedClub.name}, te escribo desde TOTAL TENIS para reservar una cancha.${
                        isVip ? ' Soy Socio VIP.' : ''
                      }`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tt-sd-3d-btn is-emerald"
                    style={{ flex: 1.25 }}
                  >
                    <TTIcon name="whatsapp" size={17} />
                    Reservar por WhatsApp
                  </a>
                </div>
              </div>
            )}

            {/* Acceso rápido a Panel Club Aliado */}
            {onOpenPartnerPortal && (
              <button
                type="button"
                className="tt-modal-partner-foot-btn"
                onClick={() => {
                  triggerHaptic('light');
                  setSelectedClubId(null);
                  onOpenPartnerPortal();
                }}
              >
                <TTIcon name="settings" size={14} />
                <span>¿Administras {selectedClub.shortName}? Edita tarifas, fotos y promos aquí</span>
              </button>
            )}
          </div>
        )}
      </ModalPortal>

      {/* ====================================================================
          MODAL 2: VITRINA INTERACTIVA 3D DE COACH PRO
          ==================================================================== */}
      <ModalPortal
        isOpen={Boolean(selectedCoach)}
        onClose={() => {
          setPlayingVideo(null);
          setSelectedCoachId(null);
        }}
        title={selectedCoach?.name || 'Entrenador Oficial'}
        subtitle={
          selectedCoach ? `${selectedCoach.role} · ${selectedCoach.clubName}` : ''
        }
        icon={<IconBadge name="users" variant="emerald" size={38} />}
        isWide
      >
        {selectedCoach && (
          <div
            className={`tt-coach-modal-stack ${modeClass}`}
            style={{ '--coach-accent': selectedCoach.accent || '#00DC7D' }}
          >
            {/* 1. HERO EDITORIAL DEL COACH + AUTORIDAD + RETRATO SOBRE PORTADA */}
            <div className="tt-chm-hero">
              <SmartImage
                src={selectedCoach.coverUrl}
                fallbackSrc={ASSETS.portadaTipsSemana}
                alt={selectedCoach.clubName}
                className="tt-chm-bg"
              />
              <div className="tt-chm-scrim" />

              <div className="tt-chm-content">
                <div className="tt-chm-top-identity">
                  <div className="tt-co-avatar-ring is-lg">
                    <SmartImage
                      src={selectedCoach.photo}
                      fallbackSrc={ASSETS.portadaTipsSemana}
                      alt={selectedCoach.name}
                      initials={selectedCoach.name}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        objectPosition: 'center top',
                      }}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="tt-chm-badges">
                      {selectedCoach.availableToday && (
                        <span className="tt-co-avail-pill is-today">
                          <i />
                          {selectedCoach.freeSlotToday || 'Disponible hoy'}
                        </span>
                      )}
                      <span className="tt-chm-stat-pill">★ {selectedCoach.rating}</span>
                      <span className="tt-chm-stat-pill">{selectedCoach.experience}</span>
                      <span className="tt-chm-stat-pill">{selectedCoach.studentsCount}</span>
                    </div>
                    <small className="tt-chm-fresh-tag">{selectedCoach.freshness.text}</small>
                  </div>
                </div>

                <p className="tt-chm-bio">{selectedCoach.bio}</p>

                <div className="tt-chm-specs">
                  {selectedCoach.specialties.map((sp) => (
                    <span key={sp}>{sp}</span>
                  ))}
                </div>
              </div>
            </div>

            {/* 2. REPRODUCTOR ACTIVO DE VIDEO */}
            {playingVideo && (
              <div className="tt-video-theater tt-sd-enter">
                <div className="tt-vt-head">
                  <strong>{playingVideo.title}</strong>
                  <button
                    type="button"
                    className="tt-vt-close"
                    onClick={() => setPlayingVideo(null)}
                  >
                    Cerrar video ✕
                  </button>
                </div>
                <video
                  key={playingVideo.url}
                  src={playingVideo.url}
                  poster={playingVideo.poster}
                  controls
                  playsInline
                  autoPlay
                  className="tt-vt-player"
                />
              </div>
            )}

            {/* 3. CARRUSEL MULTIMEDIA: REELS EN CANCHA | FOTOS */}
            <div className="tt-cm-section">
              <div className="tt-media-header-row">
                <span className="tt-sd-kicker" style={{ margin: 0 }}>
                  CONTENIDO EN CANCHA
                </span>
                <div className="tt-mini-media-switch">
                  <button
                    type="button"
                    className={coachMediaMode === 'videos' ? 'is-on' : ''}
                    onClick={() => {
                      triggerHaptic('light');
                      setCoachMediaMode('videos');
                    }}
                  >
                    ▶ Videos ({selectedCoach.videos.length})
                  </button>
                  {selectedCoach.textTips.length > 0 && (
                    <button
                      type="button"
                      className={coachMediaMode === 'tips' ? 'is-on' : ''}
                      onClick={() => {
                        triggerHaptic('light');
                        setCoachMediaMode('tips');
                      }}
                    >
                      Tips ({selectedCoach.textTips.length})
                    </button>
                  )}
                  <button
                    type="button"
                    className={coachMediaMode === 'photos' ? 'is-on' : ''}
                    onClick={() => {
                      triggerHaptic('light');
                      setCoachMediaMode('photos');
                    }}
                  >
                    Fotos ({selectedCoach.gallery.length})
                  </button>
                </div>
              </div>

              {coachMediaMode === 'tips' ? (
                <div className="tt-text-tips-stack">
                  {selectedCoach.textTips.map((tip) => (
                    <div key={tip.id} className="tt-text-tip-card">
                      <strong>{tip.title}</strong>
                      <p>{tip.summary}</p>
                    </div>
                  ))}
                </div>
              ) : coachMediaMode === 'videos' ? (
                <div className="tt-reels-rail">
                  {selectedCoach.videos.map((vid) => {
                    const isUnlocked =
                      vid.isFree || isVip || unlockedVideos.includes(vid.id) || vid.gemsCost <= 0;
                    return (
                      <button
                        key={vid.id}
                        type="button"
                        className="tt-reel-card"
                        onClick={() => handlePlayCoachVideo(vid)}
                      >
                        <SmartImage
                          src={vid.poster}
                          fallbackSrc={selectedCoach.photo}
                          alt={vid.title}
                          className="tt-reel-poster"
                        />
                        <div className="tt-reel-scrim" />
                        <span className={`tt-reel-tag ${isUnlocked ? 'is-free' : 'is-lock'}`}>
                          {vid.isFree
                            ? 'TIP GRATIS'
                            : isUnlocked
                            ? 'DESBLOQUEADO'
                            : `${vid.gemsCost} 💎 · VIP Gratis`}
                        </span>
                        <span className="tt-reel-play-btn">
                          <TTIcon name={isUnlocked ? 'play' : 'lock'} size={20} />
                        </span>
                        <div className="tt-reel-foot">
                          <strong>{vid.title}</strong>
                          <small>{vid.duration}</small>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="tt-coach-photos-rail">
                  {selectedCoach.gallery.map((ph, i) => (
                    <figure key={i} className="tt-coach-photo-tile">
                      <SmartImage
                        src={ph.url}
                        fallbackSrc={selectedCoach.photo}
                        alt={ph.caption || selectedCoach.name}
                        className="tt-coach-photo-img"
                      />
                      {ph.caption && <figcaption>{ph.caption}</figcaption>}
                    </figure>
                  ))}
                </div>
              )}
            </div>

            {/* 4. CONSTRUCTOR DE RESERVA 3D (CLASES & PACKS | HORARIOS) */}
            <div className="tt-sd-3d-dock" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={coachInnerTab === 'packs'}
                className={`tt-sd-3d-tab is-compact ${coachInnerTab === 'packs' ? 'is-active' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setCoachInnerTab('packs');
                }}
              >
1. Clases & Packs ({selectedCoach.packages.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={coachInnerTab === 'horarios'}
                className={`tt-sd-3d-tab is-compact ${coachInnerTab === 'horarios' ? 'is-active' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setCoachInnerTab('horarios');
                }}
              >
2. Horarios Libres ({selectedCoach.schedule.length})
              </button>
            </div>

            {coachInnerTab === 'packs' ? (
              <div key="co-packs" className="tt-packs-stack tt-sd-enter">
                {selectedCoach.packages.map((pk) => {
                  const isPicked = activePack?.id === pk.id;
                  const hasSpots =
                    pk.spotsFilled !== null && pk.spotsMax !== null && pk.spotsMax > 0;
                  const spotsPct = hasSpots
                    ? Math.min(100, Math.round((pk.spotsFilled / pk.spotsMax) * 100))
                    : 0;

                  return (
                    <button
                      key={pk.id}
                      type="button"
                      className={`tt-pack-3d-card ${isPicked ? 'is-picked' : ''}`}
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedPackId(pk.id);
                      }}
                    >
                      {pk.photoUrl && (
                        <div className="tt-pk-photo-banner">
                          <SmartImage
                            src={pk.photoUrl}
                            alt={pk.title}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                      )}

                      <div className="tt-pk-top">
                        <div className="tt-pk-badges">
                          <span className="tt-pk-type">{pk.type}</span>
                          {pk.tag && <span className="tt-pk-tag">{pk.tag}</span>}
                        </div>
                        <div className="tt-pk-price-col">
                          <strong>S/ {pk.priceRegular}</strong>
                          <span>VIP S/ {pk.priceVip}</span>
                        </div>
                      </div>

                      <h4 className="tt-pk-title">{pk.title}</h4>
                      <p className="tt-pk-desc">{pk.desc}</p>

                      <div className="tt-pk-meta-chips">
                        <span>{LEVEL_LABELS[pk.level] || 'Todos los niveles'}</span>
                        <span>{AGE_LABELS[pk.ageGroup] || 'Todas las edades'}</span>
                      </div>

                      {hasSpots && (
                        <div className="tt-pk-spots-row">
                          <div className="tt-pk-spots-track">
                            <div style={{ width: `${spotsPct}%` }} />
                          </div>
                          <span>
                            {pk.spotsFilled}/{pk.spotsMax} cupos
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div key="co-slots" className="tt-slots-panel tt-sd-enter">
                <div className="tt-slots-head-row">
                  <span className="tt-sd-kicker" style={{ margin: 0 }}>
                    ELIGE TU TURNO PREFERIDO PARA COORDINAR
                  </span>
                  <small className="tt-slots-fresh-mini">{selectedCoach.freshness.text}</small>
                </div>
                <div className="tt-slots-grid">
                  {selectedCoach.schedule.map((slot) => {
                    const isFull = slot.status === 'full';
                    const isPicked = !isFull && activeSlot?.id === slot.id;
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={isFull}
                        className={`tt-slot-3d-tile ${isPicked ? 'is-picked' : ''} ${
                          isFull ? 'is-full' : ''
                        }`}
                        onClick={() => {
                          triggerHaptic('light');
                          setSelectedSlotId(slot.id);
                        }}
                      >
                        <small>{slot.day}</small>
                        <strong>{slot.time}</strong>
                        <em className="tt-slot-meta-tag">
                          {LEVEL_LABELS[slot.level]?.split(' ')[0] || 'Todos'} ·{' '}
                          {AGE_LABELS[slot.ageGroup]?.split(' ')[0] || 'Todas'}
                        </em>
                        <span>
                          {isFull
                            ? 'Lleno'
                            : slot.status === 'few'
                            ? 'Último cupo'
                            : 'Disponible'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 5. BARRA DE RESERVA EN VIVO 3D */}
            {activePack && (
              <div className="tt-coach-reserve-dock">
                <div className="tt-crd-summary">
                  <small>
                    {isVip ? 'TARIFA SOCIO VIP' : 'TARIFA REGULAR'}
                    {activeSlot ? ` · ${activeSlot.day} ${activeSlot.time}` : ''}
                  </small>
                  <strong>
                    S/ {isVip ? activePack.priceVip : activePack.priceRegular}
                    <span>{!isVip ? ` (VIP S/ ${activePack.priceVip})` : ''}</span>
                  </strong>
                </div>

                <button
                  type="button"
                  className="tt-sd-3d-btn is-emerald"
                  onClick={handleReserveCoachClass}
                >
                  <TTIcon name="whatsapp" size={17} />
                  Reservar Clase
                </button>
              </div>
            )}

            {onOpenPartnerPortal && (
              <button
                type="button"
                className="tt-modal-partner-foot-btn"
                onClick={() => {
                  triggerHaptic('light');
                  setSelectedCoachId(null);
                  onOpenPartnerPortal();
                }}
              >
                <TTIcon name="settings" size={14} />
                <span>¿Eres {selectedCoach.name}? Edita tus paquetes, horarios y videos aquí</span>
              </button>
            )}
          </div>
        )}
      </ModalPortal>

      {/* ====================================================================
          ESTILOS FLAGSHIP 3D TÁCTIL + LIQUID GLASS (OSCURO Y CLARO BLINDADO)
          ==================================================================== */}
      <style>{`
        .tt-sedes-view {
          display: flex;
          flex-direction: column;
          gap: 14px;
          color: var(--tt-text);
        }
        .tt-sd-enter {
          animation: ttSdIn 280ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes ttSdIn {
          from { opacity: 0; transform: translateY(7px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .tt-sd-kicker {
          display: block;
          font-size: 0.64rem;
          font-weight: 900;
          letter-spacing: 0.09em;
          color: #00DC7D;
          margin-bottom: 8px;
          text-transform: uppercase;
        }
        .tt-sedes-view.is-light .tt-sd-kicker,
        .tt-club-modal-stack.is-light .tt-sd-kicker,
        .tt-coach-modal-stack.is-light .tt-sd-kicker {
          color: #007A44;
        }

        /* ==================================================================
           1B. RADAR OPEN-METEO HUANCAYO + BOTÓN LLUVIA 1 TOQUE + SEDES SECAS
           ================================================================== */

        .tt-rain-slim-shell {
          padding: 6px 8px;
          border-radius: 15px;
          background: linear-gradient(135deg, rgba(22, 58, 92, 0.56) 0%, rgba(28, 9, 52, 0.94) 100%);
          border: 1.25px solid rgba(56, 189, 248, 0.38);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 3px 0 #0D0219;
          display: flex;
          flex-direction: column;
          gap: 8px;
          color: #FAF9F5;
        }
        .tt-sedes-view.is-light .tt-rain-slim-shell {
          background: linear-gradient(135deg, #EBF7FE 0%, #FFFFFF 100%);
          border-color: rgba(14, 138, 198, 0.34);
          color: #1E0734;
          box-shadow: inset 0 1px 0 #FFFFFF, 0 3px 0 #C7DDF0;
        }
        .tt-rain-slim-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-rain-slim-info {
          flex: 1;
          min-width: 0;
          min-height: 32px;
          padding: 0 4px;
          display: flex;
          align-items: center;
          gap: 7px;
          background: transparent;
          color: inherit;
          text-align: left;
          cursor: pointer;
        }
        .tt-rain-slim-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #38BDF8;
          box-shadow: 0 0 8px rgba(56, 189, 248, 0.85);
          flex-shrink: 0;
        }
        .tt-rain-slim-txt {
          font-size: 0.74rem;
          font-weight: 700;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tt-rain-slim-txt b {
          font-weight: 900;
        }
        .tt-rain-slim-chev {
          font-size: 0.72rem;
          opacity: 0.78;
          flex-shrink: 0;
        }
        .tt-rain-expand-body {
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding-top: 6px;
          border-top: 1px solid rgba(255, 255, 255, 0.12);
        }
        .tt-sedes-view.is-light .tt-rain-expand-body {
          border-top-color: rgba(30, 7, 52, 0.12);
        }
        .tt-rain-expand-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }

        .tt-rain-radar-bar {
          padding: 13px 14px;
          border-radius: 20px;
          background: linear-gradient(155deg, rgba(22, 58, 92, 0.72) 0%, rgba(28, 9, 52, 0.96) 62%, rgba(18, 4, 34, 0.98) 100%);
          border: 1.5px solid rgba(56, 189, 248, 0.42);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.16),
            0 4px 0 #0D0219,
            0 10px 22px rgba(0, 0, 0, 0.28);
          display: flex;
          flex-direction: column;
          gap: 10px;
          color: #FAF9F5;
        }
        .tt-sedes-view.is-light .tt-rain-radar-bar {
          background: linear-gradient(155deg, #E8F6FE 0%, #FFFFFF 60%, #F4F0FA 100%);
          border-color: rgba(14, 138, 198, 0.36);
          color: #1E0734;
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #C7DDF0,
            0 8px 18px rgba(14, 138, 198, 0.1);
        }
        .tt-rain-radar-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
        }
        .tt-rain-radar-kicker {
          display: block;
          font-size: 0.58rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          color: #7DD3FC;
        }
        .tt-sedes-view.is-light .tt-rain-radar-kicker {
          color: #0369A1;
        }
        .tt-rain-radar-title {
          display: block;
          font-size: 0.92rem;
          font-weight: 900;
          margin-top: 2px;
        }
        .tt-rain-radar-sub {
          display: block;
          font-size: 0.71rem;
          opacity: 0.82;
          margin-top: 2px;
          line-height: 1.35;
        }
        .tt-rain-radar-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .tt-rain-mini-btn {
          width: 34px;
          height: 34px;
          border-radius: 11px;
          background: rgba(255, 255, 255, 0.12);
          border: 1px solid rgba(255, 255, 255, 0.22);
          color: inherit;
          font-weight: 900;
          font-size: 0.85rem;
          cursor: pointer;
        }
        .tt-sedes-view.is-light .tt-rain-mini-btn {
          background: #FFFFFF;
          border-color: rgba(30, 7, 52, 0.18);
          color: #1E0734;
        }
        .tt-rain-1tap-btn {
          min-height: 34px;
          padding: 0 12px;
          border-radius: 11px;
          background: linear-gradient(180deg, #60D5FF 0%, #0EA5E9 100%);
          border: 1px solid rgba(190, 238, 255, 0.75);
          color: #061A29;
          font-size: 0.72rem;
          font-weight: 900;
          white-space: nowrap;
          cursor: pointer;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.65), 0 3px 0 #075B87;
          transition: transform 110ms ease, box-shadow 110ms ease;
        }
        .tt-rain-1tap-btn:active {
          transform: translateY(2px);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 1px 0 #075B87;
        }
        .tt-rain-metrics-strip {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }
        .tt-rm-chip {
          display: inline-flex;
          align-items: center;
          padding: 4px 9px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.16);
          font-size: 0.65rem;
          font-weight: 800;
          color: inherit;
        }
        .tt-sedes-view.is-light .tt-rm-chip {
          background: #F1ECF9;
          border-color: rgba(30, 7, 52, 0.14);
          color: #2B1147;
        }
        .tt-rm-chip.is-danger {
          background: rgba(239, 68, 68, 0.22);
          border-color: rgba(248, 113, 113, 0.55);
          color: #FECACA;
        }
        .tt-sedes-view.is-light .tt-rm-chip.is-danger {
          background: #FEE2E2;
          border-color: #F87171;
          color: #991B1B;
        }
        .tt-rm-chip.is-gold {
          background: rgba(229, 193, 108, 0.22);
          border-color: rgba(229, 193, 108, 0.5);
          color: #F8E5AC;
        }
        .tt-sedes-view.is-light .tt-rm-chip.is-gold {
          background: #FEF3C7;
          border-color: #D97706;
          color: #92400E;
        }
        .tt-rm-chip.is-gps {
          cursor: pointer;
          border-style: dashed;
          border-color: rgba(0, 220, 125, 0.55);
        }
        .tt-quick-rain-drawer {
          padding: 11px;
          border-radius: 15px;
          background: rgba(14, 3, 27, 0.72);
          border: 1px solid rgba(255, 255, 255, 0.16);
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .tt-sedes-view.is-light .tt-quick-rain-drawer {
          background: #F7F4FC;
          border-color: rgba(30, 7, 52, 0.16);
        }
        .tt-qrd-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          font-size: 0.72rem;
        }
        .tt-qrd-close {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.14);
          color: inherit;
          font-size: 0.7rem;
          cursor: pointer;
        }
        .tt-qrd-clubs {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          scrollbar-width: none;
        }
        .tt-qrd-club-pill {
          flex-shrink: 0;
          padding: 5px 11px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.16);
          color: inherit;
          font-size: 0.69rem;
          font-weight: 800;
          cursor: pointer;
        }
        .tt-qrd-club-pill.is-on {
          background: #00DC7D;
          border-color: #00DC7D;
          color: #0D0219;
          font-weight: 900;
        }
        .tt-dry-rescue-strip {
          padding: 9px 11px;
          border-radius: 13px;
          background: rgba(0, 220, 125, 0.14);
          border: 1px solid rgba(0, 220, 125, 0.42);
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 0.71rem;
          font-weight: 800;
        }
        .tt-dry-rescue-links {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }
        .tt-dry-rescue-pill {
          padding: 4px 10px;
          border-radius: 999px;
          background: #00DC7D;
          color: #0D0219;
          font-size: 0.67rem;
          font-weight: 900;
          text-decoration: none;
        }
        .tt-wb-radar-note {
          padding: 8px 10px;
          border-radius: 11px;
          background: rgba(56, 189, 248, 0.12);
          border: 1px solid rgba(56, 189, 248, 0.34);
          font-size: 0.69rem;
          font-weight: 700;
          line-height: 1.38;
        }

        /* ==================================================================
1. SISTEMA 3D TÁCTIL COMPARTIDO (DOCKS, TABS Y BOTONES FÍSICOS)
           ================================================================== */
        .tt-sd-3d-dock {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
          padding: 6px;
          border-radius: 19px;
          background: rgba(13, 2, 25, 0.78);
          border: 1.5px solid rgba(255, 255, 255, 0.13);
          box-shadow:
            inset 0 2px 7px rgba(0, 0, 0, 0.52),
            0 1px 0 rgba(255, 255, 255, 0.08);
        }
        .tt-sd-3d-dock.is-three {
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 7px;
        }
        .tt-sedes-view.is-light .tt-sd-3d-dock,
        .tt-club-modal-stack.is-light .tt-sd-3d-dock,
        .tt-coach-modal-stack.is-light .tt-sd-3d-dock {
          background: #E8E1F4;
          border-color: rgba(30, 7, 52, 0.16);
          box-shadow: inset 0 2px 6px rgba(30, 7, 52, 0.14);
        }

        .tt-sd-3d-tab {
          min-height: 44px;
          padding: 0 10px;
          border-radius: 13px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 0.79rem;
          font-weight: 800;
          cursor: pointer;
          background: linear-gradient(180deg, #321357 0%, #20093B 100%);
          color: rgba(250, 249, 245, 0.86);
          border: 1px solid rgba(255, 255, 255, 0.16);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.2),
            0 4px 0 #10021E,
            0 6px 12px rgba(0, 0, 0, 0.26);
          transition:
            transform 115ms cubic-bezier(0.22, 1.35, 0.36, 1),
            box-shadow 115ms ease,
            background 180ms ease,
            color 160ms ease;
        }
        .tt-sd-3d-tab.is-compact {
          min-height: 40px;
          font-size: 0.73rem;
          padding: 0 6px;
          white-space: nowrap;
        }
        .tt-sd-3d-tab:active {
          transform: translateY(3px) scale(0.985);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.15),
            0 1px 0 #10021E;
        }
        .tt-sd-3d-tab.is-active {
          background: linear-gradient(180deg, #22F397 0%, #00C96F 56%, #00A85B 100%);
          color: #0D0219;
          font-weight: 900;
          border-color: rgba(168, 255, 218, 0.78);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.7),
            0 4px 0 #007540,
            0 10px 20px rgba(0, 220, 125, 0.34);
        }
        .tt-sd-3d-tab.is-active:active {
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.5),
            0 1px 0 #007540,
            0 4px 10px rgba(0, 220, 125, 0.26);
        }

        .tt-sedes-view.is-light .tt-sd-3d-tab,
        .tt-club-modal-stack.is-light .tt-sd-3d-tab,
        .tt-coach-modal-stack.is-light .tt-sd-3d-tab {
          background: linear-gradient(180deg, #FFFFFF 0%, #F1ECF9 100%);
          color: #2B1147;
          border-color: rgba(30, 7, 52, 0.18);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #C8BDDF,
            0 5px 10px rgba(30, 7, 52, 0.08);
        }
        .tt-sedes-view.is-light .tt-sd-3d-tab:active,
        .tt-club-modal-stack.is-light .tt-sd-3d-tab:active,
        .tt-coach-modal-stack.is-light .tt-sd-3d-tab:active {
          box-shadow: inset 0 1px 0 #FFFFFF, 0 1px 0 #C8BDDF;
        }
        .tt-sedes-view.is-light .tt-sd-3d-tab.is-active,
        .tt-club-modal-stack.is-light .tt-sd-3d-tab.is-active,
        .tt-coach-modal-stack.is-light .tt-sd-3d-tab.is-active {
          background: linear-gradient(180deg, #35115C 0%, #1E0734 100%);
          color: #00E582;
          border-color: #1E0734;
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.26),
            0 4px 0 #0D0218,
            0 8px 18px rgba(30, 7, 52, 0.28);
        }

        /* BOTONES CTA 3D TÁCTILES */
        .tt-sd-3d-btn {
          position: relative;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          min-height: 44px;
          padding: 0 16px;
          border-radius: 14px;
          font-size: 0.8rem;
          font-weight: 900;
          letter-spacing: 0.01em;
          text-decoration: none;
          cursor: pointer;
          border: 1px solid transparent;
          transition:
            transform 115ms cubic-bezier(0.22, 1.35, 0.36, 1),
            box-shadow 115ms ease;
        }
        .tt-sd-3d-btn.is-mini {
          min-height: 36px;
          padding: 0 12px;
          border-radius: 11px;
          font-size: 0.72rem;
          flex-shrink: 0;
        }
        .tt-sd-3d-btn:active {
          transform: translateY(3px) scale(0.985);
        }

        .tt-sd-3d-btn.is-emerald {
          background: linear-gradient(180deg, #22F397 0%, #00C96F 55%, #00A85B 100%);
          color: #0D0219;
          border-color: rgba(164, 255, 214, 0.72);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.68),
            0 4px 0 #007540,
            0 10px 20px rgba(0, 220, 125, 0.3);
        }
        .tt-sd-3d-btn.is-emerald:active {
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 1px 0 #007540;
        }

        .tt-sd-3d-btn.is-gold {
          background: linear-gradient(180deg, #FAE9B6 0%, #E5C16C 55%, #C89938 100%);
          color: #1A1002;
          border-color: rgba(255, 245, 214, 0.75);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.72),
            0 4px 0 #8A6012,
            0 8px 18px rgba(229, 193, 108, 0.3);
        }
        .tt-sd-3d-btn.is-gold:active {
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 1px 0 #8A6012;
        }

        .tt-sd-3d-btn.is-sky {
          background: linear-gradient(180deg, #66D8FF 0%, #24B0EE 58%, #0E8AC6 100%);
          color: #051A2A;
          border-color: rgba(190, 238, 255, 0.7);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.65),
            0 4px 0 #075B87,
            0 10px 20px rgba(56, 189, 248, 0.28);
        }
        .tt-sd-3d-btn.is-sky:active {
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), 0 1px 0 #075B87;
        }

        .tt-sd-3d-btn.is-secondary {
          background: linear-gradient(180deg, #35155A 0%, #230A40 100%);
          color: #FAF9F5;
          border-color: rgba(255, 255, 255, 0.2);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.22),
            0 4px 0 #10021E,
            0 8px 16px rgba(0, 0, 0, 0.32);
        }
        .tt-sd-3d-btn.is-secondary:active {
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1px 0 #10021E;
        }
        .tt-club-modal-stack.is-light .tt-sd-3d-btn.is-secondary,
        .tt-coach-modal-stack.is-light .tt-sd-3d-btn.is-secondary {
          background: linear-gradient(180deg, #FFFFFF 0%, #EFEAF8 100%);
          color: #1E0734;
          border-color: rgba(30, 7, 52, 0.2);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #C7BDDC,
            0 6px 14px rgba(30, 7, 52, 0.1);
        }

        /* ==================================================================
2. CINTA B2B ESTUDIO ALIADO 3D
           ================================================================== */
        .tt-partner-3d-strip {
          width: 100%;
          padding: 11px 13px;
          border-radius: 18px;
          background: linear-gradient(180deg, rgba(46, 17, 78, 0.94) 0%, rgba(27, 8, 49, 0.98) 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.15);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.18),
            0 4px 0 #10021E,
            0 10px 20px rgba(0, 0, 0, 0.24);
          color: #FAF9F5;
          display: flex;
          align-items: center;
          gap: 10px;
          cursor: pointer;
          transition: transform 120ms ease, box-shadow 120ms ease;
        }
        .tt-partner-3d-strip:active {
          transform: translateY(3px);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1px 0 #10021E;
        }
        .tt-sedes-view.is-light .tt-partner-3d-strip {
          background: linear-gradient(180deg, #FFFFFF 0%, #F4F0FA 100%);
          border-color: rgba(30, 7, 52, 0.18);
          color: #1E0734;
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #CFC5E3,
            0 8px 18px rgba(30, 7, 52, 0.08);
        }
        .tt-partner-3d-strip strong { display: block; font-size: 0.81rem; font-weight: 900; }
        .tt-partner-3d-strip small {
          display: block;
          font-size: 0.69rem;
          color: rgba(250, 249, 245, 0.72);
          margin-top: 1px;
        }
        .tt-sedes-view.is-light .tt-partner-3d-strip small {
          color: #57446E;
        }
        .tt-partner-strip-cta {
          padding: 6px 12px;
          border-radius: 10px;
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          color: #0D0219;
          font-size: 0.7rem;
          font-weight: 900;
          white-space: nowrap;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6), 0 2px 0 #007540;
        }

        /* ==================================================================
3. GRILLA Y TARJETAS ARQUITECTÓNICAS 3D DE SEDES Y COACHES
           ================================================================== */
        .tt-sd-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 14px;
        }
        @media (min-width: 720px) {
          .tt-sd-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }

        .tt-club-card,
        .tt-coach-card {
          border-radius: 24px;
          overflow: hidden;
          background: linear-gradient(180deg, rgba(42, 16, 72, 0.96) 0%, rgba(23, 6, 42, 0.98) 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.15);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.18),
            0 5px 0 #0F021C,
            0 14px 28px rgba(0, 0, 0, 0.34);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          animation: ttSdIn 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
          animation-delay: var(--sd-delay, 0ms);
          transition: transform 130ms cubic-bezier(0.22, 1.35, 0.36, 1), box-shadow 130ms ease;
        }
        .tt-club-card:active,
        .tt-coach-card:active {
          transform: translateY(3px) scale(0.99);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 2px 0 #0F021C;
        }
        .tt-sedes-view.is-light .tt-club-card,
        .tt-sedes-view.is-light .tt-coach-card {
          background: linear-gradient(180deg, #FFFFFF 0%, #F7F4FC 100%);
          border-color: rgba(30, 7, 52, 0.17);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 5px 0 #D2C8E6,
            0 14px 26px rgba(30, 7, 52, 0.11);
        }

        .tt-cc-hero,
        .tt-co-hero {
          position: relative;
          min-height: 180px;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          background: #160428;
          overflow: hidden;
        }
        .tt-cc-bg, .tt-co-bg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .tt-cc-scrim, .tt-co-scrim {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            180deg,
            rgba(16, 4, 30, 0.44) 0%,
            rgba(16, 4, 30, 0.18) 44%,
            rgba(14, 3, 26, 0.94) 100%
          );
        }
        .tt-cc-top-row, .tt-co-top-row {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-cc-weather-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px 4px 7px;
          border-radius: 999px;
          background: rgba(16, 4, 30, 0.78);
          border: 1px solid rgba(255, 255, 255, 0.24);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          color: #FAF9F5;
          font-size: 0.68rem;
          font-weight: 800;
        }
        .tt-cc-weather-pill.is-emerald { border-color: rgba(0, 220, 125, 0.56); }
        .tt-cc-weather-pill.is-sky { border-color: rgba(56, 189, 248, 0.56); }
        .tt-cc-weather-pill.is-gold { border-color: rgba(229, 193, 108, 0.6); }
        .tt-cc-weather-pill.is-danger { border-color: rgba(248, 113, 113, 0.6); }

        .tt-cc-video-chip, .tt-co-media-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(250, 249, 245, 0.18);
          border: 1px solid rgba(250, 249, 245, 0.34);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          color: #FAF9F5;
          font-size: 0.65rem;
          font-weight: 800;
        }
        .tt-cc-bottom-row {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: flex-end;
          gap: 10px;
        }
        .tt-cc-crest {
          width: 48px;
          height: 48px;
          border-radius: 14px;
          background: #FFFFFF;
          border: 2px solid #FAF9F5;
          overflow: hidden;
          flex-shrink: 0;
          box-shadow: 0 6px 14px rgba(0, 0, 0, 0.4);
        }
        .tt-cc-district {
          display: block;
          font-size: 0.67rem;
          font-weight: 700;
          color: rgba(250, 249, 245, 0.85);
        }
        .tt-cc-title {
          margin: 2px 0 0;
          font-family: var(--tt-font-display);
          font-weight: 900;
          font-size: 1.32rem;
          line-height: 1.04;
          color: #FAF9F5;
          text-shadow: 0 2px 10px rgba(0, 0, 0, 0.6);
        }

        .tt-cc-body {
          padding: 13px;
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .tt-cc-rates-strip {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 8px;
          text-align: center;
        }
        .tt-cc-rate-tile {
          padding: 9px 5px;
          border-radius: 13px;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.03) 100%);
          border: 1px solid rgba(255, 255, 255, 0.14);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 3px 0 rgba(10, 2, 20, 0.6);
        }
        .tt-sedes-view.is-light .tt-cc-rate-tile {
          background: linear-gradient(180deg, #FFFFFF 0%, #F1ECF9 100%);
          border-color: rgba(30, 7, 52, 0.15);
          box-shadow: inset 0 1px 0 #FFFFFF, 0 3px 0 #D5CCE8;
        }
        .tt-cc-rate-tile small {
          display: block;
          font-size: 0.56rem;
          font-weight: 900;
          letter-spacing: 0.06em;
          color: var(--tt-text-muted);
        }
        .tt-cc-rate-tile strong {
          font-family: var(--tt-font-display);
          font-size: 1.06rem;
          font-weight: 900;
          color: var(--tt-text);
        }
        .tt-cc-rate-tile.is-vip {
          background: linear-gradient(180deg, rgba(229, 193, 108, 0.22) 0%, rgba(229, 193, 108, 0.08) 100%);
          border-color: rgba(229, 193, 108, 0.52);
          box-shadow: inset 0 1px 0 rgba(255, 245, 214, 0.3), 0 3px 0 rgba(92, 62, 10, 0.55);
        }
        .tt-cc-rate-tile.is-vip strong { color: #F4DA92; }
        .tt-sedes-view.is-light .tt-cc-rate-tile.is-vip {
          background: linear-gradient(180deg, #FFFDF5 0%, #FAF0D1 100%);
          border-color: rgba(168, 118, 22, 0.48);
          box-shadow: inset 0 1px 0 #FFFFFF, 0 3px 0 #DFC684;
        }
        .tt-sedes-view.is-light .tt-cc-rate-tile.is-vip strong { color: #805408; }

        .tt-cc-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-cc-promo-hint {
          font-size: 0.71rem;
          font-weight: 700;
          color: var(--tt-text-muted);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .tt-cc-open-3d,
        .tt-co-cta-3d {
          padding: 7px 13px;
          border-radius: 11px;
          background: linear-gradient(180deg, #22F397 0%, #00C96F 60%, #00A85B 100%);
          color: #0D0219;
          font-size: 0.71rem;
          font-weight: 900;
          white-space: nowrap;
          border: 1px solid rgba(168, 255, 218, 0.65);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.65),
            0 3px 0 #007540,
            0 6px 14px rgba(0, 220, 125, 0.28);
        }

        /* TARJETA COACH */
        .tt-co-avail-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(16, 4, 30, 0.78);
          border: 1px solid rgba(255, 255, 255, 0.24);
          color: #FAF9F5;
          font-size: 0.65rem;
          font-weight: 900;
          backdrop-filter: blur(8px);
        }
        .tt-co-avail-pill.is-today {
          background: rgba(0, 220, 125, 0.24);
          border-color: rgba(0, 220, 125, 0.72);
          color: #86F7C3;
        }
        .tt-co-avail-pill.is-today i {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #00DC7D;
          box-shadow: 0 0 8px #00DC7D;
          animation: ttLivePulse 1.6s infinite;
        }
        .tt-co-bottom-row {
          position: relative;
          z-index: 2;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .tt-co-role {
          font-size: 0.64rem;
          font-weight: 900;
          letter-spacing: 0.06em;
          color: var(--coach-accent, #00DC7D);
          text-transform: uppercase;
        }
        .tt-co-name {
          margin: 0;
          font-family: var(--tt-font-display);
          font-size: 1.5rem;
          font-weight: 900;
          line-height: 1.02;
          color: #FAF9F5;
        }
        .tt-co-club {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 0.71rem;
          font-weight: 700;
          color: rgba(250, 249, 245, 0.85);
          margin-top: 2px;
        }
        .tt-co-body {
          padding: 13px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .tt-co-tags-row {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .tt-co-tag {
          padding: 4px 10px;
          border-radius: 9px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          font-size: 0.67rem;
          font-weight: 800;
          color: var(--tt-text-secondary);
        }
        .tt-sedes-view.is-light .tt-co-tag {
          background: #F1ECF9;
          border-color: rgba(30, 7, 52, 0.14);
          color: #2B1147;
        }
        .tt-co-foot {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding-top: 8px;
          border-top: 1px solid var(--tt-border);
        }
        .tt-co-price-group small {
          display: block;
          font-size: 0.68rem;
          color: var(--tt-text-muted);
          font-weight: 700;
        }
        .tt-co-price-group strong {
          font-size: 0.88rem;
          font-weight: 900;
          color: #F2D68B;
        }
        .tt-sedes-view.is-light .tt-co-price-group strong {
          color: #805408;
        }

        /* ==================================================================
4. MODAL CLUB: VISOR MULTIMEDIA + TARIFAS 3D + PROMOS + CLIMA 3D
           ================================================================== */
        .tt-modal-crest {
          width: 38px;
          height: 38px;
          border-radius: 12px;
          background: #FFFFFF;
          overflow: hidden;
          border: 1.5px solid var(--tt-border-medium);
        }
        .tt-club-modal-stack,
        .tt-coach-modal-stack {
          display: flex;
          flex-direction: column;
          gap: 14px;
          color: var(--tt-text);
        }
        .tt-club-modal-stack.is-light,
        .tt-coach-modal-stack.is-light {
          color: #1E0734;
        }

        .tt-cm-stage {
          position: relative;
          border-radius: 20px;
          overflow: hidden;
          aspect-ratio: 16 / 10;
          background: #140324;
          border: 1.5px solid rgba(255, 255, 255, 0.18);
          box-shadow: 0 10px 24px rgba(0, 0, 0, 0.32);
        }
        .tt-cm-photo, .tt-cm-video-wrap, .tt-cm-video-el {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .tt-cm-photo-scrim {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            180deg,
            rgba(16, 4, 30, 0.25) 0%,
            transparent 45%,
            rgba(14, 2, 26, 0.9) 100%
          );
          pointer-events: none;
        }
        .tt-cm-arrow {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          z-index: 3;
          width: 36px;
          height: 36px;
          border-radius: 50%;
          background: rgba(16, 4, 30, 0.78);
          border: 1.5px solid rgba(255, 255, 255, 0.34);
          backdrop-filter: blur(8px);
          color: #FAF9F5;
          font-size: 1.25rem;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.4);
          transition: transform 110ms ease;
        }
        .tt-cm-arrow:active { transform: translateY(-50%) scale(0.92); }
        .tt-cm-arrow.is-left { left: 10px; }
        .tt-cm-arrow.is-right { right: 10px; }

        .tt-cm-caption {
          position: absolute;
          left: 12px;
          right: 12px;
          bottom: 10px;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          color: #FAF9F5;
          font-size: 0.74rem;
          font-weight: 800;
          text-shadow: 0 2px 6px rgba(0, 0, 0, 0.6);
        }
        .tt-cm-dots { display: inline-flex; gap: 4px; }
        .tt-cm-dots i {
          width: 6px;
          height: 6px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.44);
          transition: width 200ms ease;
        }
        .tt-cm-dots i.is-on { width: 18px; background: #00DC7D; }

        .tt-cm-media-pill {
          position: absolute;
          top: 10px;
          right: 10px;
          z-index: 4;
          display: inline-flex;
          gap: 3px;
          padding: 4px;
          border-radius: 13px;
          background: rgba(14, 3, 28, 0.82);
          border: 1px solid rgba(255, 255, 255, 0.25);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          box-shadow: 0 6px 16px rgba(0, 0, 0, 0.42);
        }
        .tt-cm-media-pill button {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 6px 10px;
          border-radius: 9px;
          font-size: 0.68rem;
          font-weight: 800;
          color: rgba(250, 249, 245, 0.84);
        }
        .tt-cm-media-pill button.is-on {
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          color: #0D0219;
          font-weight: 900;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6), 0 2px 0 #007540;
        }

        .tt-cm-panel, .tt-cm-section {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        /* TARIFAS 3D SHOWCASE */
        .tt-rates-showcase {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 9px;
        }
        .tt-rate-3d-box {
          padding: 13px 8px;
          border-radius: 16px;
          background: linear-gradient(180deg, #321357 0%, #20083B 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.16);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.2),
            0 4px 0 #10021E,
            0 8px 16px rgba(0, 0, 0, 0.26);
          text-align: center;
          display: flex;
          flex-direction: column;
          gap: 3px;
        }
        .tt-club-modal-stack.is-light .tt-rate-3d-box {
          background: linear-gradient(180deg, #FFFFFF 0%, #F1ECF9 100%);
          border-color: rgba(30, 7, 52, 0.17);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #CDC3E2,
            0 8px 14px rgba(30, 7, 52, 0.08);
        }
        .tt-rate-3d-box span {
          font-size: 0.57rem;
          font-weight: 900;
          letter-spacing: 0.06em;
          color: rgba(250, 249, 245, 0.72);
        }
        .tt-club-modal-stack.is-light .tt-rate-3d-box span {
          color: #5C4974;
        }
        .tt-rate-3d-box strong {
          font-family: var(--tt-font-display);
          font-size: 1.32rem;
          line-height: 1.05;
          color: #FAF9F5;
        }
        .tt-club-modal-stack.is-light .tt-rate-3d-box strong {
          color: #1E0734;
        }
        .tt-rate-3d-box small {
          font-size: 0.65rem;
          color: rgba(250, 249, 245, 0.7);
        }
        .tt-club-modal-stack.is-light .tt-rate-3d-box small {
          color: #5C4974;
        }
        .tt-rate-3d-box.is-vip {
          background: linear-gradient(180deg, #432C0C 0%, #261607 100%);
          border-color: rgba(229, 193, 108, 0.65);
          box-shadow:
            inset 0 1px 0 rgba(255, 244, 212, 0.35),
            0 4px 0 #1A0F03,
            0 10px 20px rgba(229, 193, 108, 0.18);
        }
        .tt-rate-3d-box.is-vip span,
        .tt-rate-3d-box.is-vip small { color: rgba(249, 232, 184, 0.86); }
        .tt-rate-3d-box.is-vip strong { color: #F9E3A4; }

        .tt-club-modal-stack.is-light .tt-rate-3d-box.is-vip {
          background: linear-gradient(180deg, #FFFDF4 0%, #F9ECC7 100%);
          border-color: rgba(168, 118, 22, 0.56);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #D8BC74,
            0 8px 16px rgba(168, 118, 22, 0.14);
        }
        .tt-club-modal-stack.is-light .tt-rate-3d-box.is-vip span,
        .tt-club-modal-stack.is-light .tt-rate-3d-box.is-vip small { color: #7C540B; }
        .tt-club-modal-stack.is-light .tt-rate-3d-box.is-vip strong { color: #6B4404; }

        /* PROMOS HORAS VALLE 3D */
        .tt-promos-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 10px;
        }
        @media (min-width: 560px) {
          .tt-promos-grid { grid-template-columns: 1fr 1fr; }
        }
        .tt-promo-3d-card {
          padding: 13px;
          border-radius: 17px;
          background: linear-gradient(160deg, rgba(0, 220, 125, 0.16) 0%, #240A42 62%, #1A0632 100%);
          border: 1.5px solid rgba(0, 220, 125, 0.45);
          box-shadow:
            inset 0 1px 0 rgba(164, 255, 214, 0.25),
            0 4px 0 #0D0219,
            0 10px 20px rgba(0, 220, 125, 0.12);
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .tt-club-modal-stack.is-light .tt-promo-3d-card {
          background: linear-gradient(160deg, #EBFCF3 0%, #FFFFFF 65%, #F4F0FA 100%);
          border-color: rgba(0, 150, 84, 0.42);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #BFEAD3,
            0 8px 16px rgba(0, 150, 84, 0.1);
        }
        .tt-pgc-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
        }
        .tt-pgc-tag {
          padding: 3px 8px;
          border-radius: 7px;
          background: linear-gradient(180deg, #22F397 0%, #00B966 100%);
          color: #0D0219;
          font-size: 0.59rem;
          font-weight: 900;
          box-shadow: 0 2px 0 #007540;
        }
        .tt-pgc-price {
          font-family: var(--tt-font-display);
          font-size: 1.12rem;
          font-weight: 900;
          color: #00E582;
        }
        .tt-club-modal-stack.is-light .tt-pgc-price { color: #007A44; }
        .tt-pgc-title {
          font-size: 0.86rem;
          font-weight: 900;
          color: #FAF9F5;
        }
        .tt-club-modal-stack.is-light .tt-pgc-title { color: #1E0734; }
        .tt-promo-3d-card small {
          font-size: 0.71rem;
          color: rgba(250, 249, 245, 0.76);
        }
        .tt-club-modal-stack.is-light .tt-promo-3d-card small { color: #54416B; }

        /* BENTO INSTALACIONES 3D */
        .tt-bento-facilities {
          display: grid;
          grid-template-columns: 1fr;
          gap: 9px;
        }
        @media (min-width: 520px) {
          .tt-bento-facilities { grid-template-columns: 1fr 1fr; }
        }
        .tt-bento-fac-card {
          padding: 12px;
          border-radius: 16px;
          background: linear-gradient(180deg, #2E1150 0%, #1E0838 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.14);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 4px 0 #10021E;
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .tt-club-modal-stack.is-light .tt-bento-fac-card {
          background: linear-gradient(180deg, #FFFFFF 0%, #F3EFFA 100%);
          border-color: rgba(30, 7, 52, 0.16);
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #D2C8E6;
        }
        .tt-bento-fac-card strong {
          display: block;
          font-size: 0.81rem;
          font-weight: 900;
          color: #FAF9F5;
        }
        .tt-club-modal-stack.is-light .tt-bento-fac-card strong { color: #1E0734; }
        .tt-bento-fac-card small {
          display: block;
          font-size: 0.7rem;
          color: rgba(250, 249, 245, 0.72);
          margin-top: 1px;
        }
        .tt-club-modal-stack.is-light .tt-bento-fac-card small { color: #57446E; }

        /* GOLDEN TICKET VIP CARD */
        .tt-golden-ticket-card {
          position: relative;
          overflow: hidden;
          padding: 15px;
          border-radius: 20px;
          background: linear-gradient(135deg, #2E1B05 0%, #1D0833 56%, #3A2306 100%);
          color: #FAF9F5;
          border: 1.5px solid rgba(229, 193, 108, 0.65);
          box-shadow:
            inset 0 1px 0 rgba(255, 245, 214, 0.32),
            0 5px 0 #140902,
            0 14px 28px rgba(8, 1, 18, 0.36);
          display: flex;
          flex-direction: column;
          gap: 11px;
        }
        .tt-gt-sheen {
          position: absolute;
          inset: -35%;
          background: linear-gradient(115deg, transparent 42%, rgba(250, 240, 202, 0.16) 50%, transparent 58%);
          transform: translateX(-110%);
          animation: ttGtSweep 5.5s ease-in-out infinite;
          pointer-events: none;
        }
        @keyframes ttGtSweep {
          0%, 66% { transform: translateX(-110%); }
          100% { transform: translateX(120%); }
        }
        .tt-gt-top {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-gt-kicker {
          display: block;
          font-size: 0.59rem;
          font-weight: 900;
          letter-spacing: 0.09em;
          color: #F4DA92;
        }
        .tt-gt-top strong { font-size: 0.9rem; color: #FAF9F5; }
        .tt-gt-perks-grid {
          position: relative;
          z-index: 2;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .tt-gt-perk-chip {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 10px;
          border-radius: 12px;
          background: rgba(250, 249, 245, 0.09);
          border: 1px solid rgba(250, 249, 245, 0.14);
          font-size: 0.74rem;
          font-weight: 700;
          color: #FAF9F5;
        }

        /* EVENTOS INTERNOS */
        .tt-internal-event-card {
          padding: 13px;
          border-radius: 16px;
          background: linear-gradient(180deg, #2E1150 0%, #1E0838 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.14);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 4px 0 #10021E;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .tt-club-modal-stack.is-light .tt-internal-event-card {
          background: linear-gradient(180deg, #FFFFFF 0%, #F3EFFA 100%);
          border-color: rgba(30, 7, 52, 0.16);
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #D2C8E6;
        }
        .tt-iec-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-iec-top strong { display: block; font-size: 0.85rem; }
        .tt-iec-top small { display: block; font-size: 0.71rem; opacity: 0.75; }
        .tt-iec-fee {
          padding: 4px 10px;
          border-radius: 9px;
          background: #1E0734;
          color: #00DC7D;
          font-size: 0.7rem;
          font-weight: 900;
        }
        .tt-iec-bar-row {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.69rem;
          font-weight: 800;
          opacity: 0.82;
        }
        .tt-iec-track {
          flex: 1;
          height: 7px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.14);
          overflow: hidden;
        }
        .tt-club-modal-stack.is-light .tt-iec-track {
          background: #E4DCF2;
        }
        .tt-iec-track > div {
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #00DC7D 0%, #22F397 100%);
        }

        /* CLIMA EN VIVO 3D */
        .tt-weather-box {
          padding: 14px;
          border-radius: 18px;
          background: linear-gradient(180deg, #2A0F49 0%, #1B0733 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.14);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 4px 0 #10021E;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .tt-club-modal-stack.is-light .tt-weather-box {
          background: linear-gradient(180deg, #FFFFFF 0%, #F4F0FA 100%);
          border-color: rgba(30, 7, 52, 0.16);
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #D2C8E6;
        }
        .tt-wb-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }
        .tt-wb-head strong { display: block; font-size: 0.92rem; }
        .tt-wb-head small { display: block; font-size: 0.71rem; opacity: 0.76; }
        .tt-weather-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }
        .tt-weather-3d-tile {
          padding: 10px 4px;
          border-radius: 14px;
          background: linear-gradient(180deg, #36165C 0%, #230A40 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.16);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.2), 0 4px 0 #10021E;
          color: #FAF9F5;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 5px;
          font-size: 0.7rem;
          font-weight: 800;
          cursor: pointer;
          transition: transform 110ms ease, box-shadow 110ms ease;
        }
        .tt-weather-3d-tile:active {
          transform: translateY(3px);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1px 0 #10021E;
        }
        .tt-weather-3d-tile.is-active {
          background: linear-gradient(180deg, #1EF093 0%, #00B866 100%);
          border-color: rgba(170, 255, 218, 0.75);
          color: #0D0219;
          font-weight: 900;
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.65),
            0 4px 0 #007540,
            0 8px 16px rgba(0, 220, 125, 0.3);
        }
        .tt-club-modal-stack.is-light .tt-weather-3d-tile {
          background: linear-gradient(180deg, #FFFFFF 0%, #EFEBF7 100%);
          border-color: rgba(30, 7, 52, 0.18);
          color: #1E0734;
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #C9BEDE;
        }
        .tt-club-modal-stack.is-light .tt-weather-3d-tile.is-active {
          background: linear-gradient(180deg, #35115C 0%, #1E0734 100%);
          border-color: #1E0734;
          color: #00E582;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 4px 0 #0D0218;
        }

        /* RESERVAR SEDE (SIN CÓDIGO VIP · SOLO CARNET DIGITAL 3D) */
        .tt-address-3d-card {
          padding: 13px;
          border-radius: 16px;
          background: linear-gradient(180deg, #2E1150 0%, #1E0838 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.14);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 4px 0 #10021E;
          display: flex;
          align-items: center;
          gap: 11px;
        }
        .tt-club-modal-stack.is-light .tt-address-3d-card {
          background: linear-gradient(180deg, #FFFFFF 0%, #F4F0FA 100%);
          border-color: rgba(30, 7, 52, 0.16);
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #D2C8E6;
        }
        .tt-address-3d-card strong { display: block; font-size: 0.85rem; }
        .tt-address-3d-card small { display: block; font-size: 0.72rem; opacity: 0.76; margin-top: 2px; }

        .tt-vip-pass-reminder {
          padding: 13px;
          border-radius: 17px;
          background: linear-gradient(145deg, #342108 0%, #1E0834 100%);
          border: 1.5px solid rgba(229, 193, 108, 0.56);
          box-shadow: inset 0 1px 0 rgba(255, 245, 214, 0.25), 0 4px 0 #120702;
          color: #FAF9F5;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .tt-vip-pass-reminder strong {
          display: block;
          font-size: 0.84rem;
          color: #F7E2A6;
        }
        .tt-vip-pass-reminder small {
          display: block;
          font-size: 0.71rem;
          color: rgba(250, 249, 245, 0.82);
          margin-top: 2px;
          line-height: 1.35;
        }

        .tt-club-action-pair {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }

        .tt-modal-partner-foot-btn {
          width: 100%;
          padding: 11px 12px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.05);
          border: 1.5px dashed rgba(255, 255, 255, 0.22);
          color: rgba(250, 249, 245, 0.76);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          font-size: 0.72rem;
          font-weight: 800;
          cursor: pointer;
        }
        .tt-club-modal-stack.is-light .tt-modal-partner-foot-btn,
        .tt-coach-modal-stack.is-light .tt-modal-partner-foot-btn {
          background: #F4F0FA;
          border-color: rgba(30, 7, 52, 0.24);
          color: #422A5D;
        }

        /* ==================================================================
5. MODAL COACH: HERO + REELS + PACKS Y HORARIOS 3D
           ================================================================== */
        .tt-chm-hero {
          position: relative;
          border-radius: 20px;
          overflow: hidden;
          min-height: 158px;
          padding: 14px;
          background: #160428;
          color: #FAF9F5;
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          border: 1.5px solid rgba(255, 255, 255, 0.16);
        }
        .tt-chm-bg { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .tt-chm-scrim {
          position: absolute;
          inset: 0;
          background: linear-gradient(180deg, rgba(16, 4, 30, 0.42) 0%, rgba(16, 4, 30, 0.94) 100%);
        }
        .tt-chm-content {
          position: relative;
          z-index: 2;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .tt-chm-badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .tt-chm-stat-pill {
          padding: 3px 9px;
          border-radius: 999px;
          background: rgba(250, 249, 245, 0.18);
          backdrop-filter: blur(8px);
          font-size: 0.66rem;
          font-weight: 800;
          color: #FAF9F5;
        }
        .tt-chm-bio {
          margin: 0;
          font-size: 0.77rem;
          line-height: 1.42;
          color: rgba(250, 249, 245, 0.92);
        }
        .tt-chm-specs { display: flex; flex-wrap: wrap; gap: 5px; }
        .tt-chm-specs span {
          padding: 3px 8px;
          border-radius: 8px;
          background: rgba(0, 220, 125, 0.18);
          border: 1px solid rgba(0, 220, 125, 0.42);
          color: #86F7C3;
          font-size: 0.65rem;
          font-weight: 800;
        }

        /* VIDEO THEATER */
        .tt-video-theater {
          border-radius: 18px;
          overflow: hidden;
          background: #0E021A;
          border: 1.5px solid rgba(0, 220, 125, 0.5);
        }
        .tt-vt-head {
          padding: 9px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          color: #FAF9F5;
          font-size: 0.76rem;
        }
        .tt-vt-close {
          padding: 4px 10px;
          border-radius: 999px;
          background: rgba(250, 249, 245, 0.16);
          color: #FAF9F5;
          font-size: 0.68rem;
          font-weight: 800;
        }
        .tt-vt-player {
          width: 100%;
          max-height: 300px;
          background: #000000;
          display: block;
        }

        /* CARRUSEL REELS Y FOTOS */
        .tt-media-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-mini-media-switch {
          display: inline-flex;
          gap: 4px;
          padding: 4px;
          border-radius: 12px;
          background: rgba(14, 3, 28, 0.68);
          border: 1px solid rgba(255, 255, 255, 0.14);
        }
        .tt-coach-modal-stack.is-light .tt-mini-media-switch {
          background: #E8E1F4;
          border-color: rgba(30, 7, 52, 0.15);
        }
        .tt-mini-media-switch button {
          padding: 5px 10px;
          border-radius: 8px;
          font-size: 0.68rem;
          font-weight: 800;
          color: rgba(250, 249, 245, 0.76);
        }
        .tt-coach-modal-stack.is-light .tt-mini-media-switch button { color: #3A2057; }
        .tt-mini-media-switch button.is-on {
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          color: #0D0219;
          font-weight: 900;
          box-shadow: 0 2px 0 #007540;
        }
        .tt-coach-modal-stack.is-light .tt-mini-media-switch button.is-on {
          background: #1E0734;
          color: #00E582;
          box-shadow: 0 2px 0 #0D0218;
        }

        .tt-reels-rail, .tt-coach-photos-rail {
          display: flex;
          gap: 10px;
          overflow-x: auto;
          padding-bottom: 6px;
          scrollbar-width: none;
        }
        .tt-reels-rail::-webkit-scrollbar, .tt-coach-photos-rail::-webkit-scrollbar {
          display: none;
        }
        .tt-reel-card {
          position: relative;
          flex-shrink: 0;
          width: 152px;
          height: 202px;
          border-radius: 18px;
          overflow: hidden;
          background: #140324;
          border: 1.5px solid rgba(255, 255, 255, 0.18);
          box-shadow: 0 4px 0 #0D0219, 0 10px 18px rgba(0, 0, 0, 0.3);
          padding: 10px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          text-align: left;
          color: #FAF9F5;
          cursor: pointer;
          transition: transform 120ms ease;
        }
        .tt-reel-card:active { transform: translateY(2px) scale(0.98); }
        .tt-reel-poster { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .tt-reel-scrim {
          position: absolute;
          inset: 0;
          background: linear-gradient(
            180deg,
            rgba(16, 4, 30, 0.46) 0%,
            rgba(16, 4, 30, 0.16) 45%,
            rgba(14, 2, 26, 0.94) 100%
          );
        }
        .tt-reel-tag {
          position: relative;
          z-index: 2;
          align-self: flex-start;
          padding: 3px 7px;
          border-radius: 7px;
          font-size: 0.56rem;
          font-weight: 900;
          letter-spacing: 0.04em;
        }
        .tt-reel-tag.is-free { background: #00DC7D; color: #0D0219; }
        .tt-reel-tag.is-lock { background: #F0CF7B; color: #1A1102; }
        .tt-reel-play-btn {
          position: relative;
          z-index: 2;
          align-self: center;
          width: 44px;
          height: 44px;
          border-radius: 50%;
          background: rgba(16, 4, 30, 0.72);
          border: 1.5px solid rgba(255, 255, 255, 0.55);
          backdrop-filter: blur(8px);
          color: #FAF9F5;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .tt-reel-foot { position: relative; z-index: 2; }
        .tt-reel-foot strong { display: block; font-size: 0.74rem; line-height: 1.22; }
        .tt-reel-foot small { display: block; font-size: 0.64rem; opacity: 0.78; margin-top: 2px; }

        .tt-coach-photo-tile {
          margin: 0;
          flex-shrink: 0;
          width: 210px;
          border-radius: 16px;
          overflow: hidden;
          background: linear-gradient(180deg, #2E1150 0%, #1E0838 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.14);
          box-shadow: 0 4px 0 #10021E;
        }
        .tt-coach-modal-stack.is-light .tt-coach-photo-tile {
          background: #FFFFFF;
          border-color: rgba(30, 7, 52, 0.16);
          box-shadow: 0 4px 0 #D2C8E6;
        }
        .tt-coach-photo-img { width: 100%; height: 132px; object-fit: cover; display: block; }
        .tt-coach-photo-tile figcaption {
          padding: 8px 10px;
          font-size: 0.7rem;
          font-weight: 700;
          opacity: 0.82;
        }

        /* PAQUETES Y HORARIOS 3D SELECCIONABLES */
        .tt-packs-stack { display: flex; flex-direction: column; gap: 10px; }
        .tt-pack-3d-card {
          width: 100%;
          padding: 14px;
          border-radius: 18px;
          background: linear-gradient(180deg, #321357 0%, #20093B 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.16);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.18),
            0 4px 0 #10021E;
          color: #FAF9F5;
          text-align: left;
          display: flex;
          flex-direction: column;
          gap: 5px;
          cursor: pointer;
          transition: transform 115ms ease, box-shadow 115ms ease, border-color 160ms ease;
        }
        .tt-pack-3d-card:active {
          transform: translateY(3px);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1px 0 #10021E;
        }
        .tt-pack-3d-card.is-picked {
          border-color: #00E582;
          background: linear-gradient(160deg, rgba(0, 220, 125, 0.2) 0%, #250B44 65%, #1A0632 100%);
          box-shadow:
            inset 0 1px 0 rgba(164, 255, 214, 0.35),
            0 4px 0 #007540,
            0 10px 22px rgba(0, 220, 125, 0.22);
        }
        .tt-coach-modal-stack.is-light .tt-pack-3d-card {
          background: linear-gradient(180deg, #FFFFFF 0%, #F3EFFA 100%);
          border-color: rgba(30, 7, 52, 0.18);
          color: #1E0734;
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #CDC3E2;
        }
        .tt-coach-modal-stack.is-light .tt-pack-3d-card.is-picked {
          border-color: #009B56;
          background: linear-gradient(160deg, #E8FBF1 0%, #FFFFFF 70%);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #007A44,
            0 8px 18px rgba(0, 155, 86, 0.18);
        }

        .tt-pk-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 8px;
        }
        .tt-pk-badges { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
        .tt-pk-type {
          font-size: 0.62rem;
          font-weight: 900;
          letter-spacing: 0.06em;
          color: #00E582;
        }
        .tt-coach-modal-stack.is-light .tt-pk-type { color: #007A44; }
        .tt-pk-tag {
          padding: 2px 7px;
          border-radius: 6px;
          background: rgba(229, 193, 108, 0.2);
          border: 1px solid rgba(229, 193, 108, 0.45);
          color: #F4DA92;
          font-size: 0.58rem;
          font-weight: 900;
        }
        .tt-coach-modal-stack.is-light .tt-pk-tag {
          background: #FBF1D4;
          border-color: rgba(154, 107, 22, 0.35);
          color: #7C540B;
        }
        .tt-pk-price-col { text-align: right; flex-shrink: 0; }
        .tt-pk-price-col strong {
          display: block;
          font-family: var(--tt-font-display);
          font-size: 1.24rem;
          line-height: 1;
        }
        .tt-pk-price-col span {
          display: block;
          font-size: 0.67rem;
          font-weight: 900;
          color: #F4DA92;
        }
        .tt-coach-modal-stack.is-light .tt-pk-price-col span { color: #805408; }
        .tt-pk-title { margin: 2px 0 0; font-size: 0.91rem; font-weight: 900; }
        .tt-pk-desc { margin: 0; font-size: 0.74rem; line-height: 1.38; opacity: 0.78; }
        .tt-pk-spots-row {
          margin-top: 4px;
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.69rem;
          font-weight: 800;
          opacity: 0.82;
        }
        .tt-pk-spots-track {
          flex: 1;
          height: 6px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.14);
          overflow: hidden;
        }
        .tt-coach-modal-stack.is-light .tt-pk-spots-track { background: #E4DCF2; }
        .tt-pk-spots-track > div { height: 100%; border-radius: 999px; background: #00DC7D; }

        .tt-slots-panel { display: flex; flex-direction: column; gap: 9px; }
        .tt-slots-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 9px;
        }
        @media (min-width: 520px) {
          .tt-slots-grid { grid-template-columns: repeat(3, 1fr); }
        }
        .tt-slot-3d-tile {
          padding: 12px 9px;
          border-radius: 15px;
          background: linear-gradient(180deg, #321357 0%, #20093B 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.16);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 4px 0 #10021E;
          color: #FAF9F5;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
          text-align: center;
          cursor: pointer;
          transition: transform 110ms ease, box-shadow 110ms ease;
        }
        .tt-slot-3d-tile:active {
          transform: translateY(3px);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 1px 0 #10021E;
        }
        .tt-slot-3d-tile small { font-size: 0.67rem; font-weight: 800; opacity: 0.76; }
        .tt-slot-3d-tile strong { font-family: var(--tt-font-display); font-size: 1.08rem; }
        .tt-slot-3d-tile span { font-size: 0.63rem; font-weight: 900; color: #00E582; }
        .tt-slot-3d-tile.is-picked {
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          border-color: rgba(170, 255, 218, 0.78);
          color: #0D0219;
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.65),
            0 4px 0 #007540,
            0 8px 18px rgba(0, 220, 125, 0.3);
        }
        .tt-slot-3d-tile.is-picked small,
        .tt-slot-3d-tile.is-picked span { color: #0D0219; opacity: 0.85; }

        .tt-coach-modal-stack.is-light .tt-slot-3d-tile {
          background: linear-gradient(180deg, #FFFFFF 0%, #F1ECF9 100%);
          border-color: rgba(30, 7, 52, 0.18);
          color: #1E0734;
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #C9BEDE;
        }
        .tt-coach-modal-stack.is-light .tt-slot-3d-tile span { color: #007A44; }
        .tt-coach-modal-stack.is-light .tt-slot-3d-tile.is-picked {
          background: linear-gradient(180deg, #35115C 0%, #1E0734 100%);
          border-color: #1E0734;
          color: #FAF9F5;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 4px 0 #0D0218;
        }
        .tt-coach-modal-stack.is-light .tt-slot-3d-tile.is-picked small { color: rgba(250, 249, 245, 0.8); }
        .tt-coach-modal-stack.is-light .tt-slot-3d-tile.is-picked span { color: #00E582; }

        /* DOCK DE RESERVA FINAL COACH */
        .tt-coach-reserve-dock {
          padding: 13px 14px;
          border-radius: 18px;
          background: linear-gradient(145deg, #250A42 0%, #150328 100%);
          color: #FAF9F5;
          border: 1.5px solid rgba(0, 220, 125, 0.5);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.18),
            0 5px 0 #0D0219,
            0 12px 26px rgba(8, 1, 18, 0.36);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }
        .tt-crd-summary small {
          display: block;
          font-size: 0.62rem;
          letter-spacing: 0.06em;
          color: #7CF5C0;
          font-weight: 800;
        }
        .tt-crd-summary strong {
          font-family: var(--tt-font-display);
          font-size: 1.48rem;
          line-height: 1;
          color: #FAF9F5;
        }
        .tt-crd-summary strong span {
          font-family: var(--tt-font-sans);
          font-size: 0.68rem;
          font-weight: 800;
          color: #F4DA92;
          margin-left: 5px;
        }


        /* ==================================================================
6. EXTENSIONES ESCAPARATE PRO (FILTROS, VITRINA, FRESCURA Y TIPS)
           ================================================================== */
        .tt-sd-3d-dock.is-four {
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 6px;
        }
        .tt-sd-3d-dock.is-four .tt-sd-3d-tab.is-compact {
          font-size: 0.69rem;
          padding: 0 4px;
        }

        .tt-fresh-badge {
          display: inline-flex;
          align-items: center;
          padding: 4px 9px;
          border-radius: 999px;
          background: rgba(16, 4, 30, 0.78);
          border: 1px solid rgba(255, 255, 255, 0.24);
          backdrop-filter: blur(10px);
          -webkit-backdrop-filter: blur(10px);
          color: rgba(250, 249, 245, 0.9);
          font-size: 0.62rem;
          font-weight: 800;
          white-space: nowrap;
        }
        .tt-fresh-badge.is-today {
          background: rgba(0, 220, 125, 0.22);
          border-color: rgba(0, 220, 125, 0.68);
          color: #86F7C3;
        }

        .tt-cc-free-strip {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 8px 11px;
          border-radius: 13px;
          background: rgba(0, 220, 125, 0.13);
          border: 1px solid rgba(0, 220, 125, 0.38);
          font-size: 0.72rem;
          color: var(--tt-text);
        }
        .tt-sedes-view.is-light .tt-cc-free-strip,
        .tt-club-modal-stack.is-light .tt-cc-free-strip {
          background: #EBFCF3;
          border-color: rgba(0, 138, 78, 0.34);
          color: #1E0734;
        }
        .tt-cc-free-strip.is-inside {
          padding: 10px 12px;
          border-radius: 15px;
        }
        .tt-free-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #00DC7D;
          box-shadow: 0 0 8px rgba(0, 220, 125, 0.85);
          flex-shrink: 0;
          animation: ttLivePulse 1.7s infinite;
        }

        /* FILTROS INTERACTIVOS DE COACHES */
        .tt-coaches-wrap {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .tt-co-filter-panel {
          padding: 13px;
          border-radius: 20px;
          background: linear-gradient(180deg, rgba(44, 17, 74, 0.94) 0%, rgba(25, 7, 45, 0.98) 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.15);
          box-shadow:
            inset 0 1px 0 rgba(255, 255, 255, 0.16),
            0 4px 0 #0F021C,
            0 10px 22px rgba(0, 0, 0, 0.24);
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .tt-sedes-view.is-light .tt-co-filter-panel {
          background: linear-gradient(180deg, #FFFFFF 0%, #F5F1FC 100%);
          border-color: rgba(30, 7, 52, 0.17);
          box-shadow:
            inset 0 1px 0 #FFFFFF,
            0 4px 0 #D2C8E6,
            0 8px 18px rgba(30, 7, 52, 0.08);
        }
        .tt-co-search-row {
          display: flex;
          align-items: center;
          gap: 7px;
          flex-wrap: wrap;
        }
        .tt-co-search-box {
          flex: 1;
          min-width: 180px;
          display: flex;
          align-items: center;
          gap: 8px;
          min-height: 41px;
          padding: 0 12px;
          border-radius: 13px;
          background: rgba(13, 2, 25, 0.65);
          border: 1.5px solid rgba(255, 255, 255, 0.14);
        }
        .tt-sedes-view.is-light .tt-co-search-box {
          background: #FFFFFF;
          border-color: rgba(30, 7, 52, 0.2);
        }
        .tt-co-search-box input {
          width: 100%;
          border: none;
          background: transparent;
          color: var(--tt-text);
          font-size: 16px;
          outline: none;
        }
        .tt-co-clear-x {
          width: 22px;
          height: 22px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.14);
          color: var(--tt-text-muted);
          font-size: 0.68rem;
          flex-shrink: 0;
        }
        .tt-co-quick-toggle {
          min-height: 41px;
          padding: 0 12px;
          border-radius: 13px;
          background: linear-gradient(180deg, #321357 0%, #20093B 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.16);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 3px 0 #10021E;
          color: rgba(250, 249, 245, 0.88);
          font-size: 0.72rem;
          font-weight: 800;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
          cursor: pointer;
          transition: transform 110ms ease, box-shadow 110ms ease;
        }
        .tt-co-quick-toggle:active {
          transform: translateY(2px);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 1px 0 #10021E;
        }
        .tt-sedes-view.is-light .tt-co-quick-toggle {
          background: linear-gradient(180deg, #FFFFFF 0%, #F1ECF9 100%);
          border-color: rgba(30, 7, 52, 0.18);
          color: #2B1147;
          box-shadow: inset 0 1px 0 #FFFFFF, 0 3px 0 #C8BDDF;
        }
        .tt-co-quick-toggle i {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #00DC7D;
          display: inline-block;
        }
        .tt-co-quick-toggle.is-on {
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          border-color: rgba(168, 255, 218, 0.8);
          color: #0D0219;
          font-weight: 900;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.65), 0 3px 0 #007540;
        }
        .tt-co-quick-toggle.is-on i {
          background: #0D0219;
        }
        .tt-sedes-view.is-light .tt-co-quick-toggle.is-on {
          background: linear-gradient(180deg, #35115C 0%, #1E0734 100%);
          border-color: #1E0734;
          color: #00E582;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 3px 0 #0D0218;
        }
        .tt-sedes-view.is-light .tt-co-quick-toggle.is-on i {
          background: #00E582;
        }

        .tt-co-filter-group {
          display: flex;
          align-items: center;
          gap: 7px;
        }
        .tt-co-filter-lbl {
          font-size: 0.58rem;
          font-weight: 900;
          letter-spacing: 0.08em;
          color: var(--tt-text-muted);
          flex-shrink: 0;
          min-width: 38px;
        }
        .tt-co-pills-rail {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          padding-bottom: 3px;
          scrollbar-width: none;
          flex: 1;
        }
        .tt-co-pills-rail::-webkit-scrollbar {
          display: none;
        }
        .tt-co-filter-pill {
          flex-shrink: 0;
          min-height: 32px;
          padding: 0 12px;
          border-radius: 999px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
          color: var(--tt-text-muted);
          font-size: 0.7rem;
          font-weight: 800;
          white-space: nowrap;
          cursor: pointer;
          transition: transform 110ms ease, background 150ms ease, color 150ms ease;
        }
        .tt-co-filter-pill:active {
          transform: scale(0.96);
        }
        .tt-co-filter-pill.is-on {
          background: linear-gradient(180deg, #22F397 0%, #00B866 100%);
          border-color: rgba(168, 255, 218, 0.78);
          color: #0D0219;
          font-weight: 900;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6), 0 3px 8px rgba(0, 220, 125, 0.25);
        }
        .tt-sedes-view.is-light .tt-co-filter-pill.is-on,
        .tt-club-modal-stack.is-light .tt-co-filter-pill.is-on {
          background: linear-gradient(180deg, #35115C 0%, #1E0734 100%);
          border-color: #1E0734;
          color: #00E582;
        }
        .tt-co-filter-pill.is-age.is-on {
          background: linear-gradient(180deg, #FAE9B6 0%, #D4A33D 100%);
          border-color: rgba(255, 245, 214, 0.8);
          color: #1A1002;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7), 0 3px 8px rgba(229, 193, 108, 0.28);
        }

        /* IDENTIDAD SEPARADA COACH (AVATAR SOBRE PORTADA) */
        .tt-co-top-right-group {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          flex-wrap: wrap;
          justify-content: flex-end;
        }
        .tt-co-bottom-with-avatar {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: flex-end;
          gap: 10px;
        }
        .tt-co-avatar-ring {
          width: 54px;
          height: 54px;
          border-radius: 50%;
          overflow: hidden;
          border: 2.5px solid var(--coach-accent, #00DC7D);
          background: #140324;
          flex-shrink: 0;
          box-shadow: 0 6px 16px rgba(0, 0, 0, 0.48);
        }
        .tt-co-avatar-ring.is-lg {
          width: 62px;
          height: 62px;
        }
        .tt-chm-top-identity {
          display: flex;
          align-items: center;
          gap: 11px;
        }
        .tt-chm-fresh-tag {
          display: block;
          margin-top: 4px;
          font-size: 0.68rem;
          font-weight: 800;
          color: #86F7C3;
        }
        .tt-co-tag.is-level {
          background: rgba(0, 220, 125, 0.14);
          border-color: rgba(0, 220, 125, 0.36);
          color: var(--tt-emerald-text);
        }
        .tt-co-tag.is-age {
          background: rgba(229, 193, 108, 0.16);
          border-color: rgba(229, 193, 108, 0.42);
          color: #F4DA92;
        }
        .tt-sedes-view.is-light .tt-co-tag.is-age {
          background: #FBF1D4;
          border-color: rgba(154, 107, 22, 0.35);
          color: #805408;
        }

        /* VITRINA DEL CLUB (PRODUCTOS Y SERVICIOS CON FOTOS) */
        .tt-vitrina-grid {
          display: grid;
          grid-template-columns: 1fr;
          gap: 10px;
        }
        @media (min-width: 540px) {
          .tt-vitrina-grid { grid-template-columns: 1fr 1fr; }
        }
        .tt-vitrina-card {
          border-radius: 17px;
          overflow: hidden;
          background: linear-gradient(180deg, #2E1150 0%, #1E0838 100%);
          border: 1.5px solid rgba(255, 255, 255, 0.15);
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 4px 0 #10021E;
          display: flex;
          flex-direction: column;
        }
        .tt-vitrina-card.is-out {
          opacity: 0.56;
        }
        .tt-club-modal-stack.is-light .tt-vitrina-card {
          background: linear-gradient(180deg, #FFFFFF 0%, #F4F0FA 100%);
          border-color: rgba(30, 7, 52, 0.16);
          box-shadow: inset 0 1px 0 #FFFFFF, 0 4px 0 #D2C8E6;
        }
        .tt-vitrina-photo {
          width: 100%;
          height: 120px;
          overflow: hidden;
          background: #140324;
        }
        .tt-vitrina-body {
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 5px;
          flex: 1;
        }
        .tt-vitrina-cat-pill {
          font-size: 0.58rem;
          font-weight: 900;
          letter-spacing: 0.06em;
          color: #00E582;
          text-transform: uppercase;
        }
        .tt-club-modal-stack.is-light .tt-vitrina-cat-pill {
          color: #007A44;
        }
        .tt-vitrina-out-tag {
          padding: 2px 6px;
          border-radius: 6px;
          background: rgba(239, 68, 68, 0.22);
          border: 1px solid rgba(248, 113, 113, 0.45);
          color: #FCA5A5;
          font-size: 0.56rem;
          font-weight: 900;
        }
        .tt-vitrina-title {
          font-size: 0.88rem;
          font-weight: 900;
          color: #FAF9F5;
        }
        .tt-club-modal-stack.is-light .tt-vitrina-title {
          color: #1E0734;
        }
        .tt-vitrina-desc {
          font-size: 0.72rem;
          opacity: 0.78;
          line-height: 1.35;
        }
        .tt-vitrina-foot {
          margin-top: auto;
          padding-top: 8px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          border-top: 1px solid var(--tt-border);
        }
        .tt-vitrina-prices strong {
          display: block;
          font-family: var(--tt-font-display);
          font-size: 1.15rem;
          line-height: 1;
        }
        .tt-vitrina-prices span {
          display: block;
          font-size: 0.65rem;
          font-weight: 900;
          color: #F4DA92;
        }
        .tt-club-modal-stack.is-light .tt-vitrina-prices span {
          color: #805408;
        }
        .tt-vitrina-wa-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 6px 11px;
          border-radius: 10px;
          background: linear-gradient(180deg, rgba(0, 220, 125, 0.22) 0%, rgba(0, 220, 125, 0.12) 100%);
          border: 1px solid rgba(0, 220, 125, 0.48);
          color: var(--tt-emerald-text);
          font-size: 0.71rem;
          font-weight: 900;
          text-decoration: none;
          box-shadow: 0 2px 0 rgba(0, 117, 64, 0.35);
          transition: transform 110ms ease;
        }
        .tt-vitrina-wa-btn:active {
          transform: translateY(2px);
        }

        /* TIPS ESCRITOS, FOTOS EN PACKS Y METADATOS DE HORARIOS */
        .tt-text-tips-stack {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .tt-text-tip-card {
          padding: 12px 13px;
          border-radius: 15px;
          background: var(--tt-surface-2);
          border: 1px solid var(--tt-border);
          border-left: 3.5px solid #00DC7D;
        }
        .tt-text-tip-card strong {
          display: block;
          font-size: 0.83rem;
          font-weight: 900;
        }
        .tt-text-tip-card p {
          margin: 4px 0 0;
          font-size: 0.75rem;
          color: var(--tt-text-muted);
          line-height: 1.42;
        }
        .tt-pk-photo-banner {
          width: 100%;
          height: 114px;
          border-radius: 12px;
          overflow: hidden;
          margin-bottom: 4px;
          background: #140324;
        }
        .tt-pk-meta-chips {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
          margin-top: 2px;
        }
        .tt-pk-meta-chips span {
          padding: 2px 8px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.1);
          border: 1px solid rgba(255, 255, 255, 0.14);
          font-size: 0.62rem;
          font-weight: 800;
        }
        .tt-coach-modal-stack.is-light .tt-pk-meta-chips span {
          background: #F1ECF9;
          border-color: rgba(30, 7, 52, 0.14);
          color: #361C54;
        }
        .tt-slots-head-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .tt-slots-fresh-mini {
          font-size: 0.67rem;
          font-weight: 800;
          color: var(--tt-emerald-text);
        }
        .tt-slot-3d-tile.is-full {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .tt-slot-meta-tag {
          font-style: normal;
          font-size: 0.59rem;
          font-weight: 700;
          opacity: 0.8;
        }
        .tt-slot-3d-tile.is-picked em {
          color: #0D0219;
          opacity: 0.88;
        }
        .tt-coach-modal-stack.is-light .tt-slot-3d-tile.is-picked em {
          color: rgba(250, 249, 245, 0.82);
        }

        html[data-tier='lite'] .tt-gt-sheen { display: none !important; }
      `}</style>
    </section>
  );
}
