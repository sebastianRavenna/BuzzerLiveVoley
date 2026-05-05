import type { MarcadorPartido } from '../../types';

interface BracketSlot {
  localNombre: string | null;
  visitanteNombre: string | null;
  localEscudo: string | null;
  visitanteEscudo: string | null;
  localId: string | null;
  visitanteId: string | null;
  puntosLocal: number;
  puntosVisitante: number;
  estado: string;
  decided: boolean;
  isBye: boolean;
}

interface BracketRound {
  nombre: string;
  slots: BracketSlot[];
}

function buildBracketData(partidos: MarcadorPartido[]): BracketRound[] {
  const copaPartidos = partidos.filter(p => p.fase_copa);
  if (copaPartidos.length === 0) return [];

  const porJornada = new Map<string, MarcadorPartido[]>();
  for (const p of copaPartidos) {
    const key = p.jornada || '0';
    if (!porJornada.has(key)) porJornada.set(key, []);
    porJornada.get(key)!.push(p);
  }

  const jornadasOrdenadas = [...porJornada.keys()].sort((a, b) => parseInt(a) - parseInt(b));
  const rounds: BracketRound[] = [];

  for (const jornada of jornadasOrdenadas) {
    const partidosRonda = porJornada.get(jornada)!;
    const nombreRonda = partidosRonda[0]?.fase_copa || `Ronda ${jornada}`;

    const porSerie = new Map<string, MarcadorPartido[]>();
    for (const p of partidosRonda) {
      const key = p.serie_id || p.partido_id;
      if (!porSerie.has(key)) porSerie.set(key, []);
      porSerie.get(key)!.push(p);
    }

    const seriesOrdenadas = [...porSerie.entries()].sort((a, b) => {
      const numA = a[1][0]?.numero_partido_copa || 0;
      const numB = b[1][0]?.numero_partido_copa || 0;
      return numA - numB;
    });

    const slots: BracketSlot[] = [];
    for (const [, seriePartidos] of seriesOrdenadas) {
      seriePartidos.sort((a, b) => (a.numero_partido_serie || 0) - (b.numero_partido_serie || 0));
      const esSerie = seriePartidos.length > 1;
      const primerPartido = seriePartidos[0];

      if (esSerie) {
        let winsLocal = 0;
        let winsVisitante = 0;
        for (const p of seriePartidos) {
          if (p.estado === 'FINALIZADO') {
            if (p.sets_local > p.sets_visitante) {
              if (p.local_id === primerPartido.local_id) winsLocal++;
              else winsVisitante++;
            } else if (p.sets_visitante > p.sets_local) {
              if (p.visitante_id === primerPartido.local_id) winsLocal++;
              else winsVisitante++;
            }
          }
        }
        const todosFinalizados = seriePartidos.every(p => p.estado === 'FINALIZADO' || p.estado === 'CANCELADO');
        slots.push({
          localNombre: primerPartido.local_nombre_corto || primerPartido.local_nombre || null,
          visitanteNombre: primerPartido.visitante_nombre_corto || primerPartido.visitante_nombre || null,
          localEscudo: primerPartido.local_escudo || null,
          visitanteEscudo: primerPartido.visitante_escudo || null,
          localId: primerPartido.local_id || null,
          visitanteId: primerPartido.visitante_id || null,
          puntosLocal: winsLocal,
          puntosVisitante: winsVisitante,
          estado: todosFinalizados ? 'FINALIZADO' : seriePartidos.some(p => p.estado === 'EN_CURSO') ? 'EN_CURSO' : 'PROGRAMADO',
          decided: todosFinalizados,
          isBye: false,
        });
      } else {
        const isBye = primerPartido.observaciones === 'Clasificación Directa' ||
          (!primerPartido.local_id && !!primerPartido.visitante_id) ||
          (!!primerPartido.local_id && !primerPartido.visitante_id);
        slots.push({
          localNombre: primerPartido.local_nombre_corto || primerPartido.local_nombre || null,
          visitanteNombre: primerPartido.visitante_nombre_corto || primerPartido.visitante_nombre || null,
          localEscudo: primerPartido.local_escudo || null,
          visitanteEscudo: primerPartido.visitante_escudo || null,
          localId: primerPartido.local_id || null,
          visitanteId: primerPartido.visitante_id || null,
          puntosLocal: primerPartido.sets_local,
          puntosVisitante: primerPartido.sets_visitante,
          estado: primerPartido.estado,
          decided: primerPartido.estado === 'FINALIZADO',
          isBye,
        });
      }
    }

    rounds.push({ nombre: nombreRonda, slots });
  }

  return rounds;
}

