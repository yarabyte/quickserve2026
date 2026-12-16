import React from "react";
import { act, create } from "react-test-renderer";
import { CashNotice } from "@/components/CashNotice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const render = (order: React.ComponentProps<typeof CashNotice>["order"]) => {
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(<CashNotice order={order} />);
  });
  return JSON.stringify(r.toJSON());
};

const base = { payment_method: "cash", total_cash: 17500, total_charged: 17500, status: "DELIVERING" } as const;

describe("CashNotice", () => {
  it("annonce le montant à préparer pour une commande en espèces en cours", () => {
    const out = render(base).replace(/[  ]/g, " ");
    expect(out).toContain("Paiement en espèces à la livraison");
    expect(out).toContain("17 500");
  });

  it("utilise le total payé quand le montant espèces manque", () => {
    expect(render({ ...base, total_cash: undefined, total_charged: 9000 }).replace(/[  ]/g, " ")).toContain("9 000");
  });

  it("ne dit rien pour une commande payée en ligne, terminée ou absente", () => {
    expect(render({ ...base, payment_method: "mobile_money" })).toBe("null");
    expect(render({ ...base, status: "DELIVERED" })).toBe("null");
    expect(render({ ...base, status: "CANCELLED" })).toBe("null");
    expect(render(null)).toBe("null");
  });
});
