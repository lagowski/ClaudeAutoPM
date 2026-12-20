/**
 * #1021 (part L2 of #870): the 6 service test files must lint with 0 warnings.
 */
const path = require('path');
const { ESLint } = require('eslint');

const repoRoot = path.resolve(__dirname, '..', '..');

const FILES = [
  'test/unit/services/AgentService.test.js',
  'test/unit/services/EpicService-github-sync.test.js',
  'test/unit/services/EpicService.azure-sync.test.js',
  'test/unit/services/IssueService.azure-sync.test.js',
  'test/unit/services/IssueService.github-sync.test.js',
  'test/unit/services/UtilityService.test.js'
];

describe('lint-clean L2 (#1021)', () => {
  it('reports 0 messages for the scoped test files', async () => {
    const eslint = new ESLint({ cwd: repoRoot });
    const results = await eslint.lintFiles(FILES);

    expect(results).toHaveLength(FILES.length);
    const messages = results.flatMap(r =>
      r.messages.map(m => `${path.relative(repoRoot, r.filePath)}:${m.line} ${m.ruleId}: ${m.message}`)
    );
    expect(messages).toEqual([]);
  });
});
