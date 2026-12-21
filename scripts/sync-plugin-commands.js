#!/usr/bin/env node
/**
 * Sync command prompt files from plugin packages (source of truth) into the
 * installable payload at `autopm/` + `.claude/commands`.
 *
 * Scope: every "*.md" file anywhere under packages/<plugin>/commands/
 * (recursively, so a plugin may keep its files in a subdirectory of commands/)
 * that has a same-basename counterpart in the flat payload commands dir.
 * Plugin-only commands and payload-only commands are left alone.
 *
 * Plugins whose manifest sets a commands `namePrefix` store files without their namespace prefix
 * (`commands/issue-start.md`; Claude Code adds `/pm:` from the plugin name).
 * Their payload counterpart keeps the old name (`pm:issue-start.md`), issue #904.
 * A command that had no prefix before (plugin core's `code-rabbit.md`, now /core:code-rabbit, #907)
 * still pairs with its unprefixed payload copy until the installer stops shipping commands.
 *
 * Plugin agents are namespaced `<plugin>:<agent>` in the plugin copies (issue #909); the payload
 * keeps the bare agent names until marketplace step 10/11, so the copy strips the namespace.
 *
 * Usage:
 *   node scripts/sync-plugin-commands.js          # copy plugin -> payload
 *   node scripts/sync-plugin-commands.js --check  # exit 1 if any pair diverges
 *
 * Plugin bodies reach their scripts via ${CLAUDE_PLUGIN_ROOT}/scripts/ (a cached
 * plugin holds only its own dir, issue #908). The payload copy maps that back to
 * .claude/scripts/, where `autopm install` puts the scripts.
 *
 * Guarded by test/unit/plugin-command-sync.test.js (issue #609).
 * Note: scripts/sync-plugin-scripts.js (issue #610) does the same for
 * scripts; the two can be consolidated later.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAYLOAD_COMMANDS = path.join(ROOT, 'autopm', '.claude', 'commands');
const PACKAGES_DIR = path.join(ROOT, 'packages');

// The `namePrefix` of a plugin's auto-discovered commands entry
// (.claude-plugin/plugin.json metadata.commands), e.g. 'pm' for plugin-pm.
// PluginManager uses the same key when it installs the files (#904).
function namePrefix(pkg) {
  const manifest = path.join(PACKAGES_DIR, pkg, '.claude-plugin', 'plugin.json');
  if (!fs.existsSync(manifest)) return null;
  const commands = (JSON.parse(fs.readFileSync(manifest, 'utf8')).metadata || {}).commands || [];
  const entry = commands.find((c) => c.namePrefix);
  return entry ? entry.namePrefix : null;
}

function manifestName(pkg) {
  const manifest = path.join(PACKAGES_DIR, pkg, '.claude-plugin', 'plugin.json');
  return fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')).name : null;
}

// Agent name -> { plugin, pkg, file } for every agent file under packages/*/agents (#909).
function agentIndex() {
  const index = new Map();
  for (const pkg of fs.readdirSync(PACKAGES_DIR)) {
    const agentsDir = path.join(PACKAGES_DIR, pkg, 'agents');
    const plugin = manifestName(pkg);
    if (!plugin || !fs.existsSync(agentsDir)) continue;
    for (const file of collectMarkdownFiles(agentsDir)) {
      if (path.basename(file) === 'README.md') continue;
      index.set(path.basename(file, '.md'), { plugin, pkg, file });
    }
  }
  return index;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Matches an agent reference: m[1] is the `<plugin>:` namespace (or undefined), m[2] the agent.
// Skips paths and file names (`agents/core/code-analyzer.md`) and an agent's own `name:` line.
function agentRefPattern(index = agentIndex()) {
  const plugins = fs.readdirSync(PACKAGES_DIR).map(manifestName).filter(Boolean);
  const names = [...index.keys()].sort((a, b) => b.length - a.length);
  const alt = (list) => list.map(escapeRe).join('|');
  return new RegExp(
    `(?<![\\w:/.-])(?<!^name:[ \\t]*)((?:${alt(plugins)}):)?(${alt(names)})(?![\\w-]|\\.\\w)`,
    'gm'
  );
}

function stripAgentNamespaces(text, index = agentIndex()) {
  return text.replace(agentRefPattern(index), (m, ns, name) => (ns && index.get(name).plugin === ns.slice(0, -1) ? name : m));
}

// Plugin body -> payload body: bare agent names (#909), payload script paths (#908).
function toPayload(content, index = agentIndex()) {
  return stripAgentNamespaces(content, index).split('${CLAUDE_PLUGIN_ROOT}/scripts/').join('.claude/scripts/');
}

function collectMarkdownFiles(dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectMarkdownFiles(fullPath, result);
    } else if (entry.name.endsWith('.md')) {
      result.push(fullPath);
    }
  }
  return result;
}

function pluginCommandFiles() {
  const result = [];
  for (const pkg of fs.readdirSync(PACKAGES_DIR)) {
    const commandsDir = path.join(PACKAGES_DIR, pkg, 'commands');
    if (!fs.existsSync(commandsDir) || !fs.statSync(commandsDir).isDirectory()) continue;
    const prefix = namePrefix(pkg);
    for (const file of collectMarkdownFiles(commandsDir)) {
      const base = path.basename(file);
      const name = prefix && !base.includes(':') ? `${prefix}:${base}` : base;
      result.push({ plugin: pkg, name, file });
    }
  }
  return result;
}

// Plugin command files with a payload counterpart: [{ plugin, name, file, payloadFile }].
// The payload copy is `<name>` or, when that doesn't exist, the legacy unprefixed basename (#907).
function pairs() {
  const owners = new Map();
  const result = [];
  for (const { plugin, name, file } of pluginCommandFiles()) {
    if (owners.has(name) && owners.get(name) !== plugin) {
      throw new Error(`${name} exists in both ${owners.get(name)} and ${plugin}`);
    }
    owners.set(name, plugin);

    const payloadFile = [name, path.basename(file)]
      .map((n) => path.join(PAYLOAD_COMMANDS, n))
      .find((f) => fs.existsSync(f));
    if (payloadFile) result.push({ plugin, name, file, payloadFile }); // else plugin-only command
  }
  return result;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const diverged = [];
  let synced = 0;
  let identical = 0;
  const agents = agentIndex();

  let all;
  try {
    all = pairs();
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  }

  for (const { plugin, name, file, payloadFile } of all) {
    const pluginContent = Buffer.from(toPayload(fs.readFileSync(file, 'utf8'), agents));
    if (pluginContent.equals(fs.readFileSync(payloadFile))) {
      identical++;
      continue;
    }

    if (checkOnly) {
      diverged.push(`${name}  (packages/${plugin}/commands -> payload)`);
    } else {
      fs.writeFileSync(payloadFile, pluginContent);
      console.log(`synced: ${name}  (from packages/${plugin}/commands)`);
      synced++;
    }
  }

  if (checkOnly) {
    if (diverged.length > 0) {
      console.error('Diverged command copies (run "npm run sync:commands" after editing the plugin copy):');
      for (const d of diverged) console.error(`  ${d}`);
      process.exit(1);
    }
    console.log(`OK: ${identical} shared command files in sync.`);
  } else {
    console.log(`Done: ${synced} synced, ${identical} already in sync.`);
  }
}

if (require.main === module) main();

module.exports = { pluginCommandFiles, pairs, toPayload, agentIndex, agentRefPattern, stripAgentNamespaces };
