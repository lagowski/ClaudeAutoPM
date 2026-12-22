/**
 * pm pr-create and pm release hand titles, bodies and commit subjects to git and gh as arguments, never through a
 * shell: backticks, $( ) and quotes in them are text.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPTS = path.join(__dirname, '..', '..', 'packages', 'plugin-pm', 'scripts', 'pm');
const TEXT = 'fix: `touch pwned` $(touch pwned) "quoted"';

describe('pm scripts pass text to git and gh without a shell', () => {
  let dir;
  let work;

  // The script runs in its own process, so that the stub gh is the only gh it can find first on its PATH.
  const call = (script, method, ...args) => execFileSync(process.execPath, ['-e', `
    const C = require(process.argv[1]);
    new C()[process.argv[2]](...JSON.parse(process.argv[3])).then((ok) => process.exit(ok ? 0 : 1));
  `, path.join(SCRIPTS, script), method, JSON.stringify(args)], {
    cwd: work, encoding: 'utf8', stdio: 'pipe',
    env: { ...process.env, PATH: `${path.join(dir, 'bin')}${path.delimiter}${process.env.PATH}` }
  });

  const git = (...args) => execFileSync('git', args, { cwd: work, encoding: 'utf8', stdio: 'pipe' }).trim();
  const calls = () => fs.readFileSync(path.join(dir, 'gh.log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-no-shell-'));
    work = path.join(dir, 'work');
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin);
    // a stub gh: it records its arguments and says the PR is merged
    fs.writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}
const a = process.argv.slice(2);
require('fs').appendFileSync(${JSON.stringify(path.join(dir, 'gh.log'))}, JSON.stringify(a) + '\\n');
if (a[0] === 'pr' && a[1] === 'create') console.log('https://github.com/o/r/pull/7');
if (a[0] === 'pr' && a[1] === 'view') console.log('MERGED');
`, { mode: 0o755 });
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', path.join(dir, 'remote.git')]);
    fs.mkdirSync(work);
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 'test@example.com');
    git('config', 'user.name', 'Test');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'tag.gpgsign', 'false');
    git('remote', 'add', 'origin', path.join(dir, 'remote.git'));
    fs.writeFileSync(path.join(work, 'package.json'), '{"name":"x","version":"1.0.0"}\n');
    fs.writeFileSync(path.join(work, 'CHANGELOG.md'), '# Changelog\n');
    git('add', '.');
    git('commit', '-q', '-m', 'chore: start');
    git('tag', 'v1.0.0');
    git('push', '-q', '-u', 'origin', 'main');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('pr-create passes a title and a body with backticks literally', () => {
    git('checkout', '-q', '-b', 'feature/x');
    call('pr-create.js', 'createPr', TEXT, { body: TEXT, label: TEXT, base: 'main' });
    expect(fs.existsSync(path.join(work, 'pwned'))).toBe(false);
    const create = calls().find((a) => a[0] === 'pr' && a[1] === 'create');
    for (const flag of ['--title', '--body', '--label']) {
      expect(create[create.indexOf(flag) + 1]).toBe(TEXT);
    }
  });

  test('release passes a commit subject with backticks literally', () => {
    fs.writeFileSync(path.join(work, 'a.txt'), 'a');
    git('add', '.');
    git('commit', '-q', '-m', TEXT);
    call('release.js', 'createRelease', 'patch', { yes: true });

    expect(fs.existsSync(path.join(work, 'pwned'))).toBe(false);
    const all = calls();
    const body = (sub, flag) => {
      const a = all.find((c) => c[0] === sub && c[1] === 'create');
      return a[a.indexOf(flag) + 1];
    };
    expect(body('pr', '--body')).toContain('`touch pwned` $(touch pwned) "quoted"');
    expect(body('release', '--notes')).toContain('`touch pwned` $(touch pwned) "quoted"');
    expect(git('tag', '-l', '--format=%(contents)', 'v1.0.1')).toContain('`touch pwned`');
  });
});
