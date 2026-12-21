const fs = require('fs');
const path = require('path');

// #869 part R5 (#1017): these files of test/jest-tests were ported to
// test/unit/ported-r5/ or deleted as stale. None may come back.
const RETIRED = [
  'pm-release', 'pm-review-fix', 'pm-search', 'pm-session-health', 'pm-standup',
  'pm-status', 'pm-validate', 'pm-wrap-session', 'post-install-check',
  'pr-validation', 'prd-status', 'provider-abstraction', 'providers-router',
  'quality-gate', 'self-maintenance', 'setup-context7', 'start-parallel-streams',
  'test-and-log', 'toggle-features'
].map(n => `${n}-jest.test.js`);

describe('test/jest-tests retirement, part R5', () => {
  const dir = path.resolve(__dirname, '../jest-tests');

  it.each(RETIRED)('%s no longer exists', (file) => {
    expect(fs.existsSync(path.join(dir, file))).toBe(false);
  });
});
