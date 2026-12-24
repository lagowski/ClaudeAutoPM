#!/bin/bash

# The counting is in prd-status.js; its output and exit code are the answer.
exec node "$(dirname "$0")/prd-status.js"
