import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import { HandoverPanel } from "@/components/courier/HandoverPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Le scanner est natif : on le remplace par un faux qui garde ses props.
let scannerProps: { visible: boolean; hint?: string | null; onScanned: (d: string) => void } | null = null;
jest.mock("@/components/courier/QrScannerModal", () => ({
  QrScannerModal: (props: typeof scannerProps) => {
    scannerProps = props;
    return null;
  },
}));

const ORDER = "ORD-1";
type Props = React.ComponentProps<typeof HandoverPanel>;

function setup(overrides: Partial<Props> = {}) {
  const onSubmit = jest.fn();
  const onRefresh = jest.fn();
  let renderer!: ReactTestRenderer;
  const props: Props = {
    orderId: ORDER,
    codeAccepted: false,
    busy: false,
    onSubmit,
    onRefresh,
    ...overrides,
  };
  act(() => {
    renderer = create(<HandoverPanel {...props} />);
  });
  return { renderer, onSubmit, onRefresh };
}

function allText(renderer: ReactTestRenderer): string {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === "string") out.push(node);
    else if (node && typeof node === "object" && "children" in node) {
      for (const child of (node as { children: unknown[] }).children ?? []) walk(child);
    }
  };
  walk(renderer.toJSON());
  return out.join(" ").replace(/[  ]/g, " ");
}

const input = (r: ReactTestRenderer, label: string) =>
  r.root.find((n) => n.props.accessibilityLabel === label && n.props.onChangeText);
const plain = (v: unknown) => String(v ?? "").replace(/[\u00a0\u202f]/g, " ");
const button = (r: ReactTestRenderer, label: string) =>
  r.root.find(
    (n) => n.props.accessibilityRole === "button" && plain(n.props.accessibilityLabel) === label
  );
const isDisabled = (r: ReactTestRenderer, label: string) =>
  button(r, label).props.accessibilityState.disabled === true;

const cash = { method: "cash", amountToCollect: 17500, currency: "XAF" };

describe("HandoverPanel", () => {
  beforeEach(() => {
    scannerProps = null;
  });

  it("sans espèces, 4 caractères suffisent pour valider", () => {
    const { renderer, onSubmit } = setup({ payment: { method: "mobile_money" } });
    expect(allText(renderer)).toContain("rien à encaisser");
    expect(isDisabled(renderer, "Valider la remise")).toBe(true);
    act(() => input(renderer, "Code de livraison à 4 caractères").props.onChangeText("ab-23"));
    expect(isDisabled(renderer, "Valider la remise")).toBe(false);
    act(() => button(renderer, "Valider la remise").props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({ code: "AB23", cashReceived: undefined });
  });

  it("en espèces, refuse un montant trop bas et donne la monnaie", () => {
    const { renderer, onSubmit } = setup({ payment: cash });
    expect(allText(renderer)).toContain("17 500");
    act(() => input(renderer, "Code de livraison à 4 caractères").props.onChangeText("AB23"));
    expect(isDisabled(renderer, "Valider la remise")).toBe(true);

    const amount = () => input(renderer, "Montant remis par le client, en francs CFA");
    act(() => amount().props.onChangeText("10 000"));
    expect(allText(renderer)).toContain("Il manque 7 500");
    expect(isDisabled(renderer, "Valider la remise")).toBe(true);

    act(() => amount().props.onChangeText("20000"));
    expect(allText(renderer)).toContain("Monnaie à rendre : 2 500");
    expect(isDisabled(renderer, "Valider la remise")).toBe(false);
    act(() => button(renderer, "Valider la remise").props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({ code: "AB23", cashReceived: 20000 });
  });

  it("un montant proposé remplit le champ", () => {
    const { renderer } = setup({ payment: cash });
    act(() => input(renderer, "Code de livraison à 4 caractères").props.onChangeText("AB23"));
    act(() => button(renderer, "Compte juste, 17 500 francs").props.onPress());
    expect(allText(renderer)).toContain("Compte juste.");
    // Le compte exact suffit : la limite est incluse.
    expect(isDisabled(renderer, "Valider la remise")).toBe(false);
  });

  it("scanner sans espèces valide aussitôt, avec le code du QR", () => {
    const { renderer, onSubmit } = setup({ payment: { method: "mobile_money" } });
    act(() => button(renderer, "Scanner le QR code du client").props.onPress());
    expect(scannerProps?.visible).toBe(true);
    act(() => scannerProps!.onScanned(`QS1.${ORDER}.zz99`));
    expect(onSubmit).toHaveBeenCalledWith({ code: "ZZ99", cashReceived: undefined });
  });

  it("scanner avec des espèces remplit le code mais attend le montant", () => {
    const { renderer, onSubmit } = setup({ payment: cash });
    act(() => button(renderer, "Scanner le QR code du client").props.onPress());
    act(() => scannerProps!.onScanned(`QS1.${ORDER}.ZZ99`));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(input(renderer, "Code de livraison à 4 caractères").props.value).toBe("ZZ99");
    expect(isDisabled(renderer, "Valider la remise")).toBe(true);
  });

  it("rejette le QR d'une autre commande sans rien envoyer", () => {
    const { renderer, onSubmit } = setup({ payment: { method: "mobile_money" } });
    act(() => button(renderer, "Scanner le QR code du client").props.onPress());
    act(() => scannerProps!.onScanned("QS1.ORD-AUTRE.ZZ99"));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(scannerProps?.hint).toMatch(/autre commande/);
    act(() => scannerProps!.onScanned("https://exemple.com"));
    expect(scannerProps?.hint).toMatch(/pas un QR code de remise/);
  });

  it("annonce les essais restants", () => {
    const { renderer } = setup({
      handover: { codeReady: true, verified: false, locked: false, attemptsLeft: 2 },
    });
    expect(allText(renderer)).toContain("Il vous reste 2 essais.");
  });

  it("bloqué : plus de saisie, validation impossible, relecture proposée", () => {
    const { renderer, onRefresh } = setup({
      handover: { codeReady: true, verified: false, locked: true, attemptsLeft: 0 },
    });
    expect(allText(renderer)).toContain("Code bloqué");
    expect(renderer.root.findAll((n) => n.props.accessibilityLabel === "Code de livraison à 4 caractères")).toHaveLength(0);
    expect(isDisabled(renderer, "Valider la remise")).toBe(true);
    act(() => button(renderer, "Le client a un nouveau code").props.onPress());
    expect(onRefresh).toHaveBeenCalled();
  });

  it("code déjà accepté : on ne le redemande pas, on termine", () => {
    const { renderer, onSubmit } = setup({ codeAccepted: true, payment: cash });
    expect(allText(renderer)).toContain("code du client est validé");
    expect(renderer.root.findAll((n) => n.props.accessibilityLabel === "Code de livraison à 4 caractères")).toHaveLength(0);
    act(() => input(renderer, "Montant remis par le client, en francs CFA").props.onChangeText("17500"));
    act(() => button(renderer, "Terminer la course").props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({ code: undefined, cashReceived: 17500 });
  });

  it("affiche les consignes et l'erreur de la dernière tentative", () => {
    const { renderer } = setup({ notes: "Portail bleu, 2e étage", error: "Code incorrect." });
    const text = allText(renderer);
    expect(text).toContain("Portail bleu, 2e étage");
    expect(text).toContain("Code incorrect.");
  });
});
