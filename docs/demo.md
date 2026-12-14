# Demostración de ResilioLab

Desde el repositorio, ejecuta `./scripts/setup.sh`, `docker compose up --build -d` y `./scripts/smoke.sh`. Abre el origen indicado en `.env` (por defecto, http://localhost:8080). Registra una cuenta de demostración con una contraseña propia. Las cuentas y los experimentos se conservan en el volumen de PostgreSQL.

1. Abre **Nuevo escenario**. Guarda la plantilla como «Weather A». Selecciona el microservicio y muestra sus plazas, cola y réplicas. Abre la especificación de la API en `/api/openapi.json`.
2. Para aplicar el pico en los mismos instantes, activa **Programar el mismo pico de tráfico en cada ejecución** en A, configura su inicio y fin, guarda y duplica el escenario como «Weather B». Configura dos réplicas en B y conserva semilla, duración, demanda y conexiones. Para repetir una comparación exacta, deja que ambas ejecuciones terminen por duración y usa el mismo calendario de intervenciones. La comparación indica si difieren.
3. Abre una segunda pestaña con la misma cuenta e inicia A y B. Cada vista muestra el reloj de su ejecución. Observa cómo evolucionan la cola, las solicitudes completadas por segundo y la latencia. **Pausar** y **Un evento** permiten inspeccionar la evolución.
4. Para enseñar una crisis, inyecta un pico de tráfico. Activa el límite de admisión y comprueba cuántas solicitudes rechaza. Una réplica adicional puede aliviar al microservicio mientras la base de datos sigue siendo el cuello de botella.
5. Pulsa **Guardar experimento** durante la ejecución. Deja avanzar varios segundos simulados, pulsa **Finalizar** y vuelve a **Mis experimentos**. Actualiza la lista y reproduce el histórico con el selector de tiempo. Repite con el segundo escenario y compara A/B.
6. Abre **Tiempo bajo demanda** en la guía. Simula y guarda el experimento. En Paquetes compara la primera consulta real y un acierto posterior. La ciudad se selecciona en la API externa. Finaliza cuando hayas observado ambas.
7. Si el proveedor falla, revisa el resultado en Paquetes. El integrador espera un minuto tras un fallo. Para enseñar datos anteriores, abre un experimento ya guardado. En **Estación meteorológica**, el generador emite cada 10 segundos y solo se visita Mediciones si hay respuesta.
8. Reinicia con `docker compose restart db simulation`, espera a que `./scripts/smoke.sh` responda y vuelve a abrir el replay. Los experimentos finalizados conservan los datos. Una ejecución guardada que seguía en marcha puede quedar interrumpida.

## Diagnóstico y copia de la base de datos

Comprueba `docker compose ps` para ver los servicios y `docker compose logs --tail=80 simulation gateway` para ver migraciones, errores de grabación o cortes de la conexión SSE. La suite `./scripts/acceptance.sh` utiliza un proyecto y un volumen temporales independientes.

Para crear una copia lógica, ejecuta desde el repositorio:

```sh
docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > resiliolab.dump
docker compose exec -T db pg_restore --list < resiliolab.dump
```

La copia contiene escenarios privados, hashes de cuentas e históricos. Para ensayar la restauración en una base nueva, elige un nombre libre y usa la misma versión principal de PostgreSQL:

```sh
docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" resiliolab_restore'
docker compose exec -T db sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d resiliolab_restore' < resiliolab.dump
docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d resiliolab_restore -c "SELECT recording_status,count(*) FROM lab.experiment GROUP BY recording_status"'
```
