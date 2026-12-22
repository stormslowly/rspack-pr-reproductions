import assert from "node:assert/strict";
import { compare } from "./driver.mjs";
const timeout = setTimeout(() => process.exit(2), 20000);
async function check(suffix) {
  const logs = await compare(async ({ fs, path: p, cmd, watch, step }) => {
    fs.mkdirSync(p("src"));
    fs.mkdirSync(p("pkg"));
    fs.symlinkSync(p("pkg/dir") + suffix, p("src/alias"));
    fs.lutimesSync(p("src/alias"), 1, 1);
    fs.utimesSync(p("pkg"), 1, 1);
    const before = fs.statSync(p("pkg")).mtimeMs;
    await cmd("begin");
    await step("initial", () => watch([], ["src/alias", "pkg"]), 450);
    assert.equal(fs.statSync(p("pkg")).mtimeMs, before);
    assert.deepEqual(fs.readdirSync(p("pkg")), []);
    await step("mkdir", () => fs.mkdirSync(p("pkg/dir")));
    fs.writeFileSync(p("staged"), "v1");
    await step("create", () => fs.renameSync(p("staged"), p("pkg/dir/a.js")));
    await step("edit", () => fs.appendFileSync(p("pkg/dir/a.js"), "v2"));
  });
  for (const [name, log] of Object.entries(logs)) {
    console.log(
      "dir" + suffix,
      name,
      log.filter((l) => l.startsWith("initial ")).join("; "),
    );
    assert(log.includes("initial removed src/alias"));
    assert.equal(log.includes("initial changed pkg"), name === "head");
    for (const stage of ["mkdir", "create", "edit"]) {
      assert(log.includes(stage + " changed pkg"));
      assert.equal(log.includes(stage + " changed src/alias"), name !== "base");
    }
  }
}
await Promise.all(["/", "/.", ""].map(check));
clearTimeout(timeout);
