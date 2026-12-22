// #869 part R2 (#1014): test/jest-tests/[d-m]* were retired or ported
// into test/unit/ported-r2/. None of them may come back.
const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, '../jest-tests');

test('no test/jest-tests/[d-m]* file remains', () => {
  const left = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter(f => /^[d-m]/.test(f))
    : [];
  expect(left).toEqual([]);
});
