const path = require("node:path");

module.exports = function trackTemplates(source) {
  const templates = path.join(this.rootContext, "templates");
  const theme = path.join(templates, "pkg", "theme");
  this.addContextDependency(templates);
  if (source.includes("explicit-file")) this.addDependency(theme);
  if (source.includes("parent-only")) this.addDependency(path.join(this.rootContext, "signals", "ready"));
  if (source.includes("optional-dir")) this.addContextDependency(theme);
  return source;
};
