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

  // The runners that start these suites must use jest too, or the ported
  // files fail with `describe is not defined` under `node --test`.
  it('test:security* and test:regression* npm scripts do not use node --test', () => {
    const { scripts } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const runners = Object.entries(scripts).filter(([name]) => /^test:(security|regression)/.test(name));
    expect(runners.length).toBeGreaterThan(0);
    for (const [name, cmd] of runners) {
      expect(`${name}: ${cmd}`).not.toMatch(/node\s+--test/);
    }
  });

  it('test/run-security-tests.js does not spawn node --test', () => {
    const source = fs.readFileSync(path.join(ROOT, 'test', 'run-security-tests.js'), 'utf8');
    expect(source).not.toMatch(/['"]--test['"]/);
  });
});
