/** Check the tested tree, including staged and untracked source changes. */
export function verifyHead(expected, actual, changes) {
  if (typeof expected !== "string" || !/^[0-9a-f]{40}$/.test(expected) || actual !== expected || changes !== "") {
    throw new Error("A clean checkout at the full expected commit is required");
  }
  return actual;
}

/** The current child's stdout is the only input. Never reuse an earlier report. */
export function verifyTests(files, status, stdout) {
  if (status !== 0) throw new Error("Vitest failed or was interrupted");
  const report = JSON.parse(stdout);
  const missing = new Set(files);
  if (!missing.size || missing.size !== files.length || report?.success !== true ||
      report.numFailedTests !== 0 || report.numFailedTestSuites !== 0 || report.numPendingTests !== 0 ||
      (report.numTodoTests ?? 0) !== 0 || !Array.isArray(report.testResults)) {
    throw new Error("Missing, skipped or failed tests");
  }
  let count = 0;
  for (const suite of report.testResults) {
    if (!missing.delete(suite.name) || suite.status !== "passed" ||
        !Array.isArray(suite.assertionResults) || !suite.assertionResults.length ||
        !suite.assertionResults.every((row) => row.status === "passed" && typeof row.fullName === "string" && row.fullName.trim())) {
      throw new Error("Unexpected, duplicate, empty or incomplete suite: " + suite.name);
    }
    count += suite.assertionResults.length;
  }
  if (missing.size || !count || count !== report.numTotalTests || count !== report.numPassedTests) {
    throw new Error("Missing suites or test count mismatch: " + [...missing].join(", "));
  }
  return count;
}
