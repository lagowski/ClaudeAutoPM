/**
 * epic-sync.sh keeps every task file and creates each issue once (#1159).
 * The scripts run as child processes against a stub gh that counts issues
 * from 1, and a stub mktemp that behaves as the macOS one.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const PM_DIR = path.join(__dirname, '..', '..', 'packages', 'plugin-pm', 'scripts', 'pm');
const SYNC = path.join(PM_DIR, 'epic-sync.sh');
const REFS = path.join(PM_DIR, 'epic-sync', 'update-references.sh');
const REAL_MKTEMP = execFileSync('/bin/sh', ['-c', 'command -v mktemp'], { encoding: 'utf8' }).trim();

// FAKE_GH_FAIL_TITLE: creating that issue fails.
// FAKE_GH_KILL_TITLE: creating that issue terminates the script that runs gh.
const FAKE_GH = `#!/bin/bash
case "$1 $2" in
  "repo view") echo "o/r"; exit 0 ;;
  "issue create") shift 2; title=""
    while [[ $# -gt 0 ]]; do [[ "$1" == --title ]] && title="$2"; shift; done
    [[ "$title" == "\${FAKE_GH_FAIL_TITLE:-}" ]] && { echo "boom" >&2; exit 1; }
    [[ "$title" == "\${FAKE_GH_KILL_TITLE:-}" ]] && { kill -TERM $PPID; exit 1; }
    n=$(( $(cat "$FAKE_STATE/count" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$FAKE_STATE/count"
    echo "$title" >> "$FAKE_STATE/titles"
    echo "https://github.com/o/r/issues/$n"; exit 0 ;;
esac
exit 0
`;

// macOS mktemp replaces only trailing X. Any other template names a literal
// file, which must not exist yet. A literal /tmp/ path is moved into the sandbox.
const FAKE_MKTEMP = `#!/bin/bash
last=""
for a in "$@"; do last="$a"; done
case "$last" in
  ""|-*|*XXXXXX) exec ${REAL_MKTEMP} "$@" ;;
esac
file="$last"
[[ "$file" == /tmp/* ]] && file="$TMPDIR/\${file#/tmp/}"
[[ -e "$file" ]] && { echo "mktemp: mkstemp failed on $last: File exists" >&2; exit 1; }
: > "$file"
echo "$file"
`;

describe('epic-sync keeps every task file and creates each issue once', () => {
  let dir;
  let tmp;
  let state;
  let bin;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-keeps-'));
    tmp = path.join(dir, 'tmp');
    state = path.join(dir, 'state');
    bin = path.join(dir, 'bin');
    [tmp, state, bin].forEach(d => fs.mkdirSync(d));
    fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'mktemp'), FAKE_MKTEMP, { mode: 0o755 });
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const at = file => path.join(dir, '.claude', 'epics', file);
  const exists = file => fs.existsSync(at(file));
  const read = file => fs.readFileSync(at(file), 'utf8');
  const list = folder => fs.readdirSync(at(folder)).sort();

  function write(file, content) {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), content);
  }

  const epic = name => write(`${name}/epic.md`, `---\nname: ${name}\n---\n\n# Epic\n`);
  const task = (file, title, front = '') => write(file, `---\nname: ${title}\n${front}---\n\n# ${title}\n`);

  const titles = () => {
    const file = path.join(state, 'titles');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : [];
  };

  function run(script, args, env = {}) {
    return spawnSync('bash', [script, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        TMPDIR: tmp,
        FAKE_STATE: state,
        ...env
      }
    });
  }

  const sync = (name, env) => run(SYNC, [name], env);

  function updateReferences(mapping) {
    fs.writeFileSync(path.join(dir, 'mapping.txt'), mapping);
    return run(REFS, ['shop', 'mapping.txt']);
  }

  const url = n => `github: https://github.com/o/r/issues/${n}\n`;

  test('a sync keeps every task file when issue numbers meet task numbers', () => {
    epic('shop');
    task('shop/1.md', 'Task one');
    task('shop/2.md', 'Task two', 'depends_on: [1]\n');
    task('shop/3.md', 'Task three', 'depends_on: [1, 2]\n');

    const result = sync('shop');

    expect(result.status).toBe(0);
    expect(list('shop')).toEqual(['.task-mapping.txt', '2.md', '3.md', '4.md', 'epic.md']);
    expect(read('shop/2.md')).toContain('name: Task one\n');
    expect(read('shop/3.md')).toContain('name: Task two\n');
    expect(read('shop/4.md')).toContain('name: Task three\n');
    expect(read('shop/2.md')).toContain(url(2));
    expect(read('shop/3.md')).toContain('depends_on: [2]\n');
    expect(read('shop/4.md')).toContain('depends_on: [2, 3]\n');
  });

  test('two files that swap numbers both keep their content', () => {
    task('shop/1.md', 'Task one');
    task('shop/2.md', 'Task two');

    expect(updateReferences('1 2\n2 1\n').status).toBe(0);
    expect(read('shop/2.md')).toContain('name: Task one\n');
    expect(read('shop/1.md')).toContain('name: Task two\n');
  });

  test('a file whose issue number is its own name stays', () => {
    task('shop/5.md', 'Task five');

    expect(updateReferences('5 5\n').status).toBe(0);
    expect(read('shop/5.md')).toContain(url(5));
  });

  describe.each([['with', true], ['without', false]])('a split feature %s a parent epic.md', (_, parent) => {
    beforeEach(() => {
      if (parent) epic('pay');
      for (const sub of ['pay/01-auth_backend', 'pay/02-auth_frontend']) {
        epic(sub);
        task(`${sub}/001.md`, `Task of ${sub}`);
      }
    });

    test('gives each task one issue and each sub-epic its address; a second run creates none', () => {
      const first = sync('pay');

      expect(first.status).toBe(0);
      expect(titles()).toEqual([
        'Epic: pay/01-auth_backend', 'Task of pay/01-auth_backend',
        'Epic: pay/02-auth_frontend', 'Task of pay/02-auth_frontend'
      ]);
      expect(list('pay/01-auth_backend')).toEqual(['.task-mapping.txt', '2.md', 'epic.md']);
      expect(list('pay/02-auth_frontend')).toEqual(['.task-mapping.txt', '4.md', 'epic.md']);
      expect(read('pay/01-auth_backend/2.md')).toContain(url(2));
      expect(read('pay/02-auth_frontend/4.md')).toContain(url(4));
      expect(read('pay/01-auth_backend/epic.md')).toContain(url(1));
      expect(read('pay/02-auth_frontend/epic.md')).toContain(url(3));

      const second = sync('pay');

      expect(second.status).toBe(0);
      expect(second.stdout).toContain('Skipping pay/01-auth_backend: already synced');
      expect(second.stdout).toContain('Skipping pay/02-auth_frontend: already synced');
      expect(titles()).toHaveLength(4);
    });

    test('when the second sub-epic fails, the next run syncs only that one', () => {
      const first = sync('pay', { FAKE_GH_FAIL_TITLE: 'Epic: pay/02-auth_frontend' });

      expect(first.status).toBe(1);
      expect(first.stdout).toContain('Sub-epic pay/02-auth_frontend failed');
      expect(titles()).toHaveLength(2);

      const second = sync('pay');

      expect(second.status).toBe(0);
      expect(titles().slice(2)).toEqual(['Epic: pay/02-auth_frontend', 'Task of pay/02-auth_frontend']);
    });
  });

  test('a parent with tasks of its own gets an issue, once', () => {
    epic('pay');
    task('pay/001.md', 'Parent task');
    epic('pay/01-api');
    task('pay/01-api/001.md', 'Api task');

    expect(sync('pay').status).toBe(0);
    expect(titles()).toEqual(['Epic: pay/01-api', 'Api task', 'Epic: pay', 'Parent task']);
    expect(read('pay/4.md')).toContain(url(4));

    const second = sync('pay');

    expect(second.status).toBe(0);
    expect(second.stdout).toContain('Skipping pay: already synced');
    expect(titles()).toHaveLength(4);
  });

  test('parent tasks without a parent epic.md stop the sync before any issue', () => {
    task('pay/001.md', 'Parent task');
    epic('pay/01-api');
    task('pay/01-api/001.md', 'Api task');

    const result = sync('pay');

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('Epic file not found: .claude/epics/pay/epic.md');
    expect(titles()).toEqual([]);
  });

  test('a half synced sub-epic stops the run; the next run finishes it and the others', () => {
    for (const sub of ['pay/01-a', 'pay/02-b', 'pay/03-c']) {
      epic(sub);
      task(`${sub}/001.md`, `First of ${sub}`);
    }
    task('pay/02-b/002.md', 'Second of pay/02-b');

    const first = sync('pay', { FAKE_GH_FAIL_TITLE: 'Second of pay/02-b' });

    expect(first.status).toBe(1);
    expect(first.stdout).toContain('Sub-epic pay/02-b failed');
    expect(titles()).not.toContain('Epic: pay/03-c');

    const before = titles().length;
    const second = sync('pay');

    expect(second.status).toBe(0);
    expect(second.stdout).toContain('Feature sync complete');
    expect(titles().slice(before)).toEqual(['Second of pay/02-b', 'Epic: pay/03-c', 'First of pay/03-c']);
  });

  test('an analysis file is not a task: no issue, not changed, not counted', () => {
    const analysis = '---\nissue: 1\n---\n\n# Parallel Work Analysis: Issue #001\n\nTask 001, depends on 001.\n';
    epic('shop');
    task('shop/001.md', 'Task one');
    write('shop/001-analysis.md', analysis);

    const result = sync('shop');

    expect(result.status).toBe(0);
    expect(titles()).toEqual(['Epic: shop', 'Task one']);
    expect(result.stdout).toContain('Tasks: 1 of 1 issues created');
    expect(read('shop/001-analysis.md')).toBe(analysis);
  });

  test('a named task file is still sent as a task and keeps its name', () => {
    epic('shop');
    task('shop/001.md', 'Task one');
    task('shop/002-login.md', 'Login');

    expect(sync('shop').status).toBe(0);
    expect(titles()).toEqual(['Epic: shop', 'Task one', 'Login']);
    expect(exists('shop/002-login.md')).toBe(true);
  });

  test('a target file that exists and is not renamed is not overwritten', () => {
    task('shop/001.md', 'Task one');
    write('shop/5.md', 'Someone else.\n');

    const result = updateReferences('001 5\n');

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('5.md already exists');
    expect(read('shop/001.md')).toBe('---\nname: Task one\n---\n\n# Task one\n');
    expect(read('shop/5.md')).toBe('Someone else.\n');
    expect(list('shop')).toEqual(['001.md', '5.md']);
  });

  test('a blocked rename also blocks the file that would take its name', () => {
    task('shop/1.md', 'Task one');
    task('shop/2.md', 'Task two');
    write('shop/3.md', 'Someone else.\n');

    expect(updateReferences('1 2\n2 3\n').status).toBe(1);
    expect(read('shop/1.md')).toContain('name: Task one\n');
    expect(read('shop/2.md')).toContain('name: Task two\n');
    expect(read('shop/3.md')).toBe('Someone else.\n');
    expect(list('shop')).toEqual(['1.md', '2.md', '3.md']);
  });

  test('a rename blocked after a failed create keeps every file, and a new run finishes the epic', () => {
    epic('shop');
    task('shop/1.md', 'Task one');
    task('shop/2.md', 'Task two', 'depends_on: [1]\n');
    task('shop/3.md', 'Task three', 'depends_on: [1, 2]\n');

    const first = sync('shop', { FAKE_GH_FAIL_TITLE: 'Task three' });

    expect(first.status).toBe(1);
    expect(first.stdout).not.toContain('Epic Sync Complete');
    expect(read('shop/1.md')).toContain('name: Task one\n');
    expect(read('shop/2.md')).toContain('name: Task two\n');
    expect(read('shop/3.md')).toContain('name: Task three\n');
    expect(read('shop/epic.md')).toContain(url(1));

    expect(sync('shop').status).toBe(0);
    expect(titles()).toEqual(['Epic: shop', 'Task one', 'Task two', 'Task three']);
    expect(list('shop')).toEqual(['.task-mapping.txt', '2.md', '3.md', '4.md', 'epic.md']);
    expect(read('shop/2.md')).toContain('name: Task one\n');
    expect(read('shop/3.md')).toContain('name: Task two\ndepends_on: [2]\n');
    expect(read('shop/4.md')).toContain('name: Task three\ndepends_on: [2, 3]\n');
  });

  describe('temp files', () => {
    beforeEach(() => {
      epic('shop');
      task('shop/001.md', 'Task one');
    });

    test('after a failed epic create, none is left and the next run works', () => {
      expect(sync('shop', { FAKE_GH_FAIL_TITLE: 'Epic: shop' }).status).not.toBe(0);
      expect(fs.readdirSync(tmp)).toEqual([]);

      const next = sync('shop');

      expect(next.stderr).not.toContain('mkstemp failed');
      expect(next.status).toBe(0);
      expect(fs.readdirSync(tmp)).toEqual([]);
    });

    // The old scripts left these literal names behind on macOS; a machine that
    // has them must be able to sync.
    test('a file left by the old templates does not block a sync', () => {
      const left = ['doc-comment-XXXXXX.md', 'epic-body-XXXXXX.md', 'task-body-XXXXXX.md'];
      left.forEach(name => fs.writeFileSync(path.join(tmp, name), 'old\n'));

      const result = sync('shop');

      expect(result.stderr).not.toContain('mkstemp failed');
      expect(result.status).toBe(0);
      expect(fs.readdirSync(tmp).sort()).toEqual(left);
    });

    test('after a failed task create, none is left', () => {
      expect(sync('shop', { FAKE_GH_FAIL_TITLE: 'Task one' }).status).toBe(1);
      expect(fs.readdirSync(tmp)).toEqual([]);
    });

    test('a run that is terminated during a task create leaves none', () => {
      expect(sync('shop', { FAKE_GH_KILL_TITLE: 'Task one' }).status).not.toBe(0);
      expect(fs.readdirSync(tmp)).toEqual([]);
    });
  });
});
