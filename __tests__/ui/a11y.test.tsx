import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Chip } from "@/components/ui/Chip";
import { CountdownRing } from "@/components/ui/CountdownRing";
import { SelectableRow } from "@/components/ui/SelectableRow";
import { StarBadge } from "@/components/ui/StarBadge";
import { TextField } from "@/components/ui/TextField";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(element: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
}

/** First host/composite node that carries the given accessibilityRole. */
function byRole(renderer: ReactTestRenderer, role: string) {
  return renderer.root.find(
    (n) => n.props.accessibilityRole === role && typeof n.type === "string",
  );
}

describe("Button", () => {
  it("defaults the accessibility label to the visible label", () => {
    const r = render(<Button label="Commander" onPress={() => {}} />);
    const node = byRole(r, "button");
    expect(node.props.accessibilityLabel).toBe("Commander");
    expect(node.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: false, busy: false }),
    );
  });

  it("exposes disabled and busy states while loading", () => {
    const r = render(<Button label="Payer" loading />);
    const node = byRole(r, "button");
    expect(node.props.accessibilityLabel).toBe("Payer");
    expect(node.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true, busy: true }),
    );
  });
});

describe("Checkbox", () => {
  it("exposes the checkbox role and checked state", () => {
    const r = render(<Checkbox checked label="J'accepte les conditions" onToggle={() => {}} />);
    const node = byRole(r, "checkbox");
    expect(node.props.accessibilityState).toEqual(expect.objectContaining({ checked: true }));
    expect(node.props.accessibilityLabel).toBe("J'accepte les conditions");
  });
});

describe("Chip", () => {
  it("exposes selected state as a button by default", () => {
    const r = render(<Chip label="Pizza" selected onPress={() => {}} />);
    const node = byRole(r, "button");
    expect(node.props.accessibilityLabel).toBe("Pizza");
    expect(node.props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
  });

  it("supports the radio role", () => {
    const r = render(<Chip label="Pizza" accessibilityRole="radio" onPress={() => {}} />);
    const node = byRole(r, "radio");
    expect(node.props.accessibilityState).toEqual(
      expect.objectContaining({ selected: false, checked: false }),
    );
  });
});

describe("SelectableRow", () => {
  it("is a radio with selected state and a combined label", () => {
    const r = render(
      <SelectableRow label="Espèces" subtitle="À la livraison" selected onPress={() => {}} />,
    );
    const node = byRole(r, "radio");
    expect(node.props.accessibilityLabel).toBe("Espèces, À la livraison");
    expect(node.props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
  });
});

describe("StarBadge", () => {
  it("reads the rating with a French decimal comma", () => {
    const r = render(<StarBadge rating={4.5} />);
    expect(byRole(r, "text").props.accessibilityLabel).toBe("Note 4,5 sur 5");
  });
});

describe("TextField", () => {
  it("labels the input and announces the error through the hint", () => {
    const r = render(<TextField label="Email" error="Adresse invalide" />);
    const input = r.root.find(
      (n) => typeof n.type === "string" && n.props.accessibilityLabel === "Email" && "accessibilityHint" in n.props,
    );
    expect(input.props.accessibilityHint).toBe("Erreur : Adresse invalide");
  });

  it("falls back to the placeholder as label", () => {
    const r = render(<TextField placeholder="Téléphone" />);
    const input = r.root.find(
      (n) => typeof n.type === "string" && n.props.accessibilityLabel === "Téléphone",
    );
    expect(input).toBeTruthy();
  });
});

describe("CountdownRing", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("exposes a timer with a readable, updating label", () => {
    const r = render(<CountdownRing seconds={3} onComplete={() => {}} />);
    expect(byRole(r, "timer").props.accessibilityLabel).toBe("3 secondes restantes");
    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(byRole(r, "timer").props.accessibilityLabel).toBe("1 seconde restante");
  });
});
