// Build per-browser packages into dist/chrome and dist/firefox.
import { cpSync, mkdirSync, rmSync, copyFileSync } from "node:fs";
for (const browser of ["chrome", "firefox"]) {
  const out = `dist/${browser}`;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync("src", `${out}/src`, { recursive: true });
  cpSync("icons", `${out}/icons`, { recursive: true });
  copyFileSync(`manifest.${browser}.json`, `${out}/manifest.json`);
  console.log(`built ${out}`);
}
