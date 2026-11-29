/**
 * Issue #907 (Marketplace 6/11): plugin `core` in the Claude Code plugin format.
 *
 * - Command files drop `core:` (Windows can't store `:`); plugin name `core` adds the namespace, so
 *   /core:agent-test keeps working and code-rabbit, prompt, re-init become /core:*.
 * - hooks/hooks.json registers real PreToolUse hooks in plugin-core, plugin-cloud and plugin-devops,
 *   with paths under ${CLAUDE_PLUGIN_ROOT}.
 * - The plugin's enforce-agents hook is opt-in: enabling the plugin alone blocks nothing (#877 verdict).
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const { pluginCommandFiles } = require('../../scripts/sync-plugin-commands');

// Hook events per https://code.claude.com/docs/en/hooks
const HOOK_EVENTS = [
  'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure',
  'Notification', 'SubagentStart', 'SubagentStop', 'Stop', 'PreCompact', 'SessionEnd'
];

const pkgDir = (pkg) => path.join(ROOT, 'packages', pkg);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const hooksJson = (pkg) => path.join(pkgDir(pkg), 'hooks', 'hooks.json');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    out.push(p);
    if (e.isDirectory()) walk(p, out);
  }
  return out;
}

/** Every {event, matcher, command} in a plugin's hooks.json. */
function hookEntries(pkg) {
  const { hooks } = readJson(hooksJson(pkg));
  return Object.entries(hooks).flatMap(([event, groups]) =>
    groups.flatMap((g) => g.hooks.map((h) => ({ event, matcher: g.matcher, type: h.type, command: h.command }))));
}

/** Run a hooks.json command the way Claude Code does: a shell with ${CLAUDE_PLUGIN_ROOT} set, JSON on stdin. */
function runHookCommand(pkg, command, cwd, toolInput, env = {}) {
  const input = JSON.stringify({
    session_id: 't', cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: toolInput
  });
  const cleanEnv = { ...process.env };
  delete cleanEnv.CLAUDE_PLUGIN_OPTION_ENFORCE_AGENTS;
  return spawnSync('sh', ['-c', command], {
    cwd, input, encoding: 'utf8', timeout: 20000,
    env: { ...cleanEnv, CLAUDE_PLUGIN_ROOT: pkgDir(pkg), CLAUDE_PROJECT_DIR: cwd, ...env }
  });
}

const tmpProject = () => fs.mkdtempSync(path.join(os.tmpdir(), 'core-907-'));

describe('plugin core command files (#907)', () => {
  const dir = pkgDir('plugin-core');

  test('no path in plugin-core contains ":"', () => {
    const bad = walk(dir).map((p) => path.relative(ROOT, p)).filter((p) => p.includes(':'));
    expect(bad).toEqual([]);
  });

  test('plugin name is core and the commands entry sets namePrefix core', () => {
    const m = readJson(path.join(dir, '.claude-plugin', 'plugin.json'));
    expect(m.name).toBe('core');
    expect(m.metadata.commands.map((c) => c.namePrefix)).toEqual(['core']);
  });

  test('every command maps to core:<x>.md, including the 3 renamed ones', () => {
    const names = pluginCommandFiles().filter((c) => c.plugin === 'plugin-core').map((c) => c.name).sort();
    expect(names).toEqual([
      'core:agent-test.md', 'core:code-rabbit.md', 'core:context-analyze.md', 'core:prompt.md', 'core:re-init.md'
    ]);
  });

  test('the renamed commands still sync to their legacy payload copy', () => {
    const r = spawnSync('node', [path.join(ROOT, 'scripts', 'sync-plugin-commands.js'), '--check'], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    const { pairs } = require('../../scripts/sync-plugin-commands');
    const payloads = pairs().filter((p) => p.plugin === 'plugin-core').map((p) => path.basename(p.payloadFile)).sort();
    expect(payloads).toEqual(['code-rabbit.md', 'prompt.md', 're-init.md']);
  });
});

describe.each([
  ['plugin-core', ['enforce-agents.cjs']],
  ['plugin-cloud', ['pre-cloud-deploy.js']],
  ['plugin-devops', ['pre-docker-build.js']]
])('%s hooks/hooks.json (#907)', (pkg, scripts) => {
  test('exists and uses only documented events, command hooks and a Bash matcher', () => {
    expect(fs.existsSync(hooksJson(pkg))).toBe(true);
    const entries = hookEntries(pkg);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(HOOK_EVENTS).toContain(e.event);
      expect(e.event).toBe('PreToolUse');
      expect(e.type).toBe('command');
      expect(e.matcher.split('|')).toContain('Bash');
    }
  });

  test('every command path resolves under the plugin root via ${CLAUDE_PLUGIN_ROOT}', () => {
    const referenced = [];
    for (const { command } of hookEntries(pkg)) {
      expect(command).not.toMatch(/\.\./);
      const paths = command.match(/\$\{CLAUDE_PLUGIN_ROOT\}\/[\w./-]+/g) || [];
      expect(paths.length).toBeGreaterThan(0);
      for (const p of paths) {
        const resolved = path.resolve(pkgDir(pkg), p.replace('${CLAUDE_PLUGIN_ROOT}/', ''));
        expect(resolved.startsWith(pkgDir(pkg) + path.sep)).toBe(true);
        expect(fs.existsSync(resolved)).toBe(true);
        referenced.push(path.basename(resolved));
      }
    }
    expect(referenced.sort()).toEqual(scripts);
  });

  test.each(['git status', 'ls -la', 'cat README.md', 'grep -rn foo src', 'npm test', 'docker ps',
    'cat docker-compose.yml', 'git commit -m "terraform apply and docker build"'])(
    'routine command %p is not blocked', (command) => {
      const cwd = tmpProject();
      try {
        for (const { command: hook } of hookEntries(pkg)) {
          const r = runHookCommand(pkg, hook, cwd, { command });
          expect({ command, status: r.status }).toEqual({ command, status: 0 });
        }
      } finally {
        fs.rmSync(cwd, { recursive: true, force: true });
      }
    });
});

describe('enforce-agents through the plugin is opt-in (#907, #877)', () => {
  const hook = () => hookEntries('plugin-core')[0].command;

  test('the core hook matches Bash and Read', () => {
    expect(hookEntries('plugin-core')[0].matcher).toBe('Bash|Read');
  });

  test('not opted in: a full `npm test` run passes', () => {
    const cwd = tmpProject();
    try {
      expect(runHookCommand('plugin-core', hook(), cwd, { command: 'npm test' }).status).toBe(0);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  test.each([
    ['userConfig enforce_agents', { CLAUDE_PLUGIN_OPTION_ENFORCE_AGENTS: 'true' }, null],
    ['.claude/config.json features.enforce_agents', {}, { features: { enforce_agents: true } }]
  ])('opted in via %s: `npm test` is blocked, `git status` is not', (_label, env, config) => {
    const cwd = tmpProject();
    try {
      if (config) {
        fs.mkdirSync(path.join(cwd, '.claude'));
        fs.writeFileSync(path.join(cwd, '.claude', 'config.json'), JSON.stringify(config));
      }
      expect(runHookCommand('plugin-core', hook(), cwd, { command: 'npm test' }, env).status).toBe(2);
      expect(runHookCommand('plugin-core', hook(), cwd, { command: 'git status' }, env).status).toBe(0);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  test('core plugin.json declares the enforce_agents userConfig option, off by default', () => {
    const m = readJson(path.join(pkgDir('plugin-core'), '.claude-plugin', 'plugin.json'));
    expect(m.userConfig.enforce_agents).toMatchObject({ type: 'boolean', default: false });
  });
});

describe('cloud and devops hooks still block what they exist for (#907)', () => {
  test('pre-docker-build blocks `docker build .` on a Dockerfile with a critical issue (exit 2)', () => {
    const cwd = tmpProject();
    try {
      fs.writeFileSync(path.join(cwd, 'Dockerfile'), 'RUN echo hi\n'); // no FROM: critical
      const r = runHookCommand('plugin-devops', hookEntries('plugin-devops')[0].command, cwd, { command: 'docker build .' });
      expect(r.status).toBe(2);
      expect(r.stderr).toMatch(/BLOCKED/);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  test('pre-cloud-deploy blocks `terraform apply` on a public S3 bucket (exit 2)', () => {
    const cwd = tmpProject();
    try {
      fs.writeFileSync(path.join(cwd, 'main.tf'), 'resource "aws_s3_bucket" "b" {\n  acl = "public-read"\n}\n');
      const r = runHookCommand('plugin-cloud', hookEntries('plugin-cloud')[0].command, cwd,
        { command: 'terraform apply' });
      expect(r.status).toBe(2);
      expect(r.stderr).toMatch(/Public S3 bucket/);
      expect(r.stderr).toMatch(/BLOCKED/);
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });
});
