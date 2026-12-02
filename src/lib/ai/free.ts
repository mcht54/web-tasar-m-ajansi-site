import "server-only";
// Ücretsiz yapay zekâ sağlayıcıları (ücret çıkarmaz): Google Gemini (ücretsiz katman) → Groq.
// Claude ile aynı sözleşme: sistem talimatı + istem → Zod şemasıyla doğrulanmış nesne.
// Sıra AI_FREE_ORDER ile değiştirilebilir ("gemini,groq"). Bir sağlayıcı kota/hata verirse
// sıradakine geçilir; şemaya uymayan yanıt bir kez hatalarıyla birlikte düzelttirilir.

import { z } from "zod";
import { cachedFreeKeys } from "./key";

export type FreeProvider = "gemini" | "groq";
type CallOpts = { maxTokens: number; fetchImpl?: typeof fetch };

// Google modelleri sık emekliye ayırıyor (yeni hesaplara 404 "no longer available").
// (3.5-flash basit istekte ~50 sn düşünür → 90 sn zaman aşımı; hızlı lite modeller önde.) Sırayla denenir; çalışan model süreç içinde hatırlanır ve sonraki isteklerde önce o denenir.
const DEFAULT_GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.1-flash-lite", "gemini-flash-latest", "gemini-2.5-flash-lite"];
let workingGeminiModel: string | null = null;
export function geminiModels(): string[] {
  const env = process.env.GEMINI_MODELS || [process.env.GEMINI_MODEL, process.env.GEMINI_FALLBACK_MODEL].filter(Boolean).join(",");
  const list = (env ? env.split(",") : DEFAULT_GEMINI_MODELS).map((m) => m.trim()).filter(Boolean);
  return workingGeminiModel && list.includes(workingGeminiModel) ? [workingGeminiModel, ...list.filter((m) => m !== workingGeminiModel)] : list;
}
const GEMINI_MODEL = () => geminiModels()[0];
/** Testler için: hatırlanan modeli unut. */
export function resetGeminiModel() {
  workingGeminiModel = null;
}
const GROQ_MODEL = () => process.env.GROQ_MODEL || "llama-3.3-70b-versatile";
const TIMEOUT_MS = 90_000;

export function freeOrder(): FreeProvider[] {
  const raw = (process.env.AI_FREE_ORDER || "gemini,groq").split(",").map((s) => s.trim()).filter(Boolean);
  const keys = cachedFreeKeys();
  return raw.filter((p): p is FreeProvider => (p === "gemini" && !!keys.gemini) || (p === "groq" && !!keys.groq));
}

export function freeAvailable(): boolean {
  return freeOrder().length > 0;
}

/** Panelde/kayıtta gösterilecek etiket (ör. "gemini:gemini-2.5-flash"). */
export function freeLabel(): string {
  const first = freeOrder()[0];
  if (first === "gemini") return `gemini:${GEMINI_MODEL()}`;
  if (first === "groq") return `groq:${GROQ_MODEL()}`;
  return "kural";
}

