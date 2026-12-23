// PR titles are the squash commit messages that release-please reads (#1083).
module.exports = {
  extends: ['@commitlint/config-conventional'],
  // Dependabot writes `deps(deps): bump ...` and `deps-dev(deps-dev): bump ...`
  // (.github/dependabot.yml); the default header pattern cannot parse `deps-dev`.
  ignores: [(message) => /^(deps|deps-dev)\([\w-]+\): bump /.test(message)]
};
