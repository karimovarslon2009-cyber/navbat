# Navbat — klinikalar uchun elektron navbat tizimi

Bemor QR kodni skanerlaydi yoki Telegram bot orqali navbat oladi. Xodim chaqiradi, ekranda va botda ko'rinadi. Bir tizimda bir nechta klinika va filial ishlay oladi.

**Jonli sayt:** https://navbat-bot.uzbecoder.workers.dev

## Imkoniyatlar

- **QR kod orqali navbat olish** — bemor kelib QR skanerlaydi, raqam oladi.
- **Telegram bot** — har klinika o'z botiga ega bo'ladi, bot orqali navbat olish va xabar olish.
- **Zaldagi ekran** — chaqirilayotgan bemorlar katta ekranda ko'rinadi.
- **Xodimlar paneli** — operator o'z filialining navbatini boshqaradi, bemorni chaqiradi, tibbiy xizmatni tanlaydi.
- **Egasi paneli** — filiallar, xodimlar, PIN kodlar, xizmatlar va ish vaqti.
- **Vaqtga yozilish** — har xizmatga daqiqa belgilanadi, ish vaqti va dam olish kunlari sozlanadi.
- **Hisobotlar va CSV** — kunlik navbatlar va xizmatlar bo'yicha hisobot.
- **Ikki til** — o'zbek va rus tillari.

## Texnologiyalar

- Cloudflare Workers + D1 (SQLite)
- Oddiy JavaScript + esbuild
- Wrangler, Miniflare (testlar)
- Telegram Bot API, QR kod generatori

## Kompyuterda sinash

Kerak: Node.js 22 yoki yangiroq.

1. `boshlash.bat` faylini ikki marta bosing. Qora oynada parol chiqadi.
2. Brauzerda `http://admin.localhost:8787` ochiladi, parol bilan kiring.
3. "Klinika qo'shish" orqali klinika yarating (masalan, manzili `shifo`).
4. Mijoz sahifasi: `http://shifo.localhost:8787`
5. Xodimlar "Operator" yoki "Egasi" bo'limiga PIN bilan kiradi.
6. Zaldagi televizor uchun "Ekran" bo'limini oching.

Batafsil qo'llanma: [YORIQNOMA.txt](YORIQNOMA.txt)

## Internetga chiqarish

```bash
npm install
npm run deploy
```

Yoki to'liq qo'llanma va sozlamalar uchun `YORIQNOMA.txt` ni o'qing.

## Testlar

```bash
npm test
```

Izolyatsiya testlari: bir klinika boshqasining ma'lumotlarini ko'rmasligini tekshiradi.

## Muallif

Arslon Karimov · Xiva, O'zbekiston

- Portfolio: https://arslon-portfolio.uzbecoder.workers.dev
- Telegram: https://t.me/Arslon_karimov
- Instagram: https://www.instagram.com/karimov__arslon
