/**
 * detectProvider() must compare the remote's host, not search the URL (#1110).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// Another suite (sync-batch-command) overwrites child_process.execSync and never restores it, and
// jest shares core modules inside a worker. Give the scripts a real git-backed execSync, whatever ran before.
jest.mock('child_process', () => {
  const real = jest.requireActual('child_process');
  return {
    ...real,
    execSync: (cmd, opts) => {
      if (!/^git remote get-url origin/.test(cmd)) throw new Error(`unexpected command: ${cmd}`);
      return real.execFileSync('git', ['remote', 'get-url', 'origin'], { ...opts, stdio: ['ignore', 'pipe', 'ignore'] });
    }
  };
});

const PM = path.resolve(__dirname, '../../packages/plugin-pm/scripts/pm');
const CLASSES = {
  IssueCloser: 'issue-close.js',
  IssueShower: 'issue-show.js',
  IssueStarter: 'issue-start.cjs',
  ProjectSync: 'sync.js'
};

function providerFor(file, remote) {
  const cwd = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'detect-provider-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    if (remote) execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: dir });
    process.chdir(dir);
    const Klass = require(path.join(PM, file));
    return new Klass().detectProvider();
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe.each(Object.entries(CLASSES))('%s detectProvider', (_name, file) => {
  it('a non-GitHub host with github.com in the path is local', () => {
    expect(providerFor(file, 'https://gitlab.com/acme/github.com-mirror.git')).toBe('local');
  });

  it.each([
    'https://github.com/o/r.git',
    'git@github.com:o/r.git',
    'ssh://git@ssh.github.com:443/o/r.git',
    'git@github.com-work:o/r.git'
  ])('%s stays github', remote => {
    expect(providerFor(file, remote)).toBe('github');
  });

  it('a repo with no origin is local', () => {
    expect(providerFor(file, null)).toBe('local');
  });
});
