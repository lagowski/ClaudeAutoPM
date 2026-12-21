---
title: "06 — Workflows diarios"
audience: general
project: claudeautopm
status: reference
updated: 2026-06-07
type: documentacion
created: 2026-06-07
tags: [claudeautopm, workflow, ritual, productividad]
---

# 06 — Workflows diarios

Cómo encadenar comandos, issues y agentes en rituales que funcionan.

---

## Ritual diario recomendado

```
┌─ Mañana ──────────────────┐
│                            │
│   claude                   │
│   /ponme-al-dia            │
│                            │
│   → ves qué tienes activo  │
│   → decides por dónde      │
│                            │
└────────────────────────────┘

┌─ Durante el día ──────────┐
│                            │
│   /pm:issue-start 042      │
│   [trabajas con Claude]    │
│   /pm:issue-close 042      │
│                            │
│   /pm:in-progress          │
│   /pm:next                 │
│                            │
└────────────────────────────┘

┌─ Cierre ──────────────────┐
│                            │
│   /close-session           │
│                            │
│   → log guardado           │
│   → mañana retomas con     │
│     /ponme-al-dia          │
│                            │
└────────────────────────────┘
```

---

## Ciclo de vida de un issue

### 1. Crear

**Opción A — manual:**
```bash
nano .claude/issues/042.md
```

**Opción B — con tu comando:**
```
/nueva-tarea
```
([[04 - Las 4 piezas#El Command|ver demo]])

**Opción C — desde un PRD:**
```
/pm:prd-new feature-x
/pm:prd-parse feature-x          # convierte PRD a epic
/pm:epic-decompose feature-x     # epic → tareas individuales
```

### 2. Iniciar

```
/pm:issue-start 042
```

En modo Lite: actualiza `status: open → in-progress` y registra en `active-work.json`.
En modo GitHub: además marca el issue como en progreso y asigna a ti en el repo.

### 3. Ejecutar

Le dices a Claude qué hacer:

```
> Lee @.claude/issues/042.md y ejecuta la tarea descrita.
```

Claude lee el contexto + criterios y trabaja. Tú observas y guías.

### 4. Cerrar

```
/pm:issue-close 042
```

`status: in-progress → closed`. El issue queda como histórico consultable.

### 5. Verificar

```
/pm:standup
```

Ves el resumen del día: cuántos cerrados, cuántos abiertos, qué queda.

---

## Workflows por tipo de trabajo

### Investigación rápida

```
> @url-a-investigar.com
> Resume los 3 puntos clave para mi reunión de mañana
```

Sin issue. Conversación corta y se cierra. Usa `/clear` antes para empezar limpio.

### Tarea de un día

1. `/nueva-tarea` (o crear `.md` a mano)
2. Trabajar con Claude
3. `/pm:issue-close ID`
4. `/close-session` al terminar

### Proyecto multi-día

1. `/pm:prd-new mi-proyecto`
2. Editar el PRD generado con detalles
3. `/pm:prd-parse mi-proyecto` → epic
4. `/pm:epic-decompose mi-proyecto` → 5-10 tareas
5. Cada día: `/pm:next` → elige la siguiente
6. Al cerrar todo: `/pm:epic-close mi-proyecto`

### Equipo (requiere GitHub)

Lo de arriba + después de cada paso:

```
/pm:epic-sync mi-proyecto   # sube a GitHub
/pm:issue-sync 042          # actualiza issue remoto
```

---

## Gestión del contexto

Cada mensaje cuesta tokens proporcionales al historial. Buenas prácticas:

| Situación | Comando | Resultado |
|---|---|---|
| Cambias de tarea completamente | `/clear` | Historial vacío, próximo msg cuesta como el primero |
| Vuelves al día siguiente | `claude -r` (desde terminal) | Selector de sesiones, recupera contexto |
| Sesión > 30 mensajes | `/clear` o `/close-session` | Empezar con menos peso |
| Quieres saber cuánto llevas | `/cost` | Muestra tokens y € de la sesión |

> [!tip] Regla práctica
> Al cambiar de tema → `/clear`. Al volver al día siguiente → `claude -r`. Antes de cerrar el día → `/close-session`.

---

## Cierre de sesión

`/close-session` (de tus comandos personalizados):

1. Recopila lo que has hecho (`/pm:standup` + scripts de in-progress)
2. Te pregunta qué más conseguiste
3. Genera `.claude/sessions/YYYY-MM-DD.md` con:
   - Logros
   - Issues trabajados
   - Decisiones tomadas
   - Próximos pasos
   - Bloqueantes
4. (Opcional) Sincroniza con Obsidian

El log queda en git → trazabilidad completa.

---

## Antipatrones a evitar

| ❌ Antipatrón | ✅ Mejor |
|---|---|
| Conversaciones de 80 mensajes saltando entre temas | `/clear` al cambiar de tarea |
| Escribir tareas sueltas en notas adhesivas | Issues en `.claude/issues/` con frontmatter |
| Recordar al final de la semana qué hiciste | `/close-session` cada día |
| "Voy a hacer esto" → no logueado | `/nueva-tarea` antes de empezar |
| Trabajo paralelo sin tracking | `/pm:in-progress` para ver qué está abierto |

---

## Multi-agente con tmux (avanzado)

Power workflow para tareas grandes:

```
┌──────────────────┬──────────────────┐
│ Pane 1: Claude   │ Pane 2: Claude   │
│ analizando código│ escribiendo tests│
├──────────────────┼──────────────────┤
│ Pane 3: tu shell │ Pane 4: claude   │
│ para git/commits │ revisando PR     │
└──────────────────┴──────────────────┘
```

Cada panel = una instancia independiente de Claude Code con su propio contexto. Útil cuando trabajas en algo que requiere múltiples enfoques en paralelo.

Solo posible en CLI (no en App).

---

## Siguiente

→ [[07 - Formacion]] para acceder a la presentación completa y materiales.
