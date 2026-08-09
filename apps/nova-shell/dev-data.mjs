import { copyFile, mkdir, stat } from "node:fs/promises";
import { watch } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const files = [
  ["src/shell-data.json", "dist/shell-data.json"],
  ["src/test-results.json", "dist/test-results.json"],
];
const watchMode = process.argv.includes("--watch");

async function copyData() {
  for (const [sourceRel, targetRel] of files) {
    const source = resolve(here, sourceRel);
    const target = resolve(here, targetRel);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target);
    const info = await stat(target);
    process.stdout.write(`Nova shell data copied: ${targetRel} ${info.size} bytes\n`);
  }
}

await copyData();

if (watchMode) {
  process.stdout.write("Watching Nova shell data. Edit src/shell-data.json or run tests to update the running shell.\n");
  let pending = null;
  for (const [sourceRel] of files) {
    watch(resolve(here, sourceRel), { persistent: true }, () => {
      clearTimeout(pending);
      pending = setTimeout(() => {
        copyData().catch((error) => {
          process.stderr.write(`${error.stack || error.message || error}\n`);
        });
      }, 80);
    });
  }
}
