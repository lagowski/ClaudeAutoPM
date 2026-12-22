/**
 * Release SBOM (issue #1112, ADR 0007): every published release gets an SPDX SBOM.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'release-sbom.yml');
const read = () => fs.readFileSync(WORKFLOW, 'utf8');
const SBOM_ARGS = ['sbom', '--package-lock-only', '--omit', 'dev', '--sbom-format', 'spdx'];

describe('release-sbom workflow', () => {
  test('every published release gets an SPDX SBOM', () => {
    expect(fs.existsSync(WORKFLOW)).toBe(true);
    const wf = read();
    expect(wf).toMatch(/^on:\s*\n\s+release:\s*\n\s+types:\s*\[\s*published\s*\]/m);
    expect(wf).toMatch(/npm sbom\b[^\n]*--package-lock-only/);
    expect(wf).toMatch(/npm sbom\b[^\n]*--omit dev/);
    expect(wf).toMatch(/npm sbom\b[^\n]*--sbom-format spdx/);
    expect(wf).toMatch(/gh release upload\b[^\n]*--clobber/);
    expect(wf).toMatch(/claude-autopm-\S*\.spdx\.json/);
  });

  test('checks out the released tag, not a branch of the same name', () => {
    expect(read()).toMatch(/ref: refs\/tags\/\$\{\{ github\.event\.release\.tag_name \}\}/);
  });

  test('is born hardened', () => {
    const wf = read();
    // top-level read-only, write only on the job
    expect(wf).toMatch(/^permissions:\s*\n\s+contents: read\s*$/m);
    expect(wf.match(/contents: write/g)).toHaveLength(1);
    expect(wf.indexOf('contents: write')).toBeGreaterThan(wf.indexOf('jobs:'));
    // every uses: is pinned to a 40-hex SHA with a version comment
    const uses = wf.split('\n').filter((l) => /^\s*-?\s*uses:/.test(l));
    expect(uses.length).toBeGreaterThan(0);
    for (const l of uses) expect(l).toMatch(/uses: \S+@[0-9a-f]{40}\s+#\s*v\d/);
    // the tag goes through env:, never ${{ }} inside run:
    expect(wf).toMatch(/TAG: \$\{\{ github\.event\.release\.tag_name \}\}/);
    const runLines = wf.split('\n').filter((l) => /^\s*(-\s*)?run:/.test(l) || /^\s+(npm|gh) /.test(l));
    expect(runLines.length).toBeGreaterThan(0);
    for (const l of runLines) expect(l).not.toMatch(/\$\{\{/);
  });

  test('npm sbom on this repo yields a valid SPDX-2.3 document with packages', () => {
    const out = execFileSync('npm', SBOM_ARGS, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const doc = JSON.parse(out);
    expect(doc.spdxVersion).toBe('SPDX-2.3');
    expect(doc.packages.length).toBeGreaterThan(1);
  }, 120000);
});
