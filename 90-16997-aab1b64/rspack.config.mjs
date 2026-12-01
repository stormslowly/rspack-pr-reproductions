import fs from "node:fs";
import path from "node:path";
const root = process.env.WATCH_CASE_ROOT;
fs.writeFileSync(path.join(root, "pid"), String(process.pid));
export default {
  context: import.meta.dirname,
  mode: "development",
  entry: "./src/entry.js",
  devtool: false,
  cache: false,
  experiments: { nativeWatcher: true },
  output: { path: path.join(root, "dist"), filename: "bundle.js" },
  watchOptions: { aggregateTimeout: 10 },
  module: { rules: [{ test: /entry\.js$/, use: path.join(import.meta.dirname, "loader.cjs") }] },
};
