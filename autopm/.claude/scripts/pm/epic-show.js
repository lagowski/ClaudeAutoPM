#!/usr/bin/env node

/**
 * PM Epic Show Script - Node.js Implementation
 *
 * Migrated from epic-show.sh to provide detailed epic information
 * Maintains full compatibility with the original bash implementation
 *
 * Features:
 * - Shows detailed epic information including metadata
 * - Lists all tasks with their status and properties
 * - Provides statistics (total, open, closed, completion percentage)
 * - Suggests next actions based on epic state
 * - Handles various task status formats
 * - Extracts metadata from frontmatter
 */

const fs = require('fs');
const path = require('path');
const { isTaskFile, listEpics } = require('./blocked');

function parseMetadata(content) {
  const metadata = {
    name: '',
    status: '',
    progress: '',
    github: '',
    created: '',
    parallel: '',
    depends_on: ''
  };

  // Handle YAML frontmatter (between --- lines)
  const yamlMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
  if (yamlMatch) {
    const yamlContent = yamlMatch[1];
    const lines = yamlContent.split('\n');

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (trimmedLine.includes(':')) {
        const [key, ...valueParts] = trimmedLine.split(':');
        const value = valueParts.join(':').trim();
        const cleanKey = key.trim().toLowerCase();

        if (Object.prototype.hasOwnProperty.call(metadata, cleanKey)) {
          metadata[cleanKey] = value;
        }
      }
    }
  } else {
    // Handle simple key-value format (key: value lines at start of file)
    const lines = content.split('\n');
    for (const line of lines) {
      const trimmedLine = line.trim();
      if (trimmedLine.includes(':') && !trimmedLine.startsWith('#')) {
        const [key, ...valueParts] = trimmedLine.split(':');
        const value = valueParts.join(':').trim();
        const cleanKey = key.trim().toLowerCase();

        if (Object.prototype.hasOwnProperty.call(metadata, cleanKey)) {
          metadata[cleanKey] = value;
        }
      } else if (trimmedLine.startsWith('#') || trimmedLine === '') {
        // Stop parsing when we hit content
        break;
      }
    }
  }

  return metadata;
}

