/**
 * Every plugin command's YAML frontmatter must parse (#1074).
 * An unquoted `@` (a reserved YAML indicator) made Claude Code drop all
 * metadata of 8 commands at runtime.
 */
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');

const PACKAGES = path.join(__dirname, '..', '..', 'packages');

function commandFiles() {
  const files = [];
  for (const pkg of fs.readdirSync(PACKAGES)) {
    const dir = path.join(PACKAGES, pkg, 'commands');
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith('.md')) files.push(path.join(dir, name));
    }
  }
  return files;
}

function frontmatter(file) {
  const match = fs.readFileSync(file, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  return match ? match[1] : null;
}

describe('plugin command frontmatter', () => {
  test('finds plugin command files', () => {
    expect(commandFiles().length).toBeGreaterThan(0);
  });

  test('every plugin command frontmatter parses as YAML', () => {
    const failures = [];
    for (const file of commandFiles()) {
      const block = frontmatter(file);
      if (block === null) continue;
      try {
        YAML.parse(block);
      } catch (e) {
        failures.push(`${path.relative(PACKAGES, file)}: ${e.message.split('\n')[0]}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test('quoted agent references stay strings starting with @', () => {
    const file = path.join(PACKAGES, 'plugin-ml', 'commands', 'data-pipeline.md');
    const data = YAML.parse(frontmatter(file));
    expect(data.tools).toEqual([
      '@data:kedro-pipeline-expert',
      '@data:airflow-orchestration-expert',
      'Read',
      'Write',
      'Bash',
    ]);
  });
});
