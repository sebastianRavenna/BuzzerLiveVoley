import { restDirect } from './supabase';
import { determinarStatusJugador } from './categoria.service';
import type { Categoria } from '../types';

interface JugadorPlanilla {
  numero: number;
  nombre: string;
  apellido: string;
  dni: string | null;
  puntos: number;
  puntos1: number; // puntos de tiros libres (convertidos * 1)
  puntos2: number; // puntos de tiros de 2 (convertidos * 2)
  puntos3: number; // puntos de tiros de 3 (convertidos * 3)
  faltas: number;
  esRefuerzo: boolean;
  esTitular: boolean;
  esCapitan: boolean;
  descalificado: boolean;
  expulsadoDirecto: boolean;
  faltasTecnicas: number;
  faltasAntideportivas: number;
  // Secuencia ordenada de faltas para mostrar en planilla (P, T, A, D)
  secuenciaFaltas: string[];
}

interface EntrenadorPlanilla {
  nombre: string;
  apellido: string;
  rol: string | null;
}

interface DatosPlanilla {
  partido: {
    id: string;
    fecha: string;
    hora: string;
    lugar: string | null;
    arbitroPrincipal: string | null;
    arbitroAuxiliar: string | null;
    arbitroAuxiliar2: string | null;
    anotador: string | null;
    cronometrista: string | null;
    observaciones: string | null;
    informeArbitral: string | null;
    bajoProtesta: string | null;
  };
  torneo: { nombre: string; categoria: string | null } | null;
  organizacion: { nombre: string; logo: string | null } | null;
  local: {
    nombre: string;
    corto: string;
    logo: string | null;
    puntos: number;
    puntosCuarto: number[];
    jugadores: JugadorPlanilla[];
    entrenadores: EntrenadorPlanilla[];
  };
  visitante: {
    nombre: string;
    corto: string;
    logo: string | null;
    puntos: number;
    puntosCuarto: number[];
    jugadores: JugadorPlanilla[];
    entrenadores: EntrenadorPlanilla[];
  };
}

