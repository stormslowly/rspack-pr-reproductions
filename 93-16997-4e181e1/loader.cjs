const fs = require("node:fs");
const path = require("node:path");

module.exports = function () {
  const root = process.env.WATCH_CASE_ROOT;
  const source = path.join(root, "workspace", "generated", "entry.txt");
  const workspace = path.join(root, "workspace");
  const stageFile = path.join(root, "signals", "stage");
  const pulseFile = path.join(root, "signals", "pulse");
  const stage = fs.readFileSync(stageFile, "utf8");
  this.addDependency(stageFile);
  this.addDependency(pulseFile);
  this.addContextDependency(workspace);
  if (stage === "2") {
    this.addDependency(source);
    this.addMissingDependency(path.join(workspace, "unbuilt", "optional.js"));
  }
  const snapshot = [
    stage, fs.readFileSync(pulseFile, "utf8"),
    fs.existsSync(path.join(workspace, "generated")) ? "present" : "removed",
    fs.readFileSync(source, "utf8"),
  ].join(" ");
  this.emitFile("state.txt", snapshot);
  return "module.exports = 1;";
};
