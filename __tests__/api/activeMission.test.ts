import { ApiError } from "@/lib/api/client";

const mockRequest = jest.fn();
jest.mock("@/lib/api/client", () => {
  const actual = jest.requireActual("@/lib/api/client");
  return { ...actual, authedRequest: (...a: unknown[]) => mockRequest(...a) };
});

import { getActiveCourierMission } from "@/lib/api/courier";

const apiError = (status: number) =>
  new ApiError({ status, code: "x", userMessage: "x", raw: {} });

beforeEach(() => mockRequest.mockReset());

describe("getActiveCourierMission", () => {
  it("lit la mission en cours, avec ou sans enveloppe", async () => {
    mockRequest.mockResolvedValueOnce({ mission: { id: "MIS-1", status: "to_pickup", order_ids: ["ORD-1"] } });
    await expect(getActiveCourierMission()).resolves.toMatchObject({ id: "MIS-1", status: "to_pickup", order_ids: ["ORD-1"] });
    expect(mockRequest.mock.calls[0][0]).toBe("/courier/missions/active");

    mockRequest.mockResolvedValueOnce({ success: true, data: { mission: { id: "MIS-2", status: "delivering" } } });
    await expect(getActiveCourierMission()).resolves.toMatchObject({ id: "MIS-2" });
  });

  it("renvoie null sans course, ou pour une course déjà terminée", async () => {
    mockRequest.mockResolvedValueOnce({ mission: null });
    await expect(getActiveCourierMission()).resolves.toBeNull();
    mockRequest.mockResolvedValueOnce({ mission: { id: "MIS-3", status: "completed" } });
    await expect(getActiveCourierMission()).resolves.toBeNull();
  });

  it("renvoie undefined quand le backend ne connaît pas la route", async () => {
    mockRequest.mockRejectedValueOnce(apiError(404));
    await expect(getActiveCourierMission()).resolves.toBeUndefined();
    mockRequest.mockRejectedValueOnce(apiError(405));
    await expect(getActiveCourierMission()).resolves.toBeUndefined();
  });

  it("laisse remonter les autres erreurs", async () => {
    mockRequest.mockRejectedValueOnce(apiError(503));
    await expect(getActiveCourierMission()).rejects.toBeInstanceOf(ApiError);
  });
});
