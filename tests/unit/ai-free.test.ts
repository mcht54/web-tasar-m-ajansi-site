import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/settings", () => ({ getSecret: async () => null }));

import { extractJson, freeAvailable, freeOrder, freeStructured, jsonSchemaFor, resetGeminiModel } from "@/lib/ai/free";
import { resetAiKeyCache } from "@/lib/ai/key";

const schema = z.object({ titles: z.array(z.string()).min(1), note: z.string() });

function geminiReply(text: string, status = 200) {
  return new Response(status === 200 ? JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "düşünce", thought: true }, { text }] } }] }) : "quota", { status });
}
function groqReply(text: string) {
  return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: text } }] }), { status: 200 });
}

describe("ücretsiz yapay zekâ katmanı", () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = "AIza-test";
    process.env.GROQ_API_KEY = "gsk_test";
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.AI_FREE_ORDER;
    resetAiKeyCache();
    resetGeminiModel();
  });
  afterEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
  });

  it("anahtarlara göre sıra: gemini → groq; anahtar yoksa kapalı", () => {
    expect(freeOrder()).toEqual(["gemini", "groq"]);
    delete process.env.GEMINI_API_KEY;
    expect(freeOrder()).toEqual(["groq"]);
    delete process.env.GROQ_API_KEY;
    expect(freeAvailable()).toBe(false);
  });

  it("JSON çıkarma: kod bloğu, think bloğu ve ön metin toleransı", () => {
    expect(extractJson('<think>x</think>Tamam:\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Yanıt: {"a":[1,2]} bitti')).toEqual({ a: [1, 2] });
  });

  it("şema JSON Schema'ya çevrilir ($schema alanı yok)", () => {
    const js = jsonSchemaFor(schema);
    expect(js.$schema).toBeUndefined();
    expect(js.type).toBe("object");
  });

  it("Gemini yanıtı şemayla doğrulanır; düşünce parçaları atılır", async () => {
    const f = vi.fn(async () => geminiReply('{"titles":["Web Tasarım"],"note":"ok"}'));
    const r = await freeStructured(schema, "sys", "istem", { fetchImpl: f as unknown as typeof fetch });
    expect(r.data.titles[0]).toBe("Web Tasarım");
    expect(r.provider).toMatch(/^gemini:/);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("şemaya uymayan yanıt bir kez hatasıyla düzelttirilir", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(geminiReply('{"titles":[],"note":"eksik"}'))
      .mockResolvedValueOnce(geminiReply('{"titles":["Düzeltildi"],"note":"ok"}'));
    const r = await freeStructured(schema, "sys", "istem", { fetchImpl: f as unknown as typeof fetch });
    expect(r.data.titles).toEqual(["Düzeltildi"]);
    const secondBody = JSON.parse((f.mock.calls[1][1] as RequestInit).body as string);
    expect(secondBody.contents[0].parts[0].text).toContain("geçersizdi");
  });

  it("Gemini kotası dolarsa (429) hafif modele, o da dolarsa Groq'a geçer", async () => {
    const f = vi.fn(async (url: string) => (String(url).includes("groq") ? groqReply('{"titles":["Groq"],"note":"ok"}') : geminiReply("", 429)));
    const r = await freeStructured(schema, "sys", "istem", { fetchImpl: f as unknown as typeof fetch });
    expect(r.provider).toMatch(/^groq:/);
    expect(r.data.titles).toEqual(["Groq"]);
    const urls = f.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("gemini-2.5-flash-lite"))).toBe(true);
  });

  it("emekli model (404) atlanır, çalışan model hatırlanır", async () => {
    const f = vi.fn(async (url: string) => (String(url).includes("models/gemini-3.5-flash-lite:") ? new Response("no longer available", { status: 404 }) : geminiReply('{"titles":["Yeni model"],"note":"ok"}')));
    const r = await freeStructured(schema, "sys", "istem", { fetchImpl: f as unknown as typeof fetch });
    expect(r.provider).toBe("gemini:gemini-flash-lite-latest");
    f.mockClear();
    await freeStructured(schema, "sys", "istem", { fetchImpl: f as unknown as typeof fetch });
    expect(String(f.mock.calls[0][0])).toContain("models/gemini-flash-lite-latest:");
  });

  it("hiçbir sağlayıcı başaramazsa anlaşılır hata", async () => {
    const f = vi.fn(async () => new Response("down", { status: 500 }));
    await expect(freeStructured(schema, "sys", "istem", { fetchImpl: f as unknown as typeof fetch })).rejects.toThrow(/Ücretsiz yapay zekâ üretimi başarısız/);
  });
});
