/**
 * pm pr-list hands its filters to gh as arguments, never through a shell: quotes, semicolons and $( ) in them are text.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', '..', 'packages', 'plugin-pm', 'scripts', 'pm', 'pr-list.js');
const FIELDS = 'number,title,state,author,createdAt,headRefName,isDraft,url';

describe('pm pr-list passes its filters to gh without a shell', () => {
  let dir;
  let work;
  let bin;
  let log;

  // The script runs in its own process, in an empty folder, with the stub gh first on its PATH.
  const run = (args, { prs = [], PATH = `${bin}${path.delimiter}${process.env.PATH}` } = {}) => {
    const result = spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: work, encoding: 'utf8',
      env: { ...process.env, HOME: dir, PATH, STUB_PRS: JSON.stringify(prs) }
    });
    if (result.error) throw result.error;
    return result;
  };

  const calls = () => (fs.existsSync(log)
    ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line))
    : []);
  const listCalls = () => calls().filter((a) => a[0] === 'pr' && a[1] === 'list');

  // The one `pr list` call of a run that has to succeed.
  const listCall = (args) => {
    const result = run(args);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(listCalls()).toHaveLength(1);
    return listCalls()[0];
  };

  const expectLiteral = (flag, value) => {
    const result = run([flag, value]);
    expect(fs.readdirSync(work)).toEqual([]);
    expect(listCalls()).toHaveLength(1);
    const [call] = listCalls();
    expect(call).toContain(flag);
    expect(call[call.indexOf(flag) + 1]).toBe(value);
    expect(result.status).toBe(0);
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-pr-list-'));
    work = path.join(dir, 'work');
    bin = path.join(dir, 'bin');
    log = path.join(dir, 'gh.log');
    fs.mkdirSync(work);
    fs.mkdirSync(bin);
    // a stub gh: it records its arguments and prints the PRs of the test
    fs.writeFileSync(path.join(bin, 'gh'), `#!${process.execPath}
const a = process.argv.slice(2);
require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
console.log(a[0] === 'pr' ? process.env.STUB_PRS : 'gh version 0.0.0');
`, { mode: 0o755 });
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a label with quotes and a command in it reaches gh as one argument and runs nothing', () => {
    expectLiteral('--label', 'bug"; touch pwned; echo "');
  });

  test('an author with a command in it reaches gh as one argument and runs nothing', () => {
    expectLiteral('--author', 'x; touch pwned');
  });

  test('an assignee with a command in it reaches gh as one argument and runs nothing', () => {
    expectLiteral('--assignee', '$(touch pwned)');
  });

  test('plain filters give the plain gh call', () => {
    expect(listCall(['--state', 'open', '--label', 'bug', '--limit', '5'])).toEqual(
      ['pr', 'list', '--json', FIELDS, '--state', 'open', '--limit', '5', '--label', 'bug']);
  });

  test('without options it asks for all states and 20 results', () => {
    expect(listCall([])).toEqual(['pr', 'list', '--json', FIELDS, '--state', 'all', '--limit', '20']);
  });

  test.each(['open', 'closed', 'merged', 'all'])('--state %s is passed on', (state) => {
    const call = listCall(['--state', state]);
    expect(call[call.indexOf('--state') + 1]).toBe(state);
  });

  test.each(['open; touch pwned', 'OPEN', 'draft', ''])('--state "%s" is refused in one line before gh runs', (state) => {
    const result = run(['--state', state]);
    expect(result.status).toBe(1);
    expect(fs.readdirSync(work)).toEqual([]);
    expect(calls()).toEqual([]);
    const lines = (result.stdout + result.stderr).trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('open, closed, merged, all');
  });

  test.each(['0', '-3', '2.5', '5abc', 'x; touch pwned', ''])('--limit "%s" falls back to 20', (limit) => {
    const call = listCall(['--limit', limit]);
    expect(call[call.indexOf('--limit') + 1]).toBe('20');
    expect(fs.readdirSync(work)).toEqual([]);
  });

  test('without gh on the PATH it says how to install it and exits 1', () => {
    const result = run([], { PATH: work });
    expect(result.status).toBe(1);
    expect(result.stderr).toBe('❌ GitHub CLI (gh) is not installed\n');
    expect(result.stdout).toContain('💡 Install it with: brew install gh\n💡 Or visit: https://cli.github.com/\n');
  });

  test('two PRs are printed in the same groups, with the same summary', () => {
    const createdAt = new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString();
    const pr = (number, title, state, login, headRefName, isDraft) => (
      { number, title, state, author: { login }, createdAt, headRefName, isDraft, url: `https://example.com/${number}` });
    const result = run([], {
      prs: [
        pr(12, 'Add a thing', 'OPEN', 'ada-example', 'feature/a-branch-name-longer-than-25', true),
        pr(7, 'Fix a thing', 'MERGED', 'bob-example', 'fix/thing', false)
      ]
    });
    expect(result.status).toBe(0);
    // eslint-disable-next-line no-control-regex
    expect(result.stdout.replace(/\x1b\[\d+m/g, '').split('\n')).toEqual([
      '',
      '📋 Pull Requests',
      '═'.repeat(50),
      '',
      'Open Pull Requests (1)',
      '─'.repeat(50),
      '#12    [DRAFT] Add a thing',
      '       @ada-example    | feature/a-branch-name-lon | 2 days ago',
      '',
      'Merged Pull Requests (1)',
      '─'.repeat(50),
      '#7     Fix a thing',
      '       @bob-example    | fix/thing                 | 2 days ago',
      '',
      '',
      '─'.repeat(50),
      'Total: 2 pull requests',
      '',
      '💡 Commands:',
      '  • View PR: gh pr view <number>',
      '  • Checkout PR: gh pr checkout <number>',
      '  • Review PR: gh pr review <number>',
      '  • Merge PR: gh pr merge <number>',
      ''
    ]);
  });
});
