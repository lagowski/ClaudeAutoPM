/**
 * plugin-dotnet `command_guard`: `HEAD` and `@` in a push mean "the branch I am on" (#1191).
 * The hook runs as Claude Code runs it: a child process with the event JSON on stdin, in a
 * throwaway git repo with its own HOME and git config. Nothing is pushed.
 */
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOOK = path.join(__dirname, '..', '..', 'packages', 'plugin-dotnet', 'hooks', 'command_guard.py');

describe('plugin-dotnet command_guard: git push of HEAD', () => {
  let base;
  let repo;
  let env;

  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { env, encoding: 'utf8' });

  const initRepo = branch => {
    fs.mkdirSync(repo);
    git('init', '-q', '-b', branch);
  };

  const decide = command => {
    const r = spawnSync('python3', [HOOK], {
      cwd: repo,
      env,
      encoding: 'utf8',
      timeout: 60000,
      input: JSON.stringify({
        session_id: 's1',
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        cwd: repo,
        tool_input: { command }
      })
    });
    expect(r.error).toBeUndefined();
    expect({ status: r.status, stderr: r.stderr }).toEqual({ status: 0, stderr: '' });
    return r.stdout.trim() ? JSON.parse(r.stdout) : null;
  };

  const expectDenied = (command, reason) => {
    expect(decide(command)).toEqual({
      hookSpecificOutput: expect.objectContaining({
        permissionDecision: 'deny',
        permissionDecisionReason: expect.stringContaining(reason)
      })
    });
  };

  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'dotnet-push-head-')));
    repo = path.join(base, 'repo');
    const home = path.join(base, 'home');
    const tmp = path.join(base, 'tmp');
    fs.mkdirSync(home);
    fs.mkdirSync(tmp);
    fs.writeFileSync(path.join(base, 'gitconfig'), '[user]\n\tname = t\n\temail = t@example.com\n');
    env = {
      PATH: process.env.PATH,
      HOME: home,
      TMPDIR: tmp,
      GIT_CONFIG_GLOBAL: path.join(base, 'gitconfig'),
      GIT_CONFIG_NOSYSTEM: '1',
      PYTHONDONTWRITEBYTECODE: '1'
    };
  });

  afterEach(() => {
    fs.rmSync(base, { recursive: true, force: true });
  });

  test('git push origin HEAD is denied on main', () => {
    initRepo('main');
    expectDenied('git push origin HEAD', 'push to main is not allowed; push a branch and open a PR');
  });

  test.each(['git push -u origin HEAD', 'git push origin @'])('%s is denied on main', command => {
    initRepo('main');
    expectDenied(command, 'push to main is not allowed; push a branch and open a PR');
  });

  test('git push origin HEAD is denied on master', () => {
    initRepo('master');
    expectDenied('git push origin HEAD', 'push to master is not allowed; push a branch and open a PR');
  });

  test.each(['git push origin HEAD', 'git push origin @'])('%s is allowed on feature/x', command => {
    initRepo('feature/x');
    expect(decide(command)).toBeNull();
  });

  test('git push origin HEAD is allowed on a detached HEAD', () => {
    initRepo('main');
    git('commit', '-q', '--allow-empty', '-m', 'init');
    git('checkout', '-q', '--detach');
    expect(decide('git push origin HEAD')).toBeNull();
  });

  test.each([
    ['git push origin HEAD:main', 'push to main is not allowed'],
    ['git push origin main', 'push to main is not allowed'],
    ['git push origin', 'bare git push from main is not allowed']
  ])('%s is still denied on main', (command, reason) => {
    initRepo('main');
    expectDenied(command, reason);
  });
});
