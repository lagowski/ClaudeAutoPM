const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '../..');
const SCOPE = [
  'scripts/migration/tdd-migrate.js',
  'test/cli/basic-commands.test.js',
  'test/e2e/critical-paths.test.js',
  'test/node-scripts/epicSync.test.js'
];

jest.mock('inquirer', () => ({}), { virtual: true });
// lib/utils/colors does not exist in the repo (the script cannot load outside this test); stub it.
jest.mock('../../lib/utils/colors', () => new Proxy({}, { get: () => (s) => s }), { virtual: true });

// Load a fresh copy so the script binds the (spied) child_process functions.
const load = () => {
  let mod;
  jest.isolateModules(() => { mod = require('../../scripts/migration/tdd-migrate.js'); });
  return mod;
};

describe('tdd-migrate runTestFile', () => {
  let cwd;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'tdd-migrate-'));
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('runTestFile does not pass the test path through a shell', async () => {
    const cp = require('child_process');
    const sh = jest.spyOn(cp, 'execSync').mockImplementation(() => '');
    const file = jest.spyOn(cp, 'execFileSync').mockImplementation(() => '');
    const spawn = jest.spyOn(cp, 'spawnSync').mockImplementation(() => ({ status: 0 }));

    const assistant = new (load())();
    assistant.projectRoot = cwd;
    const evil = ['x.test.js; touch PWNED', '$(touch PWNED2).test.js'];
    for (const p of evil) await assistant.runTestFile(p);

    // child_process is shared inside a Jest worker: ignore calls (e.g. `npm root -g`) from other suites.
    const mine = (c) => c.some(a => JSON.stringify(a).includes('PWNED'));
    expect(sh.mock.calls.filter(mine)).toEqual([]);
    const calls = [...file.mock.calls, ...spawn.mock.calls].filter(mine);
    expect(calls).toHaveLength(2);
    calls.forEach(([cmd, args, opts], i) => {
      expect(cmd).toMatch(/node/);
      expect(args.filter(a => a.includes('PWNED'))).toEqual([evil[i]]);
      expect(opts && opts.shell).toBeFalsy();
    });
  });

  it('really creates no PWNED file', async () => {
    const assistant = new (load())();
    assistant.projectRoot = cwd;
    await assistant.runTestFile('x.test.js; touch PWNED');
    await assistant.runTestFile('$(touch PWNED2).test.js');
    expect(fs.existsSync(path.join(cwd, 'PWNED'))).toBe(false);
    expect(fs.existsSync(path.join(cwd, 'PWNED2'))).toBe(false);
  });
});

describe('no shell strings in the CodeQL-flagged files', () => {
  // epicSync.test.js forwarded unmocked commands to the real execSync as `originalExecSync(cmd, ...)`.
  const re = /(?<![.\w])(?:originalExecSync\(|(?:execSync|exec)\(\s*(?:`|[^,)]*\+))/;
  it.each(SCOPE)('%s has no execSync/exec with a template or concatenation', (rel) => {
    const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
    const hits = lines.map((l, i) => [i + 1, l]).filter(([, l]) => re.test(l));
    expect(hits).toEqual([]);
  });
});
