import Script from "next/script";

// MCHT_OLCUM 1.0 — GA4 yalnız ziyaretçi çerez bandında "Kabul et" derse yüklenir (KVKK; ağdaki diğer sitelerle aynı davranış).
// Onaydan sonra telefon/WhatsApp/e-posta tıklaması ve form gönderimi "generate_lead" olayı olarak gider.
// GTM kimliği girilmişse eski davranış korunur (GTM içindeki onay ayarları GTM'den yönetilir).
const GIZLILIK = "/kvkk-aydinlatma-metni#cerezler";

// Kutu bilerek küçük: telefonda alttaki Ara/WhatsApp/Teklif çubuğunun (61px) üstünde tek satır durur, düğmeleri kapatmaz.
// "Çerez tercihleri" düğmesi de telefonda o çubuğun altında kalmasın diye alttan boşluk alır (onay geri alınabilmeli).
const CSS = `#mcht-riza{position:fixed;left:16px;bottom:16px;z-index:60;display:flex;align-items:center;gap:8px;max-width:calc(100vw - 32px);background:#fff;color:#1a1a1a;border:1px solid #d9d9de;border-radius:10px;box-shadow:0 2px 12px rgba(0,0,0,.14);padding:6px 6px 6px 12px;font:13px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
#mcht-riza[hidden]{display:none}#mcht-riza p{margin:0;flex:1 1 auto}#mcht-riza a{color:inherit;text-decoration:underline}
#mcht-riza button{flex:none;min-height:32px;padding:0 10px;border-radius:7px;font:600 12.5px/1 inherit;font-family:inherit;white-space:nowrap;cursor:pointer;border:1px solid #1a1a1a}
#mcht-riza .mr-k{background:#1a1a1a;color:#fff}#mcht-riza .mr-r{background:#fff;color:#1a1a1a}
#mcht-riza button:focus-visible{outline:3px solid #2563eb;outline-offset:2px}
@media (max-width:767px){#mcht-riza{left:8px;right:8px;bottom:67px;max-width:none;gap:6px;padding:4px 4px 4px 10px;font-size:12px}}
.mcht-riza-p{text-align:center;margin:8px 0;font-size:13px}@media (max-width:767px){.mcht-riza-p{margin-bottom:76px}}
.mcht-riza-ac{background:none;border:0;padding:0;color:inherit;text-decoration:underline;cursor:pointer;font:inherit}`;

function olcumJs(gaId: string) {
  return `(function(){
var ID=${JSON.stringify(gaId)},K="mcht_riza",G=180*864e5,yuk=false;
function oku(){try{var v=localStorage.getItem(K);if(!v)return null;var o=JSON.parse(v);if(Date.now()-o.t>G)return null;return o.r;}catch(e){var m=document.cookie.match(/(?:^|; )mcht_riza=([01])/);return m?m[1]:null;}}
function yaz(r){try{localStorage.setItem(K,JSON.stringify({r:r,t:Date.now()}));}catch(e){document.cookie="mcht_riza="+r+";path=/;max-age=15552000;SameSite=Lax";}}
function ga(){if(yuk)return;yuk=true;window.dataLayer=window.dataLayer||[];window.gtag=window.gtag||function(){dataLayer.push(arguments);};
gtag("consent","default",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
gtag("js",new Date());gtag("config",ID,{anonymize_ip:true});
var s=document.createElement("script");s.async=true;s.src="https://www.googletagmanager.com/gtag/js?id="+encodeURIComponent(ID);document.head.appendChild(s);}
function aday(yol,etiket){if(!yuk||!window.gtag)return;gtag("event","generate_lead",{lead_method:yol,link_text:(etiket||"").slice(0,80),page_location:location.href});}
document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href")||"";
if(/^tel:/i.test(h))aday("telefon",h);else if(/wa\\.me|whatsapp\\.com|^whatsapp:/i.test(h))aday("whatsapp",h);else if(/^mailto:/i.test(h))aday("eposta",h);},true);
document.addEventListener("submit",function(e){var f=e.target;if(!f||f.matches("[role=search],.search-form"))return;if(f.querySelector("input[type=search],input[name=s],input[name=q]")&&!f.querySelector("textarea,input[type=email],input[type=tel]"))return;aday("form",f.getAttribute("id")||f.getAttribute("name")||f.getAttribute("aria-label")||"");},true);
var bant=document.getElementById("mcht-riza");
function goster(odak){if(bant){bant.hidden=false;var b=odak&&bant.querySelector(".mr-k");if(b)b.focus({preventScroll:true});}}
if(bant)bant.addEventListener("click",function(e){var b=e.target.closest("[data-riza]");if(!b)return;var r=b.getAttribute("data-riza");yaz(r);bant.hidden=true;if(r==="1")ga();});
document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest(".mcht-riza-ac")){e.preventDefault();goster(true);}});
var r=oku();if(r==="1")ga();else if(r===null)goster();
})();`;
}

export function Analytics({ gaId, gtmId }: { gaId: string; gtmId: string }) {
  if (gtmId) {
    return (
      <Script id="gtm" strategy="lazyOnload">
        {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`}
      </Script>
    );
  }
  if (!/^G-[A-Z0-9]{6,14}$/.test(gaId)) return null;
  return (
    <>
      <style id="mcht-olcum-css" dangerouslySetInnerHTML={{ __html: CSS }} />
      <div id="mcht-riza" role="dialog" aria-live="polite" aria-label="Çerez tercihi" hidden>
        <p>
          Ziyaretleri ölçmek için çerez kullanalım mı? <a href={GIZLILIK}>Ayrıntı</a>
        </p>
        <button type="button" className="mr-r" data-riza="0">Reddet</button>
        <button type="button" className="mr-k" data-riza="1">Kabul et</button>
      </div>
      <p className="mcht-riza-p">
        <button type="button" className="mcht-riza-ac">Çerez tercihleri</button>
      </p>
      <script id="mcht-olcum-js" dangerouslySetInnerHTML={{ __html: olcumJs(gaId) }} />
    </>
  );
}
