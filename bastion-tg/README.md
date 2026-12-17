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

## GitHub Pages

Workflow: `.github/workflows/deploy-pages.yml` публикует содержимое `bastion-tg/` на Pages.

Ожидаемый URL (project site):

`https://saltylooter.github.io/BastionNutrition/`

**Важно:** на GitHub Free Pages для **private** репо недоступны — репо нужно сделать public (или Pro / Cloudflare).

После первого успешного deploy:

1. Repo → **Settings → Pages** → Source: **GitHub Actions**
2. `@BotFather` → Bot Settings → **Configure Mini App** → этот URL
3. Опционально Menu Button → тот же URL
4. Loading colors: `#f3ebe0` / `#c9843a`
5. В `js/social.js` задай `BOT_USERNAME` (без `@`) — тогда share/invite пойдут через `t.me/<bot>?startapp=fire`

## Social (Phase A)

- Шаринг только fantasy-postcard (серия / титул / «день закрыт») — **не** ккал/БЖУ/вес.
- Настоящий fireteam (3–5, presence) = Phase B → [`docs/adr-001-tg-fireteam-backend.md`](../docs/adr-001-tg-fireteam-backend.md) + [`bastion-api/`](../bastion-api/) (Worker+D1). Клиент: `js/api.js`, флаг `FEATURE_FIRETEAM` (off). UI-превью без сервера: `?ft_preview=1` или кнопка в «О игре».

## Что внутри

- D0 onboarding: disclaimer → пресет DT → первая поставка → «Ядро зажглось»
- D1: soft nudge к Night Resolve после 2 логов; D2: повтор last/recent meal в 1 тап
- D3: огонёк серии на home + teach; краткий Night Resolve
- D4: treat/скверна → мягкий peek очистки (skip OK)
- D5: база как игрушка (skip OK); D6: soft invite / открытка (skip OK); D7: праздник недели
- Phase A social: fantasy-открытка другу (без КБЖУ); deep link `startapp=fire` — см. `js/social.js`
- После HQ3: sinks сплава — грузовой отсек / дрон-ремонт / сад мха + смена очистителей (−скверна)
- Мини-игра очистки: пин «Очистка» → тап по пакетам (−3 скверны/день, free delight; не замена `scrub_shift`)
- Дневник поставок (локальная история, без стыда)
- Полоски нормы дня (DT) на home — ориентир, не оценка
- Night Resolve как вечерняя открытка (не таблица)
- Absolute КБЖУ → ресурсы (DT 2000/120/70/220, AlloyYield 32)
- Поставка → delight toast → база/апгрейды → Night Resolve (OQ-01 bands)
- Persist: `localStorage` (+ CloudStorage если доступен)
- Календарный день local + авто-resolve на catch-up
- `Telegram.WebApp`: `ready`, `expand`, header/bg color, MainButton, BackButton, HapticFeedback
- «О игре» — повтор health/legal disclaimer (OQ-06)

Godot-срез (`bastion-godot/`) остаётся архивом / песочницей; **живой клиент = эта папка**.
