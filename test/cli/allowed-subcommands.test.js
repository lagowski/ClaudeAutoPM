/**
 * #997: the autopm CLI keeps only the subcommands that act outside Claude Code.
 * Every other subcommand was retired in v5.0.0: it prints its /pm:* (or plugin)
 * replacement and exits non-zero for one transition release.
 */
const path = require('path');
const { spawnSync } = require('child_process');

const BIN = path.join(__dirname, '../../bin/autopm.js');

function run(args) {
  const r = spawnSync('node', [BIN, ...args], { encoding: 'utf8', timeout: 15000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const ALLOWED = ['config', 'doctor', 'install', 'update', 'validate'];
const RETIRED = ['agent', 'context', 'epic', 'issue', 'mcp', 'obsidian', 'plugin', 'pm', 'prd', 'task', 'team'];

describe('#997 allowed top-level subcommands', () => {
  test('--help lists exactly install, update, doctor/validate and config', () => {
    const { code, out } = run(['--help']);
    expect(code).toBe(0);
    const listed = [...out.matchAll(/^\s+autopm(?:\.js)? (\S+)/gm)].map((m) => m[1]);
    const commands = [...new Set(listed)].filter((c) => !c.startsWith('-')).sort();
    // doctor is an alias of validate: it may or may not be printed as its own row.
    expect(commands.filter((c) => c !== 'doctor')).toEqual(ALLOWED.filter((c) => c !== 'doctor'));
    expect(out).toMatch(/--version/);
  });

  test.each(['doctor', 'validate'])('`autopm %s --help` is accepted', (cmd) => {
    expect(run([cmd, '--help']).code).toBe(0);
  });

  test('--version prints the package version', () => {
    const { code, out } = run(['--version']);
    expect(code).toBe(0);
    expect(out.trim()).toBe(require('../../package.json').version);
  });
});

describe('#997 retired subcommands point to their replacement', () => {
  test.each(RETIRED)('`autopm %s` prints a one-line pointer and exits non-zero', (cmd) => {
    const { code, out } = run([cmd, 'list', '--some-flag']);
    expect(code).not.toBe(0);
    const line = out.split('\n').find((l) => l.includes(`autopm ${cmd}`)) || '';
    expect(line).toMatch(/removed in v5\.0\.0/);
    expect(line).toMatch(/\/[a-z]+(:[a-z-]+)?/);
  });
});
