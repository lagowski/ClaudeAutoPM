---
title: "Guion del Presentador — Demo Live ClaudeAutoPM Lite"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
---

# Guion del Presentador — Demo Live ClaudeAutoPM Lite

Cierre de Sesión A. Las 4 piezas trabajando juntas en 3 prompts (+1 prompt bonus).

**Tema del demo:** registrar una entrada en un CHANGELOG.md (archivo neutro, visual, universalmente entendible).

---

## Setup previo (hacer ANTES de empezar la sesión)

```bash
# 1. Crear el proyecto demo en una carpeta limpia
cd ~/Projects
mkdir -p demo-formacion && cd demo-formacion

# 2. Instalar ClaudeAutoPM Lite (elegir escenario 1: Lite)
autopm install

# 3. Descomprimir el zip del bundle
unzip ~/Downloads/session-claude-config.zip
cp -r staging-claude/.claude/* .claude/
rm -rf staging-claude

# 4. Permisos del hook
chmod +x .claude/hooks/log-new-task.sh

# 5. Verificar que todo está en su sitio
ls .claude/rules/ .claude/commands/ .claude/agents/ .claude/hooks/
cat .claude/settings.local.json   # debe tener PostToolUse

# 6. Limpiar issues y journal previos
rm -f .claude/issues/*.md .claude/journal.md

# 7. Crear el CHANGELOG mock — el archivo "deliverable" del demo
cat > CHANGELOG.md << 'EOF'
# Changelog

Registro de cambios del proyecto demo.

## [v2.0.0] — 2026-05-15

### Añadido
- Sistema de notificaciones por email
- Panel de administración

### Corregido
- Bug en exportación a PDF
- Tiempo de carga del dashboard

## [v1.9.0] — 2026-04-22

### Añadido
- Integración con calendario
EOF
```

---

## Antes del directo — abrir 2 paneles

### Panel izquierdo: Claude Code
```bash
cd ~/Projects/demo-formacion
claude
```

### Panel derecho: observador en vivo
```bash
cd ~/Projects/demo-formacion
watch -n 1 '
echo "=== CHANGELOG.md (primeras 12 líneas) ==="
head -12 CHANGELOG.md 2>/dev/null || echo "(no CHANGELOG)"
echo
echo "=== .claude/issues/ ==="
ls .claude/issues/ 2>/dev/null || echo "(vacío)"
echo
echo "=== .claude/journal.md ==="
cat .claude/journal.md 2>/dev/null || echo "(no journal yet)"
'
```

> **Truco tmux**: `Ctrl+B` luego `%` para split vertical, `Ctrl+B` luego flecha para moverse.

---

## El demo (3 prompts principales)

### Prompt 1 — Crear la tarea

**Antes de escribir**, di a la audiencia:

> "Tengo un CHANGELOG.md ya existente. Necesito añadir la release v2.1.0 que sacamos hoy. Voy a crear esa tarea usando mi comando personalizado. Fijaos en el panel derecho cuando le dé enter."

**Escribir en Claude Code:**

```
/nueva-tarea
```

Claude te preguntará. Respuestas:

| Pregunta de Claude | Tu respuesta |
|---|---|
| ¿Cuál es el título? | `Registrar release v2.1.0 en CHANGELOG` |
| ¿Cuál es el contexto? | `Acabamos de cerrar la versión 2.1.0 con login social y arreglos de seguridad. Hay que añadirla al CHANGELOG.md` |
| ¿Criterios de aceptación? | `entrada con versión y fecha, sección "Añadido" con login social, sección "Corregido" con CVE-2026-001, formato consistente con entradas anteriores` |

**Lo que pasa:**
- Claude crea `.claude/issues/001.md` con la estructura correcta
- El hook `log-new-task.sh` dispara automáticamente
- El panel derecho ahora muestra el issue **y** el journal recién creado

**Qué señalar:**
- "¿Veis? El comando `nueva-tarea` me hizo las preguntas que mi regla pide — título, contexto, criterios concretos."
- "Y en el panel derecho, sin que yo haya hecho nada — el hook ya registró la tarea en el diario."

---

### Prompt 2 — Validar con el agente

**Escribir en Claude Code:**

```
Revisa la tarea 001 con el agente task-validator
```

**Lo que pasa:**
- Claude invoca el sub-agente `task-validator`
- El agente lee `.claude/issues/001.md` + `.claude/rules/personal-tasks.md`
- Devuelve un resultado en formato fijo

**Salida esperada:**

```
RESULTADO: APROBADO

Verificación:
- Título claro:              ✓
- Contexto presente:         ✓
- ≥2 criterios verificables: ✓
```

**Qué señalar:**
- "El agente trabaja en su propio contexto — no me devuelve un párrafo de opinión, devuelve un resultado claro y procesable."
- "Si yo hubiera puesto un título vago como 'arreglar changelog', el agente lo rechazaría con sugerencia concreta."

---

### Prompt 3 — Ver el resultado del hook

**Escribir en Claude Code:**

```
Muéstrame el contenido de .claude/journal.md
```

**Salida esperada:**

```markdown
# Diario de tareas

Registro automático de tareas creadas. No editar a mano.

## 2026-06-04

- 14:23 — nueva tarea: `001` (.claude/issues/001.md)
```

