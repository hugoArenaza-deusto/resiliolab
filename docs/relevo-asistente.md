# Relevo para Claude · Asistente de experimentos

> Nota de actualización. Este relevo conserva el diagnóstico previo del refactor. Para la implementación de IA prevalece [el plan definitivo](plan-rag.md), limitado a las comparativas con Ollama local.
14 de diciembre de 2026 · Plan propuesto, pendiente de implementación. Hugo quiere que cualquier estudiante entienda qué pasó en cada ejecución y pueda interpretar las diferencias. Prioridad de entrega mañana. Mantén operativas las comparaciones aunque falte la clave o falle el proveedor.

## Antes de tocar código

Lee AGENTS.md, PLANS.md, el último registro de docs/progreso/M8.md y los contratos afectados. Comprueba de nuevo ambos estados con `git worktree list`, `git status -sb` y `git diff HEAD --stat`. Este documento está en el árbol principal. Desde resiliolab-refactor se lee con `cat ../resiliolab/docs/relevo-asistente.md`.

| Evidencia al preparar el relevo | resiliolab | resiliolab-refactor |
|---|---|---|
| Rama y base | main, e0ebd5a, cinco commits por delante de origin/main | refactor-idiomatico, e0ebd5a |
| Estado antes del plan | Limpio | 53 archivos versionados modificados y 10 nuevos sin seguimiento |
| Simulación en directo | Live.tsx reúne telemetría, paquetes e inspectores | useTelemetry, usePacket, liveModel, Measure, NodeInspector y PacketInspector extraídos |
| Instalación Docker | npm install en frontend y gateway | npm ci en ambos, necesita incluir los package-lock.json nuevos |
| Última aceptación local en test-results/ | acceptance-20261214T182203-YGGXaW.log | acceptance-20261214T183348-AKGkFU.log |
| Resultado registrado | 36 Python, 8 Node, Chromium y persistencia tras reinicio aprobados | 36 Python, 8 Node y comparación de tres aprobados. Falla la reproducción móvil en src/tests/e2e/run.mjs:307 antes de terminar el recorrido tras reinicio |

Las pruebas E2E son idénticas byte a byte. El cambio de formato en muchos archivos impide medir calidad por el tamaño del diff. El refactor aporta una separación útil del directo y mejora la reproducibilidad si se incluyen los archivos nuevos. No hay evidencia de una ventaja funcional en comparativas. Ambos tienen UI-22. Se revisaron registros existentes, sin ejecutar otra suite durante la planificación.

**Recomendación de entrega.** Partir de la versión validada e0ebd5a en una rama de trabajo limpia y separar el asistente del refactor. Si se trabaja en el directorio principal, respetar este documento y la entrada de PLANS.md. No cambiar de rama con los cambios de Claude encima, sobrescribirlos ni incorporarlos al commit del asistente. Si se prefiere continuar sobre el refactor, aislar primero su trabajo en commits propios y validar. Sin commit, otro checkout de refactor-idiomatico solo contiene la base común.

**Pendiente independiente UI-21.** Reproducir el salto a 390 × 844 después de abrir la tabla de nodos y cambiar a p95. Medir scrollWidth, innerWidth y elementos que desbordan al cambiar el tamaño y tras ResizeObserver. Comparar con la espera de UI-22. Si es transitorio, esperar al ajuste del gráfico antes de comprobar el ancho. Si persiste, corregir el elemento responsable. Conservar la aserción. Un fallo aislado no demuestra que lo introdujera el refactor.

## Alcance y orden de implementación

Los siguientes IDs son de planificación. Los tiempos son orientativos para una persona familiarizada con el repositorio y con un proveedor ya elegido. Si solo queda una hora, priorizar IA-01 y una demostración local honesta. Reservar tiempo para validar y empaquetar. La estimación anterior de 30–60 minutos para el botón no cubría autorización, privacidad, fallos y pruebas completas.

### IA-01 · Explicación local útil sin credenciales · 30–60 min

- [ ] Crear un panel reutilizable en src/frontend/src/ExperimentAssistant.tsx. Entrar desde Comparison.tsx con «Explícame la comparación» y desde Replay.tsx con «Explícame este experimento». Si falta tiempo, completar primero la comparativa.
- [ ] Reutilizar experimentData.ts, samplesFor, outcome y describe. Extraer de Comparison.tsx la selección de periodo y el cálculo de diferencias para compartirlos. Mostrar una explicación breve basada en reglas, etiquetada «Resumen local». Conservar la vista existente.
- [ ] Mostrar un hecho por ejecución, una diferencia frente a la referencia y una propuesta de prueba. Indicar el periodo y las solicitudes pendientes. Si cambia la referencia, la selección, el periodo o el instante, invalidar el informe anterior y cancelar solicitudes pendientes.
- [ ] Verificar el ejemplo de 80/100 frente a 85/100. El cambio es de 5 puntos porcentuales. Al invertir la referencia pasa a −5. Sin tráfico el porcentaje no se calcula.

### IA-02 · Explicación opcional mediante LLM · 60–120 min más pruebas

