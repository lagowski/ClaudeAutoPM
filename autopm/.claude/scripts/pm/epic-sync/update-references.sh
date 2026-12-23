#!/bin/bash
# Update Task References
# Renames task files to GitHub issue numbers and updates frontmatter

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EPIC_NAME="${1:-}"
MAPPING_FILE="${2:-}"

if [[ -z "$EPIC_NAME" ]] || [[ -z "$MAPPING_FILE" ]]; then
    echo "❌ Error: Epic name and mapping file required"
    echo "Usage: $0 <epic_name> <mapping_file>"
    exit 1
fi

if [[ ! -f "$MAPPING_FILE" ]]; then
    echo "❌ Error: Mapping file not found: $MAPPING_FILE"
    exit 1
fi

EPIC_DIR=".claude/epics/$EPIC_NAME"

if [[ ! -d "$EPIC_DIR" ]]; then
    echo "❌ Error: Epic directory not found: $EPIC_DIR"
    exit 1
fi

# Get repository info; a placeholder repo would be written into every task file
REPO=$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || true)
if [[ -z "$REPO" ]]; then
    echo "❌ Error: could not read the repository (gh repo view failed); no files changed"
    exit 1
fi

echo "🔗 Updating task references and renaming files"

# The new content of a task waits here until every file has been written
tmp_of() { echo "$EPIC_DIR/.rename-$$-$1.tmp"; }

VALID_MAPPING=""
PLAN=""
RENAMED=""
moves_started=""
cleanup() {
    rm -f "$VALID_MAPPING" "$PLAN" "$RENAMED"
    # Once the moves have started, a waiting file can be the only copy of a task
    [[ -n "$moves_started" ]] || rm -f "$EPIC_DIR/.rename-$$-"*.tmp
}
trap cleanup EXIT

# Keep only numeric "old new" pairs: the values end up in file names and regexes
VALID_MAPPING=$(mktemp)
PLAN=$(mktemp)
RENAMED=$(mktemp)
while read -r old_name new_number _; do
    [[ -z "${old_name:-}" ]] && continue
    if [[ "$old_name" =~ ^[0-9]+$ && "${new_number:-}" =~ ^[0-9]+$ ]]; then
        echo "$old_name $new_number" >> "$VALID_MAPPING"
    else
        echo "⚠️  Skipping invalid mapping entry: $old_name ${new_number:-}"
    fi
done < "$MAPPING_FILE"

if ! grep -q '[^[:space:]]' "$MAPPING_FILE"; then
    echo "   Mapping is empty: no task files to rename"
    exit 0
fi
if [[ ! -s "$VALID_MAPPING" ]]; then
    echo "❌ Error: no valid mapping entries in $MAPPING_FILE; no files changed"
    exit 1
fi

failed=0

# A new name can be the old name of another task (1.md -> 2.md -> 3.md), so the
# rename takes two steps: write every new file under a waiting name, then move.
moving=" "  # old names whose new content is written
targets=" " # new names already taken
kept=" "    # old names of the files that could not be renamed
while read -r old_name new_number; do
    old_file="$EPIC_DIR/$old_name.md"

    if [[ ! -f "$old_file" || "$moving" == *" $old_name "* ]]; then
        echo "⚠️  File not found: $old_file (skipping)"
        continue
    fi
    if [[ "$targets" == *" $new_number "* ]]; then
        echo "   Renaming $old_name.md → $new_number.md... FAILED: two tasks have this number"
        kept="$kept$old_name "
        failed=$((failed + 1))
        continue
    fi

    # Update frontmatter with GitHub URL and timestamp
    github_url="https://github.com/$REPO/issues/$new_number"
    timestamp=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

    # Only a successful awk is moved into place. The frontmatter opens only on
    # line 1 (a body "---" rule is not a fence, #599), a missing github: line is
    # inserted, a file without frontmatter gets one prepended, and an unclosed
    # frontmatter fails (awk exits non-zero).
    if awk -v url="$github_url" -v ts="$timestamp" '
    function header() { print "---"; print "github: " url; print "updated: " ts; print "---" }
    BEGIN { in_front=0; done=0; seen=0 }
    NR == 1 && /^---$/ { in_front=1; print; next }
    NR == 1 { header(); done=1 }
    in_front && /^---$/ {
        if (!seen) print "github: " url
        in_front=0; done=1
        print
        next
    }
    in_front && /^github:/ {
        print "github: " url
        seen=1
        next
    }
    in_front && /^updated:/ {
        print "updated: " ts
        next
    }
    { print }
    END { if (NR == 0) { header(); done=1 }; exit !done }
    ' "$old_file" > "$(tmp_of "$old_name")"; then
        moving="$moving$old_name "
        targets="$targets$new_number "
        echo "$old_name $new_number" >> "$PLAN"
    else
        rm -f "$(tmp_of "$old_name")"
        echo "   Renaming $old_name.md → $new_number.md... FAILED"
        kept="$kept$old_name "
        failed=$((failed + 1))
    fi
