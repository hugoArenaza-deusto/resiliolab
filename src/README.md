# ResilioLab · Instalación y uso

Desde esta carpeta se puede construir y ejecutar el laboratorio completo. Requiere Docker con el complemento Compose v2 y OpenSSL. Los scripts de comprobación utilizan Bash, curl y Python 3. La primera construcción necesita acceso a los registros de imágenes y dependencias.

Si ya arrancaste este mismo proyecto desde la raíz, ejecuta los comandos desde allí para reutilizar la configuración existente. En una copia independiente de src, ejecuta:

```sh
./scripts/setup.sh
docker compose up --build -d
./scripts/smoke.sh
docker compose ps
```

Abre http://localhost:8080, crea una cuenta y entra en **Guía de arquitecturas**. Filtra por tema y pulsa **Ver recorrido** para ampliar el diagrama. Los números corresponden a las explicaciones de cada nodo. Pulsa **Abrir en el editor**. Allí elige **Guardar y simular**. El editor guarda una copia privada antes de iniciar la ejecución. Para detener los servicios conservando los datos, usa `docker compose down`.

Para comparar dos variantes, guarda cada ejecución y espera a que ambas finalicen. En **Comparar laboratorios**, selecciona A y B y pulsa **Comparar**. Las dos grabaciones comparten los controles de tiempo y velocidad. El balance inferior resume el periodo elegido sin repetir las consultas externas.

## Reproducir la demostración de la presentación

1. En **Nuevo escenario → Lienzo en blanco**, añade un generador, un microservicio y una base de datos. Conecta el generador al microservicio y este a la base de datos con los botones **+**. Nombra el escenario «Una réplica».
2. Usa la semilla 2026 y una duración de 12 segundos. Programa el pico del segundo 3 al 8. Mantén el generador aleatorio en 8 solicitudes por segundo. Configura **Servicio (ms)** en 80 para el microservicio y 10 para la base de datos. Deja una plaza y un límite de cola de 12 en ambos.
3. Pulsa **Guardar y simular** y después **Guardar experimento**. Deja que termine sin intervenir. En **Mis escenarios**, duplica el escenario, cambia el nombre a «Dos réplicas» y sube las réplicas del microservicio de una a dos. Repite el proceso de simulación y guardado.
4. En **Comparar laboratorios**, selecciona primero «Una réplica» y después «Dos réplicas». Pulsa **Comparar** y avanza hasta el segundo 12. La reproducción usa el histórico de ambas ejecuciones.
5. En la prueba de la presentación ambas variantes generaron 211 peticiones. Con una réplica se completaron 121, se rechazaron 88 y quedaron 2 pendientes. Con dos réplicas se completaron 185, se rechazaron 25 y quedó 1 pendiente. El resultado depende del escenario y la semilla.

Para crear otro escenario desde cero, selecciona el nodo de origen. La paleta indica qué tipos son compatibles. Pulsa **+** sobre un destino resaltado del lienzo para añadir un enlace. El editor excluye ciclos y duplicados.

## Servicios y dependencias

Compose inicia PostgreSQL 16, el motor Python con FastAPI, SimPy y Alembic, el integrador meteorológico Node.js, el cliente React compilado con Vite y servido por nginx, y el gateway Node.js que publica HTTP y WebSocket. El contenedor del motor ejecuta las migraciones al arrancar. PostgreSQL conserva cuentas, sesiones, escenarios y experimentos en el volumen pgdata.

Los Dockerfiles instalan las dependencias. Para desarrollo fuera de los contenedores, usa Python 3.12 con `pip install -r simulation/requirements-dev.txt` dentro de un entorno virtual y ejecuta `npm install` en frontend, gateway e integrations con Node 22.18 o posterior. El despliegue integrado utiliza los nombres DNS internos de Compose.

## Probar Open-Meteo en un escenario

En Guía de arquitecturas abre Tiempo bajo demanda o Estación meteorológica. En el editor puedes elegir entre una API simulada y Open-Meteo para Bilbao, Madrid o Vitoria. La ubicación se configura en el nodo. En Paquetes puedes consultar el GET, su duración y el JSON recibido, o identificar la caché que reutilizó el resultado. Las prácticas con API real funcionan a 1× y admiten pausa y reanudación. Una llamada ya enviada puede terminar durante la pausa y el motor procesa su resultado al reanudar.

