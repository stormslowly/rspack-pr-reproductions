import fs from "node:fs";
import path from "node:path";
const root = process.env.WATCH_CASE_ROOT;
const linkedEntry = path.join(root, "workspace", "linked", "entry.txt");
fs.writeFileSync(path.join(root, "pid"), String(process.pid));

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
    followSymlinks: true,
    ignored(file) {
      if (file === linkedEntry) fs.writeFileSync(path.join(root, "scanned"), "");
      return false;
    },
  },
  module: { rules: [{ test: /entry\.js$/, use: path.join(import.meta.dirname, "loader.cjs") }] },
};
