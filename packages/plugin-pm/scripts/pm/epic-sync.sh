#!/bin/bash
# Epic Sync - Complete Orchestration
# Orchestrates the full epic sync workflow with all 4 modular scripts.
# A run that stopped half way is finished by running the same command again.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EPIC_NAME="${1:-}"

if [[ -z "$EPIC_NAME" ]]; then
    echo ""
    echo "❌ Error: Epic name required"
    echo ""
    echo "Usage: $0 <epic_name>"
    echo ""
    echo "Example:"
    echo "  $0 postgresql-connection-module"
    echo ""
    exit 1
fi

EPIC_DIR=".claude/epics/$EPIC_NAME"

# Validate epic exists
if [[ ! -d "$EPIC_DIR" ]]; then
    echo "❌ Error: Epic directory not found: $EPIC_DIR"
    echo ""
    echo "Create an epic first:"
    echo "  /pm:prd-new $EPIC_NAME"
    echo "  /pm:prd-parse $EPIC_NAME"
    echo "  /pm:epic-decompose $EPIC_NAME"
    exit 1
fi

# The issue address in the frontmatter github: of a file, or nothing
issue_address() {
    awk 'NR==1 && !/^---$/ {exit} /^---$/ {if (++n==2) exit; next}
         /^github:[[:space:]]*https?:\/\/[^[:space:]]+\/issues\/[0-9]+/ {
             match($0, /https?:\/\/[^[:space:]]+\/issues\/[0-9]+/)
             print substr($0, RSTART, RLENGTH); exit
         }' "$1"
}

# The tasks of an epic: the numbered files directly in its folder, never an analysis
list_tasks() {
    find "$1" -maxdepth 1 -name "[0-9]*.md" -type f | { grep -Ev '/[0-9]+-analysis\.md$' || true; } | sort
}

# The issue number of a task, or nothing when it has no issue yet. It comes from
# the address in the file, else from the mapping: a named task (002-login.md)
# never gets an address, and a stopped run leaves files that wait for theirs.
# A mapping line whose issue already has its own file (001 102, and 102.md holds
# the address of 102) is about an older task, so this 001.md is a new one.
# The same function is in epic-sync/create-task-issues.sh.
task_issue() {
    local address number dir="${1%/*}"
    address=$(issue_address "$1")
    if [[ -z "$address" && -f "$dir/.task-mapping.txt" ]]; then
        # "" makes awk compare text: as numbers, 1 equals 001
        number=$(awk -v name="$(basename "$1" .md)" '$1 "" == name "" {n=$2} END {print n}' "$dir/.task-mapping.txt")
        [[ "$number" =~ ^[0-9]+$ ]] || return 0
        if [[ -f "$dir/$number.md" ]]; then
            address=$(issue_address "$dir/$number.md")
            [[ "${address##*/}" != "$number" ]] || return 0
        fi
        address="$number"
    fi
    echo "${address##*/}"
}

# The tasks of an epic that have no issue yet
open_tasks() {
    local f
    for f in $(list_tasks "$1"); do
        if [[ -z "$(task_issue "$f")" ]]; then echo "$f"; fi
    done
}

# "old_name issue_number" of each numbered file that has an issue but still waits
# for its new name and its address
waiting_renames() {
    local f name number
    for f in $(list_tasks "$1"); do
        name=$(basename "$f" .md)
        number=$(task_issue "$f")
        if [[ "$name" =~ ^[0-9]+$ && -n "$number" && -z "$(issue_address "$f")" ]]; then
            echo "$name $number"
        fi
    done
}

epic_is_done() {
    [[ -n "$(issue_address "$1/epic.md")" && -z "$(open_tasks "$1")" && -z "$(waiting_renames "$1")" ]]
}

# The repository that gets the issues; check_epic compares epic.md with it
read_repo() {
    REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || true)
    if [[ -z "$REPO" ]]; then
        echo "❌ Error: could not read the repository (gh repo view failed); no issue created, no file changed"
        exit 1
    fi
}

# Stops before any issue when epic.md has the address of another repository, or
# when tasks have issues but the epic issue is not known.
check_epic() {
    local dir=".claude/epics/$1" address epic_repo f synced=""
    address=$(issue_address "$dir/epic.md")
    if [[ -n "$address" ]]; then
        epic_repo=$(sed -E 's#^https?://[^/]+/(.*)/issues/[0-9]+$#\1#' <<< "$address")
        # GitHub ignores the case of a repository name
        if [[ "$(tr '[:upper:]' '[:lower:]' <<< "$epic_repo")" != "$(tr '[:upper:]' '[:lower:]' <<< "$REPO")" ]]; then
            echo "❌ Error: $dir/epic.md belongs to $epic_repo, but this repository is $REPO; no issue created"
            exit 1
        fi
        return 0
    fi
    for f in $(list_tasks "$dir"); do
        if [[ -n "$(task_issue "$f")" ]]; then synced="$synced $(basename "$f")"; fi
    done
    if [[ -n "$synced" ]]; then
        echo "❌ Error: epic already synced (tasks with an issue, in the file or in .task-mapping.txt:$synced)"
        echo "   $dir/epic.md has no address, so the epic issue is not known; a new run would create a second one."
        echo "   Add the line 'github: <address of the epic issue>' to its frontmatter, then run /pm:epic-sync $1 again."
        exit 1
    fi
}

