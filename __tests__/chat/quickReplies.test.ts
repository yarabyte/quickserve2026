import { MAX_MESSAGE_LENGTH } from "@/lib/api/chat";
import { quickReplies } from "@/lib/chat/quickReplies";
import { messageDraft } from "@/lib/chat/thread";

describe("quickReplies", () => {
  it("offers different phrases to the courier and to the customer", () => {
    expect(quickReplies("courier")).toContain("Je suis devant.");
    expect(quickReplies("client")).toContain("Je descends.");
    expect(quickReplies("courier")).not.toEqual(quickReplies("client"));
  });

  it("offers nothing until the role is known", () => {
    expect(quickReplies(null)).toEqual([]);
  });

  it("every phrase is a valid message", () => {
    for (const role of ["courier", "client"] as const) {
      for (const text of quickReplies(role)) {
        expect([...text].length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
        expect(messageDraft(text).ok).toBe(true);
      }
    }
  });
});
