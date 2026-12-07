import { ASSETS } from '../AppIcons';
import {
  createEmptyTournamentScore,
  generateOfficialCategoryDraw,
  generateRoundRobinSchedule,
} from '../../utils/tournamentEngine';

/* ==========================================================================
   TOTAL TENIS · SIMULADOR DEMO DE TORNEOS (100 % LOCAL · 0 ESCRITURAS NUBE)
   Pensado para presentaciones en vivo a clubes, profesores y jugadores:
   - Escenario 1: Torneo 15/16 (a falta de 1 jugador para llenar y sortear)
   - Escenario 2: Round Robin Base 4 con 15 jugadores (4+4+4+3) + desempate ITF
   - Escenario 3: Cuadro de 32 en Vivo con partido EN CANCHA (Modo Árbitro)
   ========================================================================== */

const DEMO_NAMES_POOL = [
  'Mateo Quispe',
  'Sebastián Huamán',
  'Diego Paredes',
  'Rodrigo Campos',
  'Renato Salazar',
  'Andrés Cáceres',
  'Joaquín Mendoza',
  'Luciano Torres',
  'Gabriel Rojas',
  'Nicolás Vargas',
  'Thiago Castillo',
  'Emilio Navarro',
  'Bruno Espinoza',
  'Alonso Chávez',
  'Matías Flores',
  'Santiago Morales',
  'Valeria Soto',
  'Camila Herrera',
  'Sofía Delgado',
  'Lucía Peñaloza',
  'Martín Ramos',
  'Adrián Lozano',
  'Fabián Gutarra',
  'Leonardo Aquino',
  'Cristian Verástegui',
  'Esteban Lazo',
  'Ignacio Poma',
  'Mauricio Yauri',
  'Rafael Cárdenas',
  'Patricio León',
  'Gonzalo Tapia',
  'Javier Oré',
];

export const DEMO_SCENARIO_CATALOG = [
  {
    id: 'DEMO_READY_15_OF_16',
    badge: '15 / 16 CUPOS',
    title: 'Listo para Sorteo (falta 1 jugador)',
    desc: '15 inscritos listos. Agrega al #16 frente a tu cliente y lanza la Ceremonia de Sorteo Animada en vivo.',
    defaultSection: 'participantes',
  },
  {
    id: 'DEMO_GROUPS_15',
    badge: 'GRUPOS 4+4+4+3',
    title: 'Round Robin Base 4 (15 jugadores)',
    desc: '4 grupos equilibrados (4+4+4+3), calendario por Fechas, tabla con desempates ITF (H2H/Sets/Games) y pase a Cuartos.',
    defaultSection: 'cuadro',
  },
  {
    id: 'DEMO_DRAW_32_LIVE',
    badge: 'CUADRO DE 32',
    title: 'Cuadro de 32 + Partido En Vivo',
    desc: '32avos hasta Final con barra de salto rápido y partido EN VIVO listo para mostrar el Modo Árbitro punto a punto.',
    defaultSection: 'cuadro',
  },
];

function buildDemoRoster(count = 15, realPlayers = []) {
  const usableReal = (realPlayers || [])
    .filter((p) => p && p.id && !p.isTutorOnly && !p.isPaused)
    .slice(0, Math.min(6, count));

  const ids = [];
  const snapshots = {};
  const usedNames = new Set();

  usableReal.forEach((p) => {
    ids.push(p.id);
    snapshots[p.id] = {
      name: p.name,
      avatar: p.avatar || '',
      points: Number(p.points) || 1800,
    };
    usedNames.add(String(p.name || '').trim().toLowerCase());
  });

  let poolIdx = 0;
  while (ids.length < count && poolIdx < DEMO_NAMES_POOL.length) {
    const nm = DEMO_NAMES_POOL[poolIdx++];
    if (usedNames.has(nm.toLowerCase())) continue;
    const gid = `guest-demo-${ids.length + 1}`;
    ids.push(gid);
    snapshots[gid] = {
      name: nm,
      avatar: '',
      points: 0,
      isGuest: true,
    };
    usedNames.add(nm.toLowerCase());
  }

  return { ids, snapshots };
}

