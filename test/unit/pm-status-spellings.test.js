/**
 * #1192: the overview commands read a quoted status, and in_progress, the same way.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const scripts = path.join(__dirname, '..', '..', 'autopm', '.claude', 'scripts', 'pm');

describe('PM status spellings (#1192)', () => {
  let dir;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-spellings-'));
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const write = (file, content) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  };
  const doc = (file, status) => write(file, `---\nname: ${path.basename(file, '.md')}\nstatus: ${status}\n---\n`);
  const shop = () => {
    write('.claude/epics/shop/epic.md', '---\nname: shop\nstatus: in_progress\n---\n');
    doc('.claude/epics/shop/001.md', '"closed"');
    doc('.claude/epics/shop/002.md', 'in_progress');
    doc('.claude/epics/shop/003.md', 'open');
  };
  const run = (script, ...args) => {
    const result = spawnSync(process.execPath, [path.join(scripts, script), ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, HOME: dir, USERPROFILE: dir }
    });
    expect(result.status).toBe(0);
    return result.stdout;
  };

  test('a quoted closed task is done in /pm:status, /pm:epic-status and /pm:epic-show', () => {
    shop();

    expect(run('status.js')).toContain('| Tasks | 3 | 1 | 1 | 1 | 0 |');
    expect(run('epic-status.js', 'shop')).toContain('1/3 done');
    expect(run('epic-show.js', 'shop')).toContain('Closed: 1');
  });

  test('/pm:in-progress lists an epic with status in_progress', () => {
    shop();
    // /pm:in-progress lists a task only when it has a progress file
    write('.claude/epics/shop/updates/002/progress.md', '---\ncompletion: 10%\n---\n');

    const out = run('in-progress.js');
    expect(out).toMatch(/\| shop \| epic \|/);
    expect(out).toContain('Total: 2 items in progress');
  });

  test('/pm:in-progress reads a quoted, upper-case epic status', () => {
    write('.claude/epics/shop/epic.md', '---\nname: shop\nstatus: "In_Progress"\n---\n');

    expect(run('in-progress.js')).toMatch(/\| shop \| epic \|/);
  });

  test('single quotes and a quoted PRD or epic status count as done in /pm:status', () => {
    doc('.claude/prds/a.md', '"completed"');
    doc('.claude/prds/b.md', '\'done\'');
    doc('.claude/epics/shop/epic.md', '"completed"');
    doc('.claude/epics/shop/001.md', '\'done\'');

    const out = run('status.js');
    expect(out).toContain('| PRDs | 2 | 0 | 0 | 2 | 0 |');
    expect(out).toContain('| Epics | 1 | 0 | 0 | 1 | 0 |');
    expect(out).toContain('| Tasks | 1 | 0 | 0 | 1 | 0 |');
  });

  test('/pm:epic-status shows closed, not "closed"', () => {
    shop();

    const out = run('epic-status.js', 'shop');
    expect(out).toContain('| 001 | 001 | closed |');
    expect(out).not.toContain('"closed"');
  });
});
