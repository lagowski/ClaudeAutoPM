/**
 * The CLI reference page embeds the real `autopm --help` output between
 * markers (issue #1085); it must not drift from bin/autopm.js.
 */
const fs = require('fs');
const path = require('path');
const gen = require('../../scripts/gen-cli-reference');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = path.join(ROOT, 'docs-site', 'docs', 'commands', 'cli-reference.md');

describe('cli reference page', () => {
  test('cli reference page matches current help output', () => {
    const page = fs.readFileSync(PAGE, 'utf8');
    const start = page.indexOf(gen.START);
    const end = page.indexOf(gen.END);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const block = page.slice(start + gen.START.length, end);
    expect(block).toBe(gen.render());
  });

  test('help output is the same across two runs', () => {
    expect(gen.render()).toBe(gen.render());
  });

  test('block has no absolute paths', () => {
    expect(gen.render()).not.toContain(ROOT);
  });
});
