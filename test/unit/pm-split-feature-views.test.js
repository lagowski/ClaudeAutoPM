/**
 * #1156: /pm:epic-list, /pm:epic-show, /pm:epic-status and /pm:search must see
 * the epics that /pm:epic-split makes, and count what /pm:status counts. Each
 * script runs as a child process in a temporary project, as the slash commands
 * run them.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const PM = path.resolve(__dirname, '../../packages/plugin-pm/scripts/pm');
const PLACEHOLDER = '[Will be updated when synced to GitHub]';
const ISSUE_URL = 'https://github.com/o/r/issues/7';

let proj;
beforeEach(() => {
  proj = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-1156-'));
});
afterEach(() => fs.rmSync(proj, { recursive: true, force: true }));

function write(file, content) {
  const full = path.join(proj, '.claude', file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function md(file, fields, body = '') {
  const front = Object.entries(fields).map(([k, v]) => `${k}: ${v}`).join('\n');
  write(`epics/${file}`, `---\n${front}\n---\n${body}\n`);
}

function run(script, ...args) {
  const r = spawnSync(process.execPath, [path.join(PM, `${script}.js`), ...args], { cwd: proj, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

/** The project of the issue: `pay` split in two, one closed task in the first part. */
function splitPay({ parent = false } = {}) {
  write('prds/pay.md', 'auth jwt login token docker postgres\n');
  if (parent) md('pay/epic.md', { name: 'pay', status: 'backlog', progress: '0%', github: PLACEHOLDER });
  expect(run('epic-split', 'pay').code).toBe(0);
  md('pay/01-auth_backend/001.md', { name: 'Login', status: 'closed' }, 'zebra');
}

const listTotals = () => {
  const { out } = run('epic-list');
  return ['epics', 'tasks'].map(what => Number(out.match(new RegExp(`Total ${what}: (\\d+)`))[1]));
};
const statusTotals = () => {
  const { out } = run('status');
  return ['Epics', 'Tasks'].map(what => Number(out.match(new RegExp(`^\\| ${what} \\| (\\d+) `, 'm'))[1]));
};
const availableEpics = out => [...out.split('Available epics:')[1].matchAll(/^ {2}[•-] (.+)$/gm)].map(m => m[1]);

const withAndWithoutParent = [['without a parent epic.md', false], ['with a parent epic.md', true]];

describe('epic-show', () => {
  test('epic-show finds a feature made by epic-split', () => {
    splitPay();
    const { code, out } = run('epic-show', 'pay');
    expect(out).toContain('pay/01-auth_backend');
    expect(out).toContain('pay/02-infrastructure');
    expect(code).toBe(0);
  });

  test.each(withAndWithoutParent)('lists each sub-epic and adds up the tasks %s', (_, parent) => {
    splitPay({ parent });
    md('pay/02-infrastructure/001.md', { name: 'Docker', status: 'open' });
    md('pay/02-infrastructure/002.md', { name: 'Postgres', status: 'completed' });

    const { out } = run('epic-show', 'pay');
    expect(out).toContain('pay/01-auth_backend - backlog (1/1 tasks closed)');
    expect(out).toContain('pay/02-infrastructure - backlog (1/2 tasks closed)');
    expect(out).toContain('Total tasks: 3\n  Open: 1\n  Closed: 2\n  Completion: 67%');
  });

  test.each(withAndWithoutParent)('never advises to decompose the parent %s', (_, parent) => {
    splitPay({ parent });
    fs.rmSync(path.join(proj, '.claude/epics/pay/01-auth_backend/001.md'));
    const { code, out } = run('epic-show', 'pay');
    expect(code).toBe(0);
    expect(out).not.toContain('epic-decompose');
  });

  test('counts the tasks of the parent and of the sub-epics', () => {
    splitPay({ parent: true });
    md('pay/001.md', { name: 'Own task', status: 'open' });
    const { out } = run('epic-show', 'pay');
    expect(out).toContain('⬜ #001 - Own task');
    expect(out).toContain('Total tasks: 2\n  Open: 1\n  Closed: 1');
  });

  test('a feature whose name starts with the same letters is not a sub-epic', () => {
    splitPay();
    md('payments/01-x/epic.md', { name: 'x', status: 'backlog' });
    expect(run('epic-show', 'pay').out).not.toContain('payments');
  });

  test('a placeholder in github: means not synced', () => {
    md('flat/epic.md', { name: 'flat', status: 'backlog', github: PLACEHOLDER });
    md('flat/001.md', { name: 'One', status: 'open' });
    const { out } = run('epic-show', 'flat');
    expect(out).toContain('Sync to GitHub: /pm:epic-sync flat');
    expect(out).not.toContain('Start work');
    expect(out).not.toContain(PLACEHOLDER);
  });

  test.each([ISSUE_URL, `"${ISSUE_URL}"`])('github: %s means synced', github => {
    md('flat/epic.md', { name: 'flat', status: 'backlog', github });
    md('flat/001.md', { name: 'One', status: 'open' });
    const { out } = run('epic-show', 'flat');
    expect(out).toContain('Start work: /pm:epic-start flat');
    expect(out).not.toContain('Sync to GitHub');
  });

  test('a split feature needs a sync until every sub-epic has an address', () => {
    splitPay();
    expect(run('epic-show', 'pay').out).toContain('Sync to GitHub: /pm:epic-sync pay');

    md('pay/01-auth_backend/epic.md', { name: 'a', status: 'backlog', github: ISSUE_URL });
    expect(run('epic-show', 'pay').out).toContain('Sync to GitHub: /pm:epic-sync pay');

    md('pay/02-infrastructure/epic.md', { name: 'b', status: 'backlog', github: ISSUE_URL });
    const { out } = run('epic-show', 'pay');
    expect(out).not.toContain('Sync to GitHub');
    // /pm:epic-start needs an epic.md, and this parent has none
    expect(out).not.toContain('Start work');
  });

  test('done is a closed status', () => {
    md('flat/epic.md', { name: 'flat', status: 'backlog' });
    md('flat/1.md', { name: 'One', status: 'done' });
    const { out } = run('epic-show', 'flat');
    expect(out).toContain('✅ #1 - One');
    expect(out).toContain('Closed: 1');
  });
});

