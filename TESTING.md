# Test yapısı

Büyük ürün ekiplerinin ortak düzeni: test piramidi (çok hızlı birim testi, az uçtan uca test), birleşmeden önce zorunlu kontroller, mutasyon testi, sentetik veri ve canlıda sentetik izleme. Aşağıdaki sıra bu düzenin burada nasıl kurulduğudur. (Bir şirketin birebir kopyası değil; ortak pratiklerin bu projeye uyarlanmışı.)

## Kural

**Testi geçmeyen özellik eklenmez.** Her yeni özellik:
1. Kendi testleriyle gelir (mantık `src/lib/*.test.ts`, ekran akışı `e2e/` ya da `tests/`).
2. Kullanıcıya görünen her metin **7 dilde** gelir: en, de, fr, es, pt, it, tr (`src/lib/i18n/*.ts`). Eksik anahtar `astro check`'i ve sözlük testini kırar.
3. Yeni bir sınır durumu (hata, doğrulama) için sentetik/mutasyon testi eklenir.
4. `DENENMEDI.md`'ye denenmeyenler yazılır.
5. Testler geçince commit + push. Kapılar bunu zorlar (aşağıda).

## Sıra (hızlıdan yavaşa)

| # | Katman | Komut | Ne zaman | Ne yakalar |
| --- | --- | --- | --- | --- |
| 1 | Tip + eklenti eşitliği | `pnpm check` | her commit/push (yerel kanca), elle CI | tip hataları, eksik i18n anahtarı, eklenti kopyası ayrışması |
| 2 | Birim testleri | `pnpm test` | her commit/push (yerel kanca), elle CI | mantık hataları (192 test) |
| 2a | 7 dil sözlüğü | `src/lib/i18n/dictionaries.test.ts` (2'nin içinde) | her commit | eksik/fazla anahtar, boş değer, `{yer tutucu}` uyumsuzluğu, kopyalanmış İngilizce cümle |
| 2b | Sentetik veri | `src/lib/redirects.synthetic.test.ts` | her commit | 200 tohumlu rastgele (deterministik) kural listesiyle özellik testleri; üreteç `src/lib/testing/synthetic.ts` |
| 3 | Mutasyon testi | `pnpm mutate` | yalnızca elle: Actions → CI → Run workflow, ya da `pnpm mutate` (~15 dk) | testlerin gerçekten hata yakalayıp yakalamadığı (Stryker; eşik: altı 60 kırmızı) |
| 4 | Derleme | `pnpm build` | elle CI ya da yerelde | üretim derlemesi kırılıyor mu |
| 5 | Uçtan uca (giriş gerekmez) | `pnpm e2e:new` | elle CI ya da yerelde | giriş sayfası, 7 dil seçimi (`e2e` paketi, `tests/`) |
| 6 | Uçtan uca (girişli) | `pnpm e2e` | elle CI (`E2E_AUTH` sırrı varsa) ya da yerelde | 7 dil × 7 sayfa, Yönlendirmeler akışı ve API (Playwright, `e2e/`) |
| 6a | Uçtan uca (girişli, yerel) | `pnpm e2e:local` | elle, yerelde (~30 sn) | yazan akışlar: İçerik görevleri (sürükle-bırak, takvim, kayda bağlama, inceleme, yetki). Boş veritabanı ve sahte GitHub ile koşar (`e2e/local`), hesap istemez |
| 7 | Sentetik izleme | elle (otomatik zamanlama kapalı) | canlı site | canlıda sayfaların açılması, çevirilerin ham anahtar göstermemesi |

`pnpm verify` = 1 + 2. `pnpm verify:full` = 1 + 2 + 3 + 4.

## Kapılar

- **Yerel:** `.githooks/pre-commit` (birim testleri), `.githooks/pre-push` (`pnpm verify`). Açmak için bir kez: `git config core.hooksPath .githooks`. Geçmeyen commit/push durur.
- **CI:** `.github/workflows/ci.yml`. Hiçbir otomatik tetik yok (push, PR, zamanlama kapalı); yalnızca elle başlar: Actions → CI → Run workflow (verify, build, e2e, mutasyon). Her commit/push'ta çalışan tek şey yerel kancalardır (`.githooks`: commit'te birim testleri, push'ta verify). Dal korumasında `verify`/`build` zorunlu kontrol yapma: CI push'ta koşmadığı için push'u kilitler.

## Girişli e2e için oturum

GitHub girişi betiklenemez. Bir kez `pnpm e2e:login` (açılan pencerede giriş yap, terminalde Enter) → `e2e/.auth.json` (gitignore'da, depoya girmez). CI için: `base64 -w0 e2e/.auth.json` çıktısını `E2E_AUTH` sırrı olarak ekle; oturum süresi dolunca yenile.

## Çevre değişkenleri

`E2E_BASE` (varsayılan production), `E2E_SITE` (`owner/repo/branch`, test sitesi), `E2E_CHROME` (Chrome yolu).

## Bilinen sınırlar

- Mutasyon yalnızca saf mantık dosyalarında (`stryker.config.json`: redirects, i18n, menulinks, imageref). Diğer dosyalar mutasyona dahil değil.
- Mutasyon koşusu ~15 dk; yalnızca elle başlatılır, bu yüzden eşiği bozan bir değişiklik fark edilmeyebilir.
- **Kural:** `src/lib` büyük bir değişiklik aldığında (yeni mantık dosyası ya da yaklaşık 100+ satır değişiklik) commit'ten önce `pnpm mutate` koşturulur; eşik altındaysa test eklenir. Küçük düzeltmede gerekmez.
- Girişli akışlar canlıya karşı koşar ve depoya yazmaz; yazan akışlar (kaydet, 404 oluştur) elle denenir (`DENENMEDI.md`).
- Salt okunur/yönetici olmayan üye ekranları test edilmiyor (ikinci hesap gerekir).
- `e2e` paketine geçiş durumu `MIGRATION.md`'de.
