// #869 part R6: test/jest-tests/{ai-providers,errors,parity,services,utils}/ is retired
// (ported to test/unit/ported-r6/ or deleted).
const fs = require('fs');
const path = require('path');

describe('jest-tests R6 retirement', () => {
  it.each(['ai-providers', 'errors', 'parity', 'services', 'utils'])(
    'no test/jest-tests/%s/ file remains',
    sub => {
      const dir = path.join(__dirname, '..', 'jest-tests', sub);
      const left = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      expect(left).toEqual([]);
    }
  );
});
