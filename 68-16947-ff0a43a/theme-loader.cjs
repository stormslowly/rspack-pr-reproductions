const fs = require("node:fs");
const path = require("node:path");

module.exports = function themeLoader(source) {
  const parent = path.join(this.rootContext, "templates");
  const theme = path.join(parent, "theme");
  this.addContextDependency(parent);
  if (fs.statSync(theme).isDirectory()) this.addContextDependency(theme);
  else this.addDependency(theme);
  return source;
};
