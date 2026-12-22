/**
 * #1024: CI must fail on a new lint warning, so lint:js runs with --max-warnings 0.
 */
const pkg = require('../../package.json');

describe('lint:js strictness', () => {
  it('runs eslint with --max-warnings 0', () => {
    expect(pkg.scripts['lint:js']).toMatch(/--max-warnings 0(\s|$)/);
  });
});
