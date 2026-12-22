import { compare } from "./driver.mjs";
import assert from "node:assert/strict";
const timer = setTimeout(() => process.exit(2), 20000);
async function check(mode) {
  const logs = await compare(
    async ({ fs, path: p, cmd, watch, step, wait }) => {
      const dirs = mode === "directories";
      for (const d of ["src", "A", "B"]) fs.mkdirSync(p(d));
      const af = "A/a.js",
        bf = "B/b.js";
      const a = dirs ? "A" : af,
        b = dirs ? "B" : bf;
      const left = "src/left",
        right = "src/right";
      for (const f of [af, bf]) {
        fs.writeFileSync(p(f), "old");
        fs.utimesSync(p(f), 1, 1);
      }
      function point(link, target, aged) {
        fs.symlinkSync(p(target), p("staged"));
        if (aged) fs.lutimesSync(p("staged"), 1, 1);
        fs.renameSync(p("staged"), p(link));
      }
      point(left, a, true);
      point(right, b, true);
      for (const d of ["src", "A", "B"]) fs.utimesSync(p(d), 1, 1);
      const register = (deps) => (dirs ? watch([], deps) : watch(deps));
      await cmd("begin");
      await step("initial", () => register([left, right]), 450);
      await cmd("pause");
      await cmd("begin");
      await wait(90);
      if (mode !== "quiet")
        await step("touch", () => point(right, b, false), 250);
      await step(
        "switch",
        () => point(left, mode === "direct" ? b : right, true),
        450,
      );
      await cmd("drain");
      assert.equal(fs.realpathSync(p(left)), p(b));
      assert.equal(fs.realpathSync(p(right)), p(b));
      await step(
        "refresh",
        () => register(mode === "drop" ? [left] : [left, right]),
        500,
      );
      await step("B", () => fs.appendFileSync(p(bf), "z"));
      await step("A", () => fs.appendFileSync(p(af), "w"));
    },
  );
  for (const [name, log] of Object.entries(logs)) {
    const pending = log.find((l) => l.startsWith("switch pending"));
    const refresh = log.filter((l) => l.startsWith("refresh "));
    console.log(mode, name, pending, refresh.join(", ") || "quiet");
    const replay = name === "head" && !["direct", "quiet"].includes(mode);
    assert.deepEqual(
      refresh,
      replay ? ["refresh change src/left", "refresh changed src/left"] : [],
    );
    if (name === "base") continue;
    assert.equal(pending.includes("src/right"), mode !== "quiet");
    assert(!pending.includes("src/left"));
    assert(log.includes("B changed src/left"));
    assert.equal(log.includes("B changed src/right"), mode !== "drop");
    assert(!log.includes("A changed src/left"));
  }
}
await Promise.all(
  ["files", "directories", "drop", "direct", "quiet"].map(check),
);
clearTimeout(timer);
