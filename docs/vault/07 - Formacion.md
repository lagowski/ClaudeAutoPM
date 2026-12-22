---
title: "07 — Materiales de Formación"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: referencia
created: 2026-06-07
tags: [claudeautopm, formacion, presentacion, recursos]
---

# 07 — Materiales de Formación

Todos los recursos para impartir o repasar la formación de ClaudeAutoPM Lite.

---

## Estructura de la formación

Tres sesiones de ~90 minutos cada una.

| Sesión | Tema | Slides |
|---|---|---|
| **A** | Entorno + Estructura `.claude/` | 1-14 |
| **B** | Issues + Flujo de trabajo diario | 15-25 |
| **C** | Obsidian + Comandos personalizados | 26-35 |
| Cierre | Próximos pasos | 36 |

Total: **36 slides**, presentación HTML standalone.

---

## Sesión A — Entorno

| Slide | Tema |
|---|---|
| 4 | Por qué CLI vs App (6 argumentos verificados, mayo 2026) |
| 5 | Dos Mundos — Windows + Ubuntu/WSL2 |
| 6-7 | Instalar Claude Code + escenarios |
| 8 | `.claude/` overview |
| 9 | `rules/` — las reglas que Claude siempre sigue |
| 10 | `commands/` — convierte palabras en automatización |
| 11 | `hooks/` — automatización en eventos *(CLI only)* |
| 12 | Primera conversación |
| 13 | `@` — referenciar archivos |
| **14** | **Demo en vivo: las 4 piezas juntas** |

---

## Sesión B — Issues

| Slide | Tema |
|---|---|
| 15 | Por qué Issues en lugar de Chat |
| 16 | Cómo describir un issue + generarlo con Claude |
| 17 | Anatomía de un issue `.md` |
| 18 | Prompting efectivo — 6 patrones |
| 19 | Flujo de trabajo con issues |
| 20-21 | Dos demos en vivo (notas reunión + CSV) |
| 22 | Plan Mode |
| 23 | `/clear` y `/resume` — gestión de tokens |
| 24 | Referencia completa de comandos |
| 25 | Flujo PRD (prd-new → epic-sync) |

---

## Sesión C — Obsidian + Personalización

| Slide | Tema |
|---|---|
| 26 | Sesión C cover (Obsidian) |
| 27 | Obsidian — tu workspace visual |
| 28 | `/obsidian:setup` y `sync` |
| 29 | Anatomía de un comando personalizado |
| 30 | Crear `/ponme-al-dia` en vivo |
| 31 | Ejercicio: cada uno crea su comando |
| 32 | Catálogo de tareas no técnicas |
| 33 | `.env` por nivel |
| 34 | El ecosistema |
| 35 | Próximos pasos |

---

## Archivos disponibles

### Presentación

📁 `_attachments/presentation-standalone.html`

- Archivo único de ~2.7MB
- Imágenes embebidas en base64 — sin dependencias
- Abrir en cualquier navegador moderno
- **F11** para fullscreen, **← →** para navegar

### Guion del presentador

📁 `_attachments/DEMO-GUION.md`

- Setup previo paso a paso
- 3 prompts del demo + bonus
- Respuestas sugeridas
- Qué señalar a la audiencia
- Troubleshooting

### Bundle del demo

📁 `_attachments/session-claude-config.zip` (~14KB)

Contiene:
- 4 piezas demo (rule, command, agent, hook) — ver [[04 - Las 4 piezas]]
- Comandos personalizados (`ponme-al-dia`, `close-session`)
- 3 issues de demo (reunión, HTML, CSV)
- Env examples (lite, github, full)
- `LEEME-SESION.md`

---

## Demo en vivo — las 4 piezas

El demo central de la formación (slide 14). 3 prompts + 1 bonus.

### Setup
```bash
cd ~/Projects/demo-formacion
unzip session-claude-config.zip
cp -r staging-claude/.claude/* .claude/
chmod +x .claude/hooks/*.sh
claude
```

### Demo (~5 minutos)

```
> /nueva-tarea
[respuestas: título, contexto, criterios]
[hook dispara automáticamente, journal.md aparece]

> Revisa la tarea 001 con el agente task-validator
[RESULTADO: APROBADO con verificación de 3 criterios]

> Muéstrame .claude/journal.md
[Se ve el registro automático del hook]

> Ejecuta la tarea 001 — añade entrada al CHANGELOG.md  (BONUS)
[Claude modifica CHANGELOG en vivo, deliverable real]
```

### Mensaje de cierre

> "Todo esto son ~170 líneas de markdown y bash. No hay magia, no hay framework propietario. Son archivos `.md` y `.sh` que viven en vuestro repo."

---

## Por qué CLI — argumentos clave (slide 4)

Para audiencias dudando entre App y CLI, 6 argumentos verificados (mayo 2026):

1. **Versionable y compartible** — `.claude/` en git, `git clone` → mismo setup
2. **Velocidad en bucle agéntico** — 18% más rápido wall-clock, file ops 1.100-1.400×
3. **Hooks solo CLI** — confirmed docs: *"not available in Desktop App"*
4. **Headless + output programable** — `claude -p ... --output-format json | jq`
5. **Multi-agente con tmux** — varias instancias en paralelo
6. **Funciona donde vive el código** — SSH a servidores, Docker containers

> [!note]
> Estos argumentos están enfocados a power users / Enterprise. Para usuarios casuales, la App es suficiente. ClaudeAutoPM funciona en ambos.

---

## Cómo distribuir la formación

### Para tu uso personal
- Mantén los archivos en `_attachments/`
- Las presentaciones funcionan offline
- El zip se descomprime en cualquier proyecto

### Para compartir
- Sube `presentation-standalone.html` a Google Drive o un repo personal
- Comparte el `.zip` como adjunto
- El guion (`DEMO-GUION.md`) es para ti, no para los asistentes

---

## Cosas que aprendí construyendo esto

- La App de Claude **también accede a archivos locales** desde mayo 2026 — no usar "no accede" como argumento
- Los hooks **sí** son CLI-only (confirmado docs)
- `Pricing` no es buen argumento si la audiencia es Enterprise (ya está pagado)
- El argumento más fuerte para no-técnicos: "**el ecosistema y la comunidad viven en CLI**" (4.200+ contribuidores semanales r/ClaudeCode)
- La demo más impactante: ver un **archivo real modificarse en vivo** (CHANGELOG), no solo un issue abstracto

---

## Recursos externos

- Slides en Markdown: ver `_attachments/`
- Repo ClaudeAutoPM: https://github.com/rafeekpro/ClaudeAutoPM
- r/ClaudeCode (comunidad): https://reddit.com/r/ClaudeCode
- Hooks reference: https://code.claude.com/docs/en/hooks
- Subagents: https://code.claude.com/docs/en/sub-agents

---

## Notas para futuras iteraciones

- [ ] Añadir slide de "tipos de proyectos donde aplicar"
- [ ] Demo con MCP servers (cuando se cubra en sesión D)
- [ ] Ejercicio práctico: cada asistente publica su comando favorito en repo común
- [ ] Versión corta de 30 min para audiencias técnicas

---

← [[00 - Vision General]]
