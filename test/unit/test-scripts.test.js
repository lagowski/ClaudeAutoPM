// package.json keeps exactly 7 test scripts and the clean/c8 runners are gone (#1019, part of #869).
// The issue named an 8th, test:install; it was red on develop and its files are
// outside the issue's Scope, so it was dropped (review of PR #1127).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const { scripts } = require(path.join(root, 'package.json'));

const EXPECTED = ['test', 'test:quick', 'test:coverage', 'test:watch',
  'test:security', 'test:regression', 'test:cli'];

describe('npm test scripts (#1019)', () => {
  it('has exactly the 7 test scripts', () => {
    expect(Object.keys(scripts).filter((k) => k === 'test' || k.startsWith('test:')).sort())
      .toEqual([...EXPECTED].sort());
  });

  it('jest.config.clean.js is gone and nothing references it', () => {
    expect(fs.existsSync(path.join(root, 'jest.config.clean.js'))).toBe(false);
    expect(Object.values(scripts).filter((c) => c.includes('jest.config.clean'))).toEqual([]);
  });

  it('no c8 wrapper remains', () => {
    expect(Object.values(scripts).filter((c) => /\bc8\b/.test(c))).toEqual([]);
  });

  it('jest configs no longer mention test/jest-tests', () => {
    for (const f of ['jest.config.js', 'jest.config.quick.js']) {
      expect(fs.readFileSync(path.join(root, f), 'utf8')).not.toMatch(/jest-tests/);
    }
  });

  it('the dead test runners are gone (#869)', () => {
    for (const f of ['test/run-all-tests.js', 'test/installation/integration.test.js']) {
      expect({ file: f, exists: fs.existsSync(path.join(root, f)) }).toEqual({ file: f, exists: false });
    }
  });

  it('quick-install.test.js requires only scripts that package.json has (#1139)', () => {
    const source = fs.readFileSync(path.join(root, 'test/installation/quick-install.test.js'), 'utf8');
    const list = source.match(/const requiredScripts = \[([^\]]*)\]/);
    expect(list).not.toBeNull();
    const required = [...list[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(required).not.toEqual([]);
    expect(required.filter((name) => !scripts[name])).toEqual([]);
  });
});
