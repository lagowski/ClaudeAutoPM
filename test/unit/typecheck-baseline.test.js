/**
 * Type-check ratchet for lib/ (#1081): `tsc` over lib/**\/*.js with checkJs.
 * The error count may not exceed scripts/ci/typecheck-baseline.json, and the
 * baseline only goes down.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const json = (rel) => JSON.parse(read(rel));

/** Errors measured on develop when the ratchet was introduced. */
const INITIAL_ERRORS = 112;

describe('typecheck ratchet (#1081)', () => {
  test('typecheck error count does not exceed the baseline', () => {
    const config = json('jsconfig.json');
    expect(config.compilerOptions).toMatchObject({ checkJs: true, noEmit: true, strict: false });
    expect(config.include).toEqual(['lib/**/*.js']);

    const run = spawnSync(process.execPath, ['scripts/ci/typecheck-ratchet.js'], { cwd: ROOT, encoding: 'utf8' });
    expect(`${run.status}\n${run.stderr}`).toBe('0\n');
    expect(run.stdout).toMatch(/\d+ type errors/);

    const { errors } = json('scripts/ci/typecheck-baseline.json');
    expect(Number.isInteger(errors)).toBe(true);
    expect(errors).toBeLessThanOrEqual(INITIAL_ERRORS);
  }, 120000);

  test('typescript and @types/node are exact-pinned and `npm run typecheck` runs the ratchet', () => {
    const pkg = json('package.json');
    for (const name of ['typescript', '@types/node']) {
      expect(pkg.devDependencies[name]).toMatch(/^\d+\.\d+\.\d+$/);
    }
    expect(pkg.scripts.typecheck).toBe('node scripts/ci/typecheck-ratchet.js');
  });

  describe('verdict', () => {
    // Required inside the tests so a missing script fails them one by one.
    const ratchet = () => require('../../scripts/ci/typecheck-ratchet');
    const errorLine = "lib/a.js(1,1): error TS2339: Property 'x' does not exist on type 'Y'.";
    const output = (n) => Array(n).fill(errorLine).join('\n');
    const judge = (n, baseline, status = n ? 2 : 0) =>
      ratchet().judge({ status, output: output(n) }, baseline);

    test('passes at the baseline and prints the count', () => {
      expect(judge(3, 3)).toEqual({ ok: true, message: '3 type errors (baseline 3).' });
    });

    test('fails above the baseline, printing the count and the errors', () => {
      const { ok, message } = judge(4, 3);
      expect(ok).toBe(false);
      expect(message).toContain('4 type errors, above the baseline of 3');
      expect(message).toContain(errorLine);
    });

    test('below the baseline it passes and asks to lower the baseline in the same PR', () => {
      const { ok, message } = judge(2, 3);
      expect(ok).toBe(true);
      expect(message).toContain('2 type errors, below the baseline of 3');
      expect(message).toMatch(/lower .*typecheck-baseline\.json to 2 in this PR/i);
    });

    test('counts an error once, not its indented continuation lines', () => {
      const result = { status: 2, output: `${errorLine}\n  Type 'error TS' is not assignable.\n` };
      expect(ratchet().judge(result, 1).ok).toBe(true);
    });

    // A broken config or a crashed compiler reports few or no errors; that is not progress.
    test.each([
      ['a config error', { status: 2, output: "error TS18003: No inputs were found in config file 'jsconfig.json'." }],
      ['a config error inside jsconfig.json', { status: 2, output: "jsconfig.json(3,5): error TS5023: Unknown compiler option 'x'." }],
      ['a crash without errors', { status: 1, output: 'panic: runtime error' }],
      ['a killed compiler', { status: null, output: '' }]
    ])('fails on %s', (_name, result) => {
      const { ok, message } = ratchet().judge(result, 3);
      expect(ok).toBe(false);
      expect(message).toContain('tsc did not complete the type check');
    });
  });

  test('the workflow runs `npm run typecheck` on pull_request and push to develop, hardened', () => {
    const source = read('.github/workflows/typecheck.yml');
    const workflow = yaml.load(source);
    expect(Object.keys(workflow.on).sort()).toEqual(['pull_request', 'push']);
    expect(workflow.on.push.branches).toEqual(['develop']);
    expect(workflow.permissions).toEqual({ contents: 'read' });

    const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);
    expect(steps.map((s) => s.run)).toEqual(expect.arrayContaining(['npm ci', 'npm run typecheck']));

    const uses = source.split('\n').filter((line) => /^\s*(-\s*)?uses:/.test(line));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses:\s*\S+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
  });
});
