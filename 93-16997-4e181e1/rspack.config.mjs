import fs from "node:fs";
import path from "node:path";
const root = process.env.WATCH_CASE_ROOT;
const directory = path.join(root, "workspace", "generated");
const scannedEntry = path.join(directory, "entry.txt");
const pause = new Int32Array(new SharedArrayBuffer(4));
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
    followSymlinks: false,
    ignored(file) {
      if (file === scannedEntry) fs.writeFileSync(path.join(root, "scanned"), "");
      if (file === directory && fs.existsSync(path.join(root, "armed")) && !fs.existsSync(directory)) {
        fs.writeFileSync(path.join(root, "classifying"), "");
        const end = Date.now() + 5000;
        while (!fs.existsSync(path.join(root, "restored")) && Date.now() < end) Atomics.wait(pause, 0, 0, 5);
      }
      return false;
    },
  },
  module: { rules: [{ test: /entry\.js$/, use: path.join(import.meta.dirname, "loader.cjs") }] },
};
