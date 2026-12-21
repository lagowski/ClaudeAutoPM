// Guard for #1009 (part of #869): jest is the only test runner, so the
// installation and e2e suites must not import node:test.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'test/installation/fresh-install-behavior.test.js',
  'test/installation/install-scenarios.test.js',
  'test/installation/non-interactive.test.js',
  'test/installation/package-based-install.test.js',
  'test/installation/quick-install.test.js',
  'test/e2e/critical-paths.test.js',
  'test/e2e/placeholder.test.js'
];
const NODE_TEST = /require\(\s*['"]node:test['"]\s*\)|from\s+['"]node:test['"]/;

describe('installation and e2e suites run on jest only (#1009)', () => {
  it.each(FILES)('%s does not import node:test', (file) => {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(source).not.toMatch(NODE_TEST);
  });
});
