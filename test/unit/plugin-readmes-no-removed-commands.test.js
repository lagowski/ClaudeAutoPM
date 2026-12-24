const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const removed = /(?<![\w-])autopm (mcp|team|plugin|agent|context|obsidian)\b/;

test('the devops and cloud READMEs name no removed autopm command', () => {
  const problems = ['devops', 'cloud'].flatMap((name) => {
    const file = `packages/plugin-${name}/README.md`;
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const found = text
      .split('\n')
      .flatMap((line, i) => (removed.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : []));
    const install = `/plugin install ${name}@claudeautopm`;
    if (!text.includes(install)) found.push(`${file}: missing ${install}`);
    return found;
  });

  expect(problems).toEqual([]);
});
