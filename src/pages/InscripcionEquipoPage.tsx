import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { restDirect, callRpcDirect } from '../services/supabase';
import { uploadFile } from '../services/storage.service';
import { determinarStatusJugador } from '../services/categoria.service';
import ImageUpload, { DocUpload } from '../components/common/ImageUpload';
import type { Organizacion, Torneo, Categoria, Equipo, Jugador } from '../types';

// ============================================
// Types
// ============================================

interface ClubInfo {
  id: string;
  nombre: string;
  nombre_corto?: string;
  escudo_url?: string;
  color_primario?: string;
  color_secundario?: string;
}

interface JugadorForm {
  nombre: string;
  apellido: string;
  dni: string;
  fecha_nacimiento: string;
  numero_camiseta: string;
  telefono: string;
  email: string;
  instagram: string;
  posicion: string;
  altura: string;
  peso: string;
  direccion: string;
}

interface EquipoCategoria {
  id: string;
  equipo_id: string;
  categoria_id: string;
}

interface DniConflict {
  categoriaId: string;
  categoriaNombre: string;
  clubNombre: string;
}

interface CategoriaInfoItem {
  categoria: Categoria;
  torneoActivo: Torneo | null;
  equipoParaTorneo: Equipo | null;
  jugadoresActuales: number;
  llena: boolean;
  deadlinePassed: boolean;
  deadline: string | null;
  disponible: boolean;
}

type Step = 'identificacion' | 'datos' | 'documentacion';
const STEPS: Step[] = ['identificacion', 'datos', 'documentacion'];
const STEP_LABELS: Record<Step, string> = {
  identificacion: 'Identificación',
  datos: 'Datos personales',
  documentacion: 'Documentación',
};

const posiciones = ['Base', 'Escolta', 'Alero', 'Ala-Pivot', 'Pivot'];

const emptyForm = (): JugadorForm => ({
  nombre: '', apellido: '', dni: '', fecha_nacimiento: '',
  numero_camiseta: '0', telefono: '', email: '', instagram: '',
  posicion: '', altura: '', peso: '', direccion: '',
});

// ============================================
// Component
// ============================================

