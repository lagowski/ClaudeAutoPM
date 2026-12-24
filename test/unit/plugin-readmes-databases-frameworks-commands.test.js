const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const removed = /(?<![\w-])autopm (mcp|team|plugin|agent|context|obsidian)\b/;
const marketplaceNames = { databases: 'db', frameworks: 'framework' };

test('the `databases` and `frameworks` READMEs name no removed autopm command and the install line of the marketplace', () => {
  const problems = Object.entries(marketplaceNames).flatMap(([folder, plugin]) => {
    const file = `packages/plugin-${folder}/README.md`;
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const found = text
      .split('\n')
      .flatMap((line, i) => (removed.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : []));
    const install = `/plugin install ${plugin}@claudeautopm`;
    if (!text.includes(install)) found.push(`${file}: missing ${install}`);
    return found;
  });

  expect(problems).toEqual([]);
});
