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
const head = "1954e50384c4d11472f996b5f70304898681be50";
const historical = "ffd8e69671fe27f44472eb1e83d1473cef240f16";
const tests = "crates/rspack_watcher_testing/tests";
const testName = "moving_intermediate_directory_and_unwatching_nested_context_clears_descendants";
const reviewed = git("show", head + ":" + tests + "/watch_regression_contracts.rs");
const firstSnapshot = '    write_with_mtime(&theme, "initial", old_mtime);';
const diskMarker = '    drain_event_queue(&templates, &recorder).await;';

// The additional empty directory's own notification comes from the explicit
// directory backfill. Neither context tree contains the readiness directory.
const readySetup = `
    let ready_dir = root.join("scanner-ready");
    fs::create_dir(&ready_dir).expect("create readiness directory");
    for dir in [&templates, &views] {
      fs::File::open(dir).expect("open fixture directory")
        .set_modified(old_mtime).expect("age directory mtime");
    }
    fs::File::open(&ready_dir).expect("open readiness directory")
      .set_modified(SystemTime::now() + Duration::from_secs(60)).expect("set readiness mtime");`;
const waitForBackfill = `
    let deadline = Instant::now() + Duration::from_secs(5);
    while !recorder.contains(ready_dir.to_str().expect("valid path")) {
      assert!(Instant::now() < deadline, "no directory backfill acknowledgment");
      tokio::time::sleep(Duration::from_millis(1)).await;
    }`;
assert.equal(reviewed.split(firstSnapshot).length, 2);
assert.equal(reviewed.split(diskMarker).length, 2);
const control = reviewed
  .replace(firstSnapshot, firstSnapshot + readySetup)
  .replace("(&[templates.clone(), views.clone()], &[])", "(&[templates.clone(), views.clone(), ready_dir.clone()], &[])")
  .replace(diskMarker, diskMarker + waitForBackfill)
  .replace("(&[], &[templates]),", "(&[], &[templates, ready_dir]),");

function git(...args) {
  return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
}

function build(scratch, label, revision) {
  const dir = join(scratch, label);
  mkdirSync(dir);
  const archive = join(dir, "source.tar");
  git("archive", "-o", archive, revision, ".cargo", "crates", "xtask", "Cargo.toml",
    "Cargo.lock", "rust-toolchain.toml", "README.md", "package.json");
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  unlinkSync(archive);
  for (const [name, source] of [["disk_marker_76", reviewed], ["backfill_marker_76", control]]) {
    writeFileSync(join(dir, tests, name + ".rs"), source, { flag: "wx" });
  }
  const output = execFileSync("cargo", [
    "test", "--locked", "-p", "rspack_watcher_testing", "--test", "disk_marker_76",
    "--test", "backfill_marker_76", "--no-run", "--message-format=json",
  ], {
    cwd: dir, encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
    env: { ...process.env, CARGO_TARGET_DIR: join(dir, "target"), CARGO_PROFILE_TEST_DEBUG: "0", CARGO_INCREMENTAL: "0" },
  });
  const bins = new Map();
  for (const line of output.trim().split("\n")) {
    const event = JSON.parse(line);
    if (event.reason === "compiler-artifact" && event.executable) bins.set(event.target.name, event.executable);
  }
  assert.ok(bins.has("disk_marker_76") && bins.has("backfill_marker_76"));
  return bins;
}

function trial(executable, delayed) {
  const testArgs = ["--exact", testName];
  const schedule = [
    "-f", "--seccomp-bpf", "-qq", "-o", "/dev/null", "-e", "trace=futex,rename",
    "-e", "inject=rename:delay_exit=5ms:when=1+", "-e", "inject=futex:delay_exit=2ms:when=4",
  ];
  const args = delayed ? [...schedule, executable, ...testArgs] : testArgs;
  const run = spawnSync(delayed ? "strace" : executable, args, { encoding: "utf8", timeout: 20000 });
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

function compare(bins, label, n, delayed) {
  const diskMarker = { passed: 0, caughtStaleEntry: 0 };
  const backfillMarker = { passed: 0, caughtStaleEntry: 0 };
  for (let i = 0; i < n; i++) {
    diskMarker[trial(bins.get("disk_marker_76"), delayed)]++;
    backfillMarker[trial(bins.get("backfill_marker_76"), delayed)]++;
  }
  console.log(JSON.stringify({ label, delayed, trials: n, diskMarker, backfillMarker }));
  if (label !== "historical") {
    assert.equal(diskMarker.passed, n);
    assert.equal(backfillMarker.passed, n);
  } else {
    assert.equal(backfillMarker.caughtStaleEntry, n);
    if (delayed) {
      assert.ok(diskMarker.passed > 0 && diskMarker.caughtStaleEntry > 0,
        "The intermittent false pass did not reproduce with this schedule");
    }
  }
}

const scratch = mkdtempSync(join(tmpdir(), "rspack-backfill-16972-"));
try {
  for (const [label, revision] of [["base", base], ["head", head], ["historical", historical]]) {
    const bins = build(scratch, label, revision);
    if (label === "historical") compare(bins, label, 40, false);
    compare(bins, label, label === "historical" ? 150 : 15, true);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
