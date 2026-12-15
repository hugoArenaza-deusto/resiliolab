# ResilioLab

Laboratorio académico de simulación de microservicios. El motor calcula la telemetría en tiempo virtual. El navegador envía comandos REST y recibe los resultados por WebSocket.

[PowerPoint con notas](presentation/ResilioLab.pptx) · [Presentación final en PDF](presentation/ResilioLab.pdf) · [Instalación y prueba de las API](src/README.md)

## Arranque local

Requiere Docker con Compose v2 y OpenSSL. Desde la raíz del repositorio:

```sh
./scripts/setup.sh
docker compose up --build -d
./scripts/smoke.sh
```

Abre http://localhost:8080. El gateway es la única entrada publicada. PostgreSQL conserva los datos en el volumen pgdata. Para parar usa `docker compose down`. Cambia el puerto y el origen juntos en .env. La contraseña generada por setup.sh es hexadecimal y compatible con la URL de conexión. Para HTTP local usa COOKIE_SECURE=false. El modo seguro exige HTTPS.

Los contratos están en contracts y la especificación en docs/design. PLANS.md y docs/progreso conservan el contexto de cada hito.

## Primer recorrido

1. Crea una cuenta desde la pantalla inicial. La sesión dura hasta ocho horas y caduca tras treinta minutos de inactividad.
2. En **Nuevo escenario** elige un lienzo en blanco, una práctica de la guía o la plantilla meteorológica. La plantilla conecta Clientes, Gateway, Weather y Base de datos. Edita las propiedades, añade nodos y conecta sus extremos. Guarda el escenario. En **Mis escenarios**, usa el buscador y alterna entre galería y lista. El menú de tres puntos permite duplicar o eliminar.
3. Pulsa **Simular**. La vista Live recibe muestras desde Python. Observa la cola y los rechazos, inyecta el pico de demanda ×4 y activa el límite de 8 solicitudes por segundo. **Un evento** avanza un evento SimPy mientras la ejecución está pausada. La gráfica usa tiempo simulado. Para datos meteorológicos reales, elige Open-Meteo en un nodo API externa del editor.

## Guardar y reproducir

El guardado es manual. Pulsa **Guardar experimento** durante la ejecución, en pausa o al terminar, incluso si pulsaste **Finalizar**. La grabación incluye las muestras desde el principio. Cuando aparezca **Experimento guardado**, abre **Mis experimentos**. Guarda antes de salir de la vista en directo. El servidor puede liberar el resultado temporal tras un minuto sin actividad o al reiniciarse.

**Reanudar** continúa una pausa. **Volver a simular** inicia una ejecución nueva del mismo escenario.

En **Mis experimentos** puedes buscar por nombre y ordenar por fecha. Selecciona una grabación finalizada para consultar su gráfica de rendimiento, el porcentaje de completadas, los fallos y el p95 de la última muestra.

Al pulsar **Reproducir**, el resultado final separa las solicitudes completadas, las fallidas o rechazadas y las que seguían en curso al parar. Pulsa **Desde el inicio** o mueve el selector para ver cómo cambiaron los resultados. El balance superior permanece fijo.

La gráfica muestra las solicitudes completadas en el último segundo o su tiempo de respuesta p95. Si el p95 marca 250 ms, al menos el 95 % de las respuestas de ese intervalo tardaron 250 ms o menos. La cronología lleva a la primera muestra disponible desde cada evento. Abre **Actividad de cada nodo** para localizar las colas. La reproducción usa datos guardados y no repite las llamadas externas.

En **Comparar laboratorios**, elige dos experimentos finalizados. A es la referencia inicial. Para sustituir uno, quítalo con la × de su panel y selecciona otro. Cada cuenta tiene diez plazas.

Pulsa **Comparar** para reproducir A y B con el mismo reloj. Puedes pausar, mover el cursor y cambiar la velocidad. Los diagramas resaltan los enlaces con tráfico en el último segundo de cada muestra. Los números sobre los nodos indican solicitudes en cola y una exclamación señala una caída o degradación. Si una ejecución termina antes, conserva su última muestra mientras avanza la otra. El balance inferior corresponde a todo el periodo elegido.

