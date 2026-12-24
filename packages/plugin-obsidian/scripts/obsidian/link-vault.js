#!/usr/bin/env node
/**
 * link-vault.js — Scan project markdown files and inject [[wikilinks]]
 *
 * Adds wikilinks to connected content to each file, in a marked block in its
 * `## Related` section. Text outside the block is never changed.
 * Scans issues, epics, PRDs for cross-references (#NNN, epic names, PR references).
 *
 * Usage:
 *   node link-vault.js [--project-root DIR] [--dry-run]
 *
 * Node built-ins only.
 */

import { readFileSync, writeFileSync, existsSync, readdirSync, realpathSync } from 'node:fs';
import { join, basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ─── Output helpers ─────────────────────────────────────────────────

function log(msg)  { process.stdout.write(`[link]  ${msg}\n`); }
function warn(msg) { process.stderr.write(`[warn]  ${msg}\n`); }

// ─── Argument parsing ───────────────────────────────────────────────

function parseArgs(argv) {
  const args = { projectRoot: null, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case '--project-root':
        args.projectRoot = argv[++i];
        break;
      case '--dry-run':
      case '--check':
        args.dryRun = true;
        break;
      case '-h':
      case '--help':
        console.log('Usage: link-vault.js [--project-root DIR] [--dry-run]');
        console.log('  Scans project files and injects [[wikilinks]] for Obsidian Graph View');
        process.exit(0);
    }
  }
  return args;
}

// ─── File discovery ─────────────────────────────────────────────────

function findMarkdownFiles(dir) {
  const files = [];
  if (!existsSync(dir)) return files;

  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
      files.push(...findMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files;
}

// ─── Frontmatter parsing ────────────────────────────────────────────

function parseFrontmatter(content) {
  const match = content.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) return {};
  const fm = {};
  for (const line of match[1].split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const key = line.slice(0, colonIdx).trim();
      let value = line.slice(colonIdx + 1).trim();
      // Strip quotes
      if ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      fm[key] = value;
    }
  }
  return fm;
}

// ─── Reference detection ────────────────────────────────────────────

