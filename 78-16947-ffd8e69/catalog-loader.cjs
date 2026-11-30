const fs = require("node:fs");
const path = require("node:path");

module.exports = function optionalCatalog() {
  const templates = path.join(this.rootContext, "templates");
  const candidate = path.join(templates, "pkg", "theme");
  this.addContextDependency(templates);
  if (fs.statSync(candidate, { throwIfNoEntry: false })?.isDirectory()) {
    this.addContextDependency(candidate);
    return "module.exports = " + JSON.stringify(fs.readdirSync(candidate).sort());
  }
  this.addMissingDependency(candidate);
  return "module.exports = [];";
};
