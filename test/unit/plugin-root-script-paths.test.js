/**
 * Issue #908: a cached marketplace plugin only holds files inside its own
 * directory, so command and agent bodies under packages/ must reach their
 * scripts through ${CLAUDE_PLUGIN_ROOT}/scripts/..., never .claude/scripts/....
 * scripts/sync-plugin-commands.js maps the variable back to .claude/scripts/
 * for the installer payload (autopm/.claude/commands).
 */

const fs = require('fs');
const path = require('path');
const { toPayload } = require('../../scripts/sync-plugin-commands');

const ROOT = path.resolve(__dirname, '..', '..');
const PACKAGES_DIR = path.join(ROOT, 'packages');

function markdownFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) markdownFiles(full, out);
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

describe('plugin bodies use ${CLAUDE_PLUGIN_ROOT}/scripts (issue #908)', () => {
  test('no .claude/scripts/ reference under packages/*/commands or packages/*/agents', () => {
    const hits = [];
    for (const pkg of fs.readdirSync(PACKAGES_DIR)) {
      for (const sub of ['commands', 'agents']) {
        for (const file of markdownFiles(path.join(PACKAGES_DIR, pkg, sub))) {
          fs.readFileSync(file, 'utf8')
            .split('\n')
            .forEach((line, i) => {
              if (line.includes('.claude/scripts/')) {
                hits.push(`${path.relative(ROOT, file)}:${i + 1}`);
              }
            });
        }
      }
    }
    expect(hits).toEqual([]);
  });

  test('sync maps ${CLAUDE_PLUGIN_ROOT}/scripts back to .claude/scripts for the payload', () => {
    expect(toPayload('bash ${CLAUDE_PLUGIN_ROOT}/scripts/pm/a.sh && ${CLAUDE_PLUGIN_ROOT}/scripts/b.js')).toBe(
      'bash .claude/scripts/pm/a.sh && .claude/scripts/b.js'
    );
    expect(toPayload('no change')).toBe('no change');
  });
});
