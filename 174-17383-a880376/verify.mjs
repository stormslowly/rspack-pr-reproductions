import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

assert.ok(["darwin", "linux"].includes(process.platform));
const binaries = process.argv.slice(2);
assert.equal(binaries.length, 2, "pass base and head watched_link_dedup executables");

for (const [index, binary] of binaries.entries()) {
  for (const watchFile of [false, true]) {
    const output = execFileSync(resolve(binary), watchFile ? ["--watch-file"] : [], {
      encoding: "utf8",
      timeout: 20000,
      stdio: ["ignore", "pipe", "inherit"],
    }).trim();
    console.log(index ? "head" : "base", watchFile ? "ctx+file" : "ctx-only", output);
    if (index === 0) {
      assert.equal(
        output,
        `watch_file=${watchFile} has_ctx=false has_link=${watchFile} safe_advanced=false`,
      );
    } else if (!watchFile) {
      assert.equal(
        output,
        "watch_file=false has_ctx=true has_link=false safe_advanced=true",
      );
    } else {
      assert.equal(
        output,
        "watch_file=true has_ctx=false has_link=true safe_advanced=false",
      );
    }
  }
}
