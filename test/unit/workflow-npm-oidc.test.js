const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const dir = path.join(__dirname, '../../.github/workflows');
const files = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
const load = (f) => yaml.load(fs.readFileSync(path.join(dir, f), 'utf8'));
const stepRuns = (job) => (job.steps || []).map((s) => s.run || '');

describe('npm publish by OIDC only', () => {
  test('no workflow publishes with an npm token', () => {
    for (const f of files) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      expect(`${f}: ${/secrets\.NPM_TOKEN/.test(text)}`).toBe(`${f}: false`);
      expect(`${f}: ${/NODE_AUTH_TOKEN/.test(text)}`).toBe(`${f}: false`);
    }
  });

  test('every job that runs npm publish has id-token: write', () => {
    for (const f of files) {
      const wf = load(f);
      for (const [name, job] of Object.entries(wf.jobs || {})) {
        if (stepRuns(job).some((r) => /npm publish/.test(r))) {
          const perms = job.permissions || wf.permissions || {};
          expect(`${f}/${name}: ${perms['id-token']}`).toBe(`${f}/${name}: write`);
        }
      }
    }
  });

  // Runs the step after `npm publish` with `npm` and `sleep` stubbed; each stub call is logged to fd 3.
  const runCheck = (attestations) => {
    const runs = stepRuns(load('npm-publish.yml').jobs.publish);
    const pub = runs.findIndex((r) => /npm publish/.test(r));
    expect(pub).toBeGreaterThanOrEqual(0);
    const stubs = 'npm() { echo "npm $*" >&3; printf %s "$ATT"; }\nsleep() { echo "sleep $1" >&3; }\n';
    const res = spawnSync('bash', ['-e', '-c', stubs + runs.slice(pub + 1).join('\n')], {
      cwd: path.join(__dirname, '../..'),
      env: { ...process.env, ATT: attestations },
      stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
    const calls = res.output[3].trim().split('\n');
    const slept = calls.filter((c) => c.startsWith('sleep ')).reduce((s, c) => s + Number(c.slice(6)), 0);
    return { status: res.status, calls, slept };
  };
  const { name, version } = require('../../package.json');
  const query = `npm view ${name}@${version} dist.attestations`;

  test('the post-publish check passes when the published version has attestations', () => {
    const { status, calls } = runCheck('{ url: "x" }');
    expect(status).toBe(0);
    expect(calls).toEqual([query]);
  });

  test('the post-publish check retries for ~2 minutes, then fails when attestations are empty', () => {
    const { status, calls, slept } = runCheck('');
    expect(status).toBe(1);
    expect(calls).toContain(query);
    expect(slept).toBeGreaterThanOrEqual(100);
    expect(slept).toBeLessThanOrEqual(150);
  });
});
