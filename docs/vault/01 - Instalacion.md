---
title: "01 — Instalación"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: documentacion
created: 2026-06-07
tags: [claudeautopm, instalacion, setup]
---

# 01 — Instalación

Instalación completa desde cero. Si ya tienes Claude Code instalado, salta al [[#Paso 2 — Instalar ClaudeAutoPM]].

---

## Prerrequisitos

| Requisito | Cómo verificar | Cómo instalar |
|---|---|---|
| **Node.js 18+** | `node --version` | https://nodejs.org |
| **Cuenta Anthropic** | login en claude.ai funciona | claude.ai/signup |
| **Terminal** | Linux/macOS nativo, Windows → WSL2 | Windows: `wsl --install` |

> [!warning] En Windows
> Claude Code funciona en CMD/PowerShell, pero **se recomienda WSL2 con Ubuntu** para compatibilidad total (hooks bash, scripts, pipes Unix). Una sola vez: `wsl --install` desde PowerShell admin.

---

## Paso 1 — Instalar Claude Code

```bash
# CLI oficial de Anthropic
npm install -g @anthropic-ai/claude-code

# Verificar
claude --version

# Autenticar (abre navegador con tu cuenta Anthropic)
claude auth login
```

---

## Paso 2 — Instalar ClaudeAutoPM

```bash
# Instalación global
npm install -g claude-autopm

# Verificar versión
autopm --version    # debe mostrar 3.13.1 o superior
```

---

## Paso 3 — Crear tu primer proyecto

```bash
mkdir -p ~/Projects/mi-primer-proyecto
cd ~/Projects/mi-primer-proyecto

# Instalación interactiva — elige el escenario
autopm install
```

Te preguntará qué escenario quieres. **Para empezar elige Lite** (escenario 1).

---

## Paso 4 — Verificar instalación

```bash
# Estructura .claude/ debe existir
ls -la .claude/

# Debes ver: commands/ rules/ agents/ hooks/ CLAUDE.md ...
```

Lanzar Claude Code:

```bash
claude
```

Dentro del chat, escribe:

```
/pm:help
```

Si te lista los comandos `/pm:*` → ✅ instalación correcta.

---

## Paso 5 (opcional) — Aplicar el bundle de formación

Si tienes el zip de la formación (`session-claude-config.zip` con las 4 piezas demo):

```bash
unzip ~/Downloads/session-claude-config.zip
cp -r staging-claude/.claude/* .claude/
chmod +x .claude/hooks/*.sh
rm -rf staging-claude
```

Esto añade el demo de [[04 - Las 4 piezas]].

---

## Convención de carpetas recomendada

```
~/Projects/
├── proyecto-trabajo-1/      ← cada proyecto con su .claude/
├── proyecto-trabajo-2/
└── personal/
    └── mi-vault-personal/   ← incluso para uso personal
```

Cada proyecto tiene su propio `.claude/` → configuración independiente.

---

## Configuración de variables (opcional)

Si vas a usar el escenario **GitHub**:

```bash
cd ~/Projects/mi-proyecto/.claude/
cp .env.github.example .env

# Edita .env y pon tu GITHUB_TOKEN
# Obtenlo en: github.com/settings/tokens (scope: repo)
```

Si vas a usar **Full** (Azure, AWS, Context7...):

```bash
cp .env.example .env
# Edita con tus credenciales
```

> [!danger] El archivo `.env` NUNCA va a git. Está en `.gitignore` automáticamente.

---

## Problemas comunes

### `claude: command not found`

```bash
# Verificar que npm global está en el PATH
echo $PATH
# Si no aparece ~/.npm-global/bin o /usr/local/bin/, añadirlo al ~/.bashrc o ~/.zshrc
```

### Permisos de hooks

```bash
chmod +x .claude/hooks/*.sh
```

### Versión desactualizada

```bash
npm update -g claude-autopm
npm update -g @anthropic-ai/claude-code
```

---

## Siguiente paso

→ [[02 - La carpeta .claude]] para entender qué hace cada subcarpeta.
