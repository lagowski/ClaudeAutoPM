/**
 * epic-sync creates the labels it needs before the first issue (#1173).
 * The scripts run as child processes against a stub gh that keeps the labels of
 * a repository and, as the real one, refuses an issue with an unknown label.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PM_DIR = path.join(__dirname, '..', '..', 'packages', 'plugin-pm', 'scripts', 'pm');
const SYNC = path.join(PM_DIR, 'epic-sync.sh');
const CREATE_EPIC = path.join(PM_DIR, 'epic-sync', 'create-epic-issue.sh');
const CREATE_TASKS = path.join(PM_DIR, 'epic-sync', 'create-task-issues.sh');

const DEFAULT_LABELS = [
  'bug', 'documentation', 'duplicate', 'enhancement', 'good first issue',
  'help wanted', 'invalid', 'question', 'wontfix'
];

// FAKE_GH_FAIL_LIST=<n>: the n-th `label list` and every later one fails.
// FAKE_GH_FAIL_LABEL: creating that label is refused.
// FAKE_GH_RACE_LABEL: another process creates that label just before we do.
const FAKE_GH = `#!/bin/bash
has() { grep -Fixq -- "$1" "$FAKE_STATE/labels"; }
echo "$*" >> "$FAKE_STATE/calls"
case "$1 $2" in
  "repo view") echo "o/r" ;;
  "label list")
    n=$(grep -c '^label list' "$FAKE_STATE/calls")
    [[ -n "\${FAKE_GH_FAIL_LIST:-}" && $n -ge \${FAKE_GH_FAIL_LIST:-0} ]] && { echo "HTTP 502: Bad Gateway" >&2; exit 1; }
    cat "$FAKE_STATE/labels" ;;
  "label create")
    [[ "$3" == "\${FAKE_GH_FAIL_LABEL:-}" ]] && { echo "HTTP 403: Resource not accessible" >&2; exit 1; }
    [[ "$3" == "\${FAKE_GH_RACE_LABEL:-}" ]] && echo "$3" >> "$FAKE_STATE/labels"
    has "$3" && { echo "label with name \\"$3\\" already exists; use --force to update its color and description" >&2; exit 1; }
    echo "$3" >> "$FAKE_STATE/labels"; echo "$3" >> "$FAKE_STATE/created"
    echo "Label created" ;;
  "issue create") shift 2; title=""
    while [[ $# -gt 0 ]]; do
      case "$1" in
        --title) title="$2"; shift ;;
        --label) has "$2" || { echo "could not add label: '$2' not found" >&2; exit 1; }; shift ;;
      esac
      shift
    done
    echo "$title" >> "$FAKE_STATE/titles"
    echo "https://github.com/o/r/issues/$(( 100 + $(wc -l < "$FAKE_STATE/titles") ))" ;;
esac
exit 0
`;

describe('epic-sync creates the labels it needs', () => {
  let dir;
  let state;
  let bin;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-labels-'));
    state = path.join(dir, 'state');
    bin = path.join(dir, 'bin');
    [state, bin].forEach(d => fs.mkdirSync(d));
    fs.writeFileSync(path.join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
    repoLabels(DEFAULT_LABELS);
    epic('shop');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const at = file => path.join(dir, '.claude', 'epics', file);
  const read = file => fs.readFileSync(at(file), 'utf8');
  const repoLabels = labels => fs.writeFileSync(path.join(state, 'labels'), labels.map(l => `${l}\n`).join(''));

  function epic(name) {
    fs.mkdirSync(at(name), { recursive: true });
    fs.writeFileSync(at(`${name}/epic.md`), `---\nname: ${name}\n---\n\n# Epic\n`);
    for (const n of ['001', '002']) {
      fs.writeFileSync(at(`${name}/${n}.md`), `---\nname: t\n---\n\n# Task ${n} of ${name}\n`);
    }
  }

  function lines(file) {
    const full = path.join(state, file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8').trim().split('\n') : [];
  }
  const created = () => lines('created');
  const issues = () => lines('titles');

  function run(script, args, env = {}) {
    return spawnSync('bash', [script, ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, FAKE_STATE: state, ...env }
    });
  }

  const SHOP_ISSUES = ['Epic: shop', 'Task 001 of shop', 'Task 002 of shop'];

  test('a repository with default labels can be synced', () => {
    const result = run(SYNC, ['shop']);

    expect(result.stderr).not.toContain('could not add label');
    expect(result.status).toBe(0);
    expect(issues()).toEqual(SHOP_ISSUES);
    expect(created()).toEqual(['epic', 'feature', 'task', 'epic:shop']);
  });

  test('only a missing label is created, and none is changed', () => {
    repoLabels([...DEFAULT_LABELS, 'epic', 'feature', 'task']);

    expect(run(SYNC, ['shop']).status).toBe(0);
    expect(created()).toEqual(['epic:shop']);
    expect(lines('calls').join('\n')).not.toMatch(/--force|label edit/);
  });

  test('a label in another case is the same label', () => {
    repoLabels([...DEFAULT_LABELS, 'Epic', 'feature', 'task']);

    expect(run(SYNC, ['shop']).status).toBe(0);
    expect(created()).toEqual(['epic:shop']);
    expect(lines('calls')).not.toContain('label create epic');
  });

  test('a label that only contains the name is another label', () => {
    repoLabels([...DEFAULT_LABELS, 'my epic', 'feature', 'task', 'epic:shop-2']);

    expect(run(SYNC, ['shop']).status).toBe(0);
    expect(created()).toEqual(['epic', 'epic:shop']);
  });

  test('a refused label stops the sync before the first issue, and the next run syncs everything', () => {
    const before = read('shop/epic.md');
    const first = run(SYNC, ['shop'], { FAKE_GH_FAIL_LABEL: 'epic:shop' });

    expect(first.status).toBe(1);
    expect(first.stderr).toContain('HTTP 403: Resource not accessible');
    expect(first.stderr).toContain("label 'epic:shop'");
    expect(issues()).toEqual([]);
    expect(read('shop/epic.md')).toBe(before);

    expect(run(SYNC, ['shop']).status).toBe(0);
    expect(issues()).toEqual(SHOP_ISSUES);
  });

  test('when the labels cannot be read, neither a label nor an issue is created', () => {
    const result = run(SYNC, ['shop'], { FAKE_GH_FAIL_LIST: '1' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('HTTP 502: Bad Gateway');
    expect(created()).toEqual([]);
    expect(issues()).toEqual([]);
  });

  test('a label that another process creates at the same time counts as done', () => {
    expect(run(SYNC, ['shop'], { FAKE_GH_RACE_LABEL: 'epic:shop' }).status).toBe(0);
    expect(issues()).toEqual(SHOP_ISSUES);
  });

  test('each part of a split feature gets its own label', () => {
    epic('pay/01-auth');
    epic('pay/02-card');

    expect(run(SYNC, ['pay']).status).toBe(0);
    expect(created()).toEqual(['epic', 'feature', 'task', 'epic:pay/01-auth', 'epic:pay/02-card']);
    expect(issues()).toHaveLength(6);
  });

  test('create-epic-issue.sh prints only the issue number on stdout', () => {
    const result = run(CREATE_EPIC, ['shop']);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('101\n');
    expect(created()).toContain('epic:shop');
  });

  test('create-task-issues.sh on its own creates its labels and prints only the mapping path', () => {
    const result = run(CREATE_TASKS, ['shop', '7']);

    expect(result.status).toBe(0);
    expect(result.stdout).toBe('.claude/epics/shop/.task-mapping.txt\n');
    expect(created()).toEqual(['task', 'epic:shop']);
    expect(issues()).toHaveLength(2);
  });

  // The epic issue exists by then: without its address in epic.md the next run
  // would create a second one.
  test('labels that cannot be read after the epic issue was created never lead to a second epic issue', () => {
    const first = run(SYNC, ['shop'], { FAKE_GH_FAIL_LIST: '2' });

    expect(first.status).toBe(1);
    expect(issues()).toEqual(['Epic: shop']);
    expect(read('shop/epic.md')).toContain('github: https://github.com/o/r/issues/101\n');

    expect(run(SYNC, ['shop']).status).toBe(1);
    expect(issues()).toEqual(['Epic: shop']);
  });
});
