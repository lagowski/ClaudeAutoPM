---
title: "02 — La carpeta .claude/"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: documentacion
created: 2026-06-07
tags: [claudeautopm, claude-folder, estructura]
---

# 02 — La carpeta `.claude/`

El cerebro del proyecto. Todo lo que define cómo Claude se comporta en este proyecto vive aquí.

---

## Estructura completa

```
.claude/
├── CLAUDE.md                ← Contrato proyecto-Claude
├── commands/                ← Slash commands personalizados
│   ├── pm:standup.md
│   ├── pm:issue-start.md
│   ├── ponme-al-dia.md      ← personalizado tuyo
│   └── ...
├── rules/                   ← Reglas que Claude SIEMPRE sigue
│   ├── tdd.enforcement.md
│   ├── git-strategy.md
│   ├── personal-tasks.md    ← personalizado tuyo
│   └── ...
├── agents/                  ← Sub-agentes especializados
│   ├── code-analyzer.md
│   ├── test-runner.md
│   ├── task-validator.md    ← personalizado tuyo
│   └── ...
├── hooks/                   ← Scripts automáticos por evento
│   └── log-new-task.sh      ← personalizado tuyo
├── scripts/                 ← Lógica de los comandos PM
│   └── pm/*.js
├── issues/                  ← Tus issues locales (modo Lite)
│   ├── 001.md
│   └── 002.md
├── sessions/                ← Logs de sesiones (de /close-session)
├── settings.local.json      ← Config local (hooks, etc.)
└── .env                     ← Claves de API — NO en git
```

---

## CLAUDE.md (raíz del proyecto)

> [!tip] Hay dos CLAUDE.md
> - `CLAUDE.md` (raíz) — para humanos + Claude, describe el proyecto
> - `.claude/CLAUDE.md` — internals del framework, rara vez se toca

El de raíz es la "constitución" que Claude lee al empezar. Define:
- Lenguaje, framework, convenciones
- Reglas críticas (TDD, naming...)
- Lista de agentes y comandos disponibles
- Tono y comportamiento esperado

Las reglas en `.claude/rules/` se cargan vía `@include` desde aquí.

---

## commands/ — slash commands

Cada archivo `.md` = un nuevo slash command.

**Ejemplo:** `.claude/commands/ponme-al-dia.md` → invocable como `/ponme-al-dia`.

Anatomía mínima:

```markdown
---
allowed-tools: Bash, Read
description: Briefing matutino
---

# Ponme al día

Instrucciones en lenguaje natural...
```

- `allowed-tools` → permisos del comando
- Body → qué hace Claude cuando se invoca

Ver [[05 - Comandos personalizados]] y [[03 - Comandos PM]].

---

## rules/ — reglas permanentes

Archivos `.md` con instrucciones que Claude aplica SIEMPRE, sin recordatorios.

Ejemplos típicos:
- `tdd.enforcement.md` — RED → GREEN → REFACTOR obligatorio
- `naming-conventions.md` — prohibido `_v2`, `_backup`, `_temp`
- `git-strategy.md` — branches `epic/`, `feature/`, etc.
- `agent-mandatory.md` — usar agentes especializados para tareas no triviales
- `personal-tasks.md` (tuya) — define estructura de tus tareas

Se cargan en el contexto al inicio de cada conversación.

---

## agents/ — sub-agentes especializados

Sub-agentes que Claude invoca para tareas concretas. Cada uno corre en su **propio contexto** y devuelve solo un resumen, NO contamina la conversación principal.

Estructura:

```markdown
---
name: task-validator
description: Cuándo usar este agente
tools: Read, Glob
---

# Task Validator

Eres un revisor de calidad...
```

Ejemplos:
- `code-analyzer` — analiza bugs, traza lógica
- `test-runner` — ejecuta y analiza tests
- `file-analyzer` — resume archivos grandes
- `task-validator` (tuyo) — valida issues contra una regla

> [!note] Importante
> En **Claude App + Claude Code (CLI)** los agentes funcionan igual. En modo CLI puedes además invocarlos en paralelo con tmux.

---

## hooks/ — automatización en eventos

Scripts que Claude Code ejecuta **automáticamente** en momentos clave del ciclo. Te los pierdes si solo usas Claude App — los hooks son **exclusivos del CLI**.

Tipos de eventos disponibles:

| Hook | Cuándo dispara |
|---|---|
| `PreToolUse` | Antes de cualquier llamada a herramienta |
| `PostToolUse` | Después de cualquier herramienta (caso del demo) |
| `UserPromptSubmit` | Antes de procesar tu prompt |
| `Stop` | Cuando Claude termina de responder |
| `SessionStart` / `SessionEnd` | Inicio/fin de sesión |
| `PreCompact` / `PostCompact` | Antes/después de compactar contexto |

Se configuran en `.claude/settings.local.json`:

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

Ver [[04 - Las 4 piezas#El hook]] para el ejemplo real.

---

## scripts/pm/ — lógica de los comandos PM

Archivos JS que implementan los comandos `/pm:*`. NO los edites — son parte del framework. Si quieres uno nuevo, lo creas en `commands/` con tu lógica.

Comandos como `/pm:standup` simplemente ejecutan `node .claude/scripts/pm/standup.js`.

---

## issues/ — tus issues (modo Lite)

En modo Lite, los issues son archivos `.md` en esta carpeta.

```
.claude/issues/
├── 001.md
├── 002.md
└── demo-001.md
```

Frontmatter mínimo:

```yaml
---
id: 001
title: Mi tarea
status: open    # open | in-progress | closed
created: 2026-06-07T10:00:00Z
updated: 2026-06-07T10:00:00Z
---
```

En modo GitHub, los archivos `.md` quedan como espejo local de issues remotos.

---

## sessions/ — historial de sesiones

Generado por `/close-session`. Cada sesión es un archivo:

```
.claude/sessions/2026-06-07.md
```

Ver [[06 - Workflows#Cierre de sesión]].

---

## .env — claves y secretos

> [!danger] NUNCA va a git
> Está en `.gitignore` por defecto. Si lo subes por error, rota tokens inmediatamente.

Si trabajas en local-only (Lite), no necesitas `.env` para nada.

Ejemplos disponibles:
- `.env.lite.example` — vacío, solo para referencia
- `.env.github.example` — solo `GITHUB_TOKEN`
- `.env.example` — todo (Azure, AWS, Context7, OpenAI...)

---

## Siguiente paso

→ [[04 - Las 4 piezas]] para ver cómo `rules`, `commands`, `agents` y `hooks` trabajan juntas en un demo completo.
