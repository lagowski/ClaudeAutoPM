/**
 * CI must run the suites outside the Jest allowlist (#858).
 * Suites that never run rot silently: before #858 test:cli and test:node
 * (and the since-removed Azure suite) were red and nobody noticed because CI
 * never ran them.
 *
 * CI (.github/workflows/test.yml) runs each of them as its own step on every
 * Node version in the matrix (#1019 removed test:extra and posttest). The old
 * test:node files are part of the default jest config.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
const scripts = require(path.join(root, 'package.json')).scripts;

const SUITES = ['test:security', 'test:regression', 'test:cli'];
const runs = workflow.split('\n').map((l) => l.trim())
  .filter((l) => l.startsWith('run:')).map((l) => l.slice(4).trim());

describe('CI runs the extra test suites (#858)', () => {
  it.each(SUITES)('test.yml runs `npm run %s`', (suite) => {
    expect(scripts[suite]).toBeDefined();
    expect(runs).toContain(`npm run ${suite}`);
  });

  it('test.yml runs the plugin-cloud workspace tests', () => {
    expect(runs).toContain('npm test --workspace=@claudeautopm/plugin-cloud');
  });

  it('the default jest config runs test/node-scripts', () => {
    const { testMatch } = require(path.join(root, 'jest.config.js'));
    expect(testMatch).toContain('<rootDir>/test/node-scripts/**/*.test.js');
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
