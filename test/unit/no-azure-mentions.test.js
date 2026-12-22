/**
 * #1059 (part G of #1043): Azure (DevOps and cloud) is removed from ClaudeAutoPM, so no
 * tracked file names it any more. Allowed: CHANGELOG.md (history) and the guard tests
 * that name `azure` in their assertions or in the history they record.
 * docs/vault/ is outside #1059's Scope (as it was for #1056) and is skipped until the
 * Scope widens to it.
 */
const { execFileSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

const ALLOWED = [
  'CHANGELOG.md',
  // retired-file guards and history
  'test/cli/basic-commands.test.js',
  'test/unit/jest-tests-retired-r1.test.js',
  'test/unit/oneoff-scripts-removed.test.js',
  'test/unit/ci-extra-suites.test.js',
  'test/unit/dependency-usage.test.js',
  'test/unit/dead-lib-modules-856.test.js',
  // red tests of parts A-F of #1043, and this guard
  'test/cli/config-command.test.js',
  'test/unit/azure-providers-removed.test.js',
  'test/unit/claude-providers-no-azure.test.js',
  'test/unit/docs-no-azure.test.js',
  'test/unit/install-enables-plugins.test.js',
  'test/unit/marketplace-schema.test.js',
  'test/unit/no-azure-cloud-agents.test.js',
  'test/unit/pm-scripts-no-azure.test.js',
  'test/unit/no-azure-mentions.test.js',
];

function azureFiles() {
  let out = '';
  try {
    out = execFileSync('git', ['grep', '-il', 'azure', '--', '.', ':(exclude)docs/vault'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
  } catch (e) {
    if (e.status !== 1) throw e; // 1 = no match
  }
  return out.split('\n').filter(Boolean);
}

describe('Azure is gone (#1043)', () => {
  it('no Azure mention outside the allowlist', () => {
    expect(azureFiles().filter((f) => !ALLOWED.includes(f))).toEqual([]);
  });
});
