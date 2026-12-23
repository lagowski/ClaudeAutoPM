---
description: Decompose epic into tasks and sync to GitHub in one operation.
allowed-tools: Read, LS
---

# Epic Oneshot

Decompose epic into tasks and sync to GitHub in one operation.

## Usage
```
/pm:epic-oneshot <feature_name>
```

## ⚠️ TDD REMINDER

**CRITICAL: All tasks generated will include TDD requirements.**

This command will create tasks that REQUIRE Test-Driven Development:
- Each task includes TDD Requirements section
- Definition of Done starts with "Tests written FIRST"
- All agents must follow RED-GREEN-REFACTOR cycle

See `.claude/rules/tdd.enforcement.md` for complete requirements.

---

## Required Documentation Access

**MANDATORY:** Query Context7 for project-management best practices before proceeding. Use the standard PM query set in `.claude/rules/context7-required.md`.


## Instructions

### 1. Validate Prerequisites

```bash
# Check if PRD exists
if [ ! -f ".claude/prds/$ARGUMENTS.md" ]; then
  echo "❌ PRD not found: $ARGUMENTS.md"
  echo "💡 Create it first with: /pm:prd-new $ARGUMENTS"
  exit 1
fi

echo "✅ PRD found"

# Check if epic already exists
if [ -f ".claude/epics/$ARGUMENTS/epic.md" ]; then
  echo "⚠️ Epic already exists: $ARGUMENTS"
  echo "💡 View it with: /pm:epic-show $ARGUMENTS"
  echo "💡 Or use a different name"
  exit 1
fi

echo "✅ Ready to create epic"
```

### 2. Execute Epic Oneshot Script and Verify Success

Run the all-in-one script that handles:
- PRD parsing
- Task decomposition
- GitHub sync

Run this block as one command: the check needs the exit code of the script.

```bash
if ! node ${CLAUDE_PLUGIN_ROOT}/scripts/pm/epic-oneshot.cjs $ARGUMENTS; then
  echo "❌ Epic oneshot failed. The error and the next step are in the output above."
  exit 1
fi

task_count=$(find ".claude/epics/$ARGUMENTS" -maxdepth 1 -name "[0-9]*.md" -type f | wc -l | tr -d ' ')
if [ "$task_count" -eq 0 ]; then
  echo "❌ No task files in .claude/epics/$ARGUMENTS. Run: /pm:epic-decompose $ARGUMENTS"
  exit 1
fi

echo ""
echo "✅ Epic Oneshot Complete! $task_count task files"
echo ""
echo "📋 Next steps:"
echo "  • View epic: /pm:epic-show $ARGUMENTS"
echo "  • Start work: /pm:epic-start $ARGUMENTS"
echo "  • Get next task: /pm:next"
```

If the block fails, tell the user the error and the next step it names. Do not say that the command is complete.

## What It Does

This command executes a complete workflow in one operation:

**Step 1: Parse PRD**
- Reads `.claude/prds/$ARGUMENTS.md`
- Extracts features, requirements, technical details
- Creates epic structure

**Step 2: Decompose Tasks**
- Reads the tasks under `## Task Breakdown` in epic.md
- Writes one file per task: 001.md, 002.md, ...
- Leaves task files that already exist unchanged

**Step 3: Sync to Provider**
- Creates epic issue on GitHub
- Creates sub-issues for each task
- Renames each task file to its issue number
- If it fails, the epic and the task files stay; run `/pm:epic-sync $ARGUMENTS` after the fix

## Output Structure

After successful execution:

```
.claude/
  epics/
    <feature-name>/
      epic.md              # Main epic
      101.md               # One file per task, named after its GitHub issue
      102.md
```

## Example Usage

```bash
# Complete workflow in one command
/pm:epic-oneshot gym-trading-env

# What happens:
# 1. Parses .claude/prds/gym-trading-env.md
# 2. Creates .claude/epics/gym-trading-env/epic.md
# 3. Creates one file per task
# 4. Syncs to GitHub
# 5. Ready to start work!
```

## Important Notes

**Advantages of Oneshot:**
- ✅ Fastest way from PRD to implementation
- ✅ No manual intervention needed
- ✅ Automatic task generation
- ✅ Immediate GitHub sync

**When NOT to use:**
- ❌ Complex PRDs needing manual review between steps
- ❌ Custom task decomposition required
- ❌ Learning the PM workflow (use step-by-step instead)

**Alternative: Step-by-Step**
```bash
# If you prefer manual control:
/pm:prd-parse <feature>       # Step 1: Create epic
/pm:epic-decompose <feature>  # Step 2: Add tasks (if available)
/pm:epic-sync <feature>       # Step 3: Sync to provider
```