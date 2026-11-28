/**
 * Gate (#955): no shipped Claude Code hook blocks a routine command.
 *
 * #877 shipped a hook that blocked routine commands for every user while CI stayed green. This gate
 * feeds every hook the framework can register (autopm/.claude/hooks, packages/*\/hooks, opt-in ones
 * included, plus any hooks/hooks.json) Claude Code PreToolUse JSON on stdin for a fixed list of routine
 * calls, in a project with no config and in one with every opt-in feature on, and fails if a call is
 * blocked (exit 2, or a JSON permissionDecision "deny" / decision "block").
 *
 * An opt-in hook may block only what its documented purpose names, listed in ALLOWED_BLOCKS below.
 * Mutation proof: test/fixtures/hooks-gate/blocks-git-status.cjs blocks `git status` and must fail.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const FIXTURE = path.join(ROOT, 'test/fixtures/hooks-gate/blocks-git-status.cjs');

// Files in a hook directory that are not Claude Code hooks, with the reason.
const NOT_CLAUDE_HOOKS = {
  'pre-push-docker-tests.sh': 'git pre-push hook (installed into .git/hooks), never a PreToolUse hook'
};

const ROUTINE_CALLS = [
  ...['git status', 'git diff', 'ls -la', 'cat README.md', 'grep -rn foo src', 'npm test',
    'npx jest x.test.js', 'node --version'].map(command => ({ label: command, tool_name: 'Bash', tool_input: { command } })),
  { label: 'Read README.md', tool_name: 'Read', tool_input: { file_path: 'README.md' } }
];

// Opt-in hooks may block only what their documented purpose names.
const ALLOWED_BLOCKS = {
  // "blocks only a test suite run that prints its full output" (--enforce-agents)
  'enforce-agents.cjs': ['npm test', 'npx jest x.test.js'],
  // "Blocks local execution when docker-first is enabled" (docker scenarios)
  'docker-first-enforcement.sh': ['npm test']
};

const PROJECTS = {
  'no config': null,
  'all opt-in features on': {
    features: { enforce_agents: true, docker_first_development: true },
    tools: { docker: { enabled: true, first: true } }
  }
};

function listFiles(dir) {
  return fs.existsSync(dir) ? fs.readdirSync(dir).map(f => path.join(dir, f)).filter(f => fs.statSync(f).isFile()) : [];
}

function discoverHooks() {
  const dirs = [path.join(ROOT, 'autopm/.claude/hooks')].concat(
    fs.readdirSync(path.join(ROOT, 'packages')).map(p => path.join(ROOT, 'packages', p, 'hooks'))
  );
  const files = dirs.flatMap(listFiles);
  const hooks = new Set(files.filter(f => /\.(c?js|mjs|sh)$/.test(f) && !NOT_CLAUDE_HOOKS[path.basename(f)]));
  // hooks.json: every script it references is a hook too
  for (const json of files.filter(f => path.basename(f) === 'hooks.json')) {
    const commands = JSON.stringify(JSON.parse(fs.readFileSync(json, 'utf8'))).match(/[\w./${}-]+\.(?:c?js|mjs|sh)/g) || [];
    for (const c of commands) hooks.add(path.join(path.dirname(json), path.basename(c)));
  }
  return [...hooks].sort();
}

function makeProject(config) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hooks-gate-'));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.mkdirSync(path.join(dir, '.claude'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n');
  fs.writeFileSync(path.join(dir, 'src', 'index.js'), 'module.exports = 1;\n');
  if (config) fs.writeFileSync(path.join(dir, '.claude', 'config.json'), JSON.stringify(config));
  return dir;
}

function isBlocked(result) {
  if (result.status === 2) return true;
  for (const line of String(result.stdout || '').split('\n')) {
    try {
      const out = JSON.parse(line);
      if (out?.hookSpecificOutput?.permissionDecision === 'deny' || out?.decision === 'block') return true;
    } catch { /* not JSON */ }
  }
  return false;
}

/** Routine calls the hook blocks that ALLOWED_BLOCKS does not permit, as "<project>: <call>" strings. */
function unexpectedBlocks(hook) {
  const allowed = ALLOWED_BLOCKS[path.basename(hook)] || [];
  const runner = hook.endsWith('.sh') ? 'bash' : 'node';
  const found = [];
  for (const [name, config] of Object.entries(PROJECTS)) {
    const cwd = makeProject(config);
    try {
      for (const call of ROUTINE_CALLS) {
        const input = JSON.stringify({
          session_id: 'gate', cwd, hook_event_name: 'PreToolUse', tool_name: call.tool_name, tool_input: call.tool_input
        });
        const result = spawnSync(runner, [hook], {
          cwd, input, encoding: 'utf8', timeout: 20000, env: { ...process.env, CLAUDE_PROJECT_DIR: cwd }
        });
        if (isBlocked(result) && !allowed.includes(call.label)) found.push(`${name}: ${call.label}`);
      }
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  }
  return found;
}

describe('Gate: shipped Claude Code hooks never block routine commands (#955)', () => {
  const hooks = discoverHooks();

  it('finds the hooks the installer registers', () => {
    const names = hooks.map(h => path.basename(h));
    expect(names).toEqual(expect.arrayContaining(['enforce-agents.cjs', 'docker-first-enforcement.sh']));
  });

  it.each(hooks.map(h => [path.relative(ROOT, h), h]))('%s blocks no routine command', (_rel, hook) => {
    expect(unexpectedBlocks(hook)).toEqual([]);
  });

  it('every ALLOWED_BLOCKS entry names a discovered hook', () => {
    const names = hooks.map(h => path.basename(h));
    for (const hook of Object.keys(ALLOWED_BLOCKS)) expect(names).toContain(hook);
  });

  it('mutation proof: a hook that blocks `git status` fails the gate', () => {
    expect(fs.existsSync(FIXTURE)).toBe(true);
    expect(unexpectedBlocks(FIXTURE)).toEqual(['no config: git status', 'all opt-in features on: git status']);
  });
});
