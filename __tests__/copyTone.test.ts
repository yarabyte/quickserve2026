/**
 * Guard: user-facing French copy uses "vous" everywhere (product decision of
 * 2026-12-15). Scans string literals and JSX text, not comments or identifiers.
 */
import { readFileSync, readdirSync, statSync } from "fs";
import { join, relative } from "path";

const ROOT = join(__dirname, "..");
const SCAN = ["app", "components", "context", "lib"];

const PRONOUNS = /(^|[^\p{L}])(tu|ton|ta|tes|toi|te)(?=[^\p{L}]|$)|(^|[^\p{L}])t[’'](?=\p{L})/iu;
const IMPERATIVES = [
  "Réessaie", "Vérifie", "Saisis", "Renseigne", "Choisis", "Ajoute", "Appuie", "Contacte",
  "Utilise", "Active", "Autorise", "Indique", "Demande", "Relance", "Reconnecte", "Connecte",
  "Confirme", "Patiente", "Consulte", "Ouvre", "Scanne", "Complète", "Modifie", "Sélectionne",
  "Signale", "Déclare", "Remets", "Soumets", "Réponds", "Passe", "Rapproche", "Approche",
  "Attends", "Reviens", "Recommence", "Touche", "Glisse", "Prends", "Récupère", "Présente",
  "Remplis", "Accepte", "Refuse", "Envoie", "Définis", "Essaie", "Regarde",
];
// Imperative only at the start of a sentence, so "Position active" or "Mot de passe" pass.
const IMPERATIVE_RE = new RegExp(`(^|[.!?…]\\s+)(${IMPERATIVES.join("|")})(?=[\\s,.!-])`, "u");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(tsx?|jsx?)$/.test(name) ? [p] : [];
  });
}

function userStrings(source: string): string[] {
  const noComments = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const out: string[] = [];
  for (const m of noComments.matchAll(/"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g)) {
    out.push(m[1] ?? m[2] ?? "");
  }
  for (const m of noComments.matchAll(/>([^<>{}]*[\p{L}][^<>{}]*)</gu)) out.push(m[1]);
  // Only French-looking prose: at least two words with a lowercase letter.
  return out.filter((s) => /\p{Ll}/u.test(s) && /\s/.test(s.trim()));
}

describe("copy tone", () => {
  it("never addresses the user with tu", () => {
    const hits: string[] = [];
    for (const dir of SCAN) {
      for (const file of files(join(ROOT, dir))) {
        for (const s of userStrings(readFileSync(file, "utf8"))) {
          if (PRONOUNS.test(s) || IMPERATIVE_RE.test(s)) {
            hits.push(`${relative(ROOT, file)}: ${s.trim().slice(0, 90)}`);
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
