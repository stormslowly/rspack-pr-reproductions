import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import fs from "node:fs";
import assert from "node:assert/strict";

for (const label of ["BASE", "HEAD"]) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "context-poll-")));
  try {
    const path = name => join(root, name);
    fs.mkdirSync(path("src"));
    fs.mkdirSync(path("data"));
    for (const name of ["src/control.js", "data/target.js"]) {
      fs.writeFileSync(path(name), "original");
      fs.utimesSync(path(name), 1, 1);
    }
    fs.symlinkSync("../data/target.js", path("src/link.js"));
    fs.lutimesSync(path("src/link.js"), 2, 2);
    fs.utimesSync(path("src"), 1, 1);
    const log = execFileSync(resolve(process.env[label + "_BIN"]), [], {
      cwd: root, encoding: "utf8", timeout: 10000,
    }).replaceAll(root + "/", "");
    console.log(label, log.trim().split("\n").join(" | "));
    const [initial, target, control, rest] = log.split(/--- (?:target|control|stop)\n/);
    assert.equal(initial, "");
    assert.equal(rest, "");
    assert.equal(control, "change src/control.js\nchanged src\n");
    assert.equal(target, "change src/link.js\nchanged src\n".repeat(label === "HEAD" ? 2 : 0));
    assert.equal(fs.lstatSync(path("src/link.js")).mtimeMs, 2000);
    assert.equal(fs.readFileSync(path("src/link.js"), "utf8"), "edited");
  } finally {
    fs.rmSync(root, { recursive: true });
  }
}