El integrador admite una llamada real de los escenarios cada cinco segundos en todo el despliegue. Tras un error espera un minuto. Las solicitudes que exceden el límite se rechazan. El generador periódico emite en el segundo cero y repite en el intervalo indicado. El pico solo modifica los generadores aleatorios.

## Configuración y API

El script de preparación crea .env a partir de .env.example y genera POSTGRES_PASSWORD. GATEWAY_PORT y PUBLIC_ORIGIN deben corresponder al mismo puerto. COOKIE_SECURE=false permite usar la cookie de sesión en HTTP de localhost. Open-Meteo requiere salida a Internet y no necesita clave. Las cinco plantillas de aplicaciones funcionan con tráfico simulado sin consultar al proveedor.

```sh
curl -fsS http://localhost:8080/api/health
curl -fsS http://localhost:8080/api/openapi.json
```

La primera consulta debe devolver database igual a ok. La segunda describe los endpoints públicos. Para probar operaciones protegidas desde el navegador, inicia sesión y abre la pestaña Red de las herramientas de desarrollo mientras guardas o simulas un escenario. Las escrituras requieren cookie de sesión, Origin igual a PUBLIC_ORIGIN y la cabecera X-ResilioLab con valor spa. El gateway entrega las métricas por /ws.

## Aceptación

Ejecuta `./scripts/acceptance.sh`. Construye un despliegue temporal, ejecuta las pruebas de servicios y recorre la aplicación con Chromium. Reinicia su propia base de datos para verificar persistencia. El resultado se guarda en test-results/. En el repositorio completo encontrarás la checklist manual en docs/validacion-e2e.md.

## Rutas y enlaces

En **Guía de arquitecturas → Rutas y enlaces**, prueba **Tienda · Rutas por clave** o **Despliegue gradual**. En el editor pulsa una línea o elige el enlace en el inspector. La latencia de ida admite de 0 a 5000 ms y consume el plazo total de 3 segundos. Si queda tiempo, se aplica la probabilidad de fallo (0 a 100 %). Ambos valores empiezan en cero.

El gateway simulado conserva el reparto por turnos y por menor carga. En **Por pesos** asigna entre 1 y 100 a cada enlace. Con pesos 3 y 1 cada petición tiene un 75 % de probabilidad de tomar la primera salida. En **Por clave** usa las claves del generador, sin repetirlas entre salidas. Deja una sola salida sin clave para el resto. En ambos modos nuevos el microservicio decide el reparto entre sus réplicas.

El generador también puede enviar a una API externa. El gateway admite otros gateways, cachés y APIs externas, además de microservicios. Una caché puede consultar a un microservicio. Los ciclos siguen prohibidos. Se requiere un generador y al menos un microservicio o API externa.

En directo, **Enlaces** cuenta intentos, fallos y vencimientos por trayecto. El porcentaje usa todos los envíos del mismo origen. Las líneas resaltadas con latencia y porcentaje indican condiciones configuradas. En **Paquetes** se distingue un fallo de enlace de una entrega al destino. En la reproducción puedes consultar la actividad por enlace si la grabación incluye esas métricas.

## Estrategia de despliegue

El prototipo se ejecuta en local. Para una prueba en la nube se propone una máquina virtual con Docker Compose y un proxy HTTPS en el mismo host. El proxy enviaría el tráfico a 127.0.0.1:8080, incluidas las conexiones WebSocket de /ws. Se configuraría PUBLIC_ORIGIN con el origen HTTPS externo y COOKIE_SECURE=true. PostgreSQL permanecería en la red privada.

Antes de actualizar, se haría una copia de PostgreSQL y se comprobaría la restauración en una base aislada. Tras el despliegue se verificarían /api/health y una simulación corta. El motor mantiene las ejecuciones activas en memoria, por lo que conviene esperar a que terminen antes de reiniciarlo.
