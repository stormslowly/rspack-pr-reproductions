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
    fs.mkdirSync(path("src"));
    fs.symlinkSync("../pkg/absent/../generated.js", path("src/link.js"));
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
    assert.deepEqual(events, label === "base" ? [] : [
      "remove pkg/generated.js", "removed pkg/generated.js",
    ]);
    assert(control.includes("changed pkg/generated.js\n"), output);
    assert(fs.existsSync(path("pkg/generated.js")));
    assert.throws(() => fs.statSync(path("src/link.js")), { code: "ENOENT" });
  } finally {
    fs.rmSync(root, { recursive: true });
  }
}

assert.equal(process.platform, "linux");
run("base", process.env.BASE_BIN);
run("head", process.env.HEAD_BIN);
