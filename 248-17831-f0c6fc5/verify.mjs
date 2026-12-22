import { compare } from "./driver.mjs";
import assert from "node:assert/strict";
const timer = setTimeout(() => process.exit(2), 20000);
async function test(mode) {
  const logs = await compare(async ({ fs, path: p, cmd, step, watch }) => {
    fs.mkdirSync(p("src"));
    fs.mkdirSync(p("A"));
    fs.writeFileSync(p("A/x"), "original");
    fs.utimesSync(p("A/x"), 1, 1);
    fs.symlinkSync("b", p("src/a"));
    fs.symlinkSync("a", p("src/b"));
    for (const l of ["src/a", "src/b"]) fs.lutimesSync(p(l), 1, 1);
    const files = mode === "alone" ? ["src/a"] : ["src/a/x", "src/a"];
    await cmd("begin");
    await step("init", () => watch(files), 500);
    await step("unlink", () => fs.unlinkSync(p("src/a")), 500);
    assert.throws(() => fs.lstatSync(p("src/a")), { code: "ENOENT" });
    fs.symlinkSync(p("A"), p("tmp"));
    await step("restore", () => fs.renameSync(p("tmp"), p("src/a")), 450);
    await step("edit", () => fs.appendFileSync(p("A/x"), "X"), 350);
  });
  for (const [name, log] of Object.entries(logs)) {
    const events = log.filter((l) => l.startsWith("unlink "));
    console.log(mode, name, events.join("; "));
    const changed = name === "head" && mode !== "alone";
    assert(events.includes("unlink remove src/a"), log);
    assert.equal(events.includes("unlink changed src/a"), changed, log);
    assert.equal(events.includes("unlink removed src/a"), !changed, log);
    if (mode !== "alone") assert(log.includes("edit changed src/a/x"), log);
  }
}
await Promise.all(["alone", "child first"].map(test));
clearTimeout(timer);
