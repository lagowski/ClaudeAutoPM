#!/usr/bin/env node
/**
 * Type-check ratchet (#1081): runs `tsc -p jsconfig.json` and fails when the
 * number of errors is above scripts/ci/typecheck-baseline.json. The baseline
 * only goes down.
 */
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const BASELINE = 'scripts/ci/typecheck-baseline.json';

// `file(line,col): error TSxxxx:`, or `error TSxxxx:` for errors tied to no file.
const ERROR_RE = /^(?:(\S.*?)\(\d+,\d+\): )?error TS\d+:/;

function judge({ status, output }, baseline) {
  const errors = output.split('\n').map((line) => ERROR_RE.exec(line)).filter(Boolean);
  const count = errors.length;

  // A broken config or a crash reports few errors, which must not look like progress.
  const configError = errors.some(([, file]) => !file || file === 'jsconfig.json');
  if (configError || status === null || (status === 0) !== (count === 0)) {
    return { ok: false, message: `tsc did not complete the type check (exit ${status}):\n${output}` };
  }
  if (count > baseline) {
    return {
      ok: false,
      message: `${output}\n${count} type errors, above the baseline of ${baseline} (${BASELINE}). ` +
        'Fix the new errors; the baseline only goes down.'
    };
  }
  if (count < baseline) {
    return {
      ok: true,
      message: `${count} type errors, below the baseline of ${baseline}. Lower ${BASELINE} to ${count} in this PR.`
    };
  }
  return { ok: true, message: `${count} type errors (baseline ${baseline}).` };
}

function main() {
  const tsc = path.join(path.dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');
  const run = spawnSync(process.execPath, [tsc, '-p', 'jsconfig.json', '--pretty', 'false'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
  });
  const output = `${run.stdout || ''}${run.stderr || ''}${run.error ? run.error.message : ''}`;
  const { ok, message } = judge({ status: run.status, output }, require('./typecheck-baseline.json').errors);
  (ok ? console.log : console.error)(message);
  return ok ? 0 : 1;
}

module.exports = { judge };

if (require.main === module) process.exitCode = main();
