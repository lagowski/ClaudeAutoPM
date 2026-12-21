/**
 * #996 (epic #913 stage 2): @claudeautopm/plugin-* packages are no longer
 * published to npm, except for one explicit transition release.
 * plugin-publish.yml must publish only when `transition_release` is true,
 * and must otherwise skip with a clear message.
 */
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const WF = path.join(__dirname, '..', '..', '.github', 'workflows', 'plugin-publish.yml');
const wf = yaml.load(fs.readFileSync(WF, 'utf8'));
const jobs = wf.jobs || {};
const dispatch = (wf.on || wf[true] || {}).workflow_dispatch || {};
const inputs = dispatch.inputs || {};

const publishJobs = Object.entries(jobs).filter(([, job]) =>
  (job.steps || []).some((s) => typeof s.run === 'string' && /npm publish/.test(s.run))
);

describe('plugin-publish.yml transition gate (#996)', () => {
  test('declares a boolean transition_release input that defaults to false', () => {
    expect(inputs.transition_release).toBeDefined();
    expect(inputs.transition_release.type).toBe('boolean');
    expect(inputs.transition_release.default).toBe(false);
  });

  test('every job that runs npm publish is gated on transition_release', () => {
    expect(publishJobs.map(([name]) => name).sort()).toEqual(['publish-all', 'publish-single']);
    for (const [, job] of publishJobs) {
      expect(String(job.if)).toMatch(/inputs\.transition_release\b/);
    }
  });

  test('with the flag set, publish-all/publish-single keep their plugin selection', () => {
    expect(String(jobs['publish-all'].if)).toMatch(/inputs\.plugin == 'all'/);
    expect(String(jobs['publish-single'].if)).toMatch(/inputs\.plugin != 'all'/);
    for (const [, job] of publishJobs) {
      const step = job.steps.find((s) => typeof s.run === 'string' && /npm publish/.test(s.run));
      expect(step.run).toMatch(/npm publish --access public/);
      expect(step.run).toMatch(/already on npm, skipping/);
    }
  });

  test('without the flag, a skip job runs and explains plugins install from the marketplace', () => {
    const skip = Object.entries(jobs).find(([, job]) =>
      /!\s*inputs\.transition_release\b/.test(String(job.if))
    );
    expect(skip).toBeDefined();
    const [, job] = skip;
    const text = (job.steps || []).map((s) => s.run || '').join('\n');
    expect(text).not.toMatch(/npm publish/);
    expect(text).toMatch(/marketplace/i);
  });
});
