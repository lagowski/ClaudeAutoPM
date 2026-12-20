/**
 * #1022 (part L3 of #870): the 8 test files below must have no
 * no-unused-vars warnings.
 */
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'test/github/dependency-tracker.test.js',
  'test/github/dependency-validator.test.js',
  'test/github/dependency-visualizer.test.js',
  'test/local-mode/epic-management.test.js',
  'test/local-mode/local-flag.test.js',
  'test/integration/pm-workflow-integration-jest.test.js',
  'test/installation/generate-agent-xml.test.js',
  'test/cli/epic-commands.test.js'
];

describe('lint-clean L3 (#1022)', () => {
  it('has no no-unused-vars warnings in the scoped test files', async () => {
    // Jest's VM can't load the flat config (dynamic import), so run the ESLint CLI.
    const bin = path.join(ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
    const run = spawnSync(process.execPath, [bin, '-f', 'json', ...FILES], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024
    });
    const results = JSON.parse(run.stdout);
    const found = results.flatMap(r =>
      r.messages
        .filter(m => m.ruleId === 'no-unused-vars')
        .map(m => `${path.relative(ROOT, r.filePath)}:${m.line} ${m.message}`)
    );
    expect(found).toEqual([]);
  }, 60000);
});
