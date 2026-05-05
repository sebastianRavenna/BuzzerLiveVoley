import { useState, useEffect } from 'react';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import { getSancionesClub, presentarDescargo } from '../../services/sancion.service';
import { getInformesClub, presentarDescargoInforme } from '../../services/informe.service';
import type { SancionConDatos, EstadoSancion, InformeConDatos } from '../../types';

interface Props {
  clubId: string;
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
}

const ESTADO_LABELS: Record<EstadoSancion, string> = {
  PENDIENTE_REVISION: 'En revisión',
  NOTIFICADA: 'Requiere respuesta',
  DESCARGO_PRESENTADO: 'Descargo enviado',
  RESUELTA: 'Resuelta',
  CUMPLIDA: 'Cumplida',
  ANULADA: 'Anulada',
};
const ESTADO_COLORS: Record<EstadoSancion, string> = {
  PENDIENTE_REVISION: 'bg-yellow-600',
  NOTIFICADA: 'bg-orange-600',
  DESCARGO_PRESENTADO: 'bg-blue-600',
  RESUELTA: 'bg-red-600',
  CUMPLIDA: 'bg-green-600',
  ANULADA: 'bg-gray-600',
};

const INFORME_ESTADO_LABELS: Record<string, string> = {
  BORRADOR: 'Borrador',
  NOTIFICADO: 'Requiere descargo',
  RESUELTO: 'Resuelto',
  ARCHIVADO: 'Archivado',
};
const INFORME_ESTADO_COLORS: Record<string, string> = {
  BORRADOR: 'bg-gray-600',
  NOTIFICADO: 'bg-orange-600',
  RESUELTO: 'bg-green-600',
  ARCHIVADO: 'bg-gray-500',
};

