# ResilioLab · Checklist de prueba manual

Fecha ______  Navegador ______  Versión o commit ______  Persona ______

Marca una casilla después de observar el resultado. Si falla, apunta el escenario, la acción, el resultado real y el segundo simulado. Usa una cuenta de prueba y conserva los originales al experimentar. Las casillas representan tu revisión personal.

## Acceso, biblioteca y editor

- [ ] Abrir localhost:8080, registrarse, cerrar sesión y volver a entrar. Una contraseña incorrecta muestra un error. La correcta recupera la biblioteca.
- [ ] Alternar Claro y Oscuro. Revisar legibilidad de nodos, conexiones, botones y gráficos en editor, directo y comparación.
- [ ] Abrir cada una de las cinco aplicaciones en **Guía de arquitecturas**. Comprobar el nombre, las conexiones y el ejercicio. Guardar y volver a **Mis escenarios**. Reabrir tras refrescar.
- [ ] UI-27 · Alternar entre galería y lista, buscar por nombre, abrir el menú de tres puntos y cerrarlo con Escape.
- [ ] UI-28 · Buscar y ordenar grabaciones. Contrastar la gráfica y las cifras de una finalizada con su reproducción. Revisar la selección en móvil.
- [ ] UI-30 · Abrir un lienzo en blanco, la plantilla meteorológica y la guía desde Nuevo escenario. Añadir componentes pulsando y arrastrando, moverlos, cambiar la etiqueta y conectar desde los selectores y desde el lienzo.
- [ ] En Fútbol, seleccionar Marcadores y abrir «¿Para qué sirve este nodo?». Cambiar Plazas a 5, consultar las ayudas de Plazas y Réplicas con «?» y confirmar que sigue indicando 5. Seleccionar Resultados recientes y comprobar que la ayuda de política de caché distingue LRU de FIFO.
- [ ] En la plantilla meteorológica añadir una API externa. Hacer clic derecho en Weather y elegir Conectar. Solo la API nueva debe tener el contorno discontinuo. Cancelar con Escape y repetir pulsando en el destino. Confirmar que aparece el enlace y ya no se ofrece duplicarlo.
- [ ] Abrir el menú del destino, editar su etiqueta y elegir Quitar nodo. Deben desaparecer el componente y su enlace. Probar también Conectar desde aquí en el inspector.
- [ ] UI-29 · En Estudio explorar los seis nodos. Seguir una primera consulta hasta la base de datos, repetir con acierto de caché y probar la ruta externa. Comprobar que «Practicar en la guía de arquitecturas» abre las prácticas.
- [ ] En la guía desplegar las prácticas de Comercio y Streaming. Identificar dónde compiten las dos aplicaciones y qué decide el gateway. Comparar las plazas, réplicas y tiempos indicados con las propiedades del editor.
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

- [ ] En «Compra con dos proveedores», pulsar Pasarela de pago en el grafo. El inspector debe mostrar sus visitas, cola, caída, degradación y circuito. Desplegar la ayuda con «?» y cerrarla.
- [ ] Seleccionar Compra con el desplegable del inspector. Comprobar que aparecen los controles de réplicas. Volver a Tráfico global pulsando el fondo del grafo.
- [ ] Alternar Métricas, Paquetes y Eventos. Elegir un paquete y comprobar que la ruta queda resaltada mientras se inspecciona. En Eventos, confirmar que se identifican la acción y el nodo afectado.

- [ ] Pausar, esperar, avanzar **Un evento** y reanudar. El tiempo queda detenido durante la pausa y el paso procesa un evento pendiente.
- [ ] Probar 0,01×, 0,1×, 0,5×, 1×, 2× y 4×. Comparar el reloj simulado con el real. Salir al menú y volver al directo activo.
- [ ] En el inspector elegir un ID concreto, anterior, siguiente y último. Recorrer sus saltos y comprobar el nodo resaltado y el estado de la petición.
- [ ] Inyectar y retirar un pico y el tráfico abusivo. Activar el límite de 8 solicitudes/s durante la sobrecarga. Observar los rechazos por límite y los eventos aplicados.
- [ ] Simular caída de un microservicio, ver la marca en el grafo y los fallos, luego recuperarlo. Observar nuevas solicitudes completadas.
- [ ] En Reparto activar el circuit breaker de Pagos y degradar esa dependencia. Tras fallos repetidos aparecen rechazos por circuito abierto. Restaurar y observar la recuperación.
- [ ] En Fútbol probar la secuencia A,B,A,C,A con capacidad de caché 2. Comparar LRU y FIFO usando la misma semilla y la misma carga. Anotar aciertos y fallos.
- [ ] En Streaming comparar ROUND_ROBIN y LEAST_CONNECTIONS en el gateway. Mantener iguales las réplicas y el pico. Registrar p95, rechazos y completadas.
- [ ] Dejar terminar una ejecución por duración y finalizar otra manualmente. Verificar los estados Completada y Finalizada y que cesan las muestras.

## Open-Meteo, historial y operación

