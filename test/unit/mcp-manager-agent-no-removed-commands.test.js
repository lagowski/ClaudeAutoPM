/**
 * The mcp-manager agent must send the user to commands that exist (issue #1204).
 * `autopm mcp ...` was removed in v5.0.0; Claude Code has `claude mcp ...` and `/mcp`.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const FILES = [
  'packages/plugin-core/agents/core/mcp-manager.md',
  'autopm/.claude/agents/core/mcp-manager.md'
];
const REMOVED = /(?<![\w-])autopm (mcp|team|plugin|agent|context|obsidian)\b/;
// `/mcp` the slash command, not the folder in `.claude/mcp/*.md` or `.claude/mcp-servers.json`
const SLASH_MCP = /(?<![\w./-])\/mcp(?![\w/-])/;

const lines = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').split(/\r?\n/);
const advice = (file) => lines(file).filter((l) => l.includes('claude mcp') || SLASH_MCP.test(l));

describe('mcp-manager agent', () => {
  it('the mcp-manager agent names no removed autopm command', () => {
    const found = FILES.flatMap((file) =>
      lines(file).flatMap((text, i) => (REMOVED.test(text) ? [`${file}:${i + 1}: ${text}`] : []))
    );
    expect(found).toEqual([]);
  });

  it.each(FILES)('the mcp-manager agent names the Claude Code commands: %s', (file) => {
    const text = lines(file).join('\n');
    expect(text).toContain('claude mcp list');
    expect(text).toContain('claude mcp add');
    expect(text).toMatch(SLASH_MCP);
  });

  it('both copies of the mcp-manager agent give the same advice', () => {
    const [source, payload] = FILES.map(advice);
    expect(source).not.toEqual([]);
    expect(payload).toEqual(source);
  });
});
