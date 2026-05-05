-- ============================================================
-- BuzzerLive Vóley — Datos de Prueba
-- 1 organización · 1 categoría Mayores
-- 6 equipos · 20 jugadores/equipo · 1 entrenador/equipo
-- 5 árbitros · 5 oficiales de mesa
-- ============================================================

DO $$
DECLARE
  v_org_id  UUID;
  v_cat_id  UUID;
  v_eq_id   UUID;
  v_jug_id  UUID;
  i         INTEGER;
  k         INTEGER;

  -- ── Equipos ───────────────────────────────────────────────
  team_names  TEXT[] := ARRAY[
    'Atlético Rioja Vóley',
    'Sportivo del Norte',
    'Belgrano Vóley Club',
    'Club Universitario',
    'San Lorenzo Vóley',
    'Ferro Carril Oeste'
  ];
  team_shorts TEXT[] := ARRAY['ARJ','SNT','BEL','UNI','SLV','FCO'];
  team_colores TEXT[] := ARRAY[
    '#C0392B','#2980B9','#27AE60','#8E44AD','#E67E22','#2C3E50'
  ];

  -- ── Apellidos (30 distintos) ──────────────────────────────
  apellidos TEXT[] := ARRAY[
    'García','Fernández','López','Martínez','González',
    'Rodríguez','Pérez','Sánchez','Ramírez','Torres',
    'Flores','Rivera','Gómez','Díaz','Cruz',
    'Morales','Ortega','Herrera','Reyes','Vargas',
    'Castillo','Romero','Jiménez','Álvarez','Moreno',
    'Muñoz','Mendoza','Ramos','Vega','Núñez'
  ];

  -- ── Nombres (20 distintos, uno por dorsal) ────────────────
  nombres TEXT[] := ARRAY[
    'Juan','Carlos','Miguel','Luis','Andrés',
    'Pablo','Diego','Nicolás','Martín','Federico',
    'Santiago','Matías','Ignacio','Facundo','Ezequiel',
    'Rodrigo','Sebastián','Cristian','Leandro','Gustavo'
  ];

  -- ── Posiciones (distribución realista para 20 jugadores) ──
  posiciones TEXT[] := ARRAY[
    'Armador',    -- 1
    'Punta',      -- 2
    'Punta',      -- 3
    'Central',    -- 4
    'Central',    -- 5
    'Opuesto',    -- 6
    'Punta',      -- 7
    'Universal',  -- 8
    'Universal',  -- 9
    'Central',    -- 10
    'Punta',      -- 11
    'Armador',    -- 12
    'Libero',     -- 13
    'Punta',      -- 14
    'Central',    -- 15
    'Opuesto',    -- 16
    'Universal',  -- 17
    'Punta',      -- 18
    'Libero',     -- 19
    'Universal'   -- 20
  ];

  -- ── Entrenadores (1 por equipo) ───────────────────────────
  ent_nombres   TEXT[] := ARRAY['Roberto','Alejandro','Mario','Daniel','Eduardo','Horacio'];
  ent_apellidos TEXT[] := ARRAY['Palermo','Romero','Bianchi','Gorosito','Coudet','Zanetti'];

  -- ── Árbitros ──────────────────────────────────────────────
  arb_nombres   TEXT[] := ARRAY['Pedro','Jorge','Ricardo','Claudio','Hernán'];
  arb_apellidos TEXT[] := ARRAY['Suárez','Medina','Benítez','Delgado','Cabrera'];
  arb_matricula TEXT[] := ARRAY['ARB-001','ARB-002','ARB-003','ARB-004','ARB-005'];

  -- ── Oficiales de mesa ─────────────────────────────────────
  of_nombres    TEXT[] := ARRAY['Laura','María','Ana','Patricia','Carolina'];
  of_apellidos  TEXT[] := ARRAY['Giménez','Peralta','Acosta','Vera','Ríos'];

