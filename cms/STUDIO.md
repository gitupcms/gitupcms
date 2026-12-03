# Studio: sohbet önce, yönetim iframe'de

app.gitupcms.com açıldığında kullanıcı bir site listesi değil, sohbet görür. Bir siteye girince ortada sohbet, sağda önizleme vardır. Önizlemenin üstündeki **Site / Yönetim** düğmesiyle aynı alanda yönetim paneli iframe içinde açılır. Yönetimde yapılan her iş sohbetten de istenebilir: sohbet ya işi kendisi yapar (dosya değişikliği) ya da yönetimin doğru ekranını sağdaki iframe'de açar.

Örnek alınan düzen: EmDash Build (sol menü + sohbet + Site/Admin sekmeli önizleme). Görünüş bizim tasarım sistemimiz: Bejamas UI bileşenleri (.astro), React adalarında aynı token sınıfları (`bg-sidebar`, `border`, `text-muted-foreground`, mevcut `button()` yardımcı fonksiyonu).

## Düzen

```
┌──────────────┬───────────────────────────┬─────────────────────────────────────┐
│ Gitupcms     │                           │ [Site | Yönetim | Kod]  cihaz  ↻  / │
│ [+ Yeni site]│        sohbet             │                                     │
│              │   (mesajlar, öneri,       │   Site: canlı önizleme              │
│ Son siteler  │    Uygula / Geri al)      │   Yönetim: /owner/repo/branch       │
│  aracc   ●   │                           │            iframe (tam admin)       │
│  arac        │                           │                                     │
│  …           │ ┌───────────────────────┐ │                                     │
│ Tüm siteler  │ │ Siteyi değiştirin…  ↑ │ │                                     │
│ (avatar) ⚙   │ └───────────────────────┘ │                                     │
└──────────────┴───────────────────────────┴─────────────────────────────────────┘
```

## Rotalar

| Adres | Ne gösterir |
| --- | --- |
| `/` | Studio ana sayfası: sol menü + site oluşturma sohbeti (MapsChat). Maps kapalıysa ya da plan müşteri sitesi içermiyorsa aynı yerde kısa bir açıklama ve "Tüm siteler" / "Plan seç" bağlantıları. |
| `/sites` | Eski ana sayfa (çalışma alanı listesi, depo açma, şablondan oluşturma). Hiçbir şey kaybolmaz. |
| `/clients/new?…` | `/` adresine aynı sorgu parametreleriyle yönlenir (sohbet artık ana sayfada). |
| `/<owner>/<repo>?to=editor` | Varsayılan dalın Studio sayfasına yönlenir (sol menüdeki site bağlantıları bunu kullanır). |
| `/<owner>/<repo>/<branch>/editor` | Studio site görünümü: sol menü + VisualEditor (sohbet + önizleme + Yönetim sekmesi). |
| `/<owner>/<repo>/<branch>/…` | Yönetim sayfaları, değişmedi. Tek başına açılınca eskisi gibi; iframe içindeyken gömülü moda geçer. |

## Parçalar

- `src/layouts/Studio.astro`: sol menü.
  - "Yeni site" düğmesi `/` adresine gider.
  - "Son siteler" listesi: yönetilen çalışma alanlarının siteleri ve davetle paylaşılan siteler, tekrarsız, en fazla 30.
  - Açık site vurgulanır.
  - Altta: Tüm siteler (`/sites`), dil menüsü, kullanıcı menüsü.
  - Ayarlar diyaloğu (`?settings=`) bu düzende de açılır.
  - Mobilde menü kapanabilir.
- `src/pages/index.astro`: Studio + MapsChat. Eski içerik `src/pages/sites.astro` dosyasına taşındı.
- `editor.astro`: `Repo` yerine `Studio` düzenini kullanır ve VisualEditor'a `studio` ile `adminUrl` verir.
- VisualEditor, `studio` açıkken:
  - Görünüm seçicide (Önizleme / Kod) üçüncü seçenek **Yönetim** bulunur. Bu seçenek önizleme alanında admin'i iframe içinde açar. İframe bir kez açıldıktan sonra gizlenip gösterilir ama silinmez, böylece içindeki form kaybolmaz.
  - Sohbet cevabında `admin` varsa görünüm Yönetim'e geçer ve iframe o ekranı açar. Mesajda "Yönetimde aç" düğmesi de bulunur.
- `Repo.astro` iframe içindeyken (`window.top !== window.self`) `data-embedded` moduna geçer:
  - Yapay zekâ editörü ve Geri bildirim menü öğeleri gizlenir, çünkü bunlar Studio'nun kendisi.
  - Site dışına çıkan bağlantılar (`/`, `/sites`, başka site) üst pencerede açılır.
- Kullanıcı menüsündeki "Depolar" bağlantısı `/sites` adresine gider.
- MapsChat site oluşturduktan sonra yönetime değil Studio'ya (`?to=editor`) götürür.

## Sohbetten yönetim

Sohbet mevcut yapay zekâ düzenleyicisini kullanır (`visual/edit`, `action: "ai"`).

1. **Dosya olan her şey sohbetten yapılır.** Gitupcms'te içerik, menüler, site metinleri, ayarlar ve sayfalar depodaki dosyalardır: `src/content/**`, `src/pages/**`. Yapay zekâ gereken dosyayı `need` ile ister ve değişikliği önerir. Kullanıcı Uygula'ya basınca değişiklik commit edilir; Geri al da çalışır. "Other files" listesinde içerik ve veri dosyaları da yer alır.
2. **Dosya olmayan işlerde doğru ekran açılır.** Bu işler: eklenti açıp kapamak, SEO taraması, yorum onayı, geri bildirim, işlemler (Actions), yayınla/deploy, yapılandırma, çalışma alanı ayarları, üye ve müşteri daveti, medya yükleme, yönlendirmeler. Yapay zekâ bu durumda `{"summary": "...", "admin": "<yol>"}` döner.
   - Yol, sitenin gerçekten sahip olduğu yönetim ekranları listesinden seçilir. Bu listeyi `src/lib/studio.ts` → `adminScreens(site)` üretir.
   - Liste Repo menüsüyle aynı kurala göre çıkar: yetki, eklentiler, `astro.config` varlığı.
   - Sunucu, listede olmayan bir yolu yok sayar.
3. Cevap her zaman kullanıcının dilindedir (`summary`).

## Kurallar

- Yeni UI metinleri 7 dilde yazılır: en, de, fr, es, pt, it, tr.
- Yeni bağımlılık eklenmez.
- `.astro` dosyalarında Bejamas bileşenleri kullanılır, elle yazılmış select/dialog kullanılmaz.
- `adminScreens` saf bir fonksiyondur ve birim testi vardır.
- `pnpm verify` geçmelidir.
- Canlıda Chrome'la denenir: `/` sohbeti açılmalı, sol menüden aracc açılmalı, Yönetim sekmesi iframe'i açmalı, iframe içindeki menü bağlantıları iframe içinde kalmalı. Sohbete "menüye iletişim linki ekle" yazılınca öneri gelmeli; "yorumlar eklentisini aç" yazılınca Yönetim'de Eklentiler ekranı açılmalı.

## Sonraki adımlar (bu turda yok)

- Dosya olmayan işleri sohbetin doğrudan yapması: eklenti aç/kapa, SEO taraması başlatma, davet gönderme. Bu işler mevcut API'lerin araç (tool) olarak bağlanmasıyla yapılabilir ve onay kartı gerekir.
- Sol menüde site başına sohbet geçmişi.
- Sohbetten şablonla site oluşturma; şimdilik `/sites` sayfasındaki diyalogla yapılıyor.
