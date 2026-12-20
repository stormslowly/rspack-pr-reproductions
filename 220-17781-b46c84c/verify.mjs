import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

import { fileURLToPath } from "node:url";

for (const [i, side] of ["base", "head"].entries()) {
  const tree = resolve(process.argv[i + 2]);
  const js = JSON.parse(
    execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL("./binding.mjs", import.meta.url)),
        resolve(tree, "target/debug/pr17781.node"),
      ],
      { encoding: "utf8", timeout: 15000 },
    ),
  );
  console.log(side, js);
  assert(
    js.direct.includes("change:direct") && js.direct.includes("delete:leaf"),
  );
  assert(js.gap.includes("raw-remove:leaf") && js.gap.includes("delete:leaf"));
  if (side === "base") {
    assert.deepEqual(js.edit.first, []);
    assert.deepEqual(js.edit.second, ["raw-change:0.js", "change:0.js"]);
    assert.deepEqual(js.error.first, []);
    assert.deepEqual(js.error.second, ["EACCES"]);
    assert(
      js.gap.includes("raw-change:leaf") && js.gap.includes("change:parent"),
    );
  } else {
    assert(js.edit.first.includes("raw-change:0.js"));
    assert.deepEqual(js.edit.second, ["change:0.js"]);
    assert.deepEqual(js.error.first, ["EACCES"]);
    assert(
      !js.error.second.includes("EACCES") &&
        js.error.second.includes("change:config.js"),
    );
    assert(
      !js.gap.includes("raw-change:leaf") && !js.gap.includes("change:parent"),
    );
  }
}
