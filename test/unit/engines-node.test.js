/**
 * engines.node must not promise support for Node versions our dependencies reject (#1006).
 * inquirer 16 requires Node ^22.22.2 || ^24.15.0 || >=26.
 */
const pkg = require('../../package.json');

const parse = (v) => v.split('.').map(Number);
const gte = (a, b) => {
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return true;
};

// Minimum Node 22 floor required by each inquirer major we may ship.
const INQUIRER_NODE_FLOOR = { 16: '22.22.2' };

describe('package.json engines.node', () => {
  const range = pkg.engines.node;
  const match = /^>=\s*(\d+\.\d+\.\d+)$/.exec(range);

  it('is a plain ">=x.y.z" range', () => {
    expect(match).not.toBeNull();
  });

  it('is at least 22.22.2 (inquirer 16 floor)', () => {
    expect(gte(parse(match[1]), parse('22.22.2'))).toBe(true);
  });

  it('covers the Node floor of the declared inquirer major', () => {
    const declared = pkg.dependencies.inquirer;
    const major = Number(/(\d+)/.exec(declared)[1]);
    const floors = Object.entries(INQUIRER_NODE_FLOOR)
      .filter(([m]) => major >= Number(m))
      .map(([, f]) => f);
    for (const floor of floors) {
      expect(gte(parse(match[1]), parse(floor))).toBe(true);
    }
  });
});
