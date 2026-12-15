# ResilioLab — Roadmap de hitos para Codex

**Versión:** 1.0 — 23 de noviembre de 2026. **Deadline:** 15 de diciembre de 2026.

**Fuentes de verdad:** Especificación técnica v2 + PowerPoint final. **Estado del código:** pendiente de verificar en Git.

## Restricciones no negociables

- FastAPI/SimPy para simulación, Node.js para Open-Meteo, Fastify Gateway, React TS y PostgreSQL JSONB.
- REST para control/CRUD, SSE interno Python→Fastify, WS externo Gateway→SPA.
- Componentes virtuales no son contenedores reales.
- No usar datos ficticios como métricas del motor en rutas integradas.
- Sin estrés o ataques a Open-Meteo ni otras APIs reales.
- Sesiones HttpOnly revocables, autorización por owner, Replay solo al finalizar.
- Conservar todo el contenido comprometido para diciembre; cualquier reducción se documenta.

## Milestones y tareas

### M0 — Especificación (Hasta el 27 oct. 2026)

**Objetivo:** Definir qué se construye y por qué.

- [x] **M0-01** Consolidar requisitos, usuarios y alcance del prototipo. — Evidencia: Documento aprobado.
- [x] **M0-02** Aprobar arquitectura Fastify + FastAPI + Node.js + PostgreSQL. — Evidencia: Diagrama y fronteras de servicios.
- [x] **M0-03** Definir cuatro vistas SPA, seis componentes, seis políticas, crisis y defensas. — Evidencia: Funcionalidades trazables.
- [x] **M0-04** Preparar diapositivas y base del diseño de datos/API. — Evidencia: Presentación de 17 slides.

**Definition of Done:** La presentación expone arquitectura, funcionalidad, tecnologías, datos, UI y despliegue; el diseño se puede usar como fuente de verdad.

### M1 — v0.1 · Fundación (23–25 nov. 2026)

**Objetivo:** Que todos los servicios arranquen y se comuniquen de forma reproducible.

- [x] **M1-01** Crear monorepo, dependencias, scripts de desarrollo y README de arranque. — Evidencia: Repositorio reproducible.
- [x] **M1-02** Levantar React/Vite, Fastify, FastAPI, Node integrator y PostgreSQL con Compose. — Evidencia: 5 componentes en marcha.
- [x] **M1-03** Configurar migraciones de esquema PostgreSQL (SQLAlchemy + Alembic propuestos). — Evidencia: Migración repetible.
- [x] **M1-04** Definir schemas de Scenario, Simulation, Command y Telemetry; OpenAPI base. — Evidencia: Contrato versionado.
- [x] **M1-05** Implementar /health y llamada SPA → Gateway → FastAPI. — Evidencia: Smoke test verde.
- [x] **M1-06** Configurar lint, formato y tests iniciales por lenguaje. — Evidencia: CI local utilizable.

**Definition of Done:** En entorno limpio, docker compose up --build arranca servicios; GET /api/health funciona a través del Gateway, Postgres está accesible solo internamente y se ejecutan pruebas básicas.

### M2 — v0.2 · Vertical slice (26–29 nov. 2026)

**Objetivo:** Demostrar una simulación real, desde el navegador hasta SimPy y de vuelta.

- [x] **M2-01** Implementar DES: peticiones, recursos, cola acotada y latencia. — Evidencia: Tests causales.
- [x] **M2-02** Conectar manager ↔ worker por IPC y controlar estado/tiempo. — Evidencia: Una ejecución aislada.
- [x] **M2-03** Exponer POST /api/simulations y endpoint de comandos; respuestas 202/estado. — Evidencia: API operativa.
- [x] **M2-04** Establecer SSE interno multiplexado y /ws público con simulationId/sequence. — Evidencia: Telemetría por cliente.
- [x] **M2-05** Crear pantalla Live con valores procedentes del backend y una crisis de tráfico. — Evidencia: Demo en navegador.
- [x] **M2-06** Validar que introducir una crisis y rate limiting cambian métricas coherentes. — Evidencia: Prueba de efecto.

**Definition of Done:** Desde la SPA se inicia una simulación SimPy, se observan métricas verdaderas, un pico de tráfico incrementa carga/colas y rate limiting afecta solicitudes admitidas/rechazadas. No hay datos inventados en el frontend.

