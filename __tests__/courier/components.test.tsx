import React from "react";
import { act, create, ReactTestRenderer } from "react-test-renderer";
import { GoButton } from "@/components/courier/GoButton";
import { ListRow } from "@/components/courier/ListRow";
import { NoticeCard } from "@/components/courier/NoticeCard";
import { StatStrip } from "@/components/courier/StatStrip";
import { CashTile, cashPercent } from "@/components/courier/CashGauge";
import { CourierTabBar } from "@/components/CourierTabBar";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 20, left: 0, right: 0 }),
}));

jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn() },
  usePathname: () => "/(courier)/trips",
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(element: React.ReactElement): ReactTestRenderer {
  let r!: ReactTestRenderer;
  act(() => {
    r = create(element);
  });
  return r;
}

const hostWith = (r: ReactTestRenderer, pred: (p: Record<string, unknown>) => boolean) =>
  r.root.findAll((n) => typeof n.type === "string" && pred(n.props));

const text = (r: ReactTestRenderer) =>
  r.root
    .findAll((n) => typeof n.type === "string" && typeof n.props.children === "string")
    .map((n) => n.props.children as string)
    .join(" | ");

describe("GoButton", () => {
  it("offers to go online when offline", () => {
    const onPress = jest.fn();
    const r = render(<GoButton online={false} busy={false} onPress={onPress} size={200} />);
    const [btn] = hostWith(r, (p) => p.accessibilityRole === "button");
    expect(btn.props.accessibilityLabel).toBe("Passer en ligne");
    expect(text(r)).toContain("GO");
    expect(onPress).not.toHaveBeenCalled();
  });

  it("offers to go offline and says since when, while online", () => {
    const r = render(
      <GoButton online busy={false} onPress={() => {}} size={200} elapsedLabel="1h35" />
    );
    const [btn] = hostWith(r, (p) => p.accessibilityRole === "button");
    expect(btn.props.accessibilityLabel).toBe("Passer hors ligne. En ligne depuis 1h35");
    expect(text(r)).toContain("1h35");
  });

  it("is disabled and announced busy while the shift call runs", () => {
    const r = render(<GoButton online={false} busy onPress={() => {}} size={200} />);
    const [btn] = hostWith(r, (p) => p.accessibilityRole === "button");
    expect(btn.props.accessibilityState).toEqual(expect.objectContaining({ busy: true, disabled: true }));
  });
});

describe("NoticeCard", () => {
  it("reads title and body as one button when the card is tappable", () => {
    const r = render(<NoticeCard tone="warning" title="Offre en attente" body="Chez Mama" onPress={() => {}} />);
    const [btn] = hostWith(r, (p) => p.accessibilityRole === "button");
    expect(btn.props.accessibilityLabel).toBe("Offre en attente. Chez Mama");
  });

  it("exposes its action as a separate button otherwise", () => {
    const r = render(
      <NoticeCard title="Repos en cours" action={{ label: "Reprendre", onPress: () => {} }} />
    );
    const buttons = hostWith(r, (p) => p.accessibilityRole === "button");
    expect(buttons.map((b) => b.props.accessibilityLabel)).toEqual(["Reprendre"]);
  });
});

describe("ListRow", () => {
  it("builds a spoken label from title, subtitle and value", () => {
    const r = render(
      <ListRow title="Chez Mama Africa" subtitle="Terminée" value="1 500 XAF" onPress={() => {}} />
    );
    const [btn] = hostWith(r, (p) => p.accessibilityRole === "button");
    expect(btn.props.accessibilityLabel).toBe("Chez Mama Africa, Terminée, 1 500 XAF");
  });

  it("is not announced as a button when it does nothing", () => {
    const r = render(<ListRow title="Pourboires" value="500 XAF" />);
    expect(hostWith(r, (p) => p.accessibilityRole === "button")).toHaveLength(0);
  });
});

describe("StatStrip", () => {
  it("reads every figure with its label", () => {
    const r = render(
      <StatStrip
        items={[
          { label: "Gains XAF", value: "84 500" },
          { label: "Courses", value: "2" },
        ]}
      />
    );
    const [box] = hostWith(r, (p) => p.accessible === true);
    expect(box.props.accessibilityLabel).toBe("Gains XAF 84 500, Courses 2");
  });
});

describe("CashTile", () => {
  it("clamps the percentage and spells the level", () => {
    expect(cashPercent({ cash_balance: 70000, ceiling: 50000 })).toBe(100);
    expect(cashPercent({ cash_balance: -5, ceiling: 50000 })).toBe(0);
    expect(cashPercent({ cash_balance: 100, ceiling: 0 })).toBe(100);
    const r = render(
      <CashTile cash={{ cash_balance: 49000, ceiling: 50000, remaining: 1000, level: "warning" }} onPress={() => {}} />
    );
    const [btn] = hostWith(r, (p) => p.accessibilityRole === "button");
    expect(btn.props.accessibilityLabel).toContain("Proche du plafond");
  });
});

describe("CourierTabBar", () => {
  it("marks exactly one tab as selected", () => {
    const r = render(<CourierTabBar />);
    const tabs = hostWith(r, (p) => p.accessibilityRole === "tab");
    expect(tabs).toHaveLength(4);
    expect(tabs.filter((t) => (t.props.accessibilityState as { selected?: boolean })?.selected).map((t) => t.props.accessibilityLabel)).toEqual(["Courses"]);
  });
});
