/**
 * #1148: /pm:status, /pm:standup, /pm:blocked and /pm:in-progress must give the
 * same answer about the same task files. Each script runs as a child process in
 * a temporary project, as the slash commands run them.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PM = path.resolve(__dirname, '../../packages/plugin-pm/scripts/pm');

let proj;
beforeEach(() => {
  proj = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-1148-'));
});
afterEach(() => fs.rmSync(proj, { recursive: true, force: true }));

function write(file, content) {
  const full = path.join(proj, '.claude/epics', file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function task(file, fields) {
  const front = Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n');
  write(file, `---\n${front}\n---\n`);
}

const run = script => execFileSync(process.execPath, [path.join(PM, `${script}.js`)], { cwd: proj, encoding: 'utf8' });

/** The data rows of a markdown table that follows `heading`. */
function rows(output, heading) {
  const lines = output.slice(output.indexOf(heading)).split('\n').slice(1);
  const start = lines.findIndex(l => l.startsWith('|'));
  if (start < 0) return [];
  const table = lines.slice(start);
  return table.slice(2, table.findIndex(l => !l.startsWith('|')));
}

/** What each of the three reports says is blocked. */
function reports() {
  const status = run('status');
  const standup = run('standup').split('### Blocked')[1];
  const blocked = run('blocked');
  return {
    status,
    standup,
    blocked,
    count: Number(status.match(/^\| Tasks \|.*\| (\d+) \|$/m)[1]),
    standupRows: standup.includes('No blocked items.') ? [] : rows(standup, ''),
    blockedRows: blocked.includes('No blocked tasks found') ? [] : rows(blocked, '## Blocked Items')
  };
}