// Obtener datos completos para la planilla
export async function getDatosPlanilla(partidoId: string): Promise<DatosPlanilla | null> {
  // Obtener partido con capitanes y oficiales
  // Retry once on failure (auth token may have expired during a long game)
  let partido: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error } = await restDirect<any>('partidos', {
      method: 'GET',
      select: '*,equipo_local:equipos!equipo_local_id(id,nombre,nombre_corto,escudo_url),equipo_visitante:equipos!equipo_visitante_id(id,nombre,nombre_corto,escudo_url),torneo:torneos(nombre,categoria),organizacion:organizaciones(nombre,logo_url),planillero_oficial:oficiales_mesa!planillero_oficial_id(nombre,apellido),relojero_oficial:oficiales_mesa!relojero_oficial_id(nombre,apellido),juez_1:jueces!juez_1_id(nombre,apellido,matricula),juez_2:jueces!juez_2_id(nombre,apellido,matricula),juez_3:jueces!juez_3_id(nombre,apellido,matricula)',
      filters: { id: partidoId },
      single: true
    });
    if (!error && data) {
      partido = data;
      break;
    }
    // First attempt failed — wait briefly and retry (token refresh may complete)
    if (attempt === 0) {
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  if (!partido) return null;

  // Obtener participaciones (solo citados) y TODAS las acciones en paralelo
  const [{ data: participaciones }, { data: todasAcciones }] = await Promise.all([
    restDirect<any[]>('participaciones_partido', {
      method: 'GET',
      select: 'jugador_id,equipo_id,puntos,faltas,faltas_tecnicas,faltas_antideportivas,descalificado,expulsado_directo,es_titular,participo,tiros_libres_convertidos,tiros_2_convertidos,tiros_3_convertidos',
      filters: { partido_id: partidoId, participo: true }
    }),
    restDirect<any[]>('acciones', {
      method: 'GET',
      select: 'jugador_id,equipo_id,tipo,cuarto,timestamp_local',
      filters: { partido_id: partidoId, anulada: false },
      order: { column: 'timestamp_local', ascending: true }
    }),
  ]);

  // Separate foul actions (for fault sequence display)
  const accionesFaltas = todasAcciones?.filter((a: any) =>
    ['FALTA_PERSONAL', 'FALTA_TECNICA', 'FALTA_ANTIDEPORTIVA', 'FALTA_DESCALIFICANTE'].includes(a.tipo)
  ) || [];

  // Compute per-player points from scoring actions (single source of truth)
  const playerPointsMap: Record<string, { puntos: number; tl: number; t2: number; t3: number }> = {};
  for (const a of todasAcciones || []) {
    if (!a.jugador_id) continue;
    if (!playerPointsMap[a.jugador_id]) {
      playerPointsMap[a.jugador_id] = { puntos: 0, tl: 0, t2: 0, t3: 0 };
    }
    const ps = playerPointsMap[a.jugador_id];
    if (a.tipo === 'PUNTO_1') { ps.puntos += 1; ps.tl += 1; }
    else if (a.tipo === 'PUNTO_2') { ps.puntos += 2; ps.t2 += 1; }
    else if (a.tipo === 'PUNTO_3') { ps.puntos += 3; ps.t3 += 1; }
  }

  // Compute puntos_por_cuarto from scoring actions grouped by quarter and team
  const maxCuarto = Math.max(4, ...(todasAcciones || []).map((a: any) => a.cuarto || 1));
  const computedPuntosLocal: number[] = Array(maxCuarto).fill(0);
  const computedPuntosVisitante: number[] = Array(maxCuarto).fill(0);
  let computedTotalLocal = 0;
  let computedTotalVisitante = 0;
  for (const a of todasAcciones || []) {
    let valor = 0;
    if (a.tipo === 'PUNTO_1') valor = 1;
    else if (a.tipo === 'PUNTO_2') valor = 2;
    else if (a.tipo === 'PUNTO_3') valor = 3;
    if (valor > 0 && a.cuarto >= 1) {
      const idx = a.cuarto - 1;
      if (a.equipo_id === partido.equipo_local_id) {
        computedPuntosLocal[idx] = (computedPuntosLocal[idx] || 0) + valor;
        computedTotalLocal += valor;
      } else if (a.equipo_id === partido.equipo_visitante_id) {
        computedPuntosVisitante[idx] = (computedPuntosVisitante[idx] || 0) + valor;
        computedTotalVisitante += valor;
      }
    }
  }

  // Crear mapa de participaciones por jugador
  const participacionesMap = new Map(participaciones?.map((p: any) => [p.jugador_id, p]) || []);

  // Obtener IDs de jugadores que participaron
  const jugadoresLocalIds = participaciones?.filter((p: any) => p.equipo_id === partido.equipo_local_id).map((p: any) => p.jugador_id) || [];
  const jugadoresVisitanteIds = participaciones?.filter((p: any) => p.equipo_id === partido.equipo_visitante_id).map((p: any) => p.jugador_id) || [];

  // Obtener datos de los jugadores que participaron
  const [{ data: jugLocal }, { data: jugVisit }] = await Promise.all([
    jugadoresLocalIds.length > 0
      ? restDirect<any[]>('jugadores', {
          method: 'GET',
          select: 'id,numero_camiseta,nombre,apellido,dni,fecha_nacimiento,categoria_id,es_capitan',
          rawFilters: [`id=in.(${jugadoresLocalIds.join(',')})`],
          order: { column: 'numero_camiseta', ascending: true }
        })
      : Promise.resolve({ data: [] as any[], error: null }),
    jugadoresVisitanteIds.length > 0
      ? restDirect<any[]>('jugadores', {
          method: 'GET',
          select: 'id,numero_camiseta,nombre,apellido,dni,fecha_nacimiento,categoria_id,es_capitan',
          rawFilters: [`id=in.(${jugadoresVisitanteIds.join(',')})`],
          order: { column: 'numero_camiseta', ascending: true }
        })
      : Promise.resolve({ data: [] as any[], error: null }),
  ]);

  // Obtener entrenadores seleccionados
  const [{ data: entrenadorLocal }, { data: entrenadorVisitante }] = await Promise.all([
    partido.entrenador_local_id
      ? restDirect<any>('entrenadores', { method: 'GET', select: 'nombre,apellido,rol', filters: { id: partido.entrenador_local_id }, single: true })
      : Promise.resolve({ data: null, error: null }),
    partido.entrenador_visitante_id
      ? restDirect<any>('entrenadores', { method: 'GET', select: 'nombre,apellido,rol', filters: { id: partido.entrenador_visitante_id }, single: true })
      : Promise.resolve({ data: null, error: null }),
  ]);

  // Obtener capitanes del partido (si se almacenaron)
  const capitanLocalId = partido.capitan_local_id;
  const capitanVisitanteId = partido.capitan_visitante_id;

  // Obtener categorías para computar refuerzos dinámicamente
  const allJugadores = [...(jugLocal || []), ...(jugVisit || [])];
  const categoriaIds = [...new Set(allJugadores.map((j: any) => j.categoria_id).filter(Boolean))];
  const categoriasMap = new Map<string, Categoria>();
  if (categoriaIds.length > 0) {
    const { data: cats } = await restDirect<Categoria[]>('categorias', {
      method: 'GET',
      select: '*',
      rawFilters: [`id=in.(${categoriaIds.join(',')})`],
    });
    for (const cat of cats || []) {
      categoriasMap.set(cat.id, cat);
    }
  }

  // Función para mapear jugadores con stats
  const mapJugadores = (jugadores: any[], esLocal: boolean): JugadorPlanilla[] => {
    const capitanId = esLocal ? capitanLocalId : capitanVisitanteId;

    return (jugadores || []).map(j => {
      const p = participacionesMap.get(j.id) as any;

      // Contar faltas desde acciones para mayor precisión
      const faltasJugador = accionesFaltas?.filter((a: any) => a.jugador_id === j.id) || [];
      const faltasTecnicas = faltasJugador.filter((a: any) => a.tipo === 'FALTA_TECNICA').length;
      const faltasAntideportivas = faltasJugador.filter((a: any) => a.tipo === 'FALTA_ANTIDEPORTIVA').length;
      const faltasPersonales = faltasJugador.filter((a: any) => a.tipo === 'FALTA_PERSONAL').length;
      const expulsadoDirecto = faltasJugador.some((a: any) => a.tipo === 'FALTA_DESCALIFICANTE');

      // Descalificado GD: 2 técnicas, 2 antideportivas, o 1T+1A
      const descalificadoGD = !expulsadoDirecto && (
        faltasTecnicas >= 2 ||
        faltasAntideportivas >= 2 ||
        (faltasTecnicas >= 1 && faltasAntideportivas >= 1)
      );

      const totalFaltas = faltasPersonales + faltasTecnicas + faltasAntideportivas;

      // Construir secuencia ordenada de faltas (por timestamp)
      const tipoToInicial: Record<string, string> = {
        'FALTA_PERSONAL': 'P',
        'FALTA_TECNICA': 'T',
        'FALTA_ANTIDEPORTIVA': 'A',
        'FALTA_DESCALIFICANTE': 'D',
      };
      const secuenciaFaltas = faltasJugador.map((a: any) => tipoToInicial[a.tipo] || 'P');

      // Use computed points from acciones (works both before and after finalization)
      const computed = playerPointsMap[j.id];
      const playerPuntos = computed ? computed.puntos : (p?.puntos || 0);
      const tlConv = computed ? computed.tl : (p?.tiros_libres_convertidos || 0);
      const t2Conv = computed ? computed.t2 : (p?.tiros_2_convertidos || 0);
      const t3Conv = computed ? computed.t3 : (p?.tiros_3_convertidos || 0);

      return {
        numero: j.numero_camiseta,
        nombre: j.nombre,
        apellido: j.apellido,
        dni: j.dni,
        puntos: playerPuntos,
        puntos1: tlConv,
        puntos2: t2Conv * 2,
        puntos3: t3Conv * 3,
        faltas: totalFaltas,
        esRefuerzo: (() => {
          if (!j.fecha_nacimiento || !j.categoria_id) return false;
          const cat = categoriasMap.get(j.categoria_id);
          if (!cat || !cat.permite_refuerzos) return false;
          return determinarStatusJugador(j.fecha_nacimiento, cat).status === 'refuerzo';
        })(),
        esTitular: p?.es_titular || false,
        esCapitan: capitanId === j.id || (j.es_capitan && !capitanId),
        descalificado: descalificadoGD,
        expulsadoDirecto: expulsadoDirecto,
        faltasTecnicas,
        faltasAntideportivas,
        secuenciaFaltas,
      };
    });
  };

  // Puntos por cuarto (computed from acciones, fallback to DB)
  const dbPuntosLocal = partido.puntos_por_cuarto?.local || [];
  const dbPuntosVisit = partido.puntos_por_cuarto?.visitante || [];
  const hasDbQuarterScores = dbPuntosLocal.length > 0 && dbPuntosLocal.some((v: number) => v > 0);
  const puntosLocalCuarto = hasDbQuarterScores ? dbPuntosLocal : computedPuntosLocal;
  const puntosVisitCuarto = hasDbQuarterScores ? dbPuntosVisit : computedPuntosVisitante;

  // Mapear entrenadores
  const mapEntrenadores = (entrenador: any): EntrenadorPlanilla[] => {
    if (!entrenador) return [];
    return [{
      nombre: entrenador.nombre,
      apellido: entrenador.apellido,
      rol: entrenador.rol || 'DT',
    }];
  };

  return {
    partido: {
      id: partido.id,
      fecha: partido.fecha,
      hora: partido.hora,
      lugar: partido.lugar,
      arbitroPrincipal: partido.juez_1 ? `${partido.juez_1.apellido}, ${partido.juez_1.nombre}` : partido.arbitro_principal,
      arbitroAuxiliar: partido.juez_2 ? `${partido.juez_2.apellido}, ${partido.juez_2.nombre}` : partido.arbitro_auxiliar,
      arbitroAuxiliar2: partido.juez_3 ? `${partido.juez_3.apellido}, ${partido.juez_3.nombre}` : null,
      anotador: partido.planillero_oficial ? `${partido.planillero_oficial.apellido}, ${partido.planillero_oficial.nombre}` : partido.anotador,
      cronometrista: partido.relojero_oficial ? `${partido.relojero_oficial.apellido}, ${partido.relojero_oficial.nombre}` : partido.cronometrista,
      observaciones: partido.observaciones,
      informeArbitral: partido.informe_arbitral,
      bajoProtesta: partido.bajo_protesta,
    },
    torneo: partido.torneo ? { nombre: partido.torneo.nombre, categoria: partido.torneo.categoria } : null,
    organizacion: partido.organizacion ? { nombre: partido.organizacion.nombre, logo: partido.organizacion.logo_url } : null,
    local: {
      nombre: partido.equipo_local.nombre,
      corto: partido.equipo_local.nombre_corto || partido.equipo_local.nombre,
      logo: partido.equipo_local.escudo_url,
      puntos: computedTotalLocal || partido.puntos_local,
      puntosCuarto: puntosLocalCuarto,
      jugadores: mapJugadores(jugLocal || [], true),
      entrenadores: mapEntrenadores(entrenadorLocal),
    },
    visitante: {
      nombre: partido.equipo_visitante.nombre,
      corto: partido.equipo_visitante.nombre_corto || partido.equipo_visitante.nombre,
      logo: partido.equipo_visitante.escudo_url,
      puntos: computedTotalVisitante || partido.puntos_visitante,
      puntosCuarto: puntosVisitCuarto,
      jugadores: mapJugadores(jugVisit || [], false),
      entrenadores: mapEntrenadores(entrenadorVisitante),
    },
  };
}

