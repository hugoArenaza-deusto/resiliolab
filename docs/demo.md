# Demostración de ResilioLab

Desde el repositorio, ejecuta `./scripts/setup.sh`, `docker compose up --build -d` y `./scripts/smoke.sh`. Abre el origen indicado en `.env` (por defecto, http://localhost:8080). Registra una cuenta de demostración con una contraseña propia. Las cuentas y los experimentos se conservan en el volumen de PostgreSQL.

1. En **Nuevo escenario → Lienzo en blanco**, añade un generador, un microservicio y una base de datos. Conecta el generador al microservicio y este a la base de datos con los botones **+**. Nombra el escenario «Una réplica».
2. Usa la semilla 2026 y una duración de 12 segundos. Programa el pico del segundo 3 al 8. Mantén el generador aleatorio en 8 solicitudes por segundo. Configura **Servicio (ms)** en 80 para el microservicio y 10 para la base de datos. Deja una plaza y un límite de cola de 12 en ambos.
3. Pulsa **Guardar y simular** y después **Guardar experimento**. Deja que termine sin intervenir. En **Mis escenarios**, duplica el escenario, cambia el nombre a «Dos réplicas» y sube las réplicas del microservicio de una a dos. Repite el proceso de simulación y guardado.
4. En **Comparar laboratorios**, selecciona primero «Una réplica» y después «Dos réplicas». Pulsa **Comparar** y avanza hasta el segundo 12. La reproducción usa el histórico de ambas ejecuciones.
5. En la prueba de la presentación ambas variantes generaron 211 peticiones. Con una réplica se completaron 121, se rechazaron 88 y quedaron 2 pendientes. Con dos réplicas se completaron 185, se rechazaron 25 y quedó 1 pendiente. El resultado depende del escenario y la semilla.

## Comprobaciones adicionales

1. Abre **Tiempo bajo demanda** en la guía. Simula y guarda el experimento. En Paquetes compara la primera consulta real y un acierto posterior. La ciudad se selecciona en la API externa. Finaliza cuando hayas observado ambas.
2. Si el proveedor falla, revisa el resultado en Paquetes. El integrador espera un minuto tras un fallo. Para enseñar datos anteriores, abre un experimento ya guardado. En **Estación meteorológica**, el generador emite cada 10 segundos y solo se visita Mediciones si hay respuesta.
3. Reinicia con `docker compose restart db simulation`, espera a que `./scripts/smoke.sh` responda y vuelve a abrir el replay. Los experimentos finalizados conservan los datos. Una ejecución guardada que seguía en marcha puede quedar interrumpida.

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
