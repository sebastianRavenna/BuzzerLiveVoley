import { logger } from '../../utils/logger';
import { useState, useMemo, useEffect } from 'react';
import { sanitizeForm } from '../../utils/sanitize';
import { restDirect } from '../../services/supabase';
import { uploadJugadorFoto, uploadJugadorCertificado, uploadJugadorDniFoto } from '../../services/storage.service';
import {
  descargarPlantillaJugadores, parsearExcelJugadores, importarJugadores,
  exportarJugadoresFiltrados,
  type JugadorImport, type ImportResult
} from '../../services/excel.service';
import { determinarStatusJugador } from '../../services/categoria.service';
import ImageUpload from '../common/ImageUpload';
import { useGuardedAction } from '../../hooks/useGuardedAction';
import type { Categoria } from '../../types';
import type { AdminTabProps, ClubLocal, JugadorLocal, CategoriaLocal, JugadorCategoriaLocal } from './types';

interface Props extends AdminTabProps {
  jugadores: JugadorLocal[];
  clubes: ClubLocal[];
  categorias: CategoriaLocal[];
  jugadorCategorias: JugadorCategoriaLocal[];
}

export function JugadoresTab({ user, jugadores, clubes, categorias, jugadorCategorias, loadData, showSuccess, showError, showWarning }: Props) {
  const [showJugadorModal, setShowJugadorModal] = useState(false);
  const [editingJugador, setEditingJugador] = useState<JugadorLocal | null>(null);
  const [jugadorForm, setJugadorForm] = useState({ nombre: '', apellido: '', numero_camiseta: '', dni: '', fecha_nacimiento: '', equipo_id: '', categoria_id: '', certificado_medico_url: '', foto_url: '', dni_foto_url: '' });
  const [filtroClub, setFiltroClub] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroActivo, setFiltroActivo] = useState<'' | 'activo' | 'inactivo'>('');
  const [error, setError] = useState<string | null>(null);
  const guard = useGuardedAction();

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Build a map: jugador_id -> categoria_ids from junction table
  const jugadorCategoriasMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const jc of jugadorCategorias) {
      const arr = map.get(jc.jugador_id) || [];
      arr.push(jc.categoria_id);
      map.set(jc.jugador_id, arr);
    }
    return map;
  }, [jugadorCategorias]);

  // Detección automática del status del jugador en el form
  const statusJugadorForm = useMemo(() => {
    if (!jugadorForm.fecha_nacimiento || !jugadorForm.categoria_id) return null;
    const cat = categorias.find(c => c.id === jugadorForm.categoria_id);
    if (!cat) return null;
    return determinarStatusJugador(jugadorForm.fecha_nacimiento, cat as unknown as Categoria);
  }, [jugadorForm.fecha_nacimiento, jugadorForm.categoria_id, categorias]);

  // Helper: detectar si un jugador de la lista es refuerzo
  const esRefuerzoAutoDetect = (j: JugadorLocal): boolean => {
    if (!j.fecha_nacimiento || !j.categoria_id) return false;
    const cat = categorias.find(c => c.id === j.categoria_id);
    if (!cat || !cat.permite_refuerzos) return false;
    const status = determinarStatusJugador(j.fecha_nacimiento, cat as unknown as Categoria);
    return status.status === 'refuerzo';
  };

  // DNI auto-lookup: find existing players with same DNI in the selected club
  const existingByDni = useMemo(() => {
    if (!jugadorForm.dni || jugadorForm.dni.length < 7 || editingJugador || !jugadorForm.equipo_id) return [];
    return jugadores.filter(j => j.dni === jugadorForm.dni && j.activo && j.equipo_id === jugadorForm.equipo_id);
  }, [jugadorForm.dni, jugadorForm.equipo_id, jugadores, editingJugador]);

  // Count active players per categoria for the SELECTED club only
  const jugadoresPorCategoriaEnClub = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!jugadorForm.equipo_id) return counts;
    for (const j of jugadores) {
      if (j.activo && j.categoria_id && j.equipo_id === jugadorForm.equipo_id) {
        counts[j.categoria_id] = (counts[j.categoria_id] || 0) + 1;
      }
    }
    return counts;
  }, [jugadores, jugadorForm.equipo_id]);

  // Auto-fill form when DNI matches an existing player (only for new players)
  useEffect(() => {
    if (existingByDni.length > 0 && !editingJugador) {
      const existing = existingByDni[0];
      setJugadorForm(prev => ({
        ...prev,
        nombre: prev.nombre || existing.nombre,
        apellido: prev.apellido || existing.apellido,
        fecha_nacimiento: prev.fecha_nacimiento || existing.fecha_nacimiento || '',
      }));
    }
  }, [existingByDni, editingJugador]);

  // Import Excel Jugadores
  const [showImportModal, setShowImportModal] = useState(false);
  const [importEquipoId, setImportEquipoId] = useState('');
  const [importPreview, setImportPreview] = useState<JugadorImport[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  // Filtrado por club, categoría (junction table), and activo
  const jugadoresFiltrados = useMemo(() => {
    let filtered = jugadores;
    if (filtroClub) filtered = filtered.filter(j => j.equipo_id === filtroClub);
    if (filtroCategoria) {
      // Use junction table: find jugador_ids that belong to this category
      const idsInCat = new Set<string>();
      for (const jc of jugadorCategorias) {
        if (jc.categoria_id === filtroCategoria) idsInCat.add(jc.jugador_id);
      }
      filtered = filtered.filter(j => idsInCat.has(j.id));
    }
    if (filtroActivo === 'activo') filtered = filtered.filter(j => j.activo);
    if (filtroActivo === 'inactivo') filtered = filtered.filter(j => !j.activo);
    return filtered;
  }, [jugadores, filtroClub, filtroCategoria, filtroActivo, jugadorCategorias]);

  // Categorías activas para el filtro
  const categoriasActivas = categorias.filter(c => c.activa);

  // Clear selection when filters change
  useEffect(() => {
    setSelectedIds(new Set());
  }, [filtroClub, filtroCategoria, filtroActivo]);

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === jugadoresFiltrados.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(jugadoresFiltrados.map(j => j.id)));
    }
  };

  const handleBulkActivate = (activate: boolean) => guard(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!confirm(`¿${activate ? 'Activar' : 'Desactivar'} ${ids.length} jugador${ids.length > 1 ? 'es' : ''}?`)) return;
    let ok = 0;
    for (const id of ids) {
      const res = await restDirect('jugadores', { method: 'PATCH', filters: { id }, body: { activo: activate } });
      if (!res.error) ok++;
    }
    setSelectedIds(new Set());
    showSuccess(`${ok} jugador${ok > 1 ? 'es' : ''} ${activate ? 'activado' : 'desactivado'}${ok > 1 ? 's' : ''}`);
    loadData();
  });

  const openCreateJugador = () => { setEditingJugador(null); setJugadorForm({ nombre: '', apellido: '', numero_camiseta: '', dni: '', fecha_nacimiento: '', equipo_id: '', categoria_id: '', certificado_medico_url: '', foto_url: '', dni_foto_url: '' }); setError(null); setShowJugadorModal(true); };
  const openEditJugador = (j: JugadorLocal) => { setEditingJugador(j); setJugadorForm({ nombre: j.nombre, apellido: j.apellido, numero_camiseta: String(j.numero_camiseta), dni: j.dni || '', fecha_nacimiento: j.fecha_nacimiento || '', equipo_id: j.equipo_id, categoria_id: j.categoria_id || '', certificado_medico_url: j.certificado_medico_url || '', foto_url: j.foto_url || '', dni_foto_url: j.dni_foto_url || '' }); setError(null); setShowJugadorModal(true); };
  const handleSaveJugador = () => guard(async () => {
    if (!user?.organizacion_id) return; setError(null);

    // Validar límite de jugadores en lista de buena fe (por club)
    if (!editingJugador && jugadorForm.categoria_id) {
      const cat = categorias.find(c => c.id === jugadorForm.categoria_id);
      if (cat?.max_jugadores_lista) {
        const count = jugadoresPorCategoriaEnClub[jugadorForm.categoria_id] || 0;
        if (count >= cat.max_jugadores_lista) {
          setError(`La categoría "${cat.nombre}" ya alcanzó el límite de ${cat.max_jugadores_lista} jugadores en la lista para este club`);
          return;
        }
      }
    }

    // Validar categoría + fecha nacimiento usando detección automática
    if (jugadorForm.categoria_id && jugadorForm.fecha_nacimiento) {
      const cat = categorias.find(c => c.id === jugadorForm.categoria_id);
      if (cat) {
        const status = determinarStatusJugador(jugadorForm.fecha_nacimiento, cat as unknown as Categoria);
        if (status.status === 'rechazado') {
          setError(status.motivo || 'No se puede agregar a esta categoría');
          return;
        }
      }
    }

    // Calcular es_refuerzo automáticamente
    const esRefuerzo = statusJugadorForm?.status === 'refuerzo';

    const data = sanitizeForm({ nombre: jugadorForm.nombre, apellido: jugadorForm.apellido, numero_camiseta: parseInt(jugadorForm.numero_camiseta), dni: jugadorForm.dni || null, fecha_nacimiento: jugadorForm.fecha_nacimiento || null, equipo_id: jugadorForm.equipo_id, categoria_id: jugadorForm.categoria_id || null, foto_url: jugadorForm.foto_url || null, es_refuerzo: esRefuerzo });

    // Auto-activation: if editing and all 3 docs present, activate; if new player, stays inactive
    let autoActivate = false;
    if (editingJugador) {
      const hasFoto = !!jugadorForm.foto_url;
      const hasDniFoto = !!jugadorForm.dni_foto_url;
      const hasCert = !!jugadorForm.certificado_medico_url;
      if (hasFoto && hasDniFoto && hasCert && !editingJugador.activo) {
        autoActivate = true;
      }
    }

    let result;
    if (editingJugador) {
      const patchData = autoActivate ? { ...data, activo: true } : data;
      result = await restDirect('jugadores', { method: 'PATCH', filters: { id: editingJugador.id }, body: patchData });
    } else {
      result = await restDirect('jugadores', { method: 'POST', body: { ...data, organizacion_id: user.organizacion_id, activo: false } });
    }
    if (result.error) {
      logger.error('Error:', result.error);
      if (result.error.message?.includes('idx_jugadores_dni_categoria_unico')) {
        setError('Este DNI ya está registrado en otro club para esta misma categoría. Un jugador solo puede estar en un club por categoría.');
      } else {
        setError(result.error.message);
      }
      return;
    }
    if (autoActivate) showSuccess('Jugador guardado y activado (documentación completa)');
    setShowJugadorModal(false); loadData();
  });
  const handleDeleteJugador = (j: JugadorLocal) => guard(async () => {
    if (!confirm(`¿Eliminar definitivamente a "${j.apellido}, ${j.nombre}"?\n\nEsta acción no se puede deshacer.`)) return;
    const result = await restDirect<any[]>('jugadores', { method: 'DELETE', filters: { id: j.id } });
    if (result.error) {
      showError('No se puede eliminar: tiene participaciones en partidos. Use "Baja" en su lugar.');
    } else if (!result.data || (Array.isArray(result.data) && result.data.length === 0)) {
      showError('No se pudo eliminar el jugador. Tiene partidos registrados, use "Baja".');
    } else {
      showSuccess(`Jugador "${j.apellido}, ${j.nombre}" eliminado`);
    }
    loadData();
  });
  const handleUploadFoto = async (file: File) => {
    if (!editingJugador) return { url: null, error: 'Guarda el jugador primero' };
    const result = await uploadJugadorFoto(file, editingJugador.id);
    if (result.url) setJugadorForm(prev => ({ ...prev, foto_url: result.url! }));
    return result;
  };
  const handleUploadCertificado = async (file: File) => {
    if (!editingJugador) return { url: null, error: 'Guarda el jugador primero' };
    const result = await uploadJugadorCertificado(file, editingJugador.id);
    if (result.url) { setJugadorForm(prev => ({ ...prev, certificado_medico_url: result.url! })); showSuccess('Certificado subido'); }
    if (result.error) showError(result.error);
    return result;
  };
  const handleUploadDniFoto = async (file: File) => {
    if (!editingJugador) return { url: null, error: 'Guarda el jugador primero' };
    const result = await uploadJugadorDniFoto(file, editingJugador.id);
    if (result.url) { setJugadorForm(prev => ({ ...prev, dni_foto_url: result.url! })); showSuccess('Foto DNI subida'); }
    if (result.error) showError(result.error);
    return result;
  };

  // IMPORT EXCEL
  const openImportModal = () => { setImportEquipoId(''); setImportPreview([]); setImportResult(null); setShowImportModal(true); };
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    try { setImportPreview(await parsearExcelJugadores(file)); } catch { showError('Error al leer el archivo'); setImportPreview([]); }
  };
  const handleImport = () => guard(async () => {
    if (!user?.organizacion_id || !importEquipoId || importPreview.length === 0) return;
    setImporting(true);
    const result = await importarJugadores(user.organizacion_id, importEquipoId, importPreview);
    setImportResult(result); setImporting(false);
    if (result.success > 0) loadData();
  });
  const handleExport = () => {
    if (!user?.organizacion_id) return;
    const clubNombre = filtroClub ? clubes.find(c => c.id === filtroClub)?.nombre : undefined;
    const catNombre = filtroCategoria ? categorias.find(c => c.id === filtroCategoria)?.nombre : undefined;
    const partes = [clubNombre, catNombre].filter(Boolean);
    const nombreArchivo = partes.length > 0 ? `jugadores_${partes.join('_')}` : 'jugadores_todos';
    exportarJugadoresFiltrados({ organizacion_id: user.organizacion_id, equipo_id: filtroClub || undefined, categoria_id: filtroCategoria || undefined }, nombreArchivo, categorias);
  };

  // Helper to get category names for a jugador from junction table
  const getCatChips = (jugadorId: string) => {
    const catIds = jugadorCategoriasMap.get(jugadorId) || [];
    return catIds.map(cid => categorias.find(c => c.id === cid)).filter(Boolean) as CategoriaLocal[];
  };

  // Suppress unused var warning
  void showWarning;

  return (
    <>
      <div className="mb-3 sm:mb-4 flex flex-wrap gap-2 sm:gap-4 items-center">
        <button onClick={openCreateJugador} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">+ Jugador</button>
        <button onClick={openImportModal} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📥 <span className="hidden sm:inline">Importar</span> Excel</button>
        <button onClick={() => descargarPlantillaJugadores()} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📄 Plantilla</button>
        <select value={filtroClub} onChange={e => setFiltroClub(e.target.value)} className="p-1.5 sm:p-2 bg-gray-700 border border-gray-600 rounded text-white text-xs sm:text-base flex-1 sm:flex-none"><option value="">Todos los clubes</option>{clubes.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        <select value={filtroCategoria} onChange={e => setFiltroCategoria(e.target.value)} className="p-1.5 sm:p-2 bg-gray-700 border border-gray-600 rounded text-white text-xs sm:text-base flex-1 sm:flex-none"><option value="">Todas las categorías</option>{categoriasActivas.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
        <select value={filtroActivo} onChange={e => setFiltroActivo(e.target.value as '' | 'activo' | 'inactivo')} className="p-1.5 sm:p-2 bg-gray-700 border border-gray-600 rounded text-white text-xs sm:text-base flex-1 sm:flex-none"><option value="">Activos e Inactivos</option><option value="activo">Solo Activos</option><option value="inactivo">Solo Inactivos</option></select>
        {(filtroClub || filtroCategoria) && <button onClick={handleExport} className="px-2 sm:px-3 py-1.5 sm:py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs sm:text-sm cursor-pointer">📤 Exportar ({jugadoresFiltrados.length})</button>}
      </div>

      {/* Floating bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="mb-3 p-3 bg-gray-800 border border-gray-600 rounded-lg flex items-center gap-3 sticky top-0 z-10">
          <span className="text-white text-sm font-medium">{selectedIds.size} seleccionado{selectedIds.size > 1 ? 's' : ''}</span>
          <button onClick={() => handleBulkActivate(true)} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded text-xs sm:text-sm font-medium cursor-pointer">Activar ({selectedIds.size})</button>
          <button onClick={() => handleBulkActivate(false)} className="px-3 py-1.5 bg-yellow-600 hover:bg-yellow-700 text-white rounded text-xs sm:text-sm font-medium cursor-pointer">Desactivar ({selectedIds.size})</button>
          <button onClick={() => setSelectedIds(new Set())} className="px-3 py-1.5 bg-gray-600 hover:bg-gray-500 text-white rounded text-xs sm:text-sm cursor-pointer">Cancelar</button>
        </div>
      )}

      <div className="bg-[var(--color-header)] rounded-lg sm:rounded-xl overflow-x-auto">
        <table className="w-full min-w-[700px]">
          <thead className="bg-gray-700">
            <tr>
              <th className="px-2 sm:px-3 py-2 sm:py-3 text-left"><input type="checkbox" checked={jugadoresFiltrados.length > 0 && selectedIds.size === jugadoresFiltrados.length} onChange={toggleSelectAll} className="cursor-pointer" /></th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Foto</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">#</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Nombre</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Club</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Categorías</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">DNI</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Docs</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-left text-gray-300 text-xs sm:text-sm">Estado</th>
              <th className="px-2 sm:px-4 py-2 sm:py-3 text-right text-gray-300 text-xs sm:text-sm">Acc.</th>
            </tr>
          </thead>
          <tbody>{jugadoresFiltrados.map(j => {
            const cats = getCatChips(j.id);
            const docsCount = [j.foto_url, j.dni_foto_url, j.certificado_medico_url].filter(Boolean).length;
            return (
            <tr key={j.id} className={`border-t border-gray-700 hover:bg-gray-700/50 ${!j.activo && 'opacity-60'}`}>
              <td className="px-2 sm:px-3 py-1.5 sm:py-2"><input type="checkbox" checked={selectedIds.has(j.id)} onChange={() => toggleSelect(j.id)} className="cursor-pointer" /></td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2">{j.foto_url ? <img src={j.foto_url} className="w-8 sm:w-10 h-8 sm:h-10 rounded-full object-cover" /> : <div className="w-8 sm:w-10 h-8 sm:h-10 rounded-full bg-gray-600 flex items-center justify-center text-xs sm:text-base">👤</div>}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-white font-bold text-xs sm:text-base">{j.numero_camiseta}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-white text-xs sm:text-base whitespace-nowrap">{j.apellido}, {j.nombre} {esRefuerzoAutoDetect(j) && <span className="text-orange-400 text-xs">(R)</span>}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-400 text-xs sm:text-base">{j.equipo?.nombre_corto}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2">
                <div className="flex flex-wrap gap-1">
                  {cats.length > 0 ? cats.map(c => (
                    <span key={c.id} className="px-1.5 py-0.5 bg-blue-600/30 text-blue-300 rounded text-xs whitespace-nowrap">{c.nombre}</span>
                  )) : <span className="text-gray-500 text-xs">-</span>}
                </div>
              </td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-gray-400 text-xs sm:text-base">{j.dni || '-'}</td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-base">
                <span className={`${docsCount === 3 ? 'text-green-400' : docsCount > 0 ? 'text-yellow-400' : 'text-gray-500'}`}>{docsCount}/3</span>
              </td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2">
                <span className={`px-2 py-0.5 rounded text-xs ${j.activo ? 'bg-green-600' : 'bg-red-600'} text-white`}>{j.activo ? 'Activo' : 'Inactivo'}</span>
              </td>
              <td className="px-2 sm:px-4 py-1.5 sm:py-2 text-right whitespace-nowrap"><button onClick={() => openEditJugador(j)} className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-gray-600 text-white rounded text-xs mr-0.5 sm:mr-1 cursor-pointer">✏️</button><button onClick={() => handleDeleteJugador(j)} className="px-1.5 sm:px-2 py-0.5 sm:py-1 bg-red-600 hover:bg-red-700 text-white rounded text-xs cursor-pointer" title="Eliminar definitivamente">🗑️</button></td>
            </tr>
          );})}</tbody>
        </table>
      </div>

      {/* Modal Jugador */}
      {showJugadorModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 overflow-y-auto"><div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-md w-full my-8">
          <h2 className="text-xl font-bold text-theme mb-4">{editingJugador ? 'Editar' : 'Nuevo'} Jugador</h2>
          <div className="space-y-4">
            {editingJugador && <div className="flex justify-center"><ImageUpload currentUrl={jugadorForm.foto_url} onUpload={handleUploadFoto} placeholder="👤" label="Foto" size="lg" /></div>}
            <div className="grid grid-cols-2 gap-4"><div><label className="block text-gray-300 text-sm mb-1">Nombre *</label><input type="text" value={jugadorForm.nombre} onChange={e => setJugadorForm({...jugadorForm, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div><div><label className="block text-gray-300 text-sm mb-1">Apellido *</label><input type="text" value={jugadorForm.apellido} onChange={e => setJugadorForm({...jugadorForm, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div></div>
            <div className="grid grid-cols-2 gap-4"><div><label className="block text-gray-300 text-sm mb-1">Número *</label><input type="number" value={jugadorForm.numero_camiseta} onChange={e => setJugadorForm({...jugadorForm, numero_camiseta: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" min="0" max="99" /></div><div><label className="block text-gray-300 text-sm mb-1">Club *</label><select value={jugadorForm.equipo_id} onChange={e => setJugadorForm({...jugadorForm, equipo_id: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="">-</option>{clubes.filter(c => c.activo).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></div></div>
            <div className="grid grid-cols-2 gap-4"><div><label className="block text-gray-300 text-sm mb-1">DNI *</label><input type="text" value={jugadorForm.dni} onChange={e => setJugadorForm({...jugadorForm, dni: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={15} /></div><div><label className="block text-gray-300 text-sm mb-1">Fecha Nac. *</label><input type="date" value={jugadorForm.fecha_nacimiento} onChange={e => setJugadorForm({...jugadorForm, fecha_nacimiento: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div></div>
            {/* Categoría se asigna desde la pestaña Categorías, no desde el formulario de jugador */}

            {/* Info: jugador ya registrado en otras categorías */}
            {existingByDni.length > 0 && !editingJugador && (
              <div className="p-3 bg-blue-900/20 border border-blue-700 rounded-lg">
                <span className="text-blue-400 font-medium text-sm">
                  Jugador ya registrado en: {existingByDni.map(j => {
                    const cats2 = getCatChips(j.id);
                    return cats2.map(c => c.nombre).join(', ') || 'sin categoría';
                  }).join('; ')}
                </span>
                <p className="text-gray-400 text-xs mt-1">
                  Los datos se completaron automáticamente.
                </p>
              </div>
            )}

            {/* Documentación: Certificado Médico + Foto DNI */}
            {editingJugador && (
              <div className="p-3 bg-gray-700/50 rounded-lg border border-gray-600 space-y-3">
                <div>
                  <label className="block text-gray-300 text-sm mb-2">📋 Certificado Médico (imagen)</label>
                  <div className="flex items-center gap-3">
                    {jugadorForm.certificado_medico_url ? (
                      <a href={jugadorForm.certificado_medico_url} target="_blank" rel="noopener noreferrer" className="text-green-400 hover:underline text-sm">📎 Ver certificado</a>
                    ) : (
                      <span className="text-gray-500 text-sm">Sin certificado</span>
                    )}
                    <ImageUpload currentUrl={null} onUpload={handleUploadCertificado} placeholder="📄" label="Subir" size="sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-2">🪪 Foto DNI (imagen)</label>
                  <div className="flex items-center gap-3">
                    {jugadorForm.dni_foto_url ? (
                      <a href={jugadorForm.dni_foto_url} target="_blank" rel="noopener noreferrer" className="text-green-400 hover:underline text-sm">📎 Ver DNI</a>
                    ) : (
                      <span className="text-gray-500 text-sm">Sin foto DNI</span>
                    )}
                    <ImageUpload currentUrl={null} onUpload={handleUploadDniFoto} placeholder="🪪" label="Subir" size="sm" />
                  </div>
                </div>
              </div>
            )}

            {/* Indicador automático de status */}
            {statusJugadorForm && (
              <div className={`p-3 rounded-lg border ${statusJugadorForm.status === 'normal' ? 'bg-green-900/20 border-green-700' : statusJugadorForm.status === 'refuerzo' ? 'bg-orange-900/20 border-orange-700' : 'bg-red-900/20 border-red-700'}`}>
                <span className={`font-medium text-sm ${statusJugadorForm.status === 'normal' ? 'text-green-400' : statusJugadorForm.status === 'refuerzo' ? 'text-orange-400' : 'text-red-400'}`}>
                  {statusJugadorForm.status === 'normal' && 'Jugador de categoría'}
                  {statusJugadorForm.status === 'refuerzo' && 'Refuerzo'}
                  {statusJugadorForm.status === 'rechazado' && 'No se puede agregar'}
                </span>
                {statusJugadorForm.motivo && <p className="text-gray-400 text-xs mt-1">{statusJugadorForm.motivo}</p>}
              </div>
            )}
          </div>
          {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
          <div className="flex gap-3 mt-6"><button onClick={() => setShowJugadorModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button><button onClick={handleSaveJugador} disabled={!jugadorForm.nombre || !jugadorForm.apellido || !jugadorForm.equipo_id || !jugadorForm.numero_camiseta} className="flex-1 py-2 bg-[var(--color-primario)] cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">Guardar</button></div>
        </div></div>
      )}

      {/* Modal Import Excel */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-2xl w-full max-h-[90vh] overflow-auto">
            <h2 className="text-xl font-bold text-theme mb-4">📥 Importar Jugadores desde Excel</h2>
            {!importResult ? (
              <div className="space-y-4">
                <div><label className="block text-gray-300 text-sm mb-1">Club destino *</label><select value={importEquipoId} onChange={e => setImportEquipoId(e.target.value)} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="">Seleccionar club...</option>{clubes.filter(c => c.activo).map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select></div>
                <div><label className="block text-gray-300 text-sm mb-1">Archivo Excel (.xlsx)</label><input type="file" accept=".xlsx,.xls" onChange={handleFileSelect} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div>
                {importPreview.length > 0 && (
                  <div>
                    <p className="text-gray-300 text-sm mb-2">Vista previa ({importPreview.length} jugadores):</p>
                    <div className="bg-gray-900 rounded-lg overflow-auto max-h-60">
                      <table className="w-full text-sm"><thead className="bg-gray-700"><tr><th className="px-2 py-1 text-left text-gray-300">#</th><th className="px-2 py-1 text-left text-gray-300">Nombre</th><th className="px-2 py-1 text-left text-gray-300">Apellido</th><th className="px-2 py-1 text-left text-gray-300">DNI</th></tr></thead>
                        <tbody>{importPreview.map((j, i) => (<tr key={i} className="border-t border-gray-700"><td className="px-2 py-1 text-white">{j.numero_camiseta}</td><td className="px-2 py-1 text-white">{j.nombre}</td><td className="px-2 py-1 text-white">{j.apellido}</td><td className="px-2 py-1 text-gray-400">{j.dni || '-'}</td></tr>))}</tbody>
                      </table>
                    </div>
                  </div>
                )}
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setShowImportModal(false)} className="flex-1 py-2 bg-gray-600 cursor-pointer text-white rounded-lg">Cancelar</button>
                  <button onClick={handleImport} disabled={!importEquipoId || importPreview.length === 0 || importing} className="flex-1 py-2 bg-green-600 cursor-pointer disabled:bg-gray-600 text-white rounded-lg font-medium">{importing ? 'Importando...' : `Importar ${importPreview.length} jugadores`}</button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg"><p className="text-green-400 font-medium">{importResult.success} jugadores importados correctamente</p></div>
                {importResult.errors.length > 0 && (<div className="p-4 bg-red-900/30 border border-red-700 rounded-lg"><p className="text-red-400 font-medium mb-2">{importResult.errors.length} errores:</p><ul className="text-red-300 text-sm space-y-1">{importResult.errors.map((e, i) => <li key={i}>Fila {e.row}: {e.error}</li>)}</ul></div>)}
                <button onClick={() => setShowImportModal(false)} className="w-full py-2 bg-[var(--color-primario)] cursor-pointer text-white rounded-lg font-medium">Cerrar</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
