const fs = require("node:fs");
const path = require("node:path");

module.exports = function () {
  const root = process.env.WATCH_CASE_ROOT;
  const stage = path.join(root, "signals", "stage");
  const pulse = path.join(root, "signals", "pulse");
  this.addDependency(stage);
  this.addDependency(pulse);
  const version = fs.readFileSync(stage, "utf8");
  const data = path.join(root, "data");
  if (version === "old") {
    this.addContextDependency(path.join(data, "old"));
  } else {
    for (const name of ["a", "b", "c"]) this.addContextDependency(path.join(data, name));
  }
  const input = fs.readFileSync(path.join(data, "a", "value.txt"), "utf8");
  this.emitFile("state.txt", [version, fs.readFileSync(pulse, "utf8"), input].join(" "));
  return "module.exports = 1;";
};
