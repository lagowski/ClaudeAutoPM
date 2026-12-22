/**
 * Production dependency advisories (#1077).
 *
 * The lockfile must not fall back below the first fixed version of the
 * advisories found there, and CI must keep auditing it: these floors only
 * cover known findings, `npm audit` covers the next ones.
 */

'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');

// First fixed version per package.
const FLOORS = {
  'proxy-addr': '2.0.8',
  'body-parser': '2.4.0',
  undici: '7.30.1',
  hono: '4.13.16'
};

// The whole line, so a commented-out or `|| true` command does not count.
const AUDIT_STEP = /^\s*(- )?run: npm audit --omit=dev --audit-level=high\s*$/m;

function isBelow(version, floor) {
  return version.localeCompare(floor, 'en', { numeric: true }) < 0;
}

test('production lockfile has no known high or critical versions', () => {
  const { packages } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf-8'));
  const offenders = [];

  for (const [name, floor] of Object.entries(FLOORS)) {
    const installed = Object.entries(packages)
      .filter(([key]) => key.endsWith(`node_modules/${name}`));
    // No match would make the floor check vacuous.
    assert.ok(installed.length > 0, `${name} is not in package-lock.json`);
    for (const [key, { version }] of installed) {
      if (isBelow(version, floor)) offenders.push(`${key}@${version} < ${floor}`);
    }
  }

  const workflow = path.join(ROOT, '.github', 'workflows', 'audit.yml');
  if (!fs.existsSync(workflow) || !AUDIT_STEP.test(fs.readFileSync(workflow, 'utf-8'))) {
    offenders.push('.github/workflows/audit.yml does not run npm audit --omit=dev --audit-level=high');
  }

  assert.deepStrictEqual(offenders, []);
});
