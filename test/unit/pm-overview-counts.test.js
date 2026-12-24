/**
 * #1183: prd-list, prd-status and context count right and name what they cannot read.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const scripts = path.join(__dirname, '..', '..', 'autopm', '.claude', 'scripts', 'pm');

describe('PM overview counts (#1183)', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-overview-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  };
  const prd = (name, status) => write(`.claude/prds/${name}.md`, `---\nname: ${name}\nstatus: ${status}\n---\n`);
  const run = (script, command = process.execPath) =>
    spawnSync(command, [path.join(scripts, script)], { cwd: dir, encoding: 'utf8' });

  test('a PRD with status in_progress is in progress', () => {
    prd('one', 'in_progress');

    expect(run('prd-list.js').stdout).toContain('In-Progress: 1');
    expect(run('prd-status.js').stdout).toContain('In Progress: 1');
  });

  test('quotes, a comment and case do not hide a finished PRD; review stays backlog', () => {
    prd('a', '"implemented"');
    prd('b', '\'done\'');
    prd('c', 'Done # shipped');
    prd('d', 'review');

    const list = run('prd-list.js');
    expect(list.status).toBe(0);
    expect(list.stdout).toContain('Implemented: 3');
    expect(list.stdout).toContain('Backlog: 1');
    expect(run('prd-status.js').stdout).toContain('Implemented: 3');
  });

  const expectUnreadablePrd = (name) => {
    for (const script of ['prd-list.js', 'prd-status.js']) {
      const result = run(script);
      expect(result.status).toBe(1);
      expect(result.stdout).toContain('Total PRDs: 2');
      expect(result.stdout).toContain('Could not read: 1');
      expect(result.stdout).toMatch(new RegExp(`${name} - E[A-Z]+:`));
      expect(result.stdout).toMatch(/Backlog: +0/);
    }
  };

  test('a PRD that cannot be read is named and is in no category (a folder named x.md)', () => {
    prd('ok', 'done');
    fs.mkdirSync(path.join(dir, '.claude/prds/x.md'));

    expectUnreadablePrd('x\\.md');
  });

  const noModes = process.platform === 'win32' || process.getuid() === 0;
  const modeTest = noModes ? test.skip : test;
  const locked = (file, fn) => {
    const full = path.join(dir, file);
    const { mode } = fs.statSync(full);
    fs.chmodSync(full, 0o000);
    try {
      fn();
    } finally {
      fs.chmodSync(full, mode);
    }
  };

  modeTest('a PRD without the right to read it is named and is in no category', () => {
    prd('ok', 'done');
    prd('secret', 'done');

    locked('.claude/prds/secret.md', () => expectUnreadablePrd('secret\\.md'));
  });

  modeTest('a PRD folder that cannot be read is named, without advice to create a PRD', () => {
    prd('ok', 'done');

    locked('.claude/prds', () => {
      for (const script of ['prd-list.js', 'prd-status.js', 'context.js']) {
        const result = run(script);
        const output = result.stdout + result.stderr;
        expect(result.status).toBe(1);
        expect(output).toMatch(/could not read.*\.claude[/\\]prds.*EACCES/i);
        expect(output).not.toContain('Create your first PRD');
        expect(output).not.toMatch(/^\s+at /m);
      }
    });
  });

  test('a PRD folder that is a file cannot be read either', () => {
    write('.claude/prds', 'not a folder');

    for (const script of ['prd-list.js', 'prd-status.js', 'context.js']) {
      const result = run(script);
      expect(result.status).toBe(1);
      expect(result.stdout).toMatch(/could not read.*ENOTDIR/i);
      expect(result.stdout).not.toContain('Create your first PRD');
    }
  });

  test.each([
    ['no folder', () => {}, 'No PRD directory found'],
    ['an empty folder', () => fs.mkdirSync(path.join(dir, '.claude/prds'), { recursive: true }), 'No PRDs found']
  ])('%s answers as before, exit 0', (_, setup, text) => {
    setup();

    const list = run('prd-list.js');
    expect(list.status).toBe(0);
    expect(list.stdout).toContain(`${text}. Create your first PRD with: /pm:prd-new <feature-name>`);
    const status = run('prd-status.js');
    expect(status.status).toBe(0);
    expect(status.stdout).toContain(`${text}.`);
  });

  (process.platform === 'win32' ? test.skip : test)('prd-status.sh answers as prd-status.js does', () => {
    prd('one', 'in_progress');
    const same = () => {
      const js = run('prd-status.js');
      const sh = run('prd-status.sh', 'bash');
      expect(sh.stdout).toBe(js.stdout);
      expect(sh.status).toBe(js.status);
      return sh.status;
    };

    expect(same()).toBe(0);
    fs.mkdirSync(path.join(dir, '.claude/prds/x.md'));
    expect(same()).toBe(1);
  });

  const task = (file, status) => write(`.claude/epics/${file}`, `---\nstatus: ${status}\n---\n# Task ${file}\n`);
  const epic = () => {
    write('.claude/epics/feat/epic.md', '---\nstatus: in-progress\n---\n');
    task('feat/1202.md', 'closed');
    task('feat/001.md', 'open');
    task('feat/002-login.md', 'open');
    task('feat/1202-analysis.md', 'closed');
    write('.claude/epics/feat/sub/epic.md', '---\nstatus: open\n---\n');
    task('feat/sub/1203.md', 'closed');
    task('.archived/old/001.md', 'closed');
  };

  test('context and status show the same number of tasks and done tasks', () => {
    epic();

    const context = run('context.js');
    expect(context.status).toBe(0);
    expect(context.stdout).toContain('Total Epics:    1');
    expect(context.stdout).toContain('Total Tasks:    4');
    expect(context.stdout).toContain('Completed:    2');
    expect(context.stdout).toContain('(2/4 tasks)');
    expect(run('status.js').stdout).toMatch(/\| Tasks \| 4 \| 2 \| 0 \| 2 \| 0 \|/);
  });

  test('recent activity finds a synced task', () => {
    epic();
    const later = new Date(Date.now() + 60000);
    fs.utimesSync(path.join(dir, '.claude/epics/feat/1202.md'), later, later);

    expect(run('context.js').stdout).toContain('Last Modified:  Task feat/1202.md');
  });

  test('a task that cannot be read is named, exit 1', () => {
    epic();
    fs.mkdirSync(path.join(dir, '.claude/epics/feat/003.md'));

    const result = run('context.js');
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('Total Tasks:    5');
    expect(result.stdout).toContain('Pending:      2');
    expect(result.stdout).toContain('Could not read: 1');
    expect(result.stdout).toMatch(/003\.md - EISDIR/);
  });

  modeTest.each(['.claude/epics', '.claude/epics/feat', '.claude/epics/feat/sub'])(
    'an epic folder that cannot be read is named, exit 1: %s',
    (folder) => {
      epic();

      locked(folder, () => {
        const result = run('context.js');
        expect(result.status).toBe(1);
        expect(result.stdout).toContain(`${path.normalize(folder)} - EACCES`);
      });
    }
  );

  test.each([
    ['providers.github', { providers: { github: { owner: 'acme', repo: 'shop' } } }],
    ['github', { github: { owner: 'acme', repo: 'shop' } }]
  ])('context reads owner and repo from %s', (_, keys) => {
    write('.claude/config.json', JSON.stringify({ provider: 'github', ...keys }));

    const result = run('context.js');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('GitHub Owner:   acme');
    expect(result.stdout).toContain('GitHub Repo:    shop');
  });

  test('a broken config is "could not read", not "Not configured", exit 1', () => {
    write('.claude/config.json', '{ "provider": "github", }');

    const result = run('context.js');
    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/Provider: +could not read \(\.claude\/config\.json: /);
    expect(result.stdout).not.toContain('Not configured');
    expect(result.stdout).toContain('Quick Commands');
  });
});
