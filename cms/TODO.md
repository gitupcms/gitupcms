# Yapılmayanlar ve riskler

Son çalışmalarda bilerek atlanan, test edilmeyen ya da risk taşıyan işler. Bir madde yapıldıkça buradan silinsin.

## Comments (yorumlar)

- [ ] Hiç yapılmadı. Kullanıcı kararıyla ertelendi.
- [ ] Yorumların nerede tutulacağına karar verilmeli:
  - **Gitupcms SQLite:** Site herkese açık bir API'ye yorum gönderir; yorum CMS'te onaylanır, spam ya da çöp olarak işaretlenir.
  - **Repo:** Onaylanan yorum `src/content/comments/...` dosyası olarak commit edilir.

## Redirects

- [ ] **404 hata kaydı yok.** Statik bir Astro sitesi hangi adreslerin 404 verdiğini CMS'e bildiremez. Bunun için sitede bir middleware/SSR endpoint gerekir.
- [ ] **410 ve 451 yok.** Astro'nun `redirects` ayarı bu kodları desteklemiyor; bunlar için middleware gerekir.
- [ ] **Gruplama ve not alanı yok.** Kurallara grup ("import", "blog" gibi) ya da açıklama notu eklenemiyor.
- [ ] **Statik sitede gerçek 301 gönderilmiyor.** Astro bunun yerine meta refresh ve canonical içeren bir HTML sayfası üretiyor. Gerçek durum kodu için SSR adapter ya da Netlify/Vercel gibi bir host gerekir.
- [ ] **Kod içindeki redirects düzenlenemiyor.** `redirects` başka bir dosyadan import edilen bir değişkense düzenlenemez; ekran yalnızca uyarı gösterir.
- [ ] **Kaynak adres var olan bir sayfayla çakışabilir.** Bu durum kontrol edilmiyor.
- [ ] **Doğrudan commit atılıyor.** Redirects ve "Create a 404 page" Reviews modunda bile pull request açmıyor; yalnızca adminler kullanabildiği için şimdilik böyle.

## Menus

- [ ] **Çeviri seçeneği yok.** Bir dilde menüyü değiştirince diğer dillere çeviren seçenek bu ekranda yok; AI Editor'deki seçenek buraya bağlanmadı.
- [ ] **"Add menu items" paneli sınırlı:**
  - Koleksiyonun sayfası, kaynağında koleksiyon adı tırnak içinde geçen `[slug]` / `[...slug]` route'u olarak bulunuyor. Adı başka yoldan gelen route'lar kaçar.
  - Sayfa etiketleri dosya adından üretiliyor (`about` → "About"); dile göre çevrilmiyor.
  - Categories/tags, "Language Switcher" ve "Select all" yok.
  - Bir koleksiyonda o dilde giriş yoksa tüm dillerin girişleri gösteriliyor.
