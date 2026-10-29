# GPT MAX — Agent Engine A1

Функциональная изолированная лаборатория: GOAL → PLAN → SDK TOOL → OBSERVATION → VERIFY → NEXT STEP → RESULT. Это настоящий Agents SDK Runner с официальным ScriptedModel и синтетическими локальными источниками. Реальная LLM inference, внешние tools и production-интеграция отключены.

## Локальный запуск

Поддерживаемая среда: Linux, Python **3.12.14**. Установка зависимостей требует сети; сами запуски выполняются без сети, API keys и providers. Из корня checkout:

```bash
python3.12 -m venv /workspace/a1-venv
/workspace/a1-venv/bin/python -m pip install --require-hashes -r agent-engine-a1/requirements.lock
git clone https://github.com/openai/openai-agents-python.git /workspace/a1-sdk
git -C /workspace/a1-sdk checkout 0dc4cf152bff1f50bdc0e41f28808563406545b2
export A1_SDK_ROOT=/workspace/a1-sdk
cd agent-engine-a1
/workspace/a1-venv/bin/python -m unittest discover -s tests -v
/workspace/a1-venv/bin/python demo.py --work .runs/my-demo --output .runs/my-evidence
```

`--work` должен быть новым каталогом: demo не перезаписывает предыдущие исполнения. Demo запускает три разных процесса, для C намеренно завершает первый и восстанавливает задачу новым процессом. B ожидаемо возвращает `BLOCKED / UNVERIFIED`; общий demo успешен только при правильных A/B/C outcomes и проверенных receipts.

Одна задача и её проверка:

```bash
/workspace/a1-venv/bin/python -m a1 plan --db .runs/task.db --fixture fixtures/a.json --goal 'Проверь проект и документацию'
/workspace/a1-venv/bin/python -m a1 resume --db .runs/task.db --fixture fixtures/a.json --lab-admit --output .runs/report
/workspace/a1-venv/bin/python -m a1 verify --db .runs/task.db --fixture fixtures/a.json
```

Остановка/восстановление, без пересоздания задачи:

```bash
/workspace/a1-venv/bin/python -m a1 run --db .runs/crash.db --fixture fixtures/c.json --lab-admit --crash-after 1
# Предыдущая команда намеренно завершится с кодом 75.
/workspace/a1-venv/bin/python -m a1 resume --db .runs/crash.db --fixture fixtures/c.json --output .runs/recovered
```

Отмена: `python -m a1 cancel --db ... --fixture ...`. Работающий executor наблюдает durable cancellation flag на ближайшей границе; при отсутствии executor следующий `resume` завершает отмену. API cancellation во время dispatched tool с неизвестным исходом даёт `INDETERMINATE`.

`run` создаёт новую задачу; `resume` использует существующую. Без `--lab-admit` задача остаётся `APPROVAL_REQUIRED`. Флаг выдаёт **только fixture admission доверенного harness**, не owner approval. Агент не получает approval tool. CLI exit 0 означает завершение или успешную read/control команду; exit 2 — BLOCKED/FAILED/INDETERMINATE/ожидание допуска. SDK отсутствует или не соответствует pin: `SDK BLOCKED`, без fallback. Полный test suite в такой среде не считается PASS.

## Что реализовано

