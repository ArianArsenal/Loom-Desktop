import { describe, expect, it } from "vitest";
import { deriveKey, isSealedText, openWith, sealWith } from "../security/vault";

describe("vault", () => {
  it("seals and opens with the same password only", async () => {
    const salt = new Uint8Array(16).fill(7);
    const k = await deriveKey("correct horse", salt);
    const sealed = await sealWith(k, { title: "Secret", content: "Dear diary" });
    expect(isSealedText(sealed)).toBe(true);
    expect(sealed).not.toContain("Dear diary");
    expect(await openWith(k, sealed)).toEqual({ title: "Secret", content: "Dear diary" });
    const wrong = await deriveKey("wrong", salt);
    await expect(openWith(wrong, sealed)).rejects.toBeTruthy();
  });
});