- [ ] **Yeni dil dosyası eklenemiyor.** Konum (sidebar vb.) eklenip silinebiliyor ama yeni `menus/<dil>.json` dosyası oluşturulamıyor.
- [ ] **Menü tüm dillere eklenmiyor.** "Create menu" menüyü yalnızca açık dil dosyasına kaydeder; diğer dillerde listede görünür ama link eklenip kaydedilene kadar o dilde tema varsayılan dilin menüsünü gösterir.
- [ ] **Temada konumu göstermek elle.** Yeni konum (`menu-locations.json`) kaydedilince temaya `menu(locale, 'sidebar')` çağrısı elle eklenmeli; CMS temanın hangi konumları gerçekten gösterdiğini bilmiyor.
- [ ] **`menuLocations` okumayan temalarda konumlar kopyalanır.** Konumlar her zaman git'te: `src/content/menu-locations.json` (starter ile aynı biçim; tema bu koleksiyonu eklerse doğrudan okur). Tema okumuyorsa (ör. test5) kayıtta seçilen menü temanın anahtarına (`header`, `footer`) tüm dillerde aynı commit'te kopyalanır. Biri `header`'ı GitHub'da elle düzenlerse bir sonraki kayıt üzerine yazar. Seçilen menü bir dilde yoksa o dilin `header`'ı olduğu gibi kalır (o dilde menü oluşturulana kadar). Kendi menüsünü gösteren konum başka menüye geçince eski içerik `header-menu` gibi yeni anahtara taşınır.
- [ ] **Auto add pages sınırlı.** Girdi yalnızca menünün bulunduğu dil dosyasına eklenir (ör. menü sadece `de.json`'daysa İngilizce yazı eklenmez). Yalnızca CMS'te oluşturulan, kendi sayfası olan koleksiyon girdileri eklenir (review modunda değil). Yeni `src/pages` dosyaları (AI editör vb.) eklenmez. Ayrı bir commit olarak yazılır.
- [ ] **Create menu: "All languages"** menüyü açık dil dosyasına oluşturur; menü adı sadece anahtarı üretir, saklanmaz.
- [ ] **Menü adı ayrı tutulmuyor.** Menünün adı anahtarından türetiliyor ("Footer links" → `footer-links`); yeniden adlandırma yok.
- [ ] **Öğe açıklaması yok; sürükle-bırak yalnızca fareyle.** Klavye ve dokunmatikte sıralama yukarı/aşağı düğmeleriyle yapılıyor.
- [ ] **Alt menüler tek seviye.** Starter'da `type: "services"` öğesinin alt bağlantıları gösterilmiyor; tema bu öğe için hizmetler açılır menüsünü kullanıyor.
- [ ] **Eski sitelerde menü verisi yok.** Menus her Astro sitesinde kenar çubuğunda görünüyor, ama test4 gibi eski starter'dan oluşturulmuş sitelerde `menus` koleksiyonu olmadığı için ekran yalnızca açıklama gösteriyor. "Menü oluştur" (koleksiyon + dosya ekleme) düğmesi yok.

## Pages

- .astro sayfaların içeriği yalnızca AI Editor'da düzenleniyor.
- Menü panelindeki Pages listesi Markdown sayfalarda frontmatter `title` yerine dosya adını gösteriyor ("Hello").
- Sayfa ayarları dil başına: `[...locale]` / `[lang]` sayfalarında metinler `translations.<dil>` altında; görseller, anahtarlar, şema ve kod tüm dillerde ortak. Dil listesi astro.config `i18n`'den okunuyor; i18n'siz `[lang]` sitelerinde dil seçici çıkmıyor. JSON-LD şeması dil başına değil.
- Dile göre farklı URL (astro-i18n-starter'daki `about` → `/sl/o-projektu`) yok; Astro çekirdeğinde de yok, her dil aynı yolu kullanıyor.
- Sitemap'te `xhtml:link` dil alternatifleri yok (`@astrojs/sitemap` `i18n` seçeneği); hreflang sayfa içinde var.
- Taslak / "Publish at": statik site sayfayı yine üretir; yalnızca noindex + sitemap dışı. Şifreli sayfa yok.
- İçe aktarılan sitelerde kurulum PR'ı paket eklemiyor (lockfile bozulmaz) ve layout'un SEO etiketlerine dokunmuyor: `gitupcmsSeo()` (middleware) PageSeo'nun `gitupcms-seo` işaretleri arasında yazdığı her etiket türü için layout'unkileri siliyor (og:image galerisi CMS görsel yoksa kalır). Sitemap: `sitemap(x)` → `sitemap(withGitupcmsFilter(x))`. "Publish at": `.github/workflows/gitupcms-publish.yml` (15 dk) `GITUPCMS_DEPLOY_HOOK` secret'ı varsa hook'u çağırır, yoksa push'la tetiklenen deploy workflow'larını dispatch eder ve boş commit atar; korumalı main + hook yoksa hata verir. Hook secret'ını CMS'ten ayarlama yok (GitHub'da elle).
- Kurulum PR'ı gerçek repoda denenmedi (yalnızca yerel kopyada derleme). Ayar kaydı (dil başına dahil) test5'te test dalında denendi.
- Liste ekranındaki çeviri / tablo / filtre ikonları ve ⋮ menüsü yok.

## AI Editor: diğer dillere çeviri

- [ ] **Uzun bekleme.** 25 dilde her kayıt 24 AI çağrısı yapıyor ve 1–3 dakika sürebiliyor. Bu sürede ilerleme göstergesi yok.
- [ ] **Elle yapılmış çeviriler ezilebilir.** Bir dilde elle düzeltilmiş çeviri varsa üzerine yazılır.
- [ ] **Farklı adlı dosyalar bulunamıyor.** Diller arasında dosya adı farklıysa (örneğin `tr/merhaba.md`) karşılık bulunamaz ve o dil çevrilmez.
- [ ] **`.astro` metinleri çevrilmiyor.** `.astro` dosyasına doğrudan yazılmış metinler dil dosyasında olmadığı için kapsanmıyor.
- [ ] **Tarayıcıda denenmedi.** Çeviri onay kutusu tarayıcıda uçtan uca test edilmedi; çeviri mantığı yalnızca gerçek AI ile ve commit atılmadan denendi.

## Çok dilli starter (astro-tailwind-business-starter)

- [ ] **Çeviriler kontrol edilmedi.** Çevirileri ana dili konuşan biri kontrol etmedi; özellikle th, hi ve vi metinlerinde ifade hataları olabilir.
- [ ] **RTL eksikleri:**
  - Hero görsellerinin konumu ve WhatsApp balonunun kenar boşluğu sağdan sola dillerde aynalanmıyor.
  - Topbar'daki dil seçicinin açılır menüsü koyu zemine göre stillenmedi.
- [ ] **Kullanılmayan dosya olabilir.** `src/ui/button` kullanılmıyor olabilir.
- [ ] **Güncellenmeyen dosyalar.** `.gitupcms/sites.jsonc` ve README güncellenmedi.
- [ ] **Kit kopyalama tam denenmedi.** `localizeTemplate` içindeki kit kopyalama adımı yalnızca tek dosyada paketlenmiş haliyle denendi. Uygulama içinden gerçek bir site oluşturma akışı uçtan uca test edilmedi.

## Admin arayüzü (Bejamas UI)

- [ ] **React adaları Bejamas UI ile tam uyumlu değil.** Bejamas bileşenleri Astro bileşeni; React adalarında yalnızca Select'in React sürümü var (`ui/select/react.tsx`).
  - Butonlar ve inputlar Bejamas token sınıflarını kullanan `island.ts` yardımcılarıyla çiziliyor.
  - Onay kutuları, projedeki diğer formlar gibi düz `<input type="checkbox">`.
- [ ] **Bejamas'a taşınacak diğer ekranlar:** Checkbox, Switch ve Tabs için React sürümü yazılırsa şu ekranlar da taşınmalı:
  - EntryForm, ConfigureSite ve VisualEditor'deki onay kutuları;
  - MarkdownField ve EntryForm'daki sekmeler.

## Güvenlik ve ortam

- [ ] **GitHub OAuth secret'ı değiştirilmeli.** Secret yenilenmeli (rotate edilmeli).
- [ ] **claude-mem notları eksik.** Beş saatlik kullanım kotası dolduğu için bu oturumdaki çalışmanın notları claude-mem'e kaydedilmedi.
