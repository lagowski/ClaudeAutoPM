/**
 * True when a git remote URL points at GitHub, judged by its host, not by a
 * substring of the whole URL (#1110).
 *
 * Handles https://, ssh:// and scp-like (git@host:owner/repo) remotes. SSH
 * aliases such as `github.com-work` are accepted.
 */
const GITHUB_HOSTS = new Set(['github.com', 'www.github.com', 'ssh.github.com']);

function extractHost(remote) {
  const url = String(remote || '').trim();
  const scheme = url.match(/^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^:/]+)/i);
  if (scheme) return scheme[1].toLowerCase();
  const scp = url.match(/^(?:[^@/:]+@)?([^:/]+):/);
  return scp ? scp[1].toLowerCase() : '';
}

function isGithubRemote(remote) {
  const host = extractHost(remote);
  return GITHUB_HOSTS.has(host) || host.startsWith('github.com-');
}

module.exports = isGithubRemote;
