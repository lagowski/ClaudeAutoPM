/**
 * engines.node must not promise a Node version that a production dependency rejects (#1094).
 * Example: inquirer 16 needs ^22.22.2 || ^24.15.0 || >=26, so ">=22.0.0" lies about 22.0-22.22.1.
 */
const path = require('path');
const pkg = require('../../package.json');

const ROOT = path.join(__dirname, '..', '..');

const parse = (v) => {
  const p = String(v).split('.').map((n) => Number(n) || 0);
  return [p[0] || 0, p[1] || 0, p[2] || 0];
};
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

// Lowest version a range admits: the smallest lower bound over its "||" alternatives.
// Handles ">=x", "^x", "~x", "x", "x.y" and whitespace like ">= 20".
const minOf = (range) =>
  range
    .split('||')
    .map((alt) => {
      const m = /^\s*(?:>=|\^|~|=)?\s*v?(\d+(?:\.\d+){0,2})/.exec(alt);
      if (!m) throw new Error(`unparsed engines.node alternative: "${alt}" in "${range}"`);
      return parse(m[1]);
    })
    .sort(cmp)[0];

describe('engines.node vs production dependencies', () => {
  it('parses ranges to their minimum', () => {
    expect(minOf('>=22.0.0')).toEqual([22, 0, 0]);
    expect(minOf('^22.22.2 || ^24.15.0 || >=26.0.0')).toEqual([22, 22, 2]);
    expect(minOf('20 || >=22')).toEqual([20, 0, 0]);
    expect(minOf('>= 14.6')).toEqual([14, 6, 0]);
  });

  it("engines.node is at least every production dependency's engines.node", () => {
    const rootMin = minOf(pkg.engines.node);
    const tooLow = Object.keys(pkg.dependencies || {})
      .map((dep) => {
        const manifest = require(path.join(ROOT, 'node_modules', dep, 'package.json'));
        const range = manifest.engines && manifest.engines.node;
        return range ? { dep, range, min: minOf(range) } : null;
      })
      .filter((d) => d && cmp(rootMin, d.min) < 0)
      .map((d) => `${d.dep} needs node ${d.range}`);
    expect({ engines: pkg.engines.node, tooLow }).toEqual({ engines: pkg.engines.node, tooLow: [] });
  });
});
