/**
 * #956: scripts/ci/red-first.js decides the `red-first` check: a PR's added or
 * modified tests must fail on the base commit, or they prove nothing.
 */
const path = require('path');

const {
  parseNameStatus,
  selectTestFiles,
  skipReason,
  evaluate,
  formatSummary,
  run
} = require('../../scripts/ci/red-first');

const jestJson = (rows) => ({
  testResults: rows.map(([file, status]) => ({
    name: path.join('/work/base', file),
    status,
    message: status === 'failed' ? 'expect(received).toBe(expected)' : ''
  }))
});

describe('parseNameStatus', () => {
  it('parses added, modified, deleted and renamed entries', () => {
    const out = parseNameStatus(
      'A\ttest/unit/a.test.js\nM\tlib/x.js\nD\told.js\nR087\tlib/o.js\tlib/n.js\n'
    );
    expect(out).toEqual([
      { status: 'A', path: 'test/unit/a.test.js' },
      { status: 'M', path: 'lib/x.js' },
      { status: 'D', path: 'old.js' },
      { status: 'R', path: 'lib/n.js' }
    ]);
  });
});

describe('selectTestFiles', () => {
  it('keeps added, modified and renamed test/**/*.test.js, drops deletions and non-tests', () => {
    expect(selectTestFiles([
      { status: 'A', path: 'test/unit/a.test.js' },
      { status: 'M', path: 'test/deep/b/c.test.js' },
      { status: 'R', path: 'test/unit/r.test.js' },
      { status: 'D', path: 'test/unit/gone.test.js' },
      { status: 'M', path: 'test/helpers/util.js' },
      { status: 'M', path: 'lib/a.test.js' }
    ])).toEqual(['test/unit/a.test.js', 'test/deep/b/c.test.js', 'test/unit/r.test.js']);
  });
});

describe('skipReason', () => {
  const src = [{ status: 'M', path: 'lib/x.js' }, { status: 'A', path: 'test/unit/x.test.js' }];
  const base = { changes: src, title: 'feat(lib): x #1', branch: 'item/1-x', labels: [] };

  it('does not skip a PR that changes source', () => {
    expect(skipReason(base)).toBeNull();
  });

  it('skips on the no-red-first label', () => {
    expect(skipReason({ ...base, labels: ['no-red-first'] })).toMatch(/no-red-first/);
  });

  it('skips sync PRs by title or branch', () => {
    expect(skipReason({ ...base, title: 'sync: scripts' })).toMatch(/sync/);
    expect(skipReason({ ...base, branch: 'sync/commands' })).toMatch(/sync/);
  });

  it('skips when only tests and docs change', () => {
    expect(skipReason({
      ...base,
      changes: [
        { status: 'M', path: 'test/unit/x.test.js' },
        { status: 'M', path: 'docs/a.md' },
        { status: 'A', path: 'docs-site/guide/b.md' },
        { status: 'M', path: 'CHANGELOG.md' }
      ]
    })).toMatch(/no source/);
  });

  it('skips when source is only deleted', () => {
    expect(skipReason({ ...base, changes: [{ status: 'D', path: 'lib/old.js' }] }))
      .toMatch(/no source/);
  });
});

describe('evaluate (the red-first verdict)', () => {
  const files = ['test/unit/new.test.js'];

  it('FAILS a PR whose new test also passes on base', () => {
    const r = evaluate(jestJson([['test/unit/new.test.js', 'passed']]), files);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/pass on the base commit/);
  });

  it('PASSES a PR whose new test fails on base', () => {
    const r = evaluate(jestJson([['test/unit/new.test.js', 'failed']]), files);
    expect(r.ok).toBe(true);
  });

  it('passes when at least one of several tests fails on base', () => {
    const r = evaluate(
      jestJson([['test/unit/a.test.js', 'passed'], ['test/unit/b.test.js', 'failed']]),
      ['test/unit/a.test.js', 'test/unit/b.test.js']
    );
    expect(r.ok).toBe(true);
    expect(r.rows).toEqual([
      { file: 'test/unit/a.test.js', status: 'passed' },
      { file: 'test/unit/b.test.js', status: 'failed' }
    ]);
  });

  it('fails when jest produced no results on base', () => {
    expect(evaluate(null, files).ok).toBe(false);
    const none = evaluate({ testResults: [] }, files);
    expect(none.ok).toBe(false);
    expect(none.rows).toEqual([{ file: 'test/unit/new.test.js', status: 'not run' }]);
  });
});

describe('formatSummary', () => {
  it('renders the verdict and a per-file table', () => {
    const md = formatSummary({
      ok: false,
      reason: 'all 1 changed test file(s) pass on the base commit',
      rows: [{ file: 'test/unit/new.test.js', status: 'passed' }]
    });
    expect(md).toMatch(/red-first/);
    expect(md).toMatch(/FAIL/);
    expect(md).toMatch(/\| `test\/unit\/new\.test\.js` \| passed \|/);
  });
});

describe('run (orchestration with injected git/jest)', () => {
  const mkDeps = (diff, jestResult) => {
    const copied = [];
    const summary = [];
    return {
      copied,
      summary,
      deps: {
        gitDiff: () => diff,
        copyFile: (rel) => copied.push(rel),
        runJest: () => jestResult,
        writeSummary: (md) => summary.push(md),
        log: () => {}
      }
    };
  };
  const ctx = { title: 'feat(lib): x #1', branch: 'item/1-x', labels: [] };
  const diff = 'M\tlib/x.js\nA\ttest/unit/x.test.js\n';

  it('returns 1 when the new test passes on base', () => {
    const { deps, copied, summary } = mkDeps(diff, jestJson([['test/unit/x.test.js', 'passed']]));
    expect(run(ctx, deps)).toBe(1);
    expect(copied).toEqual(['test/unit/x.test.js']);
    expect(summary.join('')).toMatch(/FAIL/);
  });

  it('returns 0 when the new test fails on base', () => {
    const { deps } = mkDeps(diff, jestJson([['test/unit/x.test.js', 'failed']]));
    expect(run(ctx, deps)).toBe(0);
  });

  it('returns 0 without running jest when skipped', () => {
    const { deps, summary } = mkDeps(diff, null);
    deps.runJest = () => { throw new Error('must not run'); };
    expect(run({ ...ctx, labels: ['no-red-first'] }, deps)).toBe(0);
    expect(summary.join('')).toMatch(/Skipped/);
  });

  it('returns 0 with a notice when source changed but no test file did', () => {
    const { deps, summary } = mkDeps('M\tlib/x.js\n', null);
    deps.runJest = () => { throw new Error('must not run'); };
    expect(run(ctx, deps)).toBe(0);
    expect(summary.join('')).toMatch(/no test file/);
  });
});
