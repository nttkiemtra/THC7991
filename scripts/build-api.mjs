import { build } from "esbuild";
import fs from "fs";
import path from "path";

const outDir = path.resolve(process.cwd(), "api/_bundle");
fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: [path.resolve(process.cwd(), "server/apiApp.ts")],
  outfile: path.join(outDir, "apiApp.mjs"),
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  packages: "external",
  sourcemap: false,
  logLevel: "info",
});
