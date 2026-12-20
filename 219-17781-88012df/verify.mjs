import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

import { fileURLToPath } from "node:url";

for (const [i, side] of ["base", "head"].entries()) {
  const tree = resolve(process.argv[i + 2]);
  const result = execFileSync(
    resolve(tree, "target/debug/examples/pr17781"),
    [],
    {
      encoding: "utf8",
      timeout: 15000,
    },
  ).trim();
  console.log(side, result);
  const lines = result.split("\n");
  assert.equal(lines.length, 2);
  const [withdraw, deletion] = lines.map((line) => {
    const [, before, ready, after] = line.match(
      /^deletion=\w+ before=(\[.*\]) ready=(\w+) after=(\[.*\])$/,
    );
    return {
      before: JSON.parse(before),
      ready: ready === "true",
      after: JSON.parse(after),
    };
  });
  assert.equal(withdraw.ready, true);
  if (side === "base") {
    assert.deepEqual(withdraw.after, []);
  } else {
    const raw = withdraw.before.indexOf("second:raw:old.js");
    assert(raw >= 0 && withdraw.before.indexOf("second:changed:old.js") > raw);
    assert.deepEqual(withdraw.after, withdraw.before);
  }
  assert(deletion.after.includes("second:deleted:out"));
  assert.equal(deletion.ready, side === "base");
  if (side === "head") assert(deletion.before.includes("second:deleted:out"));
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
  assert.deepEqual(js.withdraw.first, []);
  assert.equal(js.withdraw.checked, 512);
  assert.deepEqual(js.exact, []);
  assert(
    js.direct.includes("change:direct") && js.direct.includes("delete:leaf"),
  );
  assert(js.gap.includes("raw-remove:leaf") && js.gap.includes("delete:leaf"));
  if (side === "base") {
    assert.deepEqual(js.withdraw.second, []);
    assert.deepEqual(js.slash, ["raw-remove:absent", "delete:absent"]);
    assert(
      js.gap.includes("raw-change:leaf") && js.gap.includes("change:parent"),
    );
  } else {
    const raw = js.withdraw.second.indexOf("raw-change:old.js");
    assert(raw >= 0 && js.withdraw.second.indexOf("change:old.js") > raw);
    assert.deepEqual(js.slash, []);
    assert(
      !js.gap.includes("raw-change:leaf") && !js.gap.includes("change:parent"),
    );
  }
}