describe('epic-status', () => {
  test.each(withAndWithoutParent)('shows the sub-epics and 1 of 1 tasks done %s', (_, parent) => {
    splitPay({ parent });
    const { code, out } = run('epic-status', 'pay');
    expect(code).toBe(0);
    expect(out).toContain('**Progress:** 100% | **Tasks:** 1/1 done');
    expect(out).toContain('| pay/01-auth_backend | backlog | 1/1 |');
    expect(out).toContain('| pay/02-infrastructure | backlog | 0/0 |');
    expect(out).not.toContain('No tasks created yet');
  });
});

describe('epic-list', () => {
  test.each(withAndWithoutParent)('gives the numbers of status %s', (_, parent) => {
    splitPay({ parent });
    expect(statusTotals()).toEqual([parent ? 3 : 2, 1]);
    expect(listTotals()).toEqual(statusTotals());
    expect(run('epic-list').out).toContain('.claude/epics/pay/01-auth_backend/epic.md - 0 complete (1 tasks)');
  });

  test('gives the numbers of status for odd folders too', () => {
    md('flat/epic.md', { name: 'flat', status: 'backlog' });
    md('flat/001-login.md', { name: 'Login', status: 'open' });
    md('flat/001-analysis.md', { name: 'Not a task' });
    md('no-epic-file/001.md', { name: 'Counted', status: 'open' });
    md('.archived/old/epic.md', { name: 'old', status: 'completed' });
    fs.mkdirSync(path.join(proj, '.claude/epics/empty'));

    // flat, no-epic-file, empty, and .archived as one folder that is not searched
    expect(statusTotals()).toEqual([4, 2]);
    expect(listTotals()).toEqual(statusTotals());
  });
});

