const fs = require('node:fs');
const path = require('node:path');
const yaml = require('js-yaml');

const dir = path.join(__dirname, '../../.github/workflows');
const load = (name) => yaml.load(fs.readFileSync(path.join(dir, name), 'utf8'));
// js-yaml follows YAML 1.2, but accept a parser that reads the bare key `on` as true.
const triggers = (wf) => wf.on || wf[true];

describe('AI review starts on pull requests of this public repo', () => {
  test('no workflow uses pull_request_target, which GitHub blocks in public repos', () => {
    const users = fs.readdirSync(dir)
      .filter((f) => /\.ya?ml$/.test(f))
      .filter((f) => 'pull_request_target' in Object(triggers(load(f))));
    expect(users).toEqual([]);
  });

  test('the review itself runs only from a branch ref: schedule or workflow_dispatch', () => {
    // Its runners accept this file at refs/heads/* only; a pull_request run would wait forever.
    expect(Object.keys(triggers(load('copilot-review-required.yml'))).sort())
      .toEqual(['schedule', 'workflow_dispatch']);
  });

  describe('ai-review-on-pr.yml', () => {
    const wf = () => load('ai-review-on-pr.yml');
    const job = () => wf().jobs.start;

    test('runs on each new head, and on a draft marked ready, into the reviewed branches', () => {
      // Without ready_for_review a draft marked ready with no new commit gets no review (#1166).
      expect(triggers(wf())).toEqual({
        pull_request: {
          types: ['opened', 'synchronize', 'ready_for_review'],
          branches: ['develop', 'main', 'feature/**', 'sprint/**'],
        },
      });
    });

    test('skips forks and never uses a self-hosted runner', () => {
      expect(job().if).toBe('github.event.pull_request.head.repo.full_name == github.repository');
      expect(job()['runs-on']).toBe('ubuntu-latest');
    });

    test('may only start workflows: no checkout, no secrets, no PR text in the script', () => {
      expect(wf().permissions).toEqual({ actions: 'write' });
      expect(job().permissions).toBeUndefined();
      expect(job().steps).toHaveLength(1);
      expect(job().steps[0].uses).toBeUndefined();
      expect(job().steps[0].run).not.toContain('${{');
      expect(JSON.stringify(wf())).not.toContain('secrets.');
    });

    test('starts the review on the default branch', () => {
      expect(job().steps[0].run).toContain('gh workflow run copilot-review-required.yml');
      expect(job().steps[0].run).toContain('--ref "$DEFAULT_BRANCH"');
      expect(job().steps[0].env.DEFAULT_BRANCH).toBe('${{ github.event.repository.default_branch }}');
    });
  });
});
