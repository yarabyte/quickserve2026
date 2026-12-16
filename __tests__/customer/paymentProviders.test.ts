import {
  CLIENT_PAYMENT_METHODS,
  availablePaymentMethods,
  getClientPaymentMethod,
  isProviderAvailable,
} from "@/lib/payments";

const ids = (list: readonly { id: string }[]) => list.map((m) => m.id);

describe("moyens de paiement proposés", () => {
  it("masque Fapshi tant que le serveur ne l'annonce pas", () => {
    for (const absent of [undefined, null, [], ["mtn_momo", "orange_money", "card"]]) {
      expect(ids(availablePaymentMethods(absent))).not.toContain("fapshi");
    }
  });

  it("propose Fapshi quand le serveur le liste", () => {
    const list = availablePaymentMethods(["mtn_momo", "orange_money", "fapshi", "card"]);
    expect(ids(list)).toContain("fapshi");
    const fapshi = list.find((m) => m.id === "fapshi");
    expect(fapshi).toMatchObject({ method: "mobile_money", provider: "fapshi", needsPayerRef: true });
  });

  it("garde les moyens historiques sur un ancien serveur sans liste", () => {
    expect(ids(availablePaymentMethods(undefined))).toEqual(["cash", "wallet", "mtn", "orange", "card"]);
  });

  it("ne dépend pas de la liste pour les moyens qui ne viennent pas d'un fournisseur activable", () => {
    expect(isProviderAvailable(undefined, undefined)).toBe(true);
    expect(isProviderAvailable("mtn_momo", undefined)).toBe(true);
    expect(isProviderAvailable("orange_money", [])).toBe(true);
    expect(isProviderAvailable("fapshi", [])).toBe(false);
    expect(isProviderAvailable("fapshi", ["fapshi"])).toBe(true);
  });

  it("retrouve un moyen enregistré même si le serveur ne le propose plus", () => {
    // Un client qui avait choisi Fapshi ne doit pas retomber sur les espèces sans le savoir :
    // le paiement échouera avec le message du serveur, il pourra en choisir un autre.
    expect(getClientPaymentMethod("fapshi").provider).toBe("fapshi");
    expect(CLIENT_PAYMENT_METHODS.map((m) => m.id)).toContain("fapshi");
  });
});
