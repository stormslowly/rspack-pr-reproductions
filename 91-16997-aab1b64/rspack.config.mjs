import path from "node:path";
export default {
  context: import.meta.dirname,
  mode: "development",
  devtool: false,
  cache: false,
  entry: "./src/entry.js",
  experiments: { nativeWatcher: true },
  output: { path: path.join(process.env.WATCH_SCAN_ROOT, "dist"), filename: "bundle.js" },
  module: { rules: [{ test: /entry\.js$/, use: path.join(import.meta.dirname, "loader.cjs") }] },
  watchOptions: { aggregateTimeout: 5 },
};