function findReferences(content, filePath, projectRoot) {
  const refs = new Set();

  // Find #NNN issue references (not inside wikilinks already)
  const issueRefs = content.matchAll(/(?<!\[\[)#(\d{1,5})(?!\d)(?!\|)(?!\])/g);
  for (const match of issueRefs) {
    const num = match[1];
    // Check if issue file exists
    const issueFile = join(projectRoot, 'issues', `${num}.md`);
    const claudeIssueFile = join(projectRoot, '.claude', 'issues', `${num}.md`);
    if (existsSync(issueFile) || existsSync(claudeIssueFile)) {
      refs.add(`[[issues/${num}|#${num}]]`);
    }
  }

  // Find epic references in depends_on, parent fields
  const fm = parseFrontmatter(content);

  if (fm.depends_on) {
    // Parse array-like: [538, 539]
    const deps = fm.depends_on.replace(/[\[\]]/g, '').split(',').map(s => s.trim()).filter(Boolean);
    for (const dep of deps) {
      // Find which epic this task belongs to
      const epicDirs = existsSync(join(projectRoot, '.claude', 'epics'))
        ? readdirSync(join(projectRoot, '.claude', 'epics'))
        : [];
      for (const epicName of epicDirs) {
        const taskFile = join(projectRoot, '.claude', 'epics', epicName, `${dep}.md`);
        if (existsSync(taskFile)) {
          refs.add(`[[epics/${epicName}/${dep}|Task #${dep}]]`);
        }
      }
    }
  }

  if (fm.github && fm.github.includes('/issues/')) {
    const ghNum = fm.github.match(/\/issues\/(\d+)/);
    if (ghNum) {
      refs.add(`[[issues/${ghNum[1]}|#${ghNum[1]}]]`);
    }
  }

  // Detect parent epic from file path
  const relPath = relative(projectRoot, filePath);
  const epicMatch = relPath.match(/\.claude\/epics\/([^/]+)\//);
  if (epicMatch) {
    const epicName = epicMatch[1];
    const taskNum = basename(filePath, '.md');
    // Link to parent epic if this is a task file
    if (/^\d+$/.test(taskNum)) {
      refs.add(`[[epics/${epicName}/epic|${epicName}]]`);
    }
  }

  // Find PRD references
  if (fm.prd) {
    refs.add(`[[prds/${fm.prd}|${fm.prd}]]`);
  }

  return [...refs];
}

// ─── Wikilink injection ─────────────────────────────────────────────

// The script owns these two lines and what stands between them, nothing else.
const BLOCK_START = '<!-- obsidian:link start -->';
const BLOCK_END = '<!-- obsidian:link end -->';

// The text of each line for matching; a line in a code fence matches nothing.
// A fence that is never closed does not count: it would hide the block that is
// added after it, and each run would add one more.
function visibleLines(lines) {
  const texts = lines.map(line => line.trimEnd());
  const visible = [...texts];
  for (let i = 0; i < texts.length; i++) {
    const open = texts[i].match(/^ {0,3}(`{3,}|~{3,})/);
    if (!open) continue;
    const close = texts.findIndex((text, j) =>
      j > i && text.trim().startsWith(open[1]) && new Set(text.trim()).size === 1);
    if (close === -1) continue;
    visible.fill(null, i, close + 1);
    i = close;
  }
  return visible;
}

function injectRelatedSection(content, links) {
  if (links.length === 0) return { content, changed: false };

  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(/(?<=\n)/);
  const visible = visibleLines(lines);
  const block = [BLOCK_START, ...links.map(l => `- ${l}`), BLOCK_END].join(eol) + eol;
  const done = result => ({ content: result, changed: result !== content });

  // A block is the last start line before an end line, so a start line that
  // lost its end never takes the user's text below it.
  let open = -1;
  for (let i = 0; i < lines.length; i++) {
    if (visible[i] === BLOCK_START) open = i;
    if (visible[i] === BLOCK_END && open !== -1) {
      const own = lines[i].endsWith('\n') ? block : block.slice(0, -eol.length);
      return done(lines.slice(0, open).join('') + own + lines.slice(i + 1).join(''));
    }
  }

  // Ends the text with one empty line, so that what follows stands apart
  const spaced = text => {
    const ended = text === '' || text.endsWith('\n') ? text : text + eol;
    return /(^|\n)[ \t\r]*\n$/.test(ended) ? ended : ended + eol;
  };

  const heading = visible.indexOf('## Related');
  if (heading === -1) {
    return done(`${spaced(content)}## Related${eol}${eol}${block}`);
  }

  let next = heading + 1;
  while (next < lines.length && !/^#{1,2}(\s|$)/.test(visible[next] ?? '')) next++;

  // An older version wrote the links without a block: they move into it
  const generated = new Set(links.map(l => `- ${l}`));
  // The empty lines that end the section stay between the block and what follows
  let end = next;
  while (end > heading + 1 && lines[end - 1].trim() === '') end--;
  const section = lines.slice(heading + 1, end).filter((_, i) => !generated.has(visible[heading + 1 + i]));
  while (section.length > 0 && section[section.length - 1].trim() === '') section.pop();

  const before = lines.slice(0, heading + 1).join('') + section.join('');
  return done(spaced(before) + block + lines.slice(end).join(''));
}

// ─── Main ───────────────────────────────────────────────────────────

function main() {
  const userArgs = process.argv.slice(2);
  const args = parseArgs(userArgs);

  const projectRoot = args.projectRoot ? resolve(args.projectRoot) : process.cwd();

  // Directories to scan for wikilink injection
  const scanDirs = [
    join(projectRoot, 'issues'),
    join(projectRoot, '.claude', 'issues'),
    join(projectRoot, '.claude', 'epics'),
    join(projectRoot, '.claude', 'prds'),
    join(projectRoot, 'prds'),
  ];

  let totalFiles = 0;
  let linkedFiles = 0;
  let totalLinks = 0;

  // .claude/issues can be a link to issues/: each file is handled once
  const seen = new Set();

  for (const dir of scanDirs) {
    const files = findMarkdownFiles(dir);
    for (const filePath of files) {
      const realPath = realpathSync(filePath);
      if (seen.has(realPath)) continue;
      seen.add(realPath);
      totalFiles++;

      const content = readFileSync(filePath, 'utf8');
      const links = findReferences(content, filePath, projectRoot);

      if (links.length === 0) continue;

      const { content: newContent, changed } = injectRelatedSection(content, links);

      if (changed) {
        if (args.dryRun) {
          log(`Would link: ${relative(projectRoot, filePath)} (${links.length} links)`);
        } else {
          writeFileSync(filePath, newContent, 'utf8');
          log(`Linked: ${relative(projectRoot, filePath)} (${links.length} links)`);
        }
        linkedFiles++;
        totalLinks += links.length;
      }
    }
  }

  console.log('');
  if (args.dryRun) {
    console.log(`Dry-run: ${linkedFiles} files would be linked (${totalLinks} links) out of ${totalFiles} scanned`);
  } else {
    console.log(`${linkedFiles} files linked (${totalLinks} links) out of ${totalFiles} scanned`);
  }
}

main();
