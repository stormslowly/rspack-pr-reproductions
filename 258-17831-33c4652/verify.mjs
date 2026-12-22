import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function check(label, bin, mode) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "watch17831-")));
  const path = name => join(root, name);
  try {
    fs.mkdirSync(path("pkg"));
    fs.writeFileSync(path("pkg/a.js"), "initial");
    fs.utimesSync(path("pkg/a.js"), 1, 1);
    fs.symlinkSync("pkg/a.js", path("link.js"));
    fs.lutimesSync(path("link.js"), 1, 1);
    const {status, signal, stdout, stderr} = spawnSync(resolve(bin), [mode], {
      cwd: root, encoding: "utf8", timeout: 12000,
    });
    const log = stdout.replaceAll(root + "/", "");
    console.log(label, mode, signal, log.trim().split("\n").join(" | "));

    assert.equal(status, 0, stderr);
    assert(!log.includes("error "), log);
    assert(log.includes("--- stop"), log);
    const events = stage => log.split("--- " + stage + "\n")[1].split("--- ")[0].trim().split("\n").filter(Boolean);
    for (const stage of ["valid", "broken", "restored"]) {
      const seen = events(stage);
      const expected = label === "head" && (stage !== "broken" || mode.endsWith("retained"));
      assert.equal(seen.includes("change link.js"), expected, log);
      assert.equal(seen.includes("changed link.js"), expected, log);
      if (!expected) assert.deepEqual(seen, []);
    }
  } finally {
    fs.rmSync(root, { recursive: true });
  }
}
assert.equal(process.platform, "linux");
for (const mode of ["sync-retained", "async-retained", "sync-fresh", "async-fresh"]) {
  check("base", process.env.BASE_BIN, mode);
  check("head", process.env.HEAD_BIN, mode);
}