### M3 — v0.4 · Usuario y editor (30 nov.–2 dic. 2026)

**Objetivo:** Convertir la demo fija en una aplicación privada y configurable.

- [x] **M3-01** Tablas User/UserSession + endpoints auth + cookie revocable. — Evidencia: Auth funcional.
- [x] **M3-02** Aplicar autorización de recursos y WS; Origin/CSRF básicos. — Evidencia: Aislamiento entre cuentas.
- [x] **M3-03** Implementar Scenario JSONB, CRUD y duplicación con source_scenario_id. — Evidencia: Persistencia tras reinicio.
- [x] **M3-04** Integrar React Flow, Zustand y formulario de nodos/conexiones. — Evidencia: Editor usable.
- [x] **M3-05** Crear adaptador Open-Meteo con timeout, caché, allowlist y respuesta normalizada. — Evidencia: Sin carga al proveedor.

**Definition of Done:** Dos cuentas solo ven sus propios escenarios. Un usuario puede construir/duplicar un grafo válido, volver a abrirlo y ejecutar una simulación. Integrador consulta Open-Meteo de manera limitada y etiquetada.

### M4 — v0.6 · Resiliencia y políticas (3–6 dic. 2026)

**Objetivo:** Completar la semántica funcional comprometida del simulador.

- [x] **M4-01** Generalizar motor a 6 componentes, recursos de BD, cache con claves y External API. — Evidencia: Tests de cada nodo.
- [x] **M4-02** Implementar las 6 políticas con entradas deterministas de prueba. — Evidencia: Diferencias observables.
- [x] **M4-03** Implementar cuatro crisis: spike, outage, degradation, abusive traffic simulado. — Evidencia: Eventos con sim_time.
- [x] **M4-04** Implementar rate limit, add/drain replicas, circuit breaker y cache enable/disable. — Evidencia: Defensas causales.
- [x] **M4-05** Cancelar timeouts/caídas liberando recursos; proteger colas y procesos. — Evidencia: Sin leaks ni deadlocks.
- [x] **M4-06** Comparar dos simulaciones concurrentes con ID y usuario correctos. — Evidencia: Aislamiento y capacidad.

**Definition of Done:** Las seis políticas afectan al comportamiento; cada crisis y defensa genera métricas y eventos verificables. Dos ejecuciones no comparten estado. Open-Meteo no recibe tráfico sintético ofensivo.

### M5 — v0.8 · Evidencia y replay (7–10 dic. 2026)

**Objetivo:** Cerrar el ciclo completo: simular, guardar, finalizar, reproducir y comparar.

- [x] **M5-01** Persistir 8 entidades principales, índices, ownership y borrado de escenarios desacoplado. — Evidencia: Migraciones y FK.
- [x] **M5-02** Aplicar Save: cuota 10, secuencia de corte, ARCHIVING→RECORDING→FINALIZED. — Evidencia: No duplica registro.
- [x] **M5-03** Almacenar muestras 1 Hz simulado, eventos y observaciones por lotes. — Evidencia: Historias completas.
- [x] **M5-04** Endpoints /experiments/{id}, /events, /metrics, /replay y /compare. — Evidencia: REST protegido.
- [x] **M5-05** Interfaz Replay de solo lectura, scrubber y comparativa A/B. — Evidencia: Análisis post-finalización.
- [x] **M5-06** Prueba de persistencia tras reiniciar servicios. — Evidencia: Histórico intacto.

**Definition of Done:** Save a mitad conserva antes y después del guardado; una finalización habilita replay, un run sin guardar desaparece y comparar dos finalizados funciona. No se recalculan métricas simuladas durante el replay.

### M6 — v0.9 · Integración y congelación (11 dic. 2026)

**Objetivo:** Cerrar funcionalidades y evitar nuevas incorporaciones antes de la entrega.

- [x] **M6-01** Ejecutar matriz de pruebas E2E y pruebas de autorización. — Evidencia: E2E verde.
- [x] **M6-02** Verificar límites/colas/errores y pérdida/reconexión SSE/WS. — Evidencia: Sin fallos bloqueantes.
- [x] **M6-03** Congelar funcionalidades, etiquetar release candidate y abrir solo issues de corrección. — Evidencia: RC creada.

