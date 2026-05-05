# 🏐 BuzzerLive Vóley
## Plan de Acción — Documento de Especificación
**Versión 1.0 — Marzo 2026**
Raven-Net | Sebastian & Fernando

---

## Índice

1. [Módulos de la Aplicación](#1-módulos-de-la-aplicación)
2. [Planilla de Partido](#2-planilla-de-partido)
3. [Configuración del Torneo](#3-configuración-del-torneo)
4. [Control de Partido en Vivo](#4-control-de-partido-en-vivo)
5. [Rotaciones y Líbero](#5-rotaciones-y-líbero)
6. [Sustituciones Regulares](#6-sustituciones-regulares)
7. [Sanciones y Disciplina](#7-sanciones-y-disciplina)
8. [Árbitros y Delegados de Mesa](#8-árbitros-y-delegados-de-mesa)
9. [Tiempos de Set](#9-tiempos-de-set)
10. [Persistencia Offline / Online](#10-persistencia-offline--online)
11. [Panel Público para Espectadores](#11-panel-público-para-espectadores)
12. [Roles y Permisos](#12-roles-y-permisos)
13. [Exportación y Reportes](#13-exportación-y-reportes)
14. [Arquitectura Técnica](#14-arquitectura-técnica)

---

## 1. Módulos de la Aplicación

- **Gestión de Torneos** — formatos (grupos, eliminatoria, todos contra todos, copa), categorías (masculino, femenino, mixto, por edad), configuración reglamentaria por torneo (ver Sección 3)
- **Equipos y Jugadores** — ABM de equipos y planteles, capitán, vicecapitán, líbero, cuerpo técnico
- **Planilla de Partido — Básica o Avanzada** — una sola planilla configurable; la diferencia está en el nivel de operación (ver Sección 2)
- **Control de Partido en Vivo — Scorer** — marcador punto a punto, cancha visual, rotaciones automáticas, tiempos (ver Sección 4)
- **Rotaciones y Líbero** (ver Sección 5)
- **Sustituciones Regulares** — cupo configurable por torneo, control de pares (ver Sección 6)
- **Sanciones y Disciplina** — tarjetas, W.O., expulsiones, acumulación entre partidos (ver Sección 7)
- **Árbitros y Delegados de Mesa** — árbitro principal obligatorio, resto opcionales (ver Sección 8)
- **Tiempos de Set** — hora de inicio y fin por set, duración calculada automáticamente (ver Sección 9)
- **Persistencia Offline / Online** (ver Sección 10)
- **Panel Público para Espectadores** — reutiliza el dashboard existente de BuzzerLive con adaptaciones de vóley (ver Sección 11)
- **Fixture y Programación** — manejado por el código existente de BuzzerLive
- **Roles y Permisos** (ver Sección 12)
- **Exportación y Reportes** — PDF planilla oficial, imágenes para Instagram (ver Sección 13)

---

## 2. Planilla de Partido

La planilla (Acta de Juego FIVB) siempre tiene los mismos campos. La diferencia entre Básica y Avanzada no es qué se registra, sino con cuántos operadores se trabaja y qué controles automáticos están activos.

> ✓ Cualquier torneo puede usar planilla Básica o Avanzada con cualquier combinación de reglas reglamentarias. Una liga infantil puede usar Avanzada sin líbero. Un torneo semi-pro puede usar Básica con reglas FIVB estrictas.

### 2.1 Básica vs. Avanzada

| Campo / Funcionalidad | 🟢 Básica (scorer solo) | 🔵 Avanzada (scorer + estadístico) |
|---|---|---|
| **PRE-PARTIDO** | | |
| Nombre de la competencia | ✅ | ✅ |
| Sede, estadio, fecha, hora programada | ✅ | ✅ |
| Fase / ronda / número de encuentro | ✅ | ✅ |
| División y categoría | ✅ | ✅ |
| Jugadores (número + nombre) | ✅ | ✅ |
| Capitán y vicecapitán | ✅ | ✅ |
| Cuerpo técnico | Solo DT | ✅ Completo |
| Registro del Líbero | Opcional (config. torneo) | ✅ 1 o 2 líberos |
| Firma digital capitanes y DT | Confirmación simple | ✅ Firma digital |
| Árbitro principal | ✅ Obligatorio | ✅ Obligatorio |
| Árbitro 2°, scorer, asistente, jueces de línea | Opcionales — campos disponibles | Opcionales — campos disponibles |
| **DURANTE EL PARTIDO** | | |
| Alineación inicial por set (pos I a VI) | ✅ Registro simple | ✅ + validación orden |
| Quién saca primero (inicio de set) | ✅ Manual | ✅ Manual |
| Cancha visual con posiciones y rotaciones | ✅ Solo visual | ✅ + indicador sacador |
| Pelota indicadora del equipo que saca | ✅ | ✅ |
| Rotación automática al cambio de saque | ✅ | ✅ |
| Hora de inicio de cada set | ✅ | ✅ |
| Marcador punto a punto | ✅ | ✅ |
| Control de rotación (orden del sacador) | Visual — árbitro decide | ✅ Alerta automática |
| Tiempos técnicos automáticos (pts 8 y 16) | Según config. torneo | ✅ Automático |
| Tiempos solicitados | ✅ Registro manual | ✅ + control del límite |
| Sustituciones regulares | ✅ Registro básico | ✅ + control límite y par |
| Control del Líbero | ❌ No aplica | ✅ Completo |
| Registro de sanciones | ✅ Registro simple | ✅ + penalizaciones automáticas |
| Hora de fin de cada set | ✅ | ✅ |
| **ESTADÍSTICAS** | | |
| Stats básicas (aces, errores saque, cambios) | ✅ Automático | ✅ |
| Stats avanzadas (ataque, recepción, bloqueo, defensa, armado) | ❌ | ✅ Requiere estadístico en mesa |
| **CIERRE DEL PARTIDO** | | |
| Resultado final y duración total | ✅ | ✅ |
| Export PDF planilla oficial | ✅ | ✅ |
| Firma cierre (árbitros, capitanes, scorer) | Confirmación simple | ✅ Firma digital completa |

> ⚠ Las estadísticas avanzadas solo están disponibles en planilla Avanzada porque requieren un segundo operador. No es una limitación técnica sino operativa.

### 2.2 Datos Pre-Partido

- Encabezado: nombre de competencia, sede, estadio, fase, número de encuentro, división, categoría, fecha y hora programada
- Equipos: nombre, jugadores (número + nombre), capitán identificado, cuerpo técnico
- Árbitro principal: obligatorio. Resto del cuerpo arbitral y delegados: opcionales (ver Sección 8)
- Líbero: en renglón especial según configuración del torneo
- Sorteo: lado de cancha de cada equipo y quién saca primero en el set 1

> ✓ La alineación inicial (posiciones I a VI) se registra antes de cada set, no solo al inicio del partido.

### 2.3 Cierre del Partido

- Resultado final en sets y puntos por set
- Duración de cada set y duración total calculadas automáticamente
- Resumen de sanciones aplicadas durante el partido
- Confirmación / firma de árbitros, capitanes y scorer
- Generación automática del PDF de la planilla oficial al cierre

---

## 3. Configuración del Torneo

El administrador configura cada parámetro de forma individual. No hay presets rígidos: cada torneo arma su propio conjunto de reglas.

> ⚠ Los parámetros se definen al crear el torneo y aplican a todos sus partidos. No se pueden modificar una vez iniciado el torneo, salvo por el admin con confirmación explícita.

| Parámetro | Opciones disponibles | Aplica a |
|---|---|---|
| **REGLAMENTO GENERAL** | | |
| ¿Se juega con Líbero? | ○ Sí ● No | Básica y Avanzada |
| ¿Cuántos líberos? | ● 1 ○ 2 (si líbero activo) | Básica y Avanzada |
| Sets para ganar el partido | ● 2 de 3 ○ 3 de 5 | Básica y Avanzada |
| Puntos para ganar set regular | [ editable — default 25 ] | Básica y Avanzada |
| Puntos set decisivo | [ editable — default 15 ] | Básica y Avanzada |
| Diferencia mínima para ganar set | ○ 1 punto ● 2 puntos | Básica y Avanzada |
| **TIEMPOS Y SUSTITUCIONES** | | |
| Tiempos técnicos automáticos | ○ Sí (pts 8 y 16) ● No | Básica y Avanzada |
| Tiempos solicitados por equipo/set | [ editable — default 2 ] | Básica y Avanzada |
| Sustituciones máximas por set | [ editable — default 6 ] | Básica y Avanzada |
| **CONTROL REGLAMENTARIO** | | |
| Control de rotaciones | ○ Estricto ○ Alerta soft ● Solo visual | Solo Avanzada |
| Validación posición Líbero | ○ Estricto ○ Alerta soft ● Solo visual | Solo Avanzada |
| ¿El Líbero puede sacar? | ○ Sí ● No | Solo Avanzada |
| **JUGADORES Y ESTADÍSTICAS** | | |
| Numeración de camisetas válida | ● Libre ○ 1–99 ○ 1–20 (FIVB) | Básica y Avanzada |
| Estadísticas avanzadas activas | ○ Sí ● No (requiere estadístico en mesa) | Solo Avanzada |

> ✓ Los parámetros marcados como "Solo Avanzada" dependen de controles que el scorer solo no puede operar.

---

## 4. Control de Partido en Vivo

El scorer opera el partido en tiempo real. El elemento central es la cancha visual con las posiciones de los jugadores y la pelota indicadora del saque.

### 4.1 Cancha Visual

- Posiciones I a VI mostradas en su ubicación relativa en la cancha
- El líbero se muestra en color diferente al resto del equipo
- El jugador en posición I (sacador actual) se resalta visualmente
- Una pelota 🏐 se muestra del lado del equipo que tiene el saque

> ℹ La cancha muestra el orden de rotación correcto según lo registrado. No detecta posiciones físicas reales — el árbitro sigue siendo quien valida el overlap.

### 4.2 Rotación Automática

**Lógica por punto:**
- El scorer registra "Punto equipo A" o "Punto equipo B"
- Si el equipo que anotó **tenía el saque**: solo suma el punto, no hay rotación ni cambio de pelota
- Si el equipo que anotó **recuperó el saque**: suma el punto, rota sus posiciones en sentido horario y mueve la pelota a su campo

**Inicio de cada set:**
- El scorer indica manualmente quién saca el primer punto (definido por sorteo)
- A partir del primer punto la app toma el control automático
- Es el único momento en que el scorer define el sacador manualmente

### 4.3 Pantalla del Scorer

- Cancha visual con posiciones de ambos equipos y pelota indicadora
- Marcador en tiempo real (puntos del set actual y sets ganados)
- Botones de punto para cada equipo — acción principal
- Botones de tiempo solicitado para cada equipo
- Acceso rápido a sustituciones y sanciones
- Botones "Iniciar set" y "Finalizar set" para registro de tiempos
- Indicador de sustituciones usadas / disponibles por equipo
- Indicador de tiempos solicitados usados / disponibles por equipo

---

## 5. Rotaciones y Líbero

### 5.1 Sistema de Rotaciones

Los 6 jugadores ocupan posiciones numeradas I a VI en sentido horario. Cuando el equipo recupera el saque, todos rotan una posición: el jugador de posición II pasa a la I y se convierte en el nuevo sacador.

**Regla de posición (overlap):**
- En el momento exacto del saque cada jugador debe respetar su posición relativa respecto a sus vecinos
- Cada delantero debe estar más cerca de la red que su par trasero de la misma columna
- Cada jugador lateral derecho debe estar más a la derecha que su par de la misma fila
- Una vez que el árbitro pita el saque, los jugadores pueden moverse libremente

**Faltas de rotación:**
- Falta de posición: un jugador no respeta su posición relativa en el momento del saque
- Falta de orden: un jugador saca cuando no le corresponde según la rotación
- Penalización en ambos casos: punto + saque para el rival, vuelta al orden correcto
- Las faltas siempre las decide el árbitro; el scorer las registra cuando son señaladas

**Modos de control (configurables por torneo):**
- Solo visual: la cancha muestra el orden correcto sin alertas ni bloqueos
- Alerta soft: avisa si el sacador no coincide con el esperado, pero permite continuar
- Estricto: bloquea el registro si el sacador no coincide con el orden esperado

### 5.2 El Líbero

Jugador especializado en defensa con camiseta de color diferente. Solo activo cuando el torneo lo habilita en configuración.

**Restricciones:**
- Solo puede jugar en zona trasera (posiciones IV, V, VI)
- No puede atacar por encima del borde superior de la red
- No puede bloquear ni intentar bloqueo
- No puede sacar (salvo configuración especial del torneo)
- No puede colocar con dedos en zona delantera si el balón va a ser atacado

**Sistema de cambio:**
- Entra reemplazando a cualquier jugador de zona trasera antes del pitido del saque
- Sus entradas y salidas no cuentan como sustituciones regulares
- Debe haber al menos un rally (jugada completa) entre dos entradas consecutivas
- El par no está predefinido: se fija en la primera entrada del partido
- Una vez fijado el par, no puede cambiarse voluntariamente
- El par se actualiza automáticamente si el jugador par es sustituido regularmente
- El líbero debe salir antes de que su par rotacional pase a zona delantera

**Lógica del par:**
- Primera entrada del líbero por #9 → par queda fijado: Líbero ↔ #9
- #9 es sustituido por #7 (sustitución regular) → par se actualiza: Líbero ↔ #7
- #9 vuelve por otra posición → no afecta el par (sigue siendo Líbero ↔ #7)
- El par solo cambia cuando el jugador de la ranura del líbero es sustituido

> ⚠ El par está atado a la ranura de rotación, no al jugador. Cualquier sustitución en otra posición no lo afecta.

---

## 6. Sustituciones Regulares

Cupo editable en la configuración del torneo (default: 6, reglamento FIVB). Se reinicia en cada set.

> ✓ El cupo editable permite adaptarse desde ligas infantiles sin límite hasta torneos FIVB con máximo 6.

### 6.1 Regla del Par de Sustitución

- El jugador que salió solo puede volver por el mismo jugador que lo reemplazó
- Este intercambio solo puede ocurrir una vez por set
- Una vez que el titular vuelve, ninguno de los dos puede volver a intercambiarse ese set
- Un jugador que nunca entró puede sustituir a cualquiera con cupo disponible

### 6.2 Casos Especiales

**Sustitución por lesión:**
- Si el lesionado ya agotó su par, puede entrar un jugador excepcional que no haya participado ese set
- Si no hay ninguno disponible, se declara W.O. del set
- En planilla Avanzada la app guía este flujo con opción de "sustitución por lesión"

**Sustitución del par del Líbero:**
- Descuenta 1 del cupo de sustituciones
- Actualiza automáticamente el par del líbero al nuevo jugador de esa ranura (solo planilla Avanzada)

**Momento y zona:**
- Solo cuando el balón está muerto, antes del pitido del árbitro para el saque
- El jugador entra por la zona de sustitución frente al anotador
- El árbitro 2° autoriza el cambio; la app registra que fue autorizado

### 6.3 Planilla Básica vs. Avanzada

| Funcionalidad | 🟢 Básica | 🔵 Avanzada |
|---|---|---|
| Registro de quién entra y quién sale | ✅ | ✅ |
| Marcador en el momento del cambio | ✅ | ✅ |
| Control del cupo (usadas / máximo) | Manual — árbitro controla | ✅ Alerta automática |
| Control del par (reingreso válido) | ❌ | ✅ Alerta si reingreso inválido |
| Sustitución por lesión (flujo especial) | Registro simple | ✅ Flujo con excepción reglamentaria |
| Actualización automática del par del Líbero | ❌ | ✅ Automático al sustituir el par |

---

## 7. Sanciones y Disciplina

Escala progresiva definida por la FIVB. Solo el árbitro 1° puede sancionar; la app registra lo que él indica.

> ℹ Las sanciones disciplinarias (tarjetas) son distintas a las faltas de juego. Las faltas de juego solo generan punto al rival sin registro disciplinario.

### 7.1 Escala de Sanciones

| Sanción | Tipo | A quién aplica | Consecuencia inmediata |
|---|---|---|---|
| Tarjeta amarilla | Advertencia | Jugador, técnico o miembro | Ninguna en el marcador. Se registra en planilla. La siguiente infracción del mismo sancionado escala a roja. |
| Tarjeta roja | Penalización | Jugador, técnico o miembro | Punto + saque para el rival de forma inmediata. |
| Amarilla + roja (simultáneas) | Expulsión del set | Jugador o técnico | El sancionado abandona el área por el resto del set. El equipo puede reemplazarlo con una sustitución regular. |
| Roja + roja (descalificación) | Expulsión del partido | Jugador o técnico | Abandona el recinto por el resto del partido. Puede implicar suspensión futura configurable por torneo. |
| W.O. de set | Set perdido | Equipo | Resultado forzado 25-0 (o puntaje configurado). El partido puede continuar. |
| W.O. de partido | Partido perdido | Equipo | Resultado forzado 3-0, 25-0 en cada set (o según config. del torneo). |

### 7.2 Comportamiento por sanción

**Tarjeta amarilla:** no genera penalización en el marcador. La siguiente infracción del mismo sancionado en el partido escala a tarjeta roja.

**Tarjeta roja:** genera punto + saque para el rival inmediatamente. En Avanzada la app aplica el punto automáticamente; en Básica lo hace el árbitro.

**Amarilla + roja:** el sancionado abandona el área por el resto del set. En Avanzada la app bloquea el reingreso.

**Descalificación:** el sancionado abandona el recinto por el resto del partido. En Avanzada la app bloquea cualquier intento de registrarlo.

**W.O. de set:** resultado forzado 25-0 (o puntaje configurado); el partido puede continuar.

**W.O. de partido:** resultado forzado 3-0, 25-0 en cada set; se registra el motivo en observaciones.

### 7.3 Acumulación entre partidos

Configurable por el admin del torneo. Disponible solo en planilla Avanzada. Ejemplos:
- 2 tarjetas rojas en el torneo → suspensión automática de 1 partido (configurable)
- 1 descalificación → suspensión automática de X partidos (configurable)
- Acumulación de amarillas entre partidos (ej: 3 amarillas = 1 roja automática)

### 7.4 Planilla Básica vs. Avanzada

| Funcionalidad | 🟢 Básica | 🔵 Avanzada |
|---|---|---|
| Registro de tarjetas (tipo, jugador, marcador) | ✅ | ✅ |
| Registro de W.O. | ✅ | ✅ |
| Penalización automática (punto al rival tras tarjeta roja) | ❌ Manual | ✅ Automático |
| Historial de sanciones del partido | ✅ Simple | ✅ Con línea de tiempo |
| Control de expulsión (bloquea reingreso) | ❌ | ✅ |
| Acumulación entre partidos del torneo | ❌ | ✅ Configurable |
| Alerta por acumulación de sanciones graves | ❌ | ✅ |
| Observaciones del árbitro en texto libre | ✅ | ✅ |

---

## 8. Árbitros y Delegados de Mesa

Solo el árbitro principal es obligatorio para cerrar la planilla. Todos los demás roles son opcionales pero están disponibles en ambas modalidades.

> ⚠ Sin el árbitro principal cargado, la app no permite cerrar ni firmar la planilla.

### 8.1 Roles disponibles

| Rol | Obligatoriedad | Tipo | Detalle |
|---|---|---|---|
| Árbitro principal (1°) | **Obligatorio** | Árbitro | Nombre, matrícula (opcional). Sin este dato no se puede cerrar la planilla. |
| Árbitro 2° | Opcional | Árbitro | Nombre, matrícula (opcional). |
| Scorer / anotador | Opcional | Mesa | El operador de la app puede registrarse como scorer oficial. |
| Asistente de scorer | Opcional | Mesa | Para estadístico en mesa en planilla Avanzada. |
| Juez de línea 1 | Opcional | Mesa | Nombre. |
| Juez de línea 2 | Opcional | Mesa | Nombre. |
| Juez de línea 3 | Opcional | Mesa | Nombre. |
| Juez de línea 4 | Opcional | Mesa | Nombre. |
| Delegado de mesa | Opcional | Delegado | Representante de la organización. Nombre y club/institución. |

### 8.2 Firma al cierre

Orden de confirmación al cerrar el partido:
1. Árbitro principal — obligatorio para cerrar
2. Árbitro 2° — si fue registrado al inicio
3. Scorer / anotador — si fue registrado
4. Capitanes de ambos equipos — siempre requerido

> ✓ Si un rol opcional no puede firmar al cierre, el scorer puede marcarlo como "ausente al cierre" con observación de texto libre.

### 8.3 Historial por árbitro

En planilla Avanzada: historial de partidos dirigidos, resultado de cada partido y sanciones aplicadas. Útil para asignación de futuros partidos.

---

## 9. Tiempos de Set

No hay cronómetro regresivo ni tiempo de juego corrido. Se registra hora de inicio y fin de cada set; la duración se calcula automáticamente.

> ℹ No hay cronómetro en pantalla. El tiempo es un dato de registro, no de control del juego.

| Dato | Tipo | Comportamiento en la app |
|---|---|---|
| Hora de inicio del set | Obligatorio | Botón "Iniciar set" toma la hora del dispositivo. Editable manualmente en formato HH:MM. |
| Hora de fin del set | Obligatorio | Botón "Finalizar set" toma la hora del dispositivo. Editable manualmente. |
| Duración del set (minutos) | Calculado | Diferencia automática entre fin e inicio. Se recalcula si se edita alguna hora. |
| Duración total del partido | Calculado | Suma de duración de todos los sets. Incluido en el PDF de cierre. |

---

## 10. Persistencia Offline / Online

La app funciona correctamente sin conexión, ante caídas inesperadas y al retomar una sesión interrumpida. Ningún dato cargado se pierde bajo ninguna circunstancia.

> ★ Regla de oro: cada evento se guarda localmente primero y se sincroniza con el servidor después. Nunca al revés.

### 10.1 Flujo por evento

1. El scorer registra cualquier evento (punto, sustitución, sanción, etc.)
2. La app guarda el evento en almacenamiento local (IndexedDB / SQLite) de forma inmediata
3. La UI se actualiza desde el estado local — no espera al servidor
4. El evento se encola para sincronización con Supabase cuando haya conexión

### 10.2 Ante una caída

- Al reabrir, la app lee el estado completo desde el almacenamiento local
- Retoma exactamente donde estaba: marcador, rotaciones, sustituciones, sanciones
- Sincroniza los eventos pendientes en cuanto hay conexión disponible

### 10.3 Modelo de eventos

El estado del partido se construye como una secuencia inmutable de eventos. Al reabrir la app, se reproducen en orden para reconstruir el estado exacto.

| Tipo de evento | Datos que contiene | Notas |
|---|---|---|
| `punto` | Equipo que anotó, marcador resultante, timestamp | Dispara rotación automática si hubo cambio de saque. |
| `rotacion` | Equipo, nuevo array de posiciones I–VI | Generado automáticamente por `punto` cuando corresponde. |
| `sustitucion` | Equipo, jugador que sale, jugador que entra, marcador | Actualiza el par del líbero si corresponde (Avanzada). |
| `libero_entra` | Jugador líbero, jugador par, posición I–VI, marcador | Solo cuando el torneo tiene líbero activo. |
| `libero_sale` | Jugador líbero, marcador | Registra el rally mínimo entre entradas. |
| `sancion` | Tipo, jugador/técnico sancionado, marcador | En Avanzada aplica el punto automáticamente si es tarjeta roja. |
| `tiempo_solicitado` | Equipo, número de tiempo en el set, marcador | Controla el límite por set en Avanzada. |
| `tiempo_tecnico` | Punto en que ocurrió (8 o 16), marcador | Solo si tiempos técnicos automáticos están activos. |
| `inicio_set` | Número de set, hora HH:MM, equipo que saca primero | Hora tomada del dispositivo o cargada manualmente. |
| `fin_set` | Número de set, hora HH:MM, resultado [A, B] | Calcula la duración del set automáticamente. |
| `wo` | Tipo (set/partido), equipo, motivo, observaciones | Fuerza el resultado según configuración del torneo. |

> ✓ Cada evento es inmutable una vez guardado. El estado es siempre el resultado de reproducir todos los eventos en orden.

### 10.4 Indicadores de estado en la UI

- Ícono de conexión visible en todo momento (online / offline)
- Indicador de eventos pendientes de sincronización
- Al recuperar la conexión, sincronización automática sin intervención del scorer

---

## 11. Panel Público para Espectadores

El panel público reutiliza el dashboard existente de BuzzerLive, que ya maneja fixture, tabla de posiciones y partidos en vivo. Para la versión de vóley se agregan las siguientes adaptaciones específicas del deporte:

- **Cancha visual** con posiciones I–VI y rotaciones en tiempo real
- **Pelota 🏐 indicadora** del equipo que saca, que cambia automáticamente con cada cambio de saque
- **Líbero diferenciado** visualmente por color en la cancha
- **Estadísticas adaptadas al vóley** (aces, bloqueos, recepciones, eficiencia, etc.) según el tipo de planilla del torneo

> ℹ Todo lo demás — fixture, tabla de posiciones, acceso al partido en vivo, QR, links compartibles — ya lo maneja el dashboard existente sin cambios.

---

## 12. Roles y Permisos

Los roles y permisos de BuzzerLive Vóley son los mismos que los de BuzzerLive básquetbol. No hay cambios en la estructura de roles ni en la lógica de permisos. Los roles existentes (admin del torneo, scorer, estadístico, árbitro, delegado de equipo y espectador) aplican de la misma forma a los torneos de vóley.

---

## 13. Exportación y Reportes

BuzzerLive Vóley reutiliza la lógica de exportación existente con las siguientes adaptaciones al deporte.

### 13.1 Planilla Oficial PDF

Se genera automáticamente al cerrar el partido. Misma lógica que básquetbol, rediseñada para respetar el formato del Acta de Juego FIVB de vóley. Los campos específicos incorporados son:

- Alineación inicial por set (posiciones I a VI) de ambos equipos
- Registro del Líbero y su par (si el torneo usa líbero)
- Historial de entradas y salidas del Líbero con marcador
- Control de rotaciones y sacadores por set
- Hora de inicio, hora de fin y duración de cada set
- Sustituciones con marcador exacto y par formado
- Sanciones con tipo, sancionado, marcador y observaciones del árbitro
- Cuerpo arbitral completo y firmas al cierre

### 13.2 Imágenes para Instagram

Misma lógica de armado y descarga de imágenes que básquetbol. El contenido cambia para mostrar datos de vóley:

- Post de resultado: sets ganados, puntos por set, duración del partido
- Estadísticas individuales: aces, bloqueos, recepciones, eficiencia de ataque (según planilla Básica o Avanzada)
- Formatos disponibles: post cuadrado (1:1) e historia vertical (9:16)

> ✓ No se requiere rediseño del sistema de generación de imágenes, solo adaptar los campos de datos de básquetbol a los de vóley.

---

## 14. Arquitectura Técnica

BuzzerLive Vóley hereda la misma stack tecnológica que BuzzerLive básquetbol.

### 14.1 Stack heredada sin cambios

| Capa | Tecnología |
|---|---|
| Frontend | React 19 + TypeScript + Vite |
| Backend / DB | Supabase (auth, base de datos, realtime) |
| Mobile | Capacitor (iOS / Android) |
| Persistencia offline | IndexedDB / SQLite + cola de eventos |
| Dashboard público | Componentes existentes de BuzzerLive |

### 14.2 Lo que se reusa sin cambios (~55%)

- Auth y gestión de usuarios
- Estructura de torneos, equipos, fixture y programación
- Sistema offline-first (cola de eventos, sync con Supabase)
- Dashboard público (con adaptaciones visuales menores de vóley)
- Exportación de imágenes para Instagram
- Roles y permisos
- Componentes UI genéricos (botones, modales, tablas, formularios)

### 14.3 Lo que se adapta (~25%)

- **Modelo de datos:** el esquema de tablas incorpora entidades nuevas — rotaciones por set, alineación I–VI, par del líbero, eventos específicos de vóley. Las tablas de `partidos` y `eventos` reciben columnas y relaciones nuevas.
- **Planilla PDF:** rediseño del formato para respetar el Acta de Juego FIVB.
- **Estadísticas:** reemplazo de las stats de básquetbol por las de vóley en todas las vistas (scorer, dashboard público, imágenes de Instagram).
- **Configuración del torneo:** nuevos parámetros específicos de vóley (líbero, overlap, diferencia mínima, etc.).

### 14.4 Lo que es nuevo (~20%)

- **Hook central del scorer** (`useGameActionsVoley` o similar): lógica de rotación automática, control del par del líbero, encadenamiento sustitución → actualización del par, tiempos técnicos automáticos. Sin equivalente directo en básquetbol.
- **Componente de cancha visual:** las 6 posiciones I–VI, rotación animada en sentido horario, pelota indicadora del sacador, líbero diferenciado por color. Componente completamente nuevo.
- **Módulo del Líbero:** tracking del par, validación de rally mínimo entre entradas, alerta de zona (delantera/trasera), integración con sustituciones regulares.

> ★ Situación equivalente a BuzzerLive Fútbol: ~55% reuso, ~25% adaptación, ~20% nuevo. La inversión más importante está en el hook del scorer y el componente de cancha, que son el núcleo del juego en vóley.

---

*BuzzerLive Vóley — Documento vivo, versión 1.0 — Raven-Net 2026*
