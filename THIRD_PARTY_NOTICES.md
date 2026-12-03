# Компоненты сторонних авторов

- `node_modules/ws` — ws 8.23.1. Полный текст лицензии MIT включён в `node_modules/ws/LICENSE`.
- `public/js/wasm_exec.js` и исходный Go/WASM — сохранённые компоненты из пользовательского HTML. Уведомление Go Authors BSD сохранено в `public/index.html`, автономном HTML и контрольном оригинале.
- Исходные интерфейс, каталог и бинарник получены из приложенного пользователем `LEURA_PLAY(2).html`. Эта сборка не назначает новую лицензию исходному проекту.
- Playwright и тестовый Chromium использовались для проверок; браузерные бинарники не включены в ZIP. Для повторного запуска браузерных тестов см. README.
- cloudflared не включён в 0.12.2. Текст Apache License 2.0 прежнего компонента сохранён в tools/cloudflared/LICENSE для справки.

SSH transport: ssh2 1.17.0, MIT, https://github.com/mscdex/ssh2. See node_modules/ssh2/LICENSE and dependency licenses.
