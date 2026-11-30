import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

if (process.platform !== "linux" || !process.argv[2]) {
  throw new Error("Run on Linux with: node verify.mjs /path/to/rspack");
}

const repo = resolve(process.argv[2]);
const base = "77e9e3b8fc5355ed64a3841747a6d73c84520f76";
const head = "ad59dcca72343388f07b3f771b36d3a0ec43b90b";
const historical = "ffd8e69671fe27f44472eb1e83d1473cef240f16";
const testDirectory = "crates/rspack_watcher_testing/tests";
const testName = "moving_intermediate_directory_and_unwatching_nested_context_clears_descendants";
const sourcePath = testDirectory + "/watch_regression_contracts.rs";
const source = git("show", head + ":" + sourcePath);
const rename = '    fs::rename(&docs, &archived).expect("move intermediate docs directory away");';
assert.equal(source.split(rename).length, 2);

const marker = [
  '    let ready = templates.join("drain-marker");',
  '    fs::write(&ready, "ready").expect("write event marker");',
  '    let deadline = Instant::now() + Duration::from_secs(5);',
  '    while !recorder.contains(ready.to_str().expect("valid path")) {',
  '      assert!(Instant::now() < deadline, "event marker did not arrive");',
  '      tokio::time::sleep(Duration::from_millis(1)).await;',
  '    }',
  '',
].join("\n");
const withMarker = source.replace(rename, marker + "\n" + rename);

function git(...args) {
  return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
}

function build(scratch, label, revision) {
  const dir = join(scratch, label);
  mkdirSync(dir);
  const archive = join(dir, "sources.tar");
  git("archive", "-o", archive, revision, ".cargo", "crates", "xtask", "Cargo.toml",
    "Cargo.lock", "rust-toolchain.toml", "README.md", "package.json");
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  unlinkSync(archive);
  writeFileSync(join(dir, testDirectory, "reviewed_76.rs"), source, { flag: "wx" });
  writeFileSync(join(dir, testDirectory, "marker_76.rs"), withMarker, { flag: "wx" });
  const output = execFileSync("cargo", [
    "test", "--locked", "-p", "rspack_watcher_testing", "--test", "reviewed_76",
    "--test", "marker_76", "--no-run", "--message-format=json",
  ], {
    cwd: dir, encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, CARGO_TARGET_DIR: join(dir, "target"), CARGO_PROFILE_TEST_DEBUG: "0", CARGO_INCREMENTAL: "0" },
  });
  const bins = new Map();
  for (const line of output.trim().split("\n")) {
    const message = JSON.parse(line);
    if (message.reason === "compiler-artifact" && message.executable) {
      bins.set(message.target.name, message.executable);
    }
  }
  assert.ok(bins.has("reviewed_76") && bins.has("marker_76"));
  return bins;
}

function observe(executable) {
  const run = spawnSync(executable, ["--exact", testName], { encoding: "utf8", timeout: 20000 });
  if (run.error) throw run.error;
  const log = run.stdout + run.stderr;
  if (run.status === 0) {
    assert.match(log, /test result: ok\. 1 passed; 0 failed/);
    return "passed";
  }
  assert.equal(run.status, 101, log);
  assert.match(log, /moved-away (leaf|nested dir) must not remain after nested context withdrawal/, log);
  return "caughtStaleEntry";
}

const scratch = mkdtempSync(join(tmpdir(), "watcher-contract-16972-"));
try {
  const rows = [];
  for (const [label, revision, trials] of [["base", base, 15], ["head", head, 15], ["historical", historical, 100]]) {
    const bins = build(scratch, label, revision);
    const reviewed = { passed: 0, caughtStaleEntry: 0 };
    const marked = { passed: 0, caughtStaleEntry: 0 };
    for (let i = 0; i < trials; i++) {
      reviewed[observe(bins.get("reviewed_76"))]++;
      marked[observe(bins.get("marker_76"))]++;
    }
    rows.push({ label, revision, trials, reviewed, marked });
    console.log(JSON.stringify(rows.at(-1)));
  }
  for (const { label, trials, reviewed, marked } of rows) {
    if (label === "historical") {
      assert.ok(reviewed.passed > 0 && reviewed.caughtStaleEntry > 0, "The intermittent false pass did not reproduce");
      assert.equal(marked.caughtStaleEntry, trials, "The marker control should detect every stale entry");
    } else {
      assert.equal(reviewed.passed, trials);
      assert.equal(marked.passed, trials);
    }
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