BEGIN

  -- ──────────────────────────────────────────────────────────
  -- ORGANIZACIÓN
  -- ──────────────────────────────────────────────────────────
  INSERT INTO public.organizaciones (
    nombre, slug, subdominio,
    activa, plan,
    estadisticas_avanzadas_habilitadas
  )
  VALUES (
    'Liga Sanluiseña de Vóley', 'liga-sl-voley', 'ligaslvoley',
    true, 'profesional',
    true
  )
  RETURNING id INTO v_org_id;

  RAISE NOTICE 'Organización creada: %', v_org_id;

  -- ──────────────────────────────────────────────────────────
  -- CATEGORÍA MAYORES
  -- ──────────────────────────────────────────────────────────
  INSERT INTO public.categorias (
    organizacion_id, nombre, genero, activa,
    max_jugadores_lista, max_jugadores_partido, jugadores_minimos,
    permite_refuerzos, max_refuerzos_lista, max_refuerzos_partido,
    max_refuerzos_set, refuerzo_sets_consecutivos, max_sets_refuerzo
  )
  VALUES (
    v_org_id, 'Mayores', 'masculino', true,
    14, 12, 6,
    true, 3, 3,
    1, true, 3
  )
  RETURNING id INTO v_cat_id;

  RAISE NOTICE 'Categoría creada: %', v_cat_id;

  -- ──────────────────────────────────────────────────────────
  -- EQUIPOS + JUGADORES + ENTRENADORES
  -- ──────────────────────────────────────────────────────────
  FOR i IN 1..6 LOOP

    INSERT INTO public.equipos (
      organizacion_id, nombre, nombre_corto,
      color_primario, activo
    )
    VALUES (
      v_org_id,
      team_names[i],
      team_shorts[i],
      team_colores[i],
      true
    )
    RETURNING id INTO v_eq_id;

    RAISE NOTICE 'Equipo % creado: %', team_names[i], v_eq_id;

    -- 20 jugadores por equipo
    FOR k IN 1..20 LOOP
      INSERT INTO public.jugadores (
        organizacion_id, equipo_id, categoria_id,
        nombre, apellido,
        numero_camiseta, posicion,
        fecha_nacimiento,
        es_capitan, es_vicecapitan, es_libero,
        es_refuerzo, activo
      )
      VALUES (
        v_org_id, v_eq_id, v_cat_id,
        nombres[k],
        apellidos[((i - 1) * 20 + k - 1) % 30 + 1],
        k,
        posiciones[k],
        -- Nacidos entre 1985 y 2000 (26-41 años en 2026)
        (DATE '1985-01-01' + ((random() * 5475)::INTEGER))::DATE,
        CASE WHEN k = 1 THEN true ELSE false END,   -- capitán: dorsal 1
        CASE WHEN k = 2 THEN true ELSE false END,   -- vice: dorsal 2
        CASE WHEN posiciones[k] = 'Libero' THEN true ELSE false END,
        false,
        true
      )
      RETURNING id INTO v_jug_id;

      -- Registrar en jugador_categorias
      INSERT INTO public.jugador_categorias (jugador_id, categoria_id, organizacion_id)
      VALUES (v_jug_id, v_cat_id, v_org_id);

    END LOOP;

    -- 1 entrenador principal por equipo
    INSERT INTO public.entrenadores (
      organizacion_id, equipo_id,
      nombre, apellido,
      rol, activo
    )
    VALUES (
      v_org_id, v_eq_id,
      ent_nombres[i], ent_apellidos[i],
      'principal', true
    );

  END LOOP;

  -- ──────────────────────────────────────────────────────────
  -- 5 ÁRBITROS
  -- ──────────────────────────────────────────────────────────
  FOR i IN 1..5 LOOP
    INSERT INTO public.jueces (
      organizacion_id, nombre, apellido,
      matricula, categoria, activo
    )
    VALUES (
      v_org_id,
      arb_nombres[i], arb_apellidos[i],
      arb_matricula[i], '1ra Categoría',
      true
    );
  END LOOP;

  -- ──────────────────────────────────────────────────────────
  -- 5 OFICIALES DE MESA
  -- ──────────────────────────────────────────────────────────
  FOR i IN 1..5 LOOP
    INSERT INTO public.oficiales_mesa (
      organizacion_id, nombre, apellido, activo
    )
    VALUES (
      v_org_id,
      of_nombres[i], of_apellidos[i],
      true
    );
  END LOOP;

  -- ──────────────────────────────────────────────────────────
  -- Vincular superadmin a esta organización
  -- ──────────────────────────────────────────────────────────
  UPDATE public.usuarios
  SET organizacion_id = v_org_id,
      updated_at      = now()
  WHERE email = 'sebastian.ravenna@gmail.com';

  RAISE NOTICE '✅ Seed completo. org_id = %  |  cat_id = %', v_org_id, v_cat_id;

END;
$$;
