/**
 * #1200: the bash fallbacks of the overview commands (used when node is missing) and standup.js
 * read a quoted status, and in_progress, like the node versions do.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const scripts = path.join(__dirname, '..', '..', 'autopm', '.claude', 'scripts', 'pm');
const tools = ['find', 'grep', 'sed', 'wc', 'head', 'basename', 'dirname', 'date', 'cat', 'cut', 'sort', 'tr', 'seq', 'ls'];

const which = (tool) => {
  const found = process.env.PATH.split(path.delimiter)
    .map((folder) => path.join(folder, tool))
    .find((file) => fs.existsSync(file));
  if (!found) throw new Error(`${tool} is not on the PATH`);
  return found;
};

describe('PM overview fallbacks and standup read quoted statuses (#1200)', () => {
  let home;
  let bin;
  let dir;

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-fallbacks-'));
    bin = path.join(home, 'bin');
    dir = path.join(home, 'project');
    fs.mkdirSync(bin);
    fs.mkdirSync(dir);
    for (const tool of tools) fs.symlinkSync(which(tool), path.join(bin, tool));
  });

  afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
  });

  const doc = (file, name, status) => {
    const full = path.join(dir, '.claude/epics/shop', file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, `---\nname: ${name}\nstatus: ${status}\n---\n`);
  };
  const shop = (statuses = ['"closed"', 'in_progress', 'open', '\'open\''], epicStatus = 'in_progress') => {
    doc('epic.md', 'shop', epicStatus);
    statuses.forEach((status, i) => doc(`00${i + 1}.md`, 'abcd'[i], status));
  };

  /** Runs a script with /bin/bash and a PATH without node, so the fallback answers. */
  const bash = (script, ...args) => {
    const result = spawnSync('/bin/bash', [path.join(scripts, script), ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, HOME: home, USERPROFILE: home, PATH: bin }
    });
    expect(result.status).toBe(0);
    return result;
  };
  const node = (...args) => {
    const result = spawnSync(process.execPath, args, {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, HOME: home, USERPROFILE: home }
    });
    expect(result.status).toBe(0);
    return result.stdout;
  };
  const standupCall = (name) =>
    JSON.parse(node('-e', `require(${JSON.stringify(path.join(scripts, 'standup.js'))}).${name}()
      .then((value) => console.log(JSON.stringify(value)))`));

  test('status.sh without node counts a quoted closed task as done', () => {
    shop();

    const { stdout } = bash('status.sh');
    expect(stdout).toContain('falling back to bash');
    expect(stdout).toMatch(/Closed: +1$/m);
    expect(stdout).toMatch(/Open: +2$/m);
  });

  test('epic-status.sh and epic-show.sh without node count a quoted closed task', () => {
    shop();

    expect(bash('epic-status.sh', 'shop').stdout).toContain('✅ Completed: 1');
    expect(bash('epic-show.sh', 'shop').stdout).toContain('Closed: 1');
  });

  test('in-progress.sh without node lists an epic with status in_progress', () => {
    shop();

    expect(bash('in-progress.sh').stdout).toContain('• shop');
  });

  test('in-progress.sh without node lists an epic with a quoted status', () => {
    shop([], '"in-progress"');

    expect(bash('in-progress.sh').stdout).toContain('• shop');
  });

  test('standup.sh without node prints no shell error and counts quoted statuses', () => {
    shop();

    const { stdout, stderr } = bash('standup.sh');
    expect(stderr).not.toContain('too many arguments');
    expect(stdout).toMatch(/Tasks: +2 open, +1 closed, +4 total/);
    expect(stdout).toContain('#004');
  });

  test('the fallbacks count single-quoted, completed and done tasks as closed', () => {
    shop(['\'closed\'', 'completed', '"done"', 'open']);

    expect(bash('status.sh').stdout).toMatch(/Closed: +3$/m);
    expect(bash('epic-status.sh', 'shop').stdout).toContain('✅ Completed: 3');
    expect(bash('epic-show.sh', 'shop').stdout).toContain('Closed: 3');
    expect(bash('standup.sh').stdout).toMatch(/Tasks: +1 open, +3 closed, +4 total/);
  });

  test('statuses without quotes give the same numbers as before', () => {
    shop(['closed', 'open', 'open', 'in-progress'], 'in-progress');

    expect(bash('status.sh').stdout).toMatch(/Open: +2\n +Closed: +1\n +Total: +4$/m);
    expect(bash('epic-status.sh', 'shop').stdout).toMatch(/Completed: 1\n.*Available: 3\n.*Blocked: 0/);
    expect(bash('epic-show.sh', 'shop').stdout).toMatch(/Open: 3\n +Closed: 1/);
    expect(bash('in-progress.sh').stdout).toContain('• shop');
    expect(bash('standup.sh').stdout).toMatch(/Tasks: +2 open, +1 closed, +4 total/);
    expect(standupCall('calculateTaskStats')).toEqual({ totalTasks: 4, openTasks: 3, closedTasks: 1 });
  });

  test('standup.js lists a quoted closed task as completed', () => {
    shop();

    const completed = node(path.join(scripts, 'standup.js')).split('### In Progress')[0];
    expect(completed).toContain('| a | task |');
    expect(standupCall('calculateTaskStats')).toEqual({ totalTasks: 4, openTasks: 3, closedTasks: 1 });
  });

  test('standup.js offers a quoted open task as available and lists a quoted epic in progress', () => {
    shop(undefined, '"in_progress"');

    expect(standupCall('findAvailableTasks').map((task) => task.taskNum)).toEqual(['003', '004']);
    expect(node(path.join(scripts, 'standup.js'))).toContain('| shop | epic |');
  });
});
