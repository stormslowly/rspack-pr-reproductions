import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function check(label, bin, mode) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "watch17831-")));
  const path = name => join(root, name);
  try {
    for (const dir of ["A", "B"]) fs.mkdirSync(path(dir));
    for (const f of ["A/item.js", "B/item.js", "control.js"]) {
      fs.writeFileSync(path(f), f);
      fs.utimesSync(path(f), 1, 1);
    }
    fs.symlinkSync("A", path("current"));
    fs.symlinkSync("B", path("staged"));
    for (const f of ["current", "staged"]) fs.lutimesSync(path(f), 1, 1);
    const {status, signal, stdout, stderr} = spawnSync(resolve(bin), [mode], {
      cwd: root, encoding: "utf8", timeout: 12000,
    });
    const log = stdout.replaceAll(root + "/", "");
    console.log(label, mode, signal, log.trim().split("\n").join(" | "));

    assert.equal(status, 0, stderr);
    assert(!log.includes("error "), log);
    assert(log.includes("--- stop"), log);
    const events = stage => log.split("--- " + stage + "\n")[1].split("--- ")[0].trim().split("\n").filter(Boolean);
    assert(log.startsWith("--- new"), log);
    const stale = label === "head" && mode === "during";
    for (const stage of ["new", "old", "recovery"]) {
      const expected = stage === "recovery" || (stage === "old") === stale;
      const seen = events(stage);
      assert.equal(seen.includes("change current/item.js"), expected, log);
      assert.equal(seen.includes("changed current/item.js"), expected, log);
      if (!expected) assert.deepEqual(seen, []);
    }
  } finally {
    fs.rmSync(root, { recursive: true });
  }
}
assert.equal(process.platform, "linux");
for (const mode of ["before", "during"]) {
  check("base", process.env.BASE_BIN, mode);
  check("head", process.env.HEAD_BIN, mode);
}
