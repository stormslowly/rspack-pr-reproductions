import assert from "node:assert/strict";
import { compare } from "./driver.mjs";
const timeout = setTimeout(() => process.exit(2), 20000);
async function check(mode) {
  const logs = await compare(
    async ({ fs, path: p, cmd, watch, step, wait }) => {
      for (const d of ["src", "A", "B"]) fs.mkdirSync(p(d));
      const link = p("src/link"),
        target = p("A/entry"),
        next = p("B/entry");
      fs.writeFileSync(target, "A");
      fs.writeFileSync(next, "B");
      fs.symlinkSync(target, link);
      fs.lutimesSync(link, 1, 1);
      fs.utimesSync(target, 1, 1);
      fs.utimesSync(next, 1, 1);
      await cmd("begin");
      await step("init", () =>
        watch(mode === "fresh" ? ["src/link"] : ["src/link", "B/entry"]),
      );
      await cmd("pause");
      await cmd("begin");
      await wait(90);
      fs.symlinkSync(next, p("tmp"));
      fs.lutimesSync(p("tmp"), 1, 1);
      fs.renameSync(p("tmp"), link);
      await step(
        "edit",
        () => {
          if (mode !== "quiet") fs.appendFileSync(next, "build");
        },
        450,
      );
      await cmd("drain");
      assert.equal(fs.realpathSync(link), next);
      await step(
        "refresh",
        () =>
          watch(
            ["drop", "fresh"].includes(mode)
              ? ["src/link"]
              : ["src/link", "B/entry"],
          ),
        450,
      );
      await step("later", () => fs.appendFileSync(next, "again"));
    },
  );
  for (const [name, log] of Object.entries(logs)) {
    console.log(mode, name, log.join("; "));
    const pending = log.find((l) => l.startsWith("edit pending "));
    assert.equal(pending.includes("B/entry"), ["keep", "drop"].includes(mode));
    assert(!pending.includes("src/link"));
    const replay =
      mode !== "quiet" &&
      (name === "head" || (mode === "fresh" && name === "watchpack"));
    assert.equal(log.includes("refresh changed src/link"), replay);
    assert.equal(log.includes("refresh change src/link"), replay);
    assert(!log.includes("refresh changed B/entry"));
    assert.equal(log.includes("later changed src/link"), name !== "base");
    assert.equal(
      log.includes("later changed B/entry"),
      ["keep", "quiet"].includes(mode),
    );
  }
}
await Promise.all(["keep", "drop", "fresh", "quiet"].map(check));
clearTimeout(timeout);
