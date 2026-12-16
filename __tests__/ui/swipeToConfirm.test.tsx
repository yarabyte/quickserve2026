import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import { SwipeToConfirm } from "@/components/ui/SwipeToConfirm";

// Native modules (worklets / gesture handler) are not available under jest:
// replace them with minimal JS stand-ins. Only the accessibility path is tested.
jest.mock("react-native-reanimated", () => {
  const { View, Text } = jest.requireActual("react-native");
  const { useRef } = jest.requireActual("react");
  return {
    __esModule: true,
    default: { View, Text },
    runOnJS: (fn: unknown) => fn,
    // Stable identity, like the real hook (the component uses it as an effect dependency).
    useSharedValue: (v: number) => useRef({ value: v }).current,
    useAnimatedStyle: () => ({}),
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
  };
});

jest.mock("react-native-gesture-handler", () => {
  const chain: Record<string, unknown> = {};
  const self = new Proxy(chain, { get: () => () => self });
  return {
    Gesture: { Pan: () => self },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(element: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
}

function accessibleNode(r: ReactTestRenderer) {
  return r.root.find(
    (n) => typeof n.type === "string" && n.props.accessibilityRole === "button",
  );
}

const activate = { nativeEvent: { actionName: "activate" } };

describe("SwipeToConfirm accessibility", () => {
  it("exposes a button with the label and an activate action", () => {
    const r = render(<SwipeToConfirm label="Glisser pour confirmer" onConfirm={() => {}} />);
    const node = accessibleNode(r);
    expect(node.props.accessible).toBe(true);
    expect(node.props.accessibilityLabel).toBe("Glisser pour confirmer");
    expect(node.props.accessibilityActions).toEqual([
      expect.objectContaining({ name: "activate" }),
    ]);
  });

  it("confirms through the activate action, once", () => {
    const onConfirm = jest.fn();
    const r = render(<SwipeToConfirm label="Confirmer" onConfirm={onConfirm} />);
    act(() => {
      accessibleNode(r).props.onAccessibilityAction(activate);
    });
    act(() => {
      accessibleNode(r).props.onAccessibilityAction(activate);
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("also confirms through the iOS accessibility tap", () => {
    const onConfirm = jest.fn();
    const r = render(<SwipeToConfirm label="Confirmer" onConfirm={onConfirm} />);
    act(() => {
      accessibleNode(r).props.onAccessibilityTap();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ignores other actions and respects disabled", () => {
    const onConfirm = jest.fn();
    const r = render(<SwipeToConfirm label="Confirmer" onConfirm={onConfirm} disabled />);
    expect(accessibleNode(r).props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
    act(() => {
      accessibleNode(r).props.onAccessibilityAction(activate);
      accessibleNode(r).props.onAccessibilityTap();
    });
    expect(onConfirm).not.toHaveBeenCalled();

    const r2 = render(<SwipeToConfirm label="Confirmer" onConfirm={onConfirm} />);
    act(() => {
      accessibleNode(r2).props.onAccessibilityAction({ nativeEvent: { actionName: "other" } });
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("shows a distinct disabled state: hint label, lock, disabled accessibility state", () => {
    const onConfirm = jest.fn();
    const render1 = (disabled: boolean) =>
      render(
        <SwipeToConfirm
          label="Glissez pour confirmer"
          disabledLabel="Signalez d’abord votre arrivée"
          disabled={disabled}
          onConfirm={onConfirm}
        />,
      );
    const on = render1(false);
    const off = render1(true);
    const onNode = accessibleNode(on);
    const offNode = accessibleNode(off);
    expect(onNode.props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
    expect(onNode.props.accessibilityLabel).toBe("Glissez pour confirmer");
    expect(offNode.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(offNode.props.accessibilityLabel).toBe("Signalez d’abord votre arrivée");
    // Muted track: the style differs from the active one.
    expect(offNode.props.style.backgroundColor).not.toBe(onNode.props.style.backgroundColor);
    // The visible text is the hint, not the swipe label.
    const texts = (r: ReactTestRenderer) =>
      r.root.findAll((n) => n.props.children === "Signalez d’abord votre arrivée" || n.props.children === "Glissez pour confirmer");
    expect(texts(off).some((n) => n.props.children === "Signalez d’abord votre arrivée")).toBe(true);
    expect(texts(off).some((n) => n.props.children === "Glissez pour confirmer")).toBe(false);
    act(() => {
      offNode.props.onAccessibilityAction(activate);
    });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("allows another attempt after onConfirm rejects", async () => {
    const onConfirm = jest.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue(undefined);
    const r = render(<SwipeToConfirm label="Confirmer" onConfirm={onConfirm} />);
    await act(async () => {
      accessibleNode(r).props.onAccessibilityAction(activate);
    });
    await act(async () => {
      accessibleNode(r).props.onAccessibilityAction(activate);
    });
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});