export function SancionesTab({ clubId, showSuccess, showError }: Props) {
  const [seccion, setSeccion] = useState<'sanciones' | 'informes'>('sanciones');
  const [sanciones, setSanciones] = useState<SancionConDatos[]>([]);
  const [informes, setInformes] = useState<InformeConDatos[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingInformes, setLoadingInformes] = useState(true);
  const [selectedSancion, setSelectedSancion] = useState<SancionConDatos | null>(null);
  const [selectedInforme, setSelectedInforme] = useState<InformeConDatos | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<'detalle' | 'descargo' | 'detalle_informe' | 'descargo_informe'>('detalle');
  const [descargoTexto, setDescargoTexto] = useState('');
  const guard = useGuardedAction();

  useEffect(() => { loadSanciones(); loadInformes(); }, [clubId]);

  const loadSanciones = async () => {
    setLoading(true);
    try {
      const data = await getSancionesClub(clubId);
      setSanciones(data);
    } catch { showError('Error cargando sanciones'); }
    setLoading(false);
  };

  const loadInformes = async () => {
    setLoadingInformes(true);
    try {
      const data = await getInformesClub(clubId);
      setInformes(data);
    } catch { /* informes table may not exist yet */ }
    setLoadingInformes(false);
  };

  const handleDescargo = () => guard(async () => {
    if (!selectedSancion) return;
    if (!descargoTexto.trim()) { showError('Escriba su descargo'); return; }
    await presentarDescargo(selectedSancion.id, descargoTexto.trim(), selectedSancion.descargo);
    showSuccess('Descargo enviado correctamente');
    setShowModal(false);
    loadSanciones();
  });

  const handleDescargoInforme = () => guard(async () => {
    if (!selectedInforme) return;
    if (!descargoTexto.trim()) { showError('Escriba su descargo'); return; }
    const existingDescargo = getClubDescargo(selectedInforme).texto;
    await presentarDescargoInforme(selectedInforme.id, clubId, descargoTexto.trim(), existingDescargo);
    showSuccess('Descargo enviado correctamente');
    setShowModal(false);
    loadInformes();
  });

  const openDetalle = (s: SancionConDatos) => {
    setSelectedSancion(s); setModalMode('detalle'); setShowModal(true);
  };

  const openDescargo = (s: SancionConDatos) => {
    setSelectedSancion(s); setDescargoTexto(''); setModalMode('descargo'); setShowModal(true);
  };

  const openDetalleInforme = (inf: InformeConDatos) => {
    setSelectedInforme(inf); setModalMode('detalle_informe'); setShowModal(true);
  };

  const openDescargoInforme = (inf: InformeConDatos) => {
    setSelectedInforme(inf); setDescargoTexto(''); setModalMode('descargo_informe'); setShowModal(true);
  };

  const nombrePersona = (s: SancionConDatos) =>
    s.jugador ? `${s.jugador.apellido}, ${s.jugador.nombre}${s.jugador.numero_camiseta ? ` (#${s.jugador.numero_camiseta})` : ''}` :
    s.entrenador ? `${s.entrenador.apellido}, ${s.entrenador.nombre} (DT)` : 'Desconocido';

  // Check if this club needs to submit descargo for an informe
  const informeNeedsDescargo = (inf: InformeConDatos): boolean => {
    if (inf.estado !== 'NOTIFICADO') return false;
    if (inf.equipo_1_id === clubId && !inf.descargo_equipo_1) return true;
    if (inf.equipo_2_id === clubId && !inf.descargo_equipo_2) return true;
    return false;
  };

  // Check if this club can add more descargo (informe is NOTIFICADO and club is involved)
  const informeCanAddDescargo = (inf: InformeConDatos): boolean => {
    if (inf.estado !== 'NOTIFICADO') return false;
    return inf.equipo_1_id === clubId || inf.equipo_2_id === clubId;
  };

  // Get this club's descargo for an informe
  const getClubDescargo = (inf: InformeConDatos): { texto: string | null; fecha: string | null } => {
    if (inf.equipo_1_id === clubId) return { texto: inf.descargo_equipo_1 || null, fecha: inf.fecha_descargo_equipo_1 || null };
    if (inf.equipo_2_id === clubId) return { texto: inf.descargo_equipo_2 || null, fecha: inf.fecha_descargo_equipo_2 || null };
    return { texto: null, fecha: null };
  };

  const informesPendientes = informes.filter(informeNeedsDescargo).length;

  // Group: active (need attention) first, then historical
  const activas = sanciones.filter(s => ['NOTIFICADA', 'DESCARGO_PRESENTADO', 'RESUELTA', 'PENDIENTE_REVISION'].includes(s.estado));
  const historicas = sanciones.filter(s => ['CUMPLIDA', 'ANULADA'].includes(s.estado));

  return (
    <>
      {/* Section toggle */}
      <div className="flex gap-2 mb-4">
        <button onClick={() => setSeccion('sanciones')} className={`px-4 py-2 rounded-lg text-sm font-medium ${seccion === 'sanciones' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300'}`}>
          Sanciones
        </button>
        <button onClick={() => setSeccion('informes')} className={`px-4 py-2 rounded-lg text-sm font-medium ${seccion === 'informes' ? 'bg-[var(--color-primario)] text-white' : 'bg-gray-700 text-gray-300'}`}>
          Informes{informesPendientes > 0 ? ` (${informesPendientes})` : ''}
        </button>
      </div>

      {/* ==================== SANCIONES SECTION ==================== */}
      {seccion === 'sanciones' && (
        <>
          {loading ? (
            <div className="text-gray-400 text-center py-8">Cargando sanciones...</div>
          ) : sanciones.length === 0 ? (
            <div className="text-gray-400 text-center py-8">No hay sanciones para este club</div>
          ) : (
            <>
              {/* Active sanctions */}
              {activas.length > 0 && (
                <div className="mb-6">
                  <h3 className="text-white font-medium mb-3 text-sm sm:text-base">Sanciones Activas</h3>
                  <div className="space-y-2">
                    {activas.map(s => (
                      <div key={s.id} className="bg-[var(--color-header)] rounded-lg p-3 sm:p-4 border-l-4"
                        style={{ borderLeftColor: s.estado === 'NOTIFICADA' ? '#f97316' : s.estado === 'RESUELTA' ? '#dc2626' : '#6b7280' }}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${ESTADO_COLORS[s.estado]}`}>
                                {ESTADO_LABELS[s.estado]}
                              </span>
                              <span className="text-gray-400 text-xs">
                                {s.partidos_cumplidos}/{s.partidos_sancion} fechas cumplidas
                              </span>
                            </div>
                            <p className="text-white font-medium text-sm">{nombrePersona(s)}</p>
                            <p className="text-gray-400 text-xs truncate">{s.motivo}</p>
                            {s.estado === 'NOTIFICADA' && s.plazo_descargo && (
                              <p className="text-orange-400 text-xs mt-1">Plazo descargo: {s.plazo_descargo}</p>
                            )}
                          </div>
                          <div className="flex flex-col gap-1 flex-shrink-0">
                            <button onClick={() => openDetalle(s)} className="px-2 py-1 bg-gray-600 text-white rounded text-xs">Ver</button>
                            {(s.estado === 'NOTIFICADA' || s.estado === 'DESCARGO_PRESENTADO') && (
                              <button onClick={() => openDescargo(s)} className="px-2 py-1 bg-orange-600 text-white rounded text-xs">{s.descargo ? 'Agregar' : 'Descargo'}</button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Historical */}
              {historicas.length > 0 && (
                <div>
                  <h3 className="text-gray-400 font-medium mb-3 text-sm">Historial</h3>
                  <div className="space-y-2">
                    {historicas.map(s => (
                      <div key={s.id} className="bg-[var(--color-header)] rounded-lg p-3 opacity-70">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${ESTADO_COLORS[s.estado]}`}>
                                {ESTADO_LABELS[s.estado]}
                              </span>
                            </div>
                            <p className="text-white text-sm">{nombrePersona(s)} - {s.motivo}</p>
                          </div>
                          <button onClick={() => openDetalle(s)} className="px-2 py-1 bg-gray-600 text-white rounded text-xs flex-shrink-0">Ver</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ==================== INFORMES SECTION ==================== */}
      {seccion === 'informes' && (
        <>
          {loadingInformes ? (
            <div className="text-gray-400 text-center py-8">Cargando informes...</div>
          ) : informes.length === 0 ? (
            <div className="text-gray-400 text-center py-8">No hay informes arbitrales para este club</div>
          ) : (
            <div className="space-y-3">
              {informes.map(inf => {
                const needsDescargo = informeNeedsDescargo(inf);
                const descargo = getClubDescargo(inf);
                return (
                  <div key={inf.id} className={`bg-[var(--color-header)] rounded-lg p-3 sm:p-4 border-l-4`}
                    style={{ borderLeftColor: needsDescargo ? '#f97316' : inf.estado === 'RESUELTO' ? '#16a34a' : '#6b7280' }}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${INFORME_ESTADO_COLORS[inf.estado] || 'bg-gray-600'}`}>
                            {needsDescargo ? 'Requiere descargo' : descargo.texto ? 'Descargo enviado' : INFORME_ESTADO_LABELS[inf.estado] || inf.estado}
                          </span>
                        </div>
                        <p className="text-white font-medium text-sm">{inf.titulo}</p>
                        {inf.partido && (
                          <p className="text-gray-400 text-xs">
                            {inf.partido.equipo_local?.nombre_corto} vs {inf.partido.equipo_visitante?.nombre_corto}
                            {inf.partido.fecha ? ` (${inf.partido.fecha})` : ''}
                          </p>
                        )}
                        {needsDescargo && inf.plazo_descargo && (
                          <p className="text-orange-400 text-xs mt-1">Plazo descargo: {inf.plazo_descargo}</p>
                        )}
                      </div>
                      <div className="flex flex-col gap-1 flex-shrink-0">
                        <button onClick={() => openDetalleInforme(inf)} className="px-2 py-1 bg-gray-600 text-white rounded text-xs">Ver</button>
                        {informeCanAddDescargo(inf) && (
                          <button onClick={() => openDescargoInforme(inf)} className="px-2 py-1 bg-orange-600 text-white rounded text-xs">{descargo.texto ? 'Agregar' : 'Descargo'}</button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ==================== MODALS ==================== */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full max-h-[90vh] overflow-auto">

            {/* SANCION DETALLE */}
            {modalMode === 'detalle' && selectedSancion && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Detalle de Sanción</h2>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between"><span className="text-gray-400">Estado:</span><span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${ESTADO_COLORS[selectedSancion.estado]}`}>{ESTADO_LABELS[selectedSancion.estado]}</span></div>
                  <div className="flex justify-between"><span className="text-gray-400">Persona:</span><span className="text-white">{nombrePersona(selectedSancion)}</span></div>
                  {selectedSancion.categoria && <div className="flex justify-between"><span className="text-gray-400">Categoría:</span><span className="text-white">{selectedSancion.categoria.nombre}</span></div>}
                  <div className="flex justify-between"><span className="text-gray-400">Fechas:</span><span className="text-white">{selectedSancion.partidos_cumplidos} / {selectedSancion.partidos_sancion}</span></div>
                  <div><span className="text-gray-400">Motivo:</span><p className="text-white mt-1">{selectedSancion.motivo}</p></div>
                  {selectedSancion.notificacion_texto && (
                    <div className="p-3 bg-blue-900/30 border border-blue-700 rounded">
                      <span className="text-blue-300 text-xs font-medium">Imputación de la asociación:</span>
                      <p className="text-white mt-1">{selectedSancion.notificacion_texto}</p>
                    </div>
                  )}
                  {selectedSancion.plazo_descargo && <div className="flex justify-between"><span className="text-gray-400">Plazo descargo:</span><span className="text-white">{selectedSancion.plazo_descargo}</span></div>}
                  {selectedSancion.descargo && (
                    <div className="p-3 bg-orange-900/30 border border-orange-700 rounded">
                      <span className="text-orange-300 text-xs font-medium">Descargo presentado:</span>
                      <p className="text-white mt-1">{selectedSancion.descargo}</p>
                    </div>
                  )}
                  {selectedSancion.resolucion && (
                    <div className="p-3 bg-green-900/30 border border-green-700 rounded">
                      <span className="text-green-300 text-xs font-medium">Resolución:</span>
                      <p className="text-white mt-1">{selectedSancion.resolucion}</p>
                    </div>
                  )}
                  {selectedSancion.partido && (
                    <div className="flex justify-between"><span className="text-gray-400">Partido:</span><span className="text-white">{selectedSancion.partido.equipo_local?.nombre_corto} vs {selectedSancion.partido.equipo_visitante?.nombre_corto} ({selectedSancion.partido.fecha})</span></div>
                  )}
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cerrar</button>
                  {(selectedSancion.estado === 'NOTIFICADA' || selectedSancion.estado === 'DESCARGO_PRESENTADO') && (
                    <button onClick={() => { setDescargoTexto(''); setModalMode('descargo'); }} className="flex-1 py-2 bg-orange-600 text-white rounded-lg font-medium cursor-pointer">
                      {selectedSancion.descargo ? 'Agregar al Descargo' : 'Presentar Descargo'}
                    </button>
                  )}
                </div>
              </>
            )}

            {/* SANCION DESCARGO */}
            {modalMode === 'descargo' && selectedSancion && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Presentar Descargo</h2>
                <div className="bg-gray-800 rounded-lg p-3 mb-4">
                  <p className="text-white font-medium">{nombrePersona(selectedSancion)}</p>
                  <p className="text-gray-400 text-sm mt-1">{selectedSancion.motivo}</p>
                  {selectedSancion.notificacion_texto && (
                    <div className="mt-2 p-2 bg-blue-900/30 rounded">
                      <p className="text-blue-300 text-xs font-medium">Imputación:</p>
                      <p className="text-gray-200 text-sm">{selectedSancion.notificacion_texto}</p>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Su descargo *</label>
                  <textarea value={descargoTexto} onChange={e => setDescargoTexto(e.target.value)}
                    className="w-full p-3 bg-gray-700 border border-gray-600 rounded text-white" rows={6} maxLength={2000}
                    placeholder="Escriba aquí la defensa del club..." />
                  <p className="text-gray-500 text-xs mt-1">{descargoTexto.length}/2000 caracteres</p>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setModalMode('detalle')} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Volver</button>
                  <button onClick={handleDescargo} disabled={!descargoTexto.trim()} className="flex-1 py-2 bg-orange-600 disabled:bg-gray-600 text-white rounded-lg font-medium cursor-pointer">Enviar Descargo</button>
                </div>
              </>
            )}

            {/* INFORME DETALLE */}
            {modalMode === 'detalle_informe' && selectedInforme && (() => {
              const descargo = getClubDescargo(selectedInforme);
              return (
                <>
                  <h2 className="text-xl font-bold text-theme mb-4">Detalle de Informe</h2>
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-400">Estado:</span>
                      <span className={`px-2 py-0.5 rounded text-xs font-medium text-theme ${INFORME_ESTADO_COLORS[selectedInforme.estado] || 'bg-gray-600'}`}>
                        {INFORME_ESTADO_LABELS[selectedInforme.estado] || selectedInforme.estado}
                      </span>
                    </div>
                    {selectedInforme.arbitro_nombre && (
                      <div className="flex justify-between"><span className="text-gray-400">Juez:</span><span className="text-white">{selectedInforme.arbitro_nombre}</span></div>
                    )}
                    {selectedInforme.partido && (
                      <div className="flex justify-between">
                        <span className="text-gray-400">Partido:</span>
                        <span className="text-white">
                          {selectedInforme.partido.equipo_local?.nombre_corto} {selectedInforme.partido.sets_local ?? ''} - {selectedInforme.partido.sets_visitante ?? ''} {selectedInforme.partido.equipo_visitante?.nombre_corto}
                          {selectedInforme.partido.fecha ? ` (${selectedInforme.partido.fecha})` : ''}
                        </span>
                      </div>
                    )}
                    {selectedInforme.equipo_1 && (
                      <div className="flex justify-between"><span className="text-gray-400">Club 1:</span><span className="text-white">{selectedInforme.equipo_1.nombre_corto}</span></div>
                    )}
                    {selectedInforme.equipo_2 && (
                      <div className="flex justify-between"><span className="text-gray-400">Club 2:</span><span className="text-white">{selectedInforme.equipo_2.nombre_corto}</span></div>
                    )}
                    <div>
                      <span className="text-gray-400">Descripción:</span>
                      <p className="text-white mt-1 whitespace-pre-wrap">{selectedInforme.descripcion}</p>
                    </div>
                    {selectedInforme.plazo_descargo && (
                      <div className="flex justify-between"><span className="text-gray-400">Plazo descargo:</span><span className="text-white">{selectedInforme.plazo_descargo}</span></div>
                    )}
                    {descargo.texto && (
                      <div className="p-3 bg-orange-900/30 border border-orange-700 rounded">
                        <span className="text-orange-300 text-xs font-medium">Su descargo:</span>
                        <p className="text-white mt-1 whitespace-pre-wrap">{descargo.texto}</p>
                        {descargo.fecha && <p className="text-gray-500 text-xs mt-1">Enviado: {new Date(descargo.fecha).toLocaleString('es-AR')}</p>}
                      </div>
                    )}
                    {selectedInforme.resolucion && (
                      <div className="p-3 bg-green-900/30 border border-green-700 rounded">
                        <span className="text-green-300 text-xs font-medium">Resolución:</span>
                        <p className="text-white mt-1 whitespace-pre-wrap">{selectedInforme.resolucion}</p>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-3 mt-6">
                    <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cerrar</button>
                    {informeCanAddDescargo(selectedInforme) && (
                      <button onClick={() => { setDescargoTexto(''); setModalMode('descargo_informe'); }} className="flex-1 py-2 bg-orange-600 text-white rounded-lg font-medium cursor-pointer">
                        {descargo.texto ? 'Agregar al Descargo' : 'Presentar Descargo'}
                      </button>
                    )}
                  </div>
                </>
              );
            })()}

            {/* INFORME DESCARGO */}
            {modalMode === 'descargo_informe' && selectedInforme && (
              <>
                <h2 className="text-xl font-bold text-theme mb-4">Presentar Descargo</h2>
                <div className="bg-gray-800 rounded-lg p-3 mb-4">
                  <p className="text-white font-medium">{selectedInforme.titulo}</p>
                  <p className="text-gray-400 text-sm mt-1 whitespace-pre-wrap line-clamp-4">{selectedInforme.descripcion}</p>
                  {selectedInforme.plazo_descargo && (
                    <p className="text-orange-400 text-xs mt-2">Plazo: {selectedInforme.plazo_descargo}</p>
                  )}
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1">Su descargo *</label>
                  <textarea value={descargoTexto} onChange={e => setDescargoTexto(e.target.value)}
                    className="w-full p-3 bg-gray-700 border border-gray-600 rounded text-white" rows={6} maxLength={2000}
                    placeholder="Escriba aquí el descargo del club ante este informe..." />
                  <p className="text-gray-500 text-xs mt-1">{descargoTexto.length}/2000 caracteres</p>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setModalMode('detalle_informe')} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Volver</button>
                  <button onClick={handleDescargoInforme} disabled={!descargoTexto.trim()} className="flex-1 py-2 bg-orange-600 disabled:bg-gray-600 text-white rounded-lg font-medium cursor-pointer">Enviar Descargo</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