**Definition of Done:** Un usuario completa el recorrido sin manipulación manual de la BD, con Open-Meteo opcional ante caída del proveedor y sin fallos críticos conocidos.

### M7 — v1.0 RC · Estabilización (12–14 dic. 2026)

**Objetivo:** Preparar una entrega repetible, segura y defendible.

- [x] **M7-01** Probar docker compose up --build desde cero y reconstruir BD con migraciones. — Evidencia: Arranque limpio.
- [x] **M7-02** Validar seguridad de cookies, CSRF, permisos, Origin WS y límites. — Evidencia: Matriz de seguridad verde.
- [x] **M7-03** Corregir bugs bloqueantes; pulir UI sin tocar semántica del modelo. — Evidencia: Sin regresiones.
- [x] **M7-04** Preparar guía de demo y fallback de datos observados de Open-Meteo. — Evidencia: Demo repetible.
- [x] **M7-05** Congelar versión, registrar cambios y revisión final del checklist. — Evidencia: Release candidata.

**Definition of Done:** El prototipo se ejecuta en otra máquina con Docker Compose e instrucciones; hay evidencias de prueba y un guion para demostrarlo en pocos minutos.

### M8 — v1.0 · Entrega (15 dic. 2026)

**Objetivo:** Entregar el prototipo final y conservar un estado reproducible.

- [x] **M8-01** Ejecutar smoke test final y revisar entregables, rutas y credenciales demo. — Evidencia: Demo pasa.
- [ ] **M8-02** Etiquetar versión final y generar paquete según plataforma de entrega. — Evidencia: Artefacto definitivo.
- [ ] **M8-03** Comprobar recepción/subida de la entrega antes del cierre. — Evidencia: Entrega verificada.

**Definition of Done:** Se entrega aplicación HTML5 de microservicios con Python y Node.js, REST Gateway y PostgreSQL, interfaz operativa y documentación suficiente para arrancarla.

## Matriz de pruebas

- [x] T01 (M3/M7): Login + logout + cookie revocada. **Esperado:** Acceso al cerrar sesión queda denegado.
- [x] T02 (M3/M7): Aislamiento de cuentas y sesiones. **Esperado:** B no puede leer escenario, experimento ni WS de A.
- [x] T03 (M3): CRUD y duplicación de escenario. **Esperado:** Original inmutable y clon editable tras reinicio.
- [x] T04 (M3/M4): Topología inválida. **Esperado:** Back rechaza aristas no permitidas/ciclos no admitidos y exceso de límites.
- [x] T05 (M2): Carga y saturación. **Esperado:** Más demanda provoca cola o rechazos/latencia causalmente.
- [x] T06 (M4): FIFO frente a Priority. **Esperado:** Pedidos prioritarios adelantan a pendientes normales, no a los activos.
- [x] T07 (M4): Round Robin frente a Least Conn.. **Esperado:** Con réplicas desiguales cambia la asignación.
- [x] T08 (M4): LRU frente a FIFO. **Esperado:** Con claves/capacidad controladas varía la expulsión/hit rate.
- [x] T09 (M4): Cuatro crisis simuladas. **Esperado:** Cada crisis modifica estado y emite un evento con sim_time.
- [x] T10 (M4): Cuatro defensas. **Esperado:** Cambian admisión, réplicas, circuito o hits; sin inventar KPIs.
- [x] T11 (M4): Time-out, caída y draining. **Esperado:** Se liberan recursos y hay motivos de error distinguibles.
- [x] T12 (M2/M4): SSE → WebSocket. **Esperado:** Cada run recibe solo sus métricas sin mezclas.
- [x] T13 (M6): Reconexión y snapshot REST. **Esperado:** Recuperación del estado sin fabricar histórico faltante.
- [x] T14 (M2/M4): Controles DES. **Esperado:** Pause/Step/speed afectan avance simulado, no consultas externas.
- [x] T15 (M3/M4): Open-Meteo real vs sintético. **Esperado:** Estado/latencia HTTP etiquetados; sin estrés al proveedor.
- [x] T16 (M5): Save mitad de ejecución. **Esperado:** Recupera histórico anterior y posterior al Save.
- [x] T17 (M5): Save duplicado y cuota 10. **Esperado:** Una run = un experimento; no se supera la cuota concurrentemente.
- [x] T18 (M5): Replay solo de finalizados. **Esperado:** Se reproducen snapshots; no se recalcula SimPy.
- [x] T19 (M5): Comparación justa A/B. **Esperado:** Mismo patrón de demanda/crisis; variar una política/defensa.
- [x] T20 (M5/M7): Persistencia tras reinicio. **Esperado:** ExperimentResult y datos históricos siguen accesibles.
- [x] T21 (M4/M6): Límites de workers y buffers. **Esperado:** No más de 2 workers iniciales ni memoria ilimitada.
- [x] T22 (M1/M7): Arranque desde cero. **Esperado:** Compose + migraciones + usuario demo documentado.