/** Metadata of a file; every field is empty when the file can't be read. */
function readMetadata(file) {
  try {
    return parseMetadata(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return parseMetadata('');
  }
}

/** Every folder that holds an epic.md, sub-epics included. */
function foldersWithEpic() {
  try {
    return listEpics().filter(epic => fs.existsSync(path.join(epic.path, 'epic.md')));
  } catch (error) {
    return [];
  }
}

/** The names showEpic accepts: every epic, and every feature that holds one. */
function getAvailableEpics() {
  const names = new Set();
  for (const { name } of foldersWithEpic()) {
    const parts = name.split('/');
    parts.forEach((_, i) => names.add(parts.slice(0, i + 1).join('/')));
  }
  return [...names].sort();
}

/** A YAML value may be quoted: `status: "closed"` means closed. */
function unquote(value) {
  return (value || '').replace(/^(["'])(.*)\1$/, '$2');
}

function isTaskClosed(status) {
  const lowerStatus = unquote(status).toLowerCase();
  return ['closed', 'completed', 'done'].includes(lowerStatus);
}

/** Before the first sync, `github:` holds a placeholder text, not an address. */
function isSynced(github) {
  return /^["']?http/i.test(github);
}

function readTasks(epicDir) {
  let files;
  try {
    files = fs.readdirSync(epicDir).filter(isTaskFile);
  } catch (error) {
    return [];
  }

  return files.map(file => {
    const taskNum = path.basename(file, '.md');
    const metadata = readMetadata(path.join(epicDir, file));
    return {
      taskNum,
      name: metadata.name || taskNum,
      status: metadata.status || 'open',
      parallel: metadata.parallel || 'false',
      depends_on: metadata.depends_on || ''
    };
  });
}

/** The epics below a feature, as /pm:epic-split makes them, with their own tasks counted. */
function listSubEpics(feature) {
  const prefix = `${feature.replace(/\/+$/, '')}/`;
  return foldersWithEpic()
    .filter(epic => epic.name.startsWith(prefix))
    .map(epic => {
      const metadata = readMetadata(path.join(epic.path, 'epic.md'));
      const tasks = readTasks(epic.path);
      return {
        name: epic.name,
        status: metadata.status || 'planning',
        github: metadata.github,
        totalTasks: tasks.length,
        closedTasks: tasks.filter(task => isTaskClosed(task.status)).length
      };
    });
}

/** The status of a feature that has sub-epics and no epic.md of its own. */
function splitStatus(subEpics) {
  return `split into ${subEpics.length} ${subEpics.length === 1 ? 'epic' : 'epics'}`;
}

function showEpic(epicName) {
  if (!epicName || epicName.trim() === '') {
    throw new Error('❌ Please provide an epic name\nUsage: /pm:epic-show <epic-name>');
  }

  const epicDir = `.claude/epics/${epicName}`;
  const epicFilePath = `${epicDir}/epic.md`;

  const hasEpicFile = fs.existsSync(epicFilePath);
  const subEpics = listSubEpics(epicName);

  // Check if epic exists: a split feature may have no epic.md of its own
  if (!hasEpicFile && subEpics.length === 0) {
    const availableEpics = getAvailableEpics();
    let errorMessage = `❌ Epic not found: ${epicName}\n\nAvailable epics:`;

    if (availableEpics.length > 0) {
      for (const epic of availableEpics) {
        errorMessage += `\n  • ${epic}`;
      }
    } else {
      errorMessage += '\n  (none)';
    }

    throw new Error(errorMessage);
  }

  // Own tasks, then the sums with the sub-epics
  const tasks = readTasks(epicDir);
  const taskCount = subEpics.reduce((sum, sub) => sum + sub.totalTasks, tasks.length);
  const closedCount = subEpics.reduce(
    (sum, sub) => sum + sub.closedTasks,
    tasks.filter(task => isTaskClosed(task.status)).length
  );
  const completion = taskCount > 0 ? Math.round((closedCount * 100) / taskCount) : 0;

  // Epic metadata with defaults
  const epicMetadata = readMetadata(epicFilePath);
  const epic = {
    name: epicMetadata.name || epicName,
    status: epicMetadata.status || (hasEpicFile ? 'planning' : splitStatus(subEpics)),
    progress: epicMetadata.progress || (hasEpicFile ? '0%' : `${completion}%`),
    github: epicMetadata.github || '',
    created: epicMetadata.created || 'unknown'
  };

  // Generate action suggestions
  const actions = [];
  // Without an epic.md of its own, a feature is synced when all its epics are
  const synced = hasEpicFile ? isSynced(epic.github) : subEpics.every(sub => isSynced(sub.github));

  if (taskCount === 0 && subEpics.length === 0) {
    actions.push('• Decompose into tasks: /pm:epic-decompose ' + epicName);
  }

  if (!synced && taskCount > 0) {
    actions.push('• Sync to GitHub: /pm:epic-sync ' + epicName);
  }

  // /pm:epic-start reads the epic.md of the epic it starts
  if (synced && hasEpicFile && epic.status !== 'completed') {
    actions.push('• Start work: /pm:epic-start ' + epicName);
  }

  return {
    epic,
    subEpics,
    tasks,
    statistics: {
      totalTasks: taskCount,
      openTasks: taskCount - closedCount,
      closedTasks: closedCount,
      completion
    },
    actions
  };
}

function formatEpicShow(epicName, data) {
  let output = 'Getting epic...\n\n\n';

  output += `📚 Epic: ${epicName}\n`;
  output += '================================\n\n';

  // Metadata section
  output += '📊 Metadata:\n';
  output += `  Status: ${data.epic.status}\n`;
  output += `  Progress: ${data.epic.progress}\n`;
  if (isSynced(data.epic.github)) {
    output += `  GitHub: ${data.epic.github}\n`;
  }
  output += `  Created: ${data.epic.created}\n`;

  // Sub-epics section
  if (data.subEpics.length > 0) {
    output += '\n📂 Sub-epics:\n';
    for (const sub of data.subEpics) {
      output += `  • ${sub.name} - ${sub.status} (${sub.closedTasks}/${sub.totalTasks} tasks closed)\n`;
    }
  }

  // Tasks section: the epic's own tasks
  if (data.tasks.length > 0 || data.subEpics.length === 0) {
    output += '\n📝 Tasks:\n';
  }
  if (data.tasks.length > 0) {
    for (const task of data.tasks) {
      const icon = isTaskClosed(task.status) ? '✅' : '⬜';
      let taskLine = `  ${icon} #${task.taskNum} - ${task.name}`;

      if (!isTaskClosed(task.status) && task.parallel === 'true') {
        taskLine += ' (parallel)';
      }

      output += taskLine + '\n';
    }
  } else if (data.subEpics.length === 0) {
    output += '  No tasks created yet\n';
    output += `  Run: /pm:epic-decompose ${epicName}\n`;
  }

  // Statistics section
  output += '\n📈 Statistics:\n';
  output += `  Total tasks: ${data.statistics.totalTasks}\n`;
  output += `  Open: ${data.statistics.openTasks}\n`;
  output += `  Closed: ${data.statistics.closedTasks}\n`;
  if (data.statistics.totalTasks > 0) {
    output += `  Completion: ${data.statistics.completion}%\n`;
  }

  // Actions section
  output += '\n💡 Actions:\n';
  if (data.actions.length > 0) {
    for (const action of data.actions) {
      output += `  ${action}\n`;
    }
  } else {
    output += '  No specific actions suggested\n';
  }

  return output;
}

// CommonJS export for testing
module.exports = Object.assign(showEpic, { getAvailableEpics, isTaskClosed, listSubEpics, splitStatus, unquote });

// CLI execution
if (require.main === module) {
  const epicName = process.argv[2];

  try {
    const data = showEpic(epicName);
    console.log(formatEpicShow(epicName, data));
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}