/**
 * An issue started with /pm:issue-start --analyze can be synced with
 * /pm:issue-sync, also when its task lies in a sub-epic (#1158).
 *
 * The scripts run as child processes in a made-up git project with a stub `gh`.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PLUGIN = path.resolve(__dirname, '../../packages/plugin-pm');
const PM = path.join(PLUGIN, 'scripts/pm');
const EPICS = '.claude/epics';
const SPLIT = `${EPICS}/pay/01-auth_backend`;

const GH_STUB = `#!/bin/sh
case "$1 $2" in
  'auth status'|'issue edit') exit 0 ;;
  'issue view')
    case "$*" in
      *'title,body,labels'*) echo '{"title":"Cart","body":"The cart","labels":[]}' ;;
      *'--json state'*) echo OPEN ;;
      *'--json title'*) echo Cart ;;
      *) exit 1 ;;
    esac ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`;

const task = (github = '') => `---\nname: Cart\nstatus: open\n${github}---\n\n# Cart\n`;

describe('/pm:issue-start --analyze, then /pm:issue-sync', () => {
  let tmp;
  let project;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-start-sync-'));
    project = path.join(tmp, 'project');
    fs.mkdirSync(project);
    fs.mkdirSync(path.join(tmp, 'bin'));
    fs.writeFileSync(path.join(tmp, 'bin/gh'), GH_STUB, { mode: 0o755 });
    spawnSync('git', ['init', '-q'], { cwd: project });
    spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/shop.git'], { cwd: project });
  });

  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const at = (file) => path.join(project, file);
  const read = (file) => fs.readFileSync(at(file), 'utf8');

  function write(file, content) {
    fs.mkdirSync(path.dirname(at(file)), { recursive: true });
    fs.writeFileSync(at(file), content);
  }

  /** Every file under .claude, sorted. */
  const files = () =>
    fs.readdirSync(at('.claude'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(project, path.join(entry.parentPath, entry.name)))
      .sort();

  function run(command, args, input = '') {
    const result = spawnSync(command, args, {
      cwd: project,
      input,
      encoding: 'utf8',
      env: { ...process.env, HOME: tmp, PATH: `${path.join(tmp, 'bin')}:${process.env.PATH}` }
    });
    return { status: result.status, output: result.stdout + result.stderr, stdout: result.stdout };
  }

  const start = (id) => run(process.execPath, [path.join(PM, 'issue-start.cjs'), id, '--analyze']);
  const preflight = (id) => run('bash', [path.join(PM, 'issue-sync/preflight-validation.sh'), id]);
  /** Run shell text; it goes in on stdin, so no command line is built from it. */
  const shell = (script) => run('bash', ['-s'], script);
  const inProgress = () => run(process.execPath, [path.join(PM, 'in-progress.js')]).stdout;

  function expectOk(result) {
    expect({ status: result.status, output: result.status === 0 ? '' : result.output }).toEqual({ status: 0, output: '' });
    return result.stdout;
  }

  function splitFeature() {
    write(`${EPICS}/pay/epic.md`, '---\nname: pay\n---\n');
    write(`${SPLIT}/epic.md`, '---\nname: auth backend\n---\n');
  }

  test('an issue started with --analyze passes the issue-sync preflight', () => {
    write(`${EPICS}/shop/1201.md`, task());

    expectOk(start('1201'));
    const output = expectOk(preflight('1201'));

    expect(output).toMatch(/^Epic: shop$/m);
    expect(output).toMatch(/^Progress File: \.claude\/epics\/shop\/updates\/1201\/progress\.md$/m);
    expect(output).toMatch(/^Current Completion: 0%$/m);
    expect(output).toMatch(/^Last Sync: *$/m);
    expect(read(`${EPICS}/shop/updates/1201/progress.md`))
      .toMatch(/^---\nissue: 1201\nstarted: \d{4}-\d\d-\d\dT[\d:.]+Z\nlast_sync: *\ncompletion: 0%\n---\n\n\S/);
  });

  test('the same run passes for a task in a sub-epic, and writes nothing in the parent', () => {
    splitFeature();
    write(`${SPLIT}/1201.md`, task());

    expectOk(start('1201'));
    expect(expectOk(preflight('1201'))).toMatch(/^Epic: pay\/01-auth_backend$/m);

    expect(files()).toEqual([
      '.claude/active-work.json',
      `${SPLIT}/1201-analysis.md`,
      `${SPLIT}/1201.md`,
      `${SPLIT}/epic.md`,
      `${SPLIT}/updates/1201/progress.md`,
      `${SPLIT}/updates/1201/stream-1.md`,
      `${SPLIT}/updates/1201/stream-2.md`,
      `${EPICS}/pay/epic.md`
    ].sort());
  });

  test.each([['shop'], ['pay/01-auth_backend']])('in-progress lists an issue started in %s', (epic) => {
    splitFeature();
    write(`${EPICS}/${epic}/1201.md`, task());

    expectOk(start('1201'));
    expect(inProgress()).toContain(`| 1201 | Cart | task | ${epic} |`);
  });

  test('a second start keeps the notes and says so', () => {
    write(`${EPICS}/shop/001.md`, task());
    expect(expectOk(start('001'))).not.toContain('kept');

    const kept = ['stream-1.md', 'progress.md'].map((name) => `${EPICS}/shop/updates/001/${name}`);
    for (const file of kept) fs.appendFileSync(at(file), '- my notes\n');
    const before = kept.map(read);

    const output = expectOk(start('001'));
    expect(kept.map(read)).toEqual(before);
    expect(output).toMatch(/stream-1\.md.*kept/);
    expect(output).toMatch(/progress\.md.*kept/);
  });

  test('an analysis without streams still gets a progress.md', () => {
    write(`${EPICS}/shop/1201.md`, task());
    write(`${EPICS}/shop/1201-analysis.md`, '# My own analysis\n');

    expectOk(start('1201'));
    expectOk(preflight('1201'));
  });

  test('a number in two epics stops the start: both files are named, none is written', () => {
    write(`${EPICS}/a/001.md`, task());
    write(`${EPICS}/b/001.md`, task());
    const before = files();

    const result = start('001');
    expect(result.status).toBe(1);
    expect(result.output).toContain(`${EPICS}/a/001.md`);
    expect(result.output).toContain(`${EPICS}/b/001.md`);
    expect(files()).toEqual(before);
  });

  test.each([['shop'], ['pay/01-auth_backend']])('a task in %s is found through its github address', (epic) => {
    splitFeature();
    write(`${EPICS}/${epic}/login.md`, task('github: https://github.com/acme/shop/issues/1201\n'));

    expectOk(start('1201'));
    expect(expectOk(preflight('1201'))).toContain(`Epic: ${epic}\n`);
  });

  test('an archived epic does not make a number ambiguous', () => {
    write(`${EPICS}/archived/old/epic.md`, '---\nname: old\n---\n');
    write(`${EPICS}/archived/old/001.md`, task());
    write(`${EPICS}/archived/old/updates/001/progress.md`, '---\nissue: 001\ncompletion: 100%\n---\n');
    write(`${EPICS}/shop/001.md`, task());

    expectOk(start('001'));
    expect(expectOk(preflight('001'))).toMatch(/^Epic: shop$/m);
  });

  test('the preflight stops when two epics hold updates for the issue, and names both folders', () => {
    for (const dir of [`${EPICS}/a`, SPLIT]) {
      write(`${dir}/updates/1201/progress.md`, '---\nissue: 1201\ncompletion: 0%\n---\n');
    }

    const result = preflight('1201');
    expect(result.status).not.toBe(0);
    expect(result.output).toContain(`${EPICS}/a/updates/1201`);
    expect(result.output).toContain(`${SPLIT}/updates/1201`);
    expect(result.output).not.toContain('Ready to sync');
  });

  test('the preflight still fails when there are no updates', () => {
    write(`${EPICS}/shop/1201.md`, task());

    const result = preflight('1201');
    expect(result.status).not.toBe(0);
    expect(result.output).toContain('No local updates found for issue #1201');
  });

  // root reads every folder, so there is nothing to test then
  (process.getuid?.() === 0 ? test.skip : test)('the preflight says when it could not read an epic folder', () => {
    write(`${EPICS}/shop/updates/1201/progress.md`, '---\nissue: 1201\n---\n');
    fs.chmodSync(at(`${EPICS}/shop`), 0o000);
    try {
      const result = preflight('1201');
      expect(result.status).not.toBe(0);
      expect(result.output).toContain('Could not read every folder in .claude/epics');
      expect(result.output).not.toContain('No local updates found');
    } finally {
      fs.chmodSync(at(`${EPICS}/shop`), 0o755);
    }
  });

  describe('the shell blocks in the command files', () => {
    /** The first bash block of a command file that holds the marker. */
    function block(command, marker) {
      const text = fs.readFileSync(path.join(PLUGIN, 'commands', command), 'utf8');
      const found = [...text.matchAll(/^( *)```bash\n([\s\S]*?)^ *```$/gm)].map((m) => m[2]).find((b) => b.includes(marker));
      if (!found) throw new Error(`${command} has no bash block with: ${marker}`);
      return found;
    }

    test('step 3 of issue-start creates the progress.md that the script creates, and keeps it', () => {
      splitFeature();
      write(`${SPLIT}/1201.md`, task());
      const step3 = `task_file=${SPLIT}/1201.md\nISSUE_NUMBER=1201\n${block('issue-start.md', 'progress.md')}`;
      const progress = `${SPLIT}/updates/1201/progress.md`;
      const withoutTime = () => read(progress).replace(/^started: .*$/m, 'started: T');

      expectOk(shell(step3));
      expect(expectOk(preflight('1201'))).toMatch(/^Epic: pay\/01-auth_backend$/m);
      const fromCommand = withoutTime();

      fs.appendFileSync(at(progress), '- my notes\n');
      expectOk(shell(step3));
      expect(read(progress)).toContain('- my notes\n');

      fs.rmSync(at(progress));
      expectOk(start('1201'));
      expect(withoutTime()).toBe(fromCommand);
    });

    test('issue-start takes the folder of the task file as the epic name', () => {
      const text = fs.readFileSync(path.join(PLUGIN, 'commands/issue-start.md'), 'utf8');
      const line = text.match(/`(epic_name=\$\(.*\))`/)[1];
      const name = (file) => shell(`task_file=${file}\n${line}\necho "$epic_name"`).stdout.trim();

      expect(name(`${SPLIT}/1201.md`)).toBe('pay/01-auth_backend');
      expect(name(`${EPICS}/shop/1201.md`)).toBe('shop');
    });

    test('the Quick Check of issue-sync finds the updates at any depth', () => {
      const check = block('issue-sync.md', 'Verify issue updates exist').replaceAll('$ARGUMENTS', '1201');
      write(`${EPICS}/shop/1201.md`, task());
      expect(shell(check).stdout).toContain('❌ No updates for issue #1201');

      write(`${SPLIT}/updates/1201/progress.md`, '---\nissue: 1201\n---\n');
      expect(shell(check).stdout.trim()).toBe(`${SPLIT}/updates/1201/progress.md`);
    });
  });
});
