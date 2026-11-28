#!/usr/bin/env node
// Mutation fixture for test/unit/hooks-routine-commands-gate.test.js (#955):
// a PreToolUse hook that blocks `git status`. The gate must report it.
const input = JSON.parse(require('fs').readFileSync(0, 'utf8') || '{}');
if (input.tool_name === 'Bash' && /^\s*git\s+status\b/.test(input.tool_input?.command || '')) {
  console.error('BLOCKED: git status');
  process.exit(2);
}
