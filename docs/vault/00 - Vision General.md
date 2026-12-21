---
title: "ClaudeAutoPM — Visión General"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: documentacion
version: "3.13.1"
created: 2026-06-07
tags: [claudeautopm, vision-general, framework]
---

# ClaudeAutoPM — Visión General

> Framework de gestión de proyectos asistido por IA, construido sobre Claude Code. Convierte instrucciones en lenguaje natural en flujos de trabajo reproducibles, compartibles vía git y automatizables.

**Repo oficial:** https://github.com/rafeekpro/ClaudeAutoPM
**Versión actual:** 3.13.1 (mayo 2026 — incluye soporte local para `/pm:issue-start`)

---

## ¿Qué es ClaudeAutoPM?

Un sistema en capas que se monta encima de Claude Code para dar:

- **Gestión de issues** sin necesidad de Jira o un backend pesado (issues = archivos `.md` locales)
- **Comandos slash personalizados** (`/pm:standup`, `/ponme-al-dia`...) que cualquiera puede crear
- **Sub-agentes especializados** para tareas concretas (no usas Claude principal para todo)
- **Reglas persistentes** que Claude aplica sin recordatorios (TDD, naming, git workflow...)
- **Hooks de eventos** que disparan scripts automáticamente (pre-commit, post-tool-use...)

Todo vive en una carpeta `.claude/` que se commitea a git → mismo setup para todo el equipo.

---

## ¿Por qué usarlo?

| Sin ClaudeAutoPM | Con ClaudeAutoPM |
|---|---|
| Cada conversación empieza de cero | Reglas y contexto cargados automáticamente |
| Reinventas comandos cada vez | Comandos reutilizables como archivos `.md` |
| Sin trazabilidad de decisiones | Issues, sesiones y journal automáticos |
| Setup no compartible | `git pull` → todo el equipo igual |

---

## Los 3 escenarios de instalación

| Escenario | Agentes | Necesita | Mejor para |
|---|---|---|---|
| **Lite** ⭐ | 7 core | Nada externo | Empezar, uso personal, sin GitHub |
| **GitHub** | 12 | GITHUB_TOKEN | Equipos con repo en GitHub |
| **Full** | 44+ | Cloud creds opcionales | Uso enterprise, DevOps, multi-cloud |

> [!tip] Para esta vault asumimos **Lite** — 100% local, sin GitHub, sin tokens. Cuando llegues al punto de querer sincronización con un repo, pasarás a GitHub.

---

## Anatomía mínima de un proyecto ClaudeAutoPM

```
mi-proyecto/
├── .claude/                  ← El cerebro del proyecto
│   ├── CLAUDE.md             ← Contrato con Claude
│   ├── commands/             ← Slash commands
│   ├── rules/                ← Reglas permanentes
│   ├── agents/               ← Sub-agentes
│   ├── hooks/                ← Scripts automáticos
│   ├── issues/               ← Tus issues locales
│   ├── settings.local.json   ← Configuración hooks
│   └── .env                  ← Claves (NO en git)
├── CLAUDE.md                 ← Reglas a nivel humano
└── (tu código / docs)
```

Ver [[02 - La carpeta .claude]] para el desglose.

---

## Flujo típico diario

1. **Mañana**: [[05 - Comandos personalizados#/ponme-al-dia|/ponme-al-dia]] → ves qué tienes pendiente
2. **Durante el día**: trabajas con issues — `/pm:issue-start ID` → ejecutar → `/pm:issue-close ID`
3. **Final**: [[05 - Comandos personalizados#/close-session|/close-session]] → guarda log de la sesión

Ver [[06 - Workflows]] para detalle.

---

## Por dónde empezar

1. [[01 - Instalacion]] — instala Claude Code + ClaudeAutoPM Lite
2. [[02 - La carpeta .claude]] — entiende la estructura
3. [[04 - Las 4 piezas]] — el demo completo: rule + command + agent + hook
4. [[03 - Comandos PM]] — referencia de comandos disponibles

---

## Recursos externos

- Docs oficiales Claude Code: https://code.claude.com/docs
- Hooks reference: https://code.claude.com/docs/en/hooks
- Repo ClaudeAutoPM: https://github.com/rafeekpro/ClaudeAutoPM
- Formación interna: [[07 - Formacion]]
