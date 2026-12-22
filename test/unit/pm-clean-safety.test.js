/**
 * pm clean must never delete user files (#1108).
 * - log matching is by exact extension/name, not an unanchored regex
 * - --dry-run changes nothing on disk
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT = path.resolve(__dirname, '../../packages/plugin-pm/scripts/pm/clean.js');
const ProjectCleaner = require(SCRIPT);
const OLD = new Date('2020-01-01T00:00:00Z');

function write(root, rel, content = 'x') {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
  fs.utimesSync(p, OLD, OLD);
  return p;
}

function snapshot(root) {
  const out = {};
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir).sort()) {
      const p = path.join(dir, f);
      const rel = path.relative(root, p);
      if (fs.statSync(p).isDirectory()) {
        out[rel + '/'] = null;
        walk(p);
      } else {
        out[rel] = fs.readFileSync(p, 'utf8');
      }
    }
  };
  walk(root);
  return out;
}

describe('pm clean safety (#1108)', () => {
  let root;
  let cwd;
  let logSpy;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-clean-'));
    cwd = process.cwd();
    process.chdir(root);
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    process.chdir(cwd);
    logSpy.mockRestore();
    fs.rmSync(root, { recursive: true, force: true });
  });

  test('pm clean keeps user files whose name only contains log', async () => {
    write(root, '.claude/prds/backlog.md');
    write(root, '.claude/prds/user-login.md');
    write(root, '.claude/logs/old.log');

    const cleaned = await new ProjectCleaner().cleanOldLogs(7);

    expect(cleaned).toBe(1);
    expect(fs.existsSync('.claude/prds/backlog.md')).toBe(true);
    expect(fs.existsSync('.claude/prds/user-login.md')).toBe(true);
    expect(fs.existsSync('.claude/logs/old.log')).toBe(false);
  });

  test('pm clean --dry-run changes nothing on disk', () => {
    write(root, '.claude/prds/backlog.md');
    write(root, '.claude/prds/user-login.md');
    write(root, '.claude/prds/done.md', 'status: implemented\n');
    write(root, '.claude/epics/e.md', 'status: completed\n');
    write(root, '.claude/issues/1.md');
    write(root, '.claude/logs/old.log');
    write(root, '.claude/tmp/a.tmp');
    write(root, '.claude/completed-work.json',
      JSON.stringify({ issues: [{ id: 1, completedAt: '2020-01-01' }], epics: [] }));
    fs.mkdirSync(path.join(root, '.claude/empty'), { recursive: true });
    const before = snapshot(root);

    execFileSync(process.execPath, [SCRIPT, '--dry-run'], { cwd: root, stdio: 'pipe' });

    expect(snapshot(root)).toEqual(before);
    expect(fs.existsSync(path.join(root, '.claude/archive'))).toBe(false);
  });

  function seedProject() {
    write(root, '.claude/prds/backlog.md');
    write(root, '.claude/prds/done.md', 'status: implemented\n');
    write(root, '.claude/epics/e.md', 'status: completed\n');
    write(root, '.claude/issues/1.md');
    write(root, '.claude/logs/old.log');
    write(root, '.claude/completed-work.json', JSON.stringify({
      issues: [{ id: 1, completedAt: '2020-01-01' }, { id: 2, completedAt: new Date().toISOString() },
        { id: 3, completedAt: new Date().toISOString() }],
      epics: [{ id: 'a' }, { id: 'b' }]
    }));
    fs.mkdirSync(path.join(root, '.claude/empty/nested'), { recursive: true });
  }

  test('pm clean --dry-run through run() changes nothing on disk', async () => {
    seedProject();
    const before = snapshot(root);

    const stats = await new ProjectCleaner().run(['--dry-run', '--days=1']);

    expect(stats.archivedIssues).toBe(1);
    expect(stats.cleanedLogs).toBe(1);
    expect(snapshot(root)).toEqual(before);
    expect(logSpy.mock.calls.flat().join('\n')).toMatch(/\[dry run\] would delete .*old\.log/);
  });

  test('a real cleanProject archives completed work and keeps user files', async () => {
    seedProject();

    const stats = await new ProjectCleaner().cleanProject({ maxCompleted: 1 });

    expect(stats).toMatchObject({ archivedIssues: 1, archivedEpics: 1, archivedPrds: 1, cleanedLogs: 1 });
    expect(fs.existsSync('.claude/archive/issues/1.md')).toBe(true);
    expect(fs.existsSync('.claude/archive/epics/e.md')).toBe(true);
    expect(fs.existsSync('.claude/archive/prds/done.md')).toBe(true);
    expect(fs.existsSync('.claude/prds/backlog.md')).toBe(true);
    expect(fs.existsSync('.claude/empty')).toBe(false);
    const work = JSON.parse(fs.readFileSync('.claude/completed-work.json', 'utf8'));
    expect(work.issues.map(i => i.id)).toEqual([2]);
    expect(work.epics.map(e => e.id)).toEqual(['a']);
    const archived = JSON.parse(fs.readFileSync('.claude/archive/issues-archive.json', 'utf8'));
    expect(archived.map(i => i.id)).toEqual([1, 3]);
  });

  test('a real run removes old .log, .tmp, .swp, .DS_Store and archives a big .log', async () => {
    write(root, '.claude/logs/old.log');
    write(root, '.claude/a.tmp');
    write(root, '.claude/b.swp');
    write(root, '.claude/.DS_Store');
    write(root, '.claude/logs/big.log', 'x'.repeat(1024 * 1024 + 1));
    write(root, '.claude/prds/backlog.md');

    const cleaner = new ProjectCleaner();
    cleaner.ensureArchiveDir();
    const cleaned = await cleaner.cleanOldLogs(7);

    expect(cleaned).toBe(5);
    for (const f of ['logs/old.log', 'a.tmp', 'b.swp', '.DS_Store', 'logs/big.log']) {
      expect(fs.existsSync(path.join('.claude', f))).toBe(false);
    }
    expect(fs.existsSync('.claude/archive/logs/big.log')).toBe(true);
    expect(fs.existsSync('.claude/prds/backlog.md')).toBe(true);
  });
});