done < "$VALID_MAPPING"

# A file that is there and does not move away itself is never overwritten. A
# blocked file stays, so it can block the one that wanted its name: repeat.
blocked=1
while [[ $blocked -eq 1 ]]; do
    blocked=0
    while read -r old_name new_number; do
        if [[ "$moving" == *" $old_name "* && "$moving" != *" $new_number "* && -e "$EPIC_DIR/$new_number.md" ]]; then
            moving="${moving/ $old_name / }"
            rm -f "$(tmp_of "$old_name")"
            echo "   Renaming $old_name.md → $new_number.md... FAILED: $new_number.md already exists and is not renamed; both files kept"
            kept="$kept$old_name "
            failed=$((failed + 1))
            blocked=1
        fi
    done < "$PLAN"
done

moves_started=1
written=" "
while read -r old_name new_number; do
    [[ "$moving" == *" $old_name "* ]] || continue
    if mv -f "$(tmp_of "$old_name")" "$EPIC_DIR/$new_number.md"; then
        written="$written$new_number "
        echo "$old_name $new_number" >> "$RENAMED"
    else
        echo "   Renaming $old_name.md → $new_number.md... FAILED: the new content is in $(tmp_of "$old_name")"
        kept="$kept$old_name "
        failed=$((failed + 1))
    fi
done < "$PLAN"

# Remove the old names that no new file took
while read -r old_name new_number; do
    [[ "$written" == *" $old_name "* ]] || rm -f "$EPIC_DIR/$old_name.md"
    echo "   Renaming $old_name.md → $new_number.md... ✓"
done < "$RENAMED"

# Second pass: Update cross-references within renamed files
echo ""
echo "   Updating cross-references within task files..."

# One pass per file with every mapping in a single regex, so replaced text is
# never matched again (no chaining like #10 -> #20 -> #30). perl, not sed: \b
# and case-insensitive flags are not portable to BSD/macOS sed.
# The depends_on and conflicts_with lists of the frontmatter hold bare numbers of
# files in the same folder. They change only where files were renamed, not for a
# file whose rename failed. Only the tasks of this folder are read: a sub-epic is
# an epic of its own, and an analysis is not a task.
while read -r task_file; do
    if perl -e '
        my ($mapping, $kept) = @ARGV;
        my %kept = map { $_ => 1 } split " ", $kept;
        open(my $m, "<", $mapping) or die "mapping: $!";
        my (%map, %renamed);
        while (<$m>) {
            chomp;
            my ($old, $new) = split / /;
            $map{$old} = $new;
            $renamed{$old} //= $new unless $kept{$old};
        }
        my $ids = join "|", sort { length($b) <=> length($a) } keys %map;
        my ($in_front, $in_list) = (0, 0);
        while (<STDIN>) {
            if (/^---\r?$/) { $in_front = $. == 1; $in_list = 0 }
            elsif (/^(?:depends_on|conflicts_with):/) { $in_list = $in_front }
            elsif (!/^(?:[ \t]|-)/) { $in_list = 0 }

            # In a list line the numbers before a comment follow the list rule
            my $list = "";
            if ($in_list && s/^(.*?)(?=\s#\s|\s*$)//) {
                $list = $1;
                $list =~ s/(?<![\w.-])(\d+)(?![\w.-])/$renamed{$1} \/\/ $1/ge;
            }
            s/(\b(?:task|issue|depends on) |#)($ids)\b/($1 eq "#" ? "#" : "$1#") . $map{$2}/gie if %map;
            print $list, $_;
        }
    ' "$VALID_MAPPING" "$kept" < "$task_file" > "$task_file.tmp" && mv "$task_file.tmp" "$task_file"; then
        :
    else
        rm -f "$task_file.tmp"
        echo "⚠️  Could not update cross-references in $task_file"
        failed=$((failed + 1))
    fi
done < <(find "$EPIC_DIR" -maxdepth 1 -name "[0-9]*.md" -type f | { grep -Ev '/[0-9]+-analysis\.md$' || true; })

echo ""
if [[ $failed -gt 0 ]]; then
    echo "❌ $failed task file(s) could not be renamed or updated"
    exit 1
fi
echo "✅ Task files renamed and frontmatter updated"
