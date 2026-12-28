# Denenmedikler ve bilinmesi gerekenler

Her işin sonunda güncellenir. Biten madde silinir, tarih eski olan madde yeniden kontrol edilir.

## Denenmedi

- Studio (STUDIO.md, 2026-12-03): canlıda Chrome ile denendi: `/` sohbetle açılıyor, sol menüden aracc açılıyor, Yönetim sekmesi admin'i iframe'de açıyor, iframe içindeki menü linkleri iframe'de kalıyor, "yorumlar eklentisini aç" Eklentiler ekranını açtı, "TR üst menüye İletişim linki ekle" `menus/tr.json` için öneri getirdi (uygulanmadı). `/sites` ve `/clients/new` yönlendirmesi çalışıyor. Denenmedi: mobil görünüm, açık tema, iframe içinden çıkış yapmak (iframe'de kalıyor), müşteri planı olmayan kullanıcıda ana sayfa, davetle gelen editör/izleyici rolleri, sohbetten içerik değişikliğini Uygula ile commit etmek bu ekranda (eski AI Editor'la aynı kod). Sohbet dosya olmayan işleri (eklenti aç/kapa, davet, SEO taraması) kendisi yapmıyor, ekranı açıyor. AI'ın "Other files" listesi ilk 400 dosya; büyük sitede içerik dosyaları dışarıda kalabilir.
- Components panelinde üstüne gelince önizleme: canlıda CtaBanner ve Brand ile görüldü (yalnız o bileşen). Koyu tema, dar ekran ve sayfası `<main>` dışında blok barındıran siteler denenmedi. Önizleme sandbox'lı çerçevede çalıştığı için siteye ait yazı tipi dosyaları CORS yüzünden yüklenmiyor (yedek yazı tipi görünür). İlk önizleme birkaç saniye sürer (tarayıcı içi oluşturucu yüklenir), sonrakiler önbellekten.
- Layers'ta Kaldır (çöp kutusu): API'den ekle→kaldır gidiş dönüşü canlıda dosyayı bire bir geri getirdi, düğmeler canlıda göründü. Düğmeye tıklayıp Undo ile geri alma ve yeni değişiklik varken eski Undo'nun pasif görünmesi tarayıcıda elle denenmedi (yalnızca kod ve birim testi).
- Sohbetle site oluşturma: işletme türüyle arama sonuç ekranı ve boyut kartındaki İleri (link yolu denendi, arama yolu şehir kartına kadar).
- Google'ın verdiği hizmet listesinin kartta önceden işaretli gelmesi.
- Sohbet ekranı: koyu tema ve ana sayfadaki "Add clients" düğmesi.
- Blog yorumları: yorum yazmak (Google/GitHub ile giriş gerekiyor). Widget yalnızca açılıp yorum API'sinden 200 aldığı görüldü.
- 7 günlük deneme canlıda görülmedi; sunucuda `PLANS=1` olup olmadığı kontrol edilemedi.
- Dental ve startup şablonlarında yorum alanının yazı gövdesindeki görünüşü (yalnızca business starter canlıda görüldü).
- Canlı düzenleme güvenliği, tek commit, Tailwind çıktısı (2026-12-22): (1) Editörde eklenen görsel artık hemen commit atmaz: yalnız git blob'u yazılır, yazıyla aynı commit'te girer (bar "Yayınla", admin "Kaydet"), yani tek deploy. Media ekranından ve görsel alanından yükleme eskisi gibi kendi commit'ini atar. (2) Token artık `#gitupcms_edit=` ile gelir (sunucu loguna/Referer'a düşmez; eski yükleyicili siteler Redeploy'a kadar `?` ile alır), yükleyici yalnız kendi sitesinin token'ını kabul eder, çerçeve içinde çalışmaz. Token'la yalnız Markdown yazılır/okunur; kod dosyası, yeni `<script>`, MDX ifadesi, script'li SVG reddedilir (`src/lib/staged.ts`). (3) Eski önizleme köprüsü (`WuppycmsBridge`/`GitupcmsBridge`) kullanılmıyordu ve sayfayı çerçeveleyen herkese cevap veriyordu: şablonlardan silindi; mevcut sitelerde Redeploy ya da şablon güncellemesi siler ve `wuppy` adlarını `gitupcms` yapar (`src/lib/rebrand.ts`). (4) Tailwind 4 sitelerinde renk ve buton sınıf olarak yazılır (`text-yellow-600`), Markdown gövdesinin stilleri `Prose.astro`/`DetailPage.astro` sarmalayıcısında Tailwind sınıflarıdır. Canlıda denendi: glossworks Redeploy (35b2653, sayfada `wuppy` ve `postMessage` kalmadı, token `#` ile geldi, token'la kod okuma/yazma ve `<script>` 403), barda görsel ekleyip yayın isteği (istek durduruldu), deneme-servis'te AI Editor API'si ve admin Kaydet ile görsel + yazı tek commit (ikisi de geri alındı). glossworks'e Tailwind sarmalayıcı şablon güncellemesi PR #1 ile geldi (kullanıcı birleştirdi, 232e606, Cloudflare derlemesi başarılı).
- Editor.js + canlı site düzenleme barı (2026-12-21): admin'deki Editor.js alanı tarayıcıda açılmadı (yalnız astro check + dönüşüm testleri). Bar, sahte token ve sahte API ile yerel bir test sayfasında Playwright'la denendi: bar çıkıyor, "57m remaining" görünüyor, Edit açılınca gövde Editor.js oluyor, başlık yerinde düzenleniyor, link tıklayınca sayfa değişmiyor, Publish (2) doğru `files` + `edits` gövdesini Bearer ile yolluyor, publish'ten sonra gövde yeniden okunuyor. Denenmedi: gerçek app.gitupcms.com'dan "View site" → token → canlı site (glossworks) akışı, gerçek imzalı token'la CORS preflight + publish commit'i (yalnız birim testi; dev sunucusunda geçersiz token 401 ve cross-site 403 görüldü), süre dolunca barın kapanması, 401'de kapanma, mobil görünüm, Wuppycms köprülü şablonlar (dental/repair) canlıda, `connectGit`'in mevcut sitenin layout'una `GitupcmsEdit` ekleyen commit'i.
- Gövde bulma (`locate`, 2026-12-21): sahte API'li yerel test sayfasında (`data-gitupcms-body` yok, gövde `<div class="rich-text">`, `Başakşehir’de` akıllı tırnaklı) Playwright'la denendi: gövde Editor.js oldu, dışarıdaki başlık/CTA metinleri inline kaldı, Enter + `/` → Heading `## Y`, Checklist `- [x] Z` olarak kaydedildi, Publish doğru dosya/sha'yı yolladı, Edit kapanınca sayfa temiz döndü, locate boş dönünce inline'a düştü. Denenmedi: gerçek glossworks'te `locate`'in sunucu tarafı (gerçek repo, `locateText` ile 6 metin araması ve süresi), kalın/linkli paragraflar (sunucu düz metinle arar, yalnız düz paragraflar eşleşir; en az 2 tane gerekir), aynı metni paylaşan TR/EN yazı çiftleri.
- Gövde bulma (`locate`) canlıda (2026-12-21): glossworks'te Redeploy yükleyiciyi ekledi (67d2da0), app.gitupcms.com "View site" → token → bar çıktı; Düzenle ile `/blog/bir-cati-ne-kadar-dayanir-degistirilmesi/` gövdesi Editor.js oldu (12 blok, `locate` doğru dosyayı `src/content/posts/tr/how-long-does-a-roof-last.md` buldu), Enter yeni blok açtı, `/` menüyü (Heading, listeler, Checklist, Quote, Code) açtı, yorumlar bölümü ve JSON-LD yerinde kaldı. Düzeltilen: gövde sarmalayıcısındaki JSON-LD `<script>`leri uzunluk kontrolünü bozuyordu (artık `innerText`), Editor.js artık kabın içini silmeden gövde bloklarının yanına açılıyor. Yeni "Vazgeç" düğmesi yayımlanmamış değişiklikleri siler (canlıda denendi). Denenmedi: bardan gerçek Publish commit'i (glossworks'e commit atar), kalın/linkli paragraflar, aynı metni paylaşan TR/EN çiftleri.
- `/` menüsü metnin solunda açılıyor (2026-12-21, canlı glossworks'te 1920, 800 ve 390 px ile admin'de koyu temada denendi): `+` ve sürükleme düğmeleri metnin soluna alındı, solda 58 px yer yoksa gövde içeri kayar. `/` → Heading seçince `/` silinip H2 oluyor. Telefonda menü açıkken bar gizleniyor. Sunucu yeniden başlayınca açık barların çalışmaması düzeltildi (preflight artık bellekteki listeye bakmıyor; POST yine origin'e bağlı imzalı token ister), canlıda yeniden başlatma sonrası denendi.
- Editörde metin rengi, görsel, tablo, buton (2026-12-22): Markdown'a şöyle yazılır: renk `<span style="color: …;">`, görsel `![açıklama](url)`, tablo GFM (başlıksızsa boş başlık satırı), buton `<a class="gitupcms-button" style="…">` (kendi stiliyle, `--primary` renginde). Canlıda denendi: glossworks'te barla tablo, buton, renk ver/kaldır/özel renk (yayınlanmadı); deneme-servis admin'inde görsel yükleme (commit + `raw` önizleme, sonra Media API ile silindi). `editorjs-button` (paket eval() ile çalışıyor, sitede CSP engeller; hata metinleri Japonca) ve `editorjs-text-color-plugin` (Editor.js 2.31'de hata atıyor, araç çubuğuna sığmıyor) yerine kendi küçük araçlarımız var. Hizalı tablolar, `"title"`'lı ve satır içi görseller hâlâ Source'ta açılır. Görsel yüklemesi hemen commit atar (Media gibi), 5 MB sınırı var. Tablo kenarlıkları siteye `GitupcmsEdit.astro` ile gelir: mevcut siteler bir sonraki Redeploy'da alır.
- Canlı bar kendini yeniler (2026-12-22): token 1 saatlik; süresi dolunca bar, CMS'te oturum açıksa `/view?renew=…&path=…` üzerinden yeni token alıp aynı sayfaya döner (sekme başına bir kez ya da sayfa yenilenince); oturum yoksa `?gitupcms_edit=none` ile sessizce geri döner. Barın "Yenile" düğmesi de yeni saat başlatır. Canlıda denendi: saat ileri alınıp bar yeniden yüklendi → yeni token; Yenile → yeni token; çerezsiz istek → siteye geri; bozuk token → sign-in. Yükleyicinin eski hâli süresi dolan token'ı siler: mevcut siteler bir kez Redeploy etmeli. Bu tarayıcıda siteye hiç "View site" ile girilmediyse bar çıkmaz (site, CMS oturumunu göremez).
- glossworks Redeploy (2026-12-22, 96152ea): yeni yükleyici canlıda; süresi dolmuş token'la açılan sayfa kendiliğinden yenilendi. Bardan gerçek Publish de çalıştı (kullanıcı bastı, 2a04f32). Bu commit'te görülen iki kusur düzeltildi: gövdenin başındaki boş satır siliniyordu, listenin sonunda boş `-` kalıyordu.
- Mevcut `ortodonti-klinigi-dr-ibrahim-burak-aydin` sitesinde örnek e-posta (`hello@example.com`) hâlâ duruyor; e-posta düzeltmesi yalnızca yeni sitelerde.

## Bilinmesi gerekenler

- Mevcut siteler yükleyiciyi (`src/components/GitupcmsEdit.astro` + layout'a ekleme) bir sonraki **deploy**'da `connectGit` commit'iyle alır. Blog gövdesindeki `data-gitupcms-body` işareti yalnız şablonlarda; işaret yoksa bar gövdeyi kendisi bulur: `main` içindeki en uzun 6 paragrafı edit API'nin `locate` action'ına yollar, sunucu bunları içeren tek `.md/.mdx` dosyasını seçer (eşitlikte sayfanın rota dosyası/girdisi), istemci de eşleşen paragrafların en küçük ortak atasını (örn. `.rich-text`) gövde sayar. Ata `main/body` ise, `h1` içeriyorsa, blokların yarısından azı eşleştiyse ya da ata gövdenin 1,6 katından uzunsa Editor.js açılmaz, metinler tek tek düzenlenir. Astro'nun akıllı tırnakları (`’`, `“`, `…`) karşılaştırmadan önce düz tırnağa çevrilir.
- Preflight için token'ın origin'i sunucu belleğinde tutuluyor (`edittoken.ts`, shortcut yorumu): CMS yeniden başlarsa açık barlarda Publish preflight'ta düşer; admin'den yeniden "View site" gerekir. Birden çok CMS kopyası çalışırsa DB'ye taşınmalı.
- Token canlı sitenin localStorage'ında 1 saat durur (sitenin kendi script'leri okuyabilir); yalnız o repo/branch için `read` ve `publish` yapabilir.
- Astro dev sunucusu (Vite) OPTIONS'a kendisi 204 dönüyor; üretimdeki node adaptöründe preflight'ı bizim middleware cevaplar.
- "Enter ile blok menüsü": Editor.js'te Enter yeni boş blok açar ve yanında "+" çıkar; menü `/` ile açılır (Heading, listeler, Checklist, Quote, Code; `Tab` stock Editor.js'te boş blokta menü açmıyor). Enter'da menüyü kendiliğinden açmak yazmayı bozuyor (yazılan harf menü aramasına gidiyor), o yüzden yapılmadı.
- Editor.js ham HTML, MDX, `---` içeren gövdeleri göstermez: admin'de Editor sekmesi kapalı olur (Source açılır), canlı sitede bar "admin panelini kullanın" der. Checklist (`- [ ]`/`- [x]`) artık Editor.js'te açılıp aynı yazılıyor; karışık (işaretli + düz madde) ya da numaralı görev listeleri açılmaz. Şablonlardaki 523 yazının 523'ü Editor.js'te açılıyor, 521'i bayt bayt aynı dönüyor (2'si `** metin **` gibi bozuk kalın içeriyor, kaçışlanır).
- Bar sitenin içine shadow DOM'la giriyor; Bejamas bileşeni değil (müşteri sitesinin CSS'iyle çakışmasın diye düz eleman). edit-bar.js ~400 kB, yalnız token'ı olan editöre yüklenir.
- AI Editör'de aynı dosyaya sonradan yapılan değişiklik varsa eski değişikliğin Undo'su pasif olur (önce yenisini geri al); dosya değişmişken geri almak sonraki işi ezerdi. Bileşeni sonradan kaldırmak için Layers'taki Kaldır kullanılır.
- GitHub CI'ın otomatik tetikleri kapalı (2026-11-25): push, PR ve günlük zamanlama yok, yalnızca elle başlar. Günlük sentetik izleme de durdu; yerel kancalar (commit/push) sürüyor. GitHub'da dal korumasında zorunlu `verify`/`build` kontrolü açma. Elle koşu denenmedi (yalnızca YAML'ın geçerli olduğu ve tek tetiğin `workflow_dispatch` olduğu görüldü).
- Mevcut siteler (yorum eklentisi öncesi) yorumsuz kalır; Comments → Install'dan elle eklenir.
- Aynı isimli repo varsa sitenin oluşturulması "repository already exists" ile durur; sohbet yeni isim sormuyor.
- Seçilen hizmet sayısı şablondaki hizmet sayfasından fazlaysa sayfa kopyalanır (en fazla 12); hangi sayfaya hangi hizmetin yazılacağını AI seçer.
- Eski `MapsWizard` yedek olarak kodda duruyor.
- Kartlar Bejamas bileşeni değil, düz eleman + `island.ts` sınıfları. Soru şemasında ek alanlar: `required`, `selected`.
- Ana sayfada "Add clients" artık tüm çalışma alanlarında görünen tek bir sohbet linki.
- Önizlemede (AI Editor) sayfa script'leri kaldırıldığı için yorum widget'ı orada boş görünür.

## Temizlik (kullanıcı tarafı)

- `fuatcangnc/gitupcms-update-test` (herkese açık) ve sunucudaki `gitupcms-fuatcangnc__gitupcms-update-test__main-dev` konteyneri.
- Test siteleri: `dr-biren-prof-dr-sibel-biren`, `ortodonti-klinigi-dr-ibrahim-burak-aydin`.

## Şehir kartı placeholder'ı

- Canlıda (Playwright ile) görüldü: placeholder, açıklama ve yazdıkça gelen şehir listesi. Claude in Chrome eklentisi bağlı değildi, gerçek Chrome'da bakılmadı.
- Sunucu derlemesi ilk seferde çalışmamıştı (log dosyası izin hatası); ikinci seferde derlendi. Sonraki deploy'larda log'u `/tmp` yerine terminale yönlendir.

## Medya entegrasyonu (R2 / S3) gerçek testi

- R2 gerçek hesapla denendi: kütüphane kurma, listeleme, yükleme, Media sayfasında görünme çalışıyor (`gitupcms-test.png`, 8 bayt, bucket `gitupcms-test-media`).
- Bulunan hata: bucket kökünü listelerken boş `prefix=` parametresi R2'de 403 SignatureDoesNotMatch veriyordu. Boş prefix artık gönderilmiyor (`lib/s3.ts`, test eklendi). AWS S3'te aynı davranış denenmedi.
- Tarayıcıdan dosya seçip "Upload" düğmesine basılmadı; yükleme `/bucket` API'sine doğrudan POST ile denendi. R2'de Public Development URL açıldı (`pub-9ac7…r2.dev`), kütüphanenin taban adresi buna çevrildi; Gitupcms listede doğru URL'yi veriyor ve dosya sunucudan bu URL ile 200 / image/png açıldı. Kullanıcının kendi bilgisayarından r2.dev'e TLS bağlantısı kurulamadı (curl 35, muhtemelen yerel ağ); bu bilgisayarın tarayıcısında resim `ERR_SSL_PROTOCOL_ERROR` ile kırık göründü (yerel ağ/sağlayıcı engeli sanılıyor). Kullanıcı resim adresinin başka yerden açıldığını doğruladı; yani yükleme, listeleme ve public URL uçtan uca çalışıyor. Yerel ağda r2.dev engelinin kesin sebebi doğrulanmadı.
- AWS S3 gerçek hesapla denendi (us-east-1, yalnızca o bucket'a yetkili IAM kullanıcısı): kütüphane kurma, listeleme, yükleme çalıştı. Public URL denenmedi (bucket public yapılmadı, taban adres `https://example.com`). Test sonunda AWS bucket'ı, IAM kullanıcısı ve anahtarı silindi. Sahte adres kullanıldığı için S3 tarafında Media sayfasında resim önizlemesi denenmedi.
- Temizlik bitti (2026-11-23): `test-r3` ve `test-r2-aws` entegrasyonları, "Test R3" / "Test R2 aws" kütüphane ayarları, R2 Public Development URL, `gitupcms-test-media` bucket'ı ve R2 token'ı (`gitupcms-test-media token`) silindi. Not: dosya seçicideki "Upload" düğmesi ve S3 public URL / önizleme hâlâ denenmedi.

## Karanlık mod düğmesi (2026-11-23)
- Admin başlığına (Repo.astro, "View site"ın solu) güneş/ay ikonlu düğme eklendi. Seçim `localStorage.theme` içinde tutulur, Base.astro açılışta onu okur; seçim yoksa işletim sistemi ayarı geçerli.
- Canlıya dağıtıldı ve app.gitupcms.com'da denendi (2026-11-23): düğme başlıkta görünüyor, tıklayınca karanlık moda geçiyor, sayfa yenilenince seçim korunuyor. Açık moda geri dönüş ve sayfalar arası geçiş ayrıca denenmedi.
- Sadece site içi sayfalarda (Repo layout) düğme var; giriş sayfası ve repo listesi seçimi okur ama düğmesi yok.

## Panel dili: 7 dil (2026-11-23)
- Altyapı kuruldu (`src/lib/i18n*`, `LanguageMenu.astro`, başlıkta dil menüsü, çerez `lang`). Canlıda denendi: menüden Almanca ve Türkçe seçilince kenar çubuğu ve başlık çevrildi, yenilemede korundu, İngilizceye dönüş çalıştı.
- Henüz çevrilen: kenar çubuğu, başlık, kullanıcı menüsü, giriş sayfasının sabit metinleri. Çeviriler benim yazdığım; anadili konuşan biri gözden geçirmedi.
- Çevrilmeyenler (panelin çoğu): bütün React bileşenleri (`components/**/*.tsx`: SEO, medya, ayarlar, yapılandırma, editör, yorumlar vb.), diğer `.astro` sayfaları, API hata mesajları, giriş sayfasındaki betiğin hata metinleri. React tarafı için dil bilgisi (`document.documentElement.lang`) hazır ama `t()` karşılığı yok; sıradaki iş.
- Giriş sayfasında dil menüsü sağ üst köşede; tarayıcıda görsel olarak denenmedi (sadece başlıktaki menü denendi).
- Kuralı README'ye yazdım: panele eklenen her şey 7 dilde olmalı.

## Ayarlar ekranı 7 dilde (2026-11-23)
- Çevrilen: çalışma alanı ayarları penceresinin tamamı (Genel, Üyeler, Web siteleri, Entegrasyonlar, Plan), davet ve entegrasyon pencereleri, onay/uyarı metinleri, rol adları ve açıklamaları, plan adları/açıklamaları, "ne kadar önce" ifadeleri ve tarihler (dile göre), pencerelerin "Kapat" etiketi. Canlıda denendi: 7 dilde 5 sekme açıldı (ham anahtar kalmadı), Türkçede davet ve entegrasyon pencerelerinin metinleri okundu, Almanca "Schließen" doğrulandı.
- Denenmedi: silme/davet/plan değiştirme düğmelerinin çalışması ve onay kutularındaki çevrilmiş metinler (kimseyi silmemek için tıklanmadı); açılır seçim listelerinin (rol, kapsam) çevrilmiş görünümü ekran görüntüsüyle bakılmadı.
- Çevrilmeyenler: sunucudan dönen hata mesajları (API, İngilizce), planların fiyat/ek ücret değerleri ("+$4.99" vb.), plan adları (Preview/Solo/Team/Agency marka adı olarak aynı), sağlayıcı adları (AWS S3, Cloudflare R2). Çeviriler benim yazdığım, anadili konuşan biri gözden geçirmedi.
- Sıradaki ekranlar: repo listesi, SEO, medya, yapılandırma, editör, yorumlar (çoğu React bileşeni; React için çeviri yolu henüz yok).

## Ana sayfa (proje listesi) 7 dilde (2026-11-23)
- Çevrilen: `pages/index.astro` tamamı (çalışma alanı satırı, site/kişi çoğulları, rozetler, son ziyaretler, depo arama, şablon kartları ve "Şablonu kopyala" penceresi, dil kutusu, ilerleme ve doğrulama metinleri, "Seninle paylaşılanlar"). 45 yeni `home.*` anahtarı. Canlıda denendi: 7 dilde ham anahtar yok, konsol hatası yok, Türkçede şablon penceresi, son ziyaretler ve arama kutusu okundu.
- Denenmedi: "Şablondan kopya oluştur" akışı (depo açar, tıklanmadı); doğrulama hata metinleri (ör. yanlış dil kodu) tarayıcıda tetiklenmedi; fr/es/pt/it ekran görüntüsüyle yerleşim kontrolü yapılmadı.
- Çevrilmeyenler: sunucudan gelen ilerleme adımı ve hata metinleri (`/api/templates`), `/clients/new` ve `/invite/[token]` sayfaları.

## Davet sayfası ve /clients/new kabuğu 7 dilde (2026-11-23)
- Çevrilen: `/invite/[token]` sayfasının tamamı (süresi dolmuş, katıl, kabul et, hata metni, rol adı dile göre) ve `/clients/new` sayfasının kabuğu (başlık, geri bağlantısı, Agency planı ve scraper uyarıları). 15 yeni anahtar (`join.*`, `clientsNew.*`). Canlıda denendi: 7 dilde süresi dolmuş davet sayfası ve `/clients/new` başlığı doğru, ham anahtar yok.
- Denenmedi: geçerli davet sayfası (katıl / kabul et) ve "Daveti kabul et" düğmesi; test daveti açmak çalışma alanında kayıt oluşturacağı için yapılmadı. `/clients/new` içindeki Agency/scraper uyarıları bu hesapta görünmediği için ekranda okunmadı.
- Çevrilmeyen: `/clients/new` içindeki Maps sohbeti ve sihirbazı (`MapsChat`, `MapsWizard`, `ClarifyingQuestions`, React); sunucudan gelen hata metinleri.

## React köprüsü + Maps sohbeti 7 dilde (2026-11-23)
- Köprü: `src/lib/i18n-react.ts` → `t(key, vars)`; dili `<html lang>` üzerinden okur (tüm adalar `client:only`). Yeni React ekranlarında bunu kullan.
- Çevrilen: `ClarifyingQuestions`, `MapsChat`, `MapsWizard`, `ListDetail` (medya ve sayfa listelerinin sayı/sayfalama metinleri de dahil). 120 yeni anahtar (`maps.*`, `questions.*`, `list.*`, `common.back`). Türkçede marka adı "Google Maps" olarak tek tipe çekildi.
- Canlıda denendi: `/clients/new` açılış ekranı (başlık, açıklama, düğmeler, yazı kutusu ipucu) 7 dilde doğru, ham anahtar yok.
- Denenmedi: sohbetin devamı (soru kartları, şehir/hizmet seçimi, sonuç listesi, site oluşturma). Gerçek scraper ve repo oluşturduğu için tıklanmadı. `ListDetail` çevirisi medya/sayfalar ekranlarında bakılmadı. "About N" boyut seçeneği etiketi aynı zamanda cevap değeri; dil değişince eşleşmesi kodda doğru görünüyor ama çalıştırılmadı. `MapsWizard`'ı kimse içe aktarmıyor (muhtemelen kullanılmıyor).

## SEO ekranı 7 dilde (2026-11-24)
- Çevrilen: `seo.astro` açıklaması, `SeoApp.tsx`, `Agents.tsx`, `shared.ts` (bölüm başlıkları, durumlar, ajan adları/açıklamaları, hızlı istek düğmeleri, sayılar, tarihler sayfa diliyle). 218 yeni `seo.*` anahtarı. Canlıda denendi: 7 dilde ekran açıldı, ham anahtar yok, sayfa hatası yok, Genel bakış/Sorunlar vb. başlıklar çevrilmiş.
- Denenmedi: bir kontrol çalıştırmak, öneriyi onaylamak/geri almak, ajanların çalışması (AI çağrısı ve commit yaptığı için). Ekran görüntüsüyle yerleşim kontrolü yok: uzun Almanca/Fransızca etiketler dar yerlerde (ajan klasör adları, dar durum sütunu) taşabilir.
- Çevrilmeyen (İngilizce kalıyor): sunucunun ürettiği bulgu başlıkları ve ipuçları (`lib/seo/checks.ts`), AI yanıtları, API hata metinleri, depo notları, "salt okunur" 403 yanıtı. AI'a giden sabit istemler İngilizce; hızlı istek düğmelerinin metni artık kullanıcının dilinde AI'a gidiyor.

## Medya kitaplığı 7 dilde (2026-11-24)
- Çevrilen: `MediaLibrary.tsx`, `BucketLibrary.tsx`, `ImageEditor.tsx`, medya sayfasının 404 metni. 106 yeni `media.*` anahtarı. Tarih ve sayılar sayfa diliyle biçimleniyor. "Convert Webp" etiketi "Convert to WebP" oldu.
- Canlıda denendi: `kadikoy-adiyaman-cig-kofte` deposunun medya sayfası 7 dilde açıldı, ham anahtar yok, sayfa hatası yok; Almanca düğme/etiket adları (Rasteransicht, Medien hochladen, Ungenutzte aufräumen…) okundu.
- Denenmedi: yükleme, silme, yeniden adlandırma, görsel düzenleyici, "kullanılmayanları temizle", S3/R2 kitaplık görünümü (BucketLibrary). Hepsi dosya değiştirdiği için tıklanmadı. Bu sayfada ekran görüntüsü iki kez zaman aşımına uğradı, görsel yerleşim kontrol edilemedi.
- Risk: meşgul durumu (`busy`) çevrilmiş metinle karşılaştırılıyor; iki durum anahtarının çevirisi aynıysa karışabilir (şimdilik yalnızca tr/it'te `media.uploading` ile `media.loading`, ama bu karşılaştırmalarda kullanılmıyor).
- Çevrilmeyen: sunucu hata metinleri, config'ten gelen kitaplık adları ("Repository media" dahil, `ConfigureSite.tsx` ile birlikte ele alınacak), dosya adları.

## Yapılandırma penceresi (Configure site) 7 dilde (2026-11-24)
- Çevrilen: `ConfigureSite.tsx` (6 bölüm: Siteniz, İçerik, Site verileri, Diller, Medya, Yayınlama) ve `ConfigureDialog.astro` (ekran okuyucu başlığı). 166 yeni `configure.*` anahtarı; cümle içindeki `<code>` parçaları için yerel `tx()` yardımcısı. Dil adları sayfa diliyle.
- Canlıda denendi: 7 dilde pencere açıldı, başlık ve 6 bölüm adı çevrilmiş; Almanca ve Türkçede 6 bölümün hepsi gezildi, ham anahtar yok, sayfa hatası yok. Bulunan hata: gizli başlık "Configure site" İngilizceydi, düzeltildi.
- Denenmedi: Kaydet / site ekleme / koleksiyon-alan düzenleme / medya kitaplığı ekleme / yayın modu değiştirme (depoya yazdığı için tıklanmadı); fr/es/pt/it bölümleri tek tek gezilmedi (yalnız ilk bölüm okundu); ekran görüntüsüyle yerleşim kontrolü yok.
- Çevrilmeyen: depoya yazılan veriler (varsayılan kitaplık adları "Repository media", "External URLs", yollar, anahtarlar), sunucu hata metinleri, sunucunun gönderdiği "Read-only here" gerekçesi (`c.reason`), örnek değerler (your-site.com, field_name).
- Dil eklemek: `src/lib/i18n/<kod>.ts` oluştur + `src/lib/i18n.ts` içinde import, `LANGS`, `messages` (3 satır). Eksik anahtar `astro check`'te hata verir.

## Koleksiyon, Sayfalar, Menüler, Yönlendirmeler 7 dilde (2026-11-24)
- Çevrilen: `CollectionBrowser`, `PagesBrowser` (SetupBanner dahil), `PageSettingsEditor`, `MenusEditor`, `RedirectsManager` ve ilgili Astro sayfaları (yeni/düzenle sayfaları dahil). 218 yeni anahtar (`collection.*` 31, `pages.*` 80, `menus.*` 82, `redirects.*` 25). Göreli zamanlar `timeAgo` ile sayfa dilinde.
- Canlıda denendi: `kadikoy-adiyaman-cig-kofte` deposunda koleksiyon, sayfalar, menüler, yönlendirmeler 7 dilde açıldı; ham anahtar yok, sayfa hatası yok; başlıklar ve sayaçlar çevrilmiş.
- Denenmedi: kaydetme, silme, menü/yönlendirme ekleme, sayfa ayarı kaydetme, yeni kayıt sayfası ve düzenleme sayfaları (içerik yazdığı için dokunulmadı). Ekran görüntüsüyle yerleşim kontrolü yok.
- Çevrilmeyen: repo içeriği (koleksiyon/alan adları, kayıt başlıkları, menü anahtarları, yollar), sunucu hata metinleri, sunucu hata sayfaları ("Collection not found.", "You have read-only access…", "Only admins…": birçok sayfada ortak, tek kararla yapılacak). Koleksiyon etiketlerinden tekil ad türetme yalnızca İngilizce.
- Dikkat: `PagesBrowser.tsx` içinde dil rozeti `p.language.length <= 5` ise gösteriliyor; çevrilmiş uzun bir metin (ör. "Tüm diller") bu koşuldan dolayı gizlenir. Şu anki çeviriler 5'ten uzun, bu hâliyle bir sorun değil ama yeni dil eklenirken göz önünde tutulmalı.

## Editör (kayıt formu), İncelemeler, Eylemler 7 dilde (2026-11-24)
- Çevrilen: `EntryForm`, `SeoPanel`, `MarkdownField`, `ReviewBar`, `editor/seo.ts` (kontrol metinleri; kimlik olarak İngilizce metin korundu, sözlük anahtarları eklendi), `editor.astro`, `reviews.astro`, `actions.astro`, `[branch]/index.astro`. 142 yeni anahtar (`editor.*`, `review.*`, `actions.*`). `astro check` 0 hata.
- Canlıda denendi: İncelemeler ve Eylemler sayfaları 7 dilde açıldı, ham anahtar yok, sayfa hatası yok.
- Denenmedi: kayıt formunun kendisi (canlıda açılmadı), kaydetme, yayınlama, onaylama/reddetme, SEO panelinde uzun de/fr etiketlerin yerleşimi. Çeviriler anadili konuşanlarca gözden geçirilmedi.
- Çevrilmeyen: `/editor` sayfasındaki Görsel Editör (`components/visual/*`, ~2200 satır: "AI Editor / History / Pick elements…"; başlık çevrili, gövde İngilizce), sunucu hata metinleri, şema/alan adları, SEO yüzdeleri.
- Not: `/editor` konsolundaki 1 hata + 4 uyarı kendi kodumuzdan değil; kullanıcının site önizlemesinden (`og-image.png` localhost'a istek, Mixed Content / ERR_CONNECTION_REFUSED).

## Görsel Editör (AI Editor, /editor) 7 dilde (2026-11-24)
- Çevrilen: `components/visual/{VisualEditor,CodeView,ComponentsPanel,DeployButton,FeedbackPanel,LayersPanel,RunView}.tsx`. 186 yeni `visual.*` anahtarı. `astro check` 0 hata. Önceki "Çevrilmeyen: Görsel Editör" notu artık geçersiz.
- Çevrilmeyen: AI'a giden sabit istemler ("Remove the selected element(s)…"), sunucu hata metinleri, `deploy.step`, geri bildirimdeki rol değeri, teknik sabitler (`astro dev`, örnek URL). Sohbet geçmişi localStorage'da: eski mesajlar yazıldığı dilde kalır.
- Risk: `lookError.startsWith("Only admins")` sunucunun İngilizce metnine bağlı (mantığa dokunulmadı). Çoğul ayrımı yalnızca "yer" ve "işlem" için var, diğerleri "edit(s)" kalıbında.
- Deploy notu: `rsync -az` artık `/opt/gitupcms` (sahibi gitupcms) için izin hatası veriyor; `-rlz --no-perms --no-owner --no-group --rsync-path="sudo -u gitupcms rsync"` ile çalıştı.
- Canlıda denendi: `/editor` 7 dilde açıldı, gövde metni çevrili, ham anahtar yok (Chrome DevTools aracıyla, sayfa hatası ve yerleşim bakılmadı).
- Denenmedi: sohbet gönderme, öğe seçip değiştirme, yayına alma, geri bildirim gönderme (AI çağrısı/commit yaptığı için). Ekran görüntüsüyle yerleşim kontrolü yok.

## Yönlendirmeler sayfası canlı testi (2026-11-24)
- Denendi (canlı, `kadikoy-adiyaman-cig-kofte`, sentetik kayıtlarla, Chrome DevTools aracıyla): yeni ekleme (301, 302, `[slug]` kalıbı), 5 durum kodu seçeneğinin listelenmesi, düzenleme (hedef + 308), arama (eşleşen/eşleşmeyen), silme, kaydet (GitHub'a `astro.config.mjs` commit'i; 301 sade metin, diğerleri nesne olarak yazıldı), yeniden yüklemede kalıcılık, zincir (`/test-zincir` → `/test-eski-sayfa` kaydedilince doğrudan son hedefe `/test-duzenlendi` bağlandı), boş liste kaydı (`redirects` bloğu dosyadan kalktı), "404 page" sekmesi (yalnızca bilgi metni + AI Editor bağlantısı). Test kayıtları silindi, depo eski haline döndü (2 commit: `410b198`, `5618669`).
- Bulunan küçük hata: kaydettikten sonra sekme sayacı eski değerde kalıyor ("Redirects (0)" ya da silme sonrası "(3)"), sayfa yenilenince doğrusu görünüyor. Düzeltilmedi.
- Denenmedi: kaydedilen yönlendirmenin sitede gerçekten çalışması (site yeniden derlenmedi/ziyaret edilmedi); aynı kaynağa iki kayıt, boş alanla "Keep" (form `required`), geçersiz yol (`/` ile başlamayan), salt okunur üyeyle ekran, sunucu hata mesajları (sha çakışması). Not: arama kutusunu aracın `fill ""` komutuyla boşaltmak listeyi geri getirmedi; klavyeyle silince çalıştı (araç sınırı, sayfa hatası değil).

## Yönlendirmeler: bulunan hata düzeltildi, denenmeyenler denendi (2026-11-24)
- Düzeltilen: kaydettikten sonra sekme sayacı eski değerde kalıyordu. Etiket `<span data-redirects-tab>` içine alındı, `RedirectsManager` kayıttan sonra sayıyı güncelliyor. Canlıda denendi: kayıttan sonra "Redirects (1)".
- Canlıda denendi (kayıtlar API/arayüzle, sonra silindi): boş alanlı form geçersiz sayılıyor (gönderilmiyor); aynı kaynağa iki kayıt `"/t1" is redirected twice.` ile reddediliyor; `/` ile başlamayan yol reddediliyor; yanlış sha 409 ("changed on GitHub… Reload"); ikinci 404 oluşturma 409; dizi olmayan gövde, 299 durum kodu, döngü (`/a`↔`/b`), kendine yönlendirme, 1001 kayıt 400 ile reddediliyor; dış adres (`https://…`) hedef olarak kabul ediliyor; yazılan `astro.config.mjs` sürümleri `node --check` ile geçerli.
- Denenmedi / yapılamadı: kaydedilen yönlendirmenin sitede gerçekten yönlendirmesi. Site GitHub Pages'te yayında değil; `View site` yolu `/t1` için bilinmeyen yolla aynı 404'ü verdi (önizleme sunucusu yönlendirmeyi göstermiyor ya da çekmeye yetişmedi, ayırt edilemedi). Salt okunur üyeyle ekran (ikinci kullanıcı gerekir). `create404` ile yeni 404 sayfası oluşturma (site zaten 404 sayfasına sahip, yalnızca 409 yolu denendi).
- Çevrilmeyen: sunucu doğrulama mesajları İngilizce (`is redirected twice`, `must be a path starting with /` …).
- Not: test sitenin deposuna bu turda 4 ek "Update redirects" commit'i düştü (`28e0f27`…`441a40f`); son durumda config'te yönlendirme yok.

## Yönlendirmeler: sunucu mesajları 7 dilde, 404 butonu düzeltildi (2026-11-24)
- Çevrilen: sunucu doğrulama ve API hata mesajları (`redirects.err.*`, 14 anahtar, 7 dil). `checkRedirects` artık `RedirectError(key, vars)` fırlatıyor, API istek diline göre çeviriyor. Canlıda 7 dilde denendi.
- Yeni kural: dinamik kaynak (`/blog/[slug]`) için hedef sitede gerçek bir sayfa olmalı (`redirects.err.route`); yoksa Astro derlemesi `InvalidRedirectDestination` ile kırılıyordu. Yalnızca statik sitelerde uygulanır (`output: "server"` atlanır). Testler eklendi.
- Bulunan hata, düzeltildi: "Özel 404 sayfası oluştur" butonu hep "Bir şeyler ters gitti." veriyordu. Sebep: `dataset.create404` `data-create-404` özniteliğini okumuyor (rakamdan önceki tire büyük harfe çevrilmez), istek `undefined` adresine gidiyordu. `getAttribute("data-create-404")` ile düzeltildi. Canlıda geçici dalda (`tmp-404-test`) denendi: buton sayfayı yeniledi ve `src/pages/404.astro` oluştu. Dal silindi.
- Yerelde gerçek `astro build` ile statik yönlendirmelerin (`meta refresh`) sayfaları üretildiği görüldü.
- Denenmedi: kaydedilen yönlendirmenin canlı sitede yönlendirmesi (site yayında değil), salt okunur üyeyle ekran (ikinci kullanıcı gerekir), `redirects.err.route` mesajının canlıda 7 dilde görünmesi (yalnızca birim testi), `redirects.err.admin` (yönetici olmayan 403) canlıda.
- Not: test sitenin deposuna test sırasında geçici dalda ve main'de ek commit'ler düştü; son durumda main'de yönlendirme yok.

## Yönlendirmeler: `redirects.err.route` canlıda (2026-11-24)
- Canlıda 7 dilde denendi (`lang` çerezi + API'ye `/blog/[slug]` → `/yok-sayfa`): hepsi 400 ve çevrili mesaj, depoya yazılmadı. Önceki "denenmedi" maddesi geçersiz.
- Hâlâ denenmedi: yönetici olmayan 403 metni ve salt okunur üye ekranı (ikinci kullanıcı gerekir), yönlendirmenin yayındaki sitede çalışması (site yayında değil; yerel `astro build` çıktısı doğrulandı).

## Yönlendirme gerçek sitede çalışıyor mu (2026-11-24)
- Denendi: test sitenin klonuna `editRedirects` ile `/eski` → `/` (301) ve `/zincir` → `/eski` (302) yazıldı, gerçek `astro build` yapıldı, `dist` yerelde sunuldu, Chrome'da `/zincir` açıldı: `/eski` üzerinden `/` ana sayfasına gitti. Statik sitede yönlendirme `meta refresh` sayfasıdır (gerçek 301/302 başlığı değil, barındırıcıya bağlı); durum kodu yalnızca `output: "server"` sitede başlık olur. Yayındaki alan adında denenmedi (site yayında değil).
- Hâlâ denenmedi: salt okunur üye ekranı ve yönetici olmayan 403 metni. Üye eklemek GitHub ile giriş yapan ikinci bir hesap ister; hesap açmayı ben yapmam. Not: `requireAdmin` (`lib/site.ts`) hata metni İngilizce sabit, başka sayfalarda da kullanılıyor.

## Yetki hata metinleri 7 dilde (2026-11-24)
- Çevrilen: `requireAdmin` / `requireEditor` (`lib/site.ts`) ve sayfalardaki "salt okunur erişim" / "yalnızca yöneticiler eklentileri yönetir" 403 metinleri (`site.err.admin|readOnly|plugins`, 7 dil). `site.t` istek diline göre çevirir.
- Canlıda denendi (yönetici olarak): redirects, plugins, seo, menus sayfaları 200, API hata metni çevrili. `astro check` 0 hata.
- Denenmedi: metinlerin gerçekten görünmesi (yönetici olmayan/salt okunur üye gerekir). `LayersPanel` hâlâ `startsWith("Only admins")` bakıyor: çevrili sunucu metniyle eşleşmez, tema/renk hatası artık sunucunun çevrili metniyle gösterilir (`visual.lookAdmins` özel cümlesi yalnızca eski İngilizce durumda).

## E2E testleri (Playwright) kuruldu (2026-11-24)
- Eklendi: `@playwright/test`, `playwright.config.ts`, `e2e/{login,site,pages.spec,redirects.spec}.ts`, `pnpm e2e` ve `pnpm e2e:login`. 52 test: 7 dil × 7 sayfa (açılıyor, ham anahtar yok, sayfa hatası yok) + Yönlendirmeler (listede ekle/sil kaydetmeden, API geçersiz girdiyi reddediyor, hata metni `lang` çerezine uyuyor). Depoya hiçbir şey yazmaz.
- `--list` ile 52 test listelendi, `astro check` 0 hata. **Henüz koşturulmadı**: `e2e/.auth.json` (GitHub girişi) yok; `pnpm e2e:login` ile bir kez giriş yapılmalı. Tarayıcı olarak kurulu Chrome kullanılıyor (`channel: "chrome"`).
- Denenmedi: tüm testlerin geçmesi; ham anahtar düzenli ifadesi yanlış pozitif verebilir; Yönlendirmeler testindeki düğme/etiket seçicileri 7 dilde ilk koşuda ayarlanabilir. CI'a bağlanmadı.

## E2E ilk koşu (2026-11-24)
- Production'a karşı koşturuldu: 52 testin 50'si ilk seferde geçti (7 dil × 7 sayfa). 2 API testi kendi hatamdan düştü (sahte sha 409 verip doğrulamayı maskeledi); gerçek sha sayfanın `astro-island` `props`'undan okunarak düzeltildi, `redirects.spec.ts` 3/3 geçti. Tam takım düzeltmeden sonra yeniden koşturulmadı.
- Denenmedi: testlerin bilerek kırılan bir değişiklikte gerçekten düştüğü (yalnızca geçtikleri görüldü); ham anahtar düzenli ifadesinin kapsamı; salt okunur üye ve CI.

## Test yapısı: kapılar, mutasyon, sentetik veri, e2e paketi (2026-11-24)
- Kuruldu (ayrıntı `cms/TESTING.md`): `pnpm verify` (check + 173 birim test), `pnpm verify:full` (+ mutasyon + derleme), git kapıları (`.githooks/pre-commit`, `pre-push`), `.github/workflows/ci.yml` (verify → build; main'de mutasyon; zamanlı e2e), 7 dil sözlük testi (18), sentetik veri üreteci + 4 özellik testi (200 tohum), Stryker mutasyon (redirects 96.8, i18n 96.0, menulinks 97.5, imageref 98.5; toplam 97.2), `e2e` paketi harness'i (`tests/sign-in.e2e.ts`, `MIGRATION.md`).
- Bulunan ve düzeltilen gerçek hata: `isLang` (`lib/i18n.ts`) `value in LANGS` ile prototipe de bakıyordu; `lang=toString`/`constructor` çerezi çeviriciyi çökertiyordu. `Object.hasOwn` ile düzeldi, canlıda çerezle denendi (en'e düşüyor).
- Canlıda denendi: Playwright 52/52, `e2e` paketi 2/2, derleme + deploy.
- Denenmedi: CI iş akışı GitHub'da hiç koşmadı (yalnızca YAML ayrıştırıldı; `pnpm/action-setup` `version: 12` ve `E2E_AUTH` sırrı varsayımı); GitHub'da dal koruması (zorunlu kontroller) elle açılmalı; mutasyon "gerçek taban" skoru (yeni testler olmadan) ölçülmedi; testlerin bilerek bozulan kodda düştüğü yalnızca mutasyon testi (Stryker) üzerinden kanıtlı, e2e için değil; `e2e` paketiyle girişli testler taşınamadı (GitHub girişi betiklenemez), `MIGRATION.md`'de `stays`; ajanlı (`agent.act`) test yok (model yapılandırılmadı).
- Not: `pnpm mutate` bir koşu ~15 dk; PR'larda koşmaz, main'e girişte ve zamanlamada koşar.

## CI GitHub'da başlamıyor (2026-11-24)
- `ci.yml` push'ta `startup_failure` veriyor, hiç iş başlamıyor. Tek satırlık `echo hi` iş akışı da (geçici `ping.yml`, silindi) aynı sonucu verdi: sorun dosyada değil, hesap/depo düzeyinde (özel depo + Actions faturalandırma/harcama sınırı ya da kısıtı olası; GitHub ayrıntı vermiyor, doğrulanamadı). Çözmek hesap ayarı: Settings → Billing / Actions. O zamana kadar kapı yalnızca yerel git kancalarıdır (`.githooks`).
- Git kancaları artık yalnızca hata olursa çıktı veriyor.

## CI çalışıyor (2026-11-25)
- Ödeme sorunu giderilince `workflow_dispatch` koşusu: verify, build, mutation, e2e hepsi başarılı. E2E işinde `E2E_AUTH` sırrı yok: girişli Playwright testleri atlandı, yalnızca `e2e` paketi (giriş gerektirmeyen) koştu.
- Dakika kotası için: zamanlama günde bire indi; mutasyon push'ta yalnızca `cms/src/lib`, `stryker.config.json` ya da `package.json` değişince koşar (yeni `changes` işi). Bu `changes` işi bu commit'e kadar denenmedi.
- Denenmedi: `E2E_AUTH` ile girişli e2e'nin CI'da koşması.
- Mutasyon günlük zamanlamadan da çıkarıldı (`changes` işi `schedule`'da `lib=false` verir); zamanlama yalnızca e2e/sentetik izlemeyi koşturur. Zamanlı koşuda mutasyonun gerçekten atlandığı henüz görülmedi (ilk zamanlı koşu 04:17 UTC).

## Yapay zekâ editörü baştan sona canlı test (2026-11-25)
- Chrome DevTools ile canlıda denendi (Claude in Chrome eklentisi bağlı değildi): sohbetle bölüm ekleme/silme/öncesine-sonrasına ekleme, çoklu seçim, görsel ekleyip uygulama, Vazgeç, Geri al, diğer dillere çevirme, geçmiş, metin düzenleme + yayımlama, görsel değiştirme, Bileşenler, Katmanlar, Geri bildirim, Kod, cihaz düğmeleri, adres çubuğu (404 dahil), önizleme adresi, yorum ayarları, Anında ve canlı önizleme. Test deposu her yazan denemeden sonra Geri al ile eski ağacına (`616dcbb`) döndü.
- Son turda bulunup düzeltilen: AI ikinci kez dosya isteyince "Bu değişikliği yapamadım" (artık 3 tura kadar, `lib/need.ts`); metin düzenlemede çift tırnak YAML başlığını bozuyordu (`lib/textedit.ts`); olmayan sayfada Katmanlar yanlış hata veriyordu; "Anında" sonradan açılınca bekleyen öneri görünmüyordu.

### Denenmedi
- "Yayına al" (Cloudflare Workers'a yayın): herkese açık yayın olduğu için basılmadı.
- Salt okunur / yönetici olmayan üye (ikinci hesap gerekir).
- Tek tırnaklı YAML (`'It''s'`) olan bir metni ikinci kez düzenlemek: metin kaynakta bulunmayabilir (kodda görülen sınır). Blok (`|`, `>`) YAML değerleri ve TOML frontmatter denenmedi.

### Bilinmesi gerekenler
- Yapay zekânın kendi yazdığı frontmatter commit'ten önce YAML olarak doğrulanmıyor; bozuk çıktı mümkün, Geri al ile dönülür.
- Canlı (Anında kapalı) modda seçili öğe yoksa bekleyen öneri önizlemede görünmez; Anında açınca görünür.
- Yorum teması "Koyu" açık renkli sitede yorum yazısını beyaz üstüne beyaz yapıyor (eklenti widget'ının koyu arka planı yok; eklenti kaynağında düzeltilmeli).
- Barındırılan CMS önizleme adresinde localhost ve özel ağ adreslerini reddeder. DNS rebinding'e karşı koruma yok.
- `instant/renderer.ts` teknik hata metinleri İngilizce. Dev sunucusu HTML'i dışındaki yanıtlarda localhost adresleri değiştirilmez.

## YAML güvenliği (2026-11-25)
- OpenCode yazdı, Opus denetledi (bir belirsizlik hatası düzeltildi): bozuk YAML (frontmatter, .yml) öneriye alınmaz; tek tırnaklı değer (`'It''s'`) ikinci düzenlemede bulunur. Birim testleri geçti (192), canlıya dağıtıldı.
- Denenmedi: canlıda tek tırnaklı başlıklı bir yazı (test sitesinde yok) ve gerçek AI'ın bozuk YAML üretmesi.

## Yorumlar 0.1.2: zorlanan Koyu/Açık tema (2026-11-25)

- Canlıdaki `/comments/embed.js` beyaz sayfada `preview()` ile denendi: Koyu ve Açık kendi arka planını çiziyor, Otomatik saydam.
- Bulundu: yuvarlak köşe 0.1.2'de uygulanmıyor (`--radius-xl` tanımsız). `gitupcms/` kaynağında düzeltildi; eklenti deposuna push ve npm 0.1.3 yayını yapılmadı.
- Tarayıcıda denendi (aynı gün): editörde Katmanlar → Tema → Koyu; sitenin önizleme adresinde gerçek bileşen koyu ve okunuyor. Ayar Otomatik / #2563eb / 8'e geri alındı.
- Köşe düzeltmesi: `gitupcms/` içinde derlenen `embed.js` boş sayfaya yüklenip denendi (8px → 11.2px, 20px → 28px). Canlıda değil.
- Bulundu ve düzeltildi (CMS): Otomatik temada editör önizlemesi canlıdan farklı olarak arka plan çiziyordu. Canlıda doğrulandı.
- Denenmedi: o düzeltmeden sonra CMS karanlık modunu açıp kapatınca önizleme (arka plan bir sonraki çizime kadar geri gelebilir; kalıcı çözüm bileşenin sonraki sürümünde). Cloudflare'e yayımlanmış site.

- Components hover preview: previews render in the background right after the panel opens (one at a time), components that draw nothing without scripts (comments widget) show "No preview" instead of a blank card. Checked on production (CtaBanner, Home show; comments says no preview). Not tested: switching pages while the background render is still running (a stale card could appear), many-component sites (render cost).

- AI Editor: a component dragged from the Components panel onto the chat becomes a chip (up to 4) instead of typing its path; the AI gets those files first and is told the request is about them. Checked on production (drag, empty textarea, AI proposed an edit in CtaBanner.astro; nothing applied). Not tested: dropping several components, narrow screens, Firefox drag, the chip after a failed send. No unit test (logic lives in the edit route).

- Dropped components stay on the chat after sending until removed with the X (checked on production: chip still there after a send).

- AI Editor prompt: the AI now gets a "Design reference" (two existing section components + the global CSS head) and rules to build a new section as its own component, place it with one short tag, and never use a whole container as "search". Checked on production with Chrome DevTools: "FAQ section" made `Faq.astro` (shell, same typography, text from the site dictionary) and one tag in the page; proposal discarded. Not tested: other templates (non-business-starter), sites without `src/styles/globals.css`, how often the AI still ignores the rules (it is a prompt, not a guarantee). The earlier inline "Çiğ Köfte Yapılışı" section is still in the test page (not removed).

## AI Editor: before/after on page-level blocks (Biz Kimiz test)
- Server now rejects (and re-asks once) a before/after answer that adds `<slot` to the selected component's file; message tells the AI to put the new tag in the page file.
- NOT verified: a clean run on a flat page. The Biz Kimiz test page is polluted by earlier slot runs (sections nested as children: `<ValuesSection><TeamSection>…`), so the AI copies that pattern (last run added an optional `faq` prop to TeamSection instead of a page-file tag). A prop is not caught by the guard.
- Found while testing: AI edited the shared dictionary for page-only text (needs explicit "page-only" in the prompt); title copied from About.
- Biz Kimiz rerun on a clean page (10 new sections via Add before/after/Change, tested in Chrome): all landed as own components + page-file tag, 0 slots added. The false "Skipped: no edit changes that file" notice (page-level component, page file edited) is now suppressed when a page edit anchors on the component's tag; NOT re-tested live after that fix. Gallery images and avatars were not checked one by one; translations were off (Translate unchecked).
- Prompt rule: lightbox/gallery overlays must use the Bejamas Popover (not hand-written JS). NOT tested live: whether the AI follows it, and what it does when the site lacks a popover component (it only mentions `bejamas add popover` in the summary; nothing installs it).
- All Bejamas components (src/ui, 47 dirs + 3 lib files + @data-slot deps) added to the 3 starters and the test site (38210c6); starters build. "toast" (deprecated) and "semantic-icon" (not in registry; copied from dental starter's icon) are special cases. Deployed.
- Fixed: test site and starters now use `icon()` without `include` (any used icon is bundled); the prompt tells the AI to import icons the way the site does.
- Lightbox: the AI's first Popover answer built fine but was broken on a real build (click jumped the page to the top, trigger not keyboard focusable). The prompt now carries a tested recipe (button trigger, PopoverClose backdrop, fixed positioner CSS) and the server re-asks once on invalid JSON.
- Instant preview cannot run component scripts (sandboxed iframe without allow-scripts), so popovers/accordions only work on a real build. Sandbox not loosened.
- NOT tested: the invalid-JSON re-ask (no way to force a bad answer live).
- Verified live (test site 42140ee, AI Editor → Apply → local build): 6 gallery triggers, real clicks on 1366x768 and 390x844 open centered with no scroll jump, backdrop click and Escape close, Enter opens from keyboard. NOT checked: real phone/Safari/Firefox, the deployed Cloudflare site (not deployed). The large image reuses the thumbnail widths (max 620) and the close button is named by the photo's alt text, not "Close".
- Breadcrumb schema: the gitupcms-seo middleware (3 starters) adds BreadcrumbList JSON-LD to any `<nav aria-label="Breadcrumb">` page without one; checked in Chrome on local builds (startup 71/71, dental 11/11 pages match the visible trail). NOT covered: sites already set up keep their old seo.mjs until the file is updated; a breadcrumb without that aria-label; astro dev not checked; Google Rich Results test not run.
- Breadcrumb verified live (test site 0150f06, AI Editor → Apply & commit → local build): Biz Kimiz TR+EN, visible trail matches exactly one BreadcrumbList; business starter 200/200 breadcrumb pages match; a bare Bejamas breadcrumb on a real site got its schema from the middleware. NOT checked: editor preview with scripts on, deployed site, astro dev, Rich Results. Test site `site` is still https://example.com, so its schema URLs point there.
- Blog/service schema (3 starters + test site): BlogPosting on blog posts, Service on service/treatment pages, ItemList of Service on the list pages; all sitemap pages checked in Chrome on local builds (business 250, dental 18, startup 85, test site 26), 0 mismatches. NOT covered: home page service blocks and startup features/tools have none; blog posts without an image get no schema image; author is the brand (no person field); sites already set up from older starters keep their old pages; Rich Results / validator.schema.org not run.
- AI Editor schema rule verified live (test site /test/): first wording was ignored for a new service list section (no JSON-LD), tightened rule produced an ItemList; proposal built locally, checked in Chrome (4 items match the links), then discarded, not committed. NOT checked: the rule for AI-made blog post / service detail pages; the editor preview of that proposal.
- Starter READMEs got a Structured data section (schema.ts, breadcrumb middleware, set site).

## Template update carries the schema (tested 2026-12-01)
- Real flow on the test site (rolled back to the old template, PostDetail edited by the owner): GET plan = update ServiceDetail, seo.mjs, services/index; add schema.ts; skip PostDetail ("edited in the site"). POST opened PR #1, merged, site builds, validator 0 problems except the 4 old BlogPostings without url (owner-edited file, expected).
- The AI Editor then completed the skipped PostDetail BlogPosting (url, mainEntityOfPage, image, author, publisher); rebuilt: 0 problems.
- Dental and startup: simulated (old template = commit b9c206e, planUpdate against current, planned files applied to the old copy, built). Plans are complete (dental includes CollectionIndexPage + schema.ts), builds pass, validator 0 problems. Not run through the real endpoint (no real dental/startup site exists).
- Test site was left with the TEST rollback commit and merged PR #1; it is not deployed.

## Starters ship no JavaScript of their own except Bejamas UI and schema (2026-12-01)
- Removed: `motion`, `src/scripts/init.ts`, `public/scripts/motion-init.js`, the loader in Layout, `data-reveal*` attributes, the `opacity-0` start state in WhyChooseUs, the scroll-state script in dental/startup Layout and dental's `--nav-panel-top` script.
- Business header: top bar scrolls away, nav is `sticky top-0` (Tailwind), always white. The dark-on-scroll look and the animated "stuck" transition are gone (no portable CSS-only way).
- Dental mega menu now positions with CSS (`absolute top-[calc(100%+1px)]`); checked on desktop in Chrome, not on mobile or RTL.
- Startup header is now always bordered/white (it used to turn white on scroll).
- Still JS (not asked yet): business ServiceCarousel arrows, ProjectForm and PostDetail quick form (WhatsApp), Home.astro script, startup Cost calculator, GitupcmsBridge (editor only).
- The AI Editor prompt does not yet forbid writing own JS in new components.
- Existing sites: template update does not delete removed files; they keep the unused init.ts / motion-init.js until the owner deletes them.

## Carousel arrows via ::scroll-button (2026-12-01)
- Business ServiceCarousel and Home testimonials: custom buttons and both scripts removed; `[data-scroll-arrows]` in globals.css draws the browser's own scroll buttons over the carousel edges. Names come from `t.testimonials.prev/next` through `data-prev` / `data-next` (CSS alt text), so they are localized.
- Checked in Chrome 151: arrows show at 900px, prev hides at the start and next hides at the end, nothing shows at 1920px (everything fits), RTL renders mirrored (carousel starts on the right, the left arrow scrolled to the end), the accessibility tree lists "Previous review" / "Next review" buttons, and a click through the accessibility tree scrolled the carousel.
- Keyboard: Tab never stopped on the scroll buttons (Space did nothing); links inside the carousel stay reachable and the browser scrolls them into view, so keyboard users are not blocked, but the arrows themselves are mouse/touch/assistive-tech only. Not tested: a real screen reader.
- Playwright coordinate clicks on the buttons were unreliable (worked once, then failed on the same build); the accessibility-tree click worked. Not understood.
- Not tested: Safari/Firefox (no arrows there by design; touch/wheel still scroll).

## AI Editor never writes its own JavaScript (2026-12-01)
- New rule in the AI Editor SYSTEM prompt, and the wuppycms-template skill now says "no custom JavaScript" (it used to say scripts are fine). The skill lives in .claude/ (gitignored), so it is not in the repo.
- Live test on the test site: asked for fade-in on scroll, counting numbers and a back-to-top button. The proposal had no `<script>` and no inline handlers: scroll-driven CSS animation (`animation-timeline: view()`, `@property` counter) and a plain `#` link. Discarded, not committed.
- Not checked: how that CSS animation looks in Safari/Firefox (scroll-driven animations are Chrome-only, content may stay static or at the start value there); other prompts that tempt scripts (tabs, forms, filters).

## Service areas (location pages): design only (2026-12-02)
- Written into the business starter README as a design. Nothing is built: no `serviceAreas` flag, no `locations` collection, no pages, no setup question. Dental and startup READMEs do not mention it.

## Location / Geo-Pages (2026-12-02)
- Kurulumdaki "Location sayfaları" kutusu (ana sayfa, Maps sihirbazı, Maps sohbet) tarayıcıda tıklanmadı; yalnızca `pnpm verify` (tip kontrolü + testler) geçti. Gerçek repo oluşturulmadı.
- Maps + AI kurulumunda location sayfalarının işletmeye göre yeniden yazılması canlı denenmedi (rewriteEntries prompt'u eklendi).
- 25 dildeki örnek location metinleri OpenCode yazdı; yalnızca en ve tr okundu.
- Yalnızca business starter'da var; dental ve startup'ta yok.
- Kurulumda yer listesi sorulmuyor; örnek yerler (Riverside, Northgate) kalıyor, sahibi ya da AI Editor düzenliyor.
- Location sayfası yalnızca dar ekranda (Playwright) görüldü; masaüstü ve RTL görsel kontrol yapılmadı (ar JSON-LD doğrulandı).

## Geo-Pages bölge listesi + çevrilmiş URL yolları (2026-12-02)
- Kurulumdaki ülke / bölge türü / bağlı il / bölgeler alanları tarayıcıda tıklanmadı; gerçek repo oluşturulmadı. Yalnızca birim testleri ve starter build'leri.
- AI ile bölge metni yazma ve Maps'te boş listede AI'ın 5 yer seçmesi canlı denenmedi.
- AI yokken taslak sayfa metni İngilizce ("Services in X"), sitenin diline çevrilmiyor; draft olduğu için yayında görünmüyor.
- Yol çevirisi yalnızca en, de, fr, es, pt-br, it, tr; diğer 18 dil İngilizce yol. Startup'ın `for-[slug]` sayfası çevrilmedi; startup yalnızca İngilizce olduğu için çeviriler derlemede denenmedi.
- Mevcut sitelerde template güncellemesi: sayfa dosyaları `[services]/` gibi klasörlere taşındı. Site eski dosyayı (ör. about.astro) düzenlemişse silinmez, yenisi de eklenir: aynı URL iki rota, güncelleme PR'ında elle bakılmalı. kadikoy test sitesinde denenmedi.
- `paths.json`'da olmayan bir bölüm klasörü derlemeyi "Missing parameter" ile durdurur; kodda koruma yok (AI Editor kuralı var).
- AI Editor ve Sayfalar ekranının çevrilmiş URL'de (`/tr/hizmetler/…`) doğru dosyayı açması yalnızca birim testiyle denendi, canlı önizlemede değil.
- 404 sayfasındaki dil değiştirici `/xx/404/` linkleri boş hedefe gidiyor (eskiden de böyle).

## Şablon kopyalama penceresi adım adım (2026-12-03)
- Pencere SEO uygulaması gibi oldu: solda adımlar (Site, Diller, Konum sayfaları), sağda tek adım, Geri/İleri. "Kopya oluştur" yalnız son adımda görünür.
- Canlıda (de) denendi: adım geçişleri, Geri/İleri görünürlüğü, Geo kutusu açıkken yer girilmezse buton kapalı.
- Denenmedi: gerçek bir kopya oluşturma (GitHub'da depo açmamak için), dar ekranda (mobil) yatay adım şeridi, boş ad ile gönderince ilgili adıma geçme (`invalid` olayı).

## Geo-Pages yerleri ülke verisinden (2026-12-03)
- Veri: `@countrystatecity/countries` (dr5hn/countries-states-cities-database, ODbL; NOTICE dosyaları pakette). Ülke listesi: resmi dili en/de/fr/es/pt/it/tr ya da Arapça olan 136 bağımsız ülke + Diğer (Porto Riko, Hong Kong gibi bağlı bölgeler çıkarıldı). `/api/geo` il/eyalet ve ilçe/şehir verir.
- Canlıda (de) denendi: TR seçince il listesi; İlçe seçiliyken İstanbul → 40 ilçe, hepsi seçili, tek tek kaldırılabiliyor; İl seçince 81 il onay kutusu; Select yazıları doğru (değer değil etiket).
- Denenmedi: gerçek kopya oluşturma (100 yerle sayfa yazımı, AI süresi), 100'den uzun liste (Texas 1019 şehir: boş başlar), mahalle/county gibi verisiz seviyelerde yazı kutusu, MapsWizard/MapsChat yeni ülke listesiyle.
- Bilinen: FR/IT/ES/GB devlet listeleri karışık (bölge + il aynı listede); `type` ile süzmek sonraki iş. Varsayılan il ilk sıradaki (Adana), işletmenin şehri değil.

## Geo-Pages ülke ve il alanı combobox + bayraklar (2026-12-03)
- Ülke ve il/eyalet alanı artık aranabilir combobox (Bejamas `combobox`, `@data-slot/combobox`). Ülkeler admin dilinde ada göre sıralı, "Diğer" en sonda.
- Bayraklar: `public/flags/*.svg`, flag-icons 7.6.0 (MIT, lisans `public/flags/LICENSE.txt`); "Diğer" için kendi küre ikonumuz `other.svg`.
- Canlıda denendi (Almanca arayüz): "Türk" yazınca Türkei çıkıyor, seçince bayrak ve iller geliyor; "İstan" → İstanbul → 40 ilçe seçili; Escape sadece listeyi kapatıyor; pencere 600px kalıyor.
- Denenmedi: klavyeyle (ok tuşları/Enter) seçim, mobil ekran, karanlık olmayan tema, açık listede pencerenin kaydırılması.
- Açılınca arama kutusu boşaltılıyor (kütüphane yazılı metne göre süzüyor, yoksa sadece seçili ülke görünürdü); seçili ad placeholder olarak kalıyor.

## Londra ilçeleri (2026-12-03)
- Veride Londra'nın 32 borough'u İngiltere'nin ayrı "state"leri, London (LND) altında sadece "City of London" vardı. `places.ts` artık borough'ları state listesinden çıkarıp London'ın yerleri olarak veriyor (33 yer). Canlıda denendi: GB → London → 33/33 seçili.
- Denenmedi/açık: Cobham, Weybridge gibi Londra dışı Surrey kasabaları bu listede yok (Pimlico gibi siteler onları "Greater London" altında gösteriyor). Manchester, Birmingham gibi metropolitan district'ler hâlâ ayrı state olarak duruyor; bölgelere (Central/East London) gruplama yok.

## İngiltere boş bölgeleri GeoNames ile (2026-12-03)
- countries-states-cities verisinde 0–2 yer olan İngiltere bölgelerine (Liverpool, Coventry, Bristol, Leicester, Hull, Dundee, Shetland… 13 bölge) GeoNames GB.txt'ten yerleşim yerleri eklendi: `src/lib/gb-places.json`, yeniden üretmek için `node scripts/gb-places.mjs <GB.txt ve admin2Codes.txt klasörü>`.
- Lisans: GeoNames CC-BY 4.0, kaynak gösterilmeli. Şimdilik sadece kodda ve burada yazıyor; admin arayüzünde kaynak notu YOK (eklenmeli).
- /api/geo isteği `v=3` ile gidiyor: tarayıcılar cevabı 1 gün saklıyor, liste değişince v artırılmalı (Londra "hala boş" görünmesinin sebebi buydu).
- Canlıda denendi: GB → Liverpool 54/54, London 33/33. Shetland 180 yer (>100, hiçbiri seçili gelmiyor).
- Denenmedi: GeoNames'te admin2 adı eşleşmeyen bölgeler (Brent, Hackney gibi borough'lar artık London altında; Kuzey İrlanda/İskoçya/Galler "country" satırları boş kalıyor).

## Birden fazla il/kontluk (2026-12-03)
- İlçe/şehir düzeyinde il seçici artık "ekle": her seçilen il kendi grubu olarak eklenir (başlık, n/toplam, Tümü/Hiçbiri, × ile kaldır), altında yerleri. 100 sınırı tüm gruplar üzerinden. Sunucuya `places: [{name, parent}]` gidiyor; her sayfanın `parent`'ı kendi ili, aynı ad iki ilde varsa ikincinin slug'ına il eklenir.
- İngiltere listesinden England, Scotland, Wales, Northern Ireland satırları çıkarıldı (yer yoktu; altlarındaki council/district'ler zaten ayrı ayrı listede: Glasgow, Belfast…). /api/geo `v=4`.
- Canlıda denendi (GB): Aberdeen (ilk il kendiliğinden) + Manchester + Liverpool → 73/73, × ile kaldırma, pencere 600px, Scotland artık listede yok.
- Denenmedi: gerçek kopya oluşturma (dosyalar ve slug'lar sadece birim testte), MapsWizard/MapsChat (düz liste gönderiyor, değişmedi), AI ile yeniden yazımda farklı illerin istemi, klavyeyle ekleme.

## İl grupları açılır-kapanır (2026-12-03)
- Her il grubu Bejamas Collapsible (`ui/collapsible`, `@data-slot/collapsible`): başlıkta ok, il adı, n/toplam, Tümü/Hiçbiri, çöp kutusu. Yeni eklenen açık gelir, öncekiler kapanır. Gruplar sonradan eklendiği için index.astro'daki küçük modül script `geo:collapsible` olayıyla bağlıyor.
- İl alanının solunda + ikonu (Ekle butonu kaldırıldı: combobox seçince zaten ekliyor). Çöp kutusu global `text-destructive` renginde.
- Canlıda denendi: Ekle listeyi açıyor, London eklenince Aberdeen kapanıyor, London açık; ok ile aç/kapa çalışıyor; 42/42.
- Denenmedi: klavyeyle aç/kapa, mobil genişlikte buton sığması.
- (2026-12-03) Başlangıçta ilk il (Aberdeen, Adana…) artık kendiliğinden eklenmiyor: liste boş başlar, "en az bir yer seç" uyarısı görünür ve Kopya oluştur kapalı kalır. Canlıda denendi (US → Texas eklenince 0/1019, >100 olduğu için seçili gelmiyor).

## Varsayılan dil önekli sitelerde `/` 404 (2026-12-03)
- Kopyalarken "varsayılan dili de önekle" seçilince (`prefixDefaultLocale: true`) sayfalar yalnız `/en/…` altında üretiliyordu, `/` 404 veriyordu (AI Editor önizlemesi `/` açınca "sprung a leak"). Business starter'daki çözüm dental, repair, startup starter'larına da kondu: önek açıkken `/` varsayılan dile yönlendirir (static build'de meta refresh).
- Denendi: üç starter'da `pnpm build`, önek açık (dist/index.html → /en/ yönlendirme) ve kapalı (tam ana sayfa).
- Denenmedi: AI Editor önizlemesinde (dev server) `/` → `/en/` yönlendirmesi; daha önce oluşturulmuş siteler (ör. repair-services-site) düzeltmeyi kendiliğinden almaz.

## Repair starter: "Locations" linki iletişime gidiyordu (2026-12-03)
- Mega menü (About us → Useful links) ve footer'daki "Locations" linki 8 dilde `/contact/` idi; artık `/locations/` (tr: `/tr/bolgeler/`). Build'de doğrulandı.
- Geo-Pages kapalı kopyalanan sitede `dropGeoPages` artık `site/*.json` içindeki `/locations/…` linklerini de siliyor (yoksa 404 olurdu). Test var.
- Denenmedi: canlı AI Editor'da tıklama; daha önce oluşturulmuş siteler (ör. arac) eski `/contact/` linkiyle kalır. Geo kapalıyken silinen site json yeniden 2 boşlukla yazılır (biçim değişebilir).

## aracc'ta bulunan hatalar (2026-12-03)
- Repair starter Hizmetler sayfasındaki kart linkleri dile çevrilmiyordu (`/services/carpentry/` → 404); artık `href(locale, …)` (`/tr/hizmetler/carpentry/`). "Explore" yazısı da site metninden (`services.explore`, TR "Keşfet").
- Bir dilde yayında konum sayfası yoksa `/locations/` index'i üretilmiyor; o dilde mega menü ve footer'daki Konumlar linki gizleniyor, "Bölgeler" bandındaki link ve posta kodu formu iletişime gidiyor. aracc kopyasında derlendi: TR sayfalarda `/tr/bolgeler/` linki kalmadı, EN'de var.
- CMS: Site koleksiyonu listesinde "[object Object]" görünüyordu: `z.record` alanı (`nav`) "string" sanılıp başlık seçiliyordu. `pickPrimary` artık örnek değeri metin olmayan alanı atlıyor (site → tagline). Test var.
- Denenmedi / kalan: kırıntılardaki "Home", "Services" yazıları hâlâ İngilizce (site json'da anahtar yok); hizmet slug'ları çevrilmiyor (`/tr/hizmetler/carpentry/`); aracc gibi önceden oluşturulmuş siteler starter düzeltmelerini kendiliğinden almaz.

## Menü üstüne gelince açılmıyordu (2026-12-03)
- Repair starter menülerinde `type` alanı (header'ın mega paneli seçtiği anahtar) diğer dillerde çevrilmişti ("acil durum", "hakkında"…), bu yüzden EN dışındaki dillerde mega paneller hiç basılmıyordu. 7 dilde İngilizce anahtara döndü; dental starter'da da ar/de/fr "mega" çevrilmişti, düzeldi. Starter menülerinde `type`'ların EN ile aynı kalmasını bekleyen test eklendi.
- aracc kopyasında TR menü düzeltilip derlendi, Hakkımızda üstüne gelince panel açıldı (Playwright).
- Denenmedi: AI'ın yeni bir dile çeviri yaparken `type`'ı yeniden çevirmesini engelleyen bir kural yok; test sadece starter verisini koruyor.

## Dil değiştirici ve kontrol (2026-12-03)
- Dil değiştirici, sayfanın o dilde olmadığı (ya da taslak olduğu) durumda artık o dilin ana sayfasına gidiyor (önce `/tr/bolgeler/adalar/` gibi 404'e gidiyordu). `translations()` taslakları saymıyor. kit + 4 starter.
- `cms/scripts/linkcheck.mjs`: build edilmiş sitedeki kırık iç linkleri listeler. 4 starter ve aracc: 0 kırık.
- aracc yerel kopyası Playwright ile: EN adalar → TR tıklayınca /tr/, TR'de 7 mega panelin hepsi hover'da görünüyor.
- (2026-12-03) Düzeltmeler aracc'a push edildi (ce6e99f) ve canlı AI Editor önizlemesinde Playwright ile denendi: TR'de 6 menü + Tüm İşlemler hover'da açılıyor; EN adalar'da TR seçilince /tr/'ye gidiyor; önizlemede /, /tr/, /en/'den başlayarak 44 iç sayfa tarandı, 404 yok (deneme için /tr/bolgeler/adalar/ 404 verdiği doğrulandı).

## Repair starter: leftover English in other languages (2026-12-03)
- Breadcrumb Home/Services, area card "Repairs in", "All our services", "All services", "All {service}" in the Repairs mega, "Something else", carousel buttons and the rating label now come from `site/<lang>.json` → `common` (8 languages, English fallback). Lambeth TR FAQ answer was half English; translated.
- Geo-Pages drafts (`writeLocationPages`) are written in the folder's language (en, tr, de, fr, es, pt, it, ar; others English). Test in areas.test.ts.
- aracc: same fixes pushed (5b2f2e3, b2d8474); 55 TR area drafts rewritten in Turkish. Service pages "X in area" label also translated (found by crawling the live preview).
- Not checked: the other three starters may still have English breadcrumbs; the German/French/Italian copy was not reviewed by a native speaker; sites created before this keep English drafts in non-English folders.

## Translated entry URLs (urlSlug) (2026-12-03)
- An entry may set `urlSlug:` in its frontmatter; `/tr/hizmetler/heating/` becomes `/tr/hizmetler/isitma/`. File names stay English and shared; `localizePath`/`canonicalPath` in `kit/i18n/languages.ts` translate the slug, so links (`href`), menus, hreflang and the language switcher keep working. All 4 starters got urlSlugs for de/fr/es/pt/it/tr (from the title); Arabic keeps the English file name; location pages keep the place name.
- Fixed with it: the language switcher's page check (`hasPage`) never matched dynamic routes (regex escaped after substitution), so on entry pages it sent every language to its home page. Layouts now pass the page's translations to the switcher via `Astro.locals.translated`; the 404 page links each language's home.
- AI Editor prompt: new non-English entries get a urlSlug, existing ones are never changed. SEO panel reads urlSlug as the slug.
- aracc: pushed (see its log); 14 Turkish entries got urlSlugs.
- Not checked: changing a urlSlug later has no redirect from the old URL; the Pages/Collections screens in the CMS still show the file name as the entry slug; startup's `/for-<slug>/` pages are not translated.

## Studio: kenar çubuğu ve sohbet daraltma (2026-12-03)
- Canlıda denendi (1440px): sol site menüsü "Kenar çubuğunu gizle" ile 48px'lik şeride iner, sohbet "Sohbeti gizle" ile kapanır; önizleme 824px → 1392px. Yenileyince durum korunuyor (localStorage), geri açma düğmeleri çalışıyor.
- Denenmedi: 1024–1100px arası dar masaüstü; mobilde (lg altı) sohbet daraltma düğmesi bilinçli olarak gizli.

## repair-services-sited: TR mega menü açılmıyordu (2026-12-03)
- Neden: site 3 Aralık 14:09'da, şablon düzeltmesinden (7b560b3, 16:22) önce oluşturuldu; `menus/tr.json` içindeki `type` anahtarları Türkçeye çevrilmişti ("hakkında" vb.), SiteHeader mega paneli İngilizce anahtarla eşliyor.
- Düzeltme: sitede `type` değerleri İngilizceye döndürüldü (ed2c08a). Canlı önizlemede TR "Hakkımızda" mega paneli açıldı.
- Aynı düzeltme yanlışlıkla eski klonla `repair-services-site` deposuna da gitti (50b727d); o sitede de aynı hata vardı, zararsız.
- Denenmedi: 16:22'den önce oluşturulmuş başka siteler aynı sorunu taşır; şablon güncellemesi (PR) dosya elle değiştirilmediyse düzeltir.

## repair-services-sited: TR adresler İngilizce kalıyordu (2026-12-03)
- Neden: site urlSlug özelliğinden (bb22db1) önce oluşturuldu; şablon kodu ve içerikteki `urlSlug` satırları yoktu.
- Düzeltme (0ff0fe8): şablon güncellemesi planındaki 19 kod dosyası (elle değiştirilmemişler) + manifest yeni sürüme; 14 içerik dosyasına şablondaki `urlSlug`, site/*.json'a eksik `common` anahtarları (var olan metne dokunmadan). Yerelde build 45 sayfa, kırık link 0, englishcheck dist/tr 0.
- Canlıda denendi: /tr/hizmetler/ kartları /tr/hizmetler/isitma/ gibi; Aletler → /tr/hizmetler/aletler/, kırıntı "Ana sayfa › Hizmetler › Aletler", hreflang en=/en/services/appliances/.
- Eksik ürün tarafı: Yapılandırma'daki şablon güncellemesi içerik dosyalarını taşımıyor; eski sitelere urlSlug ve yeni site metni anahtarları bu yolla gelmez. Kullanıcının elle eklediği konum sayfalarında (ör. adalar) urlSlug yok, adresleri dosya adıyla kalır.

## Yapay zekâ editörü: tam tur (2026-12-04)
- Canlıda (repair-services-sited, /tr/) tek tek denendi, hepsi commit + geri al ile temizlendi: metin düzenle + Yayımla; "Diğer dillere çevir" ile metin (tr + en.json birlikte); görsel değiştir (medya seçici, çok yer seçimi); Seçim + sohbet önerisi → Uygula → Geri al; Bileşenler (+ EmergencyCta) → Geri al; Katmanlar; Geçmiş (eski sohbeti açma); Yeni sohbet; Medya ekle (görsel ekli mesaj); Geri bildirim (işaretle → Tamam); Önizleme ayarları; Anında; cihaz genişlikleri; adres çubuğu; Kod ve Yönetim görünümü.
- Düzeltilen hatalar:
  - Yayımla "5 dosyada bulundu": aynı metin birçok girdide (servislerin "Aynı gün"ü) → sayfanın gösterdiği girdi seçiliyor (`entryOf`, route.ts, testli).
  - Anında: sayfa hiç çizilmiyordu (`Textarea.astro: Unexpected token`). Go derleyicisi `<textarea>{value ?? <slot />}</textarea>` içindeki JSX'i derlemiyor → `rawTextSlots` (instant-paths.ts, testli).
  - Anında: fontlar CORS'a takılıyordu (sandbox iframe origin null) → fontlar data URL olarak gömülüyor (instant.ts).
  - Görsel değiştir: /tr/ sayfasında varsayılan işaretli dosya en.json idi → sayfanın dilindeki dosya (tr.json) ve sayfanın girdisi önce.
  - Şablon (repair starter + iki site): iletişim formu "Phone number"/"Email address" her dilde İngilizceydi; `meta.locale` her dilde en_GB; de "Service" → "Leistung", it "Home" → "Pagina iniziale"; arama düğmesinin aria-label'ı kod parçası (`$<bdi …>{s.phone}</bdi>`) gösteriyordu; logo etiketi "home" İngilizceydi. englishcheck Phone/Email/Name/Message/Send/Submit kelimelerini de yakalıyor.
- Denenmedi: "Yayına al" (Cloudflare deploy, gerçek yayın, bilerek basılmadı); bileşen sürükle-bırak (yalnız + ile ekleme denendi); yeni görsel yükleme (yalnız kütüphaneden seçme); diğer üç şablonun form etiketleri ve meta.locale'i; de/fr/es/pt/it/ar çevirileri anadil kontrolünden geçmedi.

## Yapay zekâ editörü: paylaşılan bileşende seçili öğe (2026-12-04)

Hata: /tr/hizmetler/cati-kaplama/ sayfasında footer'daki "Bize ulaşın" seçilip "ikon ekle" istenince yapay zekâ SiteFooter.astro'yu hiç görmedi ve "yapamadım" dedi. Önizlemede `data-astro-source-file` yok. Tahmin yalnızca rotanın doğrudan import'larına bakıyordu, oysa footer Layout'un içinde. Metin bir değişkenden geliyor (`{t.actions?.contact}`), bu yüzden metinle eşleşme de olmadı.

Düzeltme:
- import'lar 3 seviye derinliğe kadar taranıyor (en fazla 40 dosya);
- bileşen, öğenin ve en yakın 4 atasının class listesiyle eşleştiriliyor (`renderingComponents`, `context`).

Canlıda denendi:
- footer "Bize ulaşın" → SiteFooter.astro'ya `lucide:phone` ikonu eklendi, önizlemede svg göründü, Geri al çalıştı;
- üst çubuktaki telefon `<bdi>` (aynı işaretleme 8 dosyada var) → SiteHeader.astro'yu doğru satırda düzenledi; Vazgeç ile commit edilmedi.

Denenmedi:
- class'ı olmayan ve atalarının class'ları da başka bileşenlerle aynı olan öğe;
- `@/` dışındaki import takma adları (çözülmüyor);
- aracc sitesinde.

## Kendi işletmen için şablondan site (2026-12-04)

Ne değişti:
- `/` sohbeti Maps bağlantısı olmayan mesajda önce soruyor: "Bu iş için site kur" mu, "Google Maps'te bu tür işletmeleri bul" mu. Alt çiplere "Şablondan site oluştur" eklendi.
- "Site kur" yolu: işletme kartı → hizmetler (AI önerisi) → şablon → diller → onay. Maps'in tek işletmelik yolunu kullanıyor (`manualPlace`).
- `/sites` şablon diyaloğunda isteğe bağlı "İşletme" adımı var, "Hizmetleri öner" düğmesiyle.
- Elle girilen işletmede AI istemi "Google" demiyor, puan uydurmuyor.
- `/api/maps/services` uç noktasındaki Ajans planı şartı kaldırıldı (kendi siteni kuran herkes kullanıyor; AI maliyeti).
- Sohbet artık Maps kapalıyken de açılıyor; Maps seçenekleri yalnız `mapsEnabled() && plan.clients` ise görünüyor.

Canlıda denendi (/api/templates POST'u tarayıcıda yakalandı, gerçek depo açılmadı):
- sohbet: "buzdolabı tamirci web sitesi oluştur" → seçim → işletme kartı (iş alanı "buzdolabı tamirci" önceden dolu) → Türkçe hizmet önerileri → Repair Services Starter → Türkçe önerildi → onay. Gövdede `business.manual: true`, `settings` doğru.
- diyalog: İşletme adımı, Türkçe "Hizmetleri öner", Kopya oluştur. Gövde doğru.

Düzeltilen:
- hizmet önerileri İngilizce geliyordu (tarayıcı dili kullanılıyordu); artık yönetim dili kullanılıyor;
- İngilizce tarayıcıda ülke yanlış tahmin ediliyordu; artık yönetim dilinin ülkesi kullanılıyor;
- soru metinleri tekil/çoğul nötr yapıldı.

Denenmedi:
- AI'nın elle girilen işletmeyle şablonu gerçekten yeniden yazması: gerçek depo açılmadı.
- WhatsApp ülke kodu telefonun "+" ile başlamadığı durumda tahmine dayanıyor. Diyalogda site dili İngilizce bırakılırsa Türk numarasına 1 eklenir.
- Maps kapalı ortamda sohbet.
- Türkçe/İngilizce dışında `guessField`.
- Mevcut bir siteyi baştan başka işe çevirme ("siteyi yeniden yaz") yok.

### Sohbette adım adım işletme soruları (2026-12-04)

Ne değişti: tek işletme formu kaldırıldı. Sırasıyla tek tek sorulan sorular: iş alanı → ad → hizmetler → kısa açıklama → telefon → e-posta → adres. Kartlar Maps'tekiyle aynı (ilerleme çubuğu, Geri/Atla/İleri). İş alanı, ad ve açıklama için AI önerisi geliyor: `/api/maps/services` uç noktasına `kind` alanı eklendi (`fields`, `names`, `descriptions`).

Canlıda denendi: tüm akış, Geri, Atla. POST yakalandı, gövde doğruydu (`whatsapp` 90…, `country` tr).

Düzeltilen:
- İlk kartta öneriler İngilizce geliyordu; artık yönetim dili kullanılıyor.
- Geri'ye basınca seçilen hizmetler, elle yazılan hizmetler ve ad kayboluyordu.
- Tahmin edilen iş alanı artık seçili geliyor.

Denenmedi:
- Ad önerileri hizmet seçimine göre yeniden isteniyor; her Geri'de bir AI çağrısı daha yapılıyor.
- Ad ve açıklama önerilerinin uydurma bilgi içermediği yalnızca birkaç örnekte kontrol edildi.

### Sohbet: öneriler önceden, konum sayfaları soru kartı (2026-12-04)

Ne değişti:
- İş alanı, ad, hizmet ve açıklama önerileri kart açılmadan isteniyor.
- Öneriler henüz gelmediyse kartta soluk, yükleniyor görünümlü satırlar çıkıyor (`ClarifyingQuestions` `loading`).
- Konum sayfalarındaki eski form kaldırıldı. Yerine soru kartları geldi:
  - eklensin mi;
  - ülke (yalnız bilinmiyorsa);
  - düzey;
  - üst bölge;
  - yerler.

Canlıda denendi:
- Alan, ad ve açıklama kartlarında seçenekler anında geliyor. Hizmetler yaklaşık 2 sn sürüyor, bu sürede yükleniyor satırları görünüyor.
- Geo kartlarında Evet → İlçe → "Hangi il?" İstanbul → yerler (Kadıköy + elle yazılan Moda, Fenerbahçe) seçildi. POST gövdesi `{country:"TR", areaType:"ilce", parent:"İstanbul", places:[…]}` geldi.
- Hayır → onay ekranı; Geri'ye basınca Hayır seçili kalıyor.

Düzeltilen: "Hangi İl?" büyük harfle yazıyordu, artık "Hangi il?" (Almanca hariç küçük harf).

Denenmedi:
- Maps (çok işletmeli) akışında geo kartları.
- Ülkenin bilinmediği durumdaki ülke kartı.
- Açıklama önerileri artık hizmetler seçilmeden, yalnızca ad ve alanla isteniyor; seçilen hizmetlere daha az değinebilirler.
- Geo kartı sorulana kadar ilerleme sayısı 10/10 gösteriyor, Evet denince 13'e çıkıyor.

### Sohbet: tüm öneriler tek istekte (2026-12-04)

Ne değişti: `/api/maps/services` uç noktasına `kind: "all"` eklendi. Tek AI çağrısı alanları, adları, hizmetleri ve açıklamaları birlikte getiriyor (`src/lib/suggestions.ts`, testli). İstek mesaj yazılır yazılmaz, seçim kartı ekrandayken atılıyor. Açıklamalardaki `{name}`, seçilen adla değiştiriliyor.

Canlıda denendi ("laptop tamir"):
- İlk kartın seçenekleri, tıklamadan yaklaşık 2,5 sn sonra geldi.
- Ad, hizmet ve açıklama kartları 0 sn'de açıldı, iskelet satır çıkmadı.
- Açıklamada seçilen ad (PcFix) yerine oturdu.

Denenmedi:
- Alan kartına bambaşka bir alan yazınca yeni istek atılması.
- Maps hizmet kartında iskeletin elle eklenen seçeneklerin altında çıkması.
- `pnpm mutate`.

### Siteyi başka bir işe uyarla (2026-12-04)

Ne değişti:
- Yeni sayfa `/[owner]/[repo]/[branch]/rewrite` (yalnız admin). Girişi site ayarlarında, şablon güncelleme bandının altında.
- Sohbetteki kendi işletme kartları ortak `useOwnBusiness` hook'una taşındı. İlk kartta yazarken (700 ms sonra) öneri paketi isteniyor.
- `POST /api/.../rewrite`, `adaptToBusiness` ile metinleri, hizmetleri, blog yazılarını ve `settings/site.json`'ı yeniden yazıyor. Sonuç `gitupcms/rewrite/<ad>-<zaman>` dalına PR olarak gidiyor; ana dala yazılmıyor.
- Yorumlar (`testimonials.items`) olduğu gibi kalıyor (`keepReviews`).
- Site metinleri (`site/<dil>.json`, 30+ KB) AI'ya ~8 KB'lık parçalar halinde paralel gidiyor (`splitTexts`). Her parça bir kez yeniden deneniyor. Tek parça halindeyken tr metni iki denemede de bozuk JSON döndü.
- Parçalar da bozuk gelirse `repairJson` metin içindeki çıplak tırnakları ve hatalı ters bölüleri onarıp yeniden ayrıştırıyor (yalnız JSON.parse başarısızsa).
- Bekleme kartında yüzdeli ilerleme çubuğu var: %5 okuma, %5–90 yapay zekâ çağrıları (biten çağrı / toplam), %92 commit. Çubuk çağrı bittikçe adım adım ilerliyor, akıcı değil.

Canlıda denendi (repair-services-sited, "buzdolabı tamiri"):
- Kartlar ve öneriler çalıştı; ad kartı ~1,4 sn'de açıldı.
- PR açıldı: marka, telefon, WhatsApp, adres, hizmetler, konumlar ve yazılar değişti.
- Test PR'ları kapatıldı, dalları silindi.

Bilinen sınırlar / denenmedi:
- İşler bellekte tutuluyor; sunucu yeniden başlarsa iş ve ilerleme kaybolur.
- Eski hizmet sayfaları (ör. tesisat) silinmiyor, yeni işe göre yeniden yazılıyor. Slug'lar eski kalıyor.
- Konum sayfaları sorulmadan yeniden yazılıyor. Bir çalıştırmada en konumları "frontmatter değişti" diye eski kaldı.
- Atlanan telefon, e-posta ve adres eski değerini koruyor.
- Bir iş birkaç dakika sürüyor (bu testte ~8–10 dk).
- `e2e/rewrite.spec.ts` canlıya karşı çalışıyor; yalnız 400/401/404 durumlarını deniyor.
- Önizleme bağlantısı ve "İncele ve yayınla" tıklanmadı.

### Sohbet: tüm ilçeler listede, varsayılan dil sorulur (2026-12-05)

Ne değişti:
- Konum kartlarında yerler artık `/api/geo` verisinden geliyor (sites sayfasındaki eski Geo-Pages listesiyle aynı kaynak).
- "Hangi il?" kartı ülkenin tüm illerini listeliyor. İşletmenin adresindeki il önerilen olarak üstte ve seçili geliyor.
- İlçe düzeyinde "Hangi yerler?" kartı o ilin tüm ilçelerini listeliyor; il düzeyinde tüm illeri. En fazla 100 seçenek.
- Birden fazla dil seçilince yeni "Varsayılan dil hangisi?" kartı çıkıyor.

Canlıda denendi (kendi işletme, "Kadıköy, İstanbul"):
- İstanbul önerilen olarak seçili geldi.
- İstanbul'un 39 ilçesi listelendi.
- Varsayılan dil İngilizce seçildi ve POST gövdesine `defaultLocale: "en"` olarak gitti.
- POST isteği engellendi; gerçek site oluşturulmadı.

Denenmedi:
- Maps akışı (çok işletmeli) ve Türkiye dışındaki ülkeler.
- Adres il adını içermediğinde il kartının davranışı.
- Mahalle düzeyi; burada liste yok, eski örnekler gösteriliyor.
- "Hepsini seç" seçeneği yok; 39 ilçe tek tek işaretleniyor.

### Sohbet: tek adımda konum sayfaları, dil kartında varsayılan, scroll (2026-12-05)

Ne değişti:
- Konum sayfaları tek kartta, /sites diyaloğundaki gibi: aç/kapa, ülke, alan türü, il grupları, 3 sütunlu liste, sayaç ve "Tümünü seç".
- Dil kartında serbest metin kutusu yok. İşaretli her dilin satırında "Varsayılan" radio'su var; ayrı varsayılan dil kartı kaldırıldı.
- İskelet satırlar görünürken serbest metin kutusu gizleniyor.
- Scroll: `sr-only` input'lar konumlandırılmamış kaydırma kutusunun dışına taşıyor, pencereyi de kaydırıyordu. Kaydırma kutusuna `relative` eklendi; `scrollIntoView` yerine artık yalnız kaydırma kutusu kayıyor.

Canlıda denendi (kendi işletme, "Kadıköy, İstanbul"):
- Öneriler yüklenirken kartta metin kutusu çıkmadı.
- Dil kartında kutu yok, 2 Varsayılan radio'su var. Geçmişte "Türkçe (varsayılan), İngilizce" yazıyor.
- Pencere scroll'u bütün adımlarda 0 kaldı.
- Konum kartında İstanbul baştan ekli geldi; 40 ilçe listelendi.
- POST gövdesi `{name, parent}` biçiminde gitti. İstek engellendi, site oluşturulmadı.

Denenmedi / bilinen:
- 100 ve altındaki listeler tümü seçili başlıyor (/sites'taki gibi).
- Veride "İstanbul" de İstanbul'un ilçesi olarak geçiyor.
- Ülke seçici arama kutusu değil, liste.
- Maps akışı, Türkiye dışındaki ülkeler ve mahalle düzeyi.

## Sohbet: ülke bayrakları, yüzdeli oluşturma ilerlemesi, animasyonlu önizleme (2026-12-05)
- Ülke seçicide her seçeneğin ve seçili değerin solunda bayrak var. React `Select` seçenekleri artık isteğe bağlı `icon` alıyor.
- Site oluşturulurken satırda bir ilerleme çubuğu, yüzde ve adım metni gösteriliyor. POST `progressId` gönderiyor, istemci `GET /api/templates?progress=` adresini 2 sn'de bir soruyor. İlerleme kaydı bellekte tutuluyor ve 5 dk sonra siliniyor.
- Bekleme sırasında şablon görüntüsü yavaşça yakınlaşıp kayıyor ve üstünden bir tarama çizgisi geçiyor. İş bitince animasyon duruyor. `prefers-reduced-motion` açıksa animasyon yok.

Canlıda denendi:
- Bayraklar listede ve tetikte görünüyor.
- POST ve progress GET'i sahte yanıtla engellendi, gerçek repo açılmadı. Çubuk 12, 36 ve 60 yüzdeye çıktı. Animasyon oynadı ve hata gelince durdu.

Denenmedi / bilinen:
- Gerçek oluşturmada sunucunun gönderdiği yüzdeler.
- Sunucu yeniden başlarsa ilerleme kaybolur.
- İlk istekler %0 gösterebilir.
- Her şablonun tek görüntüsü var.
- Bayraklar lazy yüklendiği için liste ilk açılışta bir an bayraksız görünebilir.

## Alt hizmetler, hizmet URL'leri ve tek kaynaklı menü (2026-12-06)
- Şablon destekliyorsa sohbette "Alt hizmetler" kartı çıkıyor; POST gövdesine `business.subServices` gidiyor.
- Builder: hizmet dosya adı ve her dildeki URL'si yeni başlıktan üretiliyor, menü hizmetlerden yeniden kuruluyor, boş paneller kaldırılıyor. Menü editörü 3 düzey. repair-services-starter derleniyor.

Canlıda denendi: kart açıldı, öneriler geldi, geçmişte özet göründü, POST'ta alt hizmetler vardı (istek engellendi, repo açılmadı).

Denenmedi:
- Gerçek AI ile uçtan uca site kurulumu (yeniden adlandırma + menü senkronu).
- Kartın tam görünümü ve alt hizmet ekleme, Maps akışı, 3 düzeyli menü editörü, AI Editor önizlemesi.
- Arapça gibi Latin olmayan başlıklarda slug okunur olmaz; dosya adı korunur.
- Eski sitelere (ör. lapfix) geriye dönük uygulanmadı.

## Gerçek kurulum denemesi: tr + ar (2026-12-06)
- Test depoları (silinmedi): fuatcangnc/teknoatolye (düzeltme öncesi, tr/ar hizmetleri uyuşmuyordu), fuatcangnc/beta-bilgisayar-servisi (düzeltme sonrası).
- Düzeltmeden sonra tr ve ar'da her dosya aynı hizmeti taşıyor, alt hizmet sayısı eşit, menüde ölü /locations/ yok.
- Alt hizmetler kartı: ekle, işaret kaldır denendi. Menü editörü 3 düzeyi gösterdi.

Denenmedi:
- Maps akışı ve Maps'te alt hizmet önerileri.
- AI'nın dil eşleştirmesini her zaman doğru yapıp yapmadığı (tek başarılı kurulum), yeniden deneme sıklığı.
- Çok dilli kurulum bir AI çağrısı kadar uzadı.
- Arapça başlıklarda URL slug'ı Latin (tr) kalıyor; alt hizmet anchor'ları sub-n.

## Add location pages to a built site (Dec 6, 2026)
Tried live on beta-bilgisayar-servisi (tr + ar, 3 Istanbul districts): the card, percent progress, a pull request (#1) with 6 pages, menu and footer links under About. Not tried:
- Merging the pull request and the site build/preview with the new pages (the PR was not merged).
- The "add more places" case on a site that already has location pages (only the unit test covers keep/skip).
- A template without a footer `columns` (astro-tailwind-business-starter): the link only goes under the Company menu.
- Chat location card after it moved into GeoPagesCard (only seen through the new page, the chat itself not clicked again).
- Same-name places in different provinces: the second is skipped (slug clash).
- Jobs live in memory: a server restart loses a running one and leaves its branch without a pull request.

## New-entry language picker (Dec 6, 2026)
Tried live on beta-bilgisayar-servisi: the select starts on astro.config's defaultLocale; a service saved into services/ar/, a post into posts/tr/, a location into locations/ar/ and locations/tr/; no leave-page warning after a save; one locale shows no select but still writes into its folder (posts/tr/); a flat site (no locale folders) shows no select and writes posts/<name>.md. The single-locale case was also tried on a real Turkish-only repo (fuatcangenc/deneme-servis, built through the chat with the new test GitHub account): no select, path shows services/tr/, saved to services/tr/anakart-onarimi.md, redirected to the edit page with no leave warning. The flat-site case was only tried by rewriting the page's `locales` prop. Test files on beta-bilgisayar-servisi were deleted afterwards.

## Home screen without heading + live build preview (Dec 17)
The start screen is only the composer with the three chips. While a template installs the chat narrows and the right side shows a Figma-style skeleton with four labelled cursors (BuildPreview.tsx, buildAnimation.ts). Tried live on app.gitupcms.com with the create POST held open: skeleton blocks, selection boxes and cursors render and move. A real build to the end was not watched with the animation because the test account is on the Free plan (1 site); the failed case (402) falls back to the plain chat. The "320 × 48" size labels are fixed decorative values.

## Live build preview sits on the chosen template's own screenshot (Dec 17)
- During a template install the right panel shows the template's real preview image (`public/templates/<id>.png`, 16:9, first screen only) with the cursors and blue selection boxes on top; box positions are per template (`TEMPLATE_BLOCKS` in `buildAnimation.ts`, % of the image). Unknown template or image error → old skeleton blocks.
- Tried live (Dental Clinic Starter, POST held open so no repo was made): boxes land on the top bar, hero image and hero text. The other three templates' box positions were measured from their PNGs but not watched live.
- The two-panel home layout (chat left, preview right) is also part of this change set.

## Live build preview is a progress-driven mock page, not a PNG (Dec 17)
- The right panel draws a mock of the chosen template's home page (Startup, Astro business, Dental, Repair, generic fallback) filled with the real business (name, description, services, phone, email, address, languages). The real progress (`step` + `percent` from `GET /api/templates?progress=`) decides which section is active; text is typed by percent; the selection box and cursors follow the active section. Done → full page, no cursors.
- Tried live on Repair Services Starter with the POST held open and the progress endpoint stubbed (repo → copy → writing 15–90 → upload): at 45% the hero title and search bar were being typed, box on the hero. Cards/footer stages and the other four mock layouts were not watched live; no real repo build was run for this change.
- Note from that test run: my script typed the phone number into the business-name question, so the mock showed it as the brand (test input slip, not a bug).

## Live build preview mocks look like the real templates (Dec 17)
- Each template's mock now uses its own colours/fonts/layout (Startup, Astro business, Dental, Repair) and fills blanks with the template's sample content; cards fill one by one during the writing stage, footer at upload; cursors stay inside the active section.
- Tried live on Repair Services Starter (POST held open, progress stubbed): at 30% header, banner and hero were typed with the cards already holding sample text; at 92% hero, cards and footer were full and the box sat on the footer. The other three mocks were not watched live. In my test the hero showed the business name and the one-sentence description as two lines (test input), and the reference PNGs were not readable by OpenCode, so layouts come from each template's CSS/components.

## Live build preview shows the real template demo page (Dec 17)
- `pnpm demos` (cms/scripts/build-demos.mjs) builds each template with base `/demo/<id>` and copies only the default-language home page + its assets to `cms/public/demo/<id>/` (≈6.5 MB total, committed; scripts removed). BuildPreview shows it in a same-origin iframe, scrolls to the active section, and the animator (`demoAnimate.ts`) types the business's content into the real text nodes; box and cursors sit on the real elements' rects. Mocks were removed (only the generic fallback stays if the iframe fails).
- Tried live (progress stubbed, POST held open): Repair at 15% and 90% (hero, then service cards with the box on a real card) and Dental at 10% and 90% (logo box, then cards). Content swaps could only be seen for brand/name: my script left services/phone/sentence empty, so the template's own sample text stayed there by design. Startup and Astro business demos were not watched live. No real repo build was run; re-run `pnpm demos` after a template changes.

## Live build preview rewritten like the reference screencast (Dec 17)
- `demoBuild.ts`: time-driven build-up of the real demo page (grey image boxes → image, typed text in selection boxes with handles + size labels, ~8 cursors, continuous scroll). Percent only caps how far it may go; after finish the rest completes in ~1.2s.
- Checked live on Repair with stubbed progress (frames match the video). Not watched: a real un-stubbed build; other three templates live (browser-checked by the agent only). Long stalls at one percent slow typing down.

## Build preview starts at the top of the default template (Dec 18)
- `demoBuild.ts`: animation lead over real progress capped at ~3% of elements, catch-up max 12 elements/s, page reset to top on each start, scrolls only when the built element leaves the view.
- Checked live (Astro business default, stubbed progress): starts on the hero with boxes/cursors at 0–2%. Not watched: a real un-stubbed build; the other three templates live. At a long stall at 15% the preview still drifts down to the Services section.

## Build preview follows the chosen default language (Dec 18)
- `build-demos.mjs` now builds every locale of each template (`public/demo/<id>/<locale>/index.html`, +~14 MB); `demoUrl()` in `demoBuild.ts` picks the demo for the default language, falling back to the base (default-language) demo.
- Checked live: Astro business with Turkish as default → iframe `/demo/astro-tailwind-business-starter/tr/index.html`, Turkish menu/hero. Not watched: other templates/locales live (only Astro tr); startup-template has no locales (base demo only).

## Build preview hero keeps the template's own heading (Dec 18)
- `demoAnimate.ts`: the raw one-sentence description is no longer typed into the hero `<h1>` (it was untranslated and overflowed); only the example brand inside the h1 is replaced by the business name.
- Checked live (Astro, English, a long description given): h1 stays "We help your business grow with confidence". Not watched: the Turkish hero with a description, other templates.

## gitupcms.com yeni site (site/, Dec 19)
- Henüz S3/CloudFront a yüklenmedi; kullanıcı onayı bekleniyor. Yükleme --delete olmadan yapılmalı (docs-site/ ve blog/ korunur). Yedek: backups/gitupcms-marketing-2026-12-19/.
- Yalnız masaüstü/mobil ekran görüntüsü ve build (103 sayfa) denendi; tüm alt sayfalar tek tek gözle bakılmadı. for-startups sayfası bilerek "startup" kelimesi içerir.

## gitupcms.com Cloudflare/R2'ye geçti (Dec 19)
- gitupcms.com + www artık R2 kovası `gitupcms-website`'ten yeni siteyi sunuyor (new.gitupcms.com önizleme adresi de duruyor). DNS Cloudflare'de; app.gitupcms.com Lightsail'de kalıyor.
- Sonu `/` ile bitmeyen adresler (`/features`) 404; `/klasor/` → `index.html` Transform Rule ile çözülüyor (yalnız `/` ile biten yollar).
- docs.gitupcms.com → gitupcms.com/docs/ (301, Redirect Rule). Eski docs sayfa yolları tek sayfaya gider.
- Test edilmedi: gelen mail akışı (MX/DKIM Cloudflare'de aynı kayıtlarla), hız sınırı/ön bellek kuralları eklenmedi, eski CloudFront/S3 duruyor (silinmedi).
- Güncelleme: `site/dist` yeniden yüklenir (`/tmp/up.sh` ile wrangler r2 object put), `--delete` yok.

## Dec 19: önizleme DNS'i, docs bucket, arayüz taşmaları
- `*.preview.gitupcms.com` A kaydı Cloudflare'e yeniden eklendi (DNS only, 63.187.156.78); önizleme iframe'i canlıda açılıyor.
- **Risk:** Caddy'nin `*.preview` sertifikası Route53 DNS-01 ile yenileniyor, ama DNS artık Cloudflare'de. Sertifika ~Şub 2027'ye kadar geçerli, yenileme ~Oca 2027'de başlar; Caddy'ye Cloudflare DNS eklentisi + token (kullanıcı verir) ya da `_acme-challenge` CNAME yönlendirmesi gerekir. YAPILMADI.
- `docs.gitupcms.com` eski 53 sayfalık docs, `gitupcms-docs` R2 bucket'ında; `_..CyTBY2ad.css` WAF 403 verdiği için `_dots.CyTBY2ad.css` olarak yeniden adlandırıldı (52 HTML düzeltildi). Yeni özellik docs'ları sadece gitupcms.com/docs/ altında (durum kodu ile doğrulandı, sayfalar satır satır okunmadı).
- Medya detay paneli: yatay taşma giderildi, panel kompakt; alt kısımdaki DETAILS bölümü bu pencere yüksekliğinde hafif kayabiliyor (overflow-y-auto güvenlik ağı). Liste satırları "..." ile kısalıyor. Canlıda (app.gitupcms.com) doğrulandı; localhost:4321 dev sunucusu takılı olduğu için orada denenmedi.
- AI Editor: sekme (Preview/Admin/kod), Admin iframe yolu ve cihaz boyutu `@nanostores/persistent` ile localStorage'da (repo/branch bazlı anahtar, `visual/viewStore.ts`); F5 sonrası Admin→Media canlıda doğrulandı. Preview sekmesindeki seçili yol ve cihaz boyutu ayrıca denenmedi.

## Dec 19: siteler R2'den Workers Static Assets'e taşındı
- `gitupcms.com`, `www` → Worker `gitupcms-website` (`site/wrangler.jsonc`, `cd site && pnpm build && npx wrangler deploy`). `docs.gitupcms.com` → Worker `gitupcms-docs` (`site/legacy-docs/wrangler.jsonc`; dosyalar `backups/.../docs-site` kopyası, `_..CyTBY2ad.css` → `_dots` yeniden adlandırılıp HTML'ler sed ile düzeltilmiş halde `public/` klasöründe; o klasör repoda yok, yedekten yeniden üretilir).
- R2 custom domain'leri kaldırıldı; `new.gitupcms.com` kaldırıldı. R2 bucket'ları (`gitupcms-website`, `gitupcms-docs`) kullanıcı onayıyla silindi (içerik repo ve backups/ üzerinden yeniden üretilebilir).
- İki Transform Rule (index.html yeniden yazma) DEVRE DIŞI bırakıldı (silinmedi): Worker `/index.html`'e yönlendirdiği için döngü yapıyordu. Silmek için Cloudflare Rules > Overview.
- Canlıda doğrulandı: / , /docs/, /tr/belgeler/, www, docs ana sayfa ve alt sayfalar 200; yanlış adres 404. Not: dizin sonu `/` yönlendirmesi 307 (geçici) dönüyor; iç linkler zaten `/` ile bittiği için etkisi küçük. Hız ölçümü (öncesi/sonrası) yapılmadı.

## PageSpeed (SEO paneli)
- SEO → PageSpeed: 4 skor, Insights listesi, mobil/masaüstü, "AI ile çöz" (mevcut Ask/Approvals akışı). Anahtar: SEO → Settings'te kullanıcının kendi anahtarı (şifreli, depo bazlı) ya da sunucuda `PAGESPEED_API_KEY` ortam değişkeni. Anahtar koda/repoya YAZILMADI; Lightsail `.env`'e kullanıcı ekler.
- Birim testler sahte yanıtla; gerçek Google yanıtıyla (özellikle "Agentic Browsing" kategorisi) canlıda denenmedi.

## View site / PageSpeed: deploy adresi (2026-12-21)
- Deploy bitince adres `site_setting.deployed_url`'e yazılıyor; `previewUrl` sırası: kayıtlı Preview URL → repo homepage → deploy adresi → astro.config. View site, AI Editor ve SEO aynı adresi kullanır.
- Mevcut siteler için adres, bir sonraki Deploy'a kadar boş (önceden bellekteydi). Canlıda deploy sonrası View site → workers.dev test edilmedi.
- PageSpeed: adres kutusu kaldırıldı, hep sitenin adresi taranır; son sonuç (mobil/masaüstü) `seo_pagespeed_last` tablosunda, panel açılınca taramadan görünür. "Rescan" önbelleği atlar.

## Deploy sonrası otomatik Preview URL (2026-12-21)
- Deploy bitince Preview URL boşsa deploy adresiyle dolar (dolu ise korunur). Deploy edilmiş sitede düğme "Redeploy" + deploy adresine ikon link. Gerçek bir Cloudflare deploy'unda uçtan uca (glossworks) bu sürümle denenmedi; deploy tamamlanınca editör önizlemesi sayfa yenilenince yeni adrese geçer.

## PageSpeed "Fix with AI" → AI Editor (2026-12-21)
- Düğme istemi sessionStorage ile AI Editor'a taşıyor, editör açılınca otomatik gönderiyor (SEO Approvals akışı yalnız SEO alanlarını değiştirebiliyordu). Canlıda glossworks kontrast insight'ı ile denendi: AI Hero/Stats/SiteFooter için düzeltme önerdi. "Apply & commit" basılmadı, düzeltmenin PageSpeed skorunu yükselttiği (Accessibility 96 → ?) yeniden deploy + Rescan ile ölçülmedi.

## Workers CI izni (Deploy)
- OAuth scope'u `workers-ci.write` olarak düzeltildi (`CLOUDFLARE_CI_SCOPE`, auth.ts). Önceki ad Cloudflare tarafından invalid_scope ile reddedildi; Cloudflare resmi listesinde Edit = write, Read = workers-ci.read.
- Token'da bu izin yoksa Deploy "Cloudflare'e bağlan" akışını yeniden açar (deploy.ts). Builds bağlantısı (repo connection/trigger) henüz YAPILMADI, 2. aşama.
- Builds API probu (tek seferlik): mevcut izinle builds uçları 403 verdi; workers/scripts 200 verdi.

## Worker'ı git'e bağlama (connectGit)
- Deploy sonrası connectGit: wrangler.jsonc yoksa repo'ya commit eder, repo bağlantısı (PUT builds/repos/connections), Worker tag, build token (listele, yoksa POST dene), trigger (POST builds/triggers). Hata Deploy'u bozmaz; durum `d.git` ile butona gelir.
- DENENMEDİ canlıda: build token'ın OAuth ile alınabilmesi/oluşturulması, Cloudflare GitHub uygulaması eksikken dönen hata metni (githubApp sınıflaması regex ile tahmin), ilk Cloudflare build'inin (npm install && npm run build, npx wrangler deploy) başarısı.
- Butonda yalnız "bağlı" notu ve githubApp bağlantısı var; token/other hatasının ayrıntısı (detail) arayüzde gösterilmiyor.

## packageManager sabitleme (Cloudflare build)
- Cloudflare pnpm@9.10.0 seçip `pnpm-workspace.yaml`'daki `allowBuilds`'i reddetti ("packages field missing or empty"). Starter'lara `packageManager: pnpm@12.26.0`; mevcut siteler için connectGit her deploy'da (pnpm-lock.yaml varsa, packageManager yoksa) package.json'a ekler.
- DENENMEDİ canlıda: Cloudflare'in pnpm@12.26.0'ı (Corepack) kurması ve build'in geçmesi.

## pnpm ortam kilidi (frozen-lockfile)
- packageManager pnpm@12.26.0 eklenince Cloudflare `--frozen-lockfile` kilidin başında 177 satırlık ortam belgesi bekliyor (ERR_PNPM_FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE). Blok cms/src/lib/pnpmEnvLock.ts'te sabit; connectGit eksik kilitlere ekler, 4 starter kilidi yenilendi. glossworks klonunda yerelde doğrulandı.
- DENENMEDİ canlıda: Cloudflare'in bu kilitle build'i geçmesi. Build durumu eşlemesi (buildState) gerçek Cloudflare alan adlarıyla denenmedi ("deploying" başarı sayılabilir).

## Cloudflare build komutu (npm install -> npm run build)
- Cloudflare bağımlılıkları kendisi kuruyor; trigger'daki `npm install` pnpm node_modules'unda "Cannot read properties of null (reading 'matches')" ile çöküyordu. Komut `npm run build` oldu, kayıtlı trigger PATCH ile güncelleniyor.
- Doğrulandı (glossworks): trigger PATCH ile `npm run build` oldu, Cloudflare build'i ve `wrangler deploy` geçti, site yayında (Retry build ile).

## Apply commitsiz, Publish tek commit
- AI önerisinde "Apply" artık commit atmaz (staged, localStorage `gitupcms-staged:<api>`); üstteki "Publish (N)" staged öneriler + metin edit'lerini tek commit olarak atar (`action:"publish"`).
- Canlı tarayıcıda glossworks üzerinde doğrulandı: Apply commit atmaz, Instant önizleme staged metni gösterir, yenileme sonrası staged ve önizleme kalır, staged Undo commitsiz geri alır, Publish tek commit atar (4c4ae01), yayımlanmış commit Undo ile geri alınır (cb6d498).
- Not: Instant kapalı uzak önizleme sunucusu commitsiz değişikliği göstermez; staged görmek için Instant açık olmalı.

## İçerik yazma sayfası yeni düzen (2026-12-22)
- Başlık büyük serif alan, diğer alanlar ikonlu "Özellikler" satırları, gövde kutusuz; SEO paneli sağdan Bejamas Collapsible ile açılır (`ui/collapsible/react.tsx`), varsayılan kapalı, tercih localStorage'da.
- Canlıda deneme-servis ile denendi: 1600/1365/820/390 px, açık/koyu, SEO aç/kapa, eksik zorunlu alanda bölümün açılması, Editor/Source, "+" menüsü, seçim çubuğu, resim seçici, yeni yazı.
- Kaydet isteği tarayıcıda yakalandı, GitHub'a gönderilmedi (kayıt API'si değişmedi).
- Temaların `src/assets/site-images` altındaki görselleri yönetimde kırık görünüyordu; `raw.ts` artık orayı da deniyor.

## AI Editör'de uygulama yazma (2026-12-22)
> KALDIRILDI (2026-12-23, kullanıcı isteği, şimdilik). Kod git geçmişinde: `3e31d04`. Aşağıdakiler geri getirilirse geçerli. `app_secret` tablosu veritabanında duruyor, kod artık okumuyor.

- `app-kit/`: kit (Better Auth e-posta bağlantısı, iyzico, sipariş, middleware), örnek (`recipes/courses`), AI kılavuzu (`GUIDE.md`), kontroller (`check.mjs`), sahte iyzico + e-posta (`services.mjs`), elle deneme kopyası (`serve.mjs`).
- AI Editör: istek sunucu gerektiriyorsa AI `{"app": true}` der, `src/lib/appai.ts` devreye girer. Apply sonrası kontroller kendiliğinden başlar; kırmızıysa AI en fazla 2 kez düzeltir. Publish, `appcheck.ts` aynı kodu yeşil görmeden 409 verir.
- Kontrollerin kırmızıya döndüğü `node app-kit/check.mutants.mjs <site>` ile kanıtlandı (21 bilerek bozma).
- Yerelde gerçek AI ile denendi: kurs satışı (örnekten) ve kaporalı randevu (örneksiz).
- Canlıda (app.gitupcms.com, deneme-servis) denendi: AI yazdı, kontroller geçti, test kopyasında giriş, test ödemesi, ders ve öğrenci listesi çalıştı. Publish'e basılmadı.
- DENENMEDİ (kullanıcının izni/anahtarı gerekiyor): Publish'in Cloudflare bağlama adımı; gerçek Cloudflare'de D1/R2 kurulumu ve ilk uygulama Deploy'u; `d1.write` ve `workers-r2-storage.write` izin adları (yanlışsa `CLOUDFLARE_APP_SCOPES` ile değişir; OAuth uygulamasına da eklenmeli); gerçek iyzico sandbox ödemesi; Resend ile gerçek e-posta; panelde canlı yönetim sayfası çerçevesi (Safari dahil).
- İnceleme modunda (PR) tablo değişiklikleri birleştirmeden sonra Deploy'a basınca çalışır; Workers Builds kendi başına tablo kurmaz.
- Kontrol sonucu bellekte: CMS yeniden başlarsa kontroller tekrar çalıştırılmalı.

## SEO ajanları = skill klasörleri (2026-12-23)
- Her ajanın `skills/<id>/SKILL.md` dosyası var (seo, geo, images, keywords, links, indexing, pagespeed). Kurallar oradan okunuyor; `seo.ts` içinde yalnız cevap biçimi kaldı.
- Ajan düğmeleri isteğe `Follow skills/<id>/SKILL.md.` ekler; serbest yazılan SEO isteği pagespeed dışındaki skill'lerin hepsini alır. AI Editör skill listesini görür, gerekirse `need` ile ister.
- PageSpeed maddeleri artık istek zincirini ve öğe başına açıklamayı (kontrast oranı, renkler) da taşıyor.
- Canlıda glossworks ile denendi: PageSpeed yeniden tarandı, dört kırmızı/turuncu maddenin hepsine skill ile düzeltme önerisi geldi; kontrast önerisi düğmeden uygulanıp geri alındı. "Siteyi hızlandır" diye serbest yazınca AI Editör skill'i kendisi istedi.
- DENENMEDİ: önerilerin yayınlanıp yeniden taranması (Publish'e basılmadı).

## AI Editor komutları (2026-12-23)

- `/` yazınca liste açılır. Komutlar `src/lib/commands.ts`, admin işlemleri `src/lib/adminops.ts`, AI adımı `visual/command.ts`. Yeni komut = listeye bir satır + 7 dilde `cmd.<id>`.
- Canlı denendi (glossworks, hiçbir şey yayınlanmadı): `/pagespeed` (4 bulgu, 4 düzeltme; sonra atıldı), `/new-post` (iki tur soru, yazı, önizleme), `/seo` (80 öneri; Vazgeç panelden de sildi), `/redirect` (Vazgeç), `/feedback` (deneme pini Onayla ile silindi), `/open`, `/help`, boş `/publish`, `/comments`, `/images`.
- Yalnız ilk adımı (okuma, soru, öneri) denendi, Onayla'ya basılmadı: posts, new-page, menu, media, plugins, languages, collections, settings, locations, rewrite, template-update, reviews, actions, members. `/deploy` ve dolu `/publish` çalıştırılmadı.
- Bulunup düzeltilenler: Chrome'da `scrollIntoView` promise döndüğü için liste kapanınca editör çöküyordu; uzun okumalarda sahibin ilk cümlesi konuşmadan düşüyordu; gizli etiketler sayfaya ikinci kaydırma çubuğu açıyordu.
- Şifre, API anahtarı, ödeme planı ve çalışma alanı silme komutla yapılmaz; ilgili ekran açılır.

## Yayımlanmamış yazılar admin listesinde (2026-12-23)

- AI Editor'de uygulanıp yayımlanmayan dosyalar (tarayıcıdaki `gitupcms-staged:…`) admin koleksiyon listelerinde "Yayımlanmadı" etiketiyle görünür (`src/lib/rows.ts`). Yayımla ve Deploy düğmeleri Yönetim sekmesinde de var; uygulanan kartta da Yayımla var. Canlıda glossworks'te görüldü: iki yeni yazı listede, ekleme/çıkarma listeye anında yansıyor.
- Denenmedi: gerçek Yayımla sonrası Yönetim'deki listenin kendiliğinden yenilenmesi (siteye commit atar). Site veri dosyaları, menüler ve Sayfalar ekranı yayımlanmamış değişikliği göstermez, yalnız koleksiyon listeleri. Yayımlanmamış değişikliği olan mevcut bir yazı admin'de düzenlenip kaydedilirse sonraki Yayımla çakışabilir.

## İçerikteki iç linkler (2026-12-23)

- Sebep: AI, Markdown içindeki linklerin adresini tahmin ediyordu; varsayılan dilin öneki olmadığı hâlde `/tr/…` yazdı (glossworks paspas yazısı, 3 link 404). Artık AI'a sitenin gerçek sayfa adresleri verilir, yazdığı Markdown'daki yeni linkler de `src/lib/pagelinks.ts` ile denetlenir: yanlış önek, İngilizce bölüm ya da dosya adı doğru adrese çevrilir, sitede olmayan sayfanın linki kaldırılıp metni bırakılır.
- Düzeltildi: koleksiyonun sayfası yanlış bulunabiliyordu (hizmetler → locations sayfası, çünkü o da "services" yazıyor); menülerin link listesi de bunu kullanıyor (`collectionRoute`).
- Canlıda API ile denendi (kaydedilmeden): yeni TR+EN yazı, eski yazının linklerini düzeltme, bilerek yanlış link isteği; hepsi doğru adres verdi. Linkin kaldırıldığını söyleyen uyarı canlıda görülmedi (AI kendisi düzeltti), birim testi var. Denetim yalnız AI Editor'ün Markdown çıktısında: admin formunda ya da canlı barda elle yazılan link denetlenmez.

## /pagespeed önce/sonra ölçümü (2026-12-23)

- glossworks'te `/pagespeed` çalıştırıldı, önerileri sitenin yerel kopyasına uygulanıp derlendi ve Lighthouse (mobil) ile ölçüldü. Hiçbir şey yayınlanmadı.
- İlk sürüm: kontrast düzeldi ama logo linki adsız kaldı (erişilebilirlik 96'da kaldı), mobil menü ilk dokunuşta açılmadı (4 denemede 0), derleme 14 sn'den 4 dk 15 sn'ye çıktı (AVIF varsayılan yapıldığı için).
- Düzeltme: `skills/pagespeed/SKILL.md` kuralları, bulguda `counts` (skoru etkiler mi). Skoru etkilemeyen ve düzeltmesi riskli bulgu gerekçesiyle bırakılır.
- Son sürüm: 2 düzeltme, 2 bulgu gerekçeyle bırakıldı; erişilebilirlik 96 → 100, diğerleri 100, mobil menü ilk dokunuşta açılıyor (8/8).
- SEO sayfasındaki "AI'ya sor" kutusuna yazılan `/komut` artık AI Editor'de çalışır (canlı denendi).
- DENENMEDİ: önerilerin gerçek sitede yayınlanıp Google ile yeniden taranması; performansı düşük (90 altı) bir site.

## PageSpeed: dört bulgunun hepsi çözülüyor, "AI ile düzelt" açık editöre gider (2026-12-23)

- Yönetim sekmesindeki "AI ile düzelt" artık içeride ikinci bir editör açmaz; istek soldaki sohbete gider, birkaç tanesi sıraya girer (canlı denendi, üç bulgu arka arkaya). SEO sayfası tek başına açıksa eskisi gibi editöre geçer.
- Network dependency tree: bulgu artık zincirdeki bütün dosyaları listeler (yalnız en yavaş zinciri değil). Tarif `skills/pagespeed/SKILL.md` içinde: kontrol scripti kendi dosyasında, `?worker&url` + `fetchPriority: "low"`; ilk ekran fontlarına `preload`. Kural Lighthouse kaynağından okundu, önce/sonra ölçüldü.
- Improve image delivery: AVIF + `quality={50}`, yalnız resmi gösteren bileşende.
- glossworks'ün kopyasında AI'ın kendi yazdığı değişikliklerle ölçüldü: dört bulgu da kalktı, puanlar 100; mobil menü ve seçim kutusu ilk dokunuşta çalışıyor.
- DENENMEDİ: bu üç düzeltmenin yayınlanıp Google ile yeniden taranması (Yayımla'ya kullanıcı basar).

## PageSpeed: eski sürümü ölçen tarama (2026-12-23)

- Google taraması glossworks'te yayından sonra yapıldı: dört bulgu da yok, puanlar 100.
- Panel, Cloudflare sürümü hazırlarken "hâlâ hazırlanıyor", tarama yayındaki sürümden eskiyse "yeniden tara" uyarısı verir. Yeşil (90+) ölçümler artık bulgu sayılmaz. `/pagespeed` derleme sürerken taramaz.
- Uyarılar canlı panelde sahte derleme durumuyla görüldü; gerçek bir derleme sürerken ve `/pagespeed` ile DENENMEDİ. Uyarı yalnız Workers Builds bağlı sitelerde çalışır.

## pagespeed-lab: hatalı test şablonu ve /pagespeed (2026-12-23)

- `apps/pagespeed-lab`: her bölümünde bilerek PageSpeed hatası olan şablon. `package.json` içindeki `"gitupcms": { "test": true }` onu şablon listelerinden, demo derlemesinden çıkarır; ondan açılan depo gizli olur. Açmak: `POST /api/templates` `{ template: "pagespeed-lab", name, preview: false }`.
- Canlı denendi: `fuatcangenc/pagespeed-lab` (gizli), pagespeed-lab.fuatcanwordpress.workers.dev. `/pagespeed` + Yayımla iki tur: 40 bulgu → 4 → 1; mobil puanlar 37/43/69/25 → 97/100/100/100 (üç ölçümde performans 98, 87, 97; ölçen bilgisayar yüklüydü). Kalan: YouTube kapak resminin önbellek süresi (başka alan adı).
- Bu testte bulunup düzeltilenler: komut yalnız ilk 8 bulguya bakıyordu (artık hepsi, dörderli); LCP/TBT gibi ölçümler ayrı bulgu sayılıyordu; AI'a konsol hatası, robots.txt satırı, kontrol listesi gibi ayrıntılar gitmiyordu; robots.txt düzenlenemiyordu; SEO eklentisi kapalıyken tarama çalışmıyordu; boşaltılan dosyaya yeniden yazılamıyordu.
- "Cloudflare hâlâ hazırlıyor" uyarısı gerçek derleme sürerken `/pagespeed` ile görüldü.
- PageSpeed anahtarı artık hesap genelinde: anahtarı olmayan site, aynı hesabın son kaydedilen anahtarını kullanır; siteye ayrı anahtar girilirse o öncelikli. Kaldır düğmesi yalnız sitenin kendi anahtarında görünür.
- Google taraması bu anahtarla yapıldı: 100/100/100/100, tek bulgu YouTube kapak resminin önbelleği.

## Yayımla "bulunamadı" deyip duruyordu (2026-12-23)

- pagespeed-lab-2'de `/pagespeed` sonrası (41/41 hazır) Yayımla hata verdi. Sebep: AI, kendisine tam verilmeyen dosyaları yayındaki eski haliyle okuyordu; bekleyen düzeltmelerin üstüne oturmayan bir değişiklik çıkıyordu (`Services.astro` resmi). Artık her dosya bekleyen haliyle okunur.
- Uymayan bir değişiklik artık bütün yayını durdurmaz: yalnız o dosyadaki o değişiklik atlanır, dosya adı mesajda yazar. Önizleme de aynı birleştirmeyi kullanır.
- Kullanıcının bekleyen 12 paketi bilgisayarda birleştirilip derlendi (3 sayfa, hatasız). DENENMEDİ: canlıda Yayımla'ya basmak (kullanıcı basar).

## Sohbette renk ve fotoğraf soruları, stok görseller (2026-12-27)

- Site kuran sohbet (ana sayfa) şablondan sonra renk paletini, en sonda logo ve fotoğrafları sorar. Paleti AI işletmeye göre önerir; elle yazılan ("lacivert ve altın sarısı" ya da `#0a1f44 #8a6200`) da olur. Renkler beyaz yazı okunacak kadar koyulaştırılır (`src/lib/palette.ts`), siteye `src/styles/palette.css` olarak yazılır, sağdaki önizlemede hemen görünür. Yalnız tek işletme kurulurken sorulur.
- Görseller (`src/lib/sitephotos.ts`): önce kullanıcının fotoğrafları (ana sayfadaki büyük resimden başlayarak), kalanına stok fotoğraf: önce Pixabay, onda yoksa Pexels, sonra Unsplash (hangisinin anahtarı varsa). Doktor, vaka, iş ortağı ve kullanıcı resimlerine dokunulmaz. Pixabay ve Pexels resmi siteye kaydedilir (Pixabay en çok 1280 px verir; aramaları 24 saat saklanır); Unsplash kuralı gereği kendi adresinden gelir ve kullanımı bildirilir. Fotoğrafçı adları sitenin altında açılır listede.
- Anahtarlar sunucuda `/etc/gitupcms.env` içinde (ekledikten sonra `sudo systemctl restart gitupcms`): `PIXABAY_API_KEY`, `PEXELS_API_KEY`, `UNSPLASH_ACCESS_KEY`. Yoksa şablonun resimleri kalır.
- Yeni sitede şablonun logosu kalmaz: yüklenen logo, yoksa işletmenin adı. repair-services şablonundaki sabit "MERIDIAN PLUMBERS EST 1979" logosu da böyle düzeldi.
- Dört şablon seçilmiş renk ve fotoğrafla derlendi. Unsplash "non-automated" kullanım istiyor: resmi AI değil kullanıcı seçmeden Production'a başvurulmamalı. Gerçek Pixabay anahtarıyla `foto-deneme` sitesi kuruldu. İlk hali etiketlere bakmadan ilk sonucu alıyordu, alakasız resimler geldi; etiket okumak da yetmedi (kanyon, çit, nehirde kadın geldi). Artık AI 12-14 arama yapar, çıkan resimlere küçük boy bakar (20'lik levhalar, geçenlere ikinci kez), işe uymayanı eler, kalanları yerlerine dağıtır; uygun resim biterse alakasız resim yerine iyi olan ikinci kez kullanılır. Yüklenmeyen resim (Pixabay 429/500) 3 kez daha denenir. Sunucuda sitenin kopyasında gerçek fotoğraflarla denendi. Medya kütüphanesinden değiştirilen resim editörde 5 dakika eski görünüyordu (`raw.ts` önbelleği); artık her açılışta sorulur, değişmediyse 304. DENENMEDİ: gerçek Pexels/Unsplash anahtarı.

## AI Editor: yazı kutusunun üstünde öneriler (2026-12-27)

- Açık sayfaya, seçili parçaya ve sohbette istenenlere göre AI 5 öneri verir (`visual/edit` `suggest`, `Suggestions.tsx`). Tıklanınca istek hemen gider; sonuç her zamanki gibi önizlemeye gelir, yayınlanmaz. Öneriler sekmede saklanır, aynı sayfaya dönünce AI'a yeniden sorulmaz. AI kapalıysa ya da yanıt bozuksa satır görünmez.

## AI Editor eksik bilgiyi sorar, önizlemede video hatası çıkmaz (2026-12-27)

- İstek yalnız site sahibinin bildiği bir şeye dayanıyorsa (video linki, telefon, gerçek yorum, harita adresi) AI soru kartı açar; cevap aynı sohbette devam eder (`ask` in `visual/edit`, `parseAsk`). Sohbetin son 12 mesajı artık her istekle gider, "bunları ekle" anlaşılır. Kırmızı yalnız gerçek hatada.
- Canlı denendi (pagespeed-lab, hiçbir şey uygulanmadı): Shorts isteği → link sorusu → iki link → bölüm önizlemede; yorum, telefon, Instagram ve harita istekleri de sordu, "başlığı kısalt" sormadan yaptı.
- Önizlemede script çalışmadığı için YouTube "Bir hata oluştu" diyordu. Başka sitelerin çerçeveleri (video, harita) orada kapak resmi ya da site adıyla durur (`src/lib/embeds.ts`); site koduna dokunulmaz.
- Birden çok olabilecek bilgi (video, gönderi, yorum) satır satır girilir: "Bir tane daha ekle", ya da listeyi yapıştırınca satırlara bölünür.
- Önizlemedeki kapak resmine tıklayınca gerçek oynatıcı onun üstünde açılır (`EmbedPlayer.tsx`), kaydırmayı izler. Bejamas sekme, akordeon ve carousel okları önizlemede çalışır (`kitPreview.ts`); dialog çalışmaz.
- AI'ın yazdığı kod denetlenir (`src/lib/uikit.ts`): elle yazılmış `<button>`, `<details>`, `<table>`, kaydırmalı satır vb. UI kitte varsa bir kez geri gönderilir; kendi JavaScript'i ikinci yanıtta da varsa değişiklik kullanılmaz.
- Canlı denendi (glossworks, foto-deneme; hiçbir şey uygulanmadı): üç Shorts → Bejamas Carousel, video önizlemede oynadı; tek Shorts → iki sütun; "JavaScript ile sekme" → Bejamas Tabs; sekme + SSS → Tabs ve Accordion.
- DENENMEDİ: seçili öğe ya da ekli resimle sorulan soruya cevap; denetimin canlıda kodu geri göndermesi (AI denemelerde hep kiti kullandı, denetim testlerle sınandı).

## Yayımla'dan sonra bölüm önizlemeden kayboluyordu (2026-12-27)

- Commit doğruydu; "Anında" önizleme sayfayı yayından önce okuduğu eski dosyalarla çiziyordu. Artık yayımlanan dosyalar o kopyaya işlenir (`instantPublished`). Commit mesajı da son mesaj yerine değişikliğin özeti.

## Önizlemede açılır liste ve telefon menüsü (2026-12-27)

- Önizlemede sitenin scriptleri kapalı olduğu için Bejamas Select açılmıyordu. Editör artık Select, Popover, Collapsible ve HamburgerMenu'yü de kendisi çalıştırır (`kitPreview.ts`), yalnız Önizleme modunda; seçim ve düzenleme modunda açık Select ve Popover kapanır.
- Liste açıkken içine basınca kapanıyordu (kit editörün penceresinde çalışınca öğeyi "dışarıda" sanıyor); `keepOpen` bunu düzeltir. Canlı denendi (foto-deneme): seçim (fare ve dokunma), dışarı basınca kapanma, telefon menüsü, menüden sayfaya gitme.
- DENENMEDİ: HamburgerMenu kullanan temalar (dental-clinic, startup-template); bağlı sitelerden bakılan üçünde yok.

## İçerik görevleri (2026-12-28)

- `/<site>/tasks`: pano (Fikirler, Taslak, İnceleme, Yayında, Kapalı) ve takvim (ay, hafta, planlanmamışlar). Kartlar HTML Drag and Drop API ile taşınır; klavye ve dokunma için aynı alanlar görev penceresinde. Görevler CMS veritabanında (`content_task`), depoda değil; `src/lib/tasks.ts`, `taskboard.ts`, `src/components/tasks/`.
- Göreve kayıt bağlanır ya da "Kaydet ve yaz" ile görevden yeni kayıt açılır. Kayıt panelden kaydedilince, yayımlanınca, incelemeye gidince görev kendiliğinden ilerler; kart taşımak siteyi değiştirmez.
- `/tasks` komutu AI editörde (listele, ekle, değiştir, sil). Yeni ekran bileşeni: `src/components/ui/dialog/react.tsx`.
- Yazan akışlar için yeni yerel e2e: `pnpm e2e:local` (boş veritabanı + sahte GitHub, hesap gerekmez).
- Canlı denendi (pagespeed-lab, deneme görevleri silindi): panoda ve takvimde sürükleme, `/tasks` komutu. foto-deneme: kayıt bağlama listesi.
- AI editörde ya da doğrudan GitHub'da yapılan kayıt değişikliği görevi ilerletmez; yalnız paneldeki kayıt işlemleri ve incelemeler.
- DENENMEDİ: telefonda dokunarak sürükleme (tarayıcı desteğine bağlı; pencereden değiştirilebilir). Eski oturumlu `pnpm e2e` koşulmadı, kayıtlı GitHub oturumunun süresi dolmuş.
- Görev penceresi dışarı tıklayınca ve Escape ile kapanır; yazılmış bir şey varsa önce sorar. İçindeki açık liste ya da takvim ilk tıklamayı alır.
- Tarih alanı tarayıcınınki değil, Bejamas Popover içinde takvim (`DateField.tsx`, `src/components/ui/popover/react.tsx`). Menüde İçerik görevleri "Yönet" grubunun ilk öğesi (2026-12-28, kullanıcı istedi).

## Yeni blog yazısı önizlemede 404 veriyordu (2026-12-28)

- "Anında" önizleme `import.meta.glob`'daki `query: "?raw"` seçeneğini yok sayıyordu; bu yüzden `urlSlug` okunmuyor, çevrilmiş adresli her yazı 404 oluyordu. Düzeltildi (`globOptions`), foto-deneme'de canlı denendi.
- Tek dilli sitede sayfa adresleri İngilizce çıkıyordu (`/services/`, `/contact/`): AI yazıya ölü link koyuyordu. `pageLanguages` artık tek dilde de çalışır; yayımlarken içerikteki yanlış linkler gerçek adrese çevrilir.

## Gitupcms SEO: kontrolden önce her bölüm aynı yazıyı gösteriyordu (2026-12-28)

- "Siteyi kontrol et" çağrısı artık yalnız Genel bakış, Sorunlar ve Sayfalar'da çıkar, her birinde kendi açıklamasıyla. Onaylar, Tarayıcılar ve sitemap, llms.txt kontrol beklemeden açılır ve kaydedilir (`e2e/local/seo.spec.ts`).
- Hiç kontrol edilmemiş site, SEO sayfası açılınca kendiliğinden kontrol edilir (yalnız okur, AI kullanmaz). Düğme yalnız kontrol başarısız olursa çıkar.
- Eklentinin adı "Gitupcms SEO" iken "Gitupcms Marketing" oldu (2026-12-28, kullanıcı istedi). Adres `/seo`, eklenti kimliği `seo` ve veriler aynı.

## Blog yazım kuralları: düzenlenebilir skill dosyası (2026-12-28)

- Gitupcms Marketing → Blog yazıları. İki dosya: `skills/blog/SKILL.md` (kpssai BLOG_KURALLARI.md'den herkese uyacak biçimde yazıldı, Türkçe panelde `SKILL.tr.md`) ve `skills/turkce-humanizer/SKILL.md` (yalnız Türkçe yazılar). Kaydedince sitenin deposunda aynı yola yazılır; "Varsayılana dön" dosyayı siler. Günlük, geri alma ve inceleme modu diğer değişikliklerle aynı.
- `/new-post` ve AI editörde blog isteği bu kuralları kendiliğinden alır (`writingSkills`). Yeni site kurulumu ve çeviri henüz kullanmaz.
- Canlı adresi olmayan sitede kontrol, önizleme açılana kadar bekler (`runCheck`); eskiden kırmızı hata veriyordu.
- Canlı denendi (rawshed/foto-deneme, yayınlanmadan): AI iki dosyayı da okudu, yazı kurallara uydu. AI editör artık bugünün tarihini de biliyor; eskiden yazıya eski tarih koyuyordu.

## AI Editor: yenileyince aynı sohbet, "Yayındaki siteyi gör" açık sayfaya gider (2026-12-28)
- Açık sohbetin kimliği tarayıcıda tutulur; F5 aynı sohbeti açar, "Yeni sohbet"teyken boş kalır. Başka ekrandan gelen istek (Fix with AI) yine kendi sohbetini açar.
- Yayınla'nın yanındaki simge düz canlı adrese gidiyordu; artık `/view?path=…` üzerinden önizlemedeki sayfayı açar ve düzenleme barı çıkar. Canlıda denendi: rawshed/foto-deneme blog yazısı, bar + Editor.js (23 blok). Yayınla'ya basılmadı.
- Denenmedi: AI yanıt yazarken F5 (yazılmakta olan yanıt kaybolur, soru sohbette kalır).

## Blog kuralları: yeni site ve çeviriler (2026-12-28)
- Yeni site kurulurken (ve "siteyi yeniden yaz"da) blog yazıları kendi AI çağrısında, `skills/blog` + Türkçede `skills/turkce-humanizer` ile yazılır; var olan sitede sitenin kendi kuralları geçer. Kaydederken yapılan çeviriler de blog yazılarında aynı kuralları izler.
- Diğer diller artık varsayılan dilin yazısını çevirir (önce her dil başka konu yazıyordu); yeni sitede yazıların dosya adı ve `urlSlug`'ı yeni başlıktan gelir (halı sitesinde "bir-cati-ne-kadar-dayanir" kalıyordu).
- Gerçek AI ile denendi: TR + EN 3'er yazı (90 sn). Yeni site yazılarına iç link eklenmez: adresler o anda kesin değil.
- Denenmedi: canlıda baştan sona yeni site kurma (GitHub'da yeni repo açar), "siteyi yeniden yaz".

## gitupcms.com ve docs.gitupcms.com yayını (2026-12-28)
- İkisi de "Gitupcms Marketing" adıyla yayında; 270 sayfa 200, eski ad hiçbir sayfada yok.
- Site: `cd site && pnpm build && npx wrangler deploy`. Yardım: `cd docs && pnpm build`, `docs/dist` → `site/legacy-docs/public/` (git'te yok), `_astro/_..*.css` dosyasını `_dots.*.css` yap ve HTML'lerde değiştir (WAF 403), `cd site/legacy-docs && npx wrangler deploy`.
- `npx wrangler whoami` gitupcms hesabını (3021…) göstermeli; başka hesapla "Authentication error 10000" çıkar.