## Disciplina de trabajo

1. Leer AGENTS.md y contratos antes de implementar.
2. Una tarea con alcance y tests por PR/commit.
3. Ejecutar los tests, reportar logs y cambios.
4. No alterar decisiones arquitectónicas sin ADR/revisión.
5. Freeze funcional desde 11 de diciembre.

## Verificación del incremento M1–M3

2026-11-23T17:01:18+01:00 · Aceptación en Docker Compose y Chromium en la máquina de Hugo. Detalle por hito en docs/progreso del repositorio resiliolab. T02 queda parcial hasta disponer de experimentos en M5. T14 combina el worker SimPy probado en Docker con la prueba unitaria del reloj controlado (1×, 2× y 4×). Las observaciones HTTP se solicitan por una ruta independiente del worker.

## Verificación del motor M4

2026-11-24T16:15:55+01:00 · 23 pruebas Python aprobadas, incluidas dos ejecuciones concurrentes en procesos SimPy independientes. Detalles en docs/progreso/M4.md.

M5-01 · Se aplicó la migración a PostgreSQL 16.14 y se verificó que borrar el escenario conserva el resultado y el snapshot después de reabrir el clúster.

2026-11-24T16:26:48+01:00 · T21 verificado con dos workers en procesos independientes, cuatro ejecuciones en espera y rechazo de la séptima. Las pruebas cubren el límite de la cola de comandos, la retención de ejecuciones, el descarte para suscriptores lentos y el límite de tamaño de trama SSE. El historial de grabación conserva una muestra por segundo simulado y eventos de control, con topes de 600 segundos y 4096 comandos por ejecución.

## Aceptación integrada M5–M7

2026-11-24T16:35:20+01:00 · 30 pruebas Python y 7 Node aprobadas. Chromium confirmó el guardado concurrente, la autorización entre cuentas, la reconexión, el replay con selector temporal y la comparación A/B tras reiniciar los servicios. Registro local: test-results/acceptance-20261124T163057-fgdTel.log. La prueba de cuota usó transacciones PostgreSQL concurrentes. Las etiquetas RC/final y la entrega académica siguen pendientes.

2026-11-24T16:39:11+01:00 · M6 y M7 cerrados con la candidata local `v1.0.0-rc.1` en `35318fe`. Los registros de ambos hitos recogen el alcance congelado y las pruebas.

2026-11-24T16:42:14+01:00 · Hugo confirmó la salida `Smoke final OK` con Compose y el script corregido en `d0e6b01`. El smoke verificó la conexión a PostgreSQL mediante /api/health y la portada del gateway. La demo usa registro local con credenciales elegidas por quien la ejecuta.

## Revisión visual posterior a M8

- [x] UI-01 · Aplicar la composición de las diapositivas 13–15 a la biblioteca, al editor, al directo y al análisis, con tema claro y oscuro. Una prueba de interfaz con datos simulados verificó la navegación desde la biblioteca, el cambio de tema y la presentación de un nodo degradado y su telemetría.
- [ ] UI-02 · Revisar ambas paletas y la distribución en navegador con Hugo antes de cerrar el diseño.

