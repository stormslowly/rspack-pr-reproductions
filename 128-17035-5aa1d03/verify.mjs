import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const baseFixture = path.join(here, "../127-17035-a8ab309");
const scratch = mkdtempSync(path.join(os.tmpdir(), "rspack-missing-to-file-"));
try {
  for (const name of ["common.inc", "public.inc", "staged.inc", "watchpack.cjs", "compiler.cjs", "verify.mjs"]) {
    cpSync(path.join(baseFixture, name), path.join(scratch, name));
  }
  execFileSync("git", ["apply", "--no-index", "--unidiff-zero", path.join(here, "missing-to-file.patch")], { cwd: scratch });
  const [mode, ...args] = process.argv.slice(2);
  if (mode && mode !== "compiler") throw new Error("Use verify.mjs or verify.mjs compiler <watchpack|native> <expectedFalseRemoves>");
  execFileSync(process.execPath, [path.join(scratch, mode ? "compiler.cjs" : "verify.mjs"), ...args], { stdio: "inherit" });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
