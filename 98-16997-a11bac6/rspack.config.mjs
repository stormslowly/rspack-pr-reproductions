import fs from "node:fs";
import path from "node:path";

const root = process.env.ALIAS_CASE_ROOT;
export default {
  context: import.meta.dirname,
  mode: "development",
  entry: "./src/entry.js",
  devtool: false,
  cache: false,
  experiments: { nativeWatcher: true },
  output: { path: path.join(root, "dist"), filename: "bundle.js" },
  watchOptions: {
    aggregateTimeout: 10,
    followSymlinks: false,
    ignored(file) {
      if (file === path.join(root, "context", "sub")) fs.writeFileSync(path.join(root, "scanned"), "");
      return false;
    },
  },
  module: { rules: [{ test: /entry\.js$/, use: path.join(import.meta.dirname, "loader.cjs") }] },
};
