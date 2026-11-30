const fs = require("node:fs");
const path = require("node:path");

module.exports = function fileInput(source) {
  if (source.includes("uses-theme")) {
    const theme = path.join(this.rootContext, "templates", "pkg", "theme");
    this.addDependency(theme);
    return source.replace('"uses-theme"', JSON.stringify(fs.readFileSync(theme, "utf8")));
  } else {
    this.addDependency(path.join(this.rootContext, "readiness.js"));
  }
  return source;
};
