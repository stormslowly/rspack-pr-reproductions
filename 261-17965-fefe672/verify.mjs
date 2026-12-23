import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const [base, head] = process.argv.slice(2);
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0, "Use a non-root user");
assert(base && head && base !== head);
for (const access of ["readable", "denied"]) {
  for (const source of ["native", "poll"]) {
    for (const tree of [base, head]) {
      const log = execFileSync(resolve(tree, "poll17965_unknown"), [access, source], {
        encoding: "utf8", timeout: 10000,
      });
      const lines = log.trim().split("\n");
      const phase = (a, b) => {
        assert(lines.includes(a) && lines.indexOf(b) > lines.indexOf(a), log);
        return lines.slice(lines.indexOf(a) + 1, lines.indexOf(b));
      };
      const before = phase("register", "restore");
      const after = phase("restore", "snapshot Some(Null)");
      const removal = ["remove theme.js", "deleted theme.js"];
      console.log(access, source, tree === head ? "head" : "base", {before, after});
      assert.deepEqual(before, access === "denied" && tree === head ? [] : removal, log);
      assert.deepEqual(after, [], log);
      assert.deepEqual(phase("snapshot Some(Null)", "recreate"), [], log);
      const created = phase("recreate", "delete");
      assert.equal(created.at(-1), "changed theme.js", log);
      assert(created.length >= 2 && created.slice(0,-1).every(s => s === "raw theme.js"), log);
      assert.deepEqual(phase("delete", "closed"), removal, log);
      assert.equal(lines.at(-1), "closed", log);
    }
  }
}
