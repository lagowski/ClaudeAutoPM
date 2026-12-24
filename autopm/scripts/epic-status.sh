#!/bin/bash

# Epic Status Checker
# Part of ClaudeAutoPM Framework
# Usage: ./scripts/epic-status.sh [epic-name]

EPIC_NAME=${1:-}

if [ -z "$EPIC_NAME" ]; then
    echo "Usage: $0 <epic-name>"
    echo ""
    echo "Available epics:"
    if [ -d ".claude/epics" ]; then
        ls -1 .claude/epics/ 2>/dev/null || echo "No epics found"
    else
        echo "No .claude/epics directory found"
    fi
    exit 1
fi

EPIC_DIR=".claude/epics/$EPIC_NAME"

if [ ! -d "$EPIC_DIR" ]; then
    echo "Error: Epic '$EPIC_NAME' not found"
    echo ""
    echo "Available epics:"
    ls -1 .claude/epics/ 2>/dev/null
    exit 1
fi

# Task files are <number>.md with any number of digits; 1202-analysis.md is not one.
# Usage: list_tasks <dir> <maxdepth>; fails when a folder cannot be read.
list_tasks() {
    local files file failed=0
    files=$(find "$1" -maxdepth "$2" -name "[0-9]*.md" ! -type d) || failed=1
    while IFS= read -r file; do
        if [[ $file =~ /[0-9]+\.md$ ]]; then
            printf '%s\n' "$file"
        fi
    done <<< "$files"
    return $failed
}

# completed, in_progress, pending or unreadable, from the `status:` of the frontmatter only
task_state() {
    local status
    if ! status=$(LC_ALL=C awk '
        { sub(/\r$/, "") }
        NR == 1 { sub(/^\357\273\277/, ""); if ($0 !~ /^---[ \t]*$/) exit; next }
        /^---[ \t]*$/ { print tolower(value); exit }
        !found && /^status:/ {
            found = 1
            value = $0
            sub(/^status:/, "", value)
            sub(/(^|[ \t])#.*$/, "", value)
            gsub(/["\047]/, "", value)
            gsub(/^[ \t]+|[ \t]+$/, "", value)
        }
    ' 2>/dev/null < "$1"); then
        echo "unreadable"
        return
    fi

    case "$status" in
        closed|completed|done) echo "completed" ;;
        in-progress|in_progress|active) echo "in_progress" ;;
        *) echo "pending" ;;
    esac
}

echo "Epic: $EPIC_NAME"
echo "===================="
echo ""

total_tasks=0
completed=0
in_progress=0
pending=0
failed=0

task_list=$(list_tasks "$EPIC_DIR" 2) || failed=1

while IFS= read -r task_file; do
    [ -n "$task_file" ] || continue
    total_tasks=$((total_tasks + 1))
    case "$(task_state "$task_file")" in
        completed) completed=$((completed + 1)) ;;
        in_progress) in_progress=$((in_progress + 1)) ;;
        pending) pending=$((pending + 1)) ;;
        *)
            echo "Error: cannot read $task_file" >&2
            failed=1
            ;;
    esac
done <<< "$task_list"

# Calculate progress percentage
if [ "$total_tasks" -gt 0 ]; then
    progress=$((completed * 100 / total_tasks))
else
    progress=0
fi

echo "Total tasks:     $total_tasks"
echo "Completed:       $completed ($progress%)"
echo "In Progress:     $in_progress"
echo "Pending:         $pending"
echo ""

# Progress bar
if [ "$total_tasks" -gt 0 ]; then
    bar_length=50
    filled=$((progress * bar_length / 100))
    empty=$((bar_length - filled))

    printf "Progress: ["
    printf "%${filled}s" | tr ' ' '='
    printf "%${empty}s" | tr ' ' '-'
    printf "] %d%%\n" "$progress"
    echo ""
fi

# Show breakdown by sub-epic if they exist
sub_dirs=$(find "$EPIC_DIR" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l | tr -d ' ')

if [ "$sub_dirs" -gt 0 ]; then
    echo "Sub-Epic Breakdown:"
    echo "-------------------"

    for sub_dir in "$EPIC_DIR"/*/; do
        if [ -d "$sub_dir" ]; then
            sub_name=$(basename "$sub_dir")
            sub_count=0
            sub_completed=0
            # What cannot be read was already named above
            while IFS= read -r task_file; do
                [ -n "$task_file" ] || continue
                sub_count=$((sub_count + 1))
                if [ "$(task_state "$task_file")" = "completed" ]; then
                    sub_completed=$((sub_completed + 1))
                fi
            done <<< "$(list_tasks "$sub_dir" 1 2>/dev/null)"

            if [ "$sub_count" -gt 0 ]; then
                printf "  %-30s %3d tasks (%d completed)\n" "$sub_name" "$sub_count" "$sub_completed"
            fi
        fi
    done
fi

exit $failed
