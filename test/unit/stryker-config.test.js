/**
 * StrykerJS mutation testing of lib/services (#1082): nightly, report only.
 * The config must keep pointing at real sources, and must not turn into a gate.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { globSync } = require('glob');
const yaml = require('js-yaml');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const json = (rel) => JSON.parse(read(rel));

describe('stryker config (#1082)', () => {
  test('stryker config mutates existing lib/services sources with the jest runner', () => {
    expect(fs.existsSync(path.join(ROOT, 'stryker.config.json'))).toBe(true);
    const config = json('stryker.config.json');

    expect(config.testRunner).toBe('jest');
    expect(config.incremental).toBe(true);
    expect(config.thresholds.break).toBeNull();

    expect(config.mutate.length).toBeGreaterThan(0);
    for (const pattern of config.mutate) {
      const files = globSync(pattern, { cwd: ROOT, posix: true });
      const sources = files.filter((f) => f.endsWith('.js') && !f.endsWith('.test.js'));
      expect({ pattern, matches: sources.length > 0 }).toEqual({ pattern, matches: true });
      expect(files.filter((f) => f.startsWith('test/'))).toEqual([]);
    }
  });

  test('the jest config for mutation runs drops coverage, extra reporters and the serial limit', () => {
    const { jest: jestOptions, coverageAnalysis } = json('stryker.config.json');
    expect(coverageAnalysis).toBe('perTest');
    expect(jestOptions).toMatchObject({ projectType: 'custom', configFile: 'jest.config.stryker.js' });

    const config = require(path.join(ROOT, jestOptions.configFile));
    for (const key of ['coverageThreshold', 'collectCoverageFrom', 'coverageReporters', 'reporters', 'maxWorkers']) {
      expect(config).not.toHaveProperty(key);
    }
    expect(config.testMatch.length).toBeGreaterThan(0);
  });

  test('stryker is exact-pinned and `npm run mutation` runs it', () => {
    const { devDependencies, scripts } = json('package.json');
    const core = devDependencies['@stryker-mutator/core'];
    expect(core).toMatch(/^\d+\.\d+\.\d+$/);
    expect(devDependencies['@stryker-mutator/jest-runner']).toBe(core);
    expect(scripts.mutation).toBe('stryker run');
  });

  test('git ignores the sandbox and the reports', () => {
    const lines = read('.gitignore').split('\n').map((l) => l.trim());
    expect(lines).toEqual(expect.arrayContaining(['.stryker-tmp/', 'reports/']));
  });

  test('the workflow runs nightly and by hand only, caches the incremental file and is hardened', () => {
    const source = read('.github/workflows/mutation.yml');
    const workflow = yaml.load(source);
    expect(Object.keys(workflow.on).sort()).toEqual(['schedule', 'workflow_dispatch']);
    // Nightly: a fixed minute and hour, every day.
    expect(workflow.on.schedule).toEqual([{ cron: expect.stringMatching(/^\d+ \d+ \* \* \*$/) }]);
    expect(workflow.permissions).toEqual({ contents: 'read' });

    const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
    const step = (action) => steps.find((s) => String(s.uses || '').startsWith(`${action}@`));
    expect(steps.map((s) => s.run)).toEqual(expect.arrayContaining(['npm ci', 'npm run mutation']));
    expect(step('actions/checkout').with['persist-credentials']).toBe(false);
    expect(step('actions/upload-artifact').with.path).toBe('reports/mutation/');

    // A key that changes on every run, or the cache is never saved again.
    const cache = step('actions/cache').with;
    expect(cache.path).toBe('reports/stryker-incremental.json');
    expect(cache.key).toContain('${{ github.run_id }}');
    expect(cache.key.startsWith(cache['restore-keys'].trim())).toBe(true);

    const uses = source.split('\n').filter((line) => /^\s*(-\s*)?uses:/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses:\s*\S+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
  });
});
