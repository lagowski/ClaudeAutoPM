// #869 part R4: test/jest-tests/pm-[i-p]* is retired (ported to test/unit/ported-r4/ or deleted).
const fs = require('fs');
const path = require('path');

describe('jest-tests R4 retirement', () => {
  it('no test/jest-tests/pm-[i-p]* file remains', () => {
    const dir = path.join(__dirname, '..', 'jest-tests');
    const left = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter(f => /^pm-[i-p]/.test(f))
      : [];
    expect(left).toEqual([]);
  });
});
