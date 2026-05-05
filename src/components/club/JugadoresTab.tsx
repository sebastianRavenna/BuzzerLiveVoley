import { useState, useEffect, useMemo } from 'react';
import { restDirect } from '../../services/supabase';
import { uploadJugadorFoto, uploadJugadorCertificado, uploadJugadorDniFoto } from '../../services/storage.service';
import { sanitizeForm } from '../../utils/sanitize';
import { determinarStatusJugador } from '../../services/categoria.service';
import {
  descargarPlantillaJugadores, parsearExcelJugadores, importarJugadores,
  exportarJugadoresFiltrados,
  type JugadorImport, type ImportResult
} from '../../services/excel.service';
import ImageUpload from '../common/ImageUpload';
import type { Categoria } from '../../types';
import type { Jugador, CategoriaLocal, JugadorCategoria } from './types';

interface Props {
  jugadores: Jugador[];
  jugadorCategorias: JugadorCategoria[];
  clubId: string;
  organizacionId: string;
  realClubId?: string | null;
  orgSlug?: string;
  loadData: () => void;
  showSuccess: (msg: string) => void;
  showError: (msg: string) => void;
}

const posiciones = ['Base', 'Escolta', 'Alero', 'Ala-Pivot', 'Pivot'];

export function JugadoresTab({ jugadores, jugadorCategorias, clubId, organizacionId, realClubId, orgSlug, loadData, showSuccess, showError }: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Jugador | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [categorias, setCategorias] = useState<CategoriaLocal[]>([]);
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [filtroActivo, setFiltroActivo] = useState<'' | 'activo' | 'inactivo'>('');
  const [form, setForm] = useState({
    nombre: '', apellido: '', numero_camiseta: '', dni: '', fecha_nacimiento: '',
    telefono: '', email: '', posicion: '', altura: '', peso: '', categoria_id: ''
  });

  // Import Excel
  const [showImportModal, setShowImportModal] = useState(false);
  const [importPreview, setImportPreview] = useState<JugadorImport[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    restDirect<CategoriaLocal[]>('categorias', {
      method: 'GET', select: '*',
      filters: { organizacion_id: organizacionId, activa: true },
      order: { column: 'nombre', ascending: true },
    }).then(res => setCategorias(res.data || []));
  }, [organizacionId]);

  // Build jugador -> categorias map from junction table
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
    if (!form.fecha_nacimiento || !form.categoria_id) return null;
    const cat = categorias.find(c => c.id === form.categoria_id);
    if (!cat) return null;
    return determinarStatusJugador(form.fecha_nacimiento, cat as unknown as Categoria);
  }, [form.fecha_nacimiento, form.categoria_id, categorias]);

  // DNI auto-lookup: find existing players with same DNI in this club
  const existingByDni = useMemo(() => {
    if (!form.dni || form.dni.length < 7 || editing) return [];
    return jugadores.filter(j => j.dni === form.dni && j.activo);
  }, [form.dni, jugadores, editing]);

  // Auto-fill form when DNI matches an existing player (only for new players)
  useEffect(() => {
    if (existingByDni.length > 0 && !editing) {
      const existing = existingByDni[0];
      setForm(prev => ({
        ...prev,
        nombre: prev.nombre || existing.nombre,
        apellido: prev.apellido || existing.apellido,
        fecha_nacimiento: prev.fecha_nacimiento || existing.fecha_nacimiento || '',
        telefono: prev.telefono || existing.telefono || '',
        email: prev.email || existing.email || '',
        posicion: prev.posicion || existing.posicion || '',
        altura: prev.altura || existing.altura?.toString() || '',
        peso: prev.peso || existing.peso?.toString() || '',
      }));
    }
  }, [existingByDni, editing]);

  // Filtrado por categoría (junction table) and activo
  const jugadoresFiltrados = useMemo(() => {
    let filtered = jugadores;
    if (filtroCategoria) {
      const idsInCat = new Set<string>();
      for (const jc of jugadorCategorias) {
        if (jc.categoria_id === filtroCategoria) idsInCat.add(jc.jugador_id);
      }
      filtered = filtered.filter(j => idsInCat.has(j.id));
    }
    if (filtroActivo === 'activo') filtered = filtered.filter(j => j.activo);
    if (filtroActivo === 'inactivo') filtered = filtered.filter(j => !j.activo);
    return filtered;
  }, [jugadores, filtroCategoria, filtroActivo, jugadorCategorias]);

  const getCatChips = (jugadorId: string) => {
    const catIds = jugadorCategoriasMap.get(jugadorId) || [];
    return catIds.map(cid => categorias.find(c => c.id === cid)).filter(Boolean) as CategoriaLocal[];
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ nombre: '', apellido: '', numero_camiseta: '', dni: '', fecha_nacimiento: '', telefono: '', email: '', posicion: '', altura: '', peso: '', categoria_id: '' });
    setError(null);
    setShowModal(true);
  };

  const openEdit = (j: Jugador) => {
    setEditing(j);
    setForm({
      nombre: j.nombre, apellido: j.apellido, numero_camiseta: j.numero_camiseta.toString(),
      dni: j.dni || '', fecha_nacimiento: j.fecha_nacimiento || '', telefono: j.telefono || '',
      email: j.email || '', posicion: j.posicion || '', altura: j.altura?.toString() || '',
      peso: j.peso?.toString() || '', categoria_id: j.categoria_id || '',
    });
    setError(null);
    setShowModal(true);
  };

  const handleSave = async () => {
    setError(null);
    if (!form.dni) { setError('El DNI es obligatorio'); return; }
    if (!form.fecha_nacimiento) { setError('La fecha de nacimiento es obligatoria'); return; }

    if (form.categoria_id && form.fecha_nacimiento) {
      const cat = categorias.find(c => c.id === form.categoria_id);
      if (cat) {
        const status = determinarStatusJugador(form.fecha_nacimiento, cat as unknown as Categoria);
        if (status.status === 'rechazado') { setError(status.motivo || 'No se puede agregar a esta categoría'); return; }
      }
    }

    const data = sanitizeForm({
      nombre: form.nombre, apellido: form.apellido, numero_camiseta: parseInt(form.numero_camiseta),
      dni: form.dni, fecha_nacimiento: form.fecha_nacimiento,
      telefono: form.telefono || null, email: form.email || null, posicion: form.posicion || null,
      altura: form.altura ? parseFloat(form.altura) : null, peso: form.peso ? parseFloat(form.peso) : null,
      categoria_id: form.categoria_id || null,
    });

    // Auto-activation: if editing and all 3 docs present and currently inactive, activate
    let autoActivate = false;
    if (editing) {
      const hasFoto = !!editing.foto_url;
      const hasDniFoto = !!editing.dni_foto_url;
      const hasCert = !!editing.certificado_medico_url;
      if (hasFoto && hasDniFoto && hasCert && !editing.activo) {
        autoActivate = true;
      }
    }

    let result;
    if (editing) {
      const patchData = autoActivate ? { ...data, activo: true } : data;
      result = await restDirect('jugadores', { method: 'PATCH', filters: { id: editing.id }, body: patchData });
    } else {
      result = await restDirect('jugadores', { method: 'POST', body: { ...data, equipo_id: clubId, organizacion_id: organizacionId, activo: false } });
    }
    if (result.error) {
      if (result.error.message?.includes('idx_jugadores_dni_categoria_unico')) {
        setError('Este DNI ya está registrado en otro club para esta misma categoría. Un jugador solo puede estar en un club por categoría.');
      } else {
        setError(result.error.message);
      }
      return;
    }
    setShowModal(false);
    showSuccess(editing ? (autoActivate ? 'Jugador actualizado y activado (documentación completa)' : 'Jugador actualizado') : 'Jugador creado');
    loadData();
  };

  const handleUploadFoto = async (file: File) => {
    if (!editing) return { url: null, error: 'Guarda el jugador primero' };
    const result = await uploadJugadorFoto(file, editing.id);
    if (result.url) { showSuccess('Foto subida'); loadData(); }
    if (result.error) showError(result.error);
    return result;
  };

  const handleUploadCertificado = async (file: File) => {
    if (!editing) return { url: null, error: 'Guarda el jugador primero' };
    const result = await uploadJugadorCertificado(file, editing.id);
    if (result.url) { showSuccess('Certificado subido'); loadData(); }
    if (result.error) showError(result.error);
    return result;
  };

  const handleUploadDniFoto = async (file: File) => {
    if (!editing) return { url: null, error: 'Guarda el jugador primero' };
    const result = await uploadJugadorDniFoto(file, editing.id);
    if (result.url) { showSuccess('Foto DNI subida'); loadData(); }
    if (result.error) showError(result.error);
    return result;
  };

  // IMPORT EXCEL
  const openImportModal = () => { setImportPreview([]); setImportResult(null); setShowImportModal(true); };
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return;
    try { setImportPreview(await parsearExcelJugadores(file)); } catch { showError('Error al leer el archivo'); setImportPreview([]); }
  };
  const handleImport = async () => {
    if (importPreview.length === 0) return;
    setImporting(true);
    const result = await importarJugadores(organizacionId, clubId, importPreview);
    setImportResult(result); setImporting(false);
    if (result.success > 0) { showSuccess(`${result.success} jugadores importados`); loadData(); }
  };
  const handleExport = () => {
    const catNombre = filtroCategoria ? categorias.find(c => c.id === filtroCategoria)?.nombre : undefined;
    const nombreArchivo = catNombre ? `jugadores_${catNombre}` : 'jugadores';
    exportarJugadoresFiltrados({ organizacion_id: organizacionId, equipo_id: clubId, categoria_id: filtroCategoria || undefined }, nombreArchivo, categorias);
  };

  return (
    <>
      <div className="mb-3 sm:mb-4 flex flex-wrap gap-2 sm:gap-3 items-center">
        <button onClick={openCreate} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium text-xs sm:text-base cursor-pointer">+ Jugador</button>
        <button onClick={openImportModal} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📥 Excel</button>
        <button onClick={() => descargarPlantillaJugadores()} className="px-3 sm:px-4 py-1.5 sm:py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg text-xs sm:text-base font-medium cursor-pointer">📄 Plantilla</button>
        {categorias.length > 0 && (
          <select value={filtroCategoria} onChange={e => setFiltroCategoria(e.target.value)} className="p-1.5 sm:p-2 bg-gray-700 border border-gray-600 rounded text-white text-xs sm:text-base flex-1 sm:flex-none">
            <option value="">Todas las categorías</option>
            {categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
        <select value={filtroActivo} onChange={e => setFiltroActivo(e.target.value as '' | 'activo' | 'inactivo')} className="p-1.5 sm:p-2 bg-gray-700 border border-gray-600 rounded text-white text-xs sm:text-base flex-1 sm:flex-none">
          <option value="">Activos e Inactivos</option>
          <option value="activo">Solo Activos</option>
          <option value="inactivo">Solo Inactivos</option>
        </select>
        <button onClick={handleExport} className="px-2 sm:px-3 py-1.5 sm:py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs sm:text-sm cursor-pointer">📤 Exportar ({jugadoresFiltrados.length})</button>
        {realClubId && orgSlug && (
          <button
            onClick={() => {
              const link = `${window.location.origin}/${orgSlug}/inscripcion/${realClubId}`;
              navigator.clipboard.writeText(link).then(
                () => showSuccess('Link de inscripción copiado'),
                () => showError('No se pudo copiar el link')
              );
            }}
            className="px-2 sm:px-3 py-1.5 sm:py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs sm:text-sm font-medium cursor-pointer"
            title="Copiar link de inscripción para jugadores"
          >
            🔗 Link Inscripción
          </button>
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden sm:block bg-[var(--color-header)] rounded-xl overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-700">
            <tr>
              <th className="px-4 py-3 text-left text-gray-300 text-sm">#</th>
              <th className="px-4 py-3 text-left text-gray-300 text-sm">Nombre</th>
              <th className="px-4 py-3 text-left text-gray-300 text-sm">Posición</th>
              <th className="px-4 py-3 text-left text-gray-300 text-sm">Categorías</th>
              <th className="px-4 py-3 text-left text-gray-300 text-sm">DNI</th>
              <th className="px-4 py-3 text-left text-gray-300 text-sm">Docs</th>
              <th className="px-4 py-3 text-left text-gray-300 text-sm">Estado</th>
              <th className="px-4 py-3 text-right text-gray-300 text-sm">Acciones</th>
            </tr>
          </thead>
          <tbody>
            {jugadoresFiltrados.map(j => {
              const cats = getCatChips(j.id);
              const docsCount = [j.foto_url, j.dni_foto_url, j.certificado_medico_url].filter(Boolean).length;
              return (
              <tr key={j.id} className={`border-t border-gray-700 hover:bg-gray-700/50 ${!j.activo && 'opacity-60'}`}>
                <td className="px-4 py-3 text-white font-bold">{j.numero_camiseta}</td>
                <td className="px-4 py-3 text-white">{j.apellido}, {j.nombre}</td>
                <td className="px-4 py-3 text-gray-400">{j.posicion || '-'}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {cats.length > 0 ? cats.map(c => (
                      <span key={c.id} className="px-1.5 py-0.5 bg-blue-600/30 text-blue-300 rounded text-xs whitespace-nowrap">{c.nombre}</span>
                    )) : <span className="text-gray-500 text-xs">-</span>}
                  </div>
                </td>
                <td className="px-4 py-3 text-gray-400">{j.dni || '-'}</td>
                <td className="px-4 py-3">
                  <span className={`text-xs ${docsCount === 3 ? 'text-green-400' : docsCount > 0 ? 'text-yellow-400' : 'text-gray-500'}`}>{docsCount}/3</span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs ${j.activo ? 'bg-green-600' : 'bg-red-600'} text-white`}>{j.activo ? 'Activo' : 'Inactivo'}</span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => openEdit(j)} className="px-2 py-1 bg-gray-600 hover:bg-gray-500 text-white rounded text-xs cursor-pointer">Editar</button>
                </td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="sm:hidden space-y-2">
        {jugadoresFiltrados.map(j => {
          const cats = getCatChips(j.id);
          const docsCount = [j.foto_url, j.dni_foto_url, j.certificado_medico_url].filter(Boolean).length;
          return (
          <div key={j.id} className={`bg-[var(--color-header)] rounded-xl p-3 ${!j.activo && 'opacity-60'}`}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold text-theme bg-gray-700 px-2 py-1 rounded">{j.numero_camiseta}</span>
                <div>
                  <div className="text-white font-medium text-sm">{j.apellido}, {j.nombre}</div>
                  <div className="text-gray-400 text-xs">{j.posicion || 'Sin posición'}</div>
                </div>
              </div>
              <span className={`px-2 py-0.5 rounded text-xs ${j.activo ? 'bg-green-600' : 'bg-red-600'} text-white`}>{j.activo ? 'Activo' : 'Inactivo'}</span>
            </div>
            {cats.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-2">
                {cats.map(c => (
                  <span key={c.id} className="px-1.5 py-0.5 bg-blue-600/30 text-blue-300 rounded text-xs">{c.nombre}</span>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between">
              <div className="text-xs">
                <span className={`${docsCount === 3 ? 'text-green-400' : docsCount > 0 ? 'text-yellow-400' : 'text-gray-500'}`}>Docs: {docsCount}/3</span>
              </div>
              <button onClick={() => openEdit(j)} className="px-2 py-1 bg-gray-600 hover:bg-gray-500 text-white rounded text-xs cursor-pointer">Editar</button>
            </div>
          </div>
        );})}
      </div>

      {/* Modal Crear/Editar */}
      {showModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-lg w-full my-8">
            <h2 className="text-xl font-bold text-theme mb-4">{editing ? 'Editar Jugador' : 'Nuevo Jugador'}</h2>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-gray-300 text-sm mb-1">Nombre *</label><input type="text" value={form.nombre} onChange={(e) => setForm({...form, nombre: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div>
                <div><label className="block text-gray-300 text-sm mb-1">Apellido *</label><input type="text" value={form.apellido} onChange={(e) => setForm({...form, apellido: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={100} /></div>
              </div>
              {editing && (
                <div className="flex justify-center mb-2">
                  <ImageUpload currentUrl={editing.foto_url} onUpload={handleUploadFoto} placeholder="👤" label="Foto" size="md" />
                </div>
              )}
              <div className="grid grid-cols-3 gap-4">
                <div><label className="block text-gray-300 text-sm mb-1">Número *</label><input type="number" value={form.numero_camiseta} onChange={(e) => setForm({...form, numero_camiseta: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" min="0" max="99" /></div>
                <div><label className="block text-gray-300 text-sm mb-1">DNI *</label><input type="text" value={form.dni} onChange={(e) => setForm({...form, dni: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="12345678" maxLength={15} /></div>
                <div><label className="block text-gray-300 text-sm mb-1">Fecha Nac. *</label><input type="date" value={form.fecha_nacimiento} onChange={(e) => setForm({...form, fecha_nacimiento: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div>
              </div>

              {/* Info: jugador ya registrado en otras categorías */}
              {existingByDni.length > 0 && !editing && (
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
              <div className="grid grid-cols-3 gap-4">
                <div><label className="block text-gray-300 text-sm mb-1">Posición</label><select value={form.posicion} onChange={(e) => setForm({...form, posicion: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white"><option value="">-</option>{posiciones.map(p => <option key={p} value={p}>{p}</option>)}</select></div>
                <div><label className="block text-gray-300 text-sm mb-1">Altura (m)</label><input type="number" step="0.01" value={form.altura} onChange={(e) => setForm({...form, altura: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="1.85" /></div>
                <div><label className="block text-gray-300 text-sm mb-1">Peso (kg)</label><input type="number" step="0.1" value={form.peso} onChange={(e) => setForm({...form, peso: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" placeholder="85" /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-gray-300 text-sm mb-1">Teléfono</label><input type="text" value={form.telefono} onChange={(e) => setForm({...form, telefono: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" maxLength={20} /></div>
                <div><label className="block text-gray-300 text-sm mb-1">Email</label><input type="email" value={form.email} onChange={(e) => setForm({...form, email: e.target.value})} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white" /></div>
              </div>

              {/* Documentación: Certificado + DNI */}
              {editing && (
                <div className="p-3 bg-gray-700/50 rounded-lg border border-gray-600 space-y-3">
                  <div>
                    <label className="block text-gray-300 text-sm mb-2">📋 Certificado Médico (imagen)</label>
                    <div className="flex items-center gap-3">
                      {editing.certificado_medico_url ? (
                        <a href={editing.certificado_medico_url} target="_blank" rel="noopener noreferrer" className="text-green-400 hover:underline text-sm">📎 Ver certificado</a>
                      ) : (
                        <span className="text-gray-500 text-sm">Sin certificado</span>
                      )}
                      <ImageUpload currentUrl={null} onUpload={handleUploadCertificado} placeholder="📄" label="Subir" size="sm" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-gray-300 text-sm mb-2">🪪 Foto DNI (imagen)</label>
                    <div className="flex items-center gap-3">
                      {editing.dni_foto_url ? (
                        <a href={editing.dni_foto_url} target="_blank" rel="noopener noreferrer" className="text-green-400 hover:underline text-sm">📎 Ver DNI</a>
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
                    {statusJugadorForm.status === 'refuerzo' && 'Refuerzo (detectado automáticamente)'}
                    {statusJugadorForm.status === 'rechazado' && 'No se puede agregar'}
                  </span>
                  {statusJugadorForm.motivo && <p className="text-gray-400 text-xs mt-1">{statusJugadorForm.motivo}</p>}
                </div>
              )}
            </div>
            {error && <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">{error}</div>}
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowModal(false)} className="flex-1 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg cursor-pointer">Cancelar</button>
              <button onClick={handleSave} disabled={!form.nombre || !form.apellido || !form.numero_camiseta || !form.dni || !form.fecha_nacimiento} className="flex-1 py-2 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 text-white rounded-lg font-medium cursor-pointer">Guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Import Excel */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--color-header)] rounded-2xl p-6 max-w-2xl w-full max-h-[90vh] overflow-auto">
            <h2 className="text-xl font-bold text-theme mb-4">📥 Importar Jugadores desde Excel</h2>
            {!importResult ? (
              <div className="space-y-4">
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
                  <button onClick={() => setShowImportModal(false)} className="flex-1 py-2 bg-gray-600 text-white rounded-lg cursor-pointer">Cancelar</button>
                  <button onClick={handleImport} disabled={importPreview.length === 0 || importing} className="flex-1 py-2 bg-green-600 disabled:bg-gray-600 text-white rounded-lg font-medium cursor-pointer">{importing ? 'Importando...' : `Importar ${importPreview.length} jugadores`}</button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-green-900/30 border border-green-700 rounded-lg"><p className="text-green-400 font-medium">{importResult.success} jugadores importados correctamente</p></div>
                {importResult.errors.length > 0 && (<div className="p-4 bg-red-900/30 border border-red-700 rounded-lg"><p className="text-red-400 font-medium mb-2">{importResult.errors.length} errores:</p><ul className="text-red-300 text-sm space-y-1">{importResult.errors.map((e, i) => <li key={i}>Fila {e.row}: {e.error}</li>)}</ul></div>)}
                <button onClick={() => setShowImportModal(false)} className="w-full py-2 bg-[var(--color-primario)] text-white rounded-lg font-medium cursor-pointer">Cerrar</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
