/**
 * Dead-code gate (#1084): knip reports files nothing reaches. `knip.json` says
 * what is reached outside the module graph (plugin scripts, hooks, payload).
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

describe('knip (#1084)', () => {
  test('knip reports no unused files', () => {
    expect(exists('knip.json')).toBe(true);

    const run = spawnSync(path.join(ROOT, 'node_modules/.bin/knip'), ['--include', 'files', '--reporter', 'json'], {
      cwd: ROOT,
      encoding: 'utf8'
    });
    expect(run.error).toBeUndefined();
    // Exit 2 is a config error: show what knip said, not a JSON parse error.
    expect(run.stderr).toBe('');
    const unused = JSON.parse(run.stdout).issues.flatMap((issue) => issue.files.map((file) => file.name));
    expect(unused).toEqual([]);
    expect(run.status).toBe(0);
  }, 120000);

  test.each(['scripts/sync-docs.js', 'scripts/fix-command-instructions.js'])('%s is deleted', (file) => {
    expect(exists(file)).toBe(false);
    expect(read('scripts/validate-framework-paths.sh')).not.toContain(path.basename(file));
  });

  test('knip is exact-pinned and `npm run knip` checks unused files', () => {
    const { devDependencies, scripts } = JSON.parse(read('package.json'));
    expect(devDependencies.knip).toMatch(/^\d+\.\d+\.\d+$/);
    expect(scripts.knip).toBe('knip --include files');
  });

  test('the workflow runs `npm run knip` on pull requests and develop, and is hardened', () => {
    const source = read('.github/workflows/knip.yml');
    const workflow = yaml.load(source);
    expect(Object.keys(workflow.on).sort()).toEqual(['pull_request', 'push']);
    // No path or branch filter: a check that does not run cannot be required.
    expect(workflow.on.pull_request).toBeNull();
    expect(workflow.on.push).toEqual({ branches: ['develop'] });
    expect(workflow.permissions).toEqual({ contents: 'read' });

    const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
    expect(steps.map((s) => s.run).filter(Boolean)).toEqual(['npm ci --ignore-scripts --no-audit --no-fund', 'npm run knip']);
    const checkout = steps.find((s) => String(s.uses || '').startsWith('actions/checkout@'));
    expect(checkout.with['persist-credentials']).toBe(false);

    const uses = source.split('\n').filter((line) => /^\s*(-\s*)?uses:/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses:\s*\S+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
  });
});
