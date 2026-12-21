// #869 part R3 (#1015): test/jest-tests/pm-[a-h]* were retired or ported
// into test/unit/ported-r3/. None of them may come back.
const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, '../jest-tests');

test('no test/jest-tests/pm-[a-h]* file remains', () => {
  const left = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter(f => /^pm-[a-h]/.test(f))
    : [];
  expect(left).toEqual([]);
});
