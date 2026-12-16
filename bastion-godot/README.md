# BASTION — Godot 4 vertical slice

Портретный прототип core loop: поставка → отклик базы → траты сплава → Night Resolve.

UI skin: Press Start 2P + Manrope, key-art атмосфера базы, ward/fog VFX, ui-kit панели.

## Запуск

В репо уже лежит бинарь: `../tools/Godot.app` (Godot 4.3).

1. Открой Godot → Import → папка `bastion-godot`.
2. Нажми **F5** / Play.

Из терминала:

```bash
../tools/Godot.app/Contents/MacOS/Godot --path .
```

## Persist + календарь (OQ-04)

- Сейв: `user://bastion_save.json` (ресурсы, HQ, серия, день, badges).
- Календарный день = local `YYYY-MM-DD`.
- Ручной **Итог дня** в любой момент; **Дальше** открывает следующее утро раньше полуночи.
- Если день с поставками не закрыт к 00:00 / при следующем запуске — авто Night Resolve, потом новый день.
- Пустой пропущенный день гасит серию.

## Smoke

```bash
../tools/Godot.app/Contents/MacOS/Godot --headless --path . -s scripts/smoke_test.gd
```

Ручной чеклист:

1. **Поставка** → Завтрак → Принять (ядро/склад вспыхивают).
2. **Поставка** → Торт → Принять (туман скверны).
3. Накопи сплав → **Смотреть базу** → Ядро → 2.
4. **Итог дня** → Дальше (огонёк серии, дата сдвигается).
5. Перезапусти игру — прогресс на месте.