- Bounded bilingual Planner: естественные запросы анализа проекта/репозитория; необязательное чтение документации. Другие намерения явно BLOCKED. Это ограниченный intent parser и scripted decision policy, не универсальный LLM planner.
- План с входами, зависимостями, условными ветвями, allowlist, evidence predicates и stop conditions. Policy envelope задаётся извне; ни модель, ни корректировка плана не расширяют scope.
- Реальные `Agent`, `Runner.run`, `function_tool`, `ScriptedModel(ModelStep.respond(...))`. Один bounded SDK run выполняет один вызов; следующий получает сохранённые normalized tool outputs. Responder анализирует SDK input и выбирает действие по данным, не по имени demo. Это SDK tool execution, не вызов функции в обход Runner.
- Разные ветви: PR → CI; недоступный CI → commits + Memory с сохранённым пробелом; отсутствие PR → commits + README. Запрос документации дополнительно выбирает File Reader. Первая обнаруженная PR является целевой; v1 не обещает анализ всех PR проекта.
- SQLite WAL/FULL, атомарные state/event и receipt/state updates; process lease; сохранённые operation IDs, SDK call IDs, параметры, источник, время, evidence hashes и проверка.
- На границе шага SDK context восстанавливается из проверенных receipts. Завершённые операции не повторяются. Неполный intent означает неизвестный исход: INDETERMINATE без автоматического retry, даже для read-only fixtures.
- Лимиты: 12 tools, 24 model turns, 30 секунд accumulated active wall time. Crash recovery консервативно включает время после незакрытого active interval, в том числе downtime; штатная пауза время не расходует. Перезапуск не сбрасывает бюджет.
- Детерминированный Verifier проверяет точный источник, binding аргументов и предикаты. Финальный текст модели не является completion evidence. BLOCKED сохраняет частичный отчёт; состояние COMPLETED означает завершённый анализ, а не успешный CI или разрешение merge.

## Контракты и источники

`a1/contracts.py` определяет ToolAdapter, ToolObservation, ApprovalGate, EvidenceSink, TaskRegistryPort и CoreBinding с именами полей существующего Core binding. Tool adapter возвращает status/data/source; источник включает fixture hash, selector и content hash. File Reader читает только ключ `README.md` внутри fixture; произвольных host paths нет.

Evidence Writer — внутренний локальный sink с фиксированными именами файлов. Он не model tool. GitHub transport, настоящая Project Memory и Task Registry write реализованы как disabled ports. A1 не выпускает capability, signed receipt или production task transition и не расширяет прежнюю Broker hash-operation.

`provenance.json` фиксирует исходные PR HEAD, источник P0.6 и Python/SDK/lock identities. `sdk-source.json` содержит точный hash closure SDK Python source. `requirements.lock` — неизменённый lock из #13, с hashes для pip. `evidence/dependencies.json` содержит установленные версии. SDK не устанавливается из произвольного PyPI package: импортируется проверенный source checkout.

`evidence/demos/summary.json` и каталоги A/B/C содержат реальные execution traces. Источники `fixture://...` намеренно синтетические: они не доказывают состояние GitHub production-проекта. `tests-initial.log` сохраняет первичный провал классификации step budget; `tests-final.log` содержит итоговый suite. SHA256SUMS покрывает поставку; privileged replacement всего кода, manifest и журналов не обнаруживается этим же кодом. Это same-author functional evidence, не независимое approval.

## Ограничения и A2

Полный Core Git tree отсутствует. P0.6 основан на archive closure с fail-closed owner-attestation privacy stub. PR #12 остаётся sibling #13, без совместимого repack. A1 не снимает SECURITY_HOLD и не обходит owner/witness/audit gates.

Перед настоящими tools нужны: полный исправленный Core и независимое принятие P0.6; reviewed SDK/Broker profile для новых read-only операций; подключение существующих owner/witness/audit gates; явные project/path scopes и обработка source freshness; отдельный review внешних transports. Audit hook блокирует сеть/subprocess для trusted laboratory execution; это defense in depth, не доказанный OS sandbox для враждебного кода. Зависимости устанавливает оператор до запуска.

A2: supervised read-only adapter одного проекта. Владелец подтверждает точные project scope, plan/policy/source hashes и бюджеты через существующий Core. Runtime проверяет owner/witness/audit evidence и отзыв полномочий перед каждым dispatch. Расширение scope требует нового подтверждения; недоступный gate даёт BLOCKED. Сначала подключить GitHub reads и независимую проверку source/commit identities; Task Registry result write подключать отдельно через существующий контролируемый контракт и readback. Unknown outcome — reconciliation/status-only, без автоматического повторения. Production Site31, workflow #10, Actions, merge и платные API в A1 не используются.
