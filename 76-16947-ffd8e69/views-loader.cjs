const fs = require("node:fs");
const path = require("node:path");

module.exports = function watchViews(source) {
  const root = path.join(this.rootContext, "templates");
  const views = path.join(root, "packages", "docs", "views");
  this.addContextDependency(root);
  if (fs.statSync(views, { throwIfNoEntry: false })?.isDirectory()) {
    this.addContextDependency(views);
  } else {
    this.addDependency(path.join(this.rootContext, "signals", "marker.js"));
  }
  return source;
};
