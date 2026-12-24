/**
 * /pm:epic-oneshot creates the task files and reports a failed sync (#1160).
 *
 * Every test builds a made-up project in a temp folder and runs the shipped
 * scripts as child processes, against a stub `gh`.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PLUGIN = path.join(__dirname, '..', '..', 'packages', 'plugin-pm');
const PM_DIR = path.join(PLUGIN, 'scripts', 'pm');
const EpicOneshot = require(path.join(PM_DIR, 'epic-oneshot.cjs'));
const { parse } = require(path.join(PM_DIR, 'lib', 'yaml-parse'));
const { findAllEpicDirs, listTaskFiles, taskReadiness } = require(path.join(PM_DIR, 'lib', 'epic-discovery'));

const EPIC = '.claude/epics/pay';
const PLACEHOLDER = 'github: [Will be updated when synced to GitHub]';
const TITLES = [
  'Project setup and configuration',
  'Implement UI components',
  'Implement backend services',
  'Set up data models and persistence',
  'Integration and API connections',
  'Write tests and documentation',
  'Deployment and release preparation'
];

// Issue numbers start at 101: the epic, then one per task
const GH_STUB = `#!/bin/sh
echo "$*" >> "$GH_LOG"
if [ -n "$GH_FAIL" ]; then echo 'HTTP 502: Bad Gateway' >&2; exit 1; fi
case "$1 $2" in
  'auth status'|'issue comment'|'label list'|'label create') exit 0 ;;
  'issue create') echo "https://github.com/acme/shop/issues/$((100 + $(grep -c '^issue create' "$GH_LOG")))" ;;
  'repo view') echo acme/shop ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`;

describe('/pm:epic-oneshot', () => {
  let tmp;
  let project;
  let ghLog;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-oneshot-'));
    project = path.join(tmp, 'project');
    ghLog = path.join(tmp, 'gh.log');
    fs.mkdirSync(path.join(tmp, 'bin'));
    fs.writeFileSync(path.join(tmp, 'bin/gh'), GH_STUB, { mode: 0o755 });
    fs.writeFileSync(ghLog, '');
    write('.claude/prds/pay.md', '---\nname: pay\n---\n\n## Vision\n\nPay by card.\n\n## Features\n\n- Card form\n');
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function write(file, content) {
    const full = path.join(project, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }

  const read = (file) => fs.readFileSync(path.join(project, file), 'utf8');
  const taskFiles = () => fs.readdirSync(path.join(project, EPIC)).filter(file => /^\d.*\.md$/.test(file)).sort();
  const nameOf = (file) => read(`${EPIC}/${file}`).match(/^name: (.*)$/m)[1];
  const created = () => fs.readFileSync(ghLog, 'utf8').split('\n').filter(line => line.startsWith('issue create'));

  function run(command, args, env = {}) {
    return spawnSync(command, args, {
      cwd: project,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${path.join(tmp, 'bin')}:${process.env.PATH}`, GH_LOG: ghLog, ...env }
    });
  }

  const oneshot = (args = [], env = {}) =>
    run(process.execPath, [path.join(PM_DIR, 'epic-oneshot.cjs'), 'pay', ...args], env);

  test('oneshot creates task files that next offers', () => {
    const result = oneshot(['--no-sync']);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Epic Oneshot Complete!');
    expect(created()).toEqual([]);

    const next = run(process.execPath, [path.join(PM_DIR, 'next.js')]);
    expect(next.stdout).toContain(`### ${TITLES[0]}\n`);
    expect(next.stdout).toContain('To start: /pm:issue-start 001');
    expect(taskFiles()).toContain('001.md');
  });

  test('the task files hold the seven tasks of the epic, and epic.md gets no second list', () => {
    expect(oneshot(['--no-sync']).status).toBe(0);

    expect(taskFiles()).toEqual(TITLES.map((_, i) => `00${i + 1}.md`));
    expect(taskFiles().map(nameOf)).toEqual(TITLES);

    const epic = read(`${EPIC}/epic.md`);
    expect(epic).not.toContain('## Implementation Tasks');
    expect(epic.match(/TASK-/g)).toHaveLength(TITLES.length);

    const [, front, body] = read(`${EPIC}/003.md`).match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    expect(front.split('\n')).toEqual([
      `name: ${TITLES[2]}`,
      'status: open',
      expect.stringMatching(/^created: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/),
      expect.stringMatching(/^updated: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/),
      PLACEHOLDER,
      'depends_on: []',
      expect.stringMatching(/^parallel: (true|false)$/)
    ]);
    expect(body).toMatch(new RegExp(`^\\n# Task: ${TITLES[2]}\\n`));
    expect(body).toContain('- **Type**: backend\n- **Effort**: 2d\n');
  });

  test('with sync: one epic issue, one issue per task, exit 0', () => {
    const result = oneshot();
    expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
    expect(result.stdout).toContain('Epic Oneshot Complete!');

    const titles = created().map(line => line.match(/--title (.*?) --body-file/)[1]);
    expect(titles).toEqual(['Epic: pay', ...TITLES.map(title => `Task: ${title}`)]);
    expect(taskFiles()).toEqual(TITLES.map((_, i) => `${102 + i}.md`));
    expect(taskFiles().map(nameOf)).toEqual(TITLES);
    expect(read(`${EPIC}/102.md`)).toContain('github: https://github.com/acme/shop/issues/102\n');
  });

  test('a failed sync exits 1, is not called complete and keeps the task files', () => {
    const result = oneshot([], { GH_FAIL: '1' });
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).not.toContain('Complete');
    expect(result.stdout).toContain('/pm:epic-sync pay');
    expect(taskFiles().map(nameOf)).toEqual(TITLES);
  });

  test('a task file that exists is not changed and no other is written', () => {
    const own = '---\nname: My own task\nstatus: open\n---\n\nMine.\n';
    write(`${EPIC}/001.md`, own);

    expect(oneshot(['--no-sync']).status).toBe(0);
    expect(taskFiles()).toEqual(['001.md']);
    expect(read(`${EPIC}/001.md`)).toBe(own);
  });

  describe('an epic without a task breakdown', () => {
    /** prd-parse always writes a breakdown, so step 2 runs alone here. */
    async function decompose(epic) {
      write(`${EPIC}/epic.md`, epic);
      const step = new EpicOneshot();
      step.epicsDir = path.join(project, '.claude/epics');
      const log = jest.spyOn(console, 'log').mockImplementation(() => {});
      try {
        expect(await step.step2DecomposeTasks('pay')).toBe(true);
      } finally {
        log.mockRestore();
      }
    }

    test('gets the general list, in epic.md and as files with valid frontmatter', async () => {
      await decompose('# Epic\n\n## Features\n\n- Card form\n');

      expect(read(`${EPIC}/epic.md`)).toContain('#### TASK-002: Implement: Card form\n');
      const names = taskFiles().map(file => parse(read(`${EPIC}/${file}`).split('---\n')[1]).name);
      expect(names).toEqual([
        'Project setup and configuration',
        'Implement: Card form',
        'Integration and API connections',
        'Testing and quality assurance',
        'Deployment and documentation'
      ]);
    });

    test('keeps a task list of its own, and still gets files', async () => {
      const epic = '# Epic\n\n## Implementation Tasks\n\n- Existing task\n';
      await decompose(epic);
      expect(read(`${EPIC}/epic.md`)).toBe(epic);
      expect(taskFiles()).toHaveLength(4);
    });
  });

  describe('the created tasks under the rule of /pm:next', () => {
    let cwd;

    beforeEach(() => {
      cwd = process.cwd();
      expect(oneshot(['--no-sync']).status).toBe(0);
      process.chdir(project);
    });

    afterEach(() => process.chdir(cwd));

    const readiness = (file) => taskReadiness(EPIC, read(`${EPIC}/${file}`));
    const change = (file, from, to) => write(`${EPIC}/${file}`, read(`${EPIC}/${file}`).replace(from, to));

    test('all of them can start, also next to a sub-epic', () => {
      write(`${EPIC}/01-api/epic.md`, '# Sub-epic\n');
      write(`${EPIC}/001-analysis.md`, '# Analysis\n');

      expect(findAllEpicDirs().map(epic => epic.name)).toEqual(['pay', path.join('pay', '01-api')]);
      expect(listTaskFiles(EPIC)).toEqual(TITLES.map((_, i) => `00${i + 1}.md`));
      expect(listTaskFiles(EPIC).map(readiness)).toEqual(TITLES.map(() => 'ready'));
    });

    test.each(['[001]', '\n  - 001  # the setup'])('a dependency added as %j holds a task until it is closed', (list) => {
      change('002.md', 'depends_on: []', `depends_on: ${list}`);
      expect(readiness('002.md')).toBe('waiting');

      change('001.md', 'status: open', 'status: "closed"  # done');
      expect(readiness('001.md')).toBeNull();
      expect(readiness('002.md')).toBe('ready');
    });

    test('a dependency that is missing or cannot be read is not finished', () => {
      change('002.md', 'depends_on: []', 'depends_on: [099]');
      expect(readiness('002.md')).toBe('waiting');
      fs.mkdirSync(path.join(project, EPIC, '099.md'));
      expect(readiness('002.md')).toBe('waiting');
    });

    test('a closed task that got a longer file name still counts as finished', () => {
      change('002.md', 'depends_on: []', 'depends_on: [001]');
      change('001.md', 'status: open', 'status: closed');
      fs.renameSync(path.join(EPIC, '001.md'), path.join(EPIC, '001-setup.md'));
      expect(readiness('002.md')).toBe('ready');
    });

    test('a task without a status or a depends_on line can start', () => {
      change('002.md', 'status: open\n', '');
      change('002.md', 'depends_on: []\n', '');
      expect(readiness('002.md')).toBe('ready');
    });

    test('an epic folder without epic.md is listed for its task files, a project without epics lists none', () => {
      fs.rmSync(path.join(EPIC, 'epic.md'));
      write('.claude/epics/empty/notes.md', 'No tasks.\n');
      expect(findAllEpicDirs()).toEqual([{ name: 'pay', path: path.normalize(EPIC) }]);

      fs.rmSync('.claude/epics', { recursive: true });
      expect(findAllEpicDirs()).toEqual([]);
    });
  });

  describe('the check in commands/epic-oneshot.md', () => {
    /** The bash block that runs the script, as Claude runs it. */
    function runCommand(env) {
      const command = fs.readFileSync(path.join(PLUGIN, 'commands', 'epic-oneshot.md'), 'utf8');
      const block = [...command.matchAll(/```bash\n([\s\S]*?)```/g)]
        .map(match => match[1])
        .find(code => code.includes('epic-oneshot.cjs'));
      const script = path.join(tmp, 'command.sh');
      fs.writeFileSync(script, block.replaceAll('$ARGUMENTS', 'pay'));
      return run('bash', [script], { CLAUDE_PLUGIN_ROOT: PLUGIN, ...env });
    }

    test('says complete and counts the task files after a good run', () => {
      const result = runCommand();
      expect(result.status).toBe(0);
      expect(result.stdout).toContain('✅ Epic Oneshot Complete! 7 task files');
    });

    test('fails when the script fails', () => {
      const result = runCommand({ GH_FAIL: '1' });
      expect(result.status).toBe(1);
      expect(result.stdout + result.stderr).not.toContain('Complete');
    });
  });
});
