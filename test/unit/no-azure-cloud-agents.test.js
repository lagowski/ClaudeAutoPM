/**
 * Issue #1055 (part F of #1043): Azure cloud content is removed. No Azure or
 * Cosmos DB agent or script ships under packages/, and no manifest, agent
 * registry or team list names one of the removed agents.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

const REMOVED_AGENTS = [
  'azure-cloud-architect',
  'azure-openai-expert',
  'azure-devops-specialist',
  'cosmosdb-expert',
];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const rel = (p) => path.relative(ROOT, p);

describe('Azure cloud content (#1055)', () => {
  test('no Azure agent or script remains', () => {
    const files = walk(path.join(ROOT, 'packages'));

    const named = files.filter((f) => /^(azure|cosmosdb)/i.test(path.basename(f)));
    expect(named.map(rel)).toEqual([]);

    const listings = [
      ...files.filter((f) => path.basename(f) === 'plugin.json'),
      ...['.claude', 'autopm/.claude'].flatMap((d) => [
        path.join(ROOT, d, 'agents', 'AGENT-REGISTRY.md'),
        path.join(ROOT, d, 'teams.json'),
      ]),
    ];
    const naming = listings
      .filter((f) => fs.existsSync(f))
      .flatMap((f) => {
        const text = fs.readFileSync(f, 'utf8');
        return REMOVED_AGENTS.filter((a) => text.includes(a)).map((a) => `${rel(f)}: ${a}`);
      });
    expect(naming).toEqual([]);
  });
});
