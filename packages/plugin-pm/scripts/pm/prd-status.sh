#!/bin/bash

# The counting is in prd-status.js; its output and exit code are the answer.
command -v node >/dev/null || { echo "❌ Node.js is required: install Node.js 22 or newer" >&2; exit 127; }
exec node "$(dirname "$0")/prd-status.js"
