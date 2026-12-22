import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

function run(label, bin) {
  const root = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), "injection-")));
  const path = (entry) => join(root, entry);
  try {
    fs.mkdirSync(path("markers"));
    fs.mkdirSync(path("pkg"));
    fs.mkdirSync(path("external"));
    fs.symlinkSync("pkg", path("alias"));
    fs.symlinkSync("../external", path("pkg/sub"));
    assert.equal(fs.realpathSync(path("alias/sub")), path("external"));
    const output = execFileSync(resolve(bin), [], {
      cwd: root, encoding: "utf8", timeout: 10000,
    }).replaceAll(root + "/", "");
    assert(!output.includes("error "), output);
    const [, injection, control] = output.split(/--- (?:inject|control)\n/);
    const lines = injection.trim().split("\n");
    assert(lines.includes("remove markers/flush"), output);
    assert(lines.includes("removed markers/flush"), output);
    const events = lines.filter(line => !line.endsWith(" markers/flush")).sort();
    console.log(label, events);
    const expected = ["changed alias/sub", "context-remove alias/sub/virtual.js"];
    if (label === "head") expected.push("changed alias");
    assert.deepEqual(events, expected.sort());
    assert(control.includes("changed alias\n"), output);
  } finally {
    fs.rmSync(root, { recursive: true });
  }
}

assert.equal(process.platform, "linux");
run("base", process.env.BASE_BIN);
run("head", process.env.HEAD_BIN);
