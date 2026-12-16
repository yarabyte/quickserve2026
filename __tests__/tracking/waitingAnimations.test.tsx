import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { SearchRadar } from "@/components/map/SearchRadar";
import { AnimatedDots } from "@/components/tracking/AnimatedDots";
import { StepProgress } from "@/components/tracking/StepProgress";
import { isWaitingStatus } from "@/lib/orderStatus";

jest.mock("react-native-reanimated", () => require("../../test-utils/reanimated"));
jest.mock("react-native-svg", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: View, Svg: View, Path: View, Circle: View, Rect: View };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const reanimated = require("../../test-utils/reanimated");

function render(element: React.ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  return renderer;
}

afterEach(() => {
  reanimated.__reduced = false;
});

describe("StepProgress", () => {
  it("se lit comme « étape N sur M » sans dépendre de la couleur", () => {
    const r = render(<StepProgress total={6} step={2} finished={false} />);
    const bar = r.root.findByProps({ accessibilityRole: "progressbar" });
    expect(bar.props.accessibilityLabel).toBe("Avancement de la commande");
    expect(bar.props.accessibilityValue).toEqual({
      min: 0,
      max: 6,
      now: 2,
      text: "Étape 2 sur 6",
    });
  });

  it("dessine autant de segments que d'étapes", () => {
    const r = render(<StepProgress total={6} step={2} finished={false} />);
    const bar = r.root.findByProps({ accessibilityRole: "progressbar" });
    expect(bar.props.children).toHaveLength(6);
  });

  it("indique tout terminé quand la commande est livrée", () => {
    const r = render(<StepProgress total={6} step={3} finished />);
    const bar = r.root.findByProps({ accessibilityRole: "progressbar" });
    expect(bar.props.accessibilityValue.now).toBe(6);
    expect(bar.props.accessibilityValue.text).toBe("Étape 6 sur 6");
  });

  it("borne l'avancement aux étapes existantes", () => {
    const r = render(<StepProgress total={4} step={99} finished={false} />);
    const bar = r.root.findByProps({ accessibilityRole: "progressbar" });
    expect(bar.props.accessibilityValue.now).toBe(4);
    const low = render(<StepProgress total={4} step={-3} finished={false} />);
    expect(low.root.findByProps({ accessibilityRole: "progressbar" }).props.accessibilityValue.now).toBe(0);
  });
});

describe("AnimatedDots", () => {
  it("affiche trois points et se cache des lecteurs d'écran", () => {
    const r = render(<AnimatedDots />);
    const wrapper = r.root.findByProps({ importantForAccessibility: "no-hide-descendants" });
    expect(wrapper.props.children).toHaveLength(3);
  });

  it("reste affichable quand l'utilisateur réduit les animations", () => {
    reanimated.__reduced = true;
    const r = render(<AnimatedDots />);
    expect(r.toJSON()).not.toBeNull();
  });
});

describe("SearchRadar", () => {
  it("laisse passer les gestes et se cache des lecteurs d'écran", () => {
    const r = render(<SearchRadar top={120} bottom={80} />);
    const root = r.root.findByProps({ importantForAccessibility: "no-hide-descendants" });
    expect(root.props.pointerEvents).toBe("none");
    expect(root.props.style).toMatchObject({ top: 120, bottom: 80 });
  });

  it("trace trois ondes, et une pastille seulement quand il n'y a pas de carte", () => {
    const bare = render(<SearchRadar top={0} bottom={0} />);
    const withIcon = render(<SearchRadar top={0} bottom={0} withIcon />);
    const count = (r: ReactTestRenderer) =>
      r.root.findByProps({ importantForAccessibility: "no-hide-descendants" }).props.children;
    expect(count(bare)[0]).toHaveLength(3);
    expect(count(bare)[1]).toBeNull();
    expect(count(withIcon)[1]).not.toBeNull();
  });

  it("fonctionne avec « réduire les animations »", () => {
    reanimated.__reduced = true;
    expect(render(<SearchRadar top={0} bottom={0} />).toJSON()).not.toBeNull();
  });
});

describe("isWaitingStatus", () => {
  it("couvre l'attente du restaurant et du livreur, pas la route ni la fin", () => {
    for (const status of [
      "PAYMENT_PENDING",
      "PAID",
      "ACCEPTED",
      "PREPARING",
      "READY",
      "COURIER_ASSIGNED",
      "AT_RESTAURANT",
    ]) {
      expect(isWaitingStatus(status)).toBe(true);
    }
    for (const status of [
      "DRAFT",
      "PICKED_UP",
      "DELIVERING",
      "AT_CLIENT",
      "DELIVERED",
      "DELIVERY_FAILED",
      "CANCELLED",
      "",
    ]) {
      expect(isWaitingStatus(status)).toBe(false);
    }
  });
});
