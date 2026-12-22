---
title: "04 — Las 4 piezas trabajando juntas"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: documentacion
created: 2026-06-07
tags: [claudeautopm, demo, hooks, agents, rules, commands]
---

# 04 — Las 4 piezas trabajando juntas

Demo completo: cómo `rule + command + agent + hook` se encajan en un flujo real, 100% local (Lite), sin GitHub.

**Total de líneas:** ~170 entre los 4 archivos. **No hay magia, son archivos `.md` y `.sh`.**

---

## La idea

Construir un mini-workflow personal de gestión de tareas donde:

1. Una **regla** define qué hace a una tarea bien estructurada
2. Un **comando** te guía a crear esas tareas
3. Un **agente** valida que cumplen la regla
4. Un **hook** registra automáticamente cada tarea creada en un diario

```
┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐
│  RULE   │──▶│ COMMAND │──▶│  HOOK   │     │  AGENT  │
│         │   │/nueva-  │   │ log-new │     │ task-   │
│personal-│   │ tarea   │   │ -task   │     │validator│
│ tasks   │   │         │   │         │     │         │
└─────────┘    └────┬────┘    └─────────┘    └────┬────┘
                    │                              │
                    ▼                              ▼
              .claude/issues/001.md       APROBADO/RECHAZADO
                    │
                    ▼ (hook dispara solo)
              .claude/journal.md
```

---

## 1 — La Rule

📁 `.claude/rules/personal-tasks.md` — ~30 líneas

```markdown
# Personal Tasks Rule

Toda tarea creada en `.claude/issues/` debe cumplir:

## Estructura mínima

1. **Título claro** — frase con verbo y objeto
   - ✅ "Registrar release v2.1.0 en CHANGELOG"
   - ❌ "Changelog", "Hacer cosa"

2. **Contexto** — por qué existe la tarea (mín. 1 línea)

3. **≥2 criterios verificables** — checkboxes comprobables
   - ✅ "Entrada con versión y fecha"
   - ❌ "Que quede bien"

## Definition of Done

Antes de cerrar:
- [ ] Todos los criterios marcados
- [ ] Deliverable referenciado o guardado
```

**Qué hace:** se carga automáticamente en cada conversación. Claude la respeta cuando crea o evalúa tareas, sin que tengas que recordársela.

---

## 2 — El Command

📁 `.claude/commands/nueva-tarea.md` — ~50 líneas

```markdown
---
allowed-tools: Bash, Read, Write
description: Crea una tarea local siguiendo la regla personal-tasks
---

# Nueva Tarea

## Instructions

1. Pregunta al usuario: título, contexto, criterios
2. Genera ID: NEXT_ID=$(printf "%03d" $(($(ls .claude/issues/*.md | wc -l) + 1)))
3. Genera fecha: NOW=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
4. Escribe .claude/issues/$NEXT_ID.md con frontmatter + secciones
5. Confirma al usuario
```

**Qué hace:** invocable como `/nueva-tarea`. Te hace las 3 preguntas necesarias para cumplir la regla, escribe el archivo correctamente.

---

## 3 — El Agent

📁 `.claude/agents/task-validator.md` — ~40 líneas

```markdown
---
name: task-validator
description: Valida una tarea contra la regla personal-tasks
tools: Read, Glob
---

# Task Validator

Eres un revisor de calidad de tareas. Tu único trabajo:

1. Lee el archivo de la tarea
2. Lee la regla personal-tasks.md
3. Verifica los 3 criterios
4. Devuelve SOLO este formato:

RESULTADO: [APROBADO | RECHAZADO]
- Título claro: [✓|✗] [razón si ✗]
- Contexto presente: [✓|✗]
- ≥2 criterios verificables: [✓|✗]

NO opines. NO reformules. Solo valida estructura.
```

**Qué hace:** sub-agente invocable por nombre. Trabaja en su propio contexto. Devuelve un resultado limpio, no contamina la conversación con detalles.

---

## 4 — El Hook

📁 `.claude/hooks/log-new-task.sh` — ~50 líneas