**Qué señalar:**
- "Yo no he ejecutado ningún script. Yo no he pedido a Claude que escriba aquí."
- "El hook se disparó automáticamente cuando se creó el archivo del issue."
- "Esto es lo que hacen los hooks: trabajo invisible que no se olvida."

---

## Prompt 4 — BONUS: ejecutar la tarea de verdad (recomendado)

Si tienes 1 minuto más, este prompt es el cierre con más impacto: la audiencia ve el **CHANGELOG.md modificarse en vivo** en el panel derecho.

**Escribir en Claude Code:**

```
Ahora ejecuta la tarea 001 — añade la entrada de v2.1.0 al CHANGELOG.md siguiendo el formato de las entradas previas. Login social añadido, CVE-2026-001 corregido.
```

**Lo que pasa:**
- Claude lee el CHANGELOG.md existente para entender el formato
- Añade la nueva entrada v2.1.0 manteniendo el estilo
- El panel derecho muestra el CHANGELOG.md actualizado

**Salida esperada en CHANGELOG.md:**

```markdown
# Changelog

## [v2.1.0] — 2026-06-04

### Añadido
- Login social (Google, GitHub)

### Corregido
- CVE-2026-001: vulnerabilidad de XSS en formulario de contacto

## [v2.0.0] — 2026-05-15
...
```

**Qué señalar:**
- "Una tarea bien estructurada no es solo gestión — Claude la ejecuta porque entiende exactamente qué tiene que hacer."
- "Mirad cómo respetó el formato sin que yo se lo explicara: leyó las entradas anteriores y copió el estilo."

---

## Cierre — el punchline visual

**Escribir en el panel derecho (o nuevo terminal):**

```bash
wc -l .claude/rules/personal-tasks.md \
       .claude/commands/nueva-tarea.md \
       .claude/agents/task-validator.md \
       .claude/hooks/log-new-task.sh
```

**Salida esperada (aprox.):**

```
  30 .claude/rules/personal-tasks.md
  50 .claude/commands/nueva-tarea.md
  40 .claude/agents/task-validator.md
  50 .claude/hooks/log-new-task.sh
 170 total
```

**Mensaje final:**

> "Todo lo que habéis visto — la regla, el comando, el agente, el hook — son **170 líneas** de markdown y bash. No hay magia. No hay framework propietario. Son archivos `.md` y `.sh` que viven en vuestro repo, los compartís con `git push`, y cada miembro del equipo los tiene al hacer `git pull`."

---

## Alternativas equivalentes al ejemplo CHANGELOG

Si CHANGELOG no resuena con tu audiencia, estos temas funcionan igual con las mismas 4 piezas:

| Tema | Título | Criterios | Deliverable visible |
|---|---|---|---|
| **CHANGELOG** *(recomendado)* | Registrar release v2.1.0 | versión / fecha / categorías | `CHANGELOG.md` crece |
| **Daily** | Preparar daily del miércoles | ayer / hoy / bloqueos | `dailies/2026-06-04.md` |
| **Resumen semanal** | Resumen semana 23 | highlights / próxima / riesgos | `resumenes/W23.md` |
| **Reading list** | Lista de lectura Q3 | libros / prioridad / fecha | `lectura/Q3.md` |
| **Release notes** | Notas de release v2.1.0 | features / breaking / migración | `RELEASE-NOTES.md` |

Los 4 archivos del bundle (rule, command, agent, hook) **no cambian** — el ejemplo es lo único que cambia.

---

## Troubleshooting

### "El hook no se disparó"
```bash
# Verificar que el hook es ejecutable
ls -l .claude/hooks/log-new-task.sh
# Si no termina en 'x': chmod +x .claude/hooks/log-new-task.sh

# Verificar que settings.local.json apunta al hook
cat .claude/settings.local.json
```

### "El agente no devuelve el formato esperado"
- El agente puede improvisar si la tarea no tiene la estructura mínima
- Asegúrate de que tu tarea tiene los 3 campos: título, contexto, criterios

### "Claude no encuentra el comando /nueva-tarea"
- Reinicia Claude Code: `Ctrl+C` y `claude` de nuevo
- Confirma que el archivo existe: `ls .claude/commands/nueva-tarea.md`

### "El journal está vacío después del prompt 1"
- El hook puede fallar silenciosamente. Ejecuta a mano para ver error:
  ```bash
  echo '{"tool_input":{"file_path":".claude/issues/test.md"}}' | bash .claude/hooks/log-new-task.sh
  cat .claude/journal.md
  ```

### "Claude no respeta el formato del CHANGELOG en el prompt bonus"
- Indícale explícitamente: "lee las entradas anteriores y copia el formato exacto"
- Si sigue improvisando, puedes especificar el formato en el propio prompt

---

## Resumen visual (slides relacionadas)

| Slide | Tema | Refuerza |
|---|---|---|
| s9  | rules/ deep dive | El contrato que vamos a respetar |
| s10 | commands/ deep dive | El flujo guiado |
| s11 | hooks/ deep dive | La automatización invisible |
| s14 | **Este demo** | Las 4 piezas juntas |

---

## Tiempo estimado

- Setup explicado: 1 min
- Prompt 1 (crear) + observación: 2 min
- Prompt 2 (validar): 1 min
- Prompt 3 (journal): 1 min
- **Total base: 5 minutos**
- Prompt 4 bonus (ejecutar tarea): +1 min
- **Total con bonus: 6 minutos**

Cierre natural de Sesión A antes de Sesión B (Issues).
