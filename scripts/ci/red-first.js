#!/usr/bin/env node
/**
 * red-first (#956): a PR's added or modified tests (test/**\/*.test.js) must
 * fail on the base commit. They are copied over a checkout of the base and run
 * with jest; if they ALL pass there, they prove nothing about the change and
 * the check fails.
 *
 * Usage (CI): node scripts/ci/red-first.js --head <dir> --base <dir>
 *   env BASE_SHA, HEAD_SHA, PR_TITLE, HEAD_REF, PR_LABELS (JSON array of names)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const TEST_RE = /^test\/.+\.test\.js$/;
const SKIP_LABEL = 'no-red-first';

function parseNameStatus(text) {
  return String(text)
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('\t');
      return { status: parts[0][0], path: parts[parts.length - 1] };
    });
}

function selectTestFiles(changes) {
  return changes
    .filter((c) => ['A', 'M', 'R', 'C'].includes(c.status) && TEST_RE.test(c.path))
    .map((c) => c.path);
}

function isNonSource(p) {
  return p.startsWith('test/') || p.startsWith('docs/') || p.startsWith('docs-site/') ||
    p.endsWith('.md');
}

function skipReason({ changes, title = '', branch = '', labels = [] }) {
  if (labels.includes(SKIP_LABEL)) return `label \`${SKIP_LABEL}\` is set`;
  if (/^sync:/i.test(title.trim()) || branch.startsWith('sync/')) {
    return 'sync PR (title `sync:` or branch `sync/*`)';
  }
  const source = changes.filter((c) => c.status !== 'D' && !isNonSource(c.path));
  if (source.length === 0) return 'no source changed outside test/ and docs';
  return null;
}

function evaluate(jestJson, files) {
  const results = (jestJson && jestJson.testResults) || [];
  const rows = files.map((file) => {
    const hit = results.find((r) => r.name.split(path.sep).join('/').endsWith(`/${file}`));
    return { file, status: hit ? hit.status : 'not run' };
  });
  if (rows.some((r) => r.status === 'failed')) {
    return { ok: true, reason: 'at least one changed test fails on the base commit', rows };
  }
  if (rows.every((r) => r.status === 'not run')) {
    return { ok: false, reason: 'jest produced no results for the changed tests on the base commit', rows };
  }
  return {
    ok: false,
    reason: `all ${rows.length} changed test file(s) pass on the base commit: they do not prove the change`,
    rows
  };
}

function formatSummary({ ok, reason, rows = [], skipped = false }) {
  const head = skipped
    ? `## red-first: Skipped\n\n${reason}\n`
    : `## red-first: ${ok ? 'PASS' : 'FAIL'}\n\n${reason}\n`;
  if (!rows.length) return head;
  const table = rows.map((r) => `| \`${r.file}\` | ${r.status} |`).join('\n');
  return `${head}\n| Test file (run on base) | Result |\n|---|---|\n${table}\n`;
}

function run(ctx, deps) {
  const changes = parseNameStatus(deps.gitDiff());
  const reason = skipReason({ ...ctx, changes });
  if (reason) {
    deps.writeSummary(formatSummary({ skipped: true, reason }));
    deps.log(`red-first skipped: ${reason}`);
    return 0;
  }
  const files = selectTestFiles(changes);
  if (!files.length) {
    const msg = 'source changed but no test file under test/ was added or modified';
    deps.writeSummary(formatSummary({ ok: true, reason: msg }));
    deps.log(`::notice::red-first: ${msg}`);
    return 0;
  }
  files.forEach((f) => deps.copyFile(f));
  const result = evaluate(deps.runJest(files), files);
  deps.writeSummary(formatSummary(result));
  deps.log(`red-first ${result.ok ? 'passed' : 'failed'}: ${result.reason}`);
  return result.ok ? 0 : 1;
}

function arg(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function main() {
  const headDir = path.resolve(arg('--head') || '.');
  const baseDir = path.resolve(arg('--base') || '');
  const { BASE_SHA, HEAD_SHA } = process.env;
  if (!arg('--base') || !BASE_SHA || !HEAD_SHA) {
    console.error('❌ usage: red-first.js --head <dir> --base <dir> (env BASE_SHA, HEAD_SHA)');
    return 2;
  }
  let labels = [];
  try { labels = JSON.parse(process.env.PR_LABELS || '[]'); } catch { labels = []; }
  const outFile = path.join(baseDir, '.red-first-jest.json');

  return run(
    { title: process.env.PR_TITLE || '', branch: process.env.HEAD_REF || '', labels },
    {
      gitDiff: () => execFileSync(
        'git', ['diff', '--name-status', '-M', `${BASE_SHA}...${HEAD_SHA}`],
        { cwd: headDir, encoding: 'utf8' }
      ),
      copyFile: (rel) => {
        fs.mkdirSync(path.dirname(path.join(baseDir, rel)), { recursive: true });
        fs.copyFileSync(path.join(headDir, rel), path.join(baseDir, rel));
      },
      runJest: (files) => {
        const r = spawnSync(
          'npx',
          ['jest', '--ci', '--json', `--outputFile=${outFile}`, '--runTestsByPath', ...files],
          { cwd: baseDir, stdio: 'inherit' }
        );
        if (r.error) console.error(r.error.message);
        try { return JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch { return null; }
      },
      writeSummary: (md) => {
        if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
        console.log(md);
      },
      log: (m) => console.log(m)
    }
  );
}

module.exports = { parseNameStatus, selectTestFiles, isNonSource, skipReason, evaluate, formatSummary, run };

if (require.main === module) process.exit(main());
