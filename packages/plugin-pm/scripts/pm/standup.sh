#!/bin/bash

# PM Standup Script - Wrapper for Node.js implementation
# This wrapper maintains backward compatibility while delegating to the Node.js version

# Get the directory of this script
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Check if Node.js is available
if command -v node >/dev/null 2>&1; then
  # Use the Node.js implementation
  node "$SCRIPT_DIR/standup.js"
  exit $?
else
  # Fallback to the original bash implementation if Node.js is not available
  echo "⚠️ Node.js not found, falling back to bash implementation"
  echo ""

  # Original bash implementation (preserved for fallback)
  echo "📅 Daily Standup - $(date '+%Y-%m-%d')"
  echo "================================"
  echo ""

  today=$(date '+%Y-%m-%d')

  echo "Getting status..."
  echo ""
  echo ""

  echo "📝 Today's Activity:"
  echo "===================="
  echo ""

  # Find files modified today
  recent_files=$(find .claude -name "*.md" -mtime -1 2>/dev/null)

  if [ -n "$recent_files" ]; then
    # Count by type
    prd_count=$(echo "$recent_files" | grep -c "/prds/" || true)
    epic_count=$(echo "$recent_files" | grep -c "/epic.md" || true)
    task_count=$(echo "$recent_files" | grep -c "/[0-9]*.md" || true)
    update_count=$(echo "$recent_files" | grep -c "/updates/" || true)

    [ $prd_count -gt 0 ] && echo "  • Modified $prd_count PRD(s)"
    [ $epic_count -gt 0 ] && echo "  • Updated $epic_count epic(s)"
    [ $task_count -gt 0 ] && echo "  • Worked on $task_count task(s)"
    [ $update_count -gt 0 ] && echo "  • Posted $update_count progress update(s)"
  else
    echo "  No activity recorded today"
  fi

  echo ""
  echo "🔄 Currently In Progress:"
  # Show active work items
  for updates_dir in .claude/epics/*/updates/*/; do
    [ -d "$updates_dir" ] || continue
    if [ -f "$updates_dir/progress.md" ]; then
      issue_num=$(basename "$updates_dir")
      epic_name=$(basename $(dirname $(dirname "$updates_dir")))
      completion=$(grep "^completion:" "$updates_dir/progress.md" | head -1 | sed 's/^completion: *//')
      echo "  • Issue #$issue_num ($epic_name) - ${completion:-0%} complete"
    fi
  done

  echo ""
  echo "⏭️ Next Available Tasks:"
  # Show top 3 available tasks
  count=0
  for epic_dir in .claude/epics/*/; do
    [ -d "$epic_dir" ] || continue
    for task_file in "$epic_dir"[0-9]*.md; do
      [ -f "$task_file" ] || continue
      status=$(grep "^status:" "$task_file" | head -1 | sed -e 's/^status: *//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/")
      [ "$status" != "open" ] && [ -n "$status" ] && continue

      deps=$(grep "^depends_on:" "$task_file" | head -1 | sed 's/^depends_on: *\[//' | sed 's/\]//')
      if [ -z "$deps" ] || [ "$deps" = "depends_on:" ]; then
        task_name=$(grep "^name:" "$task_file" | head -1 | sed 's/^name: *//')
        task_num=$(basename "$task_file" .md)
        echo "  • #$task_num - $task_name"
        ((count++))
        [ $count -ge 3 ] && break 2
      fi
    done
  done

  echo ""
  echo "📊 Quick Stats:"
  total_tasks=$(find .claude/epics -name "[0-9]*.md" 2>/dev/null | wc -l)
  open_tasks=$(find .claude/epics -name "[0-9]*.md" -exec grep -lE "^status: *[\"']?open" {} \; 2>/dev/null | wc -l)
  closed_tasks=$(find .claude/epics -name "[0-9]*.md" -exec grep -lE "^status: *[\"']?(closed|completed|done)" {} \; 2>/dev/null | wc -l)
  echo "  Tasks:        $open_tasks open,        $closed_tasks closed,        $total_tasks total"

  exit 0
fi
