const path = require("node:path");

module.exports = function watchTemplates(source) {
  const parent = path.join(this.rootContext, "templates");
  const child = path.join(parent, "partials");
  this.addMissingDependency(path.join(child, "local.txt"));
  if (source.includes("parent-")) {
    this.addContextDependency(parent);
    if (this.getOptions().keepChild) this.addContextDependency(child);
  } else {
    this.addContextDependency(child);
  }
  return source;
};
