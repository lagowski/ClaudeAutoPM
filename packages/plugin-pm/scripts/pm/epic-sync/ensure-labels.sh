#!/bin/bash
# Ensure Labels
# Creates the labels that the repository does not have yet. A label that exists
# is not changed. All messages go to stderr: the callers print a result on stdout.

set -euo pipefail

if [[ $# -eq 0 ]]; then
    echo "❌ Error: At least one label required" >&2
    echo "Usage: $0 <label>..." >&2
    exit 1
fi

if ! existing=$(gh label list --limit 1000 --json name --jq '.[].name'); then
    echo "❌ Error: Cannot read the labels of the repository; needed: $*" >&2
    exit 1
fi

for label in "$@"; do
    # Whole name, without regard to case, as gh compares labels
    if grep -Fixq -- "$label" <<< "$existing"; then
        continue
    fi

    if message=$(gh label create "$label" 2>&1); then
        echo "🏷️  Created label: $label" >&2
    elif [[ "$message" != *"already exists"* ]]; then
        echo "$message" >&2
        echo "❌ Error: Cannot create label '$label'" >&2
        exit 1
    fi
done
