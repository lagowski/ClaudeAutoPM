#!/usr/bin/env node

/**
 * PM Blocked Script
 * Outputs markdown pipe table for blocked tasks with dependencies
 */

const fs = require('fs');
const path = require('path');
const { findAllEpicDirs } = require('./lib/epic-discovery');

const DONE = ['closed', 'completed', 'done'];
// Archived epics stay one top-level folder: they are never searched.
const ARCHIVES = ['.archived', 'archived'];

const isTaskFile = file => /^\d.*\.md$/.test(file) && !/^\d+-analysis\.md$/.test(file);

const field = (content, key) =>
  (content.match(new RegExp(`^${key}:[ \\t]*(.*)$`, 'm'))?.[1] || '').trim();

function isDone(taskFile) {
  try {
    return DONE.includes(field(fs.readFileSync(taskFile, 'utf8'), 'status').toLowerCase());
  } catch (error) { return false; }
}

/**
 * The one blocked rule of the PM reports.
 * Returns null when the task is not blocked, otherwise the dependencies that are not done
 * (empty for a task that is only marked `status: blocked`).
 */
function blockedBy(content, epicPath) {
  const status = field(content, 'status').toLowerCase();
  if (!['blocked', 'open', ''].includes(status)) return null;

  const open = (content.match(/^depends_on:[ \t]*\[(.*?)\]/m)?.[1] || '')
    .split(',')
    .map(dep => dep.trim().replace(/^["'#]+|["']+$/g, ''))
    .filter(Boolean)
    .filter(dep => !isDone(path.join(epicPath, `${dep}.md`)));

  return status === 'blocked' || open.length > 0 ? open : null;
}

/** Every epic folder, plus the top-level folders that hold no epic of their own. */
function listEpics() {
  const root = '.claude/epics';
  if (!fs.existsSync(root)) return [];

  const epics = findAllEpicDirs()
    .map(epic => ({ name: epic.name.split(path.sep).join('/'), path: epic.path }))
    .filter(epic => !ARCHIVES.includes(epic.name.split('/')[0]));
  const others = fs.readdirSync(root, { withFileTypes: true })
    .filter(dirent => dirent.isDirectory())
    .map(dirent => dirent.name)
    .filter(name => !epics.some(epic => epic.name === name || epic.name.startsWith(`${name}/`)))
    .map(name => ({ name, path: path.join(root, name) }));

  return [...epics, ...others].sort((a, b) => (a.name < b.name ? -1 : 1));
}

function getBlockedTasks() {
  const result = {
    blockedTasks: [],
    totalBlocked: 0
  };

  if (!fs.existsSync('.claude/epics')) return result;

  try {
    for (const { name: epicName, path: epicPath } of listEpics()) {
      try {
        const files = fs.readdirSync(epicPath)
          .filter(isTaskFile)
          .sort((a, b) => parseInt(a) - parseInt(b));

        for (const file of files) {
          const taskFilePath = path.join(epicPath, file);
          const taskNum = path.basename(file, '.md');

          try {
            const taskContent = fs.readFileSync(taskFilePath, 'utf8');

            const openDependencies = blockedBy(taskContent, epicPath);
            if (!openDependencies) continue;

            const nameMatch = taskContent.match(/^name:\s*(.*)$/m);
            const taskName = nameMatch ? nameMatch[1].trim() : `Task #${taskNum}`;

            const updatedMatch = taskContent.match(/^updated:\s*(.*)$/m);
            const since = updatedMatch ? updatedMatch[1].trim().split('T')[0] : '\u2014';

            result.blockedTasks.push({
              taskNum,
              taskName,
              epicName,
              openDependencies,
              since
            });
            result.totalBlocked++;
          } catch (error) { continue; }
        }
      } catch (error) { continue; }
    }
  } catch (error) { /* skip */ }

  return result;
}

function formatBlockedOutput(data) {
  const lines = [];

  lines.push('## Blocked Items');
  lines.push('');

  if (data.blockedTasks.length === 0) {
    lines.push('No blocked tasks found. All tasks with dependencies are resolved or in progress.');
  } else {
    lines.push('| # | Title | Blocker | Since | Epic |');
    lines.push('|---|-------|---------|-------|------|');
    for (const task of data.blockedTasks) {
      const blocker = task.openDependencies.length > 0
        ? `Waiting on #${task.openDependencies.join(', #')}`
        : 'Marked as blocked';
      lines.push(`| ${task.taskNum} | ${task.taskName} | ${blocker} | ${task.since} | ${task.epicName} |`);
    }
    lines.push('');
    lines.push(`Total: ${data.totalBlocked} blocked items`);
  }

  // Recent Activity section (always shown)
  try {
    const loggerPath = require('path').join(process.cwd(), '.claude', 'lib', 'event-logger');
    const { formatRecentActivity } = require(loggerPath);
    lines.push('');
    lines.push(formatRecentActivity(7));
  } catch (e) { /* event logger not available */ }

  lines.push('');
  if (data.blockedTasks.length === 0) {
    lines.push('Next: /pm:next');
  } else {
    lines.push('Next: resolve blockers or /pm:next for alternative tasks');
  }

  return lines.join('\n');
}

module.exports = Object.assign(getBlockedTasks, { blockedBy, isTaskFile, listEpics });

if (require.main === module) {
  const data = getBlockedTasks();
  console.log(formatBlockedOutput(data));
  process.exit(0);
}
