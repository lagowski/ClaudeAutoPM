// Jest configuration for mutation runs (`npm run mutation`, #1082).
//
// The suites of jest.config.js, without what slows or breaks a mutation run:
// coverage collection and thresholds, the junit/html reporters and the serial
// limit (Stryker runs its own workers, each in its own process and sandbox).
const {
  collectCoverageFrom: _collectCoverageFrom,
  coverageThreshold: _coverageThreshold,
  coverageReporters: _coverageReporters,
  coverageDirectory: _coverageDirectory,
  reporters: _reporters,
  maxWorkers: _maxWorkers,
  ...base
} = require('./jest.config.js');

module.exports = base;
