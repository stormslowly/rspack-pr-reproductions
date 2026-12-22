import assert from "node:assert/strict";
import { compare } from "./driver.mjs";
const deadline = setTimeout(() => process.exit(2), 20000);
async function check(mode) {
  const observations = await compare(
    async ({ fs, path: p, cmd, watch, step }) => {
      fs.mkdirSync(p("src"));
      fs.mkdirSync(p("pkg"));
      const link = p("src/link.js"),
        target = p("pkg/a.js");
      fs.symlinkSync(target, link);
      fs.lutimesSync(link, 1, 1);
      fs.utimesSync(p("pkg"), 1, 1);
      await cmd("begin");
      const before = fs.statSync(p("pkg")).mtimeMs;
      const files = mode === "files" ? ["src/link.js"] : [];
      const missing = mode === "missing" ? ["src/link.js"] : [];
      await step("init", () => watch(files, ["pkg"], missing), 500);
      assert.equal(fs.statSync(p("pkg")).mtimeMs, before);
      assert.deepEqual(fs.readdirSync(p("pkg")), []);
      assert(!fs.existsSync(link));
      fs.writeFileSync(p("staged"), "generated");
      await step("create", () => fs.renameSync(p("staged"), target), 400);
      await step("edit", () => fs.appendFileSync(target, "!"));
    },
  );
  for (const [name, log] of Object.entries(observations)) {
    const init = log.filter((l) => l.startsWith("init "));
    console.log(mode, name, init.join(", ") || "quiet");
    assert.equal(
      init.includes("init changed pkg"),
      name === "head" && mode === "files",
    );
    assert.equal(
      init.includes("init removed src/link.js"),
      name !== "base" && mode === "files",
    );
    for (const stage of ["create", "edit"]) {
      assert(log.includes(stage + " changed pkg"));
      assert.equal(
        log.includes(stage + " changed src/link.js"),
        name !== "base" && mode !== "context alone",
      );
    }
  }
}
await Promise.all(["files", "missing", "context alone"].map(check));
clearTimeout(deadline);
