// #1013 (part R1 of #869): test/jest-tests/[a-c]*-jest.test.js are retired.
// Anything still covering live code was ported to test/unit/ported-r1/.
// require.resolve throws MODULE_NOT_FOUND once a file is gone.
const RETIRED = [
  'autopm-cli-jest.test.js',
  'azure-active-work-jest.test.js',
  'azure-epic-list-jest.test.js',
  'azure-epic-show-jest.test.js',
  'azure-epic-sync-jest.test.js',
  'azure-issue-close-jest.test.js',
  'azure-issue-edit-jest.test.js',
  'azure-issue-list-jest.test.js',
  'azure-issue-show-jest.test.js',
  'azure-issue-start-jest.test.js',
  'azure-lib-cache-jest.test.js',
  'azure-lib-client-jest.test.js',
  'azure-lib-formatter-jest.test.js',
  'config-jest.test.js'
];

describe('test/jest-tests part R1 retired (#1013)', () => {
  test.each(RETIRED)('%s no longer exists', (file) => {
    expect(() => require.resolve(`../jest-tests/${file}`)).toThrow();
  });
});
