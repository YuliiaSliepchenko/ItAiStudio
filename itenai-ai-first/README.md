# ITENAI — AI-first Development Studio

Окремий адаптивний лендинг-портфоліо із зоряним Canvas-фоном, який реагує на рух курсора і змінює колір зірок у бренд-палітрі ITENAI.

## Стек
- HTML5: семантична односторінкова структура, SEO-метатеги, доступність.
- CSS3: responsive layout, анімації, бренд-палітра.
- Vanilla JavaScript: Canvas 2D starfield, мобільне меню, фільтрація проєктів, форма, scroll reveal.
- Python 3.10+ / FastAPI: статичний сайт, `/api/projects`, `/api/contact`, `/api/health`.
- SQLite: зберігання заявок. SMTP сповіщення — за бажанням.

## Швидкий старт

```bash
cd itenai-ai-first
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
# source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### AI-помічник у чаті

Заповніть `OPENAI_API_KEY` у локальному `.env` або задайте його в середовищі сервера. `OPENAI_MODEL` за замовчуванням має значення `gpt-4.1-mini`.

```bash
uvicorn app.main:app --port 8001 --env-file .env
```

Чат єнота передає запитання та останні репліки до OpenAI Responses API. Сервер використовує `app/sales_knowledge_base.json` і `app/system_prompt.txt`. Короткий бриф і форма зворотного дзвінка доступні також без ключа OpenAI.

Відкрити **http://127.0.0.1:8000/**. Не відкривайте `static/index.html` як файл: API проєктів і заявки працюють через Python-сервер.

## Розгортання в CloudForge

Підключіть репозиторій GitHub до проєкту в CloudForge та виберіть гілку `main`. CloudForge встановить залежності з кореневого `requirements.txt` і візьме команду запуску з `Procfile`.

- У змінних середовища проєкту задайте `OPENAI_API_KEY`. За потреби додайте `OPENAI_MODEL` і змінні SMTP з кореневого `.env.example`.
- У полі **Health path** задайте `/api/health`.
- У полі **Persistent path** задайте `itenai-ai-first/data`, щоб SQLite зберігала заявки між релізами. Залиште `DATABASE_PATH` незаданою, щоб застосунок використовував цей каталог.
- Запустіть деплой і перевірте чат на сторінці сайту.

## Структура
```text
app/
  main.py         # endpoints / rate limiting / SQLite / optional email
  data.py         # каталог кейсів і статуси
static/
  index.html      # розмітка
  css/style.css   # стилі + адаптивність
  js/main.js      # інтерфейс + інтеграція API
  js/stars.js     # зоряне небо / pointer interactivity
  img/itenai-logo.png
requirements.txt
.env.example
```

## Контакти
Форма **працює**: `POST /api/contact` перевіряє дані, має honeypot та простий ліміт **5 запитів на IP за годину**, зберігає заявку в `data/leads.sqlite3`. За замовчуванням повідомлення на пошту **не відправляється** — налаштуйте SMTP з `.env.example` через змінні середовища. `.env` автоматично не читається; для локального запуску передайте `--env-file .env` в uvicorn або використовуйте менеджер секретів хостингу.

Не публікуйте локальну базу в інтернеті. Для промислового навантаження рекомендовано PostgreSQL, зовнішнє rate limiting, моніторинг і резервні копії. HTTPS налаштовується на рівні хостингу/проксі. Перед реальним збором персональних даних додайте власну політику конфіденційності й посилання на неї у формі.

## Редагування портфоліо
Оновіть дані в `app/data.py`: назви, описи, технології і статуси проєктів. Статуси в демоверсії не слід трактувати як публічно підтверджені завершені клієнтські кейси.

## Підключення до itenaischool.com.ua
**Варіант 1 (рекомендований):** розгорніть окремий Python застосунок на `dev.itenaischool.com.ua` або `studio.itenaischool.com.ua`, а з головного сайту додайте пункт «AI-first Development» із посиланням на нього.

**Варіант 2:** зворотний проксі на `/development/`: потрібні адаптація базових шляхів `/static/`, API `/api/` і конфігурація префіксів у проксі. Не копіюйте просто HTML у CMS без API, інакше форма та кейси не завантажаться.

## Зміна фону
`static/js/stars.js`: масив `palette`, щільність `density`, радіус реакції `radius`, силу відштовхування зірок. Колір основного фону та карток — `static/css/style.css`.

## Права
Оригінальна структура і реалізація; Qberry використано лише як концептуальне натхнення щодо блоків послуг/кейcів, без копіювання їхнього дизайну і контенту.

## Інтерактивний маскот
Компонент `.raccoon-widget` у static/index.html, стилі static/css/raccoon.css, логіка static/js/raccoon.js. PNG та WebP-кадри у static/img. Реакція на курсор реалізована через локальну 2D-деформацію, не 3D-риг. Натискання веде до форми заявки.
