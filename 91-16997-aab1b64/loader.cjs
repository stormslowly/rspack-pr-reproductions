const fs = require("node:fs");
const path = require("node:path");
module.exports = function () {
  const root = process.env.WATCH_SCAN_ROOT;
  const file = path.join(root, "signals", "entry.txt");
  this.addDependency(file);
  this.addContextDependency(path.join(root, "data", "templates"));
  this.addMissingDependency(path.join(root, "data", "generated", "optional.js"));
  this.emitFile("state.txt", fs.readFileSync(file));
  return "module.exports = 1;";
};
