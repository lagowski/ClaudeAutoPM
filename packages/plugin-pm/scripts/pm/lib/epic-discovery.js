const fs = require('fs');
const path = require('path');

/**
 * Epic Discovery Utilities
 * Shared utilities for discovering epic directories in both flat and nested structures
 */

/**
 * Helper function to check if directory contains epic.md
 * @param {string} dirPath - Path to check
 * @returns {boolean} - True if directory contains epic.md
 */
function isEpicDir(dirPath) {
  return fs.existsSync(path.join(dirPath, 'epic.md'));
}

/**
 * Recursive function to find all epic directories
 * Supports both flat and nested multi-epic structures
 * @param {string} basePath - Base path to search from
 * @param {number} depth - Current recursion depth (max 3 levels)
 * @returns {Array<{name: string, path: string}>} - Array of epic directories
 */
function findEpicDirs(basePath, depth = 0) {
  if (depth >= 3) {
    if (process.env.DEBUG) {
      console.error(`Maximum recursion depth reached at ${basePath}`);
    }
    return [];
  }

  const epicDirs = [];

  try {
    const entries = fs.readdirSync(basePath, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;

      const fullPath = path.join(basePath, entry.name);

      if (isEpicDir(fullPath)) {
        // This is an epic directory
        const relativePath = path.relative('.claude/epics', fullPath);
        epicDirs.push({ name: relativePath, path: fullPath });
      }
      // Check subdirectories (multi-epic structure); an epic can have sub-epics
      epicDirs.push(...findEpicDirs(fullPath, depth + 1));
    }
  } catch (err) {
    // Log but don't fail
    if (process.env.DEBUG) {
      console.error(`Error reading directory ${basePath}:`, err.message);
    }
  }

  return epicDirs;
}

/**
 * Find all epic directories supporting both flat and nested structures
 * @returns {Array<{name: string, path: string}>} - Array of epic directories
 */
function findAllEpicDirs() {
  const epicsPath = '.claude/epics';

  if (!fs.existsSync(epicsPath)) {
    return [];
  }

  const epicDirs = [];

  try {
    // First check if top-level directories are epic dirs (flat structure)
    // or if we need to search recursively (nested structure)
    const topLevelEntries = fs.readdirSync(epicsPath, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory());

    for (const entry of topLevelEntries) {
      const fullPath = path.join(epicsPath, entry.name);

      try {
        // Check if this directory has task files (flat epic) or subdirectories (nested structure)
        const hasTaskFiles = fs.readdirSync(fullPath)
          .some(file => /^\d+.*\.md$/.test(file));

        const hasEpicMd = isEpicDir(fullPath);

        if (hasTaskFiles || hasEpicMd) {
          // This is a flat epic directory (backward compatible with epics without epic.md)
          epicDirs.push({ name: entry.name, path: fullPath });
        }
        // Nested epics: a parent keeps its own epic.md after /pm:epic-split
        epicDirs.push(...findEpicDirs(fullPath, 0));
      } catch (err) {
        // Log but don't fail for unreadable directories
        if (process.env.DEBUG) {
          console.error(`Error checking directory ${fullPath}:`, err.message);
        }
      }
    }
  } catch (err) {
    // Log top-level errors in DEBUG mode
    if (process.env.DEBUG) {
      console.error(`Error in findAllEpicDirs:`, err.message);
    }
  }

  return epicDirs;
}

const DONE_STATUSES = ['closed', 'completed', 'done'];

/**
 * List the task files of an epic folder in number order
 * @param {string} epicPath - Epic folder
 * @param {{allowSuffix?: boolean}} [options] - allowSuffix: also names such as 001-login.md
 * @returns {string[]} - File names; <number>-analysis.md is never a task
 */
function listTaskFiles(epicPath, { allowSuffix = false } = {}) {
  const pattern = allowSuffix ? /^\d+.*\.md$/ : /^\d+\.md$/;
  return fs.readdirSync(epicPath)
    .filter(file => pattern.test(file) && !/^\d+-analysis\.md$/.test(file))
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || (a < b ? -1 : 1));
}

function frontmatterOf(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/);
  return match ? match[1] : content;
}

/**
 * Read the status of a task
 * @param {string} content - Task file content
 * @returns {string} - Lower-case status; 'open' when it is empty or missing
 */
function taskStatus(content) {
  const match = frontmatterOf(content).match(/^status:[ \t]*(.*)$/m);
  const status = match ? match[1].replace(/(^|\s)#.*$/, '').replace(/["']/g, '').trim() : '';
  return status.toLowerCase() || 'open';
}

/**
 * Read the numbers in depends_on, written as [001, 002] or as a block list
 * @param {string} content - Task file content
 * @returns {string[]} - Task numbers as written
 */
function taskDependencies(content) {
  const match = frontmatterOf(content).match(/^depends_on:(.*(?:\r?\n(?:[ \t]+|-).*)*)/m);
  if (!match) return [];
  return match[1]
    .replace(/\s#\s.*$/gm, '')
    .split(/[\s,[\]"']+/)
    .map(item => (item.match(/^#?(\d+)/) || [])[1])
    .filter(Boolean);
}

function isTaskDone(epicPath, number) {
  // <number>.md, else a name such as <number>-login.md; no file means not done
  const files = listTaskFiles(epicPath, { allowSuffix: true });
  const file = files.find(f => f === `${number}.md`) ||
    files.find(f => f.startsWith(number) && !/^\d/.test(f.slice(number.length)));
  if (!file) return false;
  try {
    return DONE_STATUSES.includes(taskStatus(fs.readFileSync(path.join(epicPath, file), 'utf8')));
  } catch {
    return false;
  }
}

/**
 * The one rule of /pm:next and /pm:what-next: a task can start when it is open
 * and every number in depends_on is a finished task of the same epic folder
 * @param {string} epicPath - Epic folder of the task
 * @param {string} content - Task file content
 * @returns {'ready'|'waiting'|null} - null when the task is not open
 */
function taskReadiness(epicPath, content) {
  if (taskStatus(content) !== 'open') return null;
  return taskDependencies(content).every(number => isTaskDone(epicPath, number)) ? 'ready' : 'waiting';
}

/**
 * What both commands say when open tasks exist and all of them wait
 * @param {number} count - Number of waiting tasks
 * @returns {string}
 */
function waitingMessage(count) {
  const subject = count === 1 ? '1 open task waits' : `${count} open tasks wait`;
  return `${subject} for other tasks to finish. See what blocks: /pm:blocked`;
}

module.exports = {
  isEpicDir,
  findEpicDirs,
  findAllEpicDirs,
  DONE_STATUSES,
  listTaskFiles,
  taskStatus,
  taskReadiness,
  waitingMessage
};
