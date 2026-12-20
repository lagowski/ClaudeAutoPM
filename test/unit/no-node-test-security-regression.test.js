// Guard for #1008 (part of #869): jest is the only test runner, so the
// security and regression suites must not import node:test.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'test/security/hybrid-strategy.test.js',
  'test/security/injection-vectors.test.js',
  'test/security/integration.test.js',
  'test/security/performance.test.js',
  'test/security/prompt-injection.test.js',
  'test/regression/critical-paths.test.js',
  'test/regression/hybrid-strategy-regression.test.js'
];
const NODE_TEST = /require\(\s*['"]node:test['"]\s*\)|from\s+['"]node:test['"]/;

describe('security and regression suites run on jest only (#1008)', () => {
  it.each(FILES)('%s does not import node:test', (file) => {
    const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(source).not.toMatch(NODE_TEST);
  });
});