- [ ] Elegir con Hugo el proveedor, modelo y presupuesto si no están definidos. Sin clave, continuar con IA-01 y un proveedor simulado solo para pruebas. No contratar servicios ni consumir cuota sin autorización.
- [ ] Añadir POST /api/experiments/explain en src/simulation/experiments.py con modelos de entrada y salida. Mantener el proxy Fastify, la sesión, el origen y X-ResilioLab existentes. No aceptar métricas calculadas por el cliente como evidencia.
- [ ] Recibir entre 1 y 10 UUID únicos, referencia incluida en la lista, periodo completo o común, e instante opcional para una sola ejecución. En una comparación de más de dos, mantener todas las seleccionadas. Validar todas con current_user y detail(..., finalized=True) antes de invocar al proveedor. Leer history y cerrar la conexión antes de esperar la red. Una cuenta ajena debe obtener 404, una ejecución no finalizada 409 y una selección inválida 422.
- [ ] Crear src/simulation/analysis.py. Reducir cada ejecución a datos verificables del intervalo, con orden estable y alias E1, E2 y N1, N2. Incluir generadas, completadas, fallos por motivo, pendientes, cola máxima observada e instante, p95 del último segundo disponible en el corte, cambios de configuración e intervenciones relevantes. Si falta p95 en el corte, indicar que no hubo respuestas. No calcular el p95 global promediando percentiles.
- [ ] Para el periodo común usar la última marca positiva compartida por todos, sin interpolar. Para un cierre manual sustituir la última muestra coincidente por el resumen final o añadir el corte fraccionario, como samplesFor. En reproducción excluir los eventos posteriores al instante elegido. Comprobar paridad con los números de la interfaz mediante casos fijos.
- [ ] FastAPI solo tiene red privada. Seguir el patrón de src/simulation/weather.py y delegar la conexión externa a src/integrations/server.mjs y un módulo nuevo assistant.mjs con POST interno /explain. integrations ya tiene salida de red en src/compose.yaml. Evitar un microservicio adicional y cambios al motor, WebSocket o PostgreSQL.
- [ ] Configurar clave y modelo opcionales solo en integrations, documentar nombres en .env.example y src/README.md. Actualizar contratos en src/contracts. Limitar tamaño, frecuencia, coste y tiempo de espera. Avisar antes de enviar datos y llamar solo al pulsar el botón. Excluir nombres libres, claves de petición, credenciales, correos, cookies, UUID reales, JSON meteorológico e historial bruto.
- [ ] Pedir respuesta breve en español, de solo lectura y sin herramientas. Separar hechos, posibles explicaciones y una prueba cambiando una variable. Renderizar cifras desde datos locales y validar referencias del modelo. Texto plano, sin HTML. Ante timeout, 429, respuesta inválida o indisponibilidad, conservar el resumen local y permitir reintentar.

Ejemplo de entrada pública propuesta, con dos identificadores ficticios.

```json
{
  "experimentIds": ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"],
  "referenceId": "11111111-1111-4111-8111-111111111111",
  "period": "common",
  "intent": "explain"
}
```

Ejemplo de respuesta didáctica usando la prueba local de fútbol.

> En 12 segundos llegaron 182 solicitudes a cada ejecución. La primera completó las 182 y la segunda completó 127. En la segunda fallaron 55 por problemas de componente. La caída de Marcadores coincide con el descenso de respuestas. Repite con la misma semilla y el mismo pico, cambiando únicamente la caída para comprobar su efecto.

### IA-03 · Preguntas de seguimiento · Solo si queda margen

- [ ] Añadir preguntas sugeridas sobre colas, fallos, latencia y la siguiente prueba. Después admitir texto libre acotado y contexto breve en memoria. Advertir que la pregunta se enviará al proveedor. No persistir conversaciones ni permitir cambios sobre escenarios o simulaciones.
- [ ] Si se entrega solo el botón, describirlo como explicación bajo demanda. Si solo funciona IA-01, documentar que se trata de reglas locales y no presentar una integración LLM como operativa.

## Validación de entrega

- [ ] Probar dos y tres ejecuciones, nombres repetidos, inversión de referencia, parada manual, periodos distintos, cero tráfico, ausencia de p95, caída y recuperación, y cambio de contexto durante una respuesta lenta.
- [ ] Probar acceso cruzado de cuentas, sesión ausente, IDs duplicados, sin clave, proveedor lento y JSON inválido. Comprobar que ninguna petición inválida llega al proveedor y que las pruebas automáticas no gastan cuota.
- [ ] Añadir pruebas en src/simulation/test_analysis.py, src/integrations/assistant.test.mjs y src/tests/e2e/run.mjs. Ejecutar `make acceptance` en la raíz y revisar el registro completo. Para probar en localhost coordinar el despliegue con Hugo, ya que ambos árboles comparten el nombre Compose y el puerto. Ejecutar `./scripts/smoke.sh` en el despliegue que corresponda y `git diff --check`.
- [ ] Actualizar docs/validacion-e2e.md, PLANS.md, docs/progreso/M8.md y ambos roadmaps con evidencia. Separar por propósito los commits de refactor, corrección móvil, explicación local e integración LLM. No publicar secretos. Revisar la presentación y la entrega pública de la versión realmente probada.
