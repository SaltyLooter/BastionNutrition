# БАСТИОН — Telegram Mini App

Клиент среза под [Telegram Mini Apps](https://core.telegram.org/bots/webapps).  
Арт-направление: **тёплые руины + мох/свет** (не gothic black).

## Локально

Открой `index.html` в браузере (без Telegram SDK тоже работает preview).  
Или сервни папку:

```bash
cd bastion-tg
python3 -m http.server 8080
```

## Подключить к боту

1. Залей `bastion-tg/` на HTTPS (Cloudflare Pages / GitHub Pages / любой static host).
2. `@BotFather` → `/mybots` → Bot Settings → **Configure Mini App** → Enable → URL.
3. Опционально: Menu Button → Web App URL на тот же адрес.
4. В BotFather можно задать цвета loading screen под светлую тему (`#f3ebe0` / `#c9843a`).

## Что внутри

- Absolute КБЖУ → ресурсы (DT 2000/120/70/220, AlloyYield 32)
- Поставка → delight toast → база/апгрейды → Night Resolve (OQ-01 bands)
- Persist: `localStorage` (+ CloudStorage если доступен)
- Календарный день local + авто-resolve на catch-up
- `Telegram.WebApp`: `ready`, `expand`, header/bg color, MainButton, BackButton, HapticFeedback

Godot-срез (`bastion-godot/`) остаётся архивом / песочницей; **живой клиент = эта папка**.
