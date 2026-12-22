const config = require('../../jest.config.js');

describe('jest coverage config', () => {
  test('coverage collects from the plugin source and gates at the target', () => {
    const from = config.collectCoverageFrom;
    expect(from).toContain('packages/plugin-pm/scripts/**/*.js');
    expect(from.some((g) => !g.startsWith('!') && g.includes('autopm/.claude/scripts'))).toBe(false);
    expect(from).toContain('lib/**/*.js');
    expect(from).toContain('bin/**/*.js');
    const t = config.coverageThreshold.global;
    expect(t.statements).toBeGreaterThanOrEqual(60);
    expect(t.branches).toBeGreaterThanOrEqual(57);
    expect(t.functions).toBeGreaterThanOrEqual(65);
    expect(t.lines).toBeGreaterThanOrEqual(60);
  });
});
