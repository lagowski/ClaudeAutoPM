---
title: "05 — Comandos personalizados"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: documentacion
created: 2026-06-07
tags: [claudeautopm, comandos, customizacion]
---

# 05 — Comandos personalizados

Cualquier archivo `.md` en `.claude/commands/` se convierte en un slash command. Sin compilar nada, sin reiniciar nada.

> [!tip] La habilidad central
> "Si sabes escribir un email, sabes crear un comando de Claude Code".

---

## Anatomía mínima

```markdown
---
allowed-tools: Bash, Read
description: Una línea describiendo qué hace
---

# Título del comando

## Instructions

[Instrucciones en lenguaje natural para Claude]
```

- **Nombre del archivo** → nombre del comando (`mi-comando.md` → `/mi-comando`)
- **`allowed-tools`** → qué puede hacer el comando: `Bash`, `Read`, `Write`, `Task`, `Glob`, `Grep`, etc.
- **`description`** → aparece en el menú de slash commands
- **Body** → Claude lo lee como instrucciones y las sigue

---

## Ejemplos de tus comandos personalizados

### `/ponme-al-dia` — Briefing matutino

📁 `.claude/commands/ponme-al-dia.md`

```markdown
---
allowed-tools: Bash, Read
description: Briefing matutino — estado de issues activos y pendientes
---

# Ponme al día

Run these scripts and collect output:

```bash
node .claude/scripts/pm/standup.js 2>/dev/null
node .claude/scripts/pm/in-progress.js 2>/dev/null
node .claude/scripts/pm/next.js 2>/dev/null
node .claude/scripts/pm/blocked.js 2>/dev/null
```

Then produce a clean briefing:

## Resumen del día — [fecha]

### En progreso ahora
- [issue ID y título, o "Nada en progreso"]

### Pendiente
- [issues abiertos]

### Recomendación
- [siguiente issue prioritario]
```

**Cómo se siente:** abres Claude por la mañana, escribes `/ponme-al-dia`, te suelta exactamente qué tienes pendiente. Sin reconstruir nada mentalmente.

---

### `/close-session` — Cierre de jornada

📁 `.claude/commands/close-session.md`

```markdown
---
allowed-tools: Bash, Read, Write
description: Cierra la sesión y guarda registro en .claude/sessions/
---

# Cierre de sesión

1. Recopilar estado: standup, in-progress
2. Preguntar: "¿Qué más lograste? ¿Algo pendiente para mañana?"
3. Escribir .claude/sessions/YYYY-MM-DD.md con logros + decisiones + próximos pasos
4. Si Obsidian configurado, sync
5. Output: confirmación + recordatorio para mañana
```

---

### `/nueva-tarea` — Creador guiado de tareas

📁 `.claude/commands/nueva-tarea.md`

```markdown
---
allowed-tools: Bash, Read, Write
description: Crea una tarea siguiendo la regla personal-tasks
---

# Nueva Tarea

1. Pregunta título, contexto, criterios
2. Genera ID auto-incrementado
3. Escribe .claude/issues/[ID].md con frontmatter correcto
4. Confirma al usuario
```

Ver demo completo en [[04 - Las 4 piezas]].

---

## Patrones útiles

### Comando que llama a un script

```markdown
---
allowed-tools: Bash
---

# Mi comando

Run: `node .claude/scripts/mi-script.js`
Then explain the output to the user.
```

### Comando interactivo

```markdown
---
allowed-tools: Bash, Read, Write
---

# Mi comando

1. Pregunta al usuario [X]
2. Pregunta [Y]
3. Combina las respuestas y escribe en [Z]
4. Confirma
```

### Comando que delega a un agente

```markdown
---
allowed-tools: Task
---

# Mi comando

Invoca el agente `code-analyzer` con instrucciones:
"Analiza @[archivo] buscando [patrón]"
```

### Comando con argumentos

Claude interpreta `$ARGUMENTS` como el texto después del comando.

```markdown
# Mi comando

Si $ARGUMENTS tiene un ID:
  Procesa el issue con ese ID.
Si está vacío:
  Pregunta al usuario qué ID quiere.
```

Uso: `/mi-comando 042` → `$ARGUMENTS = "042"`.

---

## Cómo crear el tuyo en 30 segundos

1. **Identifica una tarea repetitiva** que haces a menudo
2. **Crea el archivo**:
   ```bash
   nano .claude/commands/mi-ritual.md
   ```
3. **Escribe las instrucciones en lenguaje natural**:
   ```markdown
   ---
   allowed-tools: Bash, Read
   description: Lo que hago todos los lunes
   ---

   # Mi Ritual del Lunes

   1. Lee mi calendario de la semana en ~/Documents/calendario.md
   2. Lista mis 3 reuniones más importantes
   3. Por cada una, propón preparación necesaria
   ```
4. **Pruébalo**: `/mi-ritual` (aparece automáticamente, sin reiniciar)
5. **Iterá**: si no es lo que querías, edita el `.md` y vuelve a ejecutar

---

## Convención de nombres

| Patrón | Ejemplo | Cuándo |
|---|---|---|
| `acción-objeto` | `/crear-resumen` | Acciones puntuales |
| `verbo-corto` | `/resume` | Ya nativo de Claude Code |
| `prefijo:acción` | `/pm:standup`, `/obsidian:sync` | Comandos de plugin/grupo |
| `nombre-personal` | `/ponme-al-dia` | Tus rituales personales |

> [!warning] Cuidado con nombres
> No uses nombres que choquen con nativos de Claude Code:
> `/clear`, `/resume`, `/init`, `/cost`, `/memory`, `/help`, `/plan`

---

## Compartir con el equipo

Como `.claude/commands/` está en git, basta con:

```bash
git add .claude/commands/mi-ritual.md
git commit -m "feat: add /mi-ritual command"
git push
```

Todo el equipo lo tiene en su próximo `git pull`. **Sin instalar nada extra.**

---

## Diferencia con skills

A partir de Claude Code 2.x existen **skills** además de commands. Diferencias:

| Custom Commands | Skills |
|---|---|
| Un archivo `.md` simple | Carpeta `.claude/skills/X/SKILL.md` + archivos auxiliares |
| Siempre cargados | Cargados solo cuando se usan |
| Invocas tú con `/nombre` | Claude los carga si detecta relevancia |
| Para flujos cortos | Para procedimientos largos con contexto |

Para empezar → commands. Si crece, conviertes a skill.

---

## Siguiente

→ [[06 - Workflows]] para ver cómo combinar comandos personalizados en rituales diarios.
