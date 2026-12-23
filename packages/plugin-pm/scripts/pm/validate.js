const fs = require('fs');
const path = require('path');
const { parse } = require('./lib/yaml-parse');
const { findAllEpicDirs, findEpicDirs, isEpicDir } = require('./lib/epic-discovery');

// Opening `---` line, YAML text, closing `---` line; only at the start of the file
const FRONTMATTER = /^(\s*---[ \t]*\r?\n)((?:[^\n]*\n)*?)(---[ \t]*(?:\r?\n|$))/;
const FRONTMATTER_OPEN = /^\s*---[ \t]*(?:\r?\n|$)/;
const TASK_FILE = /^\d+.*\.md$/;

/**
 * PM System Validation Script
 * Enhanced with AUTO-FIXED / NEEDS INPUT format and template validation.
 */

async function validate() {
  const result = {
    errors: 0,
    warnings: 0,
    invalidFiles: 0,
    autoFixed: [],
    needsInput: [],
    messages: [],
    exitCode: 0
  };

  function addMessage(message) {
    result.messages.push(message);
    if (require.main === module) {
      console.log(message);
    }
  }

  // Helper: a path that was not checked is a finding, never a silent skip
  function addUnchecked(target, err) {
    const reason = err.message.split('\n')[0].replace(/:$/, '');
    result.needsInput.push(`[${target}] Cannot be checked: ${reason}`);
    result.invalidFiles++;
  }

  // Helper: list a folder; one that cannot be listed is reported and gives null
  function listDir(dir) {
    try {
      return fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      addUnchecked(dir, err);
      return null;
    }
  }

  // Helper: read frontmatter from a file; throws when it cannot be read or parsed
  function readFrontmatter(filePath) {
    const content = fs.readFileSync(filePath, 'utf8');
    if (!FRONTMATTER_OPEN.test(content)) return { hasFrontmatter: false };

    const match = content.match(FRONTMATTER);
    if (!match) throw new Error('Frontmatter is opened with --- but never closed');

    const yamlText = match[2];
    let fm;
    try {
      fm = parse(yamlText) ?? {};
    } catch (err) {
      throw new Error(`Invalid frontmatter: ${err.message}`);
    }
    // The built-in parser skips a line it does not know, where the yaml package throws
    const stray = yamlText.split(/\r?\n/).find(line => /^[^\s#\-\]}]/.test(line) && !/:(\s|$)/.test(line));
    if (stray || typeof fm !== 'object' || Array.isArray(fm)) {
      throw new Error(`Invalid frontmatter: not a "field: value" line: ${stray || yamlText.trim()}`);
    }
    return { fm, yamlText, body: content.slice(match[0].length), hasFrontmatter: true };
  }

  // Helper: write back frontmatter fix (scoped to frontmatter block only)
  function writeFrontmatterFix(filePath, fieldName, newValue) {
    const content = fs.readFileSync(filePath, 'utf8');
    const fmMatch = content.match(FRONTMATTER);

    const before = fmMatch[1];
    let fmBlock = fmMatch[2];
    const after = fmMatch[3];
    const rest = content.slice(fmMatch[0].length);

    // Only this line: `\s*` after an empty `updated:` would take the next field too
    const fieldRegex = new RegExp(`^${fieldName}:.*$`, 'm');
    if (fieldRegex.test(fmBlock)) {
      fmBlock = fmBlock.replace(fieldRegex, `${fieldName}: ${newValue}`);
    } else {
      fmBlock += `${fieldName}: ${newValue}\n`;
    }

    fs.writeFileSync(filePath, before + fmBlock + after + rest, 'utf8');
  }

  const now = new Date().toISOString();

  // Check directory structure
  try {
    if (!fs.existsSync('.claude') || !fs.statSync('.claude').isDirectory()) {
      result.errors++;
      result.needsInput.push('[.claude] Directory missing — run /pm:init');
      addMessage('');
      addMessage(`## Pre-Landing Review: 1 issues (0 auto-fixed, 1 needs input)`);
      addMessage('');
      addMessage('**NEEDS INPUT:**');
      addMessage('- [.claude] Directory missing — run /pm:init');
      return result;
    }
  } catch (err) {
    result.errors++;
  }

  // Collect every PRD, epic and task file
  const filesToCheck = [];

  function addMarkdownFiles(dir) {
    for (const entry of listDir(dir) || []) {
      if (entry.name.endsWith('.md')) filesToCheck.push(path.join(dir, entry.name));
    }
  }

  // Epic folders: flat ones, and those /pm:epic-split puts one folder deeper
  const epicDirs = new Set();
  for (const epic of findAllEpicDirs()) {
    epicDirs.add(epic.path);
    for (const subEpic of findEpicDirs(epic.path)) epicDirs.add(subEpic.path);
  }

  // Reports a folder with no epic.md in or below it, and adds task folders epic discovery passes over
  function checkEpicFolder(dir, isTopLevel) {
    const entries = listDir(dir);
    if (!entries) return;

    const hasTasks = entries.some(entry => TASK_FILE.test(entry.name));
    const hasEpic = [...epicDirs].some(p => (p === dir || p.startsWith(dir + path.sep)) && isEpicDir(p));
    if (!hasEpic && (isTopLevel || hasTasks)) result.needsInput.push(`[${dir}] Missing epic.md`);
    if (hasTasks) epicDirs.add(dir);
    if (isEpicDir(dir)) return;

    for (const entry of entries) {
      if (entry.isDirectory()) checkEpicFolder(path.join(dir, entry.name), false);
    }
  }

  const prdsRoot = path.join('.claude', 'prds');
  if (fs.existsSync(prdsRoot)) addMarkdownFiles(prdsRoot);

  const epicsRoot = path.join('.claude', 'epics');
  if (fs.existsSync(epicsRoot)) {
    for (const entry of listDir(epicsRoot) || []) {
      if (entry.isDirectory()) checkEpicFolder(path.join(epicsRoot, entry.name), true);
    }
  }
  for (const epicDir of epicDirs) addMarkdownFiles(epicDir);

  // Validate each file
  for (const filePath of filesToCheck) {
    try {
      const { fm, yamlText, body, hasFrontmatter } = readFrontmatter(filePath);
      const isTask = TASK_FILE.test(path.basename(filePath));
      const rel = filePath;

      if (!hasFrontmatter) {
        result.needsInput.push(`[${rel}] Missing frontmatter`);
        result.invalidFiles++;
        continue;
      }

      // AUTO-FIX: missing updated timestamp
      if (!fm.updated || fm.updated === '') {
        writeFrontmatterFix(filePath, 'updated', now);
        result.autoFixed.push(`[${rel}] Missing 'updated' → set to ${now}`);
      }

      // AUTO-FIX: wrong case in status field
      const validStatuses = ['backlog', 'in-progress', 'in_progress', 'complete', 'completed', 'done', 'open', 'closed', 'active', 'blocked', 'draft', 'review', 'approved', 'rejected'];
      if (fm.status) {
        const lower = String(fm.status).toLowerCase();
        if (fm.status !== lower && validStatuses.includes(lower)) {
          writeFrontmatterFix(filePath, 'status', lower);
          result.autoFixed.push(`[${rel}] Status '${fm.status}' → normalized to '${lower}'`);
        }
      }

      // NEEDS INPUT: check required sections via XML templates
      try {
        const templateReader = require(path.join(process.cwd(), '.claude', 'lib', 'template-reader'));

        // Determine template type based on path (normalize separators for Windows)
        const normalizedPath = filePath.split(path.sep).join('/');
        let templateName = null;
        if (normalizedPath.includes('/prds/')) templateName = 'prd.xml';
        else if (normalizedPath.endsWith('epic.md')) templateName = 'epic.xml';
        else if (isTask) templateName = 'issue.xml';

        if (templateName) {
          const templatePath = templateReader.resolveTemplatePath(templateName, process.cwd());
          if (fs.existsSync(templatePath)) {
            const template = templateReader.readTemplate(templatePath);
            const content = fs.readFileSync(filePath, 'utf8');
            const validation = templateReader.validateContent(template, content);

            for (const error of validation.errors) {
              result.needsInput.push(`[${rel}] ${error}`);
            }
          }
        }
      } catch { /* template reader not available, skip template checks */ }

      // NEEDS INPUT: empty goal/objective sections
      if (body) {
        const goalMatch = body.match(/^##\s*(?:Goal|Objective)\s*\n([\s\S]*?)(?=\n##|\n$|$)/mi);
        if (goalMatch && !goalMatch[1].trim()) {
          result.needsInput.push(`[${rel}] Empty goal/objective section`);
        }
      }

      // NEEDS INPUT: missing tasks. Read as text, because YAML turns 001 into 1
      const depsMatch = isTask && !filePath.startsWith(prdsRoot + path.sep) &&
        yamlText.match(/^depends_on:\s*\[(.*?)\]/m);
      if (depsMatch) {
        const deps = depsMatch[1].split(',').map(d => d.trim().replace(/^(["'])(.*)\1$/, '$2')).filter(Boolean);
        for (const dep of deps) {
          if (!fs.existsSync(path.join(path.dirname(filePath), `${dep}.md`))) {
            result.needsInput.push(`[${rel}] References missing task: ${dep}`);
          }
        }
      }

    } catch (err) {
      addUnchecked(filePath, err);
    }
  }

  // Output results
  const totalIssues = result.autoFixed.length + result.needsInput.length;

  addMessage('');
  addMessage(`## Pre-Landing Review: ${totalIssues} issues (${result.autoFixed.length} auto-fixed, ${result.needsInput.length} needs input)`);

  if (result.autoFixed.length > 0) {
    addMessage('');
    addMessage('**AUTO-FIXED:**');
    for (const fix of result.autoFixed) {
      addMessage(`- ${fix}`);
    }
  }

  if (result.needsInput.length > 0) {
    addMessage('');
    addMessage('**NEEDS INPUT:**');
    for (const issue of result.needsInput) {
      addMessage(`- ${issue}`);
    }
  }

  if (totalIssues === 0) {
    addMessage('');
    addMessage('✅ All checks passed');
  }

  result.errors = result.needsInput.length;
  result.warnings = result.autoFixed.length;
  result.exitCode = 0;

  return result;
}

module.exports = validate;

if (require.main === module) {
  validate().then(result => {
    process.exit(result.exitCode);
  }).catch(err => {
    console.error('Validation failed:', err.message);
    process.exit(1);
  });
}
