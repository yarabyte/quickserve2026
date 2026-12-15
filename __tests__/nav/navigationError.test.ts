import { ApiError } from "@/lib/api/client";
import { describeNavigationError } from "@/lib/nav/navigationError";

const err = (status: number, code: string) =>
  new ApiError({ status, code, userMessage: "x", raw: {} });

describe("describeNavigationError", () => {
  it.each([
    [403, false],
    [404, false],
    [409, false],
    [422, true],
    [503, true],
  ])("status %i → retriable=%s", (status, retriable) => {
    expect(describeNavigationError(err(status, "c")).retriable).toBe(retriable);
  });

  it("tells a stalled network apart from a missing one", () => {
    expect(describeNavigationError(err(0, "timeout")).message).toMatch(/trop de temps/);
    expect(describeNavigationError(err(0, "network_error")).message).toMatch(/connexion/);
  });

  it("keeps the backend code for support", () => {
    expect(describeNavigationError(err(422, "route_invalid")).code).toBe("route_invalid");
  });

  it("copes with a non-API error", () => {
    expect(describeNavigationError(new Error("boom")).retriable).toBe(true);
  });
});