// ── Match card ──
function MatchCard({ slot, onTeamStats }: {
  slot: BracketSlot;
  onTeamStats?: (equipoId: string) => void;
}) {
  const localWins = slot.decided && slot.puntosLocal > slot.puntosVisitante;
  const visitanteWins = slot.decided && slot.puntosVisitante > slot.puntosLocal;
  const isLive = slot.estado === 'EN_CURSO';

  return (
    <div className={`rounded-lg border-2 shadow-sm w-[160px] overflow-hidden ${
      slot.isBye ? 'border-gray-100 opacity-70' :
      isLive ? 'border-green-500 shadow-green-100' :
      slot.decided ? 'border-gray-200' :
      'border-gray-100'
    }`}>
      <TeamRow nombre={slot.localNombre} escudo={slot.localEscudo} puntos={slot.isBye ? undefined : slot.puntosLocal}
        isWinner={localWins && !slot.isBye} isLoser={visitanteWins} isByeTeam={slot.isBye && !slot.localId}
        equipoId={slot.localId} onTeamStats={onTeamStats} />
      <div className="border-t border-gray-100" />
      <TeamRow nombre={slot.visitanteNombre} escudo={slot.visitanteEscudo} puntos={slot.isBye ? undefined : slot.puntosVisitante}
        isWinner={visitanteWins && !slot.isBye} isLoser={localWins} isByeTeam={slot.isBye && !slot.visitanteId}
        equipoId={slot.visitanteId} onTeamStats={onTeamStats} />
    </div>
  );
}

function TeamRow({ nombre, escudo, puntos, isWinner, isLoser, isByeTeam, equipoId, onTeamStats }: {
  nombre: string | null;
  escudo: string | null;
  puntos: number | undefined;
  isWinner: boolean;
  isLoser: boolean;
  isByeTeam: boolean;
  equipoId: string | null;
  onTeamStats?: (equipoId: string) => void;
}) {
  return (
    <div className={`flex items-center gap-1.5 px-2 py-1.5 ${isWinner ? 'bg-green-50' : 'bg-white'}`}>
      {escudo && <img src={escudo} alt="" className="w-4 h-4 object-contain flex-shrink-0" />}
      <span className={`flex-1 truncate ${
        isByeTeam ? 'text-gray-300 italic text-[10px]' :
        isWinner ? 'font-bold text-gray-900 text-sm' :
        isLoser ? 'line-through text-gray-400 text-xs' :
        nombre ? 'text-gray-700 text-xs' :
        'text-gray-300 italic text-xs'
      }`}>
        {isByeTeam ? 'Clasif. Directa' : nombre || 'Por definir'}
      </span>
      {puntos !== undefined && (
        <span className={`font-mono min-w-[16px] text-right ${
          isWinner ? 'font-bold text-green-700 text-sm' :
          isLoser ? 'text-gray-400 text-xs' :
          'text-gray-500 text-xs'
        }`}>
          {puntos}
        </span>
      )}
      {onTeamStats && equipoId && (
        <button
          onClick={(e) => { e.stopPropagation(); onTeamStats(equipoId); }}
          className="text-gray-400 hover:text-[var(--color-primario)] p-0.5 cursor-pointer flex-shrink-0"
          title="Ver estadisticas"
        >
          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
        </button>
      )}
    </div>
  );
}

// ── SVG connector lines between rounds ──
const MATCH_H = 58;
const BASE_GAP = 12;
const CONNECTOR_W = 24;

function getSlotCenterY(slotIdx: number, roundIdx: number): number {
  const gap = BASE_GAP * Math.pow(2, roundIdx);
  return slotIdx * (MATCH_H + gap) + MATCH_H / 2;
}

function getRoundHeight(slotsCount: number, roundIdx: number): number {
  const gap = BASE_GAP * Math.pow(2, roundIdx);
  return slotsCount * MATCH_H + (slotsCount - 1) * gap;
}

function ConnectorSVG({ fromSlots, fromRoundIdx, direction }: {
  fromSlots: number;
  fromRoundIdx: number;
  direction: 'right' | 'left';
}) {
  const height = getRoundHeight(fromSlots, fromRoundIdx);
  const nextSlots = Math.ceil(fromSlots / 2);
  const paths: string[] = [];

  for (let i = 0; i < nextSlots; i++) {
    const topIdx = i * 2;
    const botIdx = i * 2 + 1;
    const topY = getSlotCenterY(topIdx, fromRoundIdx);
    const botY = botIdx < fromSlots ? getSlotCenterY(botIdx, fromRoundIdx) : topY;
    const midY = (topY + botY) / 2;

    if (direction === 'right') {
      paths.push(`M 0 ${topY} H ${CONNECTOR_W / 2} V ${midY} H ${CONNECTOR_W}`);
      if (botIdx < fromSlots) paths.push(`M 0 ${botY} H ${CONNECTOR_W / 2} V ${midY}`);
    } else {
      paths.push(`M ${CONNECTOR_W} ${topY} H ${CONNECTOR_W / 2} V ${midY} H 0`);
      if (botIdx < fromSlots) paths.push(`M ${CONNECTOR_W} ${botY} H ${CONNECTOR_W / 2} V ${midY}`);
    }
  }

  return (
    <svg width={CONNECTOR_W} height={height} className="flex-shrink-0">
      {paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#d1d5db" strokeWidth="2" />
      ))}
    </svg>
  );
}

