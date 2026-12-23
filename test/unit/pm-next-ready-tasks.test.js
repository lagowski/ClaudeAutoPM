/**
 * /pm:next and /pm:what-next offer only the tasks that can start (#1147).
 *
 * Every test builds a made-up project in a temp folder and runs the shipped
 * script as a child process, as the slash commands do.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const PM_DIR = path.join(__dirname, '..', '..', 'packages', 'plugin-pm', 'scripts', 'pm');
const EPICS = path.join('.claude', 'epics');
const COMMANDS = ['next.js', 'what-next.js'];

describe('pm next / what-next: tasks that can start', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-ready-'));
    write('.claude/prds/shop.md', '# Shop\n');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function write(file, content) {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }

  const read = (file) => fs.readFileSync(path.join(dir, EPICS, file), 'utf8');

  function epic(name, body = '# Epic\n') {
    write(path.join(EPICS, name, 'epic.md'), `---\nname: ${name}\n---\n\n${body}`);
  }

  function task(file, fields = {}) {
    const all = { name: `Task ${path.basename(file, '.md')}`, status: 'open', ...fields };
    const front = Object.entries(all).map(([key, value]) => `${key}: ${value}`).join('\n');
    write(path.join(EPICS, file), `---\n${front}\n---\n\nDo it.\n`);
  }

  function run(script) {
    const result = spawnSync(process.execPath, [path.join(PM_DIR, script)], { cwd: dir, encoding: 'utf8' });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    return result.stdout;
  }

  /** The number the command tells the user to start, or null. */
  function offered(output) {
    const match = output.match(/^To start: \/pm:issue-start (\S+)$/m);
    return match ? match[1] : null;
  }

  test('next offers a task whose dependency is closed', () => {
    epic('shop');
    task('shop/001.md', { status: 'closed' });
    task('shop/002.md', { depends_on: '[001]' });

    expect(offered(run('next.js'))).toBe('002');
  });

  test('what-next does not offer a task whose dependency is in progress', () => {
    epic('shop');
    task('shop/001.md', { status: 'in-progress' });
    task('shop/002.md', { depends_on: '[001]' });

    const output = run('what-next.js');
    expect(offered(output)).toBeNull();
    expect(output).not.toContain('002');
    expect(output).toContain('1 open task waits');
    expect(output).toContain('/pm:issue-show 001');
  });

  test('what-next does not offer a task with status blocked', () => {
    epic('shop');
    task('shop/001.md', { status: 'blocked' });
    task('shop/002.md');

    const output = run('what-next.js');
    expect(offered(output)).toBe('002');
    expect(output).not.toContain('Task 001');
  });

  test('what-next offers a task file renamed to its issue number', () => {
    epic('shop');
    task('shop/1201.md');
    task('shop/1202.md', { depends_on: '[1201]' });

    const output = run('what-next.js');
    expect(offered(output)).toBe('1201');
    expect(output).not.toContain('Task 1202');
    expect(output).not.toContain('/pm:epic-decompose');
  });

  test.each(COMMANDS)('%s never offers an analysis file', (script) => {
    epic('shop');
    write(path.join(EPICS, 'shop', '1201-analysis.md'), '# Analysis\n');
    task('shop/1201.md');

    const output = run(script);
    expect(offered(output)).toBe('1201');
    expect(output).not.toContain('analysis');
  });

  test.each(COMMANDS)('%s offers a task in a sub-epic of a parent with its own epic.md', (script) => {
    epic('shop');
    epic('shop/01-api');
    task('shop/01-api/001.md');

    const output = run(script);
    expect(offered(output)).toBe('001');
    expect(output).toContain(path.join('shop', '01-api'));
  });

  test('what-next advises to decompose the sub-epics, never the parent or a split', () => {
    // Enough layers for the "complex, split it" advice
    const complex = '# Epic\nfrontend backend database docker webhook\n';
    epic('shop', complex);
    epic('shop/01-api', complex);

    const output = run('what-next.js');
    expect(output).toContain(`/pm:epic-decompose ${path.join('shop', '01-api')}\n`);
    expect(output).not.toMatch(/\/pm:epic-decompose shop\n/);
    expect(output).not.toContain('/pm:epic-split');
  });

  test.each(COMMANDS)('%s reports two tasks that wait on each other and offers none', (script) => {
    epic('shop');
    task('shop/001.md', { depends_on: '[002]' });
    task('shop/002.md', { depends_on: '[001]' });

    const output = run(script);
    expect(offered(output)).toBeNull();
    expect(output).toContain('2 open tasks wait');
    expect(output).toContain('/pm:blocked');
    expect(output).not.toContain('No open tasks found');
    expect(output).not.toContain('⭐');
  });

  test.each(COMMANDS)('%s keeps the order by priority', (script) => {
    epic('shop');
    task('shop/001.md', { priority: 'P2' });
    task('shop/002.md', { priority: 'P0' });
    task('shop/003.md', { priority: 'P1' });

    expect(offered(run(script))).toBe('002');
  });

  describe.each(COMMANDS)('%s: the dependency rule', (script) => {
    test.each(['closed', 'completed', 'done', 'Closed', 'DONE'])('status %s is done', (status) => {
      epic('shop');
      task('shop/001.md', { status });
      task('shop/002.md', { depends_on: '[001]' });

      expect(offered(run(script))).toBe('002');
    });

    test.each([
      ['one of two is not done', '[001, 002]'],
      ['the file is missing', '[001, 009]'],
      ['a comment follows the list', '[002]  # after 001'],
      ['the list is written as a block', '\n  - 001\n  - 002']
    ])('waits when %s', (_, dependsOn) => {
      epic('shop');
      task('shop/001.md', { status: 'closed' });
      task('shop/002.md', { status: 'in-progress' });
      task('shop/003.md', { depends_on: dependsOn });

      const output = run(script);
      expect(offered(output)).toBeNull();
      expect(output).toContain('1 open task waits');
    });

    test('numbers in a comment are not dependencies', () => {
      epic('shop');
      task('shop/001.md', { status: 'closed' });
      task('shop/002.md', { depends_on: '[001]  # 009 was dropped' });

      expect(offered(run(script))).toBe('002');
    });

    test('an empty status is open', () => {
      epic('shop');
      task('shop/001.md', { status: '', priority: 'P1' });

      expect(offered(run(script))).toBe('001');
    });

    test('a dependency in another epic folder does not count', () => {
      epic('shop');
      epic('blog');
      task('blog/001.md', { status: 'closed' });
      task('shop/002.md', { depends_on: '[001]' });

      expect(offered(run(script))).toBeNull();
    });
  });

  test('next still offers names such as 001-login.md and resolves them as dependencies', () => {
    epic('shop');
    task('shop/001-login.md');
    task('shop/002-logout.md', { depends_on: '[001]', priority: 'P0' });
    expect(offered(run('next.js'))).toBe('001-login');

    task('shop/001-login.md', { status: 'closed' });
    expect(offered(run('next.js'))).toBe('002-logout');
  });

  test('next says no open tasks only when there are none', () => {
    epic('shop');
    task('shop/001.md', { status: 'closed' });

    expect(run('next.js')).toContain('No open tasks found.');
  });

  describe('update-references.sh', () => {
    function updateReferences(mapping) {
      const bin = path.join(dir, 'bin');
      write('bin/gh', '#!/bin/sh\necho acme/shop\n');
      fs.chmodSync(path.join(bin, 'gh'), 0o755);
      write('mapping.txt', mapping);
      return spawnSync('bash', [path.join(PM_DIR, 'epic-sync', 'update-references.sh'), 'shop', 'mapping.txt'], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` }
      });
    }

    test('rewrites depends_on and conflicts_with to the issue numbers', () => {
      task('shop/001.md', { conflicts_with: '[002]' });
      task('shop/002.md', { depends_on: '[001]  # see task 001' });

      expect(updateReferences('001 1201\n002 1202\n').status).toBe(0);
      expect(read('shop/1201.md')).toContain('conflicts_with: [1202]\n');
      expect(read('shop/1202.md')).toContain('depends_on: [1201]  # see task #1201\n');
      expect(offered(run('next.js'))).toBe('1201');
    });

    test('never replaces a replaced number again', () => {
      task('shop/10.md');
      task('shop/5.md', { depends_on: '[10, 20]' });

      expect(updateReferences('10 20\n20 30\n').status).toBe(0);
      expect(read('shop/5.md')).toContain('depends_on: [20, 30]\n');
    });

    test('rewrites a list written as a block', () => {
      task('shop/001.md');
      task('shop/002.md', { depends_on: '\n  - 001', estimated_hours: '001' });

      expect(updateReferences('001 1201\n002 1202\n').status).toBe(0);
      expect(read('shop/1202.md')).toContain('depends_on: \n  - 1201\nestimated_hours: 001\n');
    });

    test('leaves a depends_on line in the body alone', () => {
      task('shop/001.md');
      fs.appendFileSync(path.join(dir, EPICS, 'shop', '001.md'), 'depends_on: [001]\n');

      expect(updateReferences('001 1201\n').status).toBe(0);
      expect(read('shop/1201.md')).toContain('\ndepends_on: [001]\n');
    });

    test('leaves sub-epics alone: their files are not renamed', () => {
      task('shop/001.md');
      task('shop/002.md', { depends_on: '[001]' });
      task('shop/01-api/001.md');
      task('shop/01-api/002.md', { depends_on: '[001]' });

      // create-task-issues.sh also lists the sub-epic's files, with the same names
      expect(updateReferences('001 1201\n002 1202\n001 1203\n002 1204\n').status).toBe(0);
      expect(read('shop/1202.md')).toContain('depends_on: [1201]\n');
      expect(read('shop/01-api/002.md')).toContain('depends_on: [001]\n');
    });

    test('keeps the old number when the rename of that file failed', () => {
      write(path.join(EPICS, 'shop', '001.md'), '---\nname: never closed\n');
      task('shop/002.md', { depends_on: '[001]' });

      expect(updateReferences('001 1201\n002 1202\n').status).toBe(1);
      expect(read('shop/1202.md')).toContain('depends_on: [001]\n');
    });
  });
});
