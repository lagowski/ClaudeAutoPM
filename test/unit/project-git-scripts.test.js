/**
 * The two git scripts that `autopm install` puts into every project (#1172):
 * scripts/safe-commit.js and scripts/setup-hooks.js.
 *
 * Every test runs a copy of the script as a child process in a throwaway git
 * repository. The copy sits outside this repo, as in a user's project, so it
 * cannot find this repo's node_modules. The git config is a temp file too.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPTS = path.join(ROOT, 'autopm', 'scripts');

const hooksPathOfThisRepo = () =>
  spawnSync('git', ['config', '--local', '--get-all', 'core.hooksPath'], { cwd: ROOT, encoding: 'utf8' }).stdout;

let tmp;
let repo;
let bin;
let env;

beforeEach(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'project-git-scripts-')));
  repo = path.join(tmp, 'repo');
  bin = path.join(tmp, 'bin');
  for (const dir of [repo, bin, path.join(tmp, 'scripts')]) fs.mkdirSync(dir);
  for (const name of ['safe-commit.js', 'setup-hooks.js']) {
    fs.copyFileSync(path.join(SCRIPTS, name), path.join(tmp, 'scripts', name));
  }

  const globalConfig = path.join(tmp, 'gitconfig');
  fs.writeFileSync(globalConfig, '[user]\n\tname = Test\n\temail = test@example.com\n[init]\n\tdefaultBranch = main\n');

  env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key];
  Object.assign(env, {
    GIT_CONFIG_GLOBAL: globalConfig,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CEILING_DIRECTORIES: tmp,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`
  });

  git('init', '-q');
  write('keep.txt', 'one\n');
  git('add', 'keep.txt');
  git('commit', '-q', '-m', 'first');
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

function git(...args) {
  const result = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

function write(name, text, mode) {
  const file = path.join(repo, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  if (mode) fs.chmodSync(file, mode);
}

/** A command of the test's own, found first in PATH. */
function stub(name, body) {
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

/** `input: ''` is a closed standard input. */
function run(script, args = [], { input = '', cwd = repo } = {}) {
  const result = spawnSync(process.execPath, [path.join(tmp, 'scripts', script), ...args], {
    cwd, env, input, encoding: 'utf8'
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

const safeCommit = (message, options) => run('safe-commit.js', [message], options);
const setupHooks = options => run('setup-hooks.js', [], options);

const commits = () => Number(git('rev-list', '--count', 'HEAD'));
const committedFiles = () =>
  git('show', '--format=', '--name-only', '-z', 'HEAD').split('\0').map(name => name.trim()).filter(Boolean).sort();
const committed = name => git('show', `HEAD:${name}`);

describe('safe-commit', () => {
  test('safe-commit commits the staged file', () => {
    write('a.py', 'x = 1\n');
    git('add', 'a.py');

    const { status, output } = safeCommit('feat: a');

    expect(output).toContain('All checks passed');
    expect(status).toBe(0);
    expect(commits()).toBe(2);
    expect(committedFiles()).toEqual(['a.py']);
  });

  test('an unstaged change stays unstaged and is not in the commit, after the answer "y"', () => {
    write('a.py', 'x = 1\n');
    git('add', 'a.py');
    write('keep.txt', 'two\n');

    const { status } = safeCommit('feat: a', { input: 'y\n' });

    expect(status).toBe(0);
    expect(committedFiles()).toEqual(['a.py']);
    expect(git('diff', '--name-only').trim()).toBe('keep.txt');
    expect(fs.readFileSync(path.join(repo, 'keep.txt'), 'utf8')).toBe('two\n');
  });

  test('closed input at the question about unstaged changes makes no commit, exit 1', () => {
    write('a.py', 'x = 1\n');
    git('add', 'a.py');
    write('keep.txt', 'two\n');

    expect(safeCommit('feat: a').status).toBe(1);
    expect(commits()).toBe(1);
  });

  test('of a file staged in part, only the staged part is committed', () => {
    write('keep.txt', 'staged\n');
    git('add', 'keep.txt');
    write('keep.txt', 'staged\nnot staged\n');

    expect(safeCommit('feat: a', { input: 'y\n' }).status).toBe(0);
    expect(committed('keep.txt')).toBe('staged\n');
  });

  test('a message with backticks, $HOME and double quotes is saved unchanged', () => {
    const message = 'use `pwd` and "$HOME" in "quotes" $(pwd) \\ \'x\'';
    write('a.py', 'x = 1\n');
    git('add', 'a.py');

    expect(safeCommit(message).status).toBe(0);
    expect(git('log', '-1', '--format=%B').trimEnd()).toBe(message);
  });

  describe('with a formatter', () => {
    beforeEach(() => {
      write('package.json', JSON.stringify({ devDependencies: { prettier: '3' } }));
      write('i.js', 'old\n');
      git('add', '.');
      git('commit', '-q', '-m', 'second');
      // "Formats" every .js file of the project
      stub('npx', 'for f in *.js; do echo formatted >> "$f"; done');
    });

    test('what it changes in a staged file is committed, in any other file it is not', () => {
      write('ż ó.js', 'a\n');
      write('part.js', 'staged\n');
      git('add', '.');
      write('part.js', 'staged\nnot staged\n');

      expect(safeCommit('feat: a', { input: 'y\n' }).status).toBe(0);
      expect(committedFiles()).toEqual(['part.js', 'ż ó.js']);
      expect(committed('ż ó.js')).toBe('a\nformatted\n');
      expect(committed('part.js')).toBe('staged\n');
    });

    test('a staged file name is not read as a pattern', () => {
      write('[id].js', 'a\n');
      git('add', '.');

      expect(safeCommit('feat: a').status).toBe(0);
      expect(committedFiles()).toEqual(['[id].js']);
      expect(committed('[id].js')).toBe('a\nformatted\n');
    });

    test('a staged deletion and a run from a subfolder work', () => {
      write('sub/b.txt', 'b\n');
      git('add', '.');
      git('rm', '-q', 'keep.txt');

      expect(safeCommit('feat: a', { cwd: path.join(repo, 'sub') }).status).toBe(0);
      expect(committedFiles()).toEqual(['keep.txt', 'sub/b.txt']);
    });

    test('with nothing staged it does not run', () => {
      write('i.js', 'changed\n');

      expect(safeCommit('feat: a', { input: 'y\n' }).status).toBe(1);
      expect(fs.readFileSync(path.join(repo, 'i.js'), 'utf8')).toBe('changed\n');
    });
  });

  describe('two staged files with a secret', () => {
    beforeEach(() => {
      write('a.py', 'password = "abc"\n');
      write('b.py', 'password = "abc"\n');
      git('add', '.');
    });

    test.each([['the answer "n"', 'n\n'], ['closed input', '']])('are both named; %s makes no commit', (_, input) => {
      const { status, output } = safeCommit('feat: a', { input });

      expect(output).toMatch(/Passwords.*a\.py/);
      expect(output).toMatch(/Passwords.*b\.py/);
      expect(output).not.toContain('All checks passed');
      expect(status).toBe(1);
      expect(commits()).toBe(1);
    });

    test('the answer "y" commits them', () => {
      const { status, output } = safeCommit('feat: a', { input: 'y\n' });

      expect(output).not.toContain('All checks passed');
      expect(status).toBe(0);
      expect(committedFiles()).toEqual(['a.py', 'b.py']);
    });

    test('are found in what is staged, also when the working copy is clean of it', () => {
      write('a.py', 'x = 1\n');

      const { status, output } = safeCommit('feat: a', { input: 'y\nn\n' });

      expect(output).toMatch(/Passwords.*a\.py/);
      expect(output).toMatch(/Passwords.*b\.py/);
      expect(status).toBe(1);
      expect(commits()).toBe(1);
    });
  });

  describe('npm test', () => {
    beforeEach(() => {
      write('package.json', JSON.stringify({ scripts: { test: 'x' } }));
      git('add', '.');
    });

    test('a failing run stops the commit, exit 1', () => {
      stub('npm', 'exit 1');

      const { status, output } = safeCommit('feat: a');

      expect(output).toContain('✗ JavaScript tests');
      expect(status).toBe(1);
      expect(commits()).toBe(1);
    });

    test('a passing run with more than 1 MB of output does not stop it', () => {
      stub('npm', 'head -c 3000000 /dev/zero');

      expect(safeCommit('feat: a').status).toBe(0);
      expect(commits()).toBe(2);
    });
  });

  test('nothing staged: it says so, exit 1', () => {
    write('keep.txt', 'two\n');

    const { status, output } = safeCommit('feat: a', { input: 'y\n' });

    expect(output).toContain('Nothing staged');
    expect(status).toBe(1);
    expect(commits()).toBe(1);
  });

  test('a folder without git: it says so, exit 1', () => {
    const { status, output } = safeCommit('feat: a', { cwd: bin });

    expect(output).toMatch(/not (in )?a git repository/i);
    expect(status).toBe(1);
  });

  test('a commit that git refuses is not a success, exit 1', () => {
    write('.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n', 0o755);
    write('a.py', 'x = 1\n');
    git('add', 'a.py');

    const { status, output } = safeCommit('feat: a');

    expect(output).not.toContain('Commit successful');
    expect(status).toBe(1);
    expect(commits()).toBe(1);
  });
});

describe('setup-hooks', () => {
  const HOOK = '#!/bin/sh\necho ran >> hook.log\n';
  const localConfig = () => fs.readFileSync(path.join(repo, '.git', 'config'), 'utf8');
  const hookRuns = (cwd = repo) => {
    const log = path.join(cwd, 'hook.log');
    fs.rmSync(log, { force: true });
    const result = spawnSync('git', ['commit', '--allow-empty', '-m', 'x'], { cwd, env, encoding: 'utf8' });
    expect(result.status).toBe(0);
    return fs.existsSync(log);
  };

  /** Runs the script; the git config must be the same afterwards. */
  function refused(options) {
    const before = localConfig();
    const result = setupHooks(options);
    expect(localConfig()).toBe(before);
    expect(result.status).toBe(1);
    expect(result.output).not.toContain('configured successfully');
    return result.output;
  }

  test('without .githooks there is nothing to set up', () => {
    expect(refused()).toContain('Nothing to set up');
  });

  test('without .githooks an active .git/hooks/pre-commit still runs', () => {
    write('.git/hooks/pre-commit', HOOK, 0o755);
    refused();
    expect(hookRuns()).toBe(true);
  });

  test('a .githooks folder that holds no hook is nothing to set up', () => {
    write('.githooks/README.md', 'text\n', 0o755);
    write('.githooks/pre-commit.sample', HOOK, 0o755);
    expect(refused()).toContain('Nothing to set up');
  });

  test('a hook that is not executable is named, git would not run it', () => {
    write('.githooks/pre-commit', HOOK, 0o644);
    expect(refused()).toMatch(/not executable.*pre-commit/);
  });

  test('an active .git/hooks/pre-commit is named and still runs', () => {
    write('.githooks/commit-msg', '#!/bin/sh\n', 0o755);
    write('.git/hooks/pre-commit', HOOK, 0o755);
    expect(refused()).toMatch(/\.git\/hooks.*pre-commit/);
    expect(hookRuns()).toBe(true);
  });

  test('core.hooksPath=.husky is named and its hook still runs', () => {
    write('.githooks/commit-msg', '#!/bin/sh\n', 0o755);
    write('.husky/pre-commit', HOOK, 0o755);
    git('config', 'core.hooksPath', '.husky');
    expect(refused()).toContain('.husky');
    expect(hookRuns()).toBe(true);
  });

  test('a core.hooksPath from the global config is not replaced', () => {
    write('.githooks/pre-commit', HOOK, 0o755);
    git('config', '--global', 'core.hooksPath', path.join(tmp, 'my-hooks'));
    expect(refused()).toContain('my-hooks');
  });

  test('core.hooksPath=.githooks without the folder: it says that no hook runs', () => {
    git('config', 'core.hooksPath', '.githooks');
    expect(refused()).toContain('git config --unset core.hooksPath');
  });

  test('with .githooks/pre-commit it is configured, the hook runs, and a second run agrees', () => {
    write('.githooks/pre-commit', HOOK, 0o755);
    write('.githooks/README.md', 'text\n');

    for (let i = 0; i < 2; i++) {
      const { status, output } = setupHooks();
      expect(output).toContain('• pre-commit');
      expect(output).not.toContain('README');
      expect(status).toBe(0);
      expect(git('config', '--get-all', 'core.hooksPath').trim()).toBe('.githooks');
    }
    expect(hookRuns()).toBe(true);
  });

  test('it works in a worktree, where .git is a file', () => {
    write('.githooks/pre-commit', HOOK, 0o755);
    git('add', '.');
    git('commit', '-q', '-m', 'hooks');
    const worktree = path.join(tmp, 'worktree');
    git('worktree', 'add', '-q', worktree);

    write('.git/hooks/pre-commit', HOOK, 0o755);
    expect(refused({ cwd: worktree })).toContain('pre-commit');

    fs.rmSync(path.join(repo, '.git', 'hooks', 'pre-commit'));
    expect(setupHooks({ cwd: worktree }).status).toBe(0);
    expect(hookRuns(worktree)).toBe(true);
  });

  test('a folder without git: it says so, exit 1', () => {
    const { status, output } = setupHooks({ cwd: bin });
    expect(output).toMatch(/not (in )?a git repository/i);
    expect(status).toBe(1);
  });
});

describe('this repository', () => {
  const before = hooksPathOfThisRepo();

  test('its git config is not touched', () => {
    run('setup-hooks.js');
    expect(env.GIT_CONFIG_GLOBAL.startsWith(tmp)).toBe(true);
    expect(hooksPathOfThisRepo()).toBe(before);
  });
});
