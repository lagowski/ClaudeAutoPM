/**
 * #1020 (part of #870): the L1 test files must lint with 0 warnings.
 * ESLint runs in a child process: its flat-config loader needs dynamic import,
 * which Jest's VM does not allow without --experimental-vm-modules.
 */
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..', '..');
const files = [
  'test/unit/pm-commands-unit-jest.test.js',
  'test/unit/providers/GitHubProvider-jest.test.js',
  'test/unit/no-fake-context7-uris.test.js',
  'test/unit/plugins/multi-resource-install.test.js',
  'test/unit/self-maintenance-simple-jest.test.js',
  'test/unit/lint-clean-l1.test.js'
];

describe('lint-clean L1 (#1020)', () => {
  it('has no ESLint messages in the scoped files', () => {
    const bin = path.join(root, 'node_modules', 'eslint', 'bin', 'eslint.js');
    const run = spawnSync(process.execPath, [bin, '-f', 'json', ...files], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024
    });
    const results = JSON.parse(run.stdout);
    const messages = results.flatMap(r =>
      r.messages.map(m => `${path.relative(root, r.filePath)}:${m.line} ${m.ruleId} ${m.message}`)
    );
    expect(messages).toEqual([]);
  }, 60000);
});
