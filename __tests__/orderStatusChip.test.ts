import { trackingChip } from "@/lib/orderStatus";

describe("trackingChip", () => {
  it("does not call an unpaid order 'en préparation'", () => {
    expect(trackingChip("DRAFT")?.label).toBe("Commande non payée");
    expect(trackingChip("PAYMENT_PENDING")?.label).toBe("Paiement en attente");
  });

  it("does not claim the kitchen started before the restaurant accepted", () => {
    expect(trackingChip("PAID")?.label).toBe("En attente du restaurant");
  });

  it("says 'en préparation' only once the restaurant took the order", () => {
    for (const s of ["ACCEPTED", "PREPARING", "READY"]) {
      expect(trackingChip(s)?.label).toBe("En préparation");
    }
  });

  it("keeps the delivery and terminal wording", () => {
    expect(trackingChip("DELIVERING")?.label).toBe("Livreur en route vers vous");
    expect(trackingChip("AT_CLIENT")?.tone).toBe("success");
    expect(trackingChip("DELIVERY_FAILED")?.tone).toBe("danger");
    expect(trackingChip("CANCELLED")?.label).toBe("Commande annulée");
  });

  it("returns nothing for an unknown status", () => {
    expect(trackingChip("???")).toBeNull();
  });
});

import { orderTotalLabel } from "@/lib/orderStatus";

describe("orderTotalLabel", () => {
  it("never says 'payé' for an unpaid order", () => {
    for (const s of ["DRAFT", "PAYMENT_PENDING", "CANCELLED"]) {
      expect(orderTotalLabel("mobile_money", s)).toBe("Total");
      expect(orderTotalLabel("cash", s)).toBe("Total");
    }
  });

  it("an order paid in cash is due at the door until it is delivered", () => {
    for (const s of ["PAID", "ACCEPTED", "PREPARING", "DELIVERING", "AT_CLIENT"]) {
      expect(orderTotalLabel("cash", s)).toBe("Total à payer à la livraison");
    }
    expect(orderTotalLabel("cash", "DELIVERED")).toBe("Total payé");
  });

  it("card, wallet and Mobile Money read 'payé' once the payment went through", () => {
    for (const m of ["card", "wallet", "mobile_money"]) {
      expect(orderTotalLabel(m, "PAID")).toBe("Total payé");
      expect(orderTotalLabel(m, "DELIVERING")).toBe("Total payé");
    }
  });

  it("a failed delivery is not presented as a payment", () => {
    expect(orderTotalLabel("card", "DELIVERY_FAILED")).toBe("Total");
  });
});
