# Estado de ResilioLab

Actualizado 2026-11-24T16:39:11+01:00 (Europe/Madrid). M1, M2 y M3 aceptados en la máquina de Hugo con Docker Compose y Chromium. Cada registro conserva la secuencia de trabajo, los aprendizajes y la evidencia de cierre.

| Hito | Estado | Registro |
|---|---|---|
| M0 · Especificación | Documentado | [Diseño](docs/progreso/M0.md) |
| M1 · Fundación | DONE | [Arranque y contratos](docs/progreso/M1.md) |
| M2 · Primera simulación | DONE | [Motor y telemetría](docs/progreso/M2.md) |
| M3 · Usuario y editor | DONE | [Escenarios privados y Open-Meteo](docs/progreso/M3.md) |
| M4 · Resiliencia y políticas | Motor verificado | [Pruebas causales](docs/progreso/M4.md) |
| M5 · Evidencia y replay | DONE | [Persistencia y ciclo de grabación](docs/progreso/M5.md) |
| M6 · Integración | DONE · v1.0.0-rc.1 | [Matriz verificada](docs/progreso/M6.md) |
| M7 · Estabilización | DONE · candidata revisada | [Arranque, seguridad y demo](docs/progreso/M7.md) |
| M8 · Entrega | Publicado · TESTING pendiente de revisión personal | [Cierre técnico](docs/progreso/M8.md) |

La primera aceptación detectó una etiqueta ambigua en el editor. La segunda pasó las 20 pruebas unitarias e integró registro, edición, control de SimPy, dos cuentas, aislamiento de WebSocket, Open-Meteo y persistencia tras reinicio. La matriz y el estado de las pruebas transversales están en [el roadmap](docs/roadmap.md).

El encargo continúa por el roadmap. La primera revisión visual toma como referencia las diapositivas 13–15 del PowerPoint final. El croquis y la aceptación visual de Hugo siguen pendientes. Hugo conserva el control de los commits.

La revisión de interfaz del 26 de noviembre incorpora el menú lateral, la paleta de nodos, el inicio de simulación desde el editor, la actividad por enlace y la comparación de varias ejecuciones. UI-03 a UI-06 están implementadas y UI-02 continúa pendiente de revisión en navegador.

La guía de arquitecturas ofrece tres escenarios de aprendizaje. El inspector permite recorrer paquetes y distinguir el intercambio HTTP observado del recorrido simulado. Las crisis y defensas incluyen el efecto de cada intervención. Véanse UI-07 a UI-11 en el roadmap.

2026-12-14T11:43:26+01:00 · UI-12 y M8-04 verificados. Las cinco nuevas aplicaciones se abren en Guía de arquitecturas y conviven con las tres prácticas anteriores. El código reproducible está en src/, la presentación en presentation/ y la checklist de Hugo en docs/validacion-e2e.md. Estado de entrega TESTING, pendiente de revisión personal, publicación del repositorio y recepción académica. Véase docs/progreso/M8.md.

2026-12-14T11:50:29+01:00 · UI-13 verificada en Chromium. El directo conserva las dimensiones de los nodos al recibir telemetría.

2026-12-14T12:11:17+01:00 · UI-14 implementada en localhost sobre a4b1fec. Aceptación técnica superada. UI-02 sigue en TESTING con Hugo.

2026-12-14T12:26:27+01:00 · UI-15 y UI-16 en localhost. Menú de nodo y guía didáctica validados en Chromium. Revisión visual de Hugo pendiente en UI-02.

2026-12-14T12:32:22+01:00 · UI-17 verificada en localhost. Ayuda contextual en las propiedades del editor. UI-02 continúa pendiente de revisión de Hugo.

2026-12-14T17:16:27+01:00 · UI-18 verificada. Estudio reúne las seis fichas de nodos y enlaza con la guía. Revisión visual de Hugo pendiente en UI-02.

2026-12-14T17:53:27+01:00 · UI-19 verificada. Open-Meteo se activa en cada API externa. La guía incluye Tiempo bajo demanda y Estación meteorológica. Revisión manual en docs/validacion-e2e.md.

2026-12-14T18:04:38+01:00 · UI-20 verificada en Chromium. Guardado manual tras finalizar, confirmación y nueva ejecución. Revisión de Hugo en docs/validacion-e2e.md.

2026-12-14T18:12:35+01:00 · UI-21 verificada en Chromium. Reproducción guiada desde Mis experimentos. Pendiente la revisión didáctica de Hugo con docs/validacion-e2e.md.

2026-12-14T18:24:43+01:00 · UI-22 verificada en Chromium. Comparación de ejecuciones con referencia editable y periodo común. Revisión didáctica pendiente en docs/validacion-e2e.md.

2026-12-15T22:35:54+01:00 · UI-23 y UI-24 · TESTING. Galería de diez prácticas y comparación sincronizada de dos grabaciones. Aceptación automática superada. Revisión visual pendiente en docs/validacion-e2e.md. Véase docs/progreso/M8.md.

2026-12-15T22:41:56+01:00 · UI-25 y UI-26 · TESTING. Diferencias agrupadas y recorridos ampliados. Aceptación automática superada. Revisión visual pendiente en docs/validacion-e2e.md.

2026-12-15T22:55:25+01:00 · UI-27 a UI-30 · TESTING. Propuesta visual sin commit sobre 4b4d431. Dos aceptaciones automáticas superadas. Pendiente la revisión de Hugo en docs/validacion-e2e.md.

2026-12-15T23:15:27+01:00 · NET-01 y NET-02 · TESTING. Nuevas rutas, ajustes por enlace y dos prácticas. Aceptación automática superada. Pendiente la revisión de Hugo en docs/validacion-e2e.md.

2026-12-15T23:25:47+01:00 · UI-31 · TESTING. Estudio de rutas y enlaces verificado en Chromium. Pendientes la revisión visual de Hugo y la fase de persistencia de la suite general.

2026-12-15T23:29:35+01:00 · UI-32 · TESTING. Destinos en Estudio verificados en Chromium. Pendiente revisión visual.

2026-12-15T23:32:39+01:00 · UI-33 · TESTING. Ejemplos de las 14 conexiones y comportamiento con varias salidas. Pendiente revisión didáctica.

2026-12-15T23:38:09+01:00 · UI-34 · TESTING. Editor con destinos resaltados y conexión rápida. Verificado en Chromium, pendiente revisión visual.

2026-12-15T23:42:24+01:00 · M8-04 y M8-05 · PDF, ZIP y repositorio público. Aceptación técnica superada. Pendiente presentación de la entrega en el campus.

2026-12-15T23:48:31+01:00 · M8-04 y M8-05 · Presentación centrada en el laboratorio, con notas y demo A/B. El ZIP contiene PowerPoint y README.txt. Pendiente el envío académico.
