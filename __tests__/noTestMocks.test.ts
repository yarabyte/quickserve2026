import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

const ROOT = join(__dirname, "..");
const SCANNED = ["app", "components", "context", "lib"];
const ALLOWED = [join("lib", "dev")];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe("local test missions stay out of production code", () => {
  const files = SCANNED.flatMap((d) => sources(join(ROOT, d))).filter(
    (f) => !ALLOWED.some((a) => relative(ROOT, f).startsWith(a))
  );

  it("scans a meaningful number of files", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("never builds or tests a TEST- mission id outside lib/dev", () => {
    const offenders = files.filter((f) =>
      /["'`]TEST-/.test(readFileSync(f, "utf8"))
    );
    expect(offenders.map((f) => relative(ROOT, f))).toEqual([]);
  });
});
