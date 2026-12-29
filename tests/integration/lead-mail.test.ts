import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { leadMail, notifyLead } from "@/lib/email/lead";

const lead = {
  id: "t1", name: "Deneme <b>Kişi</b>\r\nİkinci satır", company: null, phone: "0500 000 00 00", email: null,
  city: "Sakarya", service: "Web Tasarım", message: "Merhaba\n<script>alert(1)</script>", sourcePath: "/teklif-al",
};

afterAll(async () => {
  await db.emailLog.deleteMany({ where: { kind: "lead", subject: { contains: "Deneme" } } });
});

describe("teklif talebi bildirimi", () => {
  it("ziyaretçi metni kaçışlı, konu tek satır, panel bağlantısı var", () => {
    const m = leadMail(lead);
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.text).toContain("0500 000 00 00");
    expect(m.text).toContain("/yonetim/leadler?id=t1");
    expect(m.text).not.toContain("Firma:");
  });

  it("gönderim kaydı tutulur, kişisel veri içeren gövde saklanmaz", async () => {
    const r = await notifyLead(lead);
    expect(r).not.toBeNull();
    const row = await db.emailLog.findUniqueOrThrow({ where: { id: r!.id } });
    expect(row.kind).toBe("lead");
    expect(row.text).toBe("");
    expect(row.html).toBe("");
  });
});