describe('pm reports agree about blocked tasks (#1148)', () => {
  test('status, standup and blocked agree when the dependency is closed', () => {
    task('demo/001.md', { name: 'First', status: 'closed' });
    task('demo/002.md', { name: 'Second', status: 'open', depends_on: '[001]' });

    const r = reports();
    expect(r.status).toContain('| Tasks | 2 | 1 | 0 | 1 | 0 |');
    expect(r.standup).toContain('No blocked items.');
    expect(r.blocked).toContain('No blocked tasks found');
  });

  test.each(['completed', 'done', 'Closed', 'DONE'])('a dependency with status %s is finished', dep => {
    task('demo/001.md', { name: 'First', status: dep });
    task('demo/002.md', { name: 'Second', status: 'open', depends_on: '[001]' });

    const r = reports();
    expect([r.count, r.standupRows, r.blockedRows]).toEqual([0, [], []]);
  });

  test.each([
    ['in progress', { name: 'First', status: 'in-progress' }],
    ['missing', null]
  ])('a dependency that is %s blocks in all three', (_label, dep) => {
    if (dep) task('demo/001.md', dep);
    task('demo/002.md', { name: 'Second', status: 'open', depends_on: '[001]' });

    const r = reports();
    expect(r.count).toBe(1);
    expect(r.standupRows).toEqual(['| Second | Depends on [001] | - |']);
    expect(r.blockedRows).toEqual(['| 002 | Second | Waiting on #001 | \u2014 | demo |']);
  });

  test('a task with no status and an open dependency is blocked', () => {
    task('demo/001.md', { name: 'First', status: 'open' });
    write('demo/002.md', '---\nstatus:\nname: Second\ndepends_on: [001]\n---\n');

    const r = reports();
    expect(r.count).toBe(1);
    expect(r.standupRows).toHaveLength(1);
    expect(r.blockedRows).toHaveLength(1);
  });

  test('with two dependencies, one closed, only the other one is named', () => {
    task('demo/001.md', { name: 'First', status: 'closed' });
    task('demo/002.md', { name: 'Second', status: 'open' });
    task('demo/003.md', { name: 'Third', status: 'open', depends_on: '[001, 002]' });

    const r = reports();
    expect(r.count).toBe(1);
    expect(r.standupRows).toEqual(['| Third | Depends on [002] | - |']);
    expect(r.blockedRows).toEqual(['| 003 | Third | Waiting on #002 | \u2014 | demo |']);
  });

  test.each([
    ['no dependency', {}],
    ['only finished dependencies', { depends_on: '[001]' }]
  ])('a task marked blocked with %s is reported by all three', (_label, extra) => {
    task('demo/001.md', { name: 'First', status: 'closed' });
    task('demo/002.md', { name: 'Second', status: 'Blocked', ...extra });

    const r = reports();
    expect(r.count).toBe(1);
    expect(r.standupRows).toEqual(['| Second | Marked as blocked | - |']);
    expect(r.blockedRows).toEqual(['| 002 | Second | Marked as blocked | \u2014 | demo |']);
  });

  test('a split feature is three epics, and its task is found', () => {
    write('pay/meta.yaml', 'feature: pay\n');
    for (const epic of ['01-auth', '02-api', '03-ui']) {
      write(`pay/${epic}/epic.md`, `---\nname: ${epic}\nstatus: backlog\n---\n`);
    }
    task('pay/01-auth/001.md', { name: 'Login', status: 'open' });
    write('pay/01-auth/updates/001/progress.md', '---\ncompletion: 10%\n---\n');

    expect(run('status')).toContain('| Epics | 3 | 3 | 0 | 0 | 0 |');
    expect(run('status')).toContain('| Tasks | 1 | 1 | 0 | 0 | 0 |');
    expect(rows(run('in-progress'), '## In Progress')).toEqual(['| 001 | Login | task | pay/01-auth | \u2014 |']);
  });

  test('a blocked task in a split feature is reported by all three', () => {
    write('pay/01-auth/epic.md', '---\nname: auth\n---\n');
    task('pay/01-auth/001.md', { name: 'Login', status: 'blocked' });

    const r = reports();
    expect(r.count).toBe(1);
    expect(r.standupRows).toHaveLength(1);
    expect(r.blockedRows).toEqual(['| 001 | Login | Marked as blocked | \u2014 | pay/01-auth |']);
  });

  test('an analysis file is not a task', () => {
    task('demo/1201.md', { name: 'First', status: 'open' });
    task('demo/1202.md', { name: 'Second', status: 'open' });
    task('demo/1201-analysis.md', { name: 'Analysis', status: 'blocked' });

    expect(run('status')).toContain('| Tasks | 2 | 2 | 0 | 0 | 0 |');
    expect(run('standup')).not.toContain('Analysis');
    expect(run('blocked')).toContain('No blocked tasks found');
  });

  test('flat epics without dependencies give the same output as before', () => {
    write('alpha/epic.md', '---\nname: Alpha\nstatus: in-progress\nupdated: 2026-01-02T00:00:00Z\n---\n');
    task('alpha/001.md', { name: 'First', status: 'closed', updated: '2026-01-03T00:00:00Z' });
    task('alpha/002.md', { name: 'Second', status: 'in-progress', updated: '2026-01-04T00:00:00Z' });
    write('alpha/updates/002/progress.md', '---\ncompletion: 50%\nlast_sync: 2026-01-05T00:00:00Z\n---\n');
    // Top-level folders with no task of their own stay listed; archived epics stay out.
    fs.mkdirSync(path.join(proj, '.claude/epics/empty'));
    for (const archive of ['.archived', 'archived']) {
      write(`${archive}/old/epic.md`, '---\nname: Old\nstatus: in-progress\n---\n');
      task(`${archive}/old/001.md`, { name: 'Gone', status: 'blocked' });
    }

    const status = run('status');
    expect(status).toContain('| Epics | 4 | 3 | 1 | 0 | 0 |');
    expect(status).toContain('| Tasks | 2 | 0 | 1 | 1 | 0 |');
    expect(run('standup')).toContain([
      '### Completed (since last standup)',
      '| Item | Type | Completed |',
      '|------|------|-----------|',
      '| First | task | 2026-01-03 |',
      '',
      '### In Progress',
      '| Item | Type | Started | Assignee |',
      '|------|------|---------|----------|',
      '| Alpha | epic | 2026-01-02T00:00:00Z | @me |',
      '| Second | task | 2026-01-04 | @me |',
      '',
      '### Blocked',
      'No blocked items.'
    ].join('\n'));
    expect(run('blocked')).toContain('No blocked tasks found');
    expect(rows(run('in-progress'), '## In Progress')).toEqual([
      '| 002 | Second | task | alpha | 2026-01-05 |',
      '| \u2014 | Alpha | epic | \u2014 | 2026-01-02 |'
    ]);
  });

  test('a quoted dependency number names the task file', () => {
    task('demo/001.md', { name: 'First', status: 'done' });
    task('demo/002.md', { name: 'Second', status: 'open', depends_on: '["001"]' });

    expect(run('blocked')).toContain('No blocked tasks found');
  });

  // Asked in a child process, like the rest: the scripts never load into Jest.
  test('blocked.js still exports the function itself', () => {
    const code = `process.stdout.write(typeof require(${JSON.stringify(path.join(PM, 'blocked.js'))}))`;
    expect(execFileSync(process.execPath, ['-e', code], { cwd: proj, encoding: 'utf8' })).toBe('function');
  });
});
