// Guard for #1010 (part of #869): jest is the only test runner, so the
// cli and provider suites must not import node:test.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'test/cli/basic-commands.test.js',
  'test/cli/config-command.test.js',
  'test/cli/mcp-command.test.js',
  'test/providers/azure/pr-create.test.js',
  'test/providers/github/issue-show.test.js',
  'test/providers/provider-router.test.js'
];
const NODE_TEST = /require\(\s*['"]node:test['"]\s*\)|from\s+['"]node:test['"]/;

describe('cli and provider suites run on jest only (#1010)', () => {
  it.each(FILES)('%s does not import node:test', (file) => {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(source).not.toMatch(NODE_TEST);
  });

  it('no npm script runs the cli or provider suites with node --test', () => {
    const { scripts } = require(path.join(ROOT, 'package.json'));
    const offenders = Object.entries(scripts)
      .filter(([, cmd]) => /node\s+--test\b[^&|;]*test\/(cli|providers)\//.test(cmd))
      .map(([name]) => name);
    expect(offenders).toEqual([]);
  });
});
