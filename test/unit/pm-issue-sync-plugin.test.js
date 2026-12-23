/**
 * /pm:issue-sync runs from the plugin folder alone and posts the comment (#1145).
 *
 * An installed plugin holds only its own folder, so the scripts are copied to a
 * temp folder and run there, in the order of commands/issue-sync.md, against a
 * made-up project and a stub `gh` that refuses `issue comment --json` as the
 * real one does.
 */

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '../..');
const PLUGIN_SCRIPTS = path.join(ROOT, 'packages/plugin-pm/scripts');
const PAYLOAD_SCRIPTS = path.join(ROOT, 'autopm/.claude/scripts');
const STEPS = ['preflight-validation', 'gather-updates', 'format-comment', 'post-comment', 'update-frontmatter'];

const COMMENT_URL = 'https://github.com/acme/shop/issues/1#issuecomment-9001';
const PROGRESS = '.claude/epics/shop/updates/1/progress.md';
const BODY = '\n# Cart\n\nThe cart keeps its items.\n\n---\n\nText after a rule.\n';

const GH_STUB = `#!/bin/sh
echo "$*" >> "$GH_LOG"
case "$1 $2" in
  'auth status') exit 0 ;;
  'issue view')
    case "$*" in
      *'--json state'*) echo OPEN ;;
      *'--json title'*) echo Cart ;;
      *) exit 1 ;;
    esac ;;
  'issue comment')
    for arg in "$@"; do
      if [ "$arg" = --json ]; then echo 'unknown flag: --json' >&2; exit 1; fi
    done
    if [ -n "$GH_FAIL" ]; then echo 'HTTP 502: Bad Gateway' >&2; exit 1; fi
    echo 'A new release of gh is available' >&2
    echo '${COMMENT_URL}' ;;
  'api repos/acme/shop/issues/comments/9001')
    if [ -n "$GH_404" ]; then echo '{"message":"Not Found"}'; exit 1; fi
    echo '{"id":9001}' ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`;

