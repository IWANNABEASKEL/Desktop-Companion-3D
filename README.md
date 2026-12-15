# Desktop Companion 3D

[Русская инструкция](#ru) · [Download ZIP](https://github.com/IWANNABEASKEL/Desktop-Companion-3D/archive/refs/heads/main.zip)

A Windows desktop companion with four independent slots. Bring your own GLB model, animations and personality. Each slot has separate chat history and memory.

## Quick start

1. Install [Node.js LTS](https://nodejs.org/) with npm. Extract the entire ZIP to a writable folder.
2. Put a self-contained glTF 2.0 model in `characters/character_1/model/character1.glb`.
3. Use embedded clips or copy a compatible pack to `characters/character_1/animations/pack.json`. If a pack includes a **characters** folder, merge it with the one next to **01 Start.cmd**. Back up existing packs before replacing them. Procedural props appear automatically.
4. Attach [Character Instructions.md](Character%20Instructions.md) to an AI chat and ask “Create an English profile for [name and description] following this example.” Save the plain text response in UTF-8 as `characters/character_1/persona/character1.txt`.
5. Double-click **01 Start.cmd**. Allow time for the first dependency download. Choose English or Русский before the first avatar appears. Change the language later in Settings. This also sets the default chat reply language.
6. Open Settings from the tray. Select slot 1 and preset `character_1`. For chat, enter your provider endpoint, model ID and API key if required. Test the connection.

For slots 2–4 change both numbers in the paths. Renaming a button changes its label. The profile field `name` sets the conversational name. Restart after replacing files manually. Enable autonomy in the avatar menu for occasional walks and activities.

## Your files and privacy

**02 Enable Autostart.cmd** and **03 Disable Autostart.cmd** manage startup. **04 Open Saved Data.cmd** opens the slot folders under `%APPDATA%\Desktop Companion 3D\characters`.

Chat sends your message and relevant history to the configured provider. Optional context can include the active app category. Use assets you have permission to use. Keep credentials and personal files private.

For optional Telegram chat with slot 1, create a bot with @BotFather and send your bot /start. Place its token in `telegram_token.txt` and your numeric Telegram user ID in `telegram_owner_id.txt` directly under `%APPDATA%\Desktop Companion 3D`. Restart and enable Telegram in the avatar menu.

## Creating compatible assets

Export a GLB with embedded textures, unique bone names, correct scale and feet at ground level. Test embedded clips such as `idle`, `walk`, `talk`, `dance` and `sit`. External rotation tracks must match the skeleton, rest pose and local axes. See the [animation pack format](app/ANIMATION_PACK_FORMAT.md).

---

<a id="ru"></a>

# Desktop Companion 3D на русском

Компаньон рабочего стола для Windows. Вы выбираете модель, движения и характер. Приложение поддерживает четыре независимых слота.

## Первый запуск

1. Установите [Node.js LTS](https://nodejs.org/) с npm. Распакуйте ZIP полностью в папку, доступную для записи.
2. Скопируйте папку **characters** из совместимого набора движений рядом с **01 Start.cmd**. Подтвердите объединение папок.
3. Положите модель в `characters/character_1/model/character1.glb`. Для встроенных движений GLB шаг 2 можно пропустить.
4. Прикрепите [Character Instructions.md](Character%20Instructions.md) к сообщению в ИИ-чате и напишите «Создай профиль по образцу для [имя и описание персонажа]». Сохраните ответ в UTF-8 как `characters/character_1/persona/character1.txt`.
5. Дважды нажмите **01 Start.cmd**. Дождитесь установки зависимостей. Перед первым появлением модели выберите язык интерфейса и ответов. Позже язык можно изменить в настройках. При следующих запусках окно терминала закрывается после проверки и запуска приложения.
6. В настройках через значок в трее выберите первый слот и пресет `character_1`. Укажите адрес API, модель и при необходимости ключ. Нажмите «Проверить API».

Включите **Автономия** в меню персонажа для самостоятельных прогулок и занятий. Доступные занятия зависят от скелета и пакета движений.

## Telegram по желанию

Для первого слота создайте своего бота в @BotFather и отправьте ему /start. Откройте **04 Open Saved Data.cmd** и поднимитесь на одну папку вверх. В корне `%APPDATA%\Desktop Companion 3D` сохраните два текстовых файла, по одному значению без кавычек.

| Файл | Содержимое |
| --- | --- |
| `telegram_token.txt` | Секретный токен бота |
| `telegram_owner_id.txt` | Ваш числовой Telegram ID |

Перезапустите приложение, включите Telegram в меню и напишите боту в личном чате. Для инициативных сообщений включите автономию. Храните токен только в личном профиле Windows.

**02 Enable Autostart.cmd** добавляет ярлык для входа в Windows. **03 Disable Autostart.cmd** удаляет этот ярлык. **04 Open Saved Data.cmd** открывает папки переписки, памяти и интересов.

- [characters/](characters/) — папки для пользовательских пресетов.
- [examples/](examples/) — пример формата профиля.
- [app/](app/) — исходники приложения и зависимости, которые устанавливаются локально.

Автономные сообщения и Telegram выключены при чистом запуске. API получает текущую реплику и релевантную историю. При включённом контексте ему может передаваться категория активного приложения. Для удалённого API ключ хранится через Windows. Совместимый локальный сервер на loopback можно использовать без ключа.

Используйте модели, движения и тексты, на которые у вас есть права. Пользовательские файлы и переписка не входят в состав репозитория.


## Как добавить компаньона

> **Установка готового набора.** Если в архиве анимаций есть папка `characters`, скопируйте её целиком сюда, рядом с `01 Start.cmd`, и подтвердите объединение. Пакеты уже разложены по `characters/character_1/animations/` и остальным слотам. Положите свой совместимый GLB в соседнюю папку `model/`. Для процедурных занятий приложение создаёт реквизит само. Папку `props/` можно использовать для хранения экспортов геометрии.

## 1. Создайте пресет

Можно начать с готовой пустой папки `characters/character_1`. Для собственного имени скопируйте её рядом и переименуйте, например, в `studio-guide`. Используйте строчные латинские буквы, цифры, дефис или подчёркивание. Имя папки — ID пресета. Имя персонажа для диалога определяется полем `name` внутри профиля, а подпись слота меняется в настройках.

```text
characters/
└── studio-guide/
    ├── model/
    │   └── studio-guide.glb
    ├── animations/
    │   └── studio-guide.json
    └── persona/
        └── studio-guide.txt
```

- **Модель.** Положите самодостаточный GLB 2.0 в `model/`. Текстуры должны находиться внутри GLB. Можно оставить скачанное имя, если в папке один GLB.
- **Движения.** Для совместимого скелета скачайте подходящий JSON из отдельного репозитория движений и положите в `animations/`. Можно оставить скачанное имя при одном JSON в папке. При отсутствии пакета приложение использует доступные встроенные клипы GLB.
- **Характер.** Скопируйте [Character Instructions.md](Character%20Instructions.md) в ИИ-чат, добавьте описание и сохраните полученный текст в UTF‑8 как `persona/studio-guide.txt`. [Пример готового файла](examples/studio-guide/persona/studio-guide.txt).

Если в папке несколько файлов одного типа, приложение сначала ищет файл с именем пресета, затем `model.glb`, `pack.json` или `persona.txt` соответственно. При неоднозначности настройки покажут, какую папку исправить.

## 2. Подключите пресет

Запустите приложение или перезапустите его после ручной замены файлов. Откройте настройки через значок в трее, выберите один из четырёх слотов и выставьте **Preset → studio-guide**. Если заполнить `characters/character_1` до первого запуска, он автоматически предложен для первого слота. Чтобы продолжить работу с активами, импортированными в предыдущую сборку, выберите «Локальный импорт». Кнопки GLB, Animations и Persona копируют выбранный файл в активный именованный пресет или в личные данные выбранного слота при локальном импорте.

Для диалога заполните Endpoint и Model ID. Удалённому API обычно нужен ключ. Локальный сервер на localhost или 127.0.0.1 поддерживается без ключа. Сохраните параметры и нажмите «Проверить API».

## 3. Найдите переписку

**04 Open Saved Data.cmd** открывает `%APPDATA%\Desktop Companion 3D\characters`. В настройках кнопки «Чаты» и «Память» открывают соответствующие папки выбранного слота.

```text
character_1/
├── chats/       переписка в JSON
├── memory/      долговременная память, отношения и контекст
└── interests/   предпочтения и привязки к аудиофайлам
```

Переписка из прежней версии Desktop Companion 3D подхватывается из старого файла памяти при первом чтении. При следующем сохранении она записывается отдельно. Каждая версия модели и профиля получает свою историю в пределах слота. Смена подписи или анимации историю не сбрасывает. Прежняя история снова доступна при возврате к прежнему сочетанию модели и профиля.

В папке репозитория можно хранить собственные пресеты локально. Git по умолчанию игнорирует вложенные файлы области `characters/`, кроме инструкций и пустых заполнителей.

## Автозапуск

Сначала один раз запустите приложение обычным способом. Создайте ярлык входа в Windows через **02 Enable Autostart.cmd**. Через **03 Disable Autostart.cmd** его можно удалить. После перемещения папки запустите файл включения из нового места.



## Названия файлов

Файл `character1.glb` положите в `characters/character_1/model/`, а созданный профиль `character1.txt` — в `characters/character_1/persona/`. Для остальных слотов есть файлы `character2.glb`, `character3.glb`, `character4.glb`. Внутренние ID — `character_1` … `character_4`. Имя в меню можно менять в настройках, сохраняя прежние пути и ID. Название для ИИ читается из `name:` в профиле. При желании подпись в меню задайте отдельно.

## Как создать свою модель и движения

1. **Подготовьте модель в Blender или другом редакторе.** Нужен самодостаточный GLB 2.0 с текстурами внутри. Для подвижной фигуры создайте скелет, назначьте веса мешу и проверьте деформации в исходной позе. Перед экспортом проверьте масштаб, направление вперёд, положение стоп и уникальность имён костей. Обычные GLB приложение масштабирует по высоте. Статическая модель также открывается.
2. **Экспортируйте клипы в тот же GLB.** Используйте осмысленные имена, например `idle`, `walk`, `talk`, `dance`, `sit`. Проверьте в просмотрщике GLB, что клипы попали в файл и работают на той же модели. Если внешнего клипа нет, приложение пробует встроенный клип с подходящим именем, затем idle.
3. **При необходимости сделайте отдельный пакет JSON.** Задайте `version: 1`, длительность клипа и дорожки вращений. Ключ содержит время в секундах и углы XYZ в радианах относительно исходной позы. `binding` сопоставляет условное имя кости в пакете с точным именем кости в GLB. Оси и исходная поза должны совпадать. Подробный пример есть в [формате пакета](app/ANIMATION_PACK_FORMAT.md).
4. **Проверьте каждое занятие.** Стандартные имена — `read` для чтения, `write` для блокнота, `play_piano` для клавиш и `decorate` для капкейка. Общие GLB-клипы могут содержать свои разрешённые объекты и движения. Процедурный реквизит приложения требует совместимых костей, локальных осей и пропорций исходной позы. Если новый скелет существенно отличается, анимируйте предметы и руки для него самостоятельно. Профиль характера описывает привычки и сам по себе не создаёт анимацию или реквизит.
