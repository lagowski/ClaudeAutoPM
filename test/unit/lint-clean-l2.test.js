/**
 * #1021 (part L2 of #870): the 6 service test files must lint with 0 warnings.
 * Runs the ESLint CLI: the Node API's dynamic config import fails inside Jest's VM.
 */
const path = require('path');
const { execFileSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..', '..');
const eslintBin = path.join(repoRoot, 'node_modules', 'eslint', 'bin', 'eslint.js');

const FILES = [
  'test/unit/services/AgentService.test.js',
  'test/unit/services/EpicService-github-sync.test.js',
  'test/unit/services/EpicService.azure-sync.test.js',
  'test/unit/services/IssueService.azure-sync.test.js',
  'test/unit/services/IssueService.github-sync.test.js',
  'test/unit/services/UtilityService.test.js'
];

describe('lint-clean L2 (#1021)', () => {
  it('reports 0 messages for the scoped test files', () => {
    let out;
    try {
      out = execFileSync(process.execPath, [eslintBin, '-f', 'json', ...FILES], {
        cwd: repoRoot,
        encoding: 'utf8'
      });
    } catch (e) {
      out = e.stdout; // non-zero exit when errors exist; report them below
    }
    const results = JSON.parse(out);

    expect(results).toHaveLength(FILES.length);
    const messages = results.flatMap(r =>
      r.messages.map(m => `${path.relative(repoRoot, r.filePath)}:${m.line} ${m.ruleId}: ${m.message}`)
    );
    expect(messages).toEqual([]);
  });
});
