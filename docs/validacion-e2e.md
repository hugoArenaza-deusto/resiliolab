# ResilioLab · Checklist de prueba manual

Fecha ______  Navegador ______  Versión o commit ______  Persona ______

Marca una casilla después de observar el resultado. Si falla, apunta el escenario, la acción, el resultado real y el segundo simulado. Usa una cuenta de prueba y conserva los originales al experimentar. Las casillas representan tu revisión personal.

## Acceso, biblioteca y editor

- [ ] Abrir localhost:8080, registrarse, cerrar sesión y volver a entrar. Una contraseña incorrecta muestra un error. La correcta recupera la biblioteca.
- [ ] Alternar Claro y Oscuro. Revisar legibilidad de nodos, conexiones, botones y gráficos en editor, directo y comparación.
- [ ] Abrir cada una de las cinco aplicaciones en **Guía de arquitecturas**. Comprobar el nombre, las conexiones y el ejercicio. Guardar y volver a **Mis escenarios**. Reabrir tras refrescar.
- [ ] Crear un escenario. Añadir componentes pulsando y arrastrando, moverlos, cambiar la etiqueta y conectar desde los selectores y desde el lienzo.
- [ ] Probar una conexión duplicada, incompatible y un ciclo entre servicios. El editor debe explicar el rechazo. Quitar un nodo y verificar que desaparecen sus conexiones.
- [ ] Probar la validación con cero plazas o con el final del pico anterior a su inicio. Corregir y guardar.
- [ ] Duplicar una plantilla guardada, editar la copia, eliminarla y comprobar que el original permanece.
- [ ] Abrir una ventana privada con una segunda cuenta. Su biblioteca y sus experimentos deben ser independientes.

## Cinco aplicaciones

| Hecho | Prueba | Resultado que buscar |
|---|---|---|
| [ ] | Fútbol. Usar la semilla 42 y seguir dos consultas con clave derbi. Repetir con la caché desactivada. | Un acierto termina en Resultados recientes. Sin caché, la petición admitida que completa el recorrido pasa por Partidos. El pico empieza en 10 s y termina en 20 s. |
| [ ] | Comercio. Buscar un paquete de Compradores y otro de Empleados. En una copia subir solo Compradores de 8 a 32 solicitudes/s. | Las dos rutas confluyen en Inventario común. Comparar cola, latencia y rechazos con la ejecución inicial. |
| [ ] | Streaming. Guardar una ejecución base. En otra, añadir una réplica antes del segundo 10 y retirar una tras el estreno. | El contador pasa de 2 a 3 y vuelve a 2. Comparar completadas, cola y rechazos durante el mismo intervalo. |
| [ ] | Reparto. Inspeccionar un pedido completado. Degradar Pagos, esperar más de 3 s simulados y restaurar la latencia. | El pedido normal visita Restaurante, Pagos y Registro. Un pedido que agota el plazo en Pagos termina antes de Registro. Tras recuperar, vuelven a completarse pedidos. |
| [ ] | Soporte. Guardar una ejecución con PRIORITY y duplicar con FIFO. Mantener semilla y tráfico. | El inspector distingue urgente (0) y normal (7). Comparar las mismas solicitudes urgentes mientras hay cola y leer sus tiempos. La prioridad afecta al siguiente turno disponible. |

## Directo, políticas y diagnóstico

- [ ] Pausar, esperar, avanzar **Un evento** y reanudar. El tiempo queda detenido durante la pausa y el paso procesa un evento pendiente.
- [ ] Probar 0,01×, 0,1×, 0,5×, 1×, 2× y 4×. Comparar el reloj simulado con el real. Salir al menú y volver al directo activo.
- [ ] En el inspector elegir un ID concreto, anterior, siguiente y último. Recorrer sus saltos y comprobar el nodo resaltado y el estado de la petición.
- [ ] Inyectar y retirar un pico y el tráfico abusivo. Activar el límite de 8 solicitudes/s durante la sobrecarga. Observar los rechazos por límite y los eventos aplicados.
- [ ] Simular caída de un microservicio, ver la marca en el grafo y los fallos, luego recuperarlo. Observar nuevas solicitudes completadas.
- [ ] En Reparto activar el circuit breaker de Pagos y degradar esa dependencia. Tras fallos repetidos aparecen rechazos por circuito abierto. Restaurar y observar la recuperación.
- [ ] En Fútbol probar la secuencia A,B,A,C,A con capacidad de caché 2. Comparar LRU y FIFO usando la misma semilla y la misma carga. Anotar aciertos y fallos.
- [ ] En Streaming comparar ROUND_ROBIN y LEAST_CONNECTIONS en el gateway. Mantener iguales las réplicas y el pico. Registrar p95, rechazos y completadas.
- [ ] Dejar terminar una ejecución por duración y finalizar otra manualmente. Verificar los estados COMPLETED y STOPPED y que cesan las muestras.

## Meteorología, historial y operación

- [ ] En Meteorología consultar Open-Meteo. Comprobar fecha, temperatura y latencia. Si el proveedor falla, anotar el error o la fecha de la última observación disponible.
- [ ] En el editor marcar la consulta meteorológica antes de simular. Cuando hay observación, inspeccionar el paquete 1 a 0,01× y distinguir el intercambio HTTP de los saltos simulados.
- [ ] Pulsar Guardar experimento en marcha, finalizar y abrir Mis experimentos. Esperar FINALIZED y reproducir. Mover el selector y comprobar muestras y eventos.
- [ ] Comparar dos ejecuciones y añadir una tercera finalizada. Verificar la referencia, las diferencias y las series. Anotar p95 junto con rechazos y completadas.
- [ ] Eliminar un experimento de prueba. Verificar que desaparece de la lista y que sus escenarios siguen disponibles.
- [ ] Consultar /api/health y /api/openapi.json. Tras cerrar sesión, una petición a /api/auth/me debe devolver 401.
- [ ] Ejecutar make acceptance desde la raíz. El entorno temporal comprueba aislamiento REST/WS, reintentos, reconexión y persistencia tras reiniciar PostgreSQL y el motor. Adjuntar la ruta del log.
- [ ] Volver a localhost tras la suite. Deben seguir disponibles los escenarios privados de tu cuenta y las cinco plantillas de la guía.

**Resultado** ______  **Registro o capturas** ______  **Incidencias y pasos para reproducir** ______