/** Zod şemasını sağlayıcıların anladığı sade JSON Schema'ya çevirir. */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const js = z.toJSONSchema(schema, { target: "draft-7", unrepresentable: "any" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}

/** Model yanıtından JSON gövdesini çıkarır (kod bloğu, <think> blokları, ön/son metin toleranslı). */
export function extractJson(text: string): unknown {
  let t = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const start = t.search(/[[{]/);
  if (start > 0) t = t.slice(start);
  const end = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
  if (end >= 0) t = t.slice(0, end + 1);
  return JSON.parse(t);
}

class ProviderError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

async function post(url: string, body: unknown, headers: Record<string, string>, f: typeof fetch): Promise<unknown> {
  const res = await f(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const txt = await res.text();
  if (!res.ok) {
    const quota = res.status === 429 || res.status === 503;
    throw new ProviderError(`HTTP ${res.status}: ${txt.slice(0, 300)}`, quota || res.status >= 500);
  }
  return JSON.parse(txt);
}

async function gemini(model: string, system: string, prompt: string, schema: Record<string, unknown> | null, o: CallOpts): Promise<string> {
  const key = cachedFreeKeys().gemini;
  if (!key) throw new ProviderError("Gemini anahtarı yok", false);
  const generationConfig: Record<string, unknown> = { responseMimeType: "application/json", maxOutputTokens: o.maxTokens, temperature: 0.4 };
  if (schema) generationConfig.responseJsonSchema = schema;
  const data = (await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig },
    { "x-goog-api-key": key },
    o.fetchImpl ?? fetch,
  )) as { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[]; promptFeedback?: { blockReason?: string } };
  if (data.promptFeedback?.blockReason) throw new ProviderError(`Gemini isteği engelledi: ${data.promptFeedback.blockReason}`, false);
  const c = data.candidates?.[0];
  const text = (c?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  if (!text) throw new ProviderError(`Gemini boş yanıt (${c?.finishReason ?? "?"})`, true);
  if (c?.finishReason === "MAX_TOKENS") throw new ProviderError("Gemini yanıtı uzunluk sınırında kesildi", true);
  return text;
}

async function groq(system: string, prompt: string, o: CallOpts): Promise<string> {
  const key = cachedFreeKeys().groq;
  if (!key) throw new ProviderError("Groq anahtarı yok", false);
  const data = (await post(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      model: GROQ_MODEL(),
      messages: [{ role: "system", content: system }, { role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.4,
      max_tokens: Math.min(o.maxTokens, 8000),
    },
    { authorization: `Bearer ${key}` },
    o.fetchImpl ?? fetch,
  )) as { choices?: { finish_reason?: string; message?: { content?: string } }[] };
  const ch = data.choices?.[0];
  const text = ch?.message?.content ?? "";
  if (!text) throw new ProviderError("Groq boş yanıt", true);
  if (ch?.finish_reason === "length") throw new ProviderError("Groq yanıtı uzunluk sınırında kesildi", true);
  return text;
}

function schemaPrompt(prompt: string, schema: Record<string, unknown>): string {
  return `${prompt}\n\nYanıtı YALNIZCA aşağıdaki JSON şemasına uyan tek bir JSON nesnesi olarak ver; açıklama, kod bloğu veya başka metin ekleme. Tüm metin alanları doğal Türkçe olsun.\nJSON şeması:\n${JSON.stringify(schema)}`;
}

async function callProvider(p: FreeProvider, system: string, prompt: string, schema: Record<string, unknown>, o: CallOpts): Promise<{ text: string; label: string }> {
  const full = schemaPrompt(prompt, schema);
  if (p === "groq") return { text: await groq(system, full, o), label: `groq:${GROQ_MODEL()}` };
  let last: unknown = null;
  for (const model of geminiModels()) {
    try {
      let text: string;
      try {
        text = await gemini(model, system, full, schema, o);
      } catch (e) {
        // Şema reddi (400) → aynı modelde şemasız JSON modu
        if (e instanceof ProviderError && /HTTP 400/.test(e.message)) text = await gemini(model, system, full, null, o);
        else throw e;
      }
      workingGeminiModel = model;
      return { text, label: `gemini:${model}` };
    } catch (e) {
      last = e;
      // Model yok/emekli (404) veya kota/geçici hata → sıradaki model
      if (e instanceof ProviderError && (e.retryable || /HTTP 404/.test(e.message))) continue;
      throw e;
    }
  }
  throw last ?? new ProviderError("Gemini modeli bulunamadı", false);
}

/**
 * Ücretsiz sağlayıcılarla yapılandırılmış üretim. Her sağlayıcı için: üret → şemayla doğrula →
 * uymazsa hatalarıyla birlikte bir kez düzelttir. Hiçbiri başaramazsa son hata fırlatılır.
 */
export async function freeStructured<T extends z.ZodType>(schema: T, system: string, prompt: string, opts: { maxTokens?: number; fetchImpl?: typeof fetch } = {}): Promise<{ data: z.infer<T>; provider: string }> {
  const order = freeOrder();
  if (!order.length) throw new Error("Ücretsiz yapay zekâ anahtarı tanımlı değil (Ayarlar → Entegrasyonlar → Yapay zekâ: Gemini veya Groq)");
  const js = jsonSchemaFor(schema);
  const o: CallOpts = { maxTokens: opts.maxTokens ?? 8000, fetchImpl: opts.fetchImpl };
  const errors: string[] = [];
  for (const p of order) {
    try {
      let { text, label } = await callProvider(p, system, prompt, js, o);
      for (let attempt = 0; attempt < 2; attempt++) {
        let parsed: unknown;
        let problem: string;
        try {
          parsed = extractJson(text);
          const r = schema.safeParse(parsed);
          if (r.success) return { data: r.data, provider: label };
          problem = r.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "(kök)"}: ${i.message}`).join("; ");
        } catch (e) {
          problem = `Geçerli JSON değil (${e instanceof Error ? e.message : String(e)})`;
        }
        if (attempt === 1) throw new ProviderError(`Yanıt şemaya uymadı: ${problem}`, false);
        ({ text, label } = await callProvider(p, system, `${prompt}\n\nÖnceki yanıtın şu nedenle geçersizdi: ${problem}. Aynı içeriği şemaya TAM uyan JSON olarak yeniden ver.`, js, o));
      }
    } catch (e) {
      errors.push(`${p}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(`Ücretsiz yapay zekâ üretimi başarısız — ${errors.join(" | ")}`);
}

/** Bağlantı testi: küçük bir şemalı istekle anahtar/kota doğrulanır. */
export async function testFree(): Promise<{ ok: boolean; message: string }> {
  try {
    const r = await freeStructured(z.object({ ok: z.boolean(), selam: z.string() }), "Kısa yanıt ver.", 'ok=true ve selam="merhaba" olan nesneyi döndür.', { maxTokens: 300 });
    return { ok: r.data.ok === true, message: `Bağlantı başarılı: ${r.provider}` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}
