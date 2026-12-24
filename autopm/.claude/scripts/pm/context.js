const fs = require('fs');
const path = require('path');
const { logError } = require('./lib/logger');
const { findAllEpicDirs, listTaskFiles, taskStatus, DONE_STATUSES } = require('./lib/epic-discovery');

/**
 * PM Context Script
 * Displays current project context, configuration, and progress
 */

// Archived epics are not counted, as in /pm:status
const ARCHIVES = ['.archived', 'archived'];
const IN_PROGRESS = ['in-progress', 'in_progress', 'active'];

// Folders that cannot be read, down to the depth that findAllEpicDirs searches
function findUnreadableDirs(dir, depth, problems) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    problems.push({ path: dir, reason: err.message });
    return;
  }
  if (depth >= 4) return;
  for (const entry of entries) {
    if (entry.isDirectory() && !(depth === 0 && ARCHIVES.includes(entry.name))) {
      findUnreadableDirs(path.join(dir, entry.name), depth + 1, problems);
    }
  }
}

// Every task of every epic, with the feature (top-level folder) that it counts for
function readTasks(problems) {
  const tasks = [];
  for (const epic of findAllEpicDirs()) {
    const feature = epic.name.split(path.sep)[0];
    if (ARCHIVES.includes(feature)) continue;

    let files;
    try {
      files = listTaskFiles(epic.path, { allowSuffix: true });
    } catch (err) {
      continue; // findUnreadableDirs names it
    }
    for (const file of files) {
      const taskPath = path.join(epic.path, file);
      try {
        const content = fs.readFileSync(taskPath, 'utf8');
        tasks.push({ feature, file, path: taskPath, content, status: taskStatus(content) });
      } catch (err) {
        problems.push({ path: taskPath, reason: err.message });
        tasks.push({ feature, file, path: taskPath, status: null });
      }
    }
  }
  return tasks;
}