// ── Round column ──
function RoundColumn({ round, roundIdx, onTeamStats }: {
  round: BracketRound;
  roundIdx: number;
  onTeamStats?: (equipoId: string) => void;
}) {
  const gap = BASE_GAP * Math.pow(2, roundIdx);
  return (
    <div className="flex flex-col items-center flex-shrink-0">
      <h4 className="text-[10px] font-semibold text-gray-500 mb-2 whitespace-nowrap uppercase tracking-wide">
        {round.nombre}
      </h4>
      <div className="flex flex-col" style={{ gap: `${gap}px` }}>
        {round.slots.map((slot, i) => (
          <MatchCard key={i} slot={slot} onTeamStats={onTeamStats} />
        ))}
      </div>
    </div>
  );
}

// ── Main component ──
export function BracketCopa({ partidos, onTeamStats }: {
  partidos: MarcadorPartido[];
  onTeamStats?: (equipoId: string) => void;
}) {
  const rounds = buildBracketData(partidos);

  if (rounds.length === 0) {
    return <p className="text-gray-500 text-center py-4 text-sm">No hay bracket disponible</p>;
  }

  // Single round (just final)
  if (rounds.length === 1) {
    return (
      <div className="flex justify-center py-4">
        <RoundColumn round={rounds[0]} roundIdx={0} onTeamStats={onTeamStats} />
      </div>
    );
  }

  // Split into left half, center (final), right half
  const finalRound = rounds[rounds.length - 1];
  const beforeFinal = rounds.slice(0, -1);

  // Build left and right side rounds by splitting slots in half
  const leftRounds: BracketRound[] = [];
  const rightRounds: BracketRound[] = [];

  for (const round of beforeFinal) {
    const half = Math.ceil(round.slots.length / 2);
    leftRounds.push({ nombre: round.nombre, slots: round.slots.slice(0, half) });
    rightRounds.push({ nombre: round.nombre, slots: round.slots.slice(half) });
  }

  // Left side: first round on far left → inner rounds toward center
  // Right side: first round on far right → inner rounds toward center (mirrored)
  // Layout: [LR0] [conn] [LR1] [conn] ... [conn] [FINAL] [conn] ... [RR1] [conn] [RR0]

  return (
    <div className="overflow-x-auto">
      <div className="flex items-center justify-center min-w-max py-4 px-2">
        {/* Left side: rounds left-to-right */}
        {leftRounds.map((round, idx) => (
          <div key={`left-${idx}`} className="flex items-center">
            {idx > 0 && (
              <ConnectorSVG fromSlots={leftRounds[idx - 1].slots.length} fromRoundIdx={idx - 1} direction="right" />
            )}
            <RoundColumn round={round} roundIdx={idx} onTeamStats={onTeamStats} />
          </div>
        ))}

        {/* Connector from left last round to final */}
        <ConnectorSVG
          fromSlots={leftRounds[leftRounds.length - 1].slots.length}
          fromRoundIdx={leftRounds.length - 1}
          direction="right"
        />

        {/* Final in center */}
        <RoundColumn
          round={finalRound}
          roundIdx={beforeFinal.length}
          onTeamStats={onTeamStats}
        />

        {/* Connector from right last round to final */}
        <ConnectorSVG
          fromSlots={rightRounds[rightRounds.length - 1].slots.length}
          fromRoundIdx={rightRounds.length - 1}
          direction="left"
        />

        {/* Right side: rounds right-to-left (innermost first, outermost last) */}
        {[...rightRounds].reverse().map((round, displayIdx) => {
          const actualIdx = rightRounds.length - 1 - displayIdx;
          // The next outer round (to the right of this one)
          const nextOuterDisplayIdx = displayIdx + 1;
          const nextOuterRound = nextOuterDisplayIdx < rightRounds.length
            ? [...rightRounds].reverse()[nextOuterDisplayIdx]
            : null;
          const nextOuterActualIdx = nextOuterRound ? rightRounds.length - 1 - nextOuterDisplayIdx : 0;
          return (
            <div key={`right-${displayIdx}`} className="flex items-center">
              <RoundColumn round={round} roundIdx={actualIdx} onTeamStats={onTeamStats} />
              {nextOuterRound && (
                <ConnectorSVG
                  fromSlots={nextOuterRound.slots.length}
                  fromRoundIdx={nextOuterActualIdx}
                  direction="left"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
