const fs = require("node:fs");
const path = require("node:path");
module.exports = function () {
  const root = process.env.ALIAS_CASE_ROOT;
  const at = (...parts) => path.join(root, ...parts);
  const stage = fs.readFileSync(at("signals", "stage"), "utf8");
  const pulse = fs.readFileSync(at("signals", "pulse"), "utf8");
  this.addDependency(at("signals", "stage"));
  this.addDependency(at("signals", "pulse"));
  this.addDependency(at("real", "keep.js"));
  this.addMissingDependency(at("real", "sub", "optional.js"));
  if (stage === "2") {
    this.addContextDependency(at("context"));
    this.addMissingDependency(at("other-name", "optional.js"));
  }
  const entries = fs.readdirSync(at("context"));
  const link = entries.includes("sub") ? "link" : "absent";
  const sibling = entries.includes("ordinary.txt") ? "sibling" : "initial";
  this.emitFile("state.txt", [stage, pulse, link, sibling].join(" "));
  return "module.exports = 1;";
};
