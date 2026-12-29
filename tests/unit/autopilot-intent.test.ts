import { describe, expect, it } from "vitest";
import { intentProblem } from "@/lib/autopilot/qc";
import { autoApplyBlocker } from "@/lib/proposals/policy";

describe("arama niyeti koruması", () => {
  it("blog yazısına ticari sorgu, hizmet sayfasına bilgi sorgusu title olamaz", () => {
    expect(intentProblem("/blog/seo-uyumlu-web-tasarim-nedir", "seo uyumlu web tasarım hizmeti")).toMatch(/Niyet uyumsuz/);
    expect(intentProblem("/blog/web-sitesi-yaptirirken-nelere-dikkat-edilmeli", "kişisel web sitesi fiyatları")).toMatch(/Niyet uyumsuz/);
    expect(intentProblem("/seo-hizmeti", "seo nedir")).toMatch(/Niyet uyumsuz/);
    expect(intentProblem("/blog/seo-uyumlu-web-tasarim-nedir", "seo uyumlu web tasarım nedir")).toBeNull();
    expect(intentProblem("/kurumsal-web-tasarim", "kurumsal web sitesi hizmeti")).toBeNull();
  });

  it("niyet uyumsuz title 48 saatte kendiliğinden uygulanmaz", () => {
    const changes = { pages: [{ pageId: "p1", path: "/blog/seo-uyumlu-web-tasarim-nedir", changes: [{ field: "seoTitle", before: "Eski", after: "Seo uyumlu web tasarım hizmeti | Web Tasarım Ajansı" }] }] };
    expect(autoApplyBlocker({ type: "TITLE", riskLevel: "LOW", proposedChanges: changes, query: "seo uyumlu web tasarım hizmeti" })).toMatch(/Niyet uyumsuz/);
    const ok = { pages: [{ pageId: "p2", path: "/blog/seo-uyumlu-web-tasarim-nedir", changes: [{ field: "seoTitle", before: "Eski", after: "SEO Uyumlu Web Tasarım Nedir? 12 Maddelik Kontrol Listesi" }] }] };
    expect(autoApplyBlocker({ type: "TITLE", riskLevel: "LOW", proposedChanges: ok, query: "seo uyumlu web tasarım nedir" })).toMatch(/insan onayı/);
  });

  it("başlık ve ana kelime hiç kendiliğinden uygulanmaz; açıklama uygulanabilir", () => {
    const ch = (field: string) => ({ pages: [{ pageId: "p", path: "/seo-hizmeti", changes: [{ field, before: "Eski", after: "Yeni" }] }] });
    expect(autoApplyBlocker({ type: "TITLE", riskLevel: "LOW", proposedChanges: ch("seoTitle") })).toMatch(/insan onayı/);
    expect(autoApplyBlocker({ type: "KEYWORD", riskLevel: "LOW", proposedChanges: ch("primaryKeyword") })).toMatch(/insan onayı/);
    expect(autoApplyBlocker({ type: "META", riskLevel: "LOW", proposedChanges: ch("metaDescription") })).toBeNull();
  });
});
