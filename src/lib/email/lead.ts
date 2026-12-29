import "server-only";
// Teklif formu dolunca işletmeye bildirim. Talep zaten veritabanındadır; bildirim gönderilemezse
// form yanıtı etkilenmez, hata EmailLog'da görünür. Ziyaretçi verisi HTML'e kaçışlı yazılır ve
// EmailLog'a gövde olarak ikinci kez kaydedilmez.

import { absoluteUrl } from "../env";
import { escapeHtml } from "../text/markdown";
import { sendMail, type SendResult } from "./send";

export type LeadMail = {
  id: string; name: string; company: string | null; phone: string; email: string | null;
  city: string | null; service: string | null; message: string | null; sourcePath: string | null;
};

export function leadMail(l: LeadMail): { subject: string; html: string; text: string } {
  const all: [string, string | null][] = [
    ["Ad", l.name], ["Firma", l.company], ["Telefon", l.phone], ["E-posta", l.email],
    ["Şehir", l.city], ["Hizmet", l.service], ["Mesaj", l.message], ["Geldiği sayfa", l.sourcePath],
  ];
  const rows = all.filter((r): r is [string, string] => Boolean(r[1]));
  const link = absoluteUrl(`/yonetim/leadler?id=${encodeURIComponent(l.id)}`);
  const text = `${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nTalebi panelde aç: ${link}\n`;
  const cells = rows
    .map(([k, v]) => `<tr><td style="vertical-align:top;color:#6b7080">${escapeHtml(k)}</td><td>${escapeHtml(v).replace(/\n/g, "<br>")}</td></tr>`)
    .join("");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#14161a"><h2 style="margin:0 0 12px">Yeni teklif talebi</h2><table cellpadding="6" style="border-collapse:collapse">${cells}</table><p><a href="${escapeHtml(link)}">Talebi panelde aç</a></p></div>`;
  // Konu tek satır olmalı (başlık enjeksiyonu)
  const subject = `Yeni teklif talebi: ${l.name}${l.service ? ` (${l.service})` : ""}`.replace(/[\r\n]+/g, " ").slice(0, 150);
  return { subject, html, text };
}

export async function notifyLead(l: LeadMail): Promise<SendResult | null> {
  try {
    const m = leadMail(l);
    return await sendMail("lead", m.subject, m.html, m.text, undefined, { logBody: false });
  } catch (e) {
    console.error("[lead] bildirim gönderilemedi:", e instanceof Error ? e.message : e);
    return null;
  }
}