- [ ] Simular un escenario con un nodo API externa en modo Open-Meteo. Comprobar en el inspector el GET, su estado HTTP y su latencia. Si el proveedor falla, anotar el error o la fecha de la última observación disponible.
- [ ] En Tiempo bajo demanda seleccionar el nodo Open-Meteo y revisar la ubicación. Simular a 1×. Comparar en Paquetes el GET real y un acierto posterior con el mismo JSON. Desactivar la caché y comprobar los rechazos por límite si se consulta en menos de 5 s.
- [ ] En Estación meteorológica comprobar los paquetes en 0, 10, 20 y 30 s. Pausar y reanudar. Guardar la ejecución y comprobar las observaciones en el replay.
- [ ] En una copia, cambiar la API a Simulado. Verificar que se puede modificar el tiempo de servicio y cambiar la velocidad.
- [ ] UI-20 · Dejar que termine por tiempo. Mantener la vista en directo abierta 68 segundos. Pulsar Guardar experimento y esperar Experimento guardado. Comprobar en Mis experimentos que solo hay una copia y que la reproducción incluye el inicio y las métricas finales.
- [ ] UI-20 · Pulsar Volver a simular, pausar, reanudar y pulsar Finalizar. Intentar volver a simular sin guardar y cancelar el aviso. Guardar y comprobar que el segundo resultado tiene su propia entrada.
- [ ] Pulsar Guardar experimento en marcha, finalizar y abrir Mis experimentos. Esperar al estado Finalizado y reproducir. Mover el selector y comprobar muestras y eventos.
- [ ] UI-21 · Reproducir una ejecución con un pico y una caída. Comprobar que completadas, fallidas o rechazadas y en curso suman todas las generadas. Verificar los motivos de los fallos.
- [ ] UI-21 · Pulsar Desde el inicio, pausar, mover el selector y volver al final. El balance superior no cambia. La línea vertical y los datos del instante avanzan juntos. Alternar entre las dos gráficas y comprobar qué ocurre al faltar respuestas.
- [ ] UI-21 · Elegir una caída en la cronología. Abrir la actividad por nodo y comprobar el estado de la primera muestra posterior. Si hubo cola, saltar al máximo observado y localizar dónde se acumularon las solicitudes. Repetir con ancho de móvil.
- [ ] UI-22 · Comparar dos ejecuciones con una sola propiedad distinta. Verificar la propiedad y sus valores. Invertir la referencia y comprobar que la diferencia en puntos porcentuales cambia de sentido.
- [ ] UI-22 · Comparar una ejecución completa con otra detenida antes. Elegir el periodo común y cotejar los totales con el mismo instante en cada reproducción. Si no comparten muestras después del inicio, comprobar el aviso.
- [ ] UI-22 · Cambiar selección y comprobar que se conservan A y B. Distinguir las ejecuciones del mismo nombre por letra y fecha. Desplegar las crisis y defensas, comprobar la cola máxima, los rechazos y las pendientes. Alternar las dos gráficas y ocultar una serie desde la leyenda.
- [ ] UI-22 · Comparar una ejecución sin solicitudes con otra con tráfico. La primera debe indicar Sin tráfico y evitar una diferencia porcentual ficticia.
- [ ] UI-23 · Filtrar la galería por tema y volver a Todas. Contrastar cada miniatura con el recorrido y el editor en tema claro y oscuro.
- [ ] UI-24 · Marcar A y B y comprobar que no se puede añadir un tercero. Quitar A, sustituirla y verificar que B se mantiene. Revisar la selección en móvil.
- [ ] UI-24 · Reproducir dos grabaciones de distinta duración, pausar, cambiar la velocidad y mover el reloj. Verificar tráfico, colas, fallos y que el panel que termina primero conserva su última muestra. Repetir con el periodo común.
- [ ] UI-25 · Comparar Reparto con Fútbol. Revisar configuración, nodos exclusivos e intervenciones por separado. Cambiar la referencia y confirmar que las columnas A y B se mantienen.
- [ ] UI-26 · Abrir Ver recorrido desde una tarjeta filtrada. Relacionar los números del diagrama con la explicación de los nodos, cerrar con Escape y comprobar que la tarjeta conserva su lugar. Volver a abrir y pasar al editor.
- [ ] Eliminar un experimento de prueba. Verificar que desaparece de la lista y que sus escenarios siguen disponibles.
- [ ] Consultar /api/health y /api/openapi.json. Tras cerrar sesión, una petición a /api/auth/me debe devolver 401.
- [ ] Ejecutar make acceptance desde la raíz. El entorno temporal comprueba aislamiento REST/WS, reintentos, reconexión y persistencia tras reiniciar PostgreSQL y el motor. Adjuntar la ruta del log.
- [ ] Volver a localhost tras la suite. Deben seguir disponibles los escenarios privados de tu cuenta y las cinco plantillas de la guía.

**Resultado** ______  **Registro o capturas** ______  **Incidencias y pasos para reproducir** ______

- [ ] NET-01 · En Tienda subir el fallo de Entrada a Pagos al 100 %. Verificar el paquete 3 y comprobar que el catálogo sigue disponible. Repetir con dos claves duplicadas y comprobar el rechazo al guardar.
- [ ] NET-02 · En Despliegue gradual comparar pesos 9 y 1 con 1 y 1. Guardar y abrir Actividad de los enlaces. Probar también un enlace de 3000 ms y revisar los vencimientos.
- [ ] UI-31 · En Estudio abrir Rutas y enlaces. Alternar entre pagos y catalogo por clave. Probar pérdida del 100 % y luego latencia de 3000 ms. Revisar la lectura de las dos ramas en móvil y escritorio.
- [ ] UI-32 · En Nodos y recorridos seleccionar Gateway y después Base de datos. Comprobar que los destinos marcados pasan de tres a ninguno y que se puede seleccionar cualquier nodo atenuado.
- [ ] UI-33 · En Estudio comparar Generador con API externa y con Microservicio. Revisar la diferencia entre el reparto del gateway y las consultas en orden del microservicio.
- [ ] UI-34 · Seleccionar Generador en el editor. Comprobar destinos en verde y conectar dos con +. Revisar el encuadre y comprobar que pulsar un nodo cambia sus propiedades visibles sin crear enlaces.