async function context() {
  // What could not be read: the command reports all, then exits 1
  const problems = [];

  console.log('');
  console.log('🎯 Project Context');
  console.log('='.repeat(60));
  console.log('');

  // Project Information
  console.log('📦 Project Information:');

  // Get project name from package.json or directory name
  let projectName = path.basename(process.cwd());
  try {
    if (fs.existsSync('package.json')) {
      const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
      if (pkg.name) {
        projectName = pkg.name;
      }
    }
  } catch (err) {
    // Use directory name as fallback
  }
  console.log(`  Name:           ${projectName}`);
  console.log(`  Directory:      ${process.cwd()}`);
  console.log('');

  // Configuration
  console.log('⚙️  Configuration:');
  let provider = 'Not configured';
  let githubOwner = '-';
  let githubRepo = '-';

  try {
    if (fs.existsSync('.claude/config.json')) {
      const config = JSON.parse(fs.readFileSync('.claude/config.json', 'utf8'));
      if (config.provider) {
        provider = config.provider.charAt(0).toUpperCase() + config.provider.slice(1);
      }
      // `autopm config set` writes providers.github; older files have `github`
      const current = config.providers?.github;
      githubOwner = current?.owner || config.github?.owner || '-';
      githubRepo = current?.repo || config.github?.repo || '-';
    }
  } catch (err) {
    problems.push({ path: '.claude/config.json', reason: err.message });
    provider = `could not read (.claude/config.json: ${err.message})`;
  }

  console.log(`  Provider:       ${provider}`);
  if (provider.toLowerCase() === 'github') {
    console.log(`  GitHub Owner:   ${githubOwner}`);
    console.log(`  GitHub Repo:    ${githubRepo}`);
  }
  console.log('');

  // Active Team
  console.log('👥 Active Team:');
  let activeTeam = 'Default';
  try {
    if (fs.existsSync('.claude/active_team.txt')) {
      activeTeam = fs.readFileSync('.claude/active_team.txt', 'utf8').trim();
    }
  } catch (err) {
    // No active team
  }
  console.log(`  Team:           ${activeTeam}`);
  console.log('');

  // PRDs
  console.log('📄 Product Requirements (PRDs):');
  let prdCount = 0;
  let prdNames = [];
  let prdError = null;
  try {
    if (fs.existsSync('.claude/prds')) {
      const files = fs.readdirSync('.claude/prds')
        .filter(f => f.endsWith('.md') && !f.startsWith('.'));
      prdCount = files.length;
      prdNames = files.map(f => f.replace('.md', ''));
    }
  } catch (err) {
    problems.push({ path: '.claude/prds', reason: err.message });
    prdError = `could not read (.claude/prds: ${err.message})`;
  }

  console.log(`  Total:          ${prdError || prdCount}`);
  if (prdCount > 0) {
    prdNames.slice(0, 5).forEach(name => {
      console.log(`    • ${name}`);
    });
    if (prdCount > 5) {
      console.log(`    ... and ${prdCount - 5} more`);
    }
  }
  console.log('');

  // Epics with Progress
  console.log('📚 Epics & Progress:');
  let features = [];
  let tasks = [];
  const unreadableBefore = problems.length;
  // Set when the folder itself cannot be listed: then there is no count, not 0
  let listError = null;

  if (fs.existsSync('.claude/epics')) {
    findUnreadableDirs(path.join('.claude', 'epics'), 0, problems);
    try {
      features = fs.readdirSync('.claude/epics', { withFileTypes: true })
        .filter(d => d.isDirectory() && !ARCHIVES.includes(d.name))
        .map(d => d.name);
    } catch (err) {
      listError = err; // findUnreadableDirs named it
    }
    tasks = readTasks(problems);
  }

  const count = list => {
    const completed = list.filter(t => DONE_STATUSES.includes(t.status)).length;
    const inProgress = list.filter(t => IN_PROGRESS.includes(t.status)).length;
    const unread = list.filter(t => t.status === null).length;
    return { tasks: list.length, completed, inProgress, pending: list.length - completed - inProgress - unread };
  };
  const total = count(tasks);
  const epicDetails = features
    .map(name => ({ name, ...count(tasks.filter(t => t.feature === name)) }))
    .filter(epic => epic.tasks > 0)
    .map(epic => ({ ...epic, progress: Math.round((epic.completed / epic.tasks) * 100) }));

  if (listError) {
    console.log('  Total Epics:    could not read');
    console.log('  Total Tasks:    could not read');
  } else {
    console.log(`  Total Epics:    ${features.length}`);
    console.log(`  Total Tasks:    ${total.tasks}`);
    console.log(`    Completed:    ${total.completed}`);
    console.log(`    In Progress:  ${total.inProgress}`);
    console.log(`    Pending:      ${total.pending}`);
  }
  const unreadEpics = problems.slice(unreadableBefore);
  if (unreadEpics.length > 0) {
    console.log(`  Could not read: ${unreadEpics.length}`);
    unreadEpics.forEach(problem => {
      console.log(`    • ${problem.path} - ${problem.reason}`);
    });
  }
  console.log('');

  if (epicDetails.length > 0) {
    console.log('  Epic Breakdown:');
    epicDetails.slice(0, 5).forEach(epic => {
      const progressBar = createProgressBar(epic.progress, 20);
      console.log(`    ${epic.name}`);
      console.log(`      ${progressBar} ${epic.progress}% (${epic.completed}/${epic.tasks} tasks)`);
    });
    if (epicDetails.length > 5) {
      console.log(`    ... and ${epicDetails.length - 5} more epics`);
    }
    console.log('');
  }

  // Overall Progress
  if (total.tasks > 0) {
    const overallProgress = Math.round((total.completed / total.tasks) * 100);
    console.log('📊 Overall Progress:');
    const overallBar = createProgressBar(overallProgress, 40);
    console.log(`  ${overallBar} ${overallProgress}%`);
    console.log(`  ${total.completed} / ${total.tasks} tasks completed`);
    console.log('');
  }

  // Current/Recent Activity
  console.log('🔄 Recent Activity:');
  // Find most recently modified task file
  let recentTask = null;
  const undated = [];
  for (const task of tasks) {
    if (task.status === null) continue;
    try {
      const stats = fs.statSync(task.path);
      if (!recentTask || stats.mtimeMs > recentTask.stats.mtimeMs) {
        recentTask = { ...task, stats };
      }
    } catch (err) {
      undated.push({ path: task.path, reason: err.message });
    }
  }

  if (recentTask) {
    const titleMatch = recentTask.content.match(/^#\s+(.+)$/m);
    console.log(`  Last Modified:  ${titleMatch ? titleMatch[1] : recentTask.file}`);
    console.log(`  Status:         ${recentTask.status}`);
    console.log(`  Modified:       ${getTimeAgo(recentTask.stats.mtime)}`);
    console.log(`  File:           ${recentTask.path}`);
  } else {
    console.log('  No recent activity');
  }
  undated.forEach(problem => {
    console.log(`  Could not read: ${problem.path} - ${problem.reason}`);
  });
  problems.push(...undated);

  console.log('');
  console.log('💡 Quick Commands:');
  console.log('  /pm:next                # Get next priority task');
  console.log('  /pm:status              # Detailed project status');
  console.log('  /pm:standup             # Generate standup report');
  console.log('  /pm:search <keyword>    # Search PRDs and epics');
  console.log('');

  if (require.main === module && problems.length > 0) {
    process.exitCode = 1;
  }
}

// Helper function to create progress bar
function createProgressBar(percentage, length) {
  const filled = Math.round((percentage / 100) * length);
  const empty = length - filled;
  return '[' + '='.repeat(filled) + '-'.repeat(empty) + ']';
}

// Helper function to get human-readable time ago
function getTimeAgo(date) {
  const seconds = Math.floor((new Date() - date) / 1000);

  const intervals = {
    year: 31536000,
    month: 2592000,
    week: 604800,
    day: 86400,
    hour: 3600,
    minute: 60
  };

  for (const [name, secondsInInterval] of Object.entries(intervals)) {
    const interval = Math.floor(seconds / secondsInInterval);
    if (interval >= 1) {
      return `${interval} ${name}${interval > 1 ? 's' : ''} ago`;
    }
  }

  return 'just now';
}

// Run if called directly
if (require.main === module) {
  context().catch(err => {
    logError('Error executing context command', err);
    process.exit(1);
  });
}

module.exports = context;