export function InscripcionEquipoPage() {
  const { orgSlug, clubId } = useParams<{ orgSlug: string; clubId: string }>();
  const navigate = useNavigate();

  // Global state
  const [org, setOrg] = useState<Organizacion | null>(null);
  const [club, setClub] = useState<ClubInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [step, setStep] = useState<Step>('identificacion');

  // Data lists
  const [torneos, setTorneos] = useState<Torneo[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [jugadoresClub, setJugadoresClub] = useState<Pick<Jugador, 'id' | 'categoria_id' | 'equipo_id' | 'activo'>[]>([]);
  const [equipoDirecto, setEquipoDirecto] = useState<{ id: string; torneo_id: string | null } | null>(null);
  const [equipoCategorias, setEquipoCategorias] = useState<EquipoCategoria[]>([]);

  // Step 1: Identification
  const [dni, setDni] = useState('');
  const [selectedCategoriaIds, setSelectedCategoriaIds] = useState<string[]>([]);
  const [dniConflicts, setDniConflicts] = useState<DniConflict[]>([]);
  const [checkingDni, setCheckingDni] = useState(false);

  // Step 2: Player form
  const [form, setForm] = useState<JugadorForm>(emptyForm());

  // Step 3: Documents (File objects stored locally until submit)
  const [fotoFile, setFotoFile] = useState<File | null>(null);
  const [fotoPreview, setFotoPreview] = useState<string | null>(null);
  const [dniFotoFile, setDniFotoFile] = useState<File | null>(null);
  const [certFile, setCertFile] = useState<File | null>(null);

  // Existing player data (pre-filled from DB when DNI matches)
  const [existingDocs, setExistingDocs] = useState<{ foto_url?: string; dni_foto_url?: string; certificado_medico_url?: string }>({});
  const [existingInscripciones, setExistingInscripciones] = useState<{ categoria_id: string; categoria_nombre: string; equipo_nombre: string }[]>([]);

  // Track which categories were successfully inscribed (for success screen)
  const [inscriptoCategorias, setInscriptoCategorias] = useState<string[]>([]);
  const [inscriptoActivo, setInscriptoActivo] = useState(false);

  // ============================================
  // Data Loading
  // ============================================

  useEffect(() => {
    async function loadData() {
      if (!orgSlug || !clubId) {
        setError('Link de inscripción inválido');
        setLoading(false);
        return;
      }

      try {
        // Load org first
        const orgRes = await restDirect<Organizacion>('organizaciones', {
          method: 'GET', select: '*', filters: { slug: orgSlug }, single: true, skipAuth: true,
        });

        if (!orgRes.data) { setError('Organización no encontrada'); setLoading(false); return; }
        const orgData = orgRes.data;

        // Find the club/equipo entity - only query equipos table (no separate clubes table)
        let clubData: ClubInfo | null = null;
        let equipoIdDirecto: string | null = null;

        const equipoRes = await restDirect<{ id: string; nombre: string; nombre_corto: string | null; escudo_url: string | null; color_primario: string | null; color_secundario: string | null; club: string | null; torneo_id: string | null }[]>('equipos', {
          method: 'GET', select: 'id,nombre,nombre_corto,escudo_url,color_primario,color_secundario,club,torneo_id',
          filters: { id: clubId }, limit: 1, skipAuth: true,
        });

        if (equipoRes.data && equipoRes.data.length > 0) {
          const e = equipoRes.data[0];
          clubData = {
            id: e.club || e.id,  // Use the parent club UUID if available, else the equipo ID itself
            nombre: e.nombre,
            nombre_corto: e.nombre_corto ?? undefined,
            escudo_url: e.escudo_url ?? undefined,
            color_primario: e.color_primario ?? undefined,
            color_secundario: e.color_secundario ?? undefined,
          };
          equipoIdDirecto = e.id;
        }

        // If not found by ID, try finding by club column (the clubId param might be a club UUID)
        if (!clubData) {
          const clubEquipoRes = await restDirect<{ id: string; nombre: string; nombre_corto: string | null; escudo_url: string | null; color_primario: string | null; color_secundario: string | null; club: string | null }[]>('equipos', {
            method: 'GET', select: 'id,nombre,nombre_corto,escudo_url,color_primario,color_secundario,club',
            filters: { club: clubId }, limit: 1, skipAuth: true,
          });

          if (clubEquipoRes.data && clubEquipoRes.data.length > 0) {
            const e = clubEquipoRes.data[0];
            clubData = {
              id: e.club || clubId,
              nombre: e.nombre,
              nombre_corto: e.nombre_corto ?? undefined,
              escudo_url: e.escudo_url ?? undefined,
              color_primario: e.color_primario ?? undefined,
              color_secundario: e.color_secundario ?? undefined,
            };
          }
        }

        if (!clubData) { setError('Club no encontrado'); setLoading(false); return; }

        setOrg(orgData);
        setClub(clubData);
        if (equipoIdDirecto) {
          const equipoDirectoData = equipoRes.data![0];
          setEquipoDirecto({ id: equipoIdDirecto, torneo_id: equipoDirectoData.torneo_id });
        }

        // Load torneos, categorias, equipos, and equipo_categorias for this club
        const [torneosRes, categoriasRes, equiposRes, equipoCategoriasRes] = await Promise.all([
          restDirect<Torneo[]>('torneos', {
            method: 'GET', select: '*', filters: { organizacion_id: orgData.id },
            rawFilters: ['estado=in.(PROGRAMADO,EN_CURSO)'],
            order: { column: 'nombre', ascending: true }, skipAuth: true,
          }),
          restDirect<Categoria[]>('categorias', {
            method: 'GET', select: '*', filters: { organizacion_id: orgData.id, activa: true },
            order: { column: 'nombre', ascending: true }, skipAuth: true,
          }),
          equipoIdDirecto
            ? restDirect<Equipo[]>('equipos', {
                method: 'GET', select: '*',
                filters: { organizacion_id: orgData.id, nombre: clubData!.nombre },
                skipAuth: true,
              })
            : restDirect<Equipo[]>('equipos', {
                method: 'GET', select: '*', filters: { club: clubId },
                skipAuth: true,
              }),
          // Load the club's registered categories (use clubId from URL, which matches
          // how CategoriasTab saves equipo_categorias with equipo_id = user.club_id)
          restDirect<EquipoCategoria[]>('equipo_categorias', {
            method: 'GET', select: '*',
            filters: { equipo_id: clubId },
            skipAuth: true,
          }),
        ]);

        const torneosData = torneosRes.data || [];
        const categoriasData = categoriasRes.data || [];
        const ecData = equipoCategoriasRes.data || [];

        // Debug: log empty results to help diagnose RLS/data issues
        if (categoriasData.length === 0) {
          console.warn('[Inscripción] No se encontraron categorías activas para org:', orgData.id, '— verificar RLS policy en tabla "categorias" para rol anon');
        }
        if (ecData.length === 0) {
          console.warn('[Inscripción] No se encontraron equipo_categorias para equipo_id:', clubId, '— verificar RLS policy en tabla "equipo_categorias" para rol anon, y que el club tenga categorías configuradas');
        }
        if (torneosData.length === 0) {
          console.warn('[Inscripción] No se encontraron torneos activos para org:', orgData.id, '— verificar RLS policy en tabla "torneos" para rol anon');
        }

        setTorneos(torneosData);
        setCategorias(categoriasData);
        setEquipoCategorias(ecData);
        let equiposData = equiposRes.data || [];

        // Ensure the direct equipo from the URL is always in the list
        if (equipoIdDirecto && !equiposData.find(e => e.id === equipoIdDirecto)) {
          const { data: directEquipo } = await restDirect<Equipo[]>('equipos', {
            method: 'GET', select: '*', filters: { id: equipoIdDirecto }, skipAuth: true,
          });
          if (directEquipo && directEquipo.length > 0) {
            equiposData = [...equiposData, ...directEquipo];
          }
        }
        setEquipos(equiposData);

        // Load jugadores for capacity check
        if (equiposData.length > 0) {
          const equipoIds = equiposData.map(e => e.id);
          const { data: jugs } = await restDirect<Pick<Jugador, 'id' | 'categoria_id' | 'equipo_id' | 'activo'>[]>('jugadores', {
            method: 'GET', select: 'id,categoria_id,equipo_id,activo',
            rawFilters: [`equipo_id=in.(${equipoIds.join(',')})`],
            skipAuth: true, limit: 1000,
          });
          setJugadoresClub(jugs || []);
        }
      } catch (err: any) {
        setError(err.message || 'Error cargando datos');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [orgSlug, clubId]);

  // ============================================
  // Derived state
  // ============================================

  // Categories the club has registered in their dashboard
  // Fallback: if equipo_categorias is empty (RLS or not configured), derive from active torneos
  const categoriasDelClub = useMemo(() => {
    if (equipoCategorias.length > 0) {
      const catIds = new Set(equipoCategorias.map(ec => ec.categoria_id));
      return categorias.filter(c => catIds.has(c.id));
    }
    // Fallback: categories from torneos that this club's equipos participate in
    const torneoCatIds = new Set(
      torneos
        .filter(t => t.categoria_id && equipos.some(e => e.torneo_id === t.id))
        .map(t => t.categoria_id!)
    );
    if (torneoCatIds.size > 0) {
      return categorias.filter(c => torneoCatIds.has(c.id));
    }
    // Last fallback: show all active org categories
    return categorias;
  }, [categorias, equipoCategorias, torneos, equipos]);

  // Per-category info: torneo availability, capacity, deadline
  const categoriaInfoMap = useMemo(() => {
    const now = new Date();
    const map: Record<string, CategoriaInfoItem> = {};

    for (const cat of categoriasDelClub) {
      // Find active torneos for this category
      const torneosParaCat = torneos.filter(t => t.categoria_id === cat.id);

      // Find the best torneo: active + non-expired deadline
      const torneoActivo = torneosParaCat.find(t => {
        if (t.estado !== 'PROGRAMADO' && t.estado !== 'EN_CURSO') return false;
        if (t.fecha_limite_inscripcion && now > new Date(t.fecha_limite_inscripcion + 'T23:59:59')) return false;
        return true;
      }) || null;

      // Deadline from the first torneo with a deadline for this category
      const torneoConDeadline = torneosParaCat.find(t => t.fecha_limite_inscripcion);
      const deadline = torneoConDeadline?.fecha_limite_inscripcion || null;
      const deadlinePassed = deadline ? now > new Date(deadline + 'T23:59:59') : false;

      // Find equipo for the active torneo
      let equipoParaTorneo: Equipo | null = null;
      if (torneoActivo) {
        // Match by torneo_id
        equipoParaTorneo = equipos.find(e => e.torneo_id === torneoActivo.id) || null;
        // Fallback to the direct equipo
        if (!equipoParaTorneo && equipoDirecto) {
          equipoParaTorneo = equipos.find(e => e.id === equipoDirecto.id) || null;
        }
      }

      // Count active players in this category across all club's equipos
      const jugadoresActuales = jugadoresClub.filter(j => j.categoria_id === cat.id && j.activo).length;
      const llena = !!(cat.max_jugadores_lista && jugadoresActuales >= cat.max_jugadores_lista);

      map[cat.id] = {
        categoria: cat,
        torneoActivo,
        equipoParaTorneo,
        jugadoresActuales,
        llena,
        deadlinePassed,
        deadline,
        disponible: !llena && !deadlinePassed,
      };
    }

    return map;
  }, [categoriasDelClub, torneos, equipos, jugadoresClub, equipoDirecto]);

  // Selected categories full objects
  const selectedCategorias = useMemo(() =>
    selectedCategoriaIds.map(id => categorias.find(c => c.id === id)).filter(Boolean) as Categoria[]
  , [selectedCategoriaIds, categorias]);

  // Detect age issues for all selected categories when birth date changes
  const categoriasConProblemaEdad = useMemo(() => {
    if (!form.fecha_nacimiento || selectedCategorias.length === 0) return [];
    return selectedCategorias
      .map(cat => {
        const status = determinarStatusJugador(form.fecha_nacimiento, cat);
        return { categoria: cat, status };
      })
      .filter(item => item.status.status === 'rechazado');
  }, [form.fecha_nacimiento, selectedCategorias]);

  // Detect refuerzo status per category
  const statusPorCategoria = useMemo(() => {
    if (!form.fecha_nacimiento || selectedCategorias.length === 0) return [];
    return selectedCategorias.map(cat => ({
      categoria: cat,
      status: determinarStatusJugador(form.fecha_nacimiento, cat),
    }));
  }, [form.fecha_nacimiento, selectedCategorias]);

  // ============================================
  // Step validation
  // ============================================

  const canAdvance = (): boolean => {
    if (step === 'identificacion') {
      return !!dni.trim() && !checkingDni;
    }
    if (step === 'datos') {
      return !!form.nombre.trim() && !!form.apellido.trim() && !!form.fecha_nacimiento;
    }
    return true;
  };

  const stepIndex = STEPS.indexOf(step);

  const toggleCategoria = useCallback((catId: string) => {
    setSelectedCategoriaIds(prev =>
      prev.includes(catId)
        ? prev.filter(id => id !== catId)
        : [...prev, catId]
    );
    // Clear conflicts when changing selection
    setDniConflicts([]);
    setError(null);
  }, []);

  const goNext = async () => {
    if (step === 'identificacion' && canAdvance()) {
      const dniTrimmed = dni.trim();
      setForm(prev => ({ ...prev, dni: dniTrimmed }));
      setCheckingDni(true);
      setError(null);
      setDniConflicts([]);

      try {
        if (dniTrimmed && org) {
          // Single RPC call: look up player by DNI (handles column-level restrictions server-side)
          const { data: rpcResult } = await callRpcDirect<{
            found: boolean;
            jugador?: {
              nombre: string; apellido: string; fecha_nacimiento: string;
              numero_camiseta: number; telefono: string; email: string;
              instagram: string; posicion: string; altura: number; peso: number;
              direccion: string; foto_url: string; dni_foto_url: string;
              certificado_medico_url: string;
            };
            inscripciones?: { categoria_id: string; categoria_nombre: string; equipo_id: string; equipo_nombre: string }[];
          }>('buscar_jugador_por_dni', {
            p_dni: dniTrimmed,
            p_organizacion_id: org.id,
          });

          if (rpcResult?.found && rpcResult.jugador) {
            const p = rpcResult.jugador;
            // Pre-fill form with existing player data
            setForm(prev => ({
              ...prev,
              dni: dniTrimmed,
              nombre: prev.nombre || p.nombre || '',
              apellido: prev.apellido || p.apellido || '',
              fecha_nacimiento: prev.fecha_nacimiento || p.fecha_nacimiento || '',
              numero_camiseta: p.numero_camiseta?.toString() || prev.numero_camiseta || '0',
              telefono: prev.telefono || p.telefono || '',
              email: prev.email || p.email || '',
              instagram: prev.instagram || p.instagram || '',
              posicion: prev.posicion || p.posicion || '',
              altura: prev.altura || (p.altura ? p.altura.toString() : ''),
              peso: prev.peso || (p.peso ? p.peso.toString() : ''),
              direccion: prev.direccion || p.direccion || '',
            }));
            // Track existing documents
            setExistingDocs({
              foto_url: p.foto_url || undefined,
              dni_foto_url: p.dni_foto_url || undefined,
              certificado_medico_url: p.certificado_medico_url || undefined,
            });

            // Store existing inscriptions for display in step 2
            if (rpcResult.inscripciones) {
              setExistingInscripciones(rpcResult.inscripciones.map(insc => ({
                categoria_id: insc.categoria_id,
                categoria_nombre: insc.categoria_nombre || categorias.find(c => c.id === insc.categoria_id)?.nombre || '',
                equipo_nombre: insc.equipo_nombre || '',
              })));
            }

            // Check DNI conflicts: player registered in OTHER clubs for selected categories
            if (selectedCategoriaIds.length > 0 && rpcResult.inscripciones) {
              const clubEquipoIds = new Set(equipos.map(e => e.id));
              const conflicts: DniConflict[] = [];

              for (const insc of rpcResult.inscripciones) {
                // Only flag if it's a selected category AND in a different club
                if (selectedCategoriaIds.includes(insc.categoria_id) && !clubEquipoIds.has(insc.equipo_id)) {
                  conflicts.push({
                    categoriaId: insc.categoria_id,
                    categoriaNombre: insc.categoria_nombre || categorias.find(c => c.id === insc.categoria_id)?.nombre || '',
                    clubNombre: insc.equipo_nombre || 'otro club',
                  });
                }
              }

              if (conflicts.length > 0) {
                setDniConflicts(conflicts);
                setCheckingDni(false);
                return; // Don't advance, show alert
              }
            }
          }
        }
      } catch {
        // Non-critical: if RPC fails, allow advancing (server-side RPC will validate on submit)
      }

      setCheckingDni(false);
      setStep('datos');
      setError(null);
      setDniConflicts([]);
    } else if (step === 'datos' && canAdvance()) {
      // Validate birth date against all selected categories
      if (form.fecha_nacimiento && selectedCategoriaIds.length > 0) {
        const rechazados = selectedCategorias
          .map(cat => ({ cat, status: determinarStatusJugador(form.fecha_nacimiento, cat) }))
          .filter(item => item.status.status === 'rechazado');

        if (rechazados.length > 0) {
          setError(
            `Tu fecha de nacimiento no es compatible con: ${rechazados.map(r => r.cat.nombre).join(', ')}. ` +
            'Corregí la fecha de nacimiento o volvé al paso anterior para destildar esas categorías.'
          );
          return;
        }
      }
      setStep('documentacion');
      setError(null);
    }
  };

  const goPrev = () => {
    if (stepIndex > 0) {
      setStep(STEPS[stepIndex - 1]);
      setError(null);
    }
  };

  // ============================================
  // File handlers (store locally, upload on submit)
  // ============================================

  const handleFotoSelect = async (file: File) => {
    setFotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setFotoPreview(reader.result as string);
    reader.readAsDataURL(file);
    return { url: 'pending', error: null };
  };

  const handleDniFotoSelect = async (file: File) => {
    setDniFotoFile(file);
    return { url: 'pending', error: null };
  };

  const handleCertSelect = async (file: File) => {
    setCertFile(file);
    return { url: 'pending', error: null };
  };

  // ============================================
  // Submit
  // ============================================

  const handleSubmit = async () => {
    // Validate required fields
    if (!form.nombre.trim()) { setError('El nombre es obligatorio.'); return; }
    if (!form.apellido.trim()) { setError('El apellido es obligatorio.'); return; }
    if (!form.fecha_nacimiento) { setError('La fecha de nacimiento es obligatoria.'); return; }

    // Validate birth date against selected categories
    if (form.fecha_nacimiento && selectedCategoriaIds.length > 0) {
      const rechazados = selectedCategorias
        .map(cat => ({ cat, status: determinarStatusJugador(form.fecha_nacimiento, cat) }))
        .filter(item => item.status.status === 'rechazado');

      if (rechazados.length > 0) {
        setError(`Tu fecha de nacimiento no es compatible con: ${rechazados.map(r => r.cat.nombre).join(', ')}.`);
        return;
      }
    }

    setSubmitting(true);
    setError(null);

    try {
      if (!org || !club) throw new Error('Datos no cargados');

      // 1. Upload files once (shared across all inscriptions)
      let fotoUrl: string | null = null;
      let dniFotoUrl: string | null = null;
      let certUrl: string | null = null;
      const uploadErrors: string[] = [];

      const uploadPrefix = `inscripcion/${Date.now()}`;

      if (fotoFile) {
        try {
          const res = await uploadFile(fotoFile, 'fotos', `${uploadPrefix}/foto`);
          if (res.url) fotoUrl = res.url;
          else uploadErrors.push('foto');
        } catch { uploadErrors.push('foto'); }
      }
      if (dniFotoFile) {
        try {
          const res = await uploadFile(dniFotoFile, 'fotos', `${uploadPrefix}/dni`);
          if (res.url) dniFotoUrl = res.url;
          else uploadErrors.push('foto del DNI');
        } catch { uploadErrors.push('foto del DNI'); }
      }
      if (certFile) {
        try {
          const res = await uploadFile(certFile, 'certificados', `${uploadPrefix}/cert`);
          if (res.url) certUrl = res.url;
          else uploadErrors.push('certificado médico');
        } catch { uploadErrors.push('certificado médico'); }
      }

      // 2. Determine inscriptions to make
      // If categories selected, one inscription per category; otherwise one without category
      // Categories without active torneos are still allowed (torneo_id = null)
      const inscriptions: { catId: string | null; torneoId: string | null; equipoId: string }[] = [];

      if (selectedCategoriaIds.length > 0) {
        for (const catId of selectedCategoriaIds) {
          const info = categoriaInfoMap[catId];
          let torneoId: string | null = info?.torneoActivo?.id || null;
          const equipoId = info?.equipoParaTorneo?.id || equipoDirecto?.id;

          if (!torneoId) {
            // Fallback: find any active torneo for this category
            const fallbackTorneo = torneos.find(t =>
              t.categoria_id === catId &&
              (t.estado === 'PROGRAMADO' || t.estado === 'EN_CURSO')
            );
            torneoId = fallbackTorneo?.id || null;
          }

          inscriptions.push({ catId, torneoId, equipoId: equipoId || '' });
        }
      } else {
        // No categories selected — single inscription without category
        const firstTorneo = torneos.find(t => t.estado === 'PROGRAMADO' || t.estado === 'EN_CURSO');
        inscriptions.push({
          catId: null,
          torneoId: firstTorneo?.id || null,
          equipoId: equipoDirecto?.id || '',
        });
      }

      if (inscriptions.length === 0) {
        throw new Error('No se pudo determinar ninguna inscripción.');
      }

      // 3. Call RPC for each inscription
      const successes: string[] = [];
      const failures: string[] = [];

      for (const insc of inscriptions) {
        const { data: result, error: rpcError } = await callRpcDirect<{ success: boolean; error?: string; jugador_id?: string; equipo_id?: string; activo?: boolean }>(
          'inscribir_jugador_publico',
          {
            p_organizacion_id: org.id,
            p_torneo_id: insc.torneoId || null,
            p_categoria_id: insc.catId,
            p_equipo_id: insc.equipoId || null,
            p_club: club.id,
            p_club_nombre: club.nombre,
            p_club_nombre_corto: club.nombre_corto || null,
            p_club_escudo_url: club.escudo_url || null,
            p_club_color_primario: club.color_primario || null,
            p_club_color_secundario: club.color_secundario || null,
            p_nombre: form.nombre.trim(),
            p_apellido: form.apellido.trim(),
            p_dni: form.dni.trim() || null,
            p_fecha_nacimiento: form.fecha_nacimiento || null,
            p_numero_camiseta: parseInt(form.numero_camiseta) || 0,
            p_telefono: form.telefono || null,
            p_email: form.email || null,
            p_instagram: form.instagram || null,
            p_direccion: form.direccion || null,
            p_posicion: form.posicion || null,
            p_altura: form.altura ? parseFloat(form.altura) : null,
            p_peso: form.peso ? parseFloat(form.peso) : null,
            p_foto_url: fotoUrl,
            p_dni_foto_url: dniFotoUrl,
            p_certificado_medico_url: certUrl,
          }
        );

        const catName = insc.catId ? (categorias.find(c => c.id === insc.catId)?.nombre || '') : 'Sin categoría';

        if (rpcError) {
          const msg = rpcError.message || '';
          if (msg.includes('Could not find') || msg.includes('404')) {
            failures.push(`${catName}: sistema de inscripción no configurado`);
          } else {
            failures.push(`${catName}: error al inscribir`);
          }
          continue;
        }

        if (!result?.success) {
          failures.push(`${catName}: ${result?.error || 'error desconocido'}`);
          continue;
        }

        successes.push(catName);
        if (result.activo) setInscriptoActivo(true);

        // Update local caches
        const equipoId = result.equipo_id || '';
        const isActivo = !!result.activo;
        if (equipoId && !equipos.find(e => e.id === equipoId)) {
          setEquipos(prev => [...prev, { id: equipoId, torneo_id: insc.torneoId || '', nombre: club.nombre, created_at: '' }]);
        }
        setJugadoresClub(prev => [...prev, { id: result.jugador_id || 'new', equipo_id: equipoId, categoria_id: insc.catId || undefined, activo: isActivo }]);
      }

      if (successes.length === 0) {
        throw new Error(`No se pudo completar ninguna inscripción. ${failures.join('. ')}`);
      }

      setInscriptoCategorias(successes);

      // Track partial failures and upload issues for the success screen
      const warnings: string[] = [];
      if (failures.length > 0) {
        warnings.push(`Algunas inscripciones fallaron: ${failures.join('; ')}`);
      }
      if (uploadErrors.length > 0) {
        warnings.push(`No se pudieron subir: ${uploadErrors.join(', ')}. Podés enviar la documentación faltante al club.`);
      }
      if (warnings.length > 0) {
        setError(warnings.join(' | '));
      }

      setSubmitted(true);
    } catch (err: any) {
      setError(err.message || 'Ocurrió un error al enviar la inscripción. Intentá de nuevo.');
    } finally {
      setSubmitting(false);
    }
  };

  // ============================================
  // Render helpers
  // ============================================

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center">
        <div className="text-white text-xl">Cargando...</div>
      </div>
    );
  }

  if (!org || !club) {
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center p-4">
        <div className="bg-[var(--color-header)] rounded-2xl p-8 max-w-md w-full text-center">
          <div className="text-4xl mb-4">&#9888;</div>
          <h2 className="text-xl font-bold text-white mb-2">Link inválido</h2>
          <p className="text-gray-400">{error || 'No se encontró la organización o el club.'}</p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-[var(--color-fondo)] flex items-center justify-center p-4">
        <div className="bg-[var(--color-header)] rounded-2xl p-8 max-w-lg w-full text-center">
          <div className="text-green-400 text-6xl mb-4">&#10003;</div>
          <h2 className="text-2xl font-bold text-white mb-2">Inscripción enviada</h2>
          <p className="text-gray-400 mb-4">
            {form.nombre} {form.apellido}, te registraste correctamente en <strong className="text-white">{club.nombre}</strong>
            {inscriptoCategorias.length > 0 && (
              <> en {inscriptoCategorias.length === 1 ? 'la categoría' : 'las categorías'}: <strong className="text-white">{inscriptoCategorias.join(', ')}</strong></>
            )}
            .
          </p>
          {!inscriptoActivo && (
            <div className="mb-4 p-3 bg-orange-900/20 border border-orange-700 rounded text-orange-400 text-sm text-left">
              Tu inscripción queda <strong>pendiente</strong> hasta que completes la documentación (foto, DNI y certificado médico). Contactá a tu club para subir lo que falte.
            </div>
          )}
          {error && (
            <div className="mb-4 p-3 bg-yellow-900/20 border border-yellow-700 rounded text-yellow-400 text-sm text-left">
              {error}
            </div>
          )}
          <div className="flex gap-3 justify-center flex-wrap">
            <button
              onClick={() => navigate(`/${orgSlug}/public`)}
              className="px-6 py-2 bg-[var(--color-primario)] hover:brightness-90 text-white rounded-lg font-medium cursor-pointer"
            >
              Ir al sitio
            </button>
            <button
              onClick={() => {
                setSubmitted(false);
                setStep('identificacion');
                setForm(emptyForm());
                setDni('');
                setSelectedCategoriaIds([]);
                setDniConflicts([]);
                setInscriptoCategorias([]);
                setInscriptoActivo(false);
                setExistingDocs({});
                setFotoFile(null);
                setFotoPreview(null);
                setDniFotoFile(null);
                setCertFile(null);
                setError(null);
              }}
              className="px-6 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg cursor-pointer"
            >
              Inscribir otro jugador
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================
  // Step renderers
  // ============================================

  const renderStepIdentificacion = () => (
    <div className="space-y-5">
      <div>
        <label className="block text-gray-300 text-sm mb-1">DNI del jugador *</label>
        <input
          type="text"
          value={dni}
          onChange={e => setDni(e.target.value)}
          className="w-full p-3 bg-gray-700 border border-gray-600 rounded-lg text-white text-lg focus:outline-none focus:border-[var(--color-primario)]"
          placeholder="Ej: 12345678"
          maxLength={15}
          autoFocus
        />
      </div>

      {/* Category checkboxes */}
      {categoriasDelClub.length > 0 && (
        <div>
          <label className="block text-gray-300 text-sm mb-2">Categorías</label>
          <div className="space-y-2">
            {categoriasDelClub.map(cat => {
              const info = categoriaInfoMap[cat.id];
              const isSelected = selectedCategoriaIds.includes(cat.id);
              const disabled = !info?.disponible;
              const llena = info?.llena || false;
              const deadlinePassed = info?.deadlinePassed || false;

              return (
                <label
                  key={cat.id}
                  className={`flex items-start gap-3 p-3 rounded-lg border transition cursor-pointer ${
                    disabled
                      ? 'border-gray-700 bg-gray-800/50 opacity-60 cursor-not-allowed'
                      : isSelected
                        ? 'border-[var(--color-primario)] bg-[var(--color-primario)]/10'
                        : 'border-gray-600 bg-gray-700/50 hover:border-gray-500'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={disabled}
                    onChange={() => !disabled && toggleCategoria(cat.id)}
                    className="mt-1 w-4 h-4 accent-[var(--color-primario)] cursor-pointer"
                  />
                  <div className="flex-1 min-w-0">
                    <div className={`font-medium ${disabled ? 'text-gray-500' : 'text-white'}`}>
                      {cat.nombre}
                      {cat.genero ? ` (${cat.genero})` : ''}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1">
                      {/* Capacity info */}
                      {cat.max_jugadores_lista && (
                        <span className={`text-xs ${
                          llena ? 'text-red-400 font-medium'
                            : (info?.jugadoresActuales || 0) >= cat.max_jugadores_lista * 0.8 ? 'text-yellow-400'
                            : 'text-gray-400'
                        }`}>
                          {llena
                            ? `Lista completa (${info?.jugadoresActuales}/${cat.max_jugadores_lista})`
                            : `${cat.max_jugadores_lista - (info?.jugadoresActuales || 0)} lugares disponibles`
                          }
                        </span>
                      )}
                      {/* Deadline info */}
                      {info?.deadline && (
                        <span className={`text-xs ${deadlinePassed ? 'text-red-400 font-medium' : 'text-yellow-400'}`}>
                          {deadlinePassed
                            ? `Inscripción cerrada (${new Date(info.deadline).toLocaleDateString('es-AR')})`
                            : `Cierre: ${new Date(info.deadline).toLocaleDateString('es-AR')}`
                          }
                        </span>
                      )}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {categoriasDelClub.length === 0 && (
        <div className="text-sm space-y-1">
          <p className="text-gray-500">
            {categorias.length === 0
              ? 'No se pudieron cargar las categorías. Puede ser un problema de permisos de la base de datos.'
              : equipoCategorias.length === 0
                ? 'Este club aún no tiene categorías configuradas en su panel.'
                : 'Las categorías del club no coinciden con las categorías activas de la organización.'}
          </p>
        </div>
      )}

      {/* DNI conflict alert */}
      {dniConflicts.length > 0 && (
        <div className="p-3 rounded-lg border bg-red-900/20 border-red-700 text-red-400 text-sm space-y-2">
          <strong>Este jugador ya está inscripto en otro club en las siguientes categorías:</strong>
          <ul className="list-disc list-inside space-y-1">
            {dniConflicts.map((c, i) => (
              <li key={i}>
                <strong>{c.categoriaNombre}</strong> en <strong>{c.clubNombre}</strong>
              </li>
            ))}
          </ul>
          <p className="text-gray-400 mt-2">
            Para avanzar, destildá esas categorías o solicitá la baja del club en el que está actualmente.
          </p>
        </div>
      )}
    </div>
  );

  const renderStepDatos = () => (
    <div className="space-y-4">
      <div className="p-2 bg-gray-700/50 rounded border border-gray-600 text-sm text-gray-400 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-white font-medium">DNI: {form.dni}</span>
          {selectedCategorias.length > 0 && (
            <>
              <span className="mx-1">|</span>
              <span>Inscribiendo en: {selectedCategorias.map(c => c.nombre).join(', ')}</span>
            </>
          )}
        </div>
        {existingInscripciones.length > 0 && (
          <div className="text-xs text-blue-300">
            Ya inscripto en: {existingInscripciones.map(i => i.categoria_nombre).join(', ')}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-gray-300 text-sm mb-1">Apellido *</label>
          <input type="text" value={form.apellido} onChange={e => setForm({ ...form, apellido: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" maxLength={100} />
        </div>
        <div>
          <label className="block text-gray-300 text-sm mb-1">Nombre *</label>
          <input type="text" value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" maxLength={100} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="block text-gray-300 text-sm mb-1">Fec de Nac *</label>
          <input type="date" value={form.fecha_nacimiento} onChange={e => setForm({ ...form, fecha_nacimiento: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" />
        </div>
        <div>
          <label className="block text-gray-300 text-sm mb-1">N° Camiseta</label>
          <input type="number" value={form.numero_camiseta} onChange={e => setForm({ ...form, numero_camiseta: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" min="0" max="99" />
        </div>
        <div>
          <label className="block text-gray-300 text-sm mb-1">Posición</label>
          <select value={form.posicion} onChange={e => setForm({ ...form, posicion: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]">
            <option value="">-</option>
            {posiciones.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
      </div>

      {/* Birth date age validation against selected categories */}
      {categoriasConProblemaEdad.length > 0 && (
        <div className="p-3 rounded-lg border bg-red-900/20 border-red-700 text-red-400 text-sm space-y-1">
          <strong>La fecha de nacimiento no es compatible con:</strong>
          <ul className="list-disc list-inside">
            {categoriasConProblemaEdad.map(item => (
              <li key={item.categoria.id}>
                <strong>{item.categoria.nombre}</strong>: {item.status.motivo}
              </li>
            ))}
          </ul>
          <p className="text-gray-400 mt-2">
            Corregí la fecha de nacimiento o volvé al paso anterior para destildar esas categorías.
          </p>
        </div>
      )}

      {/* Status indicators per category (refuerzo/normal) */}
      {statusPorCategoria.length > 0 && categoriasConProblemaEdad.length === 0 && form.fecha_nacimiento && (
        <div className="space-y-2">
          {statusPorCategoria.map(item => (
            <div key={item.categoria.id} className={`p-2 rounded-lg border text-sm ${
              item.status.status === 'normal' ? 'bg-green-900/20 border-green-700'
                : item.status.status === 'refuerzo' ? 'bg-orange-900/20 border-orange-700'
                : 'bg-red-900/20 border-red-700'
            }`}>
              <span className={`font-medium ${
                item.status.status === 'normal' ? 'text-green-400'
                  : item.status.status === 'refuerzo' ? 'text-orange-400'
                  : 'text-red-400'
              }`}>
                {item.categoria.nombre}: {
                  item.status.status === 'normal' ? 'Jugador de categoría' :
                  item.status.status === 'refuerzo' ? 'Refuerzo' : 'No compatible'
                }
              </span>
              {item.status.motivo && item.status.status === 'refuerzo' && (
                <p className="text-gray-400 text-xs mt-0.5">{item.status.motivo}</p>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-gray-300 text-sm mb-1">Altura (m)</label>
          <input type="number" step="0.01" value={form.altura} onChange={e => setForm({ ...form, altura: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" placeholder="1.85" />
        </div>
        <div>
          <label className="block text-gray-300 text-sm mb-1">Peso (kg)</label>
          <input type="number" step="0.1" value={form.peso} onChange={e => setForm({ ...form, peso: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" placeholder="85" />
        </div>
      </div>

      <div>
        <label className="block text-gray-300 text-sm mb-1">Dirección</label>
        <input type="text" value={form.direccion} onChange={e => setForm({ ...form, direccion: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" maxLength={200} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-gray-300 text-sm mb-1">Teléfono</label>
          <input type="text" value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" maxLength={20} />
        </div>
        <div>
          <label className="block text-gray-300 text-sm mb-1">Email</label>
          <input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" />
        </div>
        <div>
          <label className="block text-gray-300 text-sm mb-1">Instagram</label>
          <input type="text" value={form.instagram} onChange={e => setForm({ ...form, instagram: e.target.value })} className="w-full p-2 bg-gray-700 border border-gray-600 rounded text-white focus:outline-none focus:border-[var(--color-primario)]" maxLength={50} placeholder="@usuario" />
        </div>
      </div>
    </div>
  );

  const renderStepDocumentacion = () => {
    const hasFoto = !!fotoFile || !!existingDocs.foto_url;
    const hasDniFoto = !!dniFotoFile || !!existingDocs.dni_foto_url;
    const hasCert = !!certFile || !!existingDocs.certificado_medico_url;
    const missingDocs: string[] = [];
    if (!hasFoto) missingDocs.push('Foto del jugador');
    if (!hasDniFoto) missingDocs.push('Foto del DNI');
    if (!hasCert) missingDocs.push('Certificado médico');

    return (
    <div className="space-y-5">
      <div className="p-2 bg-gray-700/50 rounded border border-gray-600 text-sm text-gray-400">
        <span className="text-white font-medium">{form.apellido}, {form.nombre}</span>
        <span className="mx-1">|</span>
        <span>DNI: {form.dni}</span>
        {selectedCategorias.length > 0 && (
          <>
            <span className="mx-1">|</span>
            <span>{selectedCategorias.map(c => c.nombre).join(', ')}</span>
          </>
        )}
      </div>

      {missingDocs.length > 0 ? (
        <div className="p-3 rounded-lg border bg-yellow-900/20 border-yellow-700 text-yellow-400 text-sm">
          <strong>Documentación faltante:</strong> {missingDocs.join(', ')}.
          <p className="text-gray-400 text-xs mt-1">El jugador quedará como pendiente hasta completar la documentación.</p>
        </div>
      ) : (
        <div className="p-3 rounded-lg border bg-green-900/20 border-green-700 text-green-400 text-sm">
          Toda la documentación está completa.
        </div>
      )}

      {/* Photo */}
      <div className="flex items-start gap-4">
        <ImageUpload
          currentUrl={fotoPreview || existingDocs.foto_url || null}
          onUpload={handleFotoSelect}
          label="Foto del jugador"
          size="md"
          shape="square"
        />
        <div className="flex-1 pt-6">
          <p className="text-gray-400 text-xs">Foto tipo carnet o similar. Formatos: JPG, PNG, WebP.</p>
          {existingDocs.foto_url && !fotoFile && (
            <p className="text-green-400 text-xs mt-1">Ya cargada anteriormente</p>
          )}
        </div>
      </div>

      {/* DNI Photo */}
      <DocUpload
        currentUrl={dniFotoFile ? 'pending' : existingDocs.dni_foto_url || null}
        onUpload={handleDniFotoSelect}
        label="Foto del DNI (frente)"
      />
      {existingDocs.dni_foto_url && !dniFotoFile && (
        <p className="text-green-400 text-xs -mt-3">Ya cargada anteriormente</p>
      )}

      {/* Medical certificate */}
      <DocUpload
        currentUrl={certFile ? 'pending' : existingDocs.certificado_medico_url || null}
        onUpload={handleCertSelect}
        label="Certificado médico"
        accept="image/*,application/pdf"
      />
      {existingDocs.certificado_medico_url && !certFile && (
        <p className="text-green-400 text-xs -mt-3">Ya cargado anteriormente</p>
      )}
    </div>
    );
  };

  // ============================================
  // Main render
  // ============================================

  return (
    <div className="min-h-screen bg-[var(--color-fondo)]">
      {/* Header */}
      <div className="bg-[var(--color-header)] border-b border-gray-700">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          {(club.escudo_url || org.logo_url) && (
            <img src={club.escudo_url || org.logo_url} alt="" className="w-10 h-10 rounded-full object-cover" />
          )}
          <div>
            <h1 className="text-white font-bold text-lg">{club.nombre}</h1>
            <p className="text-gray-400 text-sm">Inscripción de Jugador &middot; {org.nombre}</p>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-lg mx-auto px-4 py-4">
        {/* Step indicator */}
        <div className="flex items-center justify-center gap-2 sm:gap-4 mb-6">
          {STEPS.map((s, idx) => (
            <div key={s} className="flex items-center gap-1 sm:gap-2">
              <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border-2 ${
                idx < stepIndex ? 'bg-[var(--color-primario)] border-[var(--color-primario)] text-white'
                  : idx === stepIndex ? 'border-[var(--color-primario)] text-[var(--color-primario)]'
                  : 'border-gray-600 text-gray-600'
              }`}>
                {idx < stepIndex ? '\u2713' : idx + 1}
              </div>
              <span className={`text-xs sm:text-sm ${idx <= stepIndex ? 'text-white' : 'text-gray-600'}`}>{STEP_LABELS[s]}</span>
              {idx < STEPS.length - 1 && (
                <div className={`w-4 sm:w-8 h-0.5 ${idx < stepIndex ? 'bg-[var(--color-primario)]' : 'bg-gray-600'}`} />
              )}
            </div>
          ))}
        </div>

        {/* Form card */}
        <div className="bg-[var(--color-header)] rounded-2xl p-4 sm:p-6">
          {step === 'identificacion' && renderStepIdentificacion()}
          {step === 'datos' && renderStepDatos()}
          {step === 'documentacion' && renderStepDocumentacion()}

          {/* Error */}
          {error && (
            <div className="mt-4 p-3 bg-red-500/20 border border-red-500 rounded text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Navigation */}
          <div className="flex gap-3 mt-6">
            {step !== 'identificacion' && (
              <button
                onClick={goPrev}
                className="flex-1 py-2.5 bg-gray-600 hover:bg-gray-500 text-white rounded-lg cursor-pointer"
              >
                Anterior
              </button>
            )}
            {step === 'documentacion' ? (
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="flex-1 py-2.5 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 disabled:cursor-not-allowed text-white rounded-lg font-medium cursor-pointer"
              >
                {submitting ? 'Enviando...' : 'Confirmar Inscripción'}
              </button>
            ) : (
              <button
                onClick={goNext}
                disabled={!canAdvance()}
                className="flex-1 py-2.5 bg-[var(--color-primario)] hover:brightness-90 disabled:bg-gray-600 disabled:cursor-not-allowed text-white rounded-lg font-medium cursor-pointer"
              >
                {checkingDni ? 'Verificando...' : 'Siguiente'}
              </button>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-6">
          <button
            onClick={() => navigate(`/${orgSlug}/public`)}
            className="text-gray-500 hover:text-gray-400 text-sm cursor-pointer"
          >
            Volver al sitio de {org.nombre}
          </button>
        </div>
      </div>
    </div>
  );
}

export default InscripcionEquipoPage;
