import { act, create } from "react-test-renderer";
import { Alert, BackHandler } from "react-native";
import { useMissionBackGuard } from "@/lib/courier/useMissionBackGuard";

function Probe({ enabled }: { enabled: boolean }) {
  useMissionBackGuard(enabled);
  return null;
}

describe("useMissionBackGuard", () => {
  let handler: (() => boolean) | undefined;
  const remove = jest.fn();

  beforeEach(() => {
    handler = undefined;
    remove.mockReset();
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, cb) => {
      handler = cb as () => boolean;
      return { remove } as never;
    });
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it("swallows Android back during a mission and explains once", () => {
    act(() => {
      create(<Probe enabled />);
    });
    expect(handler).toBeDefined();
    expect(handler!()).toBe(true);
    expect(handler!()).toBe(true);
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  });

  it("does not intercept back when there is no mission", () => {
    act(() => {
      create(<Probe enabled={false} />);
    });
    expect(handler).toBeUndefined();
  });
});
