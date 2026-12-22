// package.json keeps exactly 8 test scripts and the clean/c8 runners are gone (#1019, part of #869).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const { scripts } = require(path.join(root, 'package.json'));

const EXPECTED = ['test', 'test:quick', 'test:coverage', 'test:watch',
  'test:security', 'test:regression', 'test:cli', 'test:install'];

describe('npm test scripts (#1019)', () => {
  it('has exactly the 8 test scripts', () => {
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
});
