# Trabajo en ResilioLab

Sigue el roadmap de docs/roadmap.md, la especificación v2 y la presentación final de docs/design. Antes de implementar, lee PLANS.md, el último registro de docs/progreso y los contratos que afecte la tarea. Si hay dudas sobre qué resultado espera Hugo de una implementación, pregúntale antes de decidir. Hasta M3 se priorizan motor y backend. La interfaz sirve para probar el recorrido y su diseño queda pendiente del croquis de Hugo.

Trabaja por ID de tarea. Identifica los archivos que cambiarán y el criterio observable. Ejecuta las pruebas aplicables, indica el comando y su resultado y marca las casillas del roadmap con evidencia. Mientras se trabaje junto a la carpeta original proyecto-roadmap, mantén su checklist Markdown sincronizado con docs/roadmap.md.

Al terminar el trabajo de cada hito y antes de empezar el siguiente, deja un registro en docs/progreso con timestamp ISO 8601 y zona horaria. Incluye trabajo realizado, decisiones y motivos, aprendizajes, apuntes técnicos, pruebas, limitaciones y punto de continuación para otra persona o agente. Si falta aceptación, indica TESTING y conserva abiertas las comprobaciones pendientes. Actualiza PLANS.md.

## Commits

Hugo hace los commits. Solo si Hugo pide explícitamente crear uno, utiliza su identidad Git, agrupa los cambios por propósito y escribe el mensaje en inglés con esta plantilla:

```text
Subject in imperative mood

[Re: #issue-number]

Explain why the change was needed and what works differently now.
Include implementation details when they help explain the result.
```

Empieza el asunto con un verbo imperativo en mayúscula inicial, sin prefijos como `feat:` o `docs:` ni punto final. Intenta mantenerlo por debajo de 50 caracteres y ajusta el cuerpo a unas 72 columnas. Usa `[Re: #123]` para trabajo relacionado con una issue y `[Closes: #123]` solo cuando el commit la complete. Si hay una issue vinculada y se desconoce el número, pregunta a Hugo antes de hacer el commit. Omite esa línea si no hay issue.
