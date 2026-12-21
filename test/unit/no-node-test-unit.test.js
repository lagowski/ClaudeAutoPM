/**
 * Jest must be the only test runner (#869): the unit suites listed here must
 * not import `node:test`.
 */

'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FILES = [
  'azure-api-surface.test.js',
  'ci-install-flags.test.js',
  'dependabot-auto-merge-gate.test.js',
  'dependency-usage.test.js',
  'plugin-peer-versions.test.js',
  'sync-plugin-scripts.test.js'
];

describe('unit suites use jest only', () => {
  test.each(FILES)('%s does not import node:test', (file) => {
    const src = fs.readFileSync(path.join(__dirname, file), 'utf8');
    expect(src).not.toMatch(/node:test/);
  });
});
