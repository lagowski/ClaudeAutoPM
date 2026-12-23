/**
 * Every plugin command and agent carries the metadata Claude Code shows (#1075).
 * Without a `description` neither the user nor Claude can pick the command, and
 * any .md file in agents/ is loaded as an agent.
 */
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');

const PACKAGES = path.join(__dirname, '..', '..', 'packages');

// Index files kept in a commands/ directory, relative to packages/. None today.
const INDEX_FILES = [];

function markdownFiles(kind) {
  return fs.readdirSync(PACKAGES).flatMap((pkg) => {
    const dir = path.join(PACKAGES, pkg, kind);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { recursive: true })
      .filter((name) => name.endsWith('.md'))
      .map((name) => path.posix.join(pkg, kind, name.split(path.sep).join('/')));
  });
}

function missingFields(file, fields) {
  const text = fs.readFileSync(path.join(PACKAGES, file), 'utf8');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) return [`${file}: no frontmatter`];
  const data = YAML.parse(match[1]) || {};
  return fields
    .filter((field) => typeof data[field] !== 'string' || data[field].trim() === '')
    .map((field) => `${file}: no ${field}`);
}

describe('plugin command and agent metadata', () => {
  test('every plugin command has a frontmatter description and agents/ holds only agents', () => {
    const commands = markdownFiles('commands').filter((file) => !INDEX_FILES.includes(file));
    const agents = markdownFiles('agents');
    expect(commands.length).toBeGreaterThan(0);
    expect(agents.length).toBeGreaterThan(0);

    expect([
      ...commands.flatMap((file) => missingFields(file, ['description'])),
      ...agents.flatMap((file) => missingFields(file, ['name', 'description'])),
    ]).toEqual([]);
  });
});
