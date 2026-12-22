---
title: "03 — Comandos PM y nativos de Claude Code"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: referencia
created: 2026-06-07
tags: [claudeautopm, comandos, pm, referencia]
---

# 03 — Comandos PM y nativos de Claude Code

Referencia completa. Para crear los tuyos propios → [[05 - Comandos personalizados]].

---

## Comandos PM — gestión de issues

### Estado y workflow diario

| Comando | Qué hace | Modo Lite |
|---|---|---|
| `/pm:init` | Inicializa el sistema PM en el proyecto | ✅ |
| `/pm:standup` | Resumen del día (activo / pendiente / cerrado) | ✅ |
| `/pm:in-progress` | Lista lo que está en curso | ✅ |
| `/pm:next` | Recomienda siguiente tarea | ✅ |
| `/pm:blocked` | Lista bloqueados | ✅ |
| `/pm:help` | Lista todos los comandos disponibles | ✅ |
| `/pm:status` | Dashboard general del proyecto | ✅ |

### Gestión de issues

| Comando | Qué hace | Modo Lite |
|---|---|---|
| `/pm:issue-show ID` | Muestra detalle de un issue | ✅ |
| `/pm:issue-start ID` | Marca como en progreso | ✅ (desde v3.13.1) |
| `/pm:issue-close ID` | Cierra issue | ✅ |
| `/pm:issue-edit ID` | Edita issue | ✅ |
| `/pm:issue-reopen ID` | Reabre issue cerrado | ✅ |
| `/pm:issue-sync ID` | Sincroniza con GitHub | ❌ requiere GitHub |
| `/pm:issue-analyze ID` | Identifica streams paralelos | ⚠️ orientado a equipos |

> [!tip] `/pm:issue-start` ahora funciona en Lite
> Desde la versión 3.13.1 (PR #584), detecta automáticamente si tienes GitHub remote y, si no, usa el flujo local sobre `.claude/issues/`.

### PRDs (Product Requirements Documents)

| Comando | Qué hace | Modo Lite |
|---|---|---|
| `/pm:prd-new <nombre>` | Crea PRD interactivamente | ✅ |
| `/pm:prd-list` | Lista PRDs | ✅ |
| `/pm:prd-parse <nombre>` | Convierte PRD en epic técnico | ✅ |
| `/pm:prd-edit` | Edita PRD existente | ✅ |
| `/pm:prd-status` | Estado de implementación | ✅ |

### Epics (grupos de tareas)

| Comando | Qué hace | Modo Lite |
|---|---|---|
| `/pm:epic-decompose <nombre>` | Descompone epic en tareas | ✅ tareas locales |
| `/pm:epic-list` | Lista epics | ✅ |
| `/pm:epic-show <nombre>` | Detalle de epic | ✅ |
| `/pm:epic-status` | Progreso de epic | ✅ |
| `/pm:epic-start <nombre>` | Lanza agentes en paralelo | ⚠️ avanzado |
| `/pm:epic-sync` | Sube tareas a GitHub | ❌ requiere GitHub |
| `/pm:epic-close` | Cierra epic completado | ✅ |
| `/pm:epic-merge` | Merge de branch del epic | ❌ requiere git workflow |

### Mantenimiento

| Comando | Qué hace |
|---|---|
| `/pm:validate` | Comprueba integridad del sistema PM |
| `/pm:clean` | Archiva trabajo completado |
| `/pm:search <texto>` | Busca en todo el contenido |
| `/pm:import <issue>` | Importa issue existente de GitHub |

---

## Comandos nativos de Claude Code

No son de ClaudeAutoPM — son del propio Claude Code. Funcionan en cualquier proyecto.

### Gestión de contexto y sesión

| Comando | Qué hace |
|---|---|
| `/clear` | Borra el historial de la conversación. Nuevo mensaje cuesta como el primero. |
| `/resume` | Selector interactivo de sesiones anteriores. Recupera contexto. |
| `/init` | Crea CLAUDE.md en un proyecto nuevo. |
| `/cost` | Muestra coste en tokens y dólares de la sesión. |
| `/memory` | Ver/editar memoria persistente de Claude. |
| `/help` | Lista comandos disponibles del CLI. |

### Modo planificación

| Atajo | Qué hace |
|---|---|
| `Shift + Tab` | Toggle Plan Mode (Claude explica antes de hacer) |
| `Plan: ...` | Equivalente — empieza el prompt con "Plan:" |

### Otros atajos útiles

| Atajo | Qué hace |
|---|---|
| `Ctrl + C` | Cancela la respuesta en curso |
| `! comando` | Ejecuta bash directo: `! ls -la` |
| `@archivo` | Referencia un archivo: `@.claude/issues/001.md` |

---

## Comandos según escenario

### Lite — sin GitHub
- Todos los `/pm:*` que NO requieren `gh issue` funcionan
- `/pm:issue-start` funciona localmente (v3.13.1+)
- `/pm:epic-sync` falla porque llama `gh issue create`

### GitHub — con token
- Todos los `/pm:*` funcionan
- Sincronización bidireccional con repositorio

### Full — todo
- Lo de GitHub + integraciones cloud (Azure, AWS, Context7...)

---

## Crear tus propios comandos

Cualquier archivo `.md` en `.claude/commands/` se convierte en slash command.

Ver [[05 - Comandos personalizados]] para anatomía y ejemplos.

---

## Atajos de teclado

| Atajo | Qué hace |
|---|---|
| `↑` / `↓` | Historial de prompts |
| `Tab` | Autocompletar archivo después de `@` |
| `Esc` `Esc` | Editar el prompt anterior |
| `Ctrl + R` | Búsqueda inversa en historial |

---

## Siguiente

→ [[04 - Las 4 piezas]] — demo en vivo de cómo encajan rule + command + agent + hook.
