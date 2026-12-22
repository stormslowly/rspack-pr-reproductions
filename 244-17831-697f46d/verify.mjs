import { compare } from "./driver.mjs";
import assert from "node:assert/strict";
const timer = setTimeout(() => process.exit(2), 20000);
async function check(mode) {
  const logs = await compare(
    async ({ fs, path: p, cmd, watch, step, wait }) => {
      const dirs = mode === "directories";
      for (const d of ["src", "A", "B"]) fs.mkdirSync(p(d));
      const af = "A/a.js",
        bf = mode === "same parent" ? "A/b.js" : "B/b.js";
      const a = dirs ? "A" : af,
        b = dirs ? "B" : bf;
      const left = "src/left",
        right = "src/right";
      for (const f of [af, bf]) {
        fs.writeFileSync(p(f), "old");
        fs.utimesSync(p(f), 1, 1);
      }
      function point(link, target) {
        fs.symlinkSync(p(target), p("staged"));
        fs.lutimesSync(p("staged"), 1, 1);
        fs.renameSync(p("staged"), p(link));
      }
      point(left, a);
      point(right, b);
      for (const d of ["src", "A", "B"]) fs.utimesSync(p(d), 1, 1);
      const deps = mode === "direct" ? [left, right, a, b] : [left, right];
      const register = () => (dirs ? watch([], deps) : watch(deps));
      await cmd("begin");
      await step("initial", register, 450);
      await cmd("pause");
      await cmd("begin");
      await wait(90);
      await step(
        "swap",
        () => {
          point(left, b);
          point(right, a);
          if (mode !== "quiet") {
            fs.appendFileSync(p(af), "x");
            fs.appendFileSync(p(bf), "y");
          }
        },
        500,
      );
      await cmd("drain");
      assert.equal(fs.realpathSync(p(left)), p(b));
      assert.equal(fs.realpathSync(p(right)), p(a));
      await step("refresh", register, 500);
      await step("B", () => fs.appendFileSync(p(bf), "z"));
      await step("A", () => fs.appendFileSync(p(af), "w"));
    },
  );
  for (const [name, log] of Object.entries(logs)) {
    const pending = log.find((l) => l.startsWith("swap pending"));
    const refresh = log.filter((l) => l.startsWith("refresh "));
    console.log(mode, name, pending, refresh.join(", ") || "quiet");
    const replay = name === "head" && ["files", "directories"].includes(mode);
    assert.equal(
      refresh.filter((l) => l.startsWith("refresh changed src/")).length,
      replay ? 1 : 0,
    );
    assert.equal(
      refresh.filter((l) => l.startsWith("refresh change ")).length,
      replay ? 1 : 0,
    );
    if (!replay) assert.deepEqual(refresh, []);
    if (name === "base") continue;
    for (const alias of ["src/left", "src/right"])
      assert.equal(pending.includes(alias), mode !== "quiet");
    assert(log.includes("B changed src/left"));
    assert(log.includes("A changed src/right"));
    assert(!log.includes("A changed src/left"));
    assert(!log.includes("B changed src/right"));
  }
}
await Promise.all(
  ["files", "directories", "same parent", "direct", "quiet"].map(check),
);
clearTimeout(timer);
