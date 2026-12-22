-- Sample data for the preview and the checks. Never runs on the live site.
INSERT INTO course (slug, title, summary, description, price, published, created_at) VALUES
  ('ornek-kurs', 'Laptop Bakımı: Evde Temel Onarım', 'Batarya, ekran ve temizlik işlerini kendiniz yapın.', 'Üç derste laptopunuzun ömrünü uzatmayı öğrenin. Her ders bir metin ve indirilebilir bir PDF içerir.', 49990, 1, 1766400000000),
  ('ikinci-kurs', 'Batarya Değişimi', 'Doğru bataryayı seçin ve güvenle değiştirin.', 'Uyumlu batarya seçiminden montaja kadar.', 24900, 1, 1766300000000);
INSERT INTO lesson (course, number, title, body) VALUES
  ('ornek-kurs', 1, 'Başlamadan önce', 'Önce cihazı kapatın ve şarj aletini çıkarın.'),
  ('ornek-kurs', 2, 'Fan ve hava kanalı temizliği', 'Basınçlı havayı kısa aralıklarla kullanın.'),
  ('ornek-kurs', 3, 'Batarya kontrolü', 'Şişme varsa bataryaya bastırmayın.'),
  ('ikinci-kurs', 1, 'Batarya seçimi', 'Voltaj değeri aynı olmalı.');
