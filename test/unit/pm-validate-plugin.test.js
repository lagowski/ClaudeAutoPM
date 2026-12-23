/**
 * /pm:validate starts from the installed plugin and passes only what it has read (#1146).
 * Each case runs validate.js as a child process from a copy of the plugin's scripts
 * outside the repo, as a plugin is installed: no node_modules beside it.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const PASSED = 'All checks passed';
const GOOD = '---\nname: t\nstatus: open\nupdated: 2026-01-01T00:00:00Z\n---\n\n# T\n';
const task = (dependsOn) => GOOD.replace('status: open', `status: open\ndepends_on: ${dependsOn}`);

let tmp;
let script;
let project;

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-validate-plugin-'));
  fs.cpSync(path.join(ROOT, 'packages/plugin-pm/scripts'), path.join(tmp, 'scripts'), { recursive: true });
  script = path.join(tmp, 'scripts/pm/validate.js');
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

beforeEach(() => {
  project = fs.mkdtempSync(path.join(tmp, 'project-'));
  fs.mkdirSync(path.join(project, '.claude'));
});

function write(rel, content) {
  const file = path.join(project, '.claude', rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

/** Runs validate.js in the project; `strict` lets it find the repo's `yaml` package. */
function validate({ strict = false } = {}) {
  const env = { ...process.env };
  delete env.NODE_PATH;
  if (strict) env.NODE_PATH = path.join(ROOT, 'node_modules');
  const r = spawnSync(process.execPath, [script], { cwd: project, env, encoding: 'utf8' });
  const needsInput = (r.stdout.split('**NEEDS INPUT:**')[1] || '').split('\n').filter(l => l.startsWith('- '));
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, needsInput };
}

function expectOneFinding(r, pattern) {
  expect(r.stderr).toBe('');
  expect(r.needsInput).toEqual([expect.stringMatching(pattern)]);
  expect(r.stdout).not.toContain(PASSED);
  expect(r.status).toBe(0);
}

test('validate runs from a copy of the plugin alone', () => {
  write('prds/good.md', GOOD);
  const r = validate();
  expect(r.stderr).toBe('');
  expect(r.status).toBe(0);
  expect(r.stdout).toContain(PASSED);
});

describe('a file that cannot be read or parsed needs input', () => {
  test('broken YAML is named with the reason', () => {
    write('prds/broken.md', GOOD.replace('name: t', 'name: x: y: [z'));
    expectOneFinding(validate({ strict: true }), /\[\.claude\/prds\/broken\.md\] Cannot be checked: Invalid frontmatter: \S/);
  });

  test('a line that is no field is named without the yaml package too', () => {
    const content = '---\nname: t\n\nSome text\n\n---\nfooter\n';
    const file = write('prds/prose.md', content);
    expectOneFinding(validate(), /\[\.claude\/prds\/prose\.md\] Cannot be checked: Invalid frontmatter: \S/);
    expect(fs.readFileSync(file, 'utf8')).toBe(content);
  });

  test('a PRD path that is a folder is named', () => {
    write('prds/folder.md/x.txt', '');
    expectOneFinding(validate(), /\[\.claude\/prds\/folder\.md\] Cannot be checked: EISDIR/);
  });

  test('a PRD folder that cannot be listed is named', () => {
    write('prds', 'not a folder');
    expectOneFinding(validate(), /\[\.claude\/prds\] Cannot be checked: ENOTDIR/);
  });
});

describe('writes never damage a file', () => {
  test.each([
    ['LF line ends', '---\nname: t\nstatus: open\n'],
    ['CRLF line ends', '---\r\nname: t\r\nstatus: open\r\n']
  ])('an unclosed frontmatter is named and not written: %s', (_, content) => {
    const file = write('prds/unclosed.md', content);
    expectOneFinding(validate(), /\[\.claude\/prds\/unclosed\.md\] .*never closed/);
    expect(fs.readFileSync(file, 'utf8')).toBe(content);
  });

  test('an empty `updated:` is filled and the next field stays', () => {
    const file = write('prds/empty.md', '\n---\nname: t\nupdated:\nstatus: open\n---\nbody\n');
    expect(validate().stdout).toContain('1 auto-fixed, 0 needs input');
    expect(fs.readFileSync(file, 'utf8')).toMatch(/^\n---\nname: t\nupdated: \d{4}-\S+Z\nstatus: open\n---\nbody\n$/);
  });
});

describe('epics', () => {
  test('a split feature: the missing task is named, the parent folder is not', () => {
    write('epics/pay/meta.yaml', 'feature: pay\n');
    write('epics/pay/01-infra/epic.md', GOOD);
    write('epics/pay/01-infra/001.md', task('[099]'));
    expectOneFinding(validate(), /\[\.claude\/epics\/pay\/01-infra\/001\.md\] References missing task: 099$/);
  });

  test('a sub-epic with tasks but no epic.md is named beside a good one', () => {
    write('epics/pay/01-infra/epic.md', GOOD);
    write('epics/pay/02-api/001.md', GOOD);
    expectOneFinding(validate(), /\[\.claude\/epics\/pay\/02-api\] Missing epic\.md$/);
  });

  test('sub-epics are checked when the feature folder has its own epic.md', () => {
    write('epics/pay/epic.md', GOOD);
    write('epics/pay/01-infra/epic.md', GOOD);
    write('epics/pay/01-infra/001.md', task('[099]'));
    expectOneFinding(validate(), /pay\/01-infra\/001\.md\] References missing task: 099$/);
  });

  test('an empty epic folder is named', () => {
    fs.mkdirSync(path.join(project, '.claude/epics/empty'), { recursive: true });
    expectOneFinding(validate(), /\[\.claude\/epics\/empty\] Missing epic\.md$/);
  });

  test.each([
    ['bare', '[001]'],
    ['quoted', '["001"]'],
    ['empty', '[]']
  ])('depends_on that is satisfied gives no finding: %s', (_, dependsOn) => {
    write('epics/pay/epic.md', GOOD);
    write('epics/pay/001.md', GOOD);
    write('epics/pay/002.md', task(dependsOn));
    write('epics/pay/updates/001/stream-A.md', 'progress notes');
    for (const strict of [false, true]) {
      const r = validate({ strict });
      expect(r.needsInput).toEqual([]);
      expect(r.stdout).toContain(PASSED);
    }
  });
});