describe('/pm:issue-sync scripts', () => {
  let tmp;
  let project;
  let ghLog;
  let workspaces;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'issue-sync-'));
    project = path.join(tmp, 'project');
    ghLog = path.join(tmp, 'gh.log');
    workspaces = [];
    fs.mkdirSync(path.join(project, path.dirname(PROGRESS)), { recursive: true });
    fs.writeFileSync(path.join(project, PROGRESS), `---\nissue: 1\ncompletion: 40%\n---\n${BODY}`);
    fs.mkdirSync(path.join(tmp, 'bin'));
    fs.writeFileSync(path.join(tmp, 'bin/gh'), GH_STUB, { mode: 0o755 });
    fs.writeFileSync(ghLog, '');
    spawnSync('git', ['init', '-q'], { cwd: project });
    spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/shop.git'], { cwd: project });
  });

  afterEach(() => {
    for (const dir of [tmp, ...workspaces]) fs.rmSync(dir, { recursive: true, force: true });
  });

  const progress = () => fs.readFileSync(path.join(project, PROGRESS), 'utf8');
  const ghCalls = () => fs.readFileSync(ghLog, 'utf8').trim().split('\n');

  /** Copy a scripts folder on its own; return a runner for its issue-sync steps. */
  function install(scripts) {
    const copy = path.join(tmp, 'installed/scripts');
    fs.cpSync(scripts, copy, { recursive: true });
    return (step, args, env = {}) =>
      spawnSync('bash', [path.join(copy, 'pm/issue-sync', `${step}.sh`), ...args], {
        cwd: project,
        encoding: 'utf8',
        env: { ...process.env, PATH: `${path.join(tmp, 'bin')}:${process.env.PATH}`, GH_LOG: ghLog, ...env }
      });
  }

  function expectOk(result) {
    expect({ status: result.status, stderr: result.status === 0 ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
    return result.stdout;
  }

  /** A step whose stdout is one path in a workspace that the scripts leave in /tmp. */
  function outputFile(result) {
    const file = expectOk(result).trim();
    workspaces.push(path.dirname(file));
    expect(fs.existsSync(file)).toBe(true);
    return file;
  }

  /** Steps 1-3 of the command; returns what step 4 needs. */
  function untilPost(run) {
    const preflight = expectOk(run('preflight-validation', ['1']));
    const field = (name) => preflight.match(new RegExp(`^${name}: (.*)$`, 'm'))[1].trim();
    const progressFile = field('Progress File');
    const updates = outputFile(run('gather-updates', ['1', field('Updates Directory'), '']));
    const comment = outputFile(run('format-comment', ['1', updates, progressFile, 'false']));
    expect(fs.readFileSync(comment, 'utf8')).toContain('Progress: 40%');
    return { progressFile, comment };
  }

  function syncAndCheck(scripts) {
    const run = install(scripts);
    const { progressFile, comment } = untilPost(run);

    const posted = run('post-comment', ['1', comment, 'false']);
    expect(expectOk(posted)).toBe(`${COMMENT_URL}\n`);
    expect(posted.stderr).toContain(`Comment verified: exists at ${COMMENT_URL}`);
    expect(ghCalls()).toContain(`issue comment 1 --body-file ${comment}`);

    expectOk(run('update-frontmatter', ['1', progressFile, posted.stdout.trim(), 'false']));
    const [, frontmatter, body] = progress().match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    expect(frontmatter.split('\n')).toContain(`last_comment_url: ${COMMENT_URL}`);
    expect(frontmatter).toMatch(/^last_sync: \d{4}-\d\d-\d\dT/m);
    expect(body).toBe(BODY);
  }

  test('issue-sync runs from a copy of the plugin alone and posts the comment', () => {
    syncAndCheck(PLUGIN_SCRIPTS);
  });

  test('the same run passes with the installer payload', () => {
    syncAndCheck(PAYLOAD_SCRIPTS);
  });

  test('a failing gh makes post-comment fail, with nothing on stdout and progress.md unchanged', () => {
    const run = install(PLUGIN_SCRIPTS);
    const { comment } = untilPost(run);
    const before = progress();

    const posted = run('post-comment', ['1', comment, 'false'], { GH_FAIL: '1' });
    expect(posted.status).not.toBe(0);
    expect(posted.stdout).toBe('');
    expect(posted.stderr).toContain('HTTP 502: Bad Gateway');
    expect(progress()).toBe(before);
  });

  test('a comment that GitHub does not return is not called verified', () => {
    const run = install(PLUGIN_SCRIPTS);
    const { comment } = untilPost(run);

    const posted = run('post-comment', ['1', comment, 'false'], { GH_404: '1' });
    expect(expectOk(posted)).toBe(`${COMMENT_URL}\n`);
    expect(posted.stderr).toContain(`Could not verify comment at URL: ${COMMENT_URL}`);
    expect(posted.stderr).not.toContain('Comment verified');
  });

  test('a dry run prints only its made-up URL and posts nothing', () => {
    const run = install(PLUGIN_SCRIPTS);
    const { comment } = untilPost(run);

    const posted = run('post-comment', ['1', comment, 'false'], { AUTOPM_DRY_RUN: 'true' });
    expect(expectOk(posted)).toBe('https://github.com/DRYRUN/issues/1#issuecomment-DRYRUN\n');
    expect(ghCalls().filter((call) => call.startsWith('issue comment'))).toEqual([]);
  });

  test('update-frontmatter refuses a progress file without frontmatter', () => {
    const run = install(PLUGIN_SCRIPTS);
    fs.writeFileSync(path.join(project, PROGRESS), BODY);

    const result = run('update-frontmatter', ['1', PROGRESS, COMMENT_URL, 'false']);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('does not have valid frontmatter');
    expect(progress()).toBe(BODY);
  });

  test.each(STEPS)('%s.sh does not use declare -g (bash 3.2 has none)', (step) => {
    for (const scripts of [PLUGIN_SCRIPTS, PAYLOAD_SCRIPTS]) {
      expect(fs.readFileSync(path.join(scripts, 'pm/issue-sync', `${step}.sh`), 'utf8')).not.toMatch(/declare\s+-g/);
    }
  });

  test('sync:scripts writes the plugin libraries from plugin-core', () => {
    const { parseArgs } = require('../../scripts/sync-plugin-scripts');
    expect(parseArgs([]).jobs).toContainEqual({
      sourceDir: path.join(ROOT, 'packages/plugin-core/scripts/lib'),
      targetDirs: [path.join(PLUGIN_SCRIPTS, 'lib')]
    });
  });
});
