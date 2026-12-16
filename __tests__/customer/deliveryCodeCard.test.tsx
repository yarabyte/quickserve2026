import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import { DeliveryCodeCard } from "@/components/DeliveryCodeCard";
import { ApiError } from "@/lib/api/client";
import type { DeliveryCode } from "@/lib/api/orders";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let qrValue: string | null = null;
jest.mock("react-native-qrcode-svg", () => ({
  __esModule: true,
  default: (props: { value: string }) => {
    qrValue = props.value;
    return null;
  },
}));

const mockRefresh = jest.fn();
jest.mock("@/lib/api/orders", () => ({
  refreshDeliveryCode: (...args: unknown[]) => mockRefresh(...args),
}));

const code = (over: Partial<DeliveryCode> = {}): DeliveryCode => ({
  order_id: "ORD-1",
  code: "AB23",
  expires_at: "2026-12-16T15:30:00Z",
  qr_payload: "QS1.ORD-1.AB23",
  locked: false,
  attempts_left: 5,
  refreshes_left: 3,
  ...over,
});

function render(props: Partial<React.ComponentProps<typeof DeliveryCodeCard>> = {}) {
  const onChange = jest.fn();
  let r!: ReactTestRenderer;
  act(() => {
    r = create(
      <DeliveryCodeCard orderId="ORD-1" code={code()} onChange={onChange} {...props} />
    );
  });
  return { r, onChange };
}

const text = (r: ReactTestRenderer) => JSON.stringify(r.toJSON());
const refreshButton = (r: ReactTestRenderer) =>
  r.root.find(
    (n) => n.props.accessibilityRole === "button" && n.props.accessibilityLabel === "Générer un nouveau code"
  );

describe("DeliveryCodeCard", () => {
  beforeEach(() => {
    qrValue = null;
    mockRefresh.mockReset();
  });

  it("affiche le QR du serveur et le code lisible", () => {
    const { r } = render();
    expect(qrValue).toBe("QS1.ORD-1.AB23");
    expect(text(r)).toContain("AB23");
    expect(text(r)).toContain("Montrez ce QR code");
    expect(
      r.root.find((n) => String(n.props.accessibilityLabel ?? "").startsWith("QR code de remise")).props
        .accessibilityLabel
    ).toBe("QR code de remise. Code : A B 2 3.");
  });

  it("fabrique le même QR quand le serveur est plus ancien", () => {
    render({ code: code({ qr_payload: undefined }) });
    expect(qrValue).toBe("QS1.ORD-1.AB23");
  });

  it("ne montre rien sans code ni expiration", () => {
    const { r } = render({ code: null });
    expect(r.toJSON()).toBeNull();
  });

  it("code bloqué : pas de QR, un nouveau code se génère d'un appui", async () => {
    mockRefresh.mockResolvedValue(code({ code: "ZZ99", qr_payload: "QS1.ORD-1.ZZ99", expires_at: "2026-12-16T16:30:00Z" }));
    const { r, onChange } = render({ code: code({ locked: true, attempts_left: 0 }) });
    expect(qrValue).toBeNull();
    expect(text(r)).toContain("Code bloqué");
    await act(async () => {
      refreshButton(r).props.onPress();
    });
    expect(mockRefresh).toHaveBeenCalledWith("ORD-1", "2026-12-16T15:30:00Z");
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ code: "ZZ99" }));
  });

  it("code expiré : propose un nouveau code", async () => {
    mockRefresh.mockResolvedValue(code({ code: "ZZ99" }));
    const { r, onChange } = render({ code: null, expired: true });
    expect(text(r)).toContain("Code expiré");
    await act(async () => {
      refreshButton(r).props.onPress();
    });
    expect(mockRefresh).toHaveBeenCalledWith("ORD-1", undefined);
    expect(onChange).toHaveBeenCalled();
  });

  it("trois codes déjà générés : plus de bouton, renvoi au support", () => {
    const { r } = render({ code: code({ locked: true, refreshes_left: 0 }) });
    expect(r.root.findAll((n) => n.props.accessibilityLabel === "Générer un nouveau code")).toHaveLength(0);
    expect(text(r)).toContain("Contactez le support");
  });

  it("montre l'erreur quand la régénération échoue", async () => {
    mockRefresh.mockRejectedValue(
      new ApiError({ status: 409, code: "delivery_code_refresh_limit", userMessage: "Trop de nouveaux codes", raw: {} })
    );
    const { r, onChange } = render({ code: code({ locked: true }) });
    await act(async () => {
      refreshButton(r).props.onPress();
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(text(r)).toContain("Trop de nouveaux codes");
  });
});
