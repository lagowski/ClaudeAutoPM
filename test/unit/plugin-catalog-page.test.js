const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const marketplace = JSON.parse(
  fs.readFileSync(path.join(root, '.claude-plugin', 'marketplace.json'), 'utf8')
);
const pagePath = path.join(root, 'docs-site', 'docs', 'plugins', 'index.md');

function walk(dir, pred) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p, pred) : pred(p) ? [p] : [];
  });
}

function counts(source) {
  const dir = path.join(root, source);
  return {
    agents: walk(path.join(dir, 'agents'), (p) => p.endsWith('.md')).length,
    commands: walk(path.join(dir, 'commands'), (p) => p.endsWith('.md')).length,
    skills: walk(path.join(dir, 'skills'), (p) => path.basename(p) === 'SKILL.md').length,
    hooks: fs.existsSync(path.join(dir, 'hooks', 'hooks.json'))
  };
}

describe('plugin catalog page', () => {
  it('the plugins page matches the marketplace', () => {
    expect(fs.existsSync(pagePath)).toBe(true);
    const page = fs.readFileSync(pagePath, 'utf8');
    expect(marketplace.plugins.length).toBeGreaterThan(0);

    for (const plugin of marketplace.plugins) {
      const manifest = JSON.parse(
        fs.readFileSync(path.join(root, plugin.source, '.claude-plugin', 'plugin.json'), 'utf8')
      );
      const c = counts(plugin.source);
      const section = page.split(/^## /m).find((s) => s.startsWith(`${plugin.name}\n`));
      expect(section).toBeDefined();
      expect(section).toContain(`Version: ${manifest.version}`);
      expect(section).toContain(`/plugin install ${plugin.name}@claudeautopm`);
      expect(section).toContain(
        `Agents: ${c.agents} · Commands: ${c.commands} · Skills: ${c.skills} · Hooks: ${c.hooks ? 'yes' : 'no'}`
      );
    }
    expect(page).toContain('/plugin marketplace add lagowski/ClaudeAutoPM');
  });

  it('regenerating the page produces no diff', () => {
    const { render } = require('../../scripts/generate-plugin-catalog');
    expect(fs.readFileSync(pagePath, 'utf8')).toBe(render());
  });

  it('serves the docs from the custom domain', () => {
    const cname = path.join(root, 'docs-site', 'docs', 'public', 'CNAME');
    expect(fs.readFileSync(cname, 'utf8').trim()).toBe('autopm.lagowski.es');
    const config = fs.readFileSync(
      path.join(root, 'docs-site', 'docs', '.vitepress', 'config.ts'), 'utf8');
    expect(config).toMatch(/base:\s*'\/'/);
    expect(config).toContain("'/plugins/'");
  });
});
