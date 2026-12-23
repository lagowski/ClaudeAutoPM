/**
 * prd-new and the template scripts in a marketplace install: the plugin's own
 * folder, and no global claude-autopm package (#1157).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const PLUGIN = path.join(ROOT, 'packages', 'plugin-pm');
const STACK = /^\s+at /m;
// What real-install-gate.test.js reads as a script that never got going.
const CRASH = /Cannot find (module|package)|MODULE_NOT_FOUND|SyntaxError|Cannot find [\w-]+ module/;

let tmp;
let scripts;
let project;
let globalRoot;
let env;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-prd-new-'));
  scripts = path.join(tmp, 'plugin', 'scripts');
  project = path.join(tmp, 'project');
  globalRoot = path.join(tmp, 'global');
  const bin = path.join(tmp, 'bin');
  fs.cpSync(path.join(PLUGIN, 'scripts'), scripts, { recursive: true });
  for (const dir of [project, globalRoot, bin]) fs.mkdirSync(dir);
  fs.writeFileSync(path.join(bin, 'npm'),
    `#!/bin/sh\nif [ "$1" = "root" ]; then echo "${globalRoot}"; fi\n`, { mode: 0o755 });
  env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}` };
});

afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

function node(args, input = '') {
  const r = spawnSync(process.execPath, args, { cwd: project, env, encoding: 'utf8', input, timeout: 20000 });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

const script = name => path.join(scripts, 'pm', name);

// Runs code against PrdCreator; `answers` are what the wizard's questions get.
function prdCreator(code, answers = []) {
  return node(['-e', `
    const answers = ${JSON.stringify(answers)};
    require('readline').createInterface = () => ({
      question: (q, cb) => { process.stdout.write(q + '\\n'); cb(answers.shift() || ''); },
      close() {}
    });
    process.stdin.isTTY = true;
    const PrdCreator = require(${JSON.stringify(script('prd-new.js'))});
    const creator = new PrdCreator();
    ${code}
  `]);
}

function expectOneClearLine({ code, out }) {
  expect(out).not.toMatch(STACK);
  expect(out).not.toMatch(CRASH);
  expect(out.trim().split('\n')).toEqual([expect.stringContaining('npm package claude-autopm')]);
  expect(code).toBe(1);
}

test('prd-new starts from a copy of the plugin alone', () => {
  const { code, out } = node([script('prd-new.js'), 'foo']);
  expect(out).toContain('requires an interactive terminal');
  expect(out).not.toMatch(STACK);
  expect(out).not.toMatch(CRASH);
  expect(code).toBe(1);
});

describe('without the template engine', () => {
  test('template-list.js says templates need the package', () => {
    expectOneClearLine(node([script('template-list.js')]));
  });

  test('template-new.js says templates need the package', () => {
    expectOneClearLine(node([script('template-new.js'), 'prd', 'mine']));
  });

  test('prd-new --template says templates need the package', () => {
    expectOneClearLine(prdCreator("creator.run(['foo', '--template', 'api-feature']);"));
    expect(fs.existsSync(path.join(project, '.claude'))).toBe(false);
  });

  test('the wizard skips the template question and creates the PRD', () => {
    const { code, out } = prdCreator('creator.run([]);', ['foo']);
    expect(out).not.toContain('Select template');
    expect(code).toBe(0);
    expect(fs.existsSync(path.join(project, '.claude', 'prds', 'foo.md'))).toBe(true);
  });
});

test('template-list.js works with the engine in the global npm folder', () => {
  const lib = path.join(globalRoot, 'claude-autopm', 'lib');
  fs.mkdirSync(lib, { recursive: true });
  fs.writeFileSync(path.join(lib, 'template-engine.js'),
    "module.exports = class { listTemplates(type) { return type === 'prds' ? [{ name: 'from-global' }] : []; } };\n");
  const { code, out } = node([script('template-list.js')]);
  expect(out).toContain('from-global');
  expect(code).toBe(0);
});

describe('the PRD that prd-new writes', () => {
  const data = { vision: 'Sell more', users: 'Buyers', features: ['search the catalog'], metrics: 'Sales', technical: '', priority: 'P1', timeline: 'Q1' };
  let content;

  beforeEach(() => {
    const r = prdCreator(`process.stdout.write(creator.generatePrdContent('foo', ${JSON.stringify(data)}));`);
    content = r.out;
    fs.mkdirSync(path.join(project, '.claude', 'prds'), { recursive: true });
    fs.writeFileSync(path.join(project, '.claude', 'prds', 'foo.md'), content);
  });

  test('has the frontmatter first and the title after it', () => {
    expect(content).toMatch(/^---\nname: foo\n[\s\S]*?\n---\n\n# PRD: foo\n/);
  });

  test('is accepted by prd-parse', () => {
    const { code, out } = node([script('prd-parse.js'), 'foo']);
    expect(out).not.toContain('Invalid PRD frontmatter');
    expect(code).toBe(0);
  });

  function expectNoFinding() {
    const { out } = node([script('validate.js')]);
    expect(out).toContain('Pre-Landing Review');
    expect(out).not.toContain('foo.md');
  }

  test('has no finding in validate', () => {
    expectNoFinding();
  });

  // `autopm install` adds the template reader and prd.xml; validate applies them when
  // the project can resolve `yaml`, and silently skips them when it cannot
  test('has no finding in validate where prd.xml is applied', () => {
    for (const sub of ['lib', 'templates']) {
      fs.cpSync(path.join(ROOT, 'autopm', '.claude', sub), path.join(project, '.claude', sub), { recursive: true });
    }
    env.NODE_PATH = path.join(ROOT, 'node_modules');
    expectNoFinding();
  });
});

test('prd-new names only /pm: commands that exist, epic-split after prd-parse', () => {
  const source = fs.readFileSync(path.join(PLUGIN, 'scripts', 'pm', 'prd-new.js'), 'utf8');
  const commands = [...source.matchAll(/\/pm:([a-z-]+)/g)].map(m => m[1]);
  expect(commands.length).toBeGreaterThan(0);
  expect(commands.filter(c => !fs.existsSync(path.join(PLUGIN, 'commands', `${c}.md`)))).toEqual([]);

  const { out } = prdCreator("creator.showNextSteps('foo');");
  expect(out.indexOf('/pm:prd-parse foo')).toBeGreaterThan(-1);
  expect(out.indexOf('/pm:epic-split foo')).toBeGreaterThan(out.indexOf('/pm:prd-parse foo'));
});
