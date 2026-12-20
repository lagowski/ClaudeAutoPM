const fs = require('fs');
const path = require('path');

const FILES = [
  'test/e2e/critical-paths.test.js',
  'test/installation/fresh-install-behavior.test.js',
  'test/installation/install-scenarios.test.js',
  'test/installation/non-interactive.test.js',
  'test/installation/quick-install.test.js'
];

describe('installation/e2e suites have no skipped cases', () => {
  it.each(FILES)('%s has no skip', (file) => {
    const src = fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
    const hits = src
      .split('\n')
      .filter(l => /\b(it|test|describe)\.skip\(|\bx(it|describe)\(/.test(l));
    expect(hits).toEqual([]);
  });
});
