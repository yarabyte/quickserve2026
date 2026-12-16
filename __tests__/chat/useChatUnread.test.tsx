import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { AppState } from "react-native";
import { ApiError } from "@/lib/api/client";
import type { ChatMessage, ChatThreadResponse } from "@/lib/api/chat";
import { CHAT_UNREAD_POLL_MS, useChatUnread } from "@/lib/chat/useChatUnread";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const message = (id: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  orderId: "ORD-1",
  senderRole: "courier",
  body: `m${id}`,
  createdAt: `2026-12-16T10:00:0${id}Z`,
  mine: false,
  ...over,
});
const thread = (items: ChatMessage[]): ChatThreadResponse => ({ items, canSend: true, role: "client" });

let out!: { unread: number; refresh: () => Promise<void> };
function Probe(props: {
  orderId?: string;
  enabled?: boolean;
  list: (id: string) => Promise<ChatThreadResponse>;
}) {
  out = useChatUnread(props.orderId, { enabled: props.enabled, list: props.list });
  return null;
}

const flush = () =>
  act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
const advance = (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });

async function mount(list: jest.Mock, orderId: string = "ORD-1", enabled?: boolean) {
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(<Probe orderId={orderId} enabled={enabled} list={list} />);
  });
  await flush();
  return root;
}

beforeEach(() => {
  jest.useFakeTimers();
  (AppState as { currentState: string }).currentState = "active";
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((() => ({ remove: jest.fn() })) as never);
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("useChatUnread", () => {
  it("counts the messages received and not read yet", async () => {
    const list = jest.fn().mockResolvedValue(
      thread([message("1"), message("2", { mine: true }), message("3", { readAt: "x" }), message("4")])
    );
    const root = await mount(list);
    expect(out.unread).toBe(2);
    root.unmount();
  });

  it("asks again at its own pace", async () => {
    const list = jest.fn().mockResolvedValue(thread([]));
    const root = await mount(list);
    expect(list).toHaveBeenCalledTimes(1);
    await advance(CHAT_UNREAD_POLL_MS + 10);
    expect(list.mock.calls.length).toBeGreaterThanOrEqual(2);
    root.unmount();
  });

  it("does nothing without an order, or when disabled", async () => {
    const list = jest.fn().mockResolvedValue(thread([message("1")]));
    let root = await mount(list, "");
    expect(list).not.toHaveBeenCalled();
    root.unmount();
    root = await mount(list, "ORD-1", false);
    expect(list).not.toHaveBeenCalled();
    root.unmount();
  });

  it("stops asking for good when the server has no messaging", async () => {
    const list = jest
      .fn()
      .mockRejectedValue(new ApiError({ status: 404, code: "not_found", userMessage: "x", raw: {} }));
    const root = await mount(list);
    expect(out.unread).toBe(0);
    const calls = list.mock.calls.length;
    await advance(CHAT_UNREAD_POLL_MS * 3);
    expect(list.mock.calls.length).toBe(calls);
    root.unmount();
  });

  it("keeps the last count when a call fails for another reason", async () => {
    const list = jest
      .fn()
      .mockResolvedValueOnce(thread([message("1")]))
      .mockRejectedValue(new Error("network"));
    const root = await mount(list);
    expect(out.unread).toBe(1);
    await advance(CHAT_UNREAD_POLL_MS + 10);
    expect(out.unread).toBe(1);
    root.unmount();
  });

  it("ignores an answer that arrives after the order changed", async () => {
    let resolveFirst!: (t: ChatThreadResponse) => void;
    const list = jest
      .fn()
      .mockImplementationOnce(() => new Promise<ChatThreadResponse>((r) => (resolveFirst = r)))
      .mockResolvedValue(thread([]));
    const root = await mount(list, "ORD-1");
    await act(async () => {
      root.update(<Probe orderId="ORD-2" list={list} />);
    });
    await flush();
    await act(async () => {
      resolveFirst(thread([message("1"), message("2")]));
    });
    await flush();
    expect(out.unread).toBe(0);
    root.unmount();
  });
});
