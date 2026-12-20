/**
 * #1023 (part L4 of #870): these files stay free of ESLint warnings.
 * Runs the repo's ESLint CLI, the same one `npm run lint:js` uses.
 */
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'test/teams/teams-config.test.js',
  'test/templates/agent-registry-consistency.test.js',
  'test/templates/cli-integration.test.js',
  'test/plugin-optimization-validation.js',
  'test/run-all-tests.js',
  'test/run-security-tests.js',
  'test/token-optimization-validation.js',
  'test/unit/lint-clean-l4.test.js'
];

describe('lint-clean L4 (#1023)', () => {
  it('has no ESLint warnings or errors', () => {
    const eslint = path.join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
    const run = spawnSync(process.execPath, [eslint, '-f', 'json', ...FILES], { cwd: ROOT, encoding: 'utf8' });
    const results = JSON.parse(run.stdout);
    const problems = results.flatMap(r =>
      r.messages.map(m => `${path.relative(ROOT, r.filePath)}:${m.line} ${m.ruleId} ${m.message}`)
    );
    expect(problems).toEqual([]);
  }, 60000);
});
