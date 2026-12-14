# IA-01 a IA-03 · Asistente de comparativas

Plan final, 14 de diciembre de 2026. Sustituye el alcance de IA del relevo anterior. Solo Comparar laboratorios, de dos a diez ejecuciones. Rama main en resiliolab. No modificar el árbol refactor-idiomatico.

1. IA-01. FastAPI recibe identificadores, referencia, periodo y pregunta. Valida sesión, propiedad y finalización de todas las ejecuciones, reconstruye las cifras de PostgreSQL y cierra la conexión. Responde con hechos reproducibles incluso sin IA. Verificar los cortes fraccionarios, el periodo común y la ausencia de tráfico.
2. IA-02. Servicio opcional de recuperación y generación. Adaptar la separación Retriever, PromptBuilder y RagEngine del proyecto local-rag-seguridad-informacion de Seguridad de la Información. Cada ficha didáctica revisada equivale a un fragmento. Indexar en ChromaDB con nomic-embed-text, recuperar tres fichas y generar con Qwen3 8B en Ollama local. Mostrar las fichas y distinguir mediciones de hipótesis. No importar la colección, documentos alterados ni credenciales del otro proyecto.
3. IA-03. Panel de React con preguntas sugeridas, texto libre e historial breve en memoria. Al cambiar selección, referencia o periodo, cancelar la petición y descartar el diálogo. Probar con dos cuentas, con y sin modelo, en escritorio y móvil. Mantener el motor y la reproducción independientes de la IA.

El servicio opcional se comunica por socket Unix en un volumen privado con FastAPI. En Linux comparte la red del anfitrión para acceder a Ollama en 127.0.0.1 sin exponer puertos nuevos. Solo contiene el índice didáctico, sin acceso a PostgreSQL. Las solicitudes incluyen alias, cifras, ajustes relevantes y preguntas acotadas. No se envían sesiones, UUID, claves del generador ni respuestas de proveedores. Los textos se muestran sin HTML. Ningún modelo modifica el laboratorio.

Validación prevista con pruebas unitarias, make acceptance sin dependencia de IA y una prueba real con Ollama. Separar commits por propósito. Actualizar contratos, instrucciones de arranque, checklist, roadmap y registro del hito.
