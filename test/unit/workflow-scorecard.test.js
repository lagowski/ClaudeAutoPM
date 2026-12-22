/**
 * OpenSSF Scorecard workflow (#1072).
 * The workflow must publish results from the default branch, so the README badge
 * at api.scorecard.dev shows a live score.
 */
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const ROOT = path.join(__dirname, '..', '..');
const WORKFLOW = path.join(ROOT, '.github', 'workflows', 'scorecard.yml');
const README = path.join(ROOT, 'README.md');
const BADGE = 'https://api.scorecard.dev/projects/github.com/lagowski/ClaudeAutoPM/badge';

function load() {
  return yaml.load(fs.readFileSync(WORKFLOW, 'utf8'));
}

function steps(wf) {
  return Object.values(wf.jobs).flatMap((job) => job.steps || []);
}

describe('scorecard workflow', () => {
  test('scorecard workflow publishes results from the default branch', () => {
    expect(fs.existsSync(WORKFLOW)).toBe(true);
    const wf = load();

    expect(wf.on.push.branches).toEqual(['develop']);
    expect(wf.on.schedule).toEqual(expect.arrayContaining([expect.objectContaining({ cron: expect.any(String) })]));

    const scorecard = steps(wf).find((s) => String(s.uses || '').startsWith('ossf/scorecard-action@'));
    expect(scorecard).toBeDefined();
    expect(scorecard.with.publish_results).toBe(true);
    expect(scorecard.with.results_format).toBe('sarif');

    const job = Object.values(wf.jobs).find((j) => (j.steps || []).includes(scorecard));
    expect(job.permissions['id-token']).toBe('write');
    expect(job.permissions['security-events']).toBe('write');

    const upload = steps(wf).find((s) => String(s.uses || '').startsWith('github/codeql-action/upload-sarif@'));
    expect(upload).toBeDefined();
    expect(upload.with.sarif_file).toBe(scorecard.with.results_file);

    expect(fs.readFileSync(README, 'utf8')).toContain(BADGE);
  });

  test('top-level token is contents: read and every action is SHA-pinned with a version comment', () => {
    const raw = fs.readFileSync(WORKFLOW, 'utf8');
    expect(load().permissions).toEqual({ contents: 'read' });

    const uses = raw.split('\n').filter((l) => /^\s*(-\s+)?uses:/.test(l));
    expect(uses.length).toBeGreaterThan(0);
    for (const line of uses) {
      expect(line).toMatch(/uses:\s+[\w.-]+\/[\w./-]+@[0-9a-f]{40}\s+#\s+v\d/);
    }

    const checkout = steps(load()).find((s) => String(s.uses || '').startsWith('actions/checkout@'));
    expect(checkout.with['persist-credentials']).toBe(false);
  });
});