// Generar HTML de la planilla
function generarHTML(datos: DatosPlanilla): string {
  const fecha = new Date(datos.partido.fecha + 'T00:00:00').toLocaleDateString('es-AR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });

  // Renderizar jugadores con indicadores:
  // * = titular que inició el partido
  // (C) = capitán
  // (GD) = descalificado por faltas técnicas/antideportivas
  // (D) = falta descalificante
  // (R) = refuerzo
  const renderJugadores = (jugadores: JugadorPlanilla[]) => jugadores.map(j => {
    // Construir nombre con indicadores
    let nombreDisplay = `${j.apellido}, ${j.nombre}`;
    if (j.esTitular) nombreDisplay += ' *';
    if (j.esCapitan) nombreDisplay += ' <span class="capitan">(C)</span>';
    if (j.expulsadoDirecto) nombreDisplay += ' <span class="expulsado">(D)</span>';
    else if (j.descalificado) nombreDisplay += ' <span class="descalificado">(GD)</span>';
    if (j.esRefuerzo) nombreDisplay += ' <span class="ref">(R)</span>';

    return `
    <tr${j.expulsadoDirecto || j.descalificado ? ' class="jugador-out"' : ''}>
      <td class="num">${j.numero}</td>
      <td class="nombre">${nombreDisplay}</td>
      <td class="dni">${j.dni || '-'}</td>
      <td class="pts">${j.puntos1 || '-'}</td>
      <td class="pts">${j.puntos2 || '-'}</td>
      <td class="pts">${j.puntos3 || '-'}</td>
      <td class="pts total-pts">${j.puntos}</td>
      <td class="faltas">${j.secuenciaFaltas.map(f => `<span class="falta-box falta-${f}">${f}</span>`).join('')}${j.secuenciaFaltas.length < 5 ? '<span class="falta-box falta-vacia"></span>'.repeat(5 - j.secuenciaFaltas.length) : ''}</td>
    </tr>
  `;
  }).join('');

  // Renderizar entrenadores
  const renderEntrenadores = (entrenadores: EntrenadorPlanilla[]) => {
    if (entrenadores.length === 0) return '<div class="entrenador">-</div>';
    return entrenadores.map(e =>
      `<div class="entrenador">${e.apellido}, ${e.nombre} <span class="rol">(${e.rol || 'DT'})</span></div>`
    ).join('');
  };

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Planilla - ${datos.local.corto} vs ${datos.visitante.corto}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 11px; padding: 10mm; background: #fff; }
    .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 10px; }
    .header h1 { font-size: 16px; margin-bottom: 4px; }
    .header h2 { font-size: 12px; font-weight: normal; color: #666; }
    .info { display: flex; justify-content: space-between; margin-bottom: 15px; padding: 8px; background: #f5f5f5; }
    .info div { flex: 1; }
    .info label { font-size: 9px; color: #666; display: block; }
    .marcador { display: flex; align-items: center; justify-content: center; margin: 15px 0; }
    .equipo { flex: 1; text-align: center; }
    .equipo .nombre { font-size: 14px; font-weight: bold; }
    .equipo .puntos { font-size: 36px; font-weight: bold; }
    .vs { font-size: 16px; color: #999; margin: 0 20px; }
    .parciales { margin: 10px auto 15px; max-width: 400px; }
    .parciales-tabla { width: 100%; border-collapse: collapse; font-size: 11px; }
    .parciales-tabla th, .parciales-tabla td { border: 1px solid #ccc; padding: 4px 8px; text-align: center; }
    .parciales-tabla th { background: #eee; font-size: 9px; }
    .parciales-tabla .equipo-parcial { font-weight: bold; text-align: left; background: #f5f5f5; }
    .parciales-tabla .total { font-weight: bold; background: #333; color: #fff; }
    .equipos { display: flex; gap: 15px; }
    .equipo-tabla { flex: 1; }
    .equipo-tabla h3 { background: #333; color: #fff; padding: 6px 10px; font-size: 11px; margin-bottom: 0; }
    .equipo-tabla .entrenadores { background: #f0f0f0; padding: 4px 10px; font-size: 10px; border: 1px solid #ccc; border-top: none; }
    .equipo-tabla .entrenadores label { font-size: 8px; color: #666; }
    .entrenador { margin-top: 2px; }
    .rol { color: #666; font-size: 9px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; }
    th { background: #eee; font-size: 9px; }
    .num { width: 30px; text-align: center; font-weight: bold; }
    .nombre { }
    .dni { width: 70px; font-size: 9px; }
    .pts { width: 30px; text-align: center; font-weight: bold; }
    .total-pts { background: #f0f0f0; }
    .faltas { width: 100px; text-align: center; white-space: nowrap; }
    .falta-box { display: inline-block; width: 16px; height: 16px; border: 1px solid #333; text-align: center; font-size: 9px; font-weight: bold; line-height: 16px; margin: 0 1px; vertical-align: middle; }
    .falta-vacia { border: 1px solid #ccc; }
    .falta-P { background: #fff; }
    .falta-T { background: #fff3cd; color: #856404; }
    .falta-A { background: #ffe0cc; color: #cc5500; }
    .falta-D { background: #f8d7da; color: #cc0000; }
    .ref { color: orange; font-size: 9px; }
    .capitan { color: #e67300; font-size: 9px; font-weight: bold; }
    .descalificado { color: #cc6600; font-size: 9px; font-weight: bold; }
    .expulsado { color: #cc0000; font-size: 9px; font-weight: bold; }
    .jugador-out { background: #fff0f0; }
    .oficiales { margin-top: 15px; display: flex; gap: 15px; }
    .oficial { flex: 1; }
    .oficial label { font-size: 9px; color: #666; }
    .oficial .linea { border-bottom: 1px solid #333; height: 20px; margin-top: 2px; }
.leyenda { margin-top: 10px; font-size: 9px; color: #666; }
    .footer { margin-top: 20px; text-align: center; font-size: 9px; color: #999; }
    .toolbar { position: sticky; top: 0; z-index: 100; background: #333; padding: 8px 16px; display: flex; gap: 8px; align-items: center; }
    .toolbar button { padding: 8px 16px; border: none; border-radius: 6px; font-size: 13px; font-weight: bold; cursor: pointer; }
    .btn-back { background: #666; color: #fff; }
    .btn-back:hover { background: #555; }
    .btn-print { background: #2563eb; color: #fff; }
    .btn-print:hover { background: #1d4ed8; }
    @media print { body { padding: 5mm; } .toolbar { display: none; } }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn-back" onclick="window.close(); if(!window.closed) history.back();">&#8592; Volver</button>
    <button class="btn-print" onclick="window.print();">Imprimir / Guardar PDF</button>
  </div>
  <div class="header">
    <h1>PLANILLA OFICIAL DE PARTIDO</h1>
    ${datos.torneo ? `<h2>${datos.torneo.nombre}${datos.torneo.categoria ? ` - ${datos.torneo.categoria}` : ''}</h2>` : ''}
    ${datos.organizacion ? `<h2>${datos.organizacion.nombre}</h2>` : ''}
  </div>

  <div class="info">
    <div><label>FECHA</label>${fecha}</div>
    <div><label>HORA</label>${datos.partido.hora || '-'}</div>
    <div><label>LUGAR</label>${datos.partido.lugar || '-'}</div>
  </div>

  <div class="marcador">
    <div class="equipo">
      <div class="nombre">${datos.local.nombre}</div>
      <div class="puntos">${datos.local.puntos}</div>
    </div>
    <div class="vs">VS</div>
    <div class="equipo">
      <div class="nombre">${datos.visitante.nombre}</div>
      <div class="puntos">${datos.visitante.puntos}</div>
    </div>
  </div>

  <div class="parciales">
    <table class="parciales-tabla">
      <thead>
        <tr>
          <th></th>
          ${datos.local.puntosCuarto.map((_, i) => `<th>${i < 4 ? `Q${i + 1}` : `OT${i - 3}`}</th>`).join('')}
          <th class="total">FINAL</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="equipo-parcial">${datos.local.corto}</td>
          ${datos.local.puntosCuarto.map(p => `<td>${String(p).padStart(2, '0')}</td>`).join('')}
          <td class="total">${datos.local.puntos}</td>
        </tr>
        <tr>
          <td class="equipo-parcial">${datos.visitante.corto}</td>
          ${datos.visitante.puntosCuarto.map(p => `<td>${String(p).padStart(2, '0')}</td>`).join('')}
          <td class="total">${datos.visitante.puntos}</td>
        </tr>
      </tbody>
    </table>
  </div>

  <div class="equipos">
    <div class="equipo-tabla">
      <h3>${datos.local.corto} (LOCAL)</h3>
      <div class="entrenadores">
        <label>ENTRENADOR</label>
        ${renderEntrenadores(datos.local.entrenadores)}
      </div>
      <table>
        <thead><tr><th>#</th><th>JUGADOR</th><th>DNI</th><th>1pt</th><th>2pts</th><th>3pts</th><th>Tot</th><th>FALTAS</th></tr></thead>
        <tbody>${renderJugadores(datos.local.jugadores)}</tbody>
      </table>
    </div>
    <div class="equipo-tabla">
      <h3>${datos.visitante.corto} (VISITANTE)</h3>
      <div class="entrenadores">
        <label>ENTRENADOR</label>
        ${renderEntrenadores(datos.visitante.entrenadores)}
      </div>
      <table>
        <thead><tr><th>#</th><th>JUGADOR</th><th>DNI</th><th>1pt</th><th>2pts</th><th>3pts</th><th>Tot</th><th>FALTAS</th></tr></thead>
        <tbody>${renderJugadores(datos.visitante.jugadores)}</tbody>
      </table>
    </div>
  </div>

  <div class="leyenda">
    * = Quinteto inicial | (C) = Capitán | (R) = Refuerzo | (GD) = Descalificado | (D) = Descalificante<br>
    Faltas: <span class="falta-box falta-P" style="display:inline-block;width:14px;height:14px;line-height:14px;font-size:8px">P</span> = Personal |
    <span class="falta-box falta-T" style="display:inline-block;width:14px;height:14px;line-height:14px;font-size:8px">T</span> = Técnica |
    <span class="falta-box falta-A" style="display:inline-block;width:14px;height:14px;line-height:14px;font-size:8px">A</span> = Antideportiva |
    <span class="falta-box falta-D" style="display:inline-block;width:14px;height:14px;line-height:14px;font-size:8px">D</span> = Descalificante
  </div>

  <div class="oficiales">
    <div class="oficial"><label>ÁRBITRO PRINCIPAL</label><div class="linea">${datos.partido.arbitroPrincipal || ''}</div></div>
    <div class="oficial"><label>ÁRBITRO AUXILIAR 1</label><div class="linea">${datos.partido.arbitroAuxiliar || ''}</div></div>
    <div class="oficial"><label>ÁRBITRO AUXILIAR 2</label><div class="linea">${datos.partido.arbitroAuxiliar2 || ''}</div></div>
    <div class="oficial"><label>ANOTADOR</label><div class="linea">${datos.partido.anotador || ''}</div></div>
    <div class="oficial"><label>CRONOMETRISTA</label><div class="linea">${datos.partido.cronometrista || ''}</div></div>
  </div>

  ${datos.partido.observaciones ? `<div style="margin-top:15px;padding:10px;background:#fff9e6;border:1px solid #e6d9a6"><label style="font-size:9px;color:#666">OBSERVACIONES</label><div>${datos.partido.observaciones}</div></div>` : ''}

  ${datos.partido.informeArbitral ? `<div style="margin-top:10px;padding:10px;background:#fff0f0;border:1px solid #e6a6a6"><label style="font-size:9px;color:#666;font-weight:bold">INFORME ARBITRAL</label><div>${datos.partido.informeArbitral}</div></div>` : ''}

  ${datos.partido.bajoProtesta ? `<div style="margin-top:10px;padding:10px;background:#f0f0ff;border:1px solid #a6a6e6"><label style="font-size:9px;color:#666;font-weight:bold">PARTIDO BAJO PROTESTA</label><div>${datos.partido.bajoProtesta}</div></div>` : ''}


<div class="footer">Generado por BuzzerLive - ${new Date().toLocaleString('es-AR')}</div>
</body>
</html>`;
}

// Abrir planilla para imprimir
export async function imprimirPlanilla(partidoId: string): Promise<boolean> {
  const datos = await getDatosPlanilla(partidoId);
  if (!datos) {
    alert('Error al cargar datos del partido');
    return false;
  }

  const html = generarHTML(datos);
  const ventana = window.open('', '_blank');
  
  if (!ventana) {
    alert('Habilita las ventanas emergentes para ver la planilla');
    return false;
  }

  ventana.document.write(html);
  ventana.document.close();

  return true;
}

// Descargar como HTML
export async function descargarPlanilla(partidoId: string): Promise<boolean> {
  const datos = await getDatosPlanilla(partidoId);
  if (!datos) {
    alert('Error al cargar datos del partido');
    return false;
  }

  const html = generarHTML(datos);
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `planilla_${datos.local.corto}_vs_${datos.visitante.corto}.html`;
  a.click();
  URL.revokeObjectURL(url);

  return true;
}

// ============================================
// Stats Sheet Generation
// ============================================

interface JugadorStatsSheet {
  numero: number;
  nombre: string;
  apellido: string;
  foto_url?: string;
  puntos: number;
  tl: string; // "5/7"
  tl_pct: number;
  t2: string;
  t2_pct: number;
  t3: string;
  t3_pct: number;
  reb: number;
  ast: number;
  rob: number;
  blq: number;
  per: number;
  fp: number;
  fr: number; // faltas recibidas
  pir: number;
  esTitular?: boolean;
  esCapitan?: boolean;
}

interface EquipoStatsSheet {
  nombre: string;
  nombreCorto: string;
  puntos: number;
  jugadores: JugadorStatsSheet[];
  totales: JugadorStatsSheet;
  mvp: JugadorStatsSheet | null;
  liderPuntos: JugadorStatsSheet | null;
  liderRebotes: JugadorStatsSheet | null;
  liderAsistencias: JugadorStatsSheet | null;
  liderFaltasRecibidas: JugadorStatsSheet | null;
}

// Generate stats HTML for one team
function generarStatsHTML(equipo: EquipoStatsSheet, esLocal: boolean, oponente: string, fecha: string): string {
  const renderJugador = (j: JugadorStatsSheet, esMvp: boolean = false) => `
    <tr class="${esMvp ? 'mvp-row' : ''}">
      <td class="num">${j.numero}</td>
      <td class="nombre">${j.esTitular ? '* ' : ''}${j.apellido}, ${j.nombre}${j.esCapitan ? ' <span class="capitan">(C)</span>' : ''}${esMvp ? ' <span class="mvp">★ MVP</span>' : ''}</td>
      <td class="center bold">${j.puntos}</td>
      <td class="center">${j.tl}<div class="pct">${j.tl_pct}%</div></td>
      <td class="center">${j.t2}<div class="pct">${j.t2_pct}%</div></td>
      <td class="center">${j.t3}<div class="pct">${j.t3_pct}%</div></td>
      <td class="center">${j.reb || '-'}</td>
      <td class="center">${j.ast || '-'}</td>
      <td class="center">${j.rob || '-'}</td>
      <td class="center">${j.blq || '-'}</td>
      <td class="center">${j.per || '-'}</td>
      <td class="center">${j.fp || '-'}</td>
      <td class="center">${j.fr || '-'}</td>
      <td class="center bold ${j.pir > 0 ? 'positive' : j.pir < 0 ? 'negative' : ''}">${j.pir}</td>
    </tr>
  `;

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Estadísticas - ${equipo.nombreCorto}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; font-size: 10px; padding: 10mm; background: #fff; }
    .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 15px; }
    .header h1 { font-size: 16px; margin-bottom: 4px; }
    .header h2 { font-size: 12px; font-weight: normal; }
    .header .score { font-size: 24px; font-weight: bold; margin: 10px 0; }
    .leaders { display: flex; gap: 15px; margin-bottom: 15px; padding: 10px; background: #f5f5f5; }
    .leader { flex: 1; text-align: center; }
    .leader .label { font-size: 9px; color: #666; }
    .leader .value { font-size: 14px; font-weight: bold; }
    .leader .name { font-size: 11px; }
    .mvp-box { background: linear-gradient(135deg, #ffd700 0%, #ffec8b 100%); padding: 10px; margin-bottom: 15px; text-align: center; border-radius: 4px; display: flex; align-items: center; justify-content: center; gap: 15px; }
    .mvp-box .mvp-photo { width: 60px; height: 60px; border-radius: 50%; border: 3px solid #b8860b; object-fit: cover; background: #fff; }
    .mvp-box .mvp-info { text-align: left; }
    .mvp-box .label { font-size: 10px; color: #666; }
    .mvp-box .name { font-size: 16px; font-weight: bold; }
    .mvp-box .stats { font-size: 11px; margin-top: 5px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 15px; }
    th, td { border: 1px solid #ccc; padding: 4px 6px; }
    th { background: #333; color: #fff; font-size: 9px; }
    .num { width: 30px; text-align: center; font-weight: bold; }
    .nombre { text-align: left; }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .pct { font-size: 8px; color: #666; }
    .positive { color: #006600; }
    .negative { color: #cc0000; }
    .mvp-row { background: #fffacd; }
    .mvp { color: #b8860b; font-size: 9px; }
    .capitan { color: #e67300; font-size: 9px; font-weight: bold; }
    .totals { background: #eee; font-weight: bold; }
    .legend { font-size: 9px; color: #666; margin-top: 10px; }
    .footer { margin-top: 20px; text-align: center; font-size: 9px; color: #999; }
    .toolbar { position: sticky; top: 0; z-index: 100; background: #333; padding: 8px 16px; display: flex; gap: 8px; align-items: center; }
    .toolbar button { padding: 8px 16px; border: none; border-radius: 6px; font-size: 13px; font-weight: bold; cursor: pointer; }
    .btn-back { background: #666; color: #fff; }
    .btn-back:hover { background: #555; }
    .btn-print { background: #2563eb; color: #fff; }
    .btn-print:hover { background: #1d4ed8; }
    @media print { body { padding: 5mm; } .toolbar { display: none; } }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn-back" onclick="window.close(); if(!window.closed) history.back();">&#8592; Volver</button>
    <button class="btn-print" onclick="window.print();">Imprimir / Guardar PDF</button>
  </div>
  <div class="header">
    <h1>ESTADÍSTICAS DE PARTIDO</h1>
    <h2>${equipo.nombre} ${esLocal ? '(LOCAL)' : '(VISITANTE)'}</h2>
    <div class="score">${equipo.puntos} pts</div>
    <h2>vs ${oponente} - ${fecha}</h2>
  </div>

  ${equipo.mvp ? `
  <div class="mvp-box">
    ${equipo.mvp.foto_url
      ? `<img src="${equipo.mvp.foto_url}" alt="${equipo.mvp.apellido}" class="mvp-photo" />`
      : `<div class="mvp-photo" style="display:flex;align-items:center;justify-content:center;font-size:24px;">⭐</div>`
    }
    <div class="mvp-info">
      <div class="label">★ MVP DEL PARTIDO ★</div>
      <div class="name">${equipo.mvp.apellido}, ${equipo.mvp.nombre}</div>
      <div class="stats">${equipo.mvp.puntos} PTS | ${equipo.mvp.reb} REB | ${equipo.mvp.ast} AST | PIR: ${equipo.mvp.pir}</div>
    </div>
  </div>
  ` : ''}

  <div class="leaders">
    ${equipo.liderPuntos ? `
    <div class="leader">
      <div class="label">MÁXIMO ANOTADOR</div>
      <div class="value">${equipo.liderPuntos.puntos} pts</div>
      <div class="name">${equipo.liderPuntos.apellido}</div>
    </div>
    ` : ''}
    ${equipo.liderRebotes && equipo.liderRebotes.reb > 0 ? `
    <div class="leader">
      <div class="label">MÁXIMO REBOTEADOR</div>
      <div class="value">${equipo.liderRebotes.reb} reb</div>
      <div class="name">${equipo.liderRebotes.apellido}</div>
    </div>
    ` : ''}
    ${equipo.liderAsistencias && equipo.liderAsistencias.ast > 0 ? `
    <div class="leader">
      <div class="label">MÁXIMO ASISTIDOR</div>
      <div class="value">${equipo.liderAsistencias.ast} ast</div>
      <div class="name">${equipo.liderAsistencias.apellido}</div>
    </div>
    ` : ''}
    ${equipo.liderFaltasRecibidas && equipo.liderFaltasRecibidas.fr > 0 ? `
    <div class="leader">
      <div class="label">MÁS FALTAS RECIBIDAS</div>
      <div class="value">${equipo.liderFaltasRecibidas.fr} FR</div>
      <div class="name">${equipo.liderFaltasRecibidas.apellido}</div>
    </div>
    ` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>JUGADOR</th>
        <th>PTS</th>
        <th>TL</th>
        <th>T2</th>
        <th>T3</th>
        <th>REB</th>
        <th>AST</th>
        <th>ROB</th>
        <th>BLQ</th>
        <th>PER</th>
        <th>FP</th>
        <th>FR</th>
        <th>PIR</th>
      </tr>
    </thead>
    <tbody>
      ${equipo.jugadores.map(j => renderJugador(j, equipo.mvp?.numero === j.numero)).join('')}
    </tbody>
    <tfoot>
      <tr class="totals">
        <td colspan="2">TOTAL</td>
        <td class="center">${equipo.totales.puntos}</td>
        <td class="center">${equipo.totales.tl}<div class="pct">${equipo.totales.tl_pct}%</div></td>
        <td class="center">${equipo.totales.t2}<div class="pct">${equipo.totales.t2_pct}%</div></td>
        <td class="center">${equipo.totales.t3}<div class="pct">${equipo.totales.t3_pct}%</div></td>
        <td class="center">${equipo.totales.reb}</td>
        <td class="center">${equipo.totales.ast}</td>
        <td class="center">${equipo.totales.rob}</td>
        <td class="center">${equipo.totales.blq}</td>
        <td class="center">${equipo.totales.per}</td>
        <td class="center">${equipo.totales.fp}</td>
        <td class="center">${equipo.totales.fr}</td>
        <td class="center bold">${equipo.totales.pir}</td>
      </tr>
    </tfoot>
  </table>

  <div class="legend">
    * = Quinteto inicial | (C) = Capitán |
    TL = Tiros Libres | T2 = Tiros de 2 | T3 = Tiros de 3 | REB = Rebotes | AST = Asistencias |
    ROB = Robos | BLQ = Bloqueos | PER = Pérdidas | FP = Faltas Personales | FR = Faltas Recibidas | PIR = Performance Index Rating
  </div>

  <div class="footer">Generado por BuzzerLive - ${new Date().toLocaleString('es-AR')}</div>
</body>
</html>`;
}

// Get stats data for export
async function getDatosStats(partidoId: string): Promise<{ local: EquipoStatsSheet; visitante: EquipoStatsSheet; fecha: string } | null> {
  const { data: partido, error } = await restDirect<any>('partidos', {
    method: 'GET',
    select: 'fecha,puntos_local,puntos_visitante,capitan_local_id,capitan_visitante_id,equipo_local:equipos!equipo_local_id(id,nombre,nombre_corto),equipo_visitante:equipos!equipo_visitante_id(id,nombre,nombre_corto)',
    filters: { id: partidoId },
    single: true
  });

  if (error || !partido) return null;

  const { data: participaciones } = await restDirect<any[]>('participaciones_partido', {
    method: 'GET',
    select: 'jugador_id,equipo_id,puntos,faltas,faltas_tecnicas,faltas_antideportivas,tiros_libres_intentados,tiros_libres_convertidos,tiros_2_intentados,tiros_2_convertidos,tiros_3_intentados,tiros_3_convertidos,rebotes,asistencias,robos,bloqueos,perdidas,faltas_recibidas,participo,es_titular',
    filters: { partido_id: partidoId, participo: true }
  });

  const jugadorIds = participaciones?.map(p => p.jugador_id) || [];
  const { data: jugadores } = jugadorIds.length > 0
    ? await restDirect<any[]>('jugadores', {
        method: 'GET',
        select: 'id,numero_camiseta,nombre,apellido,foto_url,es_capitan',
        rawFilters: [`id=in.(${jugadorIds.join(',')})`]
      })
    : { data: [] as any[] };

  const jugadoresMap = new Map(jugadores?.map(j => [j.id, j]) || []);

  const calcPct = (conv: number, int: number) => int === 0 ? 0 : Math.round((conv / int) * 1000) / 10;

  const mapJugador = (p: any, capitanId?: string): JugadorStatsSheet => {
    const j = jugadoresMap.get(p.jugador_id);
    const totalFaltas = (p.faltas || 0) + (p.faltas_tecnicas || 0) + (p.faltas_antideportivas || 0);
    const tirosFallados =
      ((p.tiros_libres_intentados || 0) - (p.tiros_libres_convertidos || 0)) +
      ((p.tiros_2_intentados || 0) - (p.tiros_2_convertidos || 0)) +
      ((p.tiros_3_intentados || 0) - (p.tiros_3_convertidos || 0));
    const pir = ((p.puntos || 0) + (p.rebotes || 0) + (p.asistencias || 0) + (p.robos || 0) +
      (p.bloqueos || 0) + (p.faltas_recibidas || 0)) - (tirosFallados + (p.perdidas || 0) + (p.faltas || 0));

    return {
      numero: j?.numero_camiseta || 0,
      nombre: j?.nombre || '',
      apellido: j?.apellido || '',
      foto_url: j?.foto_url || undefined,
      puntos: p.puntos || 0,
      tl: `${p.tiros_libres_convertidos || 0}/${p.tiros_libres_intentados || 0}`,
      tl_pct: calcPct(p.tiros_libres_convertidos || 0, p.tiros_libres_intentados || 0),
      t2: `${p.tiros_2_convertidos || 0}/${p.tiros_2_intentados || 0}`,
      t2_pct: calcPct(p.tiros_2_convertidos || 0, p.tiros_2_intentados || 0),
      t3: `${p.tiros_3_convertidos || 0}/${p.tiros_3_intentados || 0}`,
      t3_pct: calcPct(p.tiros_3_convertidos || 0, p.tiros_3_intentados || 0),
      reb: p.rebotes || 0,
      ast: p.asistencias || 0,
      rob: p.robos || 0,
      blq: p.bloqueos || 0,
      per: p.perdidas || 0,
      fp: totalFaltas,
      fr: p.faltas_recibidas || 0,
      pir: pir,
      esTitular: p.es_titular || false,
      esCapitan: capitanId === p.jugador_id || (!capitanId && j?.es_capitan) || false,
    };
  };

  const buildEquipoStats = (equipoData: any, puntos: number, parts: any[], capitanId?: string): EquipoStatsSheet => {
    const jugadores = parts.map(p => mapJugador(p, capitanId)).sort((a, b) => b.pir - a.pir);

    const totales = jugadores.reduce((acc, j) => ({
      ...acc,
      puntos: acc.puntos + j.puntos,
      reb: acc.reb + j.reb,
      ast: acc.ast + j.ast,
      rob: acc.rob + j.rob,
      blq: acc.blq + j.blq,
      per: acc.per + j.per,
      fp: acc.fp + j.fp,
      fr: acc.fr + j.fr,
      pir: acc.pir + j.pir,
    }), {
      numero: 0, nombre: '', apellido: '', puntos: 0,
      tl: '', tl_pct: 0, t2: '', t2_pct: 0, t3: '', t3_pct: 0,
      reb: 0, ast: 0, rob: 0, blq: 0, per: 0, fp: 0, fr: 0, pir: 0
    });

    // Calculate total shooting
    const tlConv = parts.reduce((s, p) => s + (p.tiros_libres_convertidos || 0), 0);
    const tlInt = parts.reduce((s, p) => s + (p.tiros_libres_intentados || 0), 0);
    const t2Conv = parts.reduce((s, p) => s + (p.tiros_2_convertidos || 0), 0);
    const t2Int = parts.reduce((s, p) => s + (p.tiros_2_intentados || 0), 0);
    const t3Conv = parts.reduce((s, p) => s + (p.tiros_3_convertidos || 0), 0);
    const t3Int = parts.reduce((s, p) => s + (p.tiros_3_intentados || 0), 0);

    totales.tl = `${tlConv}/${tlInt}`;
    totales.tl_pct = calcPct(tlConv, tlInt);
    totales.t2 = `${t2Conv}/${t2Int}`;
    totales.t2_pct = calcPct(t2Conv, t2Int);
    totales.t3 = `${t3Conv}/${t3Int}`;
    totales.t3_pct = calcPct(t3Conv, t3Int);

    // Find leaders
    const liderPuntos = jugadores.length > 0 ? jugadores.reduce((max, j) => j.puntos > max.puntos ? j : max) : null;
    const liderRebotes = jugadores.length > 0 ? jugadores.reduce((max, j) => j.reb > max.reb ? j : max) : null;
    const liderAsistencias = jugadores.length > 0 ? jugadores.reduce((max, j) => j.ast > max.ast ? j : max) : null;
    const liderFaltasRecibidas = jugadores.length > 0 ? jugadores.reduce((max, j) => j.fr > max.fr ? j : max) : null;

    return {
      nombre: equipoData.nombre,
      nombreCorto: equipoData.nombre_corto || equipoData.nombre,
      puntos,
      jugadores,
      totales,
      mvp: jugadores.length > 0 ? jugadores[0] : null,
      liderPuntos,
      liderRebotes,
      liderAsistencias,
      liderFaltasRecibidas,
    };
  };

  // Type assertions for Supabase nested objects
  const equipoLocal = partido.equipo_local as unknown as { id: string; nombre: string; nombre_corto: string };
  const equipoVisitante = partido.equipo_visitante as unknown as { id: string; nombre: string; nombre_corto: string };

  const partsLocal = (participaciones || []).filter(p => p.equipo_id === equipoLocal.id);
  const partsVisit = (participaciones || []).filter(p => p.equipo_id === equipoVisitante.id);

  const fecha = new Date(partido.fecha + 'T00:00:00').toLocaleDateString('es-AR', {
    day: 'numeric', month: 'long', year: 'numeric'
  });

  return {
    local: buildEquipoStats(equipoLocal, partido.puntos_local, partsLocal, partido.capitan_local_id),
    visitante: buildEquipoStats(equipoVisitante, partido.puntos_visitante, partsVisit, partido.capitan_visitante_id),
    fecha,
  };
}

// Export complete stats (planilla + both team stats)
export async function exportarEstadisticasCompletas(partidoId: string): Promise<boolean> {
  const [datosPlanilla, datosStats] = await Promise.all([
    getDatosPlanilla(partidoId),
    getDatosStats(partidoId),
  ]);

  if (!datosPlanilla || !datosStats) {
    alert('Error al cargar datos del partido');
    return false;
  }

  // Generate all 3 HTML pages
  const htmlPlanilla = generarHTML(datosPlanilla);
  const htmlStatsLocal = generarStatsHTML(datosStats.local, true, datosStats.visitante.nombreCorto, datosStats.fecha);
  const htmlStatsVisit = generarStatsHTML(datosStats.visitante, false, datosStats.local.nombreCorto, datosStats.fecha);

  // Create download links for all 3
  const downloadHTML = (html: string, filename: string) => {
    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const prefix = `${datosPlanilla.local.corto}_vs_${datosPlanilla.visitante.corto}`;

  // Download all 3 files with a small delay
  downloadHTML(htmlPlanilla, `${prefix}_planilla.html`);
  setTimeout(() => downloadHTML(htmlStatsLocal, `${prefix}_stats_${datosPlanilla.local.corto}.html`), 300);
  setTimeout(() => downloadHTML(htmlStatsVisit, `${prefix}_stats_${datosPlanilla.visitante.corto}.html`), 600);

  return true;
}

// Print stats for one team
export async function imprimirStatsEquipo(partidoId: string, esLocal: boolean): Promise<boolean> {
  const datosStats = await getDatosStats(partidoId);
  if (!datosStats) {
    alert('Error al cargar estadísticas');
    return false;
  }

  const equipo = esLocal ? datosStats.local : datosStats.visitante;
  const oponente = esLocal ? datosStats.visitante.nombreCorto : datosStats.local.nombreCorto;
  const html = generarStatsHTML(equipo, esLocal, oponente, datosStats.fecha);

  const ventana = window.open('', '_blank');
  if (!ventana) {
    alert('Habilita las ventanas emergentes para ver las estadísticas');
    return false;
  }

  ventana.document.write(html);
  ventana.document.close();

  return true;
}
