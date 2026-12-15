import { colors, fontSizes, radii, spacing } from "@/lib/design/tokens";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwind = require("../../tailwind.config.js") as {
  theme: { extend: Record<string, Record<string, unknown>> };
};
const extend = tailwind.theme.extend;

/** { ink: { DEFAULT, soft } } -> { ink, inkSoft } */
function flattenColors(tree: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (node: unknown, path: string[]) => {
    if (typeof node === "string") {
      const [head, ...rest] = path.filter((part) => part !== "DEFAULT");
      const key = [head, ...rest.map((r) => r[0].toUpperCase() + r.slice(1))].join("");
      out[key] = node;
      return;
    }
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) walk(v, [...path, k]);
  };
  walk(tree, []);
  return out;
}

const px = (map: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(map).map(([k, v]) => [k, Number(String(v).replace("px", ""))]));

describe("design tokens stay in sync with tailwind.config.js", () => {
  it("colors", () => {
    const fromTailwind = flattenColors(extend.colors);
    const { white: _white, ...tokens } = colors;
    void _white;
    expect(fromTailwind).toEqual(tokens);
  });

  it("font sizes", () => {
    expect(px(extend.fontSize)).toEqual(fontSizes);
  });

  it("radii", () => {
    expect(px(extend.borderRadius)).toEqual(radii);
  });

  it("spacing", () => {
    expect(px(extend.spacing)).toEqual(spacing);
  });
});