Si una ejecución duró más, elige el periodo común para ver ambas hasta la última muestra que comparten. El porcentaje de completadas se calcula sobre las generadas hasta ese instante. Las que seguían en curso aún podían terminar. Por ejemplo, completar 90 de 100 y luego 170 de 200 aumenta el volumen atendido, pero reduce la proporción del 90 % al 85 %. Son 5 puntos porcentuales menos. En **¿Qué cambió respecto a la referencia?** abre por separado los ajustes, la arquitectura o las intervenciones que difieran. A y B conservan su posición al cambiar la referencia.

Para comparar políticas, duplica un escenario, conserva su semilla, secuencia de claves, duración y demanda, y cambia una sola política. En **API externa → Modo de API**, elige **Real · Open-Meteo** y selecciona la ciudad. Cada solicitud que llega a ese nodo y obtiene plaza puede consultar al proveedor. El laboratorio limita las llamadas reales a una cada cinco segundos y espera un minuto tras un fallo. La simulación funciona a 1×. Una caché en el grafo permite reutilizar la respuesta por clave. El replay lee las observaciones guardadas en PostgreSQL.

## Pruebas

`make check` comprueba los servicios del proyecto de desarrollo en ejecución. `./scripts/acceptance.sh` ejecuta la aceptación integrada desde cero. Guarda la salida con timestamp en test-results. Requiere Bash, Docker Compose, OpenSSL y acceso a los registros para la primera construcción. Usa un nombre de proyecto aleatorio, puerto asignado por Docker y un volumen temporal propio. El navegador Chromium del test recorre registro, edición y simulación. El script reinicia los servicios de su proyecto para comprobar la persistencia. Informa aparte del estado de Open-Meteo si el proveedor no está disponible.

Para desarrollar en un entorno local con Node 22.18+ y Python 3.12, instala las dependencias con `npm install` en cada app Node y `pip install -r src/simulation/requirements-dev.txt` en un entorno virtual. `make lint` comprueba tipos y código, y `make format` aplica el formato. Los tests del motor se ejecutan desde src/simulation con `python -m unittest discover -v`.

## API y límites del incremento

- La API pública en ejecución describe sus operaciones en `/api/openapi.json`. La copia del repositorio es contracts/openapi.json. Las escrituras requieren la cookie de sesión después del login, el encabezado de origen configurado y `X-ResilioLab: spa`. Registro e inicio de sesión también comprueban el origen y la cabecera.
- FastAPI autoriza recursos y escribe en PostgreSQL. Un manager atiende hasta dos workers y cuatro ejecuciones en espera. Una ejecución sin actividad del cliente durante 90 segundos se detiene. La biblioteca permite volver a editar el escenario conservado.
- El gateway distribuye el SSE interno por `/ws`. El cliente solicita `{"type":"subscribe","simulationId":"<uuid>"}` y recupera el estado con `GET /api/simulations/{id}/snapshot`. Los comandos llevan un commandId único por intención. El mismo ID y contenido permite reintentar la orden. El resultado definitivo llega como evento COMMAND_APPLIED o COMMAND_REJECTED.
- El modelo M2–M3 mide completadas durante el último segundo simulado, p95 de sus latencias y rechazos acumulados por causa. El editor ya admite los seis tipos de componente. El editor permite configurar cola, balanceo y expulsión de claves. En Live puedes escalar réplicas, retirar una con draining, degradar una dependencia o activar su circuito.

La [guía de demostración](docs/demo.md) detalla el recorrido A/B, el fallback meteorológico y la copia y restauración en una base independiente.

[Instalación desde src](src/README.md) · [Checklist de validación manual](docs/validacion-e2e.md)

## Rutas y enlaces

En la guía, prueba **Tienda · Rutas por clave** y **Despliegue gradual**. Selecciona una conexión en el editor para cambiar la latencia o la probabilidad de fallo. Consulta [las reglas de reparto y las métricas por enlace](src/README.md#rutas-y-enlaces).
