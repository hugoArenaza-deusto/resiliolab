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
| M8 · Entrega | Smoke aprobado · pendiente canal académico | [Cierre técnico](docs/progreso/M8.md) |

La primera aceptación detectó una etiqueta ambigua en el editor. La segunda pasó las 20 pruebas unitarias e integró registro, edición, control de SimPy, dos cuentas, aislamiento de WebSocket, Open-Meteo y persistencia tras reinicio. La matriz y el estado de las pruebas transversales están en [el roadmap](docs/roadmap.md).

El encargo continúa por el roadmap. El diseño visual espera el croquis de Hugo. Hugo conserva el control de los commits.
