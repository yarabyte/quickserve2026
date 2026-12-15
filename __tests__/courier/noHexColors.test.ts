/**
 * Guard: courier screens and components take colours from the design tokens
 * (Tailwind theme classes or `colors` from lib/design/tokens), never hex
 * literals, so a palette change is one edit.
 */
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

const ROOT = join(__dirname, "..", "..");
const DIRS = ["app/(courier)", "components/courier"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.tsx?$/.test(name) ? [p] : [];
  });
}

it("courier UI has no hex colour literals", () => {
  const hits: string[] = [];
  for (const dir of DIRS) {
    for (const file of files(join(ROOT, dir))) {
      const code = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
      for (const m of code.matchAll(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b/g)) {
        hits.push(`${relative(ROOT, file)}: ${m[0]}`);
      }
    }
  }
  expect(hits).toEqual([]);
});
