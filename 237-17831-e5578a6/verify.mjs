import assert from "node:assert/strict";
import { compare } from "./driver.mjs";
const deadline = setTimeout(() => process.exit(2), 20000);
async function check(order) {
  const observations = await compare(
    async ({ fs, path: p, cmd, watch, step }) => {
      fs.mkdirSync(p("src"));
      fs.mkdirSync(p("pkg"));
      const link = p("src/link.js"),
        target = p("pkg/a.js");
      fs.writeFileSync(target, "before");
      fs.symlinkSync(target, link);
      fs.lutimesSync(link, 1, 1);
      fs.utimesSync(target, 1, 1);
      fs.utimesSync(p("src"), 1, 1);
      await cmd("begin");
      const files = order === "context then missing" ? [] : ["src/link.js"];
      const missing = files.length ? [] : ["src/link.js"];
      if (order === "file first") await step("first", () => watch(files));
      else if (order !== "together")
        await step("first", () => watch([], ["src"]));
      await cmd("begin");
      await step("both", () => watch(files, ["src"], missing), 450);
      await step("delete", () => fs.unlinkSync(target), 450);
      assert(fs.lstatSync(link).isSymbolicLink());
      assert(!fs.existsSync(link));
      fs.writeFileSync(p("staged"), "next");
      await step("restore", () => fs.renameSync(p("staged"), target));
      await step("edit", () => fs.appendFileSync(target, "!"));
    },
  );
  for (const [name, log] of Object.entries(observations)) {
    const events = log
      .filter((l) => l.startsWith("delete "))
      .map((l) => l.slice(7));
    console.log(order, name, events.join(", ") || "quiet");
    if (name === "base") {
      assert.deepEqual(events, []);
      continue;
    }
    const lastRemove = name === "watchpack" && order.startsWith("context");
    const raw = events.filter((l) => /^(change|remove) src\/link.js$/.test(l));
    assert(raw.includes("remove src/link.js"));
    assert(raw.includes("change src/link.js"));
    assert.equal(
      raw.at(-1),
      lastRemove ? "remove src/link.js" : "change src/link.js",
    );
    assert(events.includes("changed src"));
    assert.equal(events.includes("removed src/link.js"), lastRemove);
    assert.equal(events.includes("changed src/link.js"), !lastRemove);
    for (const stage of ["restore", "edit"]) {
      assert(log.includes(stage + " changed src"));
      assert(log.includes(stage + " changed src/link.js"));
    }
  }
}
await Promise.all(
  ["context first", "context then missing", "file first", "together"].map(
    check,
  ),
);
clearTimeout(deadline);
