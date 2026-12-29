import test from "node:test";
import assert from "node:assert/strict";
import { packageTests, verifyHead, verifyTests } from "./beta-evidence.mjs";
import { abba, trials } from "./beta-abba.mjs";

const A = "a".repeat(40);
const B = "b".repeat(40);
const file = "/fixture/talk/routing.test.ts";
const valid = {
  success: true, numTotalTests: 1, numPassedTests: 1, numFailedTests: 0, numFailedTestSuites: 0,
  numPendingTests: 0, numTodoTests: 0,
  testResults: [{ name: file, status: "passed", assertionResults: [{ fullName: "refuses a question", status: "passed" }] }],
};

test("rejects a changed or abbreviated revision and a dirty tree", () => {
  assert.equal(verifyHead(A, A, ""), A);
  for (const args of [[A, B, ""], [A.slice(0, 7), A, ""], [A, A, " M file"], ["", "", ""]]) {
    assert.throws(() => verifyHead(...args));
  }
});

test("requires fresh passing work in every expected file, even when the process exits zero", () => {
  const run = (report, status = 0, files = [file]) => verifyTests(files, status, JSON.stringify(report));
  assert.equal(run(valid), 1);
  for (const fault of [
    { success: false }, { numFailedTestSuites: 1 }, { numFailedTests: 1 }, { numPendingTests: 1 },
    { numTotalTests: 0, numPassedTests: 0, testResults: [] }, { numTotalTests: 2 }, { numPassedTests: 2 },
    { testResults: [{ ...valid.testResults[0], assertionResults: [] }] },
    { testResults: [{ ...valid.testResults[0], assertionResults: [{ fullName: "skipped", status: "pending" }] }] },
    { testResults: [{ ...valid.testResults[0], status: "failed" }] },
    { testResults: [...valid.testResults, ...valid.testResults] },
  ]) assert.throws(() => run({ ...valid, ...fault }));
  assert.throws(() => run(valid, 1));
  assert.throws(() => run(valid, null));
  assert.throws(() => run(valid, 0, []));
  assert.throws(() => run(valid, 0, [file, "/fixture/other.test.ts"]));
  assert.throws(() => run(valid, 0, ["/different/talk/routing.test.ts"]));
  assert.throws(() => verifyTests([file], 0, ""));
});

test("includes studio-bus examples tests while failing closed on unexpected suites", () => {
  const tracked = [
    "packages/studio-bus/test/board-contract.test.ts",
    "examples/custom-agent-adapter.test.ts",
    "examples/README.md",
    "apps/lab/src/talk/routing.test.ts",
  ];
  assert.deepEqual(packageTests("packages/studio-bus", tracked), [
    "packages/studio-bus/test/board-contract.test.ts",
    "examples/custom-agent-adapter.test.ts",
  ]);
  assert.deepEqual(packageTests("apps/lab", tracked), ["apps/lab/src/talk/routing.test.ts"]);
  const exampleFile = "/fixture/examples/custom-agent-adapter.test.ts";
  const unexpectedFile = "/fixture/examples/untracked.test.ts";
  const okWithExample = {
    ...valid, numTotalTests: 2, numPassedTests: 2,
    testResults: [
      valid.testResults[0],
      { name: exampleFile, status: "passed", assertionResults: [{ fullName: "example passes", status: "passed" }] },
    ],
  };
  assert.equal(verifyTests([file, exampleFile], 0, JSON.stringify(okWithExample)), 2);
  const withUnexpected = {
    ...okWithExample, numTotalTests: 3, numPassedTests: 3,
    testResults: [
      ...okWithExample.testResults,
      { name: unexpectedFile, status: "passed", assertionResults: [{ fullName: "rogue", status: "passed" }] },
    ],
  };
  assert.throws(() => verifyTests([file, exampleFile], 0, JSON.stringify(withUnexpected)));
});

test("ABBA separates surfaces and refuses partial, reordered or invented timings", () => {
  const blank = trials(A, B, "iphone-web", "talk-loaded", "fixture-only", "test-browser");
  assert.equal(blank.length, 20);
  assert.equal(blank.map((row) => row.sha[0]).join(""), "abba".repeat(5));
  assert.throws(() => abba(A, B, blank));
  assert.throws(() => trials(A, B, "unknown", "talk-loaded", "device", "build"));
  const rows = Array.from({ length: 5 }, (_, block) => [A, B, B, A].map((sha, index) => ({
    sha, order: block * 4 + index, ms: (sha === A ? 140 : 115) + block * 4 + index,
    surface: "web", device: "fixture-only", build: "test-browser", scenario: "draft-visible",
    source: "synthetic", trace: "fixture-" + (block * 4 + index),
  }))).flat();
  assert.equal(abba(A, B, rows).medianDeltaMs, -25);
  assert.equal(abba(A, B, rows).source, "synthetic");
  assert.throws(() => abba(A, B, rows.slice(1)));
  assert.throws(() => abba(A, A, rows));
  for (const fault of [
    { sha: B }, { order: 3 }, { ms: 0 }, { ms: NaN }, { ms: -1 }, { trace: rows[1].trace },
    { device: "other" }, { surface: "iphone-web" }, { source: "recorded" }, { build: "different" },
  ]) assert.throws(() => abba(A, B, [{ ...rows[0], ...fault }, ...rows.slice(1)]));
});
