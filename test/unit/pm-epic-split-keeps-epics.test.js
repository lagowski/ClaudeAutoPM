/**
 * A second epic-split keeps the epics that exist (#1149). The script runs
 * without a terminal, so it cannot ask: it stops and writes nothing. The
 * plugin-pm source is ESM-scoped, so the synced CommonJS copy under
 * autopm/ (what ships) runs, as a child process.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const EPIC_SPLIT = path.join(__dirname, '..', '..', 'autopm/.claude/scripts/pm/epic-split.js');
const PRD = 'auth jwt login token docker postgres\n';
// chmod does not stop root, and Windows has no such modes
const testWithModes = process.getuid && process.getuid() !== 0 ? test : test.skip;

let project;

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-split-keeps-'));
  write('.claude/prds/feat.md', PRD);
});

afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

function at(rel) {
  return path.join(project, rel);
}

function write(rel, content) {
  fs.mkdirSync(path.dirname(at(rel)), { recursive: true });
  fs.writeFileSync(at(rel), content);
}

function read(rel) {
  return fs.readFileSync(at(rel), 'utf8');
}

function split() {
  const r = spawnSync(process.execPath, [EPIC_SPLIT, 'feat'], { cwd: project, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
}

/** Every folder and file below .claude/epics/, files with their bytes. */
function snapshot(rel = '.claude/epics') {
  const tree = {};
  for (const entry of fs.readdirSync(at(rel), { withFileTypes: true })) {
    const child = `${rel}/${entry.name}`;
    if (entry.isDirectory()) {
      tree[`${child}/`] = 'folder';
      Object.assign(tree, snapshot(child));
    } else {
      tree[child] = fs.readFileSync(at(child)).toString('base64');
    }
  }
  return tree;
}

/** First split, then a hand edit of the first epic. */
function splitAndEdit() {
  expect(split().status).toBe(0);
  const first = '.claude/epics/feat/01-auth_backend/epic.md';
  write(first, `${read(first)}\ngithub: https://github.com/acme/app/issues/7\n`);
}

describe('epic-split keeps the epics that exist (#1149)', () => {
  test('a second split changes nothing and exits 1', () => {
    splitAndEdit();
    const before = snapshot();

    const second = split();

    expect(snapshot()).toEqual(before);
    expect(second.status).toBe(1);
  });

  test('a PRD with one more line creates no new folder', () => {
    splitAndEdit();
    const before = snapshot();
    write('.claude/prds/feat.md', `${PRD}redis compose monitoring health\n`);

    const second = split();

    expect(snapshot()).toEqual(before);
    expect(second.status).toBe(1);
  });

  test('the error names the folders that exist and does not ask', () => {
    splitAndEdit();

    const { out } = split();

    expect(out).toContain('01-auth_backend, 02-infrastructure');
    expect(out).toContain('Nothing was changed');
    expect(out).toMatch(/move or delete/i);
    expect(out).not.toContain('Continue?');
  });

  test('a first split works in an empty project', () => {
    expect(split().status).toBe(0);
    expect(fs.existsSync(at('.claude/epics/feat/01-auth_backend/epic.md'))).toBe(true);
  });

  test('a first split works after prd-parse and keeps the parent epic.md', () => {
    write('.claude/epics/feat/epic.md', '# parent\n');
    write('.claude/epics/feat/notes.txt', 'notes\n');
    write('.claude/epics/feat/drafts/idea.md', 'idea\n');

    expect(split().status).toBe(0);

    expect(fs.existsSync(at('.claude/epics/feat/01-auth_backend/epic.md'))).toBe(true);
    expect(read('.claude/epics/feat/epic.md')).toBe('# parent\n');
  });

  test('a plain file in place of the epic folder is an error and is not changed', () => {
    write('.claude/epics/feat', 'not a folder\n');

    const { status, out } = split();

    expect(status).toBe(1);
    expect(out).toContain('Error:');
    expect(read('.claude/epics/feat')).toBe('not a folder\n');
  });

  // The folder itself (write and enter, no listing) and one epic in it (no access).
  testWithModes.each([
    ['the epic folder', '.claude/epics/feat', 0o300],
    ['one epic folder', '.claude/epics/feat/01-auth_backend', 0o000]
  ])('%s that cannot be read is an error and nothing is written', (_name, rel, mode) => {
    splitAndEdit();
    const before = snapshot();
    fs.chmodSync(at(rel), mode);
    let second;
    try {
      second = split();
    } finally {
      fs.chmodSync(at(rel), 0o755);
    }

    expect(snapshot()).toEqual(before);
    expect(second.status).toBe(1);
    expect(second.out).toContain('EACCES');
  });
});