# A feature split by /pm:epic-split: every sub-folder with an epic.md is an epic
# of its own. The feature folder gets an issue only when it has tasks itself.
has_sub_epics=""
for f in "$EPIC_DIR"/*/epic.md; do
    [[ -f "$f" ]] && has_sub_epics=1
done

if [[ -n "$has_sub_epics" ]]; then
    own_tasks=$(list_tasks "$EPIC_DIR")
    if [[ -n "$own_tasks" && ! -f "$EPIC_DIR/epic.md" ]]; then
        echo "❌ Error: Epic file not found: $EPIC_DIR/epic.md (the folder has tasks of its own)"
        exit 1
    fi

    # Every part is checked before the first one is synced
    read_repo
    for f in "$EPIC_DIR"/*/epic.md; do
        sub_dir="${f%/epic.md}"
        check_epic "$EPIC_NAME/${sub_dir##*/}"
    done
    if [[ -n "$own_tasks" ]]; then check_epic "$EPIC_NAME"; fi

    for f in "$EPIC_DIR"/*/epic.md; do
        sub_dir="${f%/epic.md}"
        sub="$EPIC_NAME/${sub_dir##*/}"
        if epic_is_done "$sub_dir"; then
            echo "⏭️  Skipping $sub: already synced"
        elif ! bash "$SCRIPT_DIR/epic-sync.sh" "$sub"; then
            echo ""
            echo "❌ Sub-epic $sub failed: stopped here. Run /pm:epic-sync $EPIC_NAME again to go on."
            exit 1
        fi
    done

    if [[ -n "$own_tasks" ]] && epic_is_done "$EPIC_DIR"; then
        echo "⏭️  Skipping $EPIC_NAME: already synced"
        own_tasks=""
    fi
    if [[ -z "$own_tasks" ]]; then
        echo "✅ Feature sync complete: $EPIC_NAME"
        exit 0
    fi
fi

if [[ ! -f "$EPIC_DIR/epic.md" ]]; then
    echo "❌ Error: Epic file not found: $EPIC_DIR/epic.md"
    exit 1
fi

# Check for tasks
task_count=$(list_tasks "$EPIC_DIR" | wc -l | tr -d ' ')
if [[ $task_count -eq 0 ]]; then
    echo "❌ Error: No tasks found in $EPIC_DIR"
    echo ""
    echo "Create tasks first:"
    echo "  /pm:epic-decompose $EPIC_NAME"
    exit 1
fi

if [[ -z "$has_sub_epics" ]]; then
    read_repo
    check_epic "$EPIC_NAME"
    if epic_is_done "$EPIC_DIR"; then
        echo "✅ $EPIC_NAME: already synced, nothing to do"
        exit 0
    fi
fi

echo ""
echo "🚀 Starting Epic Sync"
echo "═══════════════════════════════════════════"
echo "  Epic: $EPIC_NAME"
echo "  Tasks: $task_count"
echo "═══════════════════════════════════════════"
echo ""

# Step 1: Create epic issue, or go on with the one that epic.md names
echo "📝 Step 1/4: Creating Epic Issue"
echo "─────────────────────────────────────────"

epic_address=$(issue_address "$EPIC_DIR/epic.md")
epic_number="${epic_address##*/}"

if [[ -n "$epic_number" ]]; then
    left=$(open_tasks "$EPIC_DIR" | wc -l | tr -d ' ')
    if [[ $left -eq 1 ]]; then unit="task"; else unit="tasks"; fi
    echo "Continuing epic #$epic_number: $left $unit left"
else
    epic_number=$(bash "$SCRIPT_DIR/epic-sync/create-epic-issue.sh" "$EPIC_NAME")

    if [[ -z "$epic_number" ]]; then
        echo ""
        echo "❌ Failed to create epic issue"
        exit 1
    fi

    echo ""
    echo "✅ Epic issue created: #$epic_number"

    # Now, not at the end: a run that stops later must not create the epic again
    if ! bash "$SCRIPT_DIR/epic-sync/update-epic-file.sh" "$EPIC_NAME" "$epic_number"; then
        echo ""
        echo "❌ Epic issue #$epic_number exists, but its address is not in $EPIC_DIR/epic.md"
        echo "   Add this line to its frontmatter, then run /pm:epic-sync $EPIC_NAME again:"
        echo "   github: https://github.com/$REPO/issues/$epic_number"
        exit 1
    fi
