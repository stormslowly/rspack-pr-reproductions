import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function check(label, bin, mode) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "watch17831-")));
  const path = name => join(root, name);
  try {
    fs.mkdirSync(path("src"));
    fs.mkdirSync(path("excluded"));
    fs.writeFileSync(path("src/a.js"), "before");
    fs.utimesSync(path("src/a.js"), 1, 1);
    fs.symlinkSync(mode === "utf8" ? "absent" : Buffer.from([0xff]), path("excluded/skipped"));
    const {status, signal, stdout, stderr} = spawnSync(resolve(bin), [mode], {
      cwd: root, encoding: "utf8", timeout: 12000,
    });
    const log = stdout.replaceAll(root + "/", "");
    console.log(label, mode, signal, log.trim().split("\n").join(" | "));
    if (mode === "function" && label === "head") {
      assert.equal(signal, "SIGABRT", stderr);
      assert.match(stderr, /expected UTF-8 path/);
      return;
    }
    assert.equal(status, 0, stderr);
    assert(!log.includes("error "), log);
    assert(log.includes("--- stop"), log);
    const events = stage => log.split("--- " + stage + "\n")[1].split("--- ")[0].trim().split("\n").filter(Boolean);
    assert(events("edit").includes("change src/a.js"), log);
    assert(events("edit").includes("changed src/a.js"), log);
    assert(!log.includes("skipped"), log);
  } finally {
    fs.rmSync(root, { recursive: true });
  }
}
assert.equal(process.platform, "linux");
for (const mode of ["utf8", "path", "function"]) {
  check("base", process.env.BASE_BIN, mode);
  check("head", process.env.HEAD_BIN, mode);
}