- [x] UI-03 · Acceso con una topología animada y navegación lateral con iconos y texto.
- [x] UI-04 · Paleta de seis componentes, colocación por arrastre o pulsación e inicio de simulación desde el editor.
- [x] UI-05 · Animar las conexiones con transferencias recientes del motor y recuperar la vista de la simulación desde el menú.
- [x] UI-06 · Comparar dos ejecuciones finalizadas mediante series de rendimiento y latencia, resultados y diferencias respecto a la primera selección.

Una prueba local de interfaz con dependencias gráficas sustituidas ejercitó la paleta, la conversión de coordenadas al soltar, el guardado antes de simular y la comparación de tres ejecuciones homónimas. El modelo SimPy verificó que un acierto de caché deja inactivo el enlace hacia la base de datos tras la ventana de un segundo simulado. La revisión visual con Docker y navegador sigue en UI-02.

- [x] UI-07 · Inspeccionar cada solicitud por ID, payload, estado y saltos, con velocidades de 0,01×, 0,1× y 0,5×. Índice temporal privado por simulación.
- [x] UI-08 · Agrupar crisis y mitigaciones y describir el efecto de cada intervención junto a su control.
- [x] UI-09 · Inspeccionar el GET, la respuesta JSON y su procedencia. UI-19 sustituye la inyección inicial por la consulta al alcanzar el nodo.
- [x] UI-10 · Identificar la pestaña de la SPA con un favicon de topología.
- [x] UI-11 · Abrir ejemplos editables desde la guía de arquitecturas y comparar sus resultados con la misma carga.

Verificación local de UI-07 a UI-11: 26 pruebas de motor, contratos, autorización y workers; prueba del integrador con respuesta controlada; comprobación del inspector y de las descripciones en DOM. Los tres ejemplos pasan el contrato Scenario y se ejecutan con SimPy. La revisión en navegador con el despliegue sigue abierta en UI-02.

- [x] UI-12 · Abrir en localhost cinco aplicaciones configuradas y comprobar su recorrido desde la guía hasta la telemetría final. Chromium verificó Fútbol, Comercio con inventario compartido, Streaming, Reparto y Soporte. Evidencia local en test-results/acceptance-20261214T114048-mzebGk.log.
- [x] M8-04 · Reproducir el despliegue desde src/ y preparar los materiales exigidos. Smoke aprobado en una copia independiente, README de instalación, PDF de cinco diapositivas y ZIP local de 68 443 bytes con README.txt y presentación.
- [ ] M8-05 · Publicar la revisión aceptada en el repositorio público y comprobar acceso anónimo a src/ y presentation/. El repositorio está privado. La revisión manual de Hugo y el justificante académico siguen pendientes.
- [x] UI-13 · Mantener visibles los nodos durante las actualizaciones del directo. Chromium vigiló las cinco plantillas hasta COMPLETED. Evidencia en test-results/acceptance-20261214T114810-zXVY9V.log.
- [x] UI-14 · Seleccionar nodos y aplicar intervenciones desde el inspector lateral, con métricas, paquetes y eventos en el panel inferior. Chromium verificó el cambio de réplicas y el recorrido entre paneles. Evidencia en test-results/acceptance-20261214T120855-Qn2rNr.log.
- [x] UI-15 · Conectar por clic derecho y selección de destino, editar propiedades y quitar nodos. Chromium verificó resaltado, cancelación, conexión y eliminación.
- [x] UI-16 · Agrupar ocho prácticas por tema y explicar la función y configuración de cada nodo. Chromium recorrió las ocho fichas y ejecutó las cinco aplicaciones. Evidencia de UI-15 y UI-16 en test-results/acceptance-20261214T122402-KvSDrE.log.
- [x] UI-17 · Consultar el propósito de los seis tipos de nodo y la ayuda de las doce propiedades en el inspector. Chromium abrió y cerró las ayudas conservando los valores. Evidencia en test-results/acceptance-20261214T123000-9YGIPF.log.
- [x] UI-18 · Consultar los seis tipos de nodo en Estudio, desplegar ejemplos y pasar a las prácticas. Chromium verificó el recorrido en test-results/acceptance-20261214T171355-6AToqI.log.