export function buildDemoTournamentScenario(
  scenarioId = 'DEMO_READY_15_OF_16',
  realPlayers = [],
  currentUser = null
) {
  const creatorId = currentUser?.id || 'demo-coach';
  const creatorName = currentUser?.name || 'Profesor Demo';
  const nowIso = new Date().toISOString();

  /* ------------------------------------------------------------------------
     ESCENARIO 1: 15/16 INSCRITOS (A FALTA DE 1 JUGADOR PARA SORTEAR EN VIVO)
     ------------------------------------------------------------------------ */
  if (scenarioId === 'DEMO_READY_15_OF_16') {
    const { ids, snapshots } = buildDemoRoster(15, realPlayers);
    return {
      id: 'demo-sim-15-16',
      name: 'DEMO · Copa Academia Huancayo (15/16)',
      shortName: 'DEMO Copa 15/16',
      clubId: 'custom',
      clubName: 'Country Club Los Huancas · Demo',
      surface: 'Arcilla',
      status: 'OPEN',
      dateLabel: 'SIMULACIÓN EN VIVO',
      categoryLabel: 'Cuadro de 16',
      drawSize: 16,
      minPlayersForDraw: 3,
      entryFee: 0,
      includesBalls: true,
      hasConsolation: true,
      includesItems: [
        'Simulación interactiva · 0 cambios en tu base de datos real',
        'Añade al jugador #16 y lanza la Ceremonia de Sorteo Animada',
      ],
      banner: ASSETS.torneoApertura,
      bannerUrl: ASSETS.torneoApertura,
      prizes: { trophy: 'Copa Demo · Story 9:16 de Campeón' },
      participantsIds: ids,
      pendingPaymentIds: [],
      bracketResults: {
        _pro: {
          visibility: 'PRIVATE',
          isDemo: true,
          demoScenarioId: scenarioId,
          allowGuests: true,
          discipline: 'SINGLES',
          accessCode: 'TT-DEMO',
          creatorId,
          creatorName,
          directorId: creatorId,
          directorName: creatorName,
          organizerName: `Simulación · ${creatorName}`,
          modality: 'FLEXIBLE',
          matchFormat: 'SET_6',
          rulesText:
            'Escenario Demo listo a falta de 1 participante (15/16). Agrega el #16 (invitado o registrado), elige Llaves o Grupos Base 4 y pulsa Sortear Cuadro.',
          createdAt: nowIso,
          drawLocked: false,
          playerSnapshots: snapshots,
          categories: [
            {
              id: 'cat-demo-main',
              label: 'Cuadro Principal (15/16)',
              drawSize: 16,
              entryFee: 0,
              matchFormat: 'SET_6',
              stageMode: 'KNOCKOUT',
              groups: [],
              drawLocked: false,
              participantsIds: ids,
              pendingPaymentIds: [],
              roundDeadlines: {},
            },
          ],
          matches: {},
          gallery: [],
        },
      },
    };
  }

  /* ------------------------------------------------------------------------
     ESCENARIO 2: ROUND ROBIN BASE 4 CON 15 JUGADORES (4+4+4+3) + DESEMPATE ITF
     ------------------------------------------------------------------------ */
  if (scenarioId === 'DEMO_GROUPS_15') {
    const { ids, snapshots } = buildDemoRoster(15, realPlayers);
    const playersMap = {};
    (realPlayers || []).forEach((p) => {
      playersMap[p.id] = p;
    });
    const draw = generateOfficialCategoryDraw(
      ids,
      playersMap,
      16,
      'PURE_RANDOM',
      'GROUP_STAGE',
      [],
      'G4-15-QF'
    );

    const sampleGroupScores = [
      { winnerSide: 'A', score: '6-3' },
      { winnerSide: 'B', score: '4-6' },
      { winnerSide: 'A', score: '7-5' },
      { winnerSide: 'A', score: '6-4' },
      { winnerSide: 'B', score: '6-7(5)' },
      { winnerSide: 'A', score: '6-2' },
    ];
    const matches = {};
    draw.groups.forEach((grp, gIdx) => {
      const sched = generateRoundRobinSchedule(grp.playerIds);
      let mNum = 0;
      const totalInGroup = sched.reduce((acc, rd) => acc + rd.matches.length, 0);
      sched.forEach((rd) => {
        rd.matches.forEach(({ a, b }) => {
          mNum += 1;
          // Dejar el último partido del Grupo D pendiente para demostrar cómo al cerrarlo se llenan Cuartos
          if (gIdx === draw.groups.length - 1 && mNum === totalInGroup) {
            matches[`cat-demo-rr__${grp.id}-M${mNum}`] = {
              status: 'IN_PLAY',
              court: 'Cancha 1',
              liveScore: {
                ...createEmptyTournamentScore('SET_6', 'A'),
                sets: [{ a: 5, b: 4 }],
                ptA: 2,
                ptB: 1,
              },
              _pAId: a,
              _pBId: b,
              updatedAt: nowIso,
            };
            return;
          }
          const pick = sampleGroupScores[(gIdx + mNum) % sampleGroupScores.length];
          matches[`cat-demo-rr__${grp.id}-M${mNum}`] = {
            status: 'FINISHED',
            winnerSide: pick.winnerSide,
            score: pick.score,
            court: `Cancha ${(mNum % 3) + 1}`,
            _pAId: a,
            _pBId: b,
            updatedAt: nowIso,
          };
        });
      });
    });

    return {
      id: 'demo-sim-groups-15',
      name: 'DEMO · Grupos Base 4 (15 Jugadores · 4+4+4+3)',
      shortName: 'DEMO Grupos 15',
      clubId: 'custom',
      clubName: 'Academia Cutipa · Demo',
      surface: 'Arcilla',
      status: 'IN_PLAY',
      dateLabel: 'SIMULACIÓN GRUPOS',
      categoryLabel: '4 Grupos (4+4+4+3) → Cuartos',
      drawSize: 16,
      minPlayersForDraw: 3,
      entryFee: 0,
      includesBalls: true,
      hasConsolation: true,
      includesItems: [
        'Round Robin inteligente Base 4 para 15 jugadores (4+4+4+3)',
        'Cierra el último partido del Grupo D para ver poblarse Cuartos de Final automáticamente',
      ],
      banner: ASSETS.torneoAltura,
      bannerUrl: ASSETS.torneoAltura,
      prizes: { trophy: 'Copa de Oro + Copa de Plata Demo' },
      participantsIds: ids,
      pendingPaymentIds: [],
      bracketResults: {
        _pro: {
          visibility: 'PRIVATE',
          isDemo: true,
          demoScenarioId: scenarioId,
          allowGuests: true,
          discipline: 'SINGLES',
          accessCode: 'TT-GRP4',
          creatorId,
          creatorName,
          directorId: creatorId,
          directorName: creatorName,
          organizerName: `Simulación · ${creatorName}`,
          modality: 'PRESENCIAL',
          matchFormat: 'SET_6',
          rulesText:
            'Demostración de Grupos Base 4 (15 alumnos = 4+4+4+3). Incluye calendario por Fechas, tabla con desempates ITF (H2H → Sets → Games) y pase cruzado a Cuartos.',
          createdAt: nowIso,
          drawLocked: true,
          playerSnapshots: snapshots,
          categories: [
            {
              id: 'cat-demo-rr',
              label: 'Grupos Base 4 (15)',
              drawSize: 16,
              entryFee: 0,
              matchFormat: 'SET_6',
              stageMode: 'GROUP_STAGE',
              groups: draw.groups,
              groupProposalId: draw.groupProposalId,
              playoffMode: draw.playoffMode,
              drawLocked: true,
              drawMethod: 'PURE_RANDOM',
              drawSeededAt: draw.seededAt,
              drawSlots: draw.slots,
              seedMap: draw.seedMap,
              participantsIds: ids,
              pendingPaymentIds: [],
              roundDeadlines: {},
            },
          ],
          matches,
          gallery: [],
        },
      },
    };
  }

  /* ------------------------------------------------------------------------
     ESCENARIO 3: CUADRO DE 32 EN VIVO + PARTIDO EN CANCHA (MODO ÁRBITRO)
     ------------------------------------------------------------------------ */
  const { ids, snapshots } = buildDemoRoster(32, realPlayers);
  const playersMap = {};
  (realPlayers || []).forEach((p) => {
    playersMap[p.id] = p;
  });
  const draw32 = generateOfficialCategoryDraw(
    ids,
    playersMap,
    32,
    'PURE_RANDOM',
    'KNOCKOUT',
    []
  );

  const matches32 = {
    'cat-demo-32__R32-1': {
      status: 'IN_PLAY',
      court: 'Cancha Central',
      liveScore: {
        ...createEmptyTournamentScore('BEST_3', 'A'),
        sets: [
          { a: 6, b: 4 },
          { a: 3, b: 3 },
        ],
        ptA: 2,
        ptB: 1,
      },
      _pAId: draw32.slots[0],
      _pBId: draw32.slots[1],
      updatedAt: nowIso,
    },
    'cat-demo-32__R32-2': {
      status: 'FINISHED',
      winnerSide: 'A',
      score: '6-3, 6-4',
      court: 'Cancha 2',
      _pAId: draw32.slots[2],
      _pBId: draw32.slots[3],
      updatedAt: nowIso,
    },
    'cat-demo-32__R32-3': {
      status: 'FINISHED',
      winnerSide: 'B',
      score: '4-6, 6-3, [10-7]',
      court: 'Cancha 3',
      _pAId: draw32.slots[4],
      _pBId: draw32.slots[5],
      updatedAt: nowIso,
    },
    'cat-demo-32__R32-4': {
      status: 'FINISHED',
      winnerSide: 'A',
      score: '7-6(5), 6-2',
      court: 'Cancha 4',
      _pAId: draw32.slots[6],
      _pBId: draw32.slots[7],
      updatedAt: nowIso,
    },
  };

  return {
    id: 'demo-sim-draw-32',
    name: 'DEMO · Grand Open 32 Jugadores (En Vivo)',
    shortName: 'DEMO Cuadro 32',
    clubId: 'custom',
    clubName: 'Circuito Huancayo · Demo 32',
    surface: 'Arcilla · LED',
    status: 'IN_PLAY',
    dateLabel: 'CUADRO 32 EN VIVO',
    categoryLabel: 'Llave de 32 + Consuelo',
    drawSize: 32,
    minPlayersForDraw: 4,
    entryFee: 0,
    includesBalls: true,
    hasConsolation: true,
    includesItems: [
      'Cuadro panorámico completo de 32 jugadores con salto rápido por rondas',
      'Abre R32-1 (EN VIVO) para probar el Modo Árbitro punto a punto',
    ],
    banner: ASSETS.torneoApertura,
    bannerUrl: ASSETS.torneoApertura,
    prizes: { trophy: 'Copa Grand Open 32 Demo' },
    participantsIds: ids,
    pendingPaymentIds: [],
    bracketResults: {
      _pro: {
        visibility: 'PRIVATE',
        isDemo: true,
        demoScenarioId: 'DEMO_DRAW_32_LIVE',
        allowGuests: true,
        discipline: 'SINGLES',
        accessCode: 'TT-32PRO',
        creatorId,
        creatorName,
        directorId: creatorId,
        directorName: creatorName,
        organizerName: `Simulación · ${creatorName}`,
        modality: 'PRESENCIAL',
        matchFormat: 'BEST_3',
        rulesText:
          'Cuadro completo de 32 jugadores con Copa de Plata (Consuelo) y partido R32-1 en vivo en Cancha Central.',
        createdAt: nowIso,
        drawLocked: true,
        playerSnapshots: snapshots,
        categories: [
          {
            id: 'cat-demo-32',
            label: 'Cuadro 32 (En Vivo)',
            drawSize: 32,
            entryFee: 0,
            matchFormat: 'BEST_3',
            stageMode: 'KNOCKOUT',
            groups: [],
            drawLocked: true,
            drawMethod: 'PURE_RANDOM',
            drawSeededAt: draw32.seededAt,
            drawSlots: draw32.slots,
            seedMap: draw32.seedMap,
            participantsIds: ids,
            pendingPaymentIds: [],
            roundDeadlines: {},
          },
        ],
        matches: matches32,
        gallery: [],
      },
    },
  };
}