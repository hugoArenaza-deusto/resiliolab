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

## Configuración y API

El script de preparación crea .env a partir de .env.example y genera POSTGRES_PASSWORD. GATEWAY_PORT y PUBLIC_ORIGIN deben corresponder al mismo puerto. COOKIE_SECURE=false permite usar la cookie de sesión en HTTP de localhost. Open-Meteo requiere salida a Internet y no necesita clave. Las cinco plantillas de aplicaciones funcionan con tráfico simulado sin consultar al proveedor.

```sh
curl -fsS http://localhost:8080/api/health
curl -fsS http://localhost:8080/api/openapi.json
```

La primera consulta debe devolver database igual a ok. La segunda describe los endpoints públicos. Para probar operaciones protegidas desde el navegador, inicia sesión y abre la pestaña Red de las herramientas de desarrollo mientras guardas o simulas un escenario. Las escrituras requieren cookie de sesión, Origin igual a PUBLIC_ORIGIN y la cabecera X-ResilioLab con valor spa. El gateway entrega las métricas por /ws.

## Aceptación

Ejecuta `./scripts/acceptance.sh`. Construye un despliegue temporal, ejecuta las pruebas de servicios y recorre la aplicación con Chromium. Reinicia su propia base de datos para verificar persistencia. El resultado se guarda en test-results/. En el repositorio completo encontrarás la checklist manual en docs/validacion-e2e.md.
