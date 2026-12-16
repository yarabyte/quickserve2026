import { ApiError } from "@/lib/api/client";

const mockRequest = jest.fn();
jest.mock("@/lib/api/client", () => {
  const actual = jest.requireActual("@/lib/api/client");
  return { ...actual, authedRequest: (...a: unknown[]) => mockRequest(...a) };
});

import { getCourierShift } from "@/lib/api/courier";

const apiError = (status: number) =>
  new ApiError({ status, code: "x", userMessage: "x", raw: {} });

const SHIFT = {
  id: 42,
  courier_id: "COU-1",
  zone_id: "ZN-1",
  started_at: "2026-12-16T09:00:00Z",
};

beforeEach(() => mockRequest.mockReset());

describe("getCourierShift", () => {
  it("lit la session ouverte, avec ou sans enveloppe", async () => {
    mockRequest.mockResolvedValueOnce({ shift: SHIFT });
    await expect(getCourierShift()).resolves.toMatchObject(SHIFT);
    expect(mockRequest.mock.calls[0][0]).toBe("/courier/shift");
    expect(mockRequest.mock.calls[0][1]).toBeUndefined();

    mockRequest.mockResolvedValueOnce({ success: true, data: { shift: SHIFT } });
    await expect(getCourierShift()).resolves.toMatchObject({ id: 42 });
  });

  it("renvoie null quand le serveur n'a aucune session ouverte", async () => {
    mockRequest.mockResolvedValueOnce({ shift: null });
    await expect(getCourierShift()).resolves.toBeNull();
    mockRequest.mockResolvedValueOnce({ success: true, data: { shift: null } });
    await expect(getCourierShift()).resolves.toBeNull();
  });

  it("complète les champs absents sans inventer de session", async () => {
    mockRequest.mockResolvedValueOnce({ shift: { started_at: "2026-12-16T09:00:00Z" } });
    await expect(getCourierShift()).resolves.toEqual({
      id: 0,
      courier_id: "",
      zone_id: "",
      started_at: "2026-12-16T09:00:00Z",
    });
  });

  it("renvoie undefined quand la réponse ne ressemble pas au contrat", async () => {
    for (const body of [null, undefined, "ok", 12, {}, { shift: "oui" }, { shift: {} }, { shift: { id: 3 } }]) {
      mockRequest.mockResolvedValueOnce(body);
      await expect(getCourierShift()).resolves.toBeUndefined();
    }
  });

  it("renvoie undefined quand le backend ne connaît pas la route", async () => {
    mockRequest.mockRejectedValueOnce(apiError(404));
    await expect(getCourierShift()).resolves.toBeUndefined();
    mockRequest.mockRejectedValueOnce(apiError(405));
    await expect(getCourierShift()).resolves.toBeUndefined();
  });

  it("laisse remonter les autres erreurs : l'appelant garde son état", async () => {
    mockRequest.mockRejectedValueOnce(apiError(503));
    await expect(getCourierShift()).rejects.toBeInstanceOf(ApiError);
    mockRequest.mockRejectedValueOnce(apiError(401));
    await expect(getCourierShift()).rejects.toBeInstanceOf(ApiError);
    mockRequest.mockRejectedValueOnce(new Error("réseau"));
    await expect(getCourierShift()).rejects.toThrow("réseau");
  });
});
