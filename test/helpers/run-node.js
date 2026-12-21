const { execFileSync } = require('child_process');

/**
 * Run a node script without a shell: arguments and env values reach the child verbatim.
 * Returns stdout (utf8 by default); throws like execFileSync on a non-zero exit.
 */
function runNode(scriptPath, args = [], opts = {}) {
  return execFileSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8', ...opts });
}

module.exports = { runNode };
