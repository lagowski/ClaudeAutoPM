#!/bin/bash
# Create Task Issues
# Creates GitHub issues for all tasks and generates mapping file

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EPIC_NAME="${1:-}"
EPIC_NUMBER="${2:-}"

if [[ -z "$EPIC_NAME" ]] || [[ -z "$EPIC_NUMBER" ]]; then
    echo "❌ Error: Epic name and epic number required" >&2
    echo "Usage: $0 <epic_name> <epic_number>" >&2
    exit 1
fi

EPIC_DIR=".claude/epics/$EPIC_NAME"

if [[ ! -d "$EPIC_DIR" ]]; then
    echo "❌ Error: Epic directory not found: $EPIC_DIR" >&2
    exit 1
fi

# Mapping file - PERSISTENT location (not in /tmp)
MAPPING_FILE="$EPIC_DIR/.task-mapping.txt"
: >> "$MAPPING_FILE"  # Create it, but keep the issues of earlier runs

echo "📋 Creating task issues for epic #$EPIC_NUMBER" >&2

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
# The same function is in ../epic-sync.sh.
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

# One line per task name: a new issue replaces the line of an older task
save_mapping() {
    awk -v name="$1" -v number="$2" '$1 "" != name "" {print} END {print name, number}' \
        "$MAPPING_FILE" > "$MAPPING_FILE.tmp" && mv "$MAPPING_FILE.tmp" "$MAPPING_FILE"
}

# Find all task files (sequential numbered files); skip ones that have an
# issue so a re-run never creates duplicate issues
task_files=""
for f in $(list_tasks "$EPIC_DIR"); do
    if [[ -n "$(task_issue "$f")" ]]; then
        echo "   Skipping, already synced: $(basename "$f")" >&2
    else
        task_files="$task_files$f"$'\n'
    fi
done
task_files="${task_files%$'\n'}"

if [[ -z "$task_files" ]]; then
    echo "❌ Error: No unsynced task files found in $EPIC_DIR" >&2
    exit 1
fi

task_count=$(echo "$task_files" | wc -l | tr -d ' ')
echo "   Found $task_count tasks to create" >&2

# The caller reports a shortfall only when it gets the mapping path, so print it
# here too
if ! bash "$SCRIPT_DIR/ensure-labels.sh" "task" "epic:$EPIC_NAME"; then
    echo "$MAPPING_FILE"
    exit 1
fi

current=0
created=0

# One body file and one comment file for all tasks, removed however we leave.
# The X must end the template: macOS mktemp leaves them in the name otherwise.
body_tmpfile=""
doc_tmpfile=""
trap 'rm -f "$body_tmpfile" "$doc_tmpfile"' EXIT
body_tmpfile=$(mktemp "${TMPDIR:-/tmp}/task-body-XXXXXX")
doc_tmpfile=$(mktemp "${TMPDIR:-/tmp}/doc-comment-XXXXXX")

# Create issues for each task
for task_file in $task_files; do
    current=$((current + 1))

    task_basename=$(basename "$task_file" .md)

    # Strip frontmatter; a file whose first line is not --- has none and is kept whole
    task_content=$(awk 'NR==1 && !/^---$/ {body=1} body {print; next} /^---$/ {if (++n==2) body=1}' "$task_file")
    if [[ -z "$task_content" ]]; then
        echo "⚠️  Warning: task body is empty: $task_file" >&2
    fi

    # Extract title from first heading or use basename
    task_title=$(echo "$task_content" | grep -m1 "^#" | sed 's/^# *//' || true)
    if [[ -z "$task_title" ]]; then
        task_title="Task $task_basename"
    fi

    echo -n "   [$current/$task_count] Creating issue for task $task_basename... " >&2

    # Write body to temp file for --body-file
    cat > "$body_tmpfile" <<EOF
$task_content

---
**Task Information:**
- Epic: #$EPIC_NUMBER
- Original ID: $task_basename
- Created: $(date -u +"%Y-%m-%dT%H:%M:%SZ")
EOF

    # Create task issue and extract number from URL
    # A failed create is reported per task below instead of aborting the run
    issue_url=$(gh issue create \
        --title "$task_title" \
        --body-file "$body_tmpfile" \
        --label "task" \
        --label "epic:$EPIC_NAME") || issue_url=""

    issue_number=$(echo "$issue_url" | grep -o '[0-9]\+$' || true)

    if [[ -n "$issue_number" ]]; then
        echo "#$issue_number ✓" >&2
        created=$((created + 1))
        # Save mapping: old_name -> new_number
        save_mapping "$task_basename" "$issue_number"

        # Add documentation comment to task issue
        cat > "$doc_tmpfile" <<EOF
📁 **Local Documentation**

This task is tracked locally at:
- **Task file**: \`.claude/epics/$EPIC_NAME/$task_basename.md\`
- **Epic file**: \`.claude/epics/$EPIC_NAME/epic.md\`

**For developers**: Clone the repository and review the local task file for:
- Detailed implementation requirements
- Acceptance criteria
- Technical specifications
- Dependencies and related tasks

**Part of Epic**: #$EPIC_NUMBER
EOF

        # Add comment (silent to avoid clutter in output)
        if gh issue comment "$issue_number" --body-file "$doc_tmpfile" &> /dev/null; then
            echo "      📎 Documentation links added" >&2
        fi
    else
        echo "FAILED" >&2
        echo "⚠️  Failed to create issue for $task_basename" >&2
    fi
done

echo "" >&2
echo "   Mapping saved to: $MAPPING_FILE" >&2

# Output the mapping file path for next script, even on a shortfall
echo "$MAPPING_FILE"

if [[ $created -ne $task_count ]]; then
    echo "❌ Created $created of $task_count task issues" >&2
    exit 1
fi
echo "✅ Created $created of $task_count task issues" >&2
