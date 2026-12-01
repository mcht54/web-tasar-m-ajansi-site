import "server-only";
// Yapay zekâ anahtarları: yönetim panelinden girilir, AES-256-GCM ile şifreli
// saklanır (sır tablosu), hiçbir ekranda düz metin gösterilmez. Ortam değişkenleri
// (ANTHROPIC_API_KEY, GEMINI_API_KEY, GROQ_API_KEY) varsa geriye uyumluluk için kabul edilir.
// Senkron erişim için süreç içi önbellek: her AI kullanımından önce loadAiKey().
//
// Sağlayıcı önceliği: Anthropic anahtarı varsa Claude (ücretli); yoksa ücretsiz katmanlar
// (Gemini → Groq). Ücretsiz katmanlar ücret çıkarmaz; kota dolarsa üretim o tur atlanır.

import { getSecret } from "../settings";

export const ANTHROPIC_SECRET = "anthropic.apiKey";
export const GEMINI_SECRET = "gemini.apiKey";
export const GROQ_SECRET = "groq.apiKey";
const TTL_MS = 60_000;
type Keys = { anthropic: string | null; gemini: string | null; groq: string | null };
const cache: { keys: Keys; at: number } = { keys: { anthropic: null, gemini: null, groq: null }, at: 0 };

function withEnv(k: Keys): Keys {
  return {
    anthropic: k.anthropic ?? process.env.ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_AUTH_TOKEN ?? null,
    gemini: k.gemini ?? process.env.GEMINI_API_KEY ?? null,
    groq: k.groq ?? process.env.GROQ_API_KEY ?? null,
  };
}

export async function loadAiKey(force = false): Promise<string | null> {
  if (force || Date.now() - cache.at >= TTL_MS) {
    const [anthropic, gemini, groq] = await Promise.all(
      [ANTHROPIC_SECRET, GEMINI_SECRET, GROQ_SECRET].map((n) => getSecret(n).catch(() => null)),
    );
    cache.keys = { anthropic: anthropic || null, gemini: gemini || null, groq: groq || null };
    cache.at = Date.now();
  }
  return withEnv(cache.keys).anthropic;
}

/** Önbellekteki Anthropic anahtarı (loadAiKey sonrası). */
export function cachedAiKey(): string | null {
  return withEnv(cache.keys).anthropic;
}

/** Önbellekteki ücretsiz sağlayıcı anahtarları (loadAiKey sonrası). */
export function cachedFreeKeys(): { gemini: string | null; groq: string | null } {
  const k = withEnv(cache.keys);
  return { gemini: k.gemini, groq: k.groq };
}

/** Panel kaydından sonra süreç içi önbelleği hemen tazelemek için. */
export function resetAiKeyCache() {
  cache.at = 0;
}

export function maskKey(k: string | null): string | null {
  return k ? `${k.slice(0, 7)}…${k.slice(-4)}` : null;
}