describe('search', () => {
  test('names a task in a sub-epic, and the sub-epic itself', () => {
    splitPay();
    expect(run('search', 'zebra').out).toContain('Task #001 in pay/01-auth_backend');
    expect(run('search', 'Authentication Backend').out).toMatch(/• pay\/01-auth_backend \(\d+ matches\)/);
  });

  test.each([[11, true], [10, false]])('with %i matching tasks, says that only 10 are shown: %s', (count, told) => {
    splitPay();
    for (let i = 2; i <= count; i++) {
      md(`pay/02-infrastructure/${String(i).padStart(3, '0')}.md`, { name: `T${i}`, status: 'open' }, 'zebra');
    }
    const { out } = run('search', 'zebra');
    expect(out.match(/• Task #/g)).toHaveLength(10);
    expect(out.includes('Only the first 10')).toBe(told);
  });
});

describe('an unknown name', () => {
  test.each(['epic-show', 'epic-status'])('%s exits 1, and every name it offers works', script => {
    splitPay();
    md('flat/epic.md', { name: 'flat', status: 'backlog' });
    md('group/area/01-x/epic.md', { name: 'x', status: 'backlog' });
    md('no-epic-file/001.md', { name: 'No epic.md', status: 'open' });
    fs.mkdirSync(path.join(proj, '.claude/epics/empty'));

    const { code, out } = run(script, 'nope');
    expect(code).toBe(1);
    const names = availableEpics(out);
    expect(names).toEqual([
      'flat', 'group', 'group/area', 'group/area/01-x', 'pay', 'pay/01-auth_backend', 'pay/02-infrastructure'
    ]);
    for (const name of names) expect([name, run(script, name).code]).toEqual([name, 0]);
  });
});

/** The exported functions keep their form (#1156). Loaded here, so that jest measures them. */
describe('the exported functions', () => {
  const load = script => require(path.join(PM, `${script}.js`));
  const cwd = process.cwd();
  beforeEach(() => process.chdir(proj));
  afterEach(() => process.chdir(cwd));

  test.each(withAndWithoutParent)('epic-show returns the sub-epics and the summed tasks %s', (_, parent) => {
    splitPay({ parent });
    md('pay/02-infrastructure/001.md', { name: 'Docker', status: 'open' });

    const data = load('epic-show')('pay');
    expect(data.epic.status).toBe(parent ? 'backlog' : 'split into 2 epics');
    expect(data.epic.progress).toBe(parent ? '0%' : '50%');
    expect(data.subEpics.map(sub => [sub.name, sub.closedTasks, sub.totalTasks])).toEqual([
      ['pay/01-auth_backend', 1, 1], ['pay/02-infrastructure', 0, 1]
    ]);
    expect(data.statistics).toEqual({ totalTasks: 2, openTasks: 1, closedTasks: 1, completion: 50 });
    expect(data.actions).toEqual(['• Sync to GitHub: /pm:epic-sync pay']);
  });

  test('epic-show returns the tasks and the advice of a flat epic', () => {
    md('flat/epic.md', { name: 'flat', status: 'backlog', github: ISSUE_URL });
    expect(load('epic-show')('flat').actions).toEqual([
      '• Decompose into tasks: /pm:epic-decompose flat', '• Start work: /pm:epic-start flat'
    ]);

    md('flat/001.md', { name: 'One', status: 'done', parallel: 'true', depends_on: '[2]' });
    write('epics/flat/002.md', 'no metadata\n');
    const { tasks, statistics } = load('epic-show')('flat');
    expect(tasks).toEqual([
      { taskNum: '001', name: 'One', status: 'done', parallel: 'true', depends_on: '[2]' },
      { taskNum: '002', name: '002', status: 'open', parallel: 'false', depends_on: '' }
    ]);
    expect(statistics.closedTasks).toBe(1);
  });

  test.each(withAndWithoutParent)('epic-status returns the sub-epics and the summed tasks %s', (_, parent) => {
    splitPay({ parent });
    md('pay/001.md', { name: 'Own task', status: 'open' });

    const data = load('epic-status')('pay');
    expect(data.epic.status).toBe(parent ? 'backlog' : 'split into 2 epics');
    expect(data.subEpics.map(sub => sub.name)).toEqual(['pay/01-auth_backend', 'pay/02-infrastructure']);
    expect(data.tasks.map(task => task.name)).toEqual(['Own task']);
    expect(data.taskBreakdown).toEqual({ totalTasks: 2, closedTasks: 1 });
    expect(data.progressPercent).toBe(50);
  });

  test.each(['epic-show', 'epic-status'])('%s throws for a missing and for an unknown name', script => {
    expect(() => load(script)(' ')).toThrow(`Usage: /pm:${script} <epic-name>`);
    expect(() => load(script)('nope')).toThrow(/Epic not found: nope[\s\S]*\(none\)/);
    splitPay();
    expect(() => load(script)('nope')).toThrow(/pay\/01-auth_backend/);
  });

  test('epic-list puts each sub-epic in the group of its own status', () => {
    expect(load('epic-list')().summary).toEqual({ totalEpics: 0, totalTasks: 0 });
    splitPay();
    md('pay/01-auth_backend/epic.md', { name: 'Auth', status: 'in-progress', progress: '40%', github: ISSUE_URL });
    md('pay/03-done/epic.md', { name: 'Old', status: 'completed' });
    md('no-epic-file/001.md', { name: 'Counted', status: 'open' });

    const { planning, inProgress, completed, summary } = load('epic-list')();
    expect(inProgress).toEqual([expect.objectContaining({ name: 'Auth', progress: '40%', taskCount: 1, githubIssue: '7' })]);
    expect(completed.map(epic => epic.name)).toEqual(['Old']);
    expect(planning).toHaveLength(1);
    expect(summary).toEqual({ totalEpics: 4, totalTasks: 2 });
  });

  test.each([
    ['planning', ['planning', 'draft', 'backlog', '']],
    ['inProgress', ['in-progress', 'in_progress', 'Active', 'started']],
    ['completed', ['completed', 'complete', 'Done', 'closed', 'finished']]
  ])('epic-list groups as %s: %j', (group, statuses) => {
    statuses.forEach((status, i) => md(`f/0${i}-x/epic.md`, { name: `e${i}`, status }));
    expect(load('epic-list')()[group].map(epic => epic.name)).toEqual(statuses.map((_, i) => `e${i}`));
  });

  test('flat epics with plain "key: value" metadata are read as before', () => {
    write('epics/flat/epic.md', `name: Flat\nstatus: active\ngithub: ${ISSUE_URL}\nother: x\n# Text\nstatus: done\n`);
    write('epics/flat/1.md', 'name: One\nstatus: Closed\nupdated: 2026-12-01T10:00:00Z\nassignee: ann\n\nstatus: open\n');
    write('epics/flat/2.md', 'status: open\nassigned_to: bob\nplain text\n');
    write('epics/flat/10.md', '# Only text\n');

    expect(load('epic-list')().inProgress).toEqual([
      expect.objectContaining({ name: 'Flat', status: 'active', progress: '0%', githubIssue: '7', taskCount: 3 })
    ]);
    const show = load('epic-show')('flat');
    expect(show.epic).toEqual({ name: 'Flat', status: 'active', progress: '0%', github: ISSUE_URL, created: 'unknown' });
    expect(show.subEpics).toEqual([]);
    expect(show.statistics).toEqual({ totalTasks: 3, openTasks: 2, closedTasks: 1, completion: 33 });

    const status = load('epic-status')('flat');
    expect(status.epic).toEqual({ name: 'Flat', status: 'active', progress: '0%', github: ISSUE_URL });
    expect(status.tasks).toEqual([
      { num: '1', name: 'One', status: 'Closed', updated: '2026-12-01', assignee: 'ann' },
      { num: '2', name: 'Task #2', status: 'open', updated: '\u2014', assignee: 'bob' },
      { num: '10', name: 'Task #10', status: 'open', updated: '\u2014', assignee: '\u2014' }
    ]);
    expect(status.progressPercent).toBe(33);
  });

  test('an epic.md or a task that cannot be read gets the defaults', () => {
    fs.mkdirSync(path.join(proj, '.claude/epics/odd/epic.md'), { recursive: true });
    fs.mkdirSync(path.join(proj, '.claude/epics/odd/001.md'));

    expect(load('epic-list')().planning).toEqual([expect.objectContaining({ name: 'odd', status: 'planning', taskCount: 1 })]);
    expect(load('epic-show')('odd').epic.status).toBe('planning');
    const status = load('epic-status')('odd');
    expect(status.epic.status).toBe('planning');
    expect(status.tasks).toEqual([{ num: '001', name: 'Task #001', status: 'open', updated: '\u2014', assignee: '\u2014' }]);
    expect(load('search').searchContent('zebra').total).toBe(0);
  });

  test('search finds a PRD, a sub-epic and its task, and formats them', () => {
    const { searchContent, formatSearchResults } = load('search');
    splitPay();
    write('prds/zoo.md', 'zebra and zebra\n');
    md('pay/02-infrastructure/epic.md', { name: 'infra', status: 'backlog' }, 'a zebra');

    const results = searchContent('ZEBRA');
    expect(results.prds).toEqual([{ name: 'zoo', matches: 2 }]);
    expect(results.epics).toEqual([{ name: 'pay/02-infrastructure', matches: 1 }]);
    expect(results.tasks).toEqual([{ taskNum: '001', epicName: 'pay/01-auth_backend' }]);
    expect(results.total).toBe(3);
    expect(results).not.toHaveProperty('moreTasks');

    const out = formatSearchResults('ZEBRA', results);
    expect(out).toContain('Task #001 in pay/01-auth_backend');
    expect(out).not.toContain('Only the first');
    expect(formatSearchResults('ZEBRA', { ...results, moreTasks: true })).toContain('Only the first 10 matching tasks');
    expect(formatSearchResults('x', searchContent('no such text'))).toContain('Total files with matches: 0');
  });
});
