/**
 * CI must run the node:test suites outside the Jest allowlist (#858).
 * Suites that never run rot silently: before #858 test:cli and test:node
 * (and the since-removed Azure suite) were red and nobody noticed because CI
 * never ran them.
 *
 * CI (.github/workflows/test.yml) runs `npm run test:extra` as its own step
 * on every Node version in the matrix. It no longer runs `npm test` (that
 * repeated the suite test:coverage runs, #962), so the `posttest` hook, which
 * covers local `npm test` runs, does not fire in CI.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
const scripts = require(path.join(root, 'package.json')).scripts;

const SUITES = ['test:security', 'test:regression', 'test:cli', 'test:node'];

describe('CI runs the extra test suites (#858)', () => {
  it('test.yml runs `npm run test:extra`', () => {
    expect(workflow).toMatch(/run:\s*npm run test:extra\s*$/m);
  });

  it('posttest runs test:extra', () => {
    expect(scripts.posttest).toBe('npm run test:extra');
  });

  it.each(SUITES)('test:extra runs `npm run %s`', (suite) => {
    expect(scripts[suite]).toBeDefined();
    expect(scripts['test:extra'].split('&&').map((s) => s.trim())).toContain(`npm run ${suite}`);
  });

  // test:cli lists its files explicitly (node:test files and Jest files need
  // different runners), so a new test/cli file must be added there or it
  // never runs.
  it('test:cli names every test/cli/*.test.js file', () => {
    const files = fs.readdirSync(path.join(root, 'test/cli')).filter((f) => f.endsWith('.test.js'));
    const unlisted = files.filter((f) => !scripts['test:cli'].includes(f.replace('.test.js', '')));
    expect(unlisted).toEqual([]);
  });
});
