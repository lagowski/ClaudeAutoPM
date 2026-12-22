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

  test('npm-publish.yml checks dist.attestations after the publish and retries', () => {
    const job = load('npm-publish.yml').jobs.publish;
    const runs = stepRuns(job);
    const pub = runs.findIndex((r) => /npm publish/.test(r));
    expect(pub).toBeGreaterThanOrEqual(0);
    const after = runs.slice(pub + 1).join('\n');
    expect(after).toMatch(/npm view/);
    expect(after).toMatch(/dist\.attestations/);
    expect(after).toMatch(/exit 1/);
    expect(after).toMatch(/for .*(seq|\{1\.\.)|while|sleep/);
  });
});