fi
echo ""

# Step 2: Create task issues
echo "📋 Step 2/4: Creating Task Issues"
echo "─────────────────────────────────────────"

# A shortfall exits non-zero but still prints the mapping, so the issues that
# were created get their files renamed before we report the failure.
tasks_rc=0
task_mapping_file="$EPIC_DIR/.task-mapping.txt"
if [[ -n "$(open_tasks "$EPIC_DIR")" ]]; then
    task_mapping_file=$(bash "$SCRIPT_DIR/epic-sync/create-task-issues.sh" "$EPIC_NAME" "$epic_number") || tasks_rc=$?
fi

if [[ ! -f "$task_mapping_file" ]]; then
    echo ""
    echo "❌ Failed to create task issues or mapping file. Run /pm:epic-sync $EPIC_NAME again to go on."
    exit 1
fi

# All tasks of the epic count, also those of earlier runs
left=$(open_tasks "$EPIC_DIR" | wc -l | tr -d ' ')
created_count=$((task_count - left))

echo ""
if [[ $tasks_rc -ne 0 || $left -ne 0 ]]; then
    echo "⚠️  Only $created_count of $task_count task issues created"
else
    echo "✅ Task issues created"
fi
echo "   Mapping: $task_mapping_file"
echo ""

# Step 3: Update epic file, for the task numbers in its text. Before the renames:
# if it fails, files still wait for their name, so the next run does both.
echo "📄 Step 3/4: Updating Epic File"
echo "─────────────────────────────────────────"

if ! bash "$SCRIPT_DIR/epic-sync/update-epic-file.sh" "$EPIC_NAME" "$epic_number"; then
    echo ""
    echo "❌ Epic sync incomplete. Run /pm:epic-sync $EPIC_NAME again to go on."
    exit 1
fi
echo ""

# Step 4: Update references and rename files
echo "🔗 Step 4/4: Updating References & Renaming Files"
echo "─────────────────────────────────────────"

# Only the files that still wait: with 1 -> 2 and 2 -> 3, a second use of the
# whole mapping would turn a depends_on: [2] that is already right into [3].
pairs_file=""
trap 'rm -f "$pairs_file"' EXIT
pairs_file=$(mktemp "${TMPDIR:-/tmp}/task-renames-XXXXXX")
waiting_renames "$EPIC_DIR" > "$pairs_file"

refs_rc=0
bash "$SCRIPT_DIR/epic-sync/update-references.sh" "$EPIC_NAME" "$pairs_file" || refs_rc=$?

echo ""
if [[ $refs_rc -ne 0 ]]; then
    echo "⚠️  Not every task file was renamed and updated"
else
    echo "✅ Files renamed and references updated"
fi
echo ""

# Final summary
echo ""
if [[ $tasks_rc -ne 0 || $left -ne 0 || $refs_rc -ne 0 ]]; then
    echo "⚠️  Epic sync incomplete"
else
    echo "✨ Epic Sync Complete!"
fi
echo "═══════════════════════════════════════════"
echo ""
echo "📊 Summary:"
echo "  Epic: #$epic_number - $EPIC_NAME"
echo "  Tasks: $created_count of $task_count issues created"
if [[ $refs_rc -eq 0 ]]; then
    echo "  Files: Renamed to GitHub issue numbers"
fi
echo ""
echo "🔗 Links:"
echo "  Epic:   https://github.com/$REPO/issues/$epic_number"
echo "  Tasks:  View in GitHub project board"
echo ""
echo "📁 Local Files:"
echo "  Epic:    $EPIC_DIR/epic.md"
echo "  Tasks:   $EPIC_DIR/<issue_number>.md"
echo "  Mapping: $EPIC_DIR/.task-mapping.txt"
echo ""
echo "📋 Next Steps:"
echo "  1. Review epic and tasks on GitHub"
echo "  2. Start working on a task:"
echo "     /pm:issue-start <issue_number>"
echo "  3. Or start the full epic in parallel:"
echo "     /pm:epic-start $EPIC_NAME"
echo ""

if [[ $tasks_rc -ne 0 || $left -ne 0 ]]; then
    echo "❌ Epic sync incomplete: $left task issue(s) not created. Run /pm:epic-sync $EPIC_NAME again to go on."
    exit 1
fi
if [[ $refs_rc -ne 0 ]]; then
    echo "❌ Epic sync incomplete: their issues exist, but see the task files named above, then run /pm:epic-sync $EPIC_NAME again."
    exit 1
fi

if [[ -n "$has_sub_epics" ]]; then
    echo "✅ Feature sync complete: $EPIC_NAME"
fi