- [x] UI-19 · Open-Meteo por nodo, generador periódico, prácticas bajo demanda y estación, caché de respuestas e inspección del GET y replay. Chromium verificó llegada al nodo, bloqueo de aceleración, acierto de caché y persistencia. Evidencia local en test-results/acceptance-20261214T175048-IdIXgL.log.
- [x] UI-20 · Guardar tras COMPLETED y STOPPED, repetir y reproducir sin duplicados. Chromium verificó el guardado tras 68 segundos en directo. Evidencia en docs/progreso/M8.md y test-results/acceptance-20261214T180029-imxCcY.log.
- [x] UI-21 · Interpretar el balance final, recorrer muestras y eventos y revisar cada nodo. Chromium verificó la navegación y el ancho móvil en test-results/acceptance-20261214T180936-QtLvba.log.
- [x] UI-22 · Cambiar la referencia y usar el mismo periodo. Evidencia histórica en test-results/acceptance-20261214T182203-YGGXaW.log. UI-24 limita la selección a dos experimentos.
- [x] UI-23 · Explorar diez prácticas en una galería con filtro por tema y vista previa del grafo. Chromium verificó filtros, columnas, recorrido y ancho móvil en test-results/acceptance-20261215T223028-1S3nRh.log.
- [x] UI-24 · Elegir exactamente dos experimentos y reproducirlos a la vez. Chromium verificó sustitución, bloqueo del tercero, pausa, velocidad, referencia y contadores del periodo común en test-results/acceptance-20261215T223028-1S3nRh.log.
- [x] UI-25 · Resumir las diferencias en configuración, arquitectura e intervenciones. Chromium comprobó el despliegue exclusivo de los grupos en test-results/acceptance-20261215T223921-rlrSEs.log.
- [x] UI-26 · Ampliar el recorrido sin estirar la tarjeta. Chromium comprobó diez diagramas numerados, altura de tarjeta, cierre con Escape, retorno del foco y ancho móvil en test-results/acceptance-20261215T223921-rlrSEs.log.
- [x] UI-27 · Buscar escenarios, alternar galería y lista y abrir el menú de acciones. Chromium verificó el filtro, la miniatura y el cierre con Escape en test-results/acceptance-20261215T225237-72LqRG.log.
- [x] UI-28 · Buscar y ordenar grabaciones y consultar su rendimiento antes de reproducirlas. Chromium verificó búsqueda, gráfica y reproducción en test-results/acceptance-20261215T225106-gTfViE.log. Se comprobó el orden por fecha con datos controlados.
- [x] UI-29 · Explorar seis nodos y seguir tres recorridos didácticos. Chromium comprobó los seis tipos y el acierto de caché en test-results/acceptance-20261215T225237-72LqRG.log. Las tres rutas se revisaron también a 390 px.
- [x] UI-30 · Empezar desde cero, plantilla o guía y editar con paleta e inspector. Chromium probó el lienzo vacío, la plantilla, el arrastre, las conexiones y las prácticas en test-results/acceptance-20261215T225237-72LqRG.log.
- [x] NET-01 · Ampliar cinco conexiones y enrutar por clave y por pesos. Validar ciclos y claves. Evidencia en src/simulation/test_links.py y test-results/acceptance-20261215T231119-6fEY4i.log.
- [x] NET-02 · Configurar latencia y pérdidas, inspeccionar tráfico y conservar métricas en la reproducción. Dos prácticas en Rutas y enlaces. Prueba de persistencia con pesos 3 y 1 en docs/progreso/M8.md.
- [x] UI-31 · Estudio con dos ramas y cuatro políticas. Chromium verificó la reserva por clave, pérdida y vencimiento a 390 px en test-results/acceptance-20261215T232256-xe0yLY.log.
- [x] UI-32 · Destinos resaltados y nodos incompatibles atenuados en Estudio. Pruebas en src/tests/e2e/run.mjs y verificación de los tres recorridos en docs/progreso/M8.md.
- [x] UI-33 · Cuándo usar cada conexión y qué implican varias salidas. Chromium verificó 14 ejemplos en el bloque de Estudio de src/tests/e2e/run.mjs. Véase docs/progreso/M8.md.
- [x] UI-34 · Resaltar destinos y conectar con + al editar. Chromium verificó selección, creación y exclusión de duplicados en src/tests/e2e/run.mjs. Evidencia en docs/progreso/M8.md.
