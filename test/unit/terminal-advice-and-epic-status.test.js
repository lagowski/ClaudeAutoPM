/**
 * What the terminal says after `autopm install` (#1184): the advice names commands that exist, and the
 * installed scripts/epic-status.sh sees finished tasks.
 *
 * Every test runs the real script, installer or CLI as a child process in a throwaway project.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const EPIC_STATUS = path.join(ROOT, 'autopm', 'scripts', 'epic-status.sh');
const INSTALL = path.join(ROOT, 'install', 'install.js');
const CLI = path.join(ROOT, 'bin', 'autopm.js');
const { RETIRED } = require('../../bin/commands/retired');

jest.setTimeout(60000);

let base;
let project;
const inProject = rel => path.join(project, rel);
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

beforeEach(() => {
  base = fs.mkdtempSync(path.join(os.tmpdir(), 'autopm-advice-'));
  project = path.join(base, 'project');
  for (const dir of ['project', 'home', 'bin']) fs.mkdirSync(path.join(base, dir));
  fs.writeFileSync(path.join(base, 'bin', 'npm'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
});

afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

/** Write a task file of the epic `shop`; `status` is the frontmatter value as written. */
function task(rel, status, body = '') {
  write(inProject(`.claude/epics/shop/${rel}`), `---\nname: ${rel}\nstatus: ${status}\n---\n\n${body}`);
}

/** `epic-status.sh shop`, runs of spaces collapsed to one. */
function epicStatus() {
  const r = spawnSync('bash', [EPIC_STATUS, 'shop'], { cwd: project, encoding: 'utf8' });
  return { status: r.status, out: r.stdout.replace(/ +/g, ' '), err: r.stderr };
}

