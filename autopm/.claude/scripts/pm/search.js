#!/usr/bin/env node

/**
 * PM Search Script - Node.js Implementation
 *
 * Migrated from search.sh to provide search functionality across PM content
 * Maintains full compatibility with the original bash implementation
 */

const fs = require('fs');
const path = require('path');
const { isTaskFile, listEpics } = require('./blocked');

const TASK_LIMIT = 10;

// Count literal, case-insensitive, non-overlapping occurrences (no RegExp from user input)
function countOccurrences(content, query) {
  const haystack = content.toLowerCase();
  const needle = query.toLowerCase();
  let count = 0;
  let pos = haystack.indexOf(needle);
  while (pos !== -1) {
    count++;
    pos = haystack.indexOf(needle, pos + needle.length);
  }
  return count;
}

function searchContent(query) {
  if (!query || query.trim() === '') {
    throw new Error('❌ Please provide a search query\nUsage: /pm:search <query>');
  }

  const results = {
    prds: [],
    epics: [],
    tasks: [],
    total: 0
  };

  // Search in PRDs
  if (fs.existsSync('.claude/prds')) {
    try {
      const prdFiles = fs.readdirSync('.claude/prds').filter(file => file.endsWith('.md'));

      for (const file of prdFiles) {
        const filePath = path.join('.claude/prds', file);
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const matches = countOccurrences(content, query);

          if (matches > 0) {
            results.prds.push({
              name: path.basename(file, '.md'),
              matches: matches
            });
          }
        } catch (error) {
          // Skip files that can't be read
          continue;
        }
      }
    } catch (error) {
      // Directory doesn't exist or can't be read
    }
  }

  let epics = [];
  try {
    epics = listEpics();
  } catch (error) {
    // Directory can't be read
  }

  // Search in Epics
  for (const { name, path: epicPath } of epics) {
    const epicFilePath = path.join(epicPath, 'epic.md');
    if (!fs.existsSync(epicFilePath)) continue;

    try {
      const matches = countOccurrences(fs.readFileSync(epicFilePath, 'utf8'), query);
      if (matches > 0) results.epics.push({ name, matches });
    } catch (error) {
      // Skip files that can't be read
      continue;
    }
  }

  // Search in Tasks: stop at the first match over the limit
  for (const { name: epicName, path: epicPath } of epics) {
    if (results.moreTasks) break;

    try {
      for (const file of fs.readdirSync(epicPath).filter(isTaskFile)) {
        try {
          const content = fs.readFileSync(path.join(epicPath, file), 'utf8');
          if (!content.toLowerCase().includes(query.toLowerCase())) continue;
        } catch (error) {
          // Skip files that can't be read
          continue;
        }

        if (results.tasks.length === TASK_LIMIT) {
          results.moreTasks = true;
          break;
        }
        results.tasks.push({ taskNum: path.basename(file, '.md'), epicName });
      }
    } catch (error) {
      // Epic directory can't be read
      continue;
    }
  }

  // Calculate total matches
  results.total = results.prds.length + results.epics.length + results.tasks.length;

  return results;
}

function formatSearchResults(query, results) {
  let output = `Searching for '${query}'...\n\n\n`;
  output += `🔍 Search results for: '${query}'\n`;
  output += `================================\n\n`;

  // PRDs section
  output += `📄 PRDs:\n`;
  if (results.prds.length > 0) {
    for (const prd of results.prds) {
      output += `  • ${prd.name} (${prd.matches} matches)\n`;
    }
  } else {
    output += `  No matches\n`;
  }
  output += `\n`;

  // Epics section
  output += `📚 Epics:\n`;
  if (results.epics.length > 0) {
    for (const epic of results.epics) {
      output += `  • ${epic.name} (${epic.matches} matches)\n`;
    }
  } else {
    output += `  No matches\n`;
  }
  output += `\n`;

  // Tasks section
  output += `📝 Tasks:\n`;
  if (results.tasks.length > 0) {
    for (const task of results.tasks) {
      output += `  • Task #${task.taskNum} in ${task.epicName}\n`;
    }
    if (results.moreTasks) {
      output += `  Only the first ${TASK_LIMIT} matching tasks are shown and counted; more tasks match.\n`;
    }
  } else {
    output += `  No matches\n`;
  }

  // Summary
  output += `\n📊 Total files with matches: ${results.total}\n`;

  return output;
}

// CommonJS export for testing
module.exports = { searchContent, formatSearchResults };

// CLI execution
if (require.main === module) {
  const query = process.argv[2];

  try {
    const results = searchContent(query);
    console.log(formatSearchResults(query, results));
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}