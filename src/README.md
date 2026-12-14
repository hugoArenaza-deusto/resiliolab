# ResilioLab · Instalación y uso

Desde esta carpeta se puede construir y ejecutar el laboratorio completo. Requiere Docker con el complemento Compose v2 y OpenSSL. Los scripts de comprobación utilizan Bash, curl y Python 3. La primera construcción necesita acceso a los registros de imágenes y dependencias.

Si ya arrancaste este mismo proyecto desde la raíz, ejecuta los comandos desde allí para reutilizar la configuración existente. En una copia independiente de src, ejecuta:

```sh
./scripts/setup.sh
docker compose up --build -d
./scripts/smoke.sh
docker compose ps
```

Abre http://localhost:8080, crea una cuenta y entra en **Guía de arquitecturas**. Elige una plantilla y pulsa **Guardar y simular**. El editor guarda una copia privada antes de iniciar la ejecución. Para detener los servicios conservando los datos, usa `docker compose down`.

## Servicios y dependencias

Compose inicia PostgreSQL 16, el motor Python con FastAPI, SimPy y Alembic, el integrador meteorológico Node.js, el cliente React compilado con Vite y servido por nginx, y el gateway Node.js que publica HTTP y WebSocket. El contenedor del motor ejecuta las migraciones al arrancar. PostgreSQL conserva cuentas, sesiones, escenarios y experimentos en el volumen pgdata.

Los Dockerfiles instalan las dependencias. Para desarrollo fuera de los contenedores, usa Python 3.12 con `pip install -r simulation/requirements-dev.txt` dentro de un entorno virtual y ejecuta `npm install` en frontend, gateway e integrations con Node 22.18 o posterior. El despliegue integrado utiliza los nombres DNS internos de Compose.

## Probar Open-Meteo en un escenario

En Guía de arquitecturas abre Tiempo bajo demanda o Estación meteorológica. En el editor puedes elegir entre una API simulada y Open-Meteo para Bilbao, Madrid o Vitoria. La ubicación se configura en el nodo. En Paquetes puedes consultar el GET, su duración y el JSON recibido, o identificar la caché que reutilizó el resultado. Las prácticas con API real funcionan a 1× y admiten pausa y reanudación. Una llamada ya enviada puede terminar durante la pausa y el motor procesa su resultado al reanudar.

El integrador admite una llamada real de los escenarios cada cinco segundos en todo el despliegue. Tras un error espera un minuto. Las solicitudes que exceden el límite se rechazan. La pestaña Meteorología conserva su propia caché de consulta manual. El generador periódico emite en el segundo cero y repite en el intervalo indicado. El pico solo modifica los generadores aleatorios.

## Configuración y API

El script de preparación crea .env a partir de .env.example y genera POSTGRES_PASSWORD. GATEWAY_PORT y PUBLIC_ORIGIN deben corresponder al mismo puerto. COOKIE_SECURE=false permite usar la cookie de sesión en HTTP de localhost. Open-Meteo requiere salida a Internet y no necesita clave. Las cinco plantillas de aplicaciones funcionan con tráfico simulado sin consultar al proveedor.

```sh
curl -fsS http://localhost:8080/api/health
curl -fsS http://localhost:8080/api/openapi.json
```

La primera consulta debe devolver database igual a ok. La segunda describe los endpoints públicos. Para probar operaciones protegidas desde el navegador, inicia sesión y abre la pestaña Red de las herramientas de desarrollo mientras guardas o simulas un escenario. Las escrituras requieren cookie de sesión, Origin igual a PUBLIC_ORIGIN y la cabecera X-ResilioLab con valor spa. El gateway entrega las métricas por /ws.

## Aceptación

Ejecuta `./scripts/acceptance.sh`. Construye un despliegue temporal, ejecuta las pruebas de servicios y recorre la aplicación con Chromium. Reinicia su propia base de datos para verificar persistencia. El resultado se guarda en test-results/. En el repositorio completo encontrarás la checklist manual en docs/validacion-e2e.md.

## Tutor opcional de Comparar laboratorios

El arranque normal permite preguntar y recibir un **resumen local sin IA** calculado con PostgreSQL. Para activar el chat con recuperación de fichas se ha probado Linux con Docker Engine y Ollama en el anfitrión. Comprueba que `ollama list` funciona. Si no está activo, inicia `ollama serve` en otra terminal. Con el proyecto configurado, ejecuta desde la misma carpeta que usaste para arrancar el laboratorio:

```sh
ollama pull nomic-embed-text
ollama pull qwen3:8b
docker compose --profile ai up -d --build
docker compose --profile ai logs --tail=20 assistant
```

La primera descarga requiere unos 5,5 GB de modelos además de las imágenes Docker. El modelo por defecto es qwen3:8b. ASSISTANT_MODEL permite indicar otro modelo local instalado que admita el modo sin razonamiento. Las pruebas del contenedor se ejecutan con `docker compose --profile ai run --rm --no-deps assistant python -m unittest -v test_assistant`. Para detener solo el tutor usa `docker compose --profile ai stop assistant`. Para detener el proyecto completo conservando PostgreSQL usa `docker compose --profile ai down`.

1. Guarda dos ejecuciones de Fútbol. En la segunda simula una caída de Marcadores durante unos segundos. Espera al guardado de ambas.
2. En **Comparar laboratorios**, selecciona las dos, elige la referencia y el periodo y abre **Preguntar al tutor de la comparación**. Pregunta «¿Qué ocurrió cuando cayó Marcadores?».
3. Distingue los datos medidos de la interpretación del modelo. Despliega las tres fichas consultadas. Revisa las intervenciones y contrasta cualquier hipótesis antes de aceptarla. Si cambias de referencia o periodo se reinicia la conversación.

El cliente llama a `POST /api/experiments/explain` con sesión, cabecera X-ResilioLab y origen válido. Envía experimentIds (2–10 UUID), referenceId, period (full o common), question y hasta dos preguntas anteriores. El servidor comprueba la propiedad y finalización de todos los experimentos. Devuelve mode (local o rag), facts, explanation y sources. La ruta aparece en /api/openapi.json.

El proceso opcional usa la red del anfitrión para consultar Ollama en 127.0.0.1:11434. Si Ollama escucha en otra dirección, indícala con OLLAMA_URL en .env, por ejemplo `OLLAMA_URL=http://192.168.1.20:11434`. Uvicorn escucha solo en un socket Unix compartido con FastAPI, sin publicar otro puerto. El índice de ChromaDB vive en memoria y se reconstruye con las fichas de assistant/guide.json en la primera pregunta. El modelo recibe alias, métricas resumidas, intervenciones, fichas y preguntas. No escribas secretos en el chat. El navegador conserva seis intercambios en memoria y solo envía las dos preguntas anteriores como contexto. Cancelar detiene la espera en el navegador. El modelo puede seguir ocupado hasta terminar.

Se atiende una generación a la vez. Ante un fallo de Ollama, un modelo ausente o una comparación demasiado grande, las cifras siguen disponibles. El modelo recibe como máximo ocho intervenciones y diez cambios de configuración por ejecución, con recuento de omisiones. Los datos se muestrean cada segundo y al finalizar. La explicación puede contener errores y no modifica las simulaciones.