/** The real installer: `args` as on the command line, `input` on stdin. */
function install(args = ['--scenario=lite'], input = '') {
  const env = {
    ...process.env,
    HOME: path.join(base, 'home'),
    PATH: `${path.join(base, 'bin')}${path.delimiter}${process.env.PATH}`
  };
  delete env.AUTOPM_TEST_MODE;
  delete env.AUTOPM_AUTO_ACCEPT;
  const r = spawnSync(process.execPath, [INSTALL, ...args], { cwd: project, env, encoding: 'utf8', input });
  // eslint-disable-next-line no-control-regex
  return { status: r.status, out: `${r.stdout}${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '') };
}

/** Plugin name -> its folder, from packages/<folder>/.claude-plugin/plugin.json. */
const PLUGINS = new Map(fs.readdirSync(path.join(ROOT, 'packages'))
  .filter(dir => fs.existsSync(path.join(ROOT, 'packages', dir, '.claude-plugin', 'plugin.json')))
  .map(dir => [JSON.parse(read(`packages/${dir}/.claude-plugin/plugin.json`)).name, dir]));

/** Every `/<plugin>:<command>` in `text` that no plugin has as commands/<command>.md. */
function missingCommands(text) {
  return [...text.matchAll(/(?<![\w./])\/([a-z][\w-]*):([a-z][\w-]*)/g)]
    .filter(([, plugin, command]) => !PLUGINS.has(plugin) ||
      !fs.existsSync(path.join(ROOT, 'packages', PLUGINS.get(plugin), 'commands', `${command}.md`)))
    .map(([found]) => found);
}

describe('scripts/epic-status.sh', () => {
  test('epic-status counts a closed task with an issue number', () => {
    task('1202.md', 'closed');

    const { status, out } = epicStatus();

    expect(out).toContain('Total tasks: 1');
    expect(out).toContain('Completed: 1 (100%)');
    expect(status).toBe(0);
  });

  test('a `status:` line in the text of an open task does not count', () => {
    task('001.md', 'open', 'status: completed\n');
    write(inProject('.claude/epics/shop/002.md'), 'no frontmatter\nstatus: closed\n');
    write(inProject('.claude/epics/shop/003.md'), '---\nname: never ends\nstatus: closed\n');

    const { out } = epicStatus();

    expect(out).toContain('Total tasks: 3');
    expect(out).toContain('Completed: 0 (0%)');
    expect(out).toContain('Pending: 3');
  });

  test('1202-analysis.md is not a task', () => {
    task('1202.md', 'open');
    task('1202-analysis.md', 'closed');
    task('epic.md', 'closed');

    const { out } = epicStatus();

    expect(out).toContain('Total tasks: 1');
    expect(out).toContain('Completed: 0 (0%)');
  });

  test.each([
    ['"closed"', 'Completed: 1'], ["'closed'", 'Completed: 1'], ['closed', 'Completed: 1'],
    ['completed', 'Completed: 1'], ['done', 'Completed: 1'], ['Closed', 'Completed: 1'],
    ['closed # merged', 'Completed: 1'],
    ['in-progress', 'In Progress: 1'], ['in_progress', 'In Progress: 1'], ['active', 'In Progress: 1'],
    ['open', 'Pending: 1'], ['not-closed', 'Pending: 1'], ['', 'Pending: 1']
  ])('status %j is counted as "%s"', (value, line) => {
    task('7.md', value);

    expect(epicStatus().out).toContain(line);
  });

  test('a task with CRLF line ends and a byte order mark is read', () => {
    write(inProject('.claude/epics/shop/12345.md'), '\uFEFF---\r\nstatus: closed\r\n---\r\n');

    expect(epicStatus().out).toContain('Completed: 1 (100%)');
  });

  test('the breakdown counts a sub-epic by the same rule', () => {
    task('1202.md', 'closed');
    task('pay part/1203.md', '"Done"', 'text\n');
    task('pay part/1203-analysis.md', 'open');

    const { out } = epicStatus();

    expect(out).toContain('Total tasks: 2');
    expect(out).toContain('Completed: 2 (100%)');
    expect(out).toContain('pay part 1 tasks (1 completed)');
  });

  test('a task file that cannot be read is named on stderr, is not pending, and the exit is 1', () => {
    task('001.md', 'closed');
    fs.symlinkSync('gone', inProject('.claude/epics/shop/002.md'));

    const { status, out, err } = epicStatus();

    expect(err).toContain('.claude/epics/shop/002.md');
    expect(out).toContain('Total tasks: 2');
    expect(out).toContain('Completed: 1 (50%)');
    expect(out).toContain('Pending: 0');
    expect(status).toBe(1);
  });

  // root reads every folder, so only another user can make one unreadable
  (process.getuid && process.getuid() === 0 ? test.skip : test)('a sub-folder that cannot be read ends with exit 1', () => {
    task('001.md', 'closed');
    task('locked/002.md', 'open');
    fs.chmodSync(inProject('.claude/epics/shop/locked'), 0);
    try {
      const { status, err } = epicStatus();

      expect(err).toContain('locked');
      expect(status).toBe(1);
    } finally {
      fs.chmodSync(inProject('.claude/epics/shop/locked'), 0o755);
    }
  });
});

describe('install.js', () => {
  test('the next steps of the obsidian scenario name the plugin commands', () => {
    const { status, out } = install(['--scenario=obsidian']);

    expect(status).toBe(0);
    expect(out).toContain('/obsidian:setup --vault-path "<your-vault-path>"');
    expect(out).toContain('/obsidian:sync --watch');
    expect(out).toContain('/obsidian:doctor');
    expect(out).toContain('in Claude Code');
    expect(out).not.toContain('autopm obsidian');
    expect(missingCommands(out)).toEqual([]);
  });

  test('the menu of scenarios names the plugin command', () => {
    const { out } = install([], '');

    expect(out).toContain('After install, run in Claude Code: /obsidian:setup --vault-path "<path>"');
    expect(out).not.toContain('autopm obsidian');
  });

  test('a project with its own MCP servers is not sent to `autopm mcp`', () => {
    write(inProject('.claude/mcp-servers.json'), JSON.stringify({ mcpServers: { context7: { command: 'npx' } } }));

    const { out } = install();

    expect(out).toContain('claude mcp add <name> -- <command>');
    expect(out).not.toContain('autopm mcp');
  });

  // some of these lines print only when a plugin fails to install
  test('advises no retired subcommand anywhere', () => {
    const advised = new RegExp(`(?<![\\w-])autopm (${Object.keys(RETIRED).join('|')})\\b`, 'g');

    expect(read('install/install.js').match(advised)).toBeNull();
  });

  test('a project with the old epic-status.sh gets the new one, and no .autopm-new', () => {
    // scripts/epic-status.sh as shipped up to 4.x, before #1184
    const old = zlib.gunzipSync(Buffer.from([
      'H4sIAAAAAAACA61Wy27bOBTd6ytuFRm2UiiyW8xi3HGB1JMCWbQwmnaVZgxZom3BMqkh6aZu03/vpUhKpO3MBGgZIKHIw/s495Wz',
      'Z+mipOkiE+sgOIOruszhRmZyJ2C6JvmGcDydZVwCW8K0ynYFudxJNnsHb3m2JfeMbxDwSWQrMoaLVOS8rKVICcpJRCPnQqzhtvmm',
      '+OAuCK5m19P5+8t3V5Po+2ic/AiCcgm3kHyDMGrvQrh7BXJNaAC4SL5mEBot0RD+auW9Dh2Au7/8kpVVtqgIKKwY6zutqYDwIm98',
      'aQwVvjK1KgHJCDxQCi9epwX5ktJdVcHDg9HznmkFsGQ7WhgLKkFaUS3MkwZFyUkuGd+7D5elfv+1lDAK8EuT9ff1h4lvceowZfh7',
      '1vgV2QenCLzinPGxDnK/k9AHyqRn/xPZ/D+WDp0xViAOo+g4oM8nJ5a9C1VyTtFCCZLJrAKZiY0Imv282U+iwbKkPgPJNvtakFqu',
      '4QU02QLh7TD58677dbEtQj+ucJ9Dov5KrgjtQz/udOdsW1dEkkLrh0HF2KakKySPg073sQMqKSw5o3KbSUl4HLQ3k2FQ0nnN2YoT',
      'IfCrJrRAObgLlCglfb4skW4U8Vsci19BwWwJoNYakn8h/OfI5hD1tNo9CQcV0vkSDQady89hFMemCE5qKmli/f784Jy2bDzZApdB',
      'tMH59KxwStGyjGizdZCYoAWjpAl2VuW7KpMEWok14TmhEhuQrja0scs9DMhKwtCrONe0jp5zGA2HkILzGNW3RjoZ0dXLxy7hx40b',
      'nmoDmloVY+Nr1CkdRFZuL7b4awozc2iEuiEwoJkmyYpEkKHNK0srBxYZfyI5iJxXhK7kevLH0LBfVTqXWsrPHRhShsTZmG5ruVdQ',
      '5z4xEhBimCypXKILrZO3oXfRi77rFz/Qwqba++pn0j9ENdp8UOKD7qBX9HqfqcrcjkK3kapgnsHNmt3DgpNsU7B7Cos9iN0iUW1T',
      'FSWSs1fNUsgAj+c4Hx7paXjSlP7IaQO4l/uaQPGEZmZCZJWcio+2+wata2bFG2vz2HUrOV6hJr/phlq8amCO+el52jYibx5bc45H',
      'sVrqUrU5JAT/UyG647VP4iNsrrp1x14r2yPsVwaCq9Dhs9F7ilB3HQ8T5MhmwhFai+3mxuH94+PiF7yOvSAdOPs7psd/e4ml7R04',
      'XfrI/fLoWHfxw1NbrAC95OVQQO9lO8R7RedBrMvYJlzoB9Z+WHeDR0wx28YS3P8EpZq7W2ULAAA='
    ].join(''), 'base64'));
    expect(crypto.createHash('sha256').update(old).digest('hex'))
      .toBe('24456ba619925cc6a3388c1e7948b147924be873cad7e4db4be987e496a0d36d');
    write(inProject('scripts/epic-status.sh'), old);

    const { status, out } = install();

    expect(status).toBe(0);
    expect(fs.readFileSync(inProject('scripts/epic-status.sh'), 'utf8')).toBe(read('autopm/scripts/epic-status.sh'));
    expect(fs.existsSync(inProject('scripts/epic-status.sh.autopm-new'))).toBe(false);
    expect(out).not.toContain('Kept your scripts/epic-status.sh');
  });
});

describe('retired subcommands', () => {
  test.each(['mcp', 'agent', 'team'])('`autopm %s` names no command that does not exist', name => {
    const r = spawnSync(process.execPath, [CLI, name], { encoding: 'utf8', timeout: 15000 });
    const lines = `${r.stdout}${r.stderr}`.trim().split('\n');

    expect(r.status).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toMatch(/\/pm:(mcp|agents)/);
    // Claude Code removed its /agents wizard
    expect(lines[0]).not.toMatch(/(?<![\w.])\/agents\b/);
  });

  test.each(Object.entries(RETIRED))('every plugin command named for `autopm %s` exists', (_, replacement) => {
    expect(missingCommands(replacement)).toEqual([]);
  });

  test('README.md names neither /pm:mcp nor /pm:agents', () => {
    expect(read('README.md')).not.toMatch(/\/pm:(mcp|agents)/);
  });
});
