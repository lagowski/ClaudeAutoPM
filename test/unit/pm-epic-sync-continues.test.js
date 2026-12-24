/**
 * epic-sync.sh finishes an epic that is only partly synced (#1182).
 * The scripts run as child processes against a stub gh that counts issues.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PM_DIR = path.join(__dirname, '..', '..', 'packages', 'plugin-pm', 'scripts', 'pm');
const SYNC = path.join(PM_DIR, 'epic-sync.sh');
const CREATE_TASKS = path.join(PM_DIR, 'epic-sync', 'create-task-issues.sh');

// The first issue is FAKE_GH_FIRST, or 101.
// FAKE_GH_FAIL_TITLE: creating that issue fails.
// FAKE_GH_KILL_TITLE: creating that issue terminates the script that runs gh.
// FAKE_GH_NO_REPO_AFTER=<n>: every `repo view` after the n-th fails.
const FAKE_GH = `#!/bin/bash
case "$1 $2" in
  "repo view") echo x >> "$FAKE_STATE/views"
    [[ -n "\${FAKE_GH_NO_REPO_AFTER:-}" && $(wc -l < "$FAKE_STATE/views") -gt \${FAKE_GH_NO_REPO_AFTER:-0} ]] && { echo "HTTP 502: Bad Gateway" >&2; exit 1; }
    echo "o/r"; exit 0 ;;
  "issue create") shift 2; title=""
    while [[ $# -gt 0 ]]; do [[ "$1" == --title ]] && title="$2"; shift; done
    [[ "$title" == "\${FAKE_GH_FAIL_TITLE:-}" ]] && { echo "HTTP 502: Bad Gateway" >&2; exit 1; }
    [[ "$title" == "\${FAKE_GH_KILL_TITLE:-}" ]] && { kill -TERM $PPID; exit 1; }
    n=$(( $(cat "$FAKE_STATE/count" 2>/dev/null || echo $(( \${FAKE_GH_FIRST:-101} - 1 ))) + 1 ))
    echo "$n" > "$FAKE_STATE/count"
    echo "$title" >> "$FAKE_STATE/titles"
    echo "https://github.com/o/r/issues/$n"; exit 0 ;;
esac
exit 0
`;

describe('epic-sync finishes an epic that is only partly synced', () => {
  let dir;
  let state;
  let bin;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-continues-'));
    state = path.join(dir, 'state');
    bin = path.join(dir, 'bin');
    [state, bin].forEach(d => fs.mkdirSync(d));
    fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const at = file => path.join(dir, '.claude', 'epics', file);
  const read = file => fs.readFileSync(at(file), 'utf8');
  const tasks = folder => fs.readdirSync(at(folder)).filter(name => /^\d.*\.md$/.test(name)).sort();
  const url = n => `github: https://github.com/o/r/issues/${n}\n`;

  function write(file, content) {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), content);
  }

  const epic = (name, front = '', body = '') =>
    write(`${name}/epic.md`, `---\nname: ${name}\n${front}---\n\n# Epic\n${body}`);
  const task = (file, title, front = '') =>
    write(file, `---\nname: ${title}\n${front}---\n\n# ${title}\n`);

  function shop() {
    epic('shop', '', '\n- [ ] 001\n- [ ] 002\n- [ ] 003\n');
    task('shop/001.md', 'One', 'depends_on: []\n');
    task('shop/002.md', 'Two', 'depends_on: [001]\n');
    task('shop/003.md', 'Three', 'depends_on: [001, 002]\n');
  }

  function titles() {
    const file = path.join(state, 'titles');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n') : [];
  }

  // Every file below .claude/epics with its content
  function snapshot(folder = '') {
    return fs.readdirSync(at(folder), { withFileTypes: true }).flatMap(entry => {
      const file = path.join(folder, entry.name);
      return entry.isDirectory() ? snapshot(file) : [[file, read(file)]];
    });
  }

  function run(script, args, env = {}) {
    return spawnSync('bash', [script, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        FAKE_STATE: state,
        ...env
      }
    });
  }

  const sync = (name, env) => run(SYNC, [name], env);

  test('a second run creates only the missing task issue', () => {
    shop();
    const first = sync('shop', { FAKE_GH_FAIL_TITLE: 'Two' });

    expect(first.status).toBe(1);
    expect(titles()).toEqual(['Epic: shop', 'One', 'Three']);

    const second = sync('shop');

    expect(second.stdout).not.toContain('epic already synced');
    expect(second.status).toBe(0);
    expect(titles()).toEqual(['Epic: shop', 'One', 'Three', 'Two']);
    expect(first.stdout).toContain('Run /pm:epic-sync shop again');
    expect(second.stdout).toContain('Continuing epic #101: 1 task left');
    expect(second.stdout).toContain('Tasks: 3 of 3 issues created');
  });

  test('after the second run every task has its name, its address and the new numbers', () => {
    shop();
    sync('shop', { FAKE_GH_FAIL_TITLE: 'Two' });
    sync('shop');

    expect(tasks('shop')).toEqual(['102.md', '103.md', '104.md']);
    expect(read('shop/102.md')).toContain(`name: One\ndepends_on: []\n${url(102)}`);
    expect(read('shop/104.md')).toContain(`name: Two\ndepends_on: [102]\n${url(104)}`);
    expect(read('shop/103.md')).toContain(`name: Three\ndepends_on: [102, 104]\n${url(103)}`);
    expect(read('shop/epic.md')).toContain(url(101));
    expect(read('shop/epic.md')).toContain('- [ ] #102\n- [ ] #104\n- [ ] #103\n');
  });

  test('a third run creates nothing, changes nothing and exits 0', () => {
    shop();
    sync('shop', { FAKE_GH_FAIL_TITLE: 'Two' });
    sync('shop');
    const before = snapshot();

    const third = sync('shop');

    expect(third.status).toBe(0);
    expect(third.stdout).toContain('already synced, nothing to do');
    expect(titles()).toHaveLength(4);
    expect(snapshot()).toEqual(before);
  });

  test('a new 004.md, and a new 001.md after the old one was renamed, each get one issue', () => {
    shop();
    expect(sync('shop').status).toBe(0);
    task('shop/001.md', 'New one');
    task('shop/004.md', 'Four', 'depends_on: [001]\n');

    const second = sync('shop');

    expect(second.status).toBe(0);
    expect(second.stdout).toContain('Continuing epic #101: 2 tasks left');
    expect(second.stdout).toContain('Tasks: 5 of 5 issues created');
    expect(titles().slice(4)).toEqual(['New one', 'Four']);
    expect(tasks('shop')).toEqual(['102.md', '103.md', '104.md', '105.md', '106.md']);
    expect(read('shop/102.md')).toContain('name: One\n');
    expect(read('shop/105.md')).toContain('name: New one\n');
    expect(read('shop/106.md')).toContain('depends_on: [105]\n');
    expect(read('shop/.task-mapping.txt').trim().split('\n').sort())
      .toEqual(['001 105', '002 103', '003 104', '004 106']);

    expect(sync('shop').status).toBe(0);
    expect(titles()).toHaveLength(6);
  });

  // 1 -> 2 and 2 -> 3: a second use of the first mapping would turn the right
  // depends_on: [2] into [3].
  test('numbers that are already right stay when issue and task numbers overlap', () => {
    epic('shop');
    task('shop/1.md', 'One');
    task('shop/2.md', 'Two', 'depends_on: [1]\n');
    const first = sync('shop', { FAKE_GH_FIRST: '1' });
    expect(first.status).toBe(0);
    expect(read('shop/3.md')).toContain('depends_on: [2]\n');

    task('shop/9.md', 'Nine', 'depends_on: [3]\n');

    expect(sync('shop').status).toBe(0);
    expect(tasks('shop')).toEqual(['2.md', '3.md', '4.md']);
    expect(read('shop/3.md')).toContain('depends_on: [2]\n');
    expect(read('shop/4.md')).toContain('depends_on: [3]\n');
  });

  test('1.md and 001.md are two tasks', () => {
    epic('shop');
    task('shop/001.md', 'Padded');
    task('shop/1.md', 'Plain');
    sync('shop', { FAKE_GH_KILL_TITLE: 'Plain' });

    expect(sync('shop').status).toBe(0);
    expect(titles()).toEqual(['Epic: shop', 'Padded', 'Plain']);
    expect(tasks('shop')).toEqual(['102.md', '103.md']);
  });

  describe('a named task', () => {
    beforeEach(() => {
      epic('shop');
      task('shop/001.md', 'One');
      task('shop/002-login.md', 'Login');
      task('shop/003.md', 'Three');
      expect(sync('shop', { FAKE_GH_FAIL_TITLE: 'Three' }).status).toBe(1);
    });

    test('has one issue after a failed run and a second run', () => {
      const second = sync('shop');

      expect(second.status).toBe(0);
      expect(second.stdout).toContain('Tasks: 3 of 3 issues created');
      expect(titles()).toEqual(['Epic: shop', 'One', 'Login', 'Three']);
      expect(tasks('shop')).toEqual(['002-login.md', '102.md', '104.md']);

      expect(sync('shop').stdout).toContain('already synced, nothing to do');
      expect(titles()).toHaveLength(4);
    });

    test('has one issue after a call of create-task-issues.sh by hand', () => {
      expect(run(CREATE_TASKS, ['shop', '101']).status).toBe(0);
      expect(titles()).toEqual(['Epic: shop', 'One', 'Login', 'Three']);
    });
  });

  test('after a run that is terminated during the second task, the next run finishes the epic', () => {
    shop();
    const first = sync('shop', { FAKE_GH_KILL_TITLE: 'Two' });

    expect(first.status).not.toBe(0);
    expect(titles()).toEqual(['Epic: shop', 'One']);
    expect(read('shop/epic.md')).toContain(url(101));

    expect(sync('shop').status).toBe(0);
    expect(titles()).toEqual(['Epic: shop', 'One', 'Two', 'Three']);
    expect(tasks('shop')).toEqual(['102.md', '103.md', '104.md']);
    expect(read('shop/103.md')).toContain('depends_on: [102]\n');
    expect(read('shop/104.md')).toContain('depends_on: [102, 103]\n');
  });

  // Every issue exists, but a later step could not read the repository.
  test.each(['2', '3'])('a run whose repo view fails after %s calls is finished by the next one', after => {
    shop();
    expect(sync('shop', { FAKE_GH_NO_REPO_AFTER: after }).status).not.toBe(0);
    expect(titles()).toHaveLength(4);

    expect(sync('shop').status).toBe(0);
    expect(titles()).toHaveLength(4);
    expect(tasks('shop')).toEqual(['102.md', '103.md', '104.md']);
    expect(read('shop/epic.md')).toContain('- [ ] #102\n- [ ] #103\n- [ ] #104\n');
  });

  test('when the repository cannot be read, no issue is created', () => {
    shop();
    const before = snapshot();

    const result = sync('shop', { FAKE_GH_NO_REPO_AFTER: '0' });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('could not read the repository');
    expect(titles()).toEqual([]);
    expect(snapshot()).toEqual(before);
  });

  test('when the address cannot be written to epic.md, no task is created and the address is named', () => {
    shop();
    const result = sync('shop', { FAKE_GH_NO_REPO_AFTER: '1' });

    expect(result.status).toBe(1);
    expect(titles()).toEqual(['Epic: shop']);
    expect(result.stdout).toContain('github: https://github.com/o/r/issues/101');
  });

  test('an epic.md address of another repository stops before any issue and changes no file', () => {
    shop();
    epic('shop', 'github: https://github.com/other/place/issues/7\n');
    const before = snapshot();

    const result = sync('shop');

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('other/place');
    expect(result.stdout).toContain('o/r');
    expect(titles()).toEqual([]);
    expect(snapshot()).toEqual(before);
  });

  test('the repository name is compared without case', () => {
    shop();
    epic('shop', 'github: https://github.com/O/R/issues/101\n');

    expect(sync('shop').status).toBe(0);
    expect(titles()).toEqual(['One', 'Two', 'Three']);
  });

  test('a task known only by the mapping, without an epic address, is refused', () => {
    shop();
    write('shop/.task-mapping.txt', '001 102\n');
    const before = snapshot();

    const result = sync('shop');

    expect(result.status).toBe(1);
    expect(result.stdout).toMatch(/already synced.*001\.md/);
    expect(titles()).toEqual([]);
    expect(snapshot()).toEqual(before);
  });

  describe('a split feature', () => {
    beforeEach(() => {
      for (const sub of ['pay/01-a', 'pay/02-b', 'pay/03-c']) {
        epic(sub);
        task(`${sub}/001.md`, `First of ${sub}`);
      }
      task('pay/02-b/002.md', 'Second of pay/02-b', 'depends_on: [001]\n');
    });

    test('with one partly synced part is finished by the next run', () => {
      expect(sync('pay', { FAKE_GH_FAIL_TITLE: 'Second of pay/02-b' }).status).toBe(1);
      const before = titles().length;

      const second = sync('pay');

      expect(second.status).toBe(0);
      expect(second.stdout).toContain('Skipping pay/01-a: already synced');
      expect(second.stdout).toContain('Feature sync complete: pay');
      expect(titles().slice(before)).toEqual(['Second of pay/02-b', 'Epic: pay/03-c', 'First of pay/03-c']);
      expect(tasks('pay/02-b')).toEqual(['104.md', '105.md']);
      expect(read('pay/02-b/105.md')).toContain('depends_on: [104]\n');
    });

    test('with a part in another repository stops before the first issue of any part', () => {
      epic('pay/03-c', 'github: https://github.com/other/place/issues/7\n');
      const before = snapshot();

      const result = sync('pay');

      expect(result.status).toBe(1);
      expect(result.stdout).toContain('other/place');
      expect(titles()).toEqual([]);
      expect(snapshot()).toEqual(before);
    });
  });
});