```bash
#!/usr/bin/env bash
# PostToolUse on Write — cuando se crea un archivo en .claude/issues/,
# se registra automáticamente en .claude/journal.md

set -euo pipefail
JOURNAL="${CLAUDE_PROJECT_DIR:-.}/.claude/journal.md"

INPUT=$(cat)
FILE_PATH=$(echo "$INPUT" | python3 -c "
import json, sys
print(json.load(sys.stdin).get('tool_input', {}).get('file_path', ''))
" 2>/dev/null || echo "")

case "$FILE_PATH" in
    *".claude/issues/"*".md")
        TASK_ID=$(basename "$FILE_PATH" .md)
        DATE_TODAY=$(date +"%Y-%m-%d")
        TIME_NOW=$(date +"%H:%M")

        [ ! -f "$JOURNAL" ] && echo "# Diario de tareas" > "$JOURNAL"
        grep -q "^## $DATE_TODAY" "$JOURNAL" || echo -e "\n## $DATE_TODAY\n" >> "$JOURNAL"
        echo "- $TIME_NOW — nueva tarea: \`$TASK_ID\` ($FILE_PATH)" >> "$JOURNAL"
        ;;
esac
exit 0
```

Y la configuración en `.claude/settings.local.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Write",
        "hooks": [
          {
            "type": "command",
            "command": "${CLAUDE_PROJECT_DIR}/.claude/hooks/log-new-task.sh"
          }
        ]
      }
    ]
  }
}
```

> [!warning] Solo CLI
> Los hooks son **exclusivos de Claude Code CLI** — no funcionan en la Claude App. Confirmado en docs oficiales.

**Qué hace:** dispara automáticamente después de cualquier `Write`. Si el archivo escrito está en `.claude/issues/`, añade entrada al diario. Si no, no hace nada.

---

## Demo en 3 prompts (+1 bonus)

**Setup previo:** copiar los 4 archivos al proyecto, dar permisos al hook, abrir Claude Code.

### Prompt 1 — Crear la tarea

```
/nueva-tarea
```

Respuestas sugeridas (tema CHANGELOG):

| Pregunta | Respuesta |
|---|---|
| Título | `Registrar release v2.1.0 en CHANGELOG` |
| Contexto | `Acabamos de cerrar v2.1.0 con login social y arreglos de seguridad` |
| Criterios | `versión y fecha, sección añadido, sección corregido, formato consistente` |

**Lo que pasa:**
- Crea `.claude/issues/001.md`
- El HOOK dispara automáticamente → escribe `.claude/journal.md`

### Prompt 2 — Validar con el agente

```
Revisa la tarea 001 con el agente task-validator
```

**Output esperado:**
```
RESULTADO: APROBADO
- Título claro: ✓
- Contexto presente: ✓
- ≥2 criterios verificables: ✓
```

### Prompt 3 — Ver el resultado del hook

```
Muéstrame .claude/journal.md
```

Se ve el registro automático que el HOOK añadió sin que tú ejecutaras nada.

### Prompt 4 (bonus)

```
Ejecuta la tarea 001 — añade la entrada de v2.1.0 al CHANGELOG.md
```

Claude lee el CHANGELOG existente, respeta el formato, añade la nueva versión. **Deliverable real visible.**

---

## El punchline visual

```bash
wc -l .claude/rules/personal-tasks.md \
       .claude/commands/nueva-tarea.md \
       .claude/agents/task-validator.md \
       .claude/hooks/log-new-task.sh
# → ~170 líneas total
```

**Mensaje:** 170 líneas de markdown + bash, no hay framework propietario. Todo vive en tu repo, lo compartes con `git push`.

---

## Adaptable a cualquier dominio

Las 4 piezas son **agnósticas al tipo de tarea**. Funcionan con:

| Tema | Título de ejemplo | Deliverable |
|---|---|---|
| **CHANGELOG** | Registrar release v2.1.0 | `CHANGELOG.md` |
| **Daily standup** | Preparar daily del miércoles | `dailies/2026-06-07.md` |
| **Resumen semanal** | Resumen semana 23 | `resumenes/W23.md` |
| **Reading list** | Lista de lectura Q3 | `lectura/Q3.md` |

---

## Recursos

- Bundle completo: `_attachments/session-claude-config.zip`
- Guion del presentador: `_attachments/DEMO-GUION.md`
- Presentación slide 14: ver [[07 - Formacion]]

---

→ [[05 - Comandos personalizados]] para crear los tuyos propios.
