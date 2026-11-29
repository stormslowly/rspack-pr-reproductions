const fs = require("node:fs");
const path = require("node:path");

module.exports = function templatesLoader(source) {
  const templates = path.join(this.rootContext, "templates");
  const mobile = path.join(templates, "mobile");
  this.addContextDependency(templates);
  if (fs.statSync(mobile).isDirectory()) this.addContextDependency(mobile);
  return source;
};
