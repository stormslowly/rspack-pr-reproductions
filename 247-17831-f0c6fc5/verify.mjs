import { run } from "./driver.mjs";
import assert from "node:assert/strict";
const timer = setTimeout(() => process.exit(2), 20000);
const { BASE_BIN, HEAD_BIN } = process.env;
async function test(mode) {
  const scenario = async ({ fs, path: p, cmd, step, watch }) => {
    fs.mkdirSync(p("src"));
    fs.symlinkSync("b", p("src/a"));
    fs.symlinkSync("a", p("src/b"));
    for (const l of ["src/a", "src/b"]) fs.lutimesSync(p(l), 1, 1);
    const parent = "src/a",
      child = parent + "/x";
    const files =
      mode === "child first"
        ? [child, parent]
        : mode === "child only"
          ? [child]
          : [parent, child];
    await cmd("begin");
    await step("init", () => watch(files), 600);
    assert.throws(() => fs.statSync(p(child)), { code: "ELOOP" });
  };
  await Promise.all(
    Object.entries({ watchpack: null, base: BASE_BIN, head: HEAD_BIN }).map(
      async ([name, bin]) => {
        const log = await run(bin, scenario);
        console.log(mode, name, log.join("; "));
        const wrong = name === "head" && mode === "parent first";
        assert.equal(log.includes("init change src/a/x"), wrong, log);
        assert.equal(log.includes("init changed src/a/x"), wrong, log);
        assert.equal(log.includes("init removed src/a/x"), !wrong, log);
      },
    ),
  );
}
await Promise.all(["parent first", "child first", "child only"].map(test));
clearTimeout(timer);
