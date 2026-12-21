// Guard for #1011 (part of #869): jest is the only test runner, so the
// helpers and node-scripts suites must not import node:test.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'test/helpers/azure-work-item-create.test.js',
  'test/helpers/gh-issue-create.test.js',
  'test/helpers/test-utils.js',
  'test/node-scripts/epicStatus.test.js',
  'test/node-scripts/epicSync.test.js',
  'test/node-scripts/issueSync.test.js'
];
const NODE_TEST = /require\(\s*['"]node:test['"]\s*\)|from\s+['"]node:test['"]/;

describe('helpers and node-scripts suites run on jest only (#1011)', () => {
  it.each(FILES)('%s does not import node:test', (file) => {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(source).not.toMatch(NODE_TEST);
  });

  it('no npm script runs the node-scripts suites with node --test', () => {
    const { scripts } = require(path.join(ROOT, 'package.json'));
    const offenders = Object.entries(scripts)
      .filter(([, cmd]) => /node\s+--test\b[^&|;]*test\/node-scripts\b/.test(cmd))
      .map(([name]) => name);
    expect(offenders).toEqual([]);
  });
});
