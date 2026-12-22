import assert from "node:assert/strict";
import { compare } from "./driver.mjs";
const timeout = setTimeout(() => process.exit(2), 20000);
async function check(mode) {
  const logs = await compare(async ({ fs, path: p, cmd, watch, step }) => {
    for (const dir of ["src", "pkg"]) fs.mkdirSync(p(dir));
    const a = p("pkg/a.js"),
      link = p("src/link.js");
    fs.writeFileSync(a, "old");
    fs.utimesSync(a, 1, 1);
    fs.symlinkSync(a, link);
    fs.lutimesSync(link, 1, 1);
    fs.utimesSync(p("src"), 1, 1);
    await cmd("begin");
    await step("first", () => watch(["pkg/a.js"], ["src"]), 450);
    if (mode === "gap") await step("gap", () => watch([], ["src"]));
    await cmd("begin");
    await step(
      "both",
      () =>
        watch(mode === "keep" ? ["pkg/a.js", "src/link.js"] : ["src/link.js"], [
          "src",
        ]),
      450,
    );
    await step("delete", () => fs.unlinkSync(a), 450);
    assert(!fs.existsSync(link) && fs.lstatSync(link).isSymbolicLink());
    fs.writeFileSync(p("tmp"), "restored");
    await step("restore", () => fs.renameSync(p("tmp"), a));
    await step("edit", () => fs.appendFileSync(a, "edit"));
  });
  for (const [name, log] of Object.entries(logs)) {
    const events = log.filter((l) => l.startsWith("delete "));
    console.log(mode, name, events.join("; ") || "quiet");
    assert.equal(events.includes("delete removed pkg/a.js"), mode === "keep");
    if (name === "base") {
      assert(!events.some((l) => l.endsWith("src/link.js")));
      continue;
    }
    const deleted = mode === "gap" || name === "head";
    const raw = events.filter((l) =>
      /^delete (change|remove) src\/link.js$/.test(l),
    );
    assert.equal(
      raw.at(-1),
      deleted ? "delete remove src/link.js" : "delete change src/link.js",
    );
    assert.equal(events.includes("delete removed src/link.js"), deleted);
    assert.equal(events.includes("delete changed src/link.js"), !deleted);
    assert(events.includes("delete changed src"));
    for (const stage of ["restore", "edit"]) {
      assert(log.includes(stage + " changed src/link.js"));
      assert(log.includes(stage + " changed src"));
      assert.equal(log.includes(stage + " changed pkg/a.js"), mode === "keep");
    }
  }
}
await Promise.all(["keep", "replace", "gap"].map(check));
clearTimeout(timeout);
