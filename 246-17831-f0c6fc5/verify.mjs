import { run } from "./driver.mjs";
import assert from "node:assert/strict";
const timer = setTimeout(() => process.exit(2), 30000);
const { BASE_BIN, OLD_BIN, HEAD_BIN } = process.env;
assert(OLD_BIN);
async function check(type, late) {
  let referencePath;
  async function trial(name, binary) {
    let expected;
    const logs = await run(
      binary,
      async ({ fs, path: p, cmd, step, watch, wait, log }) => {
        const dir = type === "dir";
        const a = dir ? "A" : "A/a.js",
          b = dir ? "B" : "B/b.js";
        for (const d of ["src", "A", "B"]) fs.mkdirSync(p(d));
        for (const f of ["A/a.js", "B/b.js"]) {
          fs.writeFileSync(p(f), "start");
          fs.utimesSync(p(f), 1, 1);
        }
        function point(link, target) {
          fs.symlinkSync(p(target), p("stage"));
          fs.lutimesSync(p("stage"), 1, 1);
          fs.renameSync(p("stage"), p(link));
        }
        point("src/left", a);
        point("src/right", b);
        for (const d of ["src", "A", "B"]) fs.utimesSync(p(d), 1, 1);
        const paths = ["src/left", "src/right"];
        const update = () => (dir ? watch([], paths) : watch(paths));
        await cmd("begin");
        await step("init", update, 400);
        await cmd("pause");
        await cmd("begin");
        await wait(90);
        point("src/left", b);
        point("src/right", a);
        await wait(350);
        await cmd("drain");
        await cmd("arm");
        await step(
          "refresh",
          async () => {
            const active = update();
            await wait(180);
            const hold = log.find((l) => l.startsWith("refresh hold "));
            if (name === "head" || name === "old") assert(hold, log);
            const dest = hold
              ? hold.includes("hold B")
                ? "B/b.js"
                : "A/a.js"
              : referencePath;
            if (name === "head") referencePath = dest;
            expected = dest === "B/b.js" ? "src/left" : "src/right";
            assert.equal(
              fs.realpathSync(p(expected)),
              p(dest === "B/b.js" ? b : a),
            );
            if (late) await active;
            if (!late && hold) assert(!log.includes("refresh release"));
            log.push("refresh write " + dest);
            fs.appendFileSync(p(dest), "1");
            await active;
          },
          450,
        );
        await cmd("drain");
        await step(
          "after",
          () => fs.appendFileSync(p(referencePath), "2"),
          350,
        );
      },
    );
    const refresh = logs.filter((l) => l.startsWith("refresh "));
    console.log(
      type,
      late ? "after registration" : "during registration",
      name,
      refresh.join("; "),
    );
    if (name === "base") {
      if (type === "dir")
        assert(
          refresh.some((l) => l.startsWith("refresh changed src/")),
          logs,
        );
      return;
    }
    const missed = name === "head" && !late;
    assert.equal(
      refresh.includes("refresh changed " + expected),
      !missed,
      logs,
    );
    if (missed) {
      assert(!refresh.some((l) => /^refresh (change|remove)/.test(l)), logs);
      assert(refresh.includes("refresh pending ({}, {})"));
    }
    const later = referencePath === "B/b.js" ? "src/left" : "src/right";
    assert(logs.includes("after changed " + later), logs);
  }
  await trial("head", HEAD_BIN);
  await Promise.all([
    trial("watchpack", null),
    trial("base", BASE_BIN),
    trial("old", OLD_BIN),
  ]);
}
await Promise.all(
  ["file", "dir"].flatMap((t) => [check(t, false), check(t, true)]),
);
clearTimeout(timer);
