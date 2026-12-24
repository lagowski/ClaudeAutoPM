/**
 * The four example scripts of the `databases` plugin (#1194).
 *
 * Each script runs as a child process with stub database clients first in PATH,
 * a temp HOME and a temp TMPDIR: no database is reached and nothing is sent.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const SCRIPTS = path.join(__dirname, '../../packages/plugin-databases/scripts/examples');

describe('databases example scripts', () => {
  let tmp;
  let bin;

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'db-examples-'));
    bin = path.join(tmp, 'bin');
    fs.mkdirSync(bin);
  });

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  function stub(name, body) {
    fs.writeFileSync(path.join(bin, name), `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 });
  }

  function run(script, args = []) {
    const result = spawnSync('bash', [path.join(SCRIPTS, script), ...args], {
      encoding: 'utf8',
      env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: tmp, TMPDIR: tmp, STUB_DIR: tmp },
      timeout: 30000
    });
    return { status: result.status, stdout: result.stdout, output: result.stdout + result.stderr };
  }

  const lastLine = (text) => text.trimEnd().split('\n').pop();

  function stubRedis(hits, misses) {
    stub('redis-cli', `case "$*" in
  *PING*) echo PONG ;;
  *"INFO memory"*) echo "used_memory_human:1M" ;;
  *"INFO stats"*) printf 'keyspace_hits:${hits}\\r\\nkeyspace_misses:${misses}\\r\\n' ;;
  *"INFO clients"*) echo "connected_clients:1" ;;
  *"SLOWLOG LEN"*) echo 0 ;;
esac`);
  }

  test('redis-cache-stats.sh with no hits and no misses runs to the end', () => {
    stubRedis(0, 0);

    const { status, stdout } = run('redis-cache-stats.sh');

    expect(status).toBe(0);
    expect(stdout).toContain('Hit rate: not known yet (no hits and no misses)');
    expect(lastLine(stdout)).toContain('Redis cache analysis complete');
  });

  test('redis-cache-stats.sh with 90 hits and 10 misses prints the hit rate', () => {
    stubRedis(90, 10);

    const { status, stdout } = run('redis-cache-stats.sh');

    expect(status).toBe(0);
    expect(stdout).toContain('Hit Rate: 90.00%');
    expect(stdout).not.toContain('not known yet');
  });

  test("mongodb-shard-check.sh works with a sed that rejects -i ''", () => {
    const realSed = execFileSync('bash', ['-c', 'command -v sed'], { encoding: 'utf8' }).trim();
    stub('sed', `previous=
for arg in "$@"; do
  if [ "$previous" = "-i" ] && [ -z "$arg" ]; then
    echo "sed: can't read $3: No such file or directory" >&2
    exit 2
  fi
  previous="$arg"
done
exec ${realSed} "$@"`);
    stub('mongosh', `while [ $# -gt 0 ]; do
  [ "$1" = "--file" ] && cp "$2" "$STUB_DIR/given.js"
  shift
done`);

    const { status, output } = run('mongodb-shard-check.sh', ['shop', 'users']);

    expect(output).not.toContain("can't read");
    expect(status).toBe(0);
    const given = fs.readFileSync(path.join(tmp, 'given.js'), 'utf8');
    expect(given).toContain('getSiblingDB("shop")');
    expect(given).toContain('getCollection("users")');
    // Both temp files are gone: only the stubs' own entries remain.
    expect(fs.readdirSync(tmp).sort()).toEqual(['bin', 'given.js']);
  });

  test('bigquery-cost-analyze.sh shows why a refused bq failed', () => {
    stub('bq', 'echo "BigQuery error: Access Denied: user cannot query" >&2\nexit 1');

    const { status, output } = run('bigquery-cost-analyze.sh', ['demo-project', 'shop']);

    expect(status).toBe(1);
    expect(output).toContain('Access Denied');
    expect(output).toContain('bq failed (exit 1)');
  });

  test('bigquery-cost-analyze.sh keeps the exit code and a message that bq prints on stdout', () => {
    stub('bq', 'echo "BigQuery error in query operation: quota"\nexit 3');

    const { status, stdout } = run('bigquery-cost-analyze.sh', ['demo-project']);

    expect(status).toBe(3);
    expect(stdout).toContain('BigQuery error in query operation: quota');
    expect(stdout).toContain('bq failed (exit 3)');
  });

  test('bigquery-cost-analyze.sh cuts a long answer and runs to the end', () => {
    // Far more than a pipe buffer: `bq query | head` would end bq with SIGPIPE.
    stub('bq', 'for i in {1..20000}; do echo "row $i ........................................"; done');

    const { status, stdout } = run('bigquery-cost-analyze.sh', ['demo-project', 'shop']);

    expect(status).toBe(0);
    expect(stdout).not.toContain('bq failed');
    // 50 lines for each of the first two queries, 100 for the third.
    expect(stdout.match(/^row \d+ /gm)).toHaveLength(200);
    expect(lastLine(stdout)).toContain('BigQuery cost analysis complete');
  });

  test('postgres-index-analyze.sh asks for columns that the views have', () => {
    stub('psql', `n=$(ls "$STUB_DIR" | grep -c '^query')
while [ $# -gt 0 ]; do
  [ "$1" = "-c" ] && printf '%s' "$2" > "$STUB_DIR/query$n"
  shift
done`);

    const { status } = run('postgres-index-analyze.sh', ['shop']);

    expect(status).toBe(0);
    const queries = [0, 1, 2, 3].map((n) => fs.readFileSync(path.join(tmp, `query${n}`), 'utf8'));
    const selectFrom = (view) => {
      const query = queries.find((q) => new RegExp(`FROM ${view}\\b`).test(q));
      return { query, list: query.slice(query.indexOf('SELECT'), query.indexOf(`FROM ${view}`)) };
    };

    const indexes = selectFrom('pg_stat_user_indexes');
    expect(indexes.list).not.toMatch(/\b(tablename|indexname)\b/);
    expect(indexes.list).toMatch(/\brelname\b/);
    expect(indexes.list).toMatch(/\bindexrelname\b/);

    const tables = selectFrom('pg_stat_user_tables');
    expect(tables.list).not.toMatch(/\b(tablename|indexname)\b/);
    expect(tables.list).toMatch(/\brelname\b/);
    expect(tables.query).toContain('AND relname NOT IN');
    expect(tables.query).not.toContain("||'.'||tablename");
    // pg_indexes keeps its own column name.
    expect(tables.query).toContain('SELECT DISTINCT tablename');
  });
});
