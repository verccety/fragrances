# Angular 22 после Angular 11

Путеводитель по **Fragrance Collection**. Открой рядом с этим файлом [`fragrance-stats.ts`](src/app/fragrance-stats/fragrance-stats.ts) и [его шаблон](src/app/fragrance-stats/fragrance-stats.html). Чтобы разобраться в них, достаточно одного нового понятия. **Сигнал хранит текущее значение, а круглые скобки читают его.**

В [`package-lock.json`](package-lock.json) зафиксированы Angular и CDK **22.3.3**, Angular CLI и `@angular/build` **22.3.1**, TypeScript **6.0.3**, RxJS **7.8.2**. Примеры ниже относятся к этой версии проекта. Фрагменты кода местами сокращены до изучаемой детали.

**Для первого чтения** пройди пример со счётчиком, затем разделы про сигналы и связь компонентов. После этого попробуй первое задание в [практике](#практика). Остальные главы можно открывать по мере работы.

| Если хочешь… | Начни здесь |
| --- | --- |
| За несколько минут понять, что происходит при клике | [Один счётчик от начала до конца](#один-счётчик-от-начала-до-конца) · [Шпаргалка](#шпаргалка) |
| Найти аналог `AppModule` и разобраться с DI | [Запуск и зависимости](#запуск-и-зависимости) |
| Разобраться в `signal`, `computed`, `effect` и RxJS | [Состояние и вычисления](#состояние-и-вычисления) · [Обновление экрана](#обновление-экрана) |
| Прочитать `input.required`, `output`, `model`, `@if` и `@for` | [Связь компонентов](#связь-компонентов) · [Синтаксис шаблонов](#синтаксис-шаблонов) |
| Понять поиск, ранги, перетаскивание и фокус | [Список и фильтры](#список-и-фильтры) · [Переименование и фокус](#переименование-и-фокус) |
| Разобрать модальные окна и сравнение ароматов | [Диалоги CDK](#диалоги-cdk) · [Один раунд Refine](#один-раунд-refine) |
| Найти, где живут данные и откуда берутся типы | [Хранение и импорт](#хранение-и-импорт) · [TypeScript в проекте](#typescript-в-проекте) |
| Попробовать небольшую доработку | [Запуск и тесты](#запуск-и-тесты) · [Практика](#практика) · [Диагностика](#диагностика) |
| Узнать, в каких версиях появились эти возможности | [Короткая хронология](#короткая-хронология) |

## Один счётчик от начала до конца

В [`FragranceStats`](src/app/fragrance-stats/fragrance-stats.ts) всего одно поле.

```ts
public readonly stats: InputSignal<CollectionStats> = input.required<CollectionStats>();
```

В Angular 11 ты мог бы написать `@Input() public stats!: CollectionStats;` и вывести `{{ stats.total }}`. Теперь это **обязательный входной параметр**. Angular записывает в него данные родителя, а компонент получает их через `stats()`. Если забыть привязку в родительском шаблоне, сборка сообщит об ошибке. В старой записи один только `!` такой проверки не давал.

Посмотри на три места подряд.

**1. Родитель** в [`app.html`](src/app/app.html) читает рассчитанную статистику из сервиса.

```html
<app-fragrance-stats [stats]="store.stats()" />
```

**2. Дочерний компонент** в [`fragrance-stats.html`](src/app/fragrance-stats/fragrance-stats.html) читает свой вход.

```html
<span class="stats__item">Total: {{ stats().total }}</span>
<span class="stats__item">✅ Enjoyed: {{ stats().personal.get('enjoy') ?? 0 }}</span>
```

**3. Источник** в [`fragrance.store.ts`](src/app/fragrance/fragrance.store.ts) — поле `stats`, объявленное через `computed`. Оно проходит по коллекции и формирует `total` и две таблицы счётчиков `Map`. В `personal` ключом служит личная оценка. Если ни у кого нет `'enjoy'`, вызов `get` вернёт `undefined`, а `?? 0` подставит ноль.

В этой цепочке два разных сигнала. `store.stats` **вычисляет** объект, а `FragranceStats.stats` **принимает** его. Одинаковое имя у них только для удобства. Дочерний компонент ничего не знает о способе хранения коллекции.

### Что произойдёт при клике по оценке

В тестовых данных [`SAMPLE`](src/app/app.testing.ts) четыре аромата. У `Xerjoff Naxos` личная оценка пока не выставлена. Проследим, что меняется после нажатия на кружок `○` в этой строке.

```text
FragranceRow                 toggleStatus.emit()
                                      ↓
App                          store.toggleStatus(entry.item.id)
                                      ↓
FragranceStore               state.update(...)  →  новый массив
                                      │
                  ┌───────────────────┼────────────────────┐
                  ↓                   ↓                    ↓
             stats()               items()           effect(...)
                  ↓                   ↓                    ↓
          статистика и фильтры    строки и экспорт    сохранение в браузере
```

1. [Кнопка в строке](src/app/fragrance-row/fragrance-row.html) вызывает `toggleStatus.emit()`. Имя аромата и его ID передавать не нужно. Они уже известны родителю в текущей итерации цикла.
2. [`App`](src/app/app.html) передаёт `entry.item.id` в `store.toggleStatus`.
3. [`nextStatus`](src/app/fragrance/fragrance.model.ts) выбирает следующее значение цикла `null → 'enjoy' → 'dislike' → null`. Сервис заменяет объект нужной строки и массив коллекции.
4. При следующем чтении `store.stats()` возвращает обновлённые числа. От той же коллекции зависят список, экспорт и сохранение.

**Проверь прогноз.** `Total` остаётся равным 4, `Enjoyed` растёт с 1 до 2, `Disliked` остаётся равным 1. Именно это проверяет блок `describe('stats')` в [`app.spec.ts`](src/app/app.spec.ts). Эти числа относятся к тесту. У тебя в браузере коллекция может быть другой.

## Шпаргалка

Левая колонка — знакомая задача из Angular 11. В правой — как найти её решение в этом коде. Строки с RxJS показывают сходство задач, полной взаимозаменяемости API здесь нет.

| Знакомая запись или задача | В этом проекте | Как читать |
| --- | --- | --- |
| `bootstrapModule(AppModule)` | `bootstrapApplication(App, appConfig)` | Запустить корневой компонент с настройками приложения |
| `declarations` и зависимости шаблона в `NgModule` | `imports` в `@Component` | Что можно использовать в шаблоне именно этого компонента |
| `constructor(private store: FragranceStore)` | `inject(FragranceStore)` | Получить сервис из текущего инжектора |
| `@Input()` | `input()` или `input.required<T>()` | Прочитать вход через `name()` |
| `@Output()` и `EventEmitter<T>` | `output<T>()` | Сообщить о событии через `emit(value)` |
| Пара `@Input() filter` и `@Output() filterChange` | `model.required<FragranceFilter>()` | Дать потомку менять значение с обратной связью |
| Поле состояния или `BehaviorSubject<T>` | `signal<T>(initial)` | Читать через `()`, менять через `set` и `update` |
| Геттер или комбинация `combineLatest` и `map` для текущего состояния | `computed(() => …)` | Рассчитать значение и запомнить результат |
| Ручное сохранение выбора при обновлении списка | `linkedSignal` | Сохранить выбор, пока он допустим |
| Подписка для записи текущего значения во внешнее хранилище | `effect` | Выполнить действие при изменении зависимостей |
| `@ViewChild` и работа с DOM после появления поля | `viewChild` и `afterRenderEffect` | Отследить появление элемента и поставить фокус |
| `*ngIf="value as x"` | `@if (value; as x) { … }` | Показать блок и дать результату имя |
| `*ngFor` и `trackBy` | `@for (item of items(); track item.id) { … }` | Привязать строку к устойчивому ключу |
| Повтор выражения в шаблоне | `@let active = …;` | Назвать локальный результат |
| `styleUrls: ['…']` | `styleUrl: '…'` | Подключить один файл стилей |
| Jasmine, Karma, `TestBed` | Vitest, jsdom, `TestBed` | Angular создаёт компонент, Vitest запускает тест, jsdom даёт DOM |

## Запуск и зависимости

### Где искать AppModule

Пройди от [`src/index.html`](src/index.html) к [`src/main.ts`](src/main.ts). В HTML есть `<app-root></app-root>`. В точке входа Angular получает класс корневого компонента.

```ts
bootstrapApplication(App, appConfig)
  .catch((err: unknown) => console.error(err));
```

Обязанности привычного корневого модуля распределились между тремя местами.

| Где | За что отвечает |
| --- | --- |
| [`main.ts`](src/main.ts) | Запускает приложение через [`bootstrapApplication`](https://angular.dev/api/platform-browser/bootstrapApplication) |
| [`app.config.ts`](src/app/app.config.ts) | Содержит общие провайдеры. [`provideBrowserGlobalErrorListeners()`](https://angular.dev/api/core/provideBrowserGlobalErrorListeners) передаёт глобальные события `error` и `unhandledrejection` обработчику ошибок Angular |
| [`app.ts`](src/app/app.ts) | Определяет `selector`, `templateUrl`, `styleUrl` и зависимости шаблона `App` |

**Standalone** означает, что компонент сам указывает, какие компоненты, директивы и пайпы доступны его шаблону. В Angular 22 это поведение по умолчанию. Отсутствие `standalone: true` ожидаемо. Старые модульные компоненты можно встретить с `standalone: false`. Подробнее в [описании компонентов Angular](https://angular.dev/guide/components).

Проверь это на перетаскивании. В `app.html` написано `cdkDrag`, поэтому `CdkDrag` перечислен в `App.imports`. Маркер `cdkDragHandle` находится внутри шаблона строки, поэтому `CdkDragHandle` перечислен в [`FragranceRow`](src/app/fragrance-row/fragrance-row.ts). Зависимости одного шаблона не становятся автоматически доступными всем потомкам.

Имена `app.ts` и `FragranceStats` без суффиксов `.component` и `Component` соответствуют [соглашению CLI 2025 года](https://angular.dev/cli/new). Тип класса определяй по декоратору. В файле `fragrance.store.ts` стоит `@Injectable`, в `fragrance-stats.ts` — `@Component`.

### Как работает inject

В [`App`](src/app/app.ts) есть такое поле.

```ts
protected readonly store: FragranceStore = inject(FragranceStore);
```

По смыслу это знакомое внедрение зависимости через конструктор. Angular ищет провайдер по токену `FragranceStore`. Декоратор `@Injectable({ providedIn: 'root' })` регистрирует сервис на уровне приложения. Здесь `App` и `FragranceDialogs` получают один экземпляр, поэтому изменения из окна сразу доступны основному списку.

- `public` здесь используют для внешнего API, например входов и выходов.
- `protected` удобно для того, что читается из собственного шаблона.
- `private` оставляют внутренним деталям класса.
- `readonly` запрещает заменить само поле после инициализации. У записываемого сигнала по-прежнему можно вызвать `set`.

**Где разрешён `inject`.** При создании класса средствами Angular доступны инициализаторы полей и конструктор. В обычном вызове `ngOnInit` или обработчике клика этот контекст уже закончился. Получай сервис заранее и обращайся к полю. В [`FragranceStore`](src/app/fragrance/fragrance.store.ts) порядок полей важен — сначала создаётся `storage`, потом выполняется `signal(this.storage.load())`. См. [контекст DI](https://angular.dev/guide/di/dependency-injection-context).

В `app.config.ts` нет настройки маршрутов. Установленные `@angular/router` и `@angular/forms` сами по себе ничего здесь не подключают. Перед тобой один экран с дочерними компонентами и окнами CDK.

### Где искать код для доработки

| Если нужно изменить… | Открой сначала | Затем проверь |
| --- | --- | --- |
| Подпись, значок или порядок переключения оценок | [Справочники в модели](src/app/fragrance/fragrance.model.ts) | [Текстовый формат](src/app/fragrance/fragrance.format.ts) использует эти же значки для чтения старых списков |
| Правила поиска | [`matchesFilter`](src/app/fragrance/fragrance.filter.ts) | [Тесты отображения результатов](src/app/fragrance-filters/fragrance-filters.spec.ts) |
| Какие ароматы считать одной линейкой | [`suggestLines` и `collapseLines`](src/app/fragrance/fragrance.lines.ts) | [Предложения в окне](src/app/suggest-lines-dialog/suggest-lines-dialog.ts) |
| Выбор соперников | [`fragrance.pair-selection.ts`](src/app/fragrance/fragrance.pair-selection.ts) | [Тесты алгоритма](src/app/fragrance/fragrance.refine.spec.ts) |
| Поведение после закрытия окна | [`FragranceDialogs`](src/app/fragrance-dialogs.ts) | Метод [`FragranceStore`](src/app/fragrance/fragrance.store.ts), который применяет результат |
| Цвета и отступы | [`_theme.scss`](src/_theme.scss) и SCSS нужного компонента | [Общие правила](src/styles.scss) для кнопок и окон |

## Состояние и вычисления

### Сначала научись различать четыре операции

Возьмём переключатель `One per line`. Это учебный фрагмент с тем же типом, что у `App.onePerLine`.

```ts
const onePerLine: WritableSignal<boolean> = signal(false);
const before: boolean = onePerLine();
onePerLine.set(true);
onePerLine.update((enabled: boolean) => !enabled);
const after: boolean = onePerLine();
```

| Выражение | Что получится |
| --- | --- |
| `onePerLine` | Сам сигнал. Его можно передать туда, где ожидают источник значения |
| `onePerLine()` | Текущее значение типа `boolean`. В начале оно равно `false` |
| `onePerLine.set(true)` | Запись готового значения. При чтении сразу получишь `true` |
| `onePerLine.update(fn)` | Angular отдаёт в `fn` предыдущее значение и записывает результат. В примере `after` снова равен `false` |

У `before` остаётся значение на момент чтения. Если нужно, чтобы производное значение обновлялось вместе с источником, помести чтение внутрь `computed`.

### Почему у сервиса два поля для одной коллекции

```ts
private readonly state: WritableSignal<Fragrance[]> = signal(this.storage.load());
public readonly items: Signal<readonly Fragrance[]> = this.state.asReadonly();
```

В [`FragranceStore`](src/app/fragrance/fragrance.store.ts) ровно одна коллекция. Вызов `load()` происходит при создании сервиса. Внешний код читает ту же коллекцию через `store.items()`. Менять её принято методами `add`, `remove`, `rename`, `toggleStatus` и `move`.

Здесь три разных ограничения, которые легко перепутать.

| Конструкция | Что она защищает |
| --- | --- |
| `readonly state` | Ссылку на поле класса |
| `Signal<T>` и `asReadonly()` | Публичный API. У читателя нет методов `set` и `update` |
| `readonly Fragrance[]` | Операции над массивом в TypeScript. Например, `items().push(…)` не пройдёт проверку типов |

Объекты внутри массива остаются обычными объектами JavaScript. [`asReadonly()`](https://angular.dev/api/core/WritableSignal) не замораживает их рекурсивно.

### Почему везде копируют массивы и объекты

По умолчанию сигнал сравнивает старое и новое значение через `Object.is`. Если изменить объект внутри массива и вернуть ту же ссылку на массив, подписанные вычисления могут остаться со старым результатом. Даже если после клика одна надпись обновилась, статистика и сохранение могут отстать.

В `FragranceStore.update` и `toggleStatus` используется такой принцип. Ниже оба шага объединены для наглядности.

```ts
public toggleStatus(id: string): void {
  this.state.update((items: Fragrance[]) =>
    items.map((item: Fragrance) =>
      item.id === id ? { ...item, status: nextStatus(item.status) } : item,
    ),
  );
}
```

Массив новый. Объект выбранного аромата новый. Ссылки на остальные ароматы прежние. В `move` тоже создаётся копия, потому что `moveItemInArray` переставляет элементы переданного массива на месте. Похожая логика есть в [`SuggestLinesDialog.toggleMember`](src/app/suggest-lines-dialog/suggest-lines-dialog.ts), где перед изменением копируется `Set`.

### computed — значение, которое можно вывести из других

В [`FragranceExport`](src/app/fragrance-export/fragrance-export.ts) строка экспорта зависит от коллекции.

```ts
protected readonly formatted: Signal<string> = computed(() => formatList(this.items()));
```

1. При первом чтении `formatted()` Angular выполняет функцию. По вызову `this.items()` он узнаёт зависимость.
2. Пока вход не менялся, повторное чтение возвращает сохранённый результат.
3. После изменения входа при следующем чтении Angular заново получает актуальный результат.

Это ответ на привычный вопрос **«Разве можно вызывать функции из шаблона?»** Синтаксис у `formatted()` и `formatList(items())` похожий. Первый вариант читает кешируемое вычисление, второй напрямую вызывает форматирование при каждой проверке этого выражения. Обычные методы допустимы, стоимость их вызова по-прежнему важна.

Зависимости определяются по **фактически выполненным синхронным чтениям**. Посмотри на [`RefineDialog.showSummary`](src/app/refine-dialog/refine-dialog.ts).

```ts
protected readonly showSummary: Signal<boolean> = computed(
  () => this.summaryRequested() || this.session().current === null,
);
```

Когда `summaryRequested()` равно `true`, оператор `||` пропускает вторую часть. В этом запуске `showSummary` зависит только от первого сигнала. После `Keep going` первое значение становится `false`, и вычисление снова читает `session()`. Другие вычисления диалога при этом могут продолжать зависеть от сессии.

Чтение после `await` уже находится за границей синхронного отслеживания. Поэтому здесь асинхронный обработчик получает данные, записывает их в сигнал, а `computed` синхронно формирует представление. Подробнее в [руководстве по сигналам](https://angular.dev/guide/signals).

### effect — действие при изменении данных

У [`FragranceStore`](src/app/fragrance/fragrance.store.ts) есть конструктор, хотя зависимости получены выше через `inject`.

```ts
constructor() {
  effect(() => this.storage.save(this.state()));
}
```

Angular запускает эффект как минимум один раз. Внутри читается `state()`, поэтому изменение коллекции планирует повторное выполнение. В данном случае Angular синхронизирует состояние с внешним API браузера.

**Важна разница во времени.** После `state.set(next)` новое значение уже можно прочитать через `state()`. Выполнение эффекта и обновление DOM Angular планирует отдельно. Несколько последовательных записей могут привести к одному сохранению конечного состояния. Если нужен журнал каждого нажатия, фиксируй события в обработчике.

В Angular 22 [корневой эффект](https://angular.dev/api/core/effect) такого сервиса выполняется в начале синхронизации, до проверки компонентов. Эффект компонента запускается перед проверкой соответствующего компонента. Для доступа к уже созданному полю ввода есть [`afterRenderEffect`](#переименование-и-фокус).

В обычном случае [Angular сам уничтожает эффект](https://angular.dev/guide/signals/effect) вместе с контекстом, в котором он создан. У корневого сервиса это время жизни приложения, у строки — время жизни компонента. Если внутри эффекта создаётся таймер или подписка, их можно остановить через `onCleanup` перед следующим запуском или уничтожением эффекта. Для синхронного `storage.save` освобождать ресурсы не требуется.

### Что выбрать для нового кода

| Вопрос | Выбор | Пример |
| --- | --- | --- |
| Кто-то явно меняет это значение? | `signal` | Текст черновика `draft` |
| Значение полностью определяется другими данными? | `computed` | Счётчики, видимые строки, текст экспорта |
| Пользователь выбирает значение, но при обновлении источника выбор может стать недопустимым? | `linkedSignal` | ID редактируемой строки |
| Нужно синхронизировать данные с внешним API? | `effect` | Запись коллекции в `localStorage` |
| Требуется уже отрисованный элемент? | `afterRenderEffect` | Фокус и выделение текста |
| Действие имеет смысл только при конкретном клике? | Обычный метод | Скачивание резервной копии |

### Если привык к BehaviorSubject и async pipe

`BehaviorSubject.value` и `signal()` позволяют синхронно получить текущее значение. `subject.next(value)` по задаче похож на `signal.set(value)`. В шаблоне чтение сигнала само регистрирует зависимость, так что `items()` можно использовать без `async`.

У потока событий другие свойства. Два нажатия одной стрелки — два отдельных события даже при одинаковом значении клавиши. Сигнал, в который дважды подряд записали `'left'`, по умолчанию не оповестит потребителей о второй равной записи. Поэтому [`DialogFrame`](src/app/dialog-frame/dialog-frame.ts) слушает `keydownEvents.subscribe(...)`, а [`RefineDialog`](src/app/refine-dialog/refine-dialog.ts) хранит **текущее состояние** сравнения в сигнале. RxJS здесь остаётся полезен.

## Связь компонентов

В [`app.html`](src/app/app.html) рядом встречаются три механизма. Чтобы понять конкретную строку, посмотри на направление передачи данных.

### Сверху вниз через input

В [`FragranceControls`](src/app/fragrance-controls/fragrance-controls.ts) кнопка `Refine` доступна, когда в рейтинге минимум два аромата.

```ts
public readonly canRefine: InputSignal<boolean> = input.required<boolean>();
```

Родитель пишет `[canRefine]="store.items().length > 1"`, а [кнопка потомка](src/app/fragrance-controls/fragrance-controls.html) читает `[disabled]="!canRefine()"`. Конкретное значение приходит от Angular. У `InputSignal` нет `set`.

У [`FragranceRow`](src/app/fragrance-row/fragrance-row.ts) есть и входы со значением по умолчанию. Например, `input(false)` даёт `false`, если привязки нет. Вариант `input<string | null>(null)` позволяет явно передать отсутствие заголовка группы.

**Ловушка при создании компонента.** Обязательный вход ещё может быть пуст в конструкторе. Для зависимого значения используй `computed(() => personalStatus(this.fragrance().status))`, который будет прочитан шаблоном после привязки. Прямое чтение входа при создании поля может вызвать [NG0950](https://angular.dev/errors/NG0950). К `ngOnInit` начальные входы уже доступны.

### Снизу вверх через output

```ts
public readonly add: OutputEmitterRef<string> = output<string>();

protected addItem(input: HTMLInputElement): void {
  this.add.emit(input.value);
  input.value = '';
}
```

В родителе `(add)="store.add($event)"` получает строку. В `(click)` на обычной кнопке `$event` был бы событием браузера. Тип зависит от того, на что подписались.

[`output()`](https://angular.dev/guide/components/outputs) возвращает объект для отправки событий. Текущего значения у него нет. Для `output<void>()` достаточно `emit()` без аргументов. Пользовательские события Angular не всплывают по DOM. Например, сообщение `toggleStatus` явно обрабатывает `App`.

### В обе стороны через model

Открой [`FragranceFilters`](src/app/fragrance-filters/fragrance-filters.ts). В Angular 11 для двусторонней привязки можно было объявить пару полей.

```ts
@Input() public filter!: FragranceFilter;
@Output() public readonly filterChange: EventEmitter<FragranceFilter> =
  new EventEmitter<FragranceFilter>();
```

Здесь ту же договорённость об именах реализует [`model.required`](https://angular.dev/guide/components/inputs#model-inputs).

```ts
public readonly filter: ModelSignal<FragranceFilter> = model.required<FragranceFilter>();

protected search(name: string): void {
  this.filter.update((filter: FragranceFilter) => ({ ...filter, name }));
}
```

У модели есть чтение, `set` и `update`. Angular создаёт соответствующий выход `filterChange`. Когда потомок записывает новое значение, родитель получает его через двустороннюю привязку.

```html
<app-fragrance-filters
  [stats]="store.stats()"
  [(filter)]="filter"
  [(onePerLine)]="onePerLine"
  (suggestLines)="openDialog({ kind: 'suggest' })"
/>
```

Обрати внимание на **скобки справа**. В `[stats]="store.stats()"` передаётся готовый объект. В `[(filter)]="filter"` целью записи служит сам записываемый сигнал родителя. Если мысленно развернуть эту одну привязку, получится `[filter]="filter()"` и `(filterChange)="filter.set($event)"`. Вариант `[(filter)]="filter()"` не даёт Angular цели, в которую можно записать результат.

В [поле поиска](src/app/fragrance-filters/fragrance-filters.html) есть ещё `(input)="search(searchInput.value)"`. Слово `input` в круглых скобках здесь обозначает событие HTML-поля. Это третье употребление знакомого слова, рядом с элементом `<input>` и функцией Angular `input()`. Для этого сценария `ngModel` и `FormsModule` не нужны.

## Синтаксис шаблонов

### Условия и локальные имена

В Angular 11 сообщение об ошибке могло выглядеть так.

```html
<p *ngIf="storageError as message" role="alert">{{ message }}</p>
```

В [`app.html`](src/app/app.html) та же идея выражена встроенным блоком.

```html
@if (store.storageError(); as message) {
  <p class="storage-error" role="alert">{{ message }}</p>
}
```

`as message` даёт имя результату выражения внутри блока. Если значение ложно, блок не создаётся. Поэтому для числа, у которого допустим ноль, проверь условие явно. Например, `@if (index !== null)` покажет и первую позицию с индексом `0`.

В [строке аромата](src/app/fragrance-row/fragrance-row.html) ветки `@if (editing())` и `@else` переключают поле ввода и текст. Ветка, которая перестала выполняться, удаляется вместе со своими DOM-элементами. Это важно для фокуса.

### Цикл и идентичность строки

Знакомой паре `*ngFor` и `trackBy` соответствует [`@for`](https://angular.dev/guide/templates/control-flow) с обязательным `track`. Вот упрощённый цикл из `App`, в котором оставлены два обязательных входа строки.

```html
@for (entry of visibleItems(); track entry.item.id) {
  <app-fragrance-row [fragrance]="entry.item" [rank]="entry.rank" />
}
```

Когда аромат переходит с 11-го места на 10-е, меняются его `rank` и объект `entry`. Поле `entry.item.id` остаётся прежним. По нему Angular связывает новую запись с существующей строкой и может переместить её, сохранив экземпляр компонента. Если строка исчезла при поиске, её экземпляр уничтожается. Ключ не хранит удалённую строку в кеше.

| Где смотреть | Ключ | Зачем |
| --- | --- | --- |
| [Рейтинг](src/app/app.html) | `entry.item.id` | Названия могут повторяться, позиции меняются |
| [Кнопки оценок](src/app/fragrance-filters/fragrance-filters.html) | `option.value` | Внутри каждой группы значение уникально, включая единственный `null` |
| [Выбор линейки](src/app/line-dialog/line-dialog.html) | `line.key` | Названия нормализованы для сравнения |
| [Превью импорта](src/app/import-dialog/import-dialog.html) | `$index` | До пяти строк без собственного состояния. В старых файлах и тексте нет ID |
| [Предложенные линейки](src/app/suggest-lines-dialog/suggest-lines-dialog.html) | `$index` у группы, `member.id` у аромата | Порядок групп фиксирован на время диалога, черновик берётся по тому же индексу |

Внутри цикла `$index` отсчитывается с нуля, `$first` отмечает первую итерацию. В легенде `@if (!$first)` добавляет стрелку между оценками. Запись `let i = $index` в заголовке `@for` создаёт короткое имя переменной цикла.

### Разница между @let, as и ссылкой с решёткой

В [`fragrance-filters.html`](src/app/fragrance-filters/fragrance-filters.html) одно выражение отвечает и за оформление, и за состояние кнопки для экранного диктора.

```html
@for (option of personalStatuses; track option.value) {
  @let active = filter().statuses.includes(option.value);
  <button
    [class.filters__chip--active]="active"
    [attr.aria-pressed]="active"
    (click)="toggleStatusFilter(option.value)"
  >
    {{ option.label }}
  </button>
}
```

- `@let active = …;` даёт имя выражению в текущем представлении. Angular поддерживает значение в актуальном состоянии. Переприсвоить его вручную нельзя. Это удобно даже для `false`.
- `@if (…; as message)` связывает локальное имя с условием показа блока.
- `<input #searchInput>` даёт ссылку на DOM-элемент. В `search(searchInput.value)` доступна типизированная строка. У `$event.target` тип шире, поэтому работа через ссылку удобна при включённом [`strictTemplates`](https://angular.dev/tools/cli/template-typecheck).

Эти [локальные переменные](https://angular.dev/guide/templates/variables) видны в своём представлении и его вложенных блоках. В `@let` в конце нужна точка с запятой.

### Что из старого синтаксиса сохранилось

`@if` и `@for` встроены в компилятор, для них не требуется `CommonModule`. При этом структурные директивы со звёздочкой по-прежнему существуют. Например, `*cdkDragPlaceholder` указывает CDK шаблон свободного места во время перетаскивания.

[`FragranceRow`](src/app/fragrance-row/fragrance-row.ts) задаёт через `host` класс `frag-row`, атрибут `data-tier` и класс начала группы. Они появляются на самом `<app-fragrance-row>`. В [SCSS строки](src/app/fragrance-row/fragrance-row.scss) правило `:host([data-tier='top10'])` окрашивает полосу первой десятки. Чтобы поменять цвет полосы, ищи его там, а границу десятки — в [`fragrance.tiers.ts`](src/app/fragrance/fragrance.tiers.ts).

`<app-fragrance-stats … />` — короткая запись компонента без вложенного содержимого. В [`DialogFrame`](src/app/dialog-frame/dialog-frame.html) тег `<ng-content />` отмечает место для содержимого, переданного вызывающим шаблоном. Сам механизм [проекции](https://angular.dev/guide/components/content-projection) знаком по Angular 11.

## Обновление экрана

В этом проекте действуют два независимых правила. Их полезно различать при отладке.

| Вопрос | Что делает Angular 22 |
| --- | --- |
| Как Angular узнаёт, что пора синхронизировать экран? | В режиме [zoneless](https://angular.dev/guide/zoneless) получает уведомления от сигналов, привязанных обработчиков событий, `markForCheck()` и других API Angular |
| Какие компоненты нужно проверить? | При [`OnPush`](https://angular.dev/best-practices/skipping-subtrees) Angular может пропускать незатронутые поддеревья. Среди причин для проверки — изменение входа, событие в поддереве и изменение прочитанного шаблоном сигнала |

Начиная с Angular 21 режим без Zone.js используется по умолчанию. С Angular 22 по умолчанию применяется `OnPush`. В [`app.config.ts`](src/app/app.config.ts) нет `provideZoneChangeDetection()`, а компоненты проекта не переопределяют стратегию. Если встретишь [`ChangeDetectionStrategy.Eager`](https://angular.dev/api/core/ChangeDetectionStrategy), это название привычной стратегии с проверкой компонента при каждом проходе, который до него дошёл.

### Почему после setTimeout меняется текст кнопки

В [`FragranceExport.copyToClipboard`](src/app/fragrance-export/fragrance-export.ts) успешная запись в буфер устанавливает `copied`, затем таймер сбрасывает флаг.

```ts
this.copied.set(true);
this.resetTimer = setTimeout(() => this.copied.set(false), 2000);
```

[Шаблон](src/app/fragrance-export/fragrance-export.html) читает `copied()` в тексте и классе кнопки. Когда таймер вызывает `set(false)`, Angular получает уведомление через сигнал. Простое присваивание обычному полю внутри произвольного таймера само по себе такого уведомления не даёт.

Обычные поля всё ещё полезны. Идентификатор таймера `resetTimer` нужен только для `clearTimeout`. В [`ImportDialog`](src/app/import-dialog/import-dialog.ts) число `readId` позволяет отбрасывать устаревшие ответы. Шаблон их не читает, поэтому им хватает обычных полей.

## Список и фильтры

Большая часть поведения списка определяется порядком операций в [`App`](src/app/app.ts). Чтобы разобраться с конкретным номером строки, пройди по цепочке сверху вниз.

```text
store.items()             полный рейтинг, порядок задаёт массив
      ↓
onePerLine()              при необходимости оставить лидера каждой линейки
      ↓
ranking()                 присвоить rank, tier, tierLabel и hiddenCount
      ↓
visibleItems()            применить поисковую строку и оценки
      ↓
@for                      показать оставшиеся строки с их номерами
```

**Пример из [теста поиска](src/app/fragrance-filters/fragrance-filters.spec.ts).** В `SAMPLE` аромат `Tom Ford Noir Extreme` занимает третье место. При поиске `NOIR` он единственный на экране. Его `$index` равен 0, `entry.rank` равен 3. Счётчик `Total` по-прежнему равен 4, поскольку он вычисляется по полной коллекции.

**Другой пример.** Пусть первые три места занимают A, B и C, а A и B входят в одну линейку. После `One per line` останутся A с пометкой `+1` и C на втором месте. Если теперь искать только B, список будет пуст. [`collapseLines`](src/app/fragrance/fragrance.lines.ts) уже скрыл B до поиска. Чтобы увидеть B, выключи сворачивание линеек.

Ещё три правила помогают предсказать результат.

- [`matchesFilter`](src/app/fragrance/fragrance.filter.ts) объединяет выбранные статусы одной группы через «или», разные группы и поиск — через «и». `Clear filters` очищает группы оценок, сохраняя поисковую строку.
- [`tierForRank`](src/app/fragrance/fragrance.tiers.ts) выбирает диапазон 1–10, 11–25, 26–50 или 51 и ниже по рейтингу. При активном поиске или фильтре заголовки скрыты, цветовые полосы остаются.
- `ranking` зависит от факта фильтрации через `isFiltering()`, а `visibleItems` читает сам фильтр. При переходе от `NO` к `NOIR` фильтрация остаётся включённой. При неизменных коллекции и режиме линеек можно использовать уже рассчитанные ранги.

### Почему стрелки работают, а перетаскивание отключается

В [`app.html`](src/app/app.html) директива `cdkDropList` задаёт область списка, `cdkDrag` — перемещаемую строку. Внутри строки `cdkDragHandle` задаёт место захвата. [CDK Drag & Drop](https://angular.dev/guide/drag-drop) сообщает индексы через `cdkDropListDropped`. Порядок массива меняет приложение в `onDrop → store.move`.

При поиске `NOIR` индекс 0 означал бы первый аромат полной коллекции, хотя на экране выбран третий. Поэтому `canDrag()` требует полного списка, выключенного `One per line` и отсутствия переименования. Стрелки работают через `moveBy(id, offset)` и находят запись по ID во всём рейтинге. При поиске такая стрелка способна поменять местами видимый и скрытый ароматы. В режиме `One per line` стрелки тоже отключены.

## Переименование и фокус

В этом сценарии одновременно работают `linkedSignal`, `viewChild` и `afterRenderEffect`. У каждого своя задача.

### Как выбрать строку и не заблокировать список

[`FragranceRow.beginRename`](src/app/fragrance-row/fragrance-row.ts) копирует название в свой `draft` и отправляет `startRename`. У каждой строки свой черновик. [`App`](src/app/app.html) хранит ID выбранной строки, потому что остальные строки должны узнать о блокировке.

Из [`app.ts`](src/app/app.ts) возьмём объявление `editingId`.

```ts
protected readonly editingId: WritableSignal<string | null> =
  linkedSignal<RankedItem[], string | null>({
    source: this.visibleItems,
    computation: (rows, previous) => {
      const id: string | null = previous?.value ?? null;
      return id && rows.some(({ item }) => item.id === id) ? id : null;
    },
  });
```

Слева в `linkedSignal<RankedItem[], string | null>` указан тип источника, справа — тип хранимого выбора.

- `source: this.visibleItems` передаёт Angular функцию чтения. Она будет давать актуальные строки при пересчёте.
- `rows` — новое значение источника. У `previous` есть `source` с предыдущими строками и `value` с прежним выбором. При первом вычислении `previous` отсутствует.
- При клике можно вручную вызвать `editingId.set(id)`. При изменении списка `computation` проверит, остаётся ли этот ID допустимым.

| Действие | Видимые строки | `editingId()` | Что увидишь |
| --- | --- | --- | --- |
| Открыть список | A, B | `null` | Все строки доступны |
| Нажать карандаш у B | A, B | `'B'` | Поле ввода у B, остальные строки заблокированы для редактирования |
| Оставить поиском только B | B | `'B'` | Черновик остался |
| Изменить поиск так, чтобы осталась A | A | `null` | Редактирование завершилось без сохранения, блокировка снята |
| Очистить поиск | A, B | `null` | Отображается исходное название B |

С обычным `signal` пришлось бы отдельно сбрасывать ID при каждом способе скрыть строку. У `computed` нет ручного `set` для клика. [`linkedSignal`](https://angular.dev/guide/signals/linked-signal) сочетает ручную запись с правилом пересчёта.

### Как Angular находит появившийся input

В [`fragrance-row.html`](src/app/fragrance-row/fragrance-row.html) элемент с `#renameInput` появляется только внутри `@if (editing())`. Привычный `ngAfterViewInit` выполняется один раз для экземпляра строки. Пользователь может начать и отменить переименование десять раз за время её жизни.

В классе строки запрос `viewChild` возвращает сигнал. Ниже тот же механизм с явными типами.

```ts
private readonly renameInput: Signal<ElementRef<HTMLInputElement> | undefined> =
  viewChild<ElementRef<HTMLInputElement>>('renameInput');

constructor() {
  afterRenderEffect(() => {
    const input: HTMLInputElement | undefined = this.renameInput()?.nativeElement;
    input?.focus();
    input?.select();
  });
}
```

При первом отображении строки запрос обычно возвращает `undefined`. Когда Angular создаёт поле, результат запроса меняется. После отрисовки эффект получает HTML-элемент, фокусирует его и выделяет текст. При закрытии поля запрос снова даёт `undefined`. Вот зачем здесь `?.` и почему обязательный `viewChild.required` был бы неуместен.

Обрати внимание, что эффект не читает `draft()`. Каждый введённый символ меняет черновик, но не вызывает повторное выделение текста. Если добавить в этот эффект отладочное чтение `draft()`, оно само станет зависимостью и может изменить поведение поля.

Проверки фокуса, снятия блокировки и отмены есть в [`fragrance-row.spec.ts`](src/app/fragrance-row/fragrance-row.spec.ts). Детали API описаны в руководствах по [запросам представления](https://angular.dev/guide/components/queries) и [`afterRenderEffect`](https://angular.dev/api/core/afterRenderEffect).

## Диалоги CDK

Если ты работал с `MatDialog`, схема знакомая. В этом приложении используется [CDK Dialog](https://material.angular.dev/cdk/dialog/overview) со своими шаблонами и SCSS. Для ориентира соответствия такие.

| В Angular Material | В CDK этого проекта |
| --- | --- |
| `MatDialog` | `Dialog` |
| `MAT_DIALOG_DATA` | `DIALOG_DATA` |
| `MatDialogRef` | `DialogRef` |
| `ref.afterClosed()` | `ref.closed`, свойство с Observable |

### Как найти окно, которого нет в app.html

1. В [`app.html`](src/app/app.html) найди `openDialog({ kind: 'line', fragrance: entry.item })`.
2. [`App.openDialog`](src/app/app.ts) завершает переименование и передаёт запрос сервису.
3. [`FragranceDialogs.open`](src/app/fragrance-dialogs.ts) проверяет `openDialogs.length`, выбирает ветку `switch` и передаёт данные в CDK.
4. CDK создаёт окно в отдельном контейнере поверх страницы. Поэтому в тестах поиск по одному `fixture.nativeElement` может не найти окно.
5. [`LineDialog`](src/app/line-dialog/line-dialog.ts) получает данные через `inject(DIALOG_DATA)`. При подтверждении он вызывает `dialog.close(name)`.
6. В подписке на `closed` сервис решает, вызывать ли `store.setLine`.

Наиболее полезный фрагмент для знакомства с типами CDK — ветка выбора линейки.

```ts
this.dialog
  .open<string | null, FragranceSelection>(LineDialog, {
    ...OPTIONS,
    autoFocus: '.line-dialog__input',
    data: { ranking, fragrance: request.fragrance },
  })
  .closed.subscribe((line: string | null | undefined) => {
    if (line !== undefined) {
      this.store.setLine(request.fragrance.id, line);
    }
  });
```

Здесь первый параметр типа означает **результат**, второй — **входные данные**. У `closed` дополнительно возможен `undefined`, если окно закрыли без результата. Переданный `ranking` — значение `store.items()` на момент открытия, то есть ссылка на текущий массив. В диалог передают снимок данных для работы с черновиком. Глубокого копирования CDK не делает.

| Окно | Что получает | Что возвращает при подтверждении | Что меняет сервис |
| --- | --- | --- | --- |
| [Import](src/app/import-dialog/import-dialog.ts) | Файл или текст от пользователя | `CollectionImport` | Через `replaceAll` восстанавливает список и доступную историю сравнений |
| [Line](src/app/line-dialog/line-dialog.ts) | Аромат и рейтинг | Строку или `null` | Устанавливает линейку или убирает привязку |
| [Suggest lines](src/app/suggest-lines-dialog/suggest-lines-dialog.ts) | Рейтинг | `ReadonlyMap<string, string>` | Назначает линейки по ID через `setLines` |
| [Find Its Place](src/app/placement-dialog/placement-dialog.ts) | Аромат и рейтинг | Индекс типа `number` | Перемещает один аромат через `moveTo` |
| [Refine](src/app/refine-dialog/refine-dialog.ts) | Рейтинг, история сравнений и незаконченная проверка | `{ order, votes, followUp }` | Применяет порядок, сохраняет ответы и запоминает следующий вопрос в памяти |

**Две проверки, которые легко сломать при рефакторинге.** У `Line` значение `null` означает явное удаление привязки. У `Placement` индекс `0` означает первое место. Проверка `if (result)` потеряла бы обе команды. Поэтому в этих ветках сравнивают с `undefined`.

### За что отвечает общая рамка

- `OPTIONS` в сервисе задаёт размеры, затемнение, связь с заголовком и начальный фокус. Для импорта и выбора линейки есть отдельные селекторы полей.
- CDK обрабатывает Escape, клик по фону и удержание фокуса внутри модального окна. После закрытия он возвращает фокус на прежний элемент, если тот ещё доступен.
- [`DialogFrame`](src/app/dialog-frame/dialog-frame.ts) выводит общий заголовок и кнопку закрытия, отсеивает автоповтор клавиш и сочетания с модификаторами. Вложенное содержимое передаётся через [`ng-content`](src/app/dialog-frame/dialog-frame.html).
- Потоки `DialogRef` завершаются при закрытии окна. Этим объясняется короткая подписка на `closed`. Для произвольного долгоживущего потока нужно отдельно решить, когда завершать подписку. См. [документацию CDK в репозитории Angular](https://github.com/angular/components/blob/main/src/cdk/dialog/dialog.md).

Общие стили `.modal`, `.modal-backdrop`, `.btn` и `.comparison` лежат в [`src/styles.scss`](src/styles.scss). Стили конкретного окна лежат рядом с его шаблоном. При стандартной [инкапсуляции стилей](https://angular.dev/guide/components/styling) правило из `app.scss` ограничено шаблоном `App`. Это объясняет, почему стили общей рамки находятся в глобальном файле.

## Один раунд Refine

Здесь полезно открыть рядом [шаблон](src/app/refine-dialog/refine-dialog.html), [класс окна](src/app/refine-dialog/refine-dialog.ts) и [алгоритм](src/app/fragrance/fragrance.refine.ts). Вопрос «какая карточка слева?» решает компонент. Вопрос «как изменится порядок после ответа?» решает функция `answerRefine`.

| Поле | Тип состояния | Смысл |
| --- | --- | --- |
| `data`, `byId` | Обычные поля | Данные при открытии и быстрый поиск аромата по ID |
| `session` | `WritableSignal<RefineSession>` | Текущая пара, черновой порядок, уже заданные вопросы, ответы |
| `history` | `WritableSignal<RefineSession[]>` | Предыдущие состояния текущей сессии для кнопки `Back` |
| `savedPairs`, `showHistory` | Массив и `WritableSignal<boolean>` | Сохранённые результаты прошлых сессий и видимость экрана `Pair history` |
| `summaryRequested` | `WritableSignal<boolean>` | Пользователь нажал `Done` |
| `cards`, `moves`, `showSummary`, `pairLabel` | `computed` | Стороны карточек, список перемещений, видимость итогов и подпись к паре |

Разберём конкретную пару. В черновике порядок `A, B, C`. Сравниваются A и C, а `upperOnLeft` равен `false`. Значит, слева показан **C**, справа **A**. Значения `upper` и `lower` описывают позиции в рейтинге, `left` и `right` — стороны экрана.

1. Нажатие ← приходит в `DialogFrame`. Он отправляет `arrow.emit('left')`. Обработчик `onArrow` берёт `cards.left.answer` и получает `'lower'`. Клик по левой карточке приводит к тому же ответу.
2. `answer` кладёт прежнюю сессию в `history`, передаёт её в `answerRefine` и записывает результат в `session`.
3. Более низкий C победил A. У пары ещё нет истории, и после ответа модель даёт C больше 70% на победу при решающем исходе. Новый черновик — `C, A, B`. Итог покажет перемещение C с 3-го на 1-е место. В основном списке пока остаётся `A, B, C`.
4. `Back` восстановит прежнюю сессию. `Done` покажет итоги. `Apply` вызовет `finish()` и вернёт результат сервису. Escape отбросит черновик.
5. Если ответы есть, а порядок не поменялся, кнопка `Save answers` вызовет `finish()` и сохранит сравнения. `Cancel` и крестик общей рамки закроют окно без результата. Это различие проверяет [`refine-dialog.spec.ts`](src/app/refine-dialog/refine-dialog.spec.ts).

Для перестановки в пределах пяти мест по одному ответу нужна вероятность победы от 70% по обновлённым оценкам. [`winProbability`](src/app/fragrance/fragrance.rating.ts) считает её среди исходов без ничьей. При сильном противоречии с историей или большом расстоянии Refine ищет подтверждение. Если победитель не подтвердил скачок вверх, алгоритм может проверить, не стоит ли проигравший слишком высоко.

Если аромат №2 обошёл явного фаворита №1, `pending.kind === 'verify'` запускает прямую перепроверку. Карточки меняются сторонами, появляется метка `Confirm choice`. Повторный выбор №2 предлагает поменять соседей местами и засчитывается как одна победа. Так же проверяются другие соседи.

При `Skip` Refine ищет другого соперника. Пропуск не добавляет голос. Если полезные вопросы для поиска позиции закончились, а сдвиг подтверждают результаты хотя бы с двумя разными соперниками, он попадает в черновик. У ничьей (`Same`) поле `winner` равно `null`. Она повышает вес мест рядом с соперником и не считается победой ни одной стороны.

**Как прочитать `@if (!showHistory() && !showSummary() && cards(); as cards)`.** До точки с запятой `cards()` читает сигнал компонента. Внутри блока `cards` — локальный результат выражения. Поэтому у `cards.left.item` скобок уже нет.

И ещё одна деталь. `<button appComparisonCard>` — это [компонент с селектором `button[appComparisonCard]`](src/app/comparison-card/comparison-card.ts). Атрибут выбирает компонент прямо на нативной кнопке. У неё сохраняется обычное клавиатурное поведение. [Такой селектор](https://angular.dev/guide/components/selectors) может принадлежать компоненту с собственным шаблоном.

Для сравнения открой [`fragrance.placement.ts`](src/app/fragrance/fragrance.placement.ts). `Placement` ищет место для одного аромата, сужая диапазон позиций среди остальных. `Refine` последовательно уточняет порядок уже составленного списка. Обе функции принимают источник случайных чисел, поэтому в тесте можно повторить нужный сценарий.

### Как Refine выбирает следующую пару

При открытии окна [`ComparisonLog.snapshot()`](src/app/fragrance/fragrance.comparison-log.ts) оставляет только ароматы из текущей коллекции. [`startRefine`](src/app/fragrance/fragrance.refine.ts) создаёт черновик в твоём порядке и строит индекс сохранённых пар. Когда результатов ещё нет, Refine начинает с давно не проверявшихся ароматов, обычно в пределах пяти позиций.

1. **Оценка предпочтений.** [`fitRatings`](src/app/fragrance/fragrance.rating.ts) берёт ручной порядок за начальную оценку. Модель Bradley–Terry учитывает связи между парами. Если A регулярно побеждает B, а B побеждает C, алгоритм получает информацию об A и C ещё до их первой встречи. [Расширение Дэвидсона](https://link.springer.com/article/10.3758/s13428-021-01714-2) учитывает ничью как отдельный исход.
2. **Неопределённость позиции.** `deviation` показывает, насколько точно удалось оценить предпочтение. `rankSpread` — доля остальных ароматов, чьи оценки отличаются от этой не больше чем на одно расчётное стандартное отклонение. Например, среди десяти почти равных ароматов уточнение позиции полезнее, чем при большом отрыве от соседей. Обе величины приближённые и видны только в коде.
3. **Выбор вопроса (Active Learning).** [`pickPair`](src/app/fragrance/fragrance.pair-selection.ts) оценивает, сколько информации даст ответ. Приоритет получают близкие по оценке ароматы с неопределёнными позициями и расхождениями между моделью и ручным порядком. Участники двух последних вопросов получают меньший вес. Чем больше ответов накопила спорная пара, тем ниже её приоритет и шанс получить бонус за повторную проверку.
4. **Уточнение места.** Если оба аромата могут стоять не на месте, большое расхождение с оценкой модели важнее неопределённости. [`locate`](src/app/fragrance/fragrance.position.ts) учитывает расчётную позицию, разброс и все сравнения выбранного аромата. Следующий вопрос делит вес возможных мест примерно пополам. Для перемещения по результатам поиска нужны подтверждения минимум от двух разных соперников.

При изменении `votes` функция [`answerRefine`](src/app/fragrance/fragrance.refine.ts) пересчитывает оценки по сохранённой истории и текущим голосам. `Back` возвращает и пару, и прежние оценки. На экране `Confirm choice` кнопка `Skip` отменяет предварительный голос текущей сессии. Пара остаётся в `asked`, поэтому её сразу не предложат снова. Голоса из прошлых сессий сохраняются. Для изменения порядка нужно нажать `Apply`.

**Если прервать проверку.** `Done` открывает итоги, `Keep going` возвращает к тому же вопросу. После `Save answers` или `Apply` [`RefineProgress`](src/app/fragrance/fragrance.refine-progress.ts) запоминает в памяти следующий вопрос для текущего порядка ID. Если в возобновлённой проверке только пропустить вопрос и закрыть диалог, при следующем открытии Refine учтёт пропуск.

После перезагрузки `resumeTarget` опирается на результаты последней сессии. Старое расхождение может возобновить поиск, если свежий ответ относится к ожидаемой паре. Ручная перестановка или импорт сбрасывают проверку. Чтобы после обновления страницы в той же вкладке старый вопрос не вернулся, `sessionStorage` хранит порядок ID в `fragrance-app.manual-order.v1` до следующего сохранения в Refine. Точная последовательность вопросов и пропуски при перезагрузке теряются.

В [симуляциях Refine](src/app/fragrance/fragrance.refine-simulation.spec.ts) виртуальный пользователь проходит 20 сессий по 15 вопросов. Тесты считают пары в неверном порядке и проверяют, насколько далеко сдвинулись отдельные ароматы.

Кнопка **Refine → Pair history** открывает [историю](src/app/refine-dialog/pair-history.ts) с поиском по любому из двух названий. Счёт привязан к двум ID в постоянном порядке. Перетаскивание, переименование и смена сторон карточек его не меняют.

## Хранение и импорт

Когда ищешь, где поменять поведение, сначала выясни, **как долго должны жить данные**.

| Срок жизни | Где хранится состояние | Примеры |
| --- | --- | --- |
| Пока строка присутствует на экране | [`FragranceRow`](src/app/fragrance-row/fragrance-row.ts) | `draft` |
| Пока открыто окно | [`RefineDialog`](src/app/refine-dialog/refine-dialog.ts) | `session`, `history`, `summaryRequested` |
| До перезагрузки экрана | [`App`](src/app/app.ts) | `filter`, `onePerLine`, `editingId` |
| В памяти приложения | [`FragranceStore`](src/app/fragrance/fragrance.store.ts) | Коллекция и вычисляемые счётчики |
| Между запусками в том же браузере для этого сайта | [`FragranceStorage`](src/app/fragrance/fragrance.storage.ts) и [`ComparisonLog`](src/app/fragrance/fragrance.comparison-log.ts) | Коллекция, копия перед импортом, время сравнений и результаты по парам |

### Что смотреть в DevTools

В Chromium открой **Application → Local Storage** и выбери адрес приложения. Для знакомства достаточно посмотреть значения. У локальной разработки и опубликованного сайта разные хранилища.

| Ключ | Содержание |
| --- | --- |
| `fragrance-app.items.v1` | Массив ароматов с ID. Порядок в массиве задаёт рейтинг |
| `fragrance-app.before-import.v1` | Предыдущее сохранение перед заменой списка. Если есть история Refine, здесь хранится бэкап v3, иначе исходный список. Следующий импорт перезапишет копию |
| `fragrance-app.compared.v1` | Время последнего сравнения по ID аромата. Учитываются и записи из старой версии |
| `fragrance-app.pairs.v1` | Счёт побед, число ничьих и время последнего сохранения ответа для каждой пары в Refine |

Старые даты без результатов пар помогают находить давно не проверявшиеся ароматы. Восстановить победителей по одним датам нельзя.

При первом запуске без ключа коллекция загружается из [`fragrance.data.ts`](src/app/fragrance/fragrance.data.ts). Сохранённый `[]` — корректная пустая коллекция. Загрузчик восстанавливает недостающие и повторяющиеся ID. Если из массива удалось прочитать только часть записей, приложение использует эту часть. Если JSON повреждён или все записи непустого массива нечитаемы, появляется предупреждение, показывается исходный набор и автоматическая запись блокируется.

Перед записью `isCurrent()` сравнивает содержимое ключа с последней известной строкой. Поэтому конфликт вкладок обнаруживается при попытке сохранить изменения. Автоматического слияния данных и живого обновления из другой вкладки здесь нет.

### Зачем в ImportDialog обычное число readId

Представь, что начал читать большой файл, а затем вставил в окно текст. `await file.text()` может закончиться позже, когда в превью уже показан текст. В [`ImportDialog`](src/app/import-dialog/import-dialog.ts) каждое новое действие увеличивает `readId`. Если после ожидания номер устарел, метод игнорирует результат. Само чтение файла при этом может завершиться.

После разбора `collection` хранит список и историю из файла, если она есть. `parsed` читает записи, `preview` выбирает первые пять, а `hiddenCount` показывает, сколько осталось. До подтверждения `FragranceStore` ничего не меняет. При замене списка `FragranceStorage.restore()` сохраняет резервную копию, историю и коллекцию. Если запись прервётся, `writeTogether` вернёт прежние значения уже изменённых ключей.

**Что переносит `Download Backup`?** [JSON-бэкап v3](src/app/fragrance/fragrance.backup.ts) содержит порядок, ID, названия, оценки, линейки, результаты по парам и время сравнений. При импорте он заменяет список и историю. Файл с повторяющимися ID или ссылками на отсутствующие ароматы отклоняется до замены.

[Текстовый формат](src/app/fragrance/fragrance.format.ts) переносит порядок, названия и оценки. JSON v2 также содержит линейки. В v1, v2 и тексте нет истории. `matchLegacyItems` сохраняет местный ID при точном совпадении названия, если оно единственное в обоих списках. Сравнение сохраняется, когда удалось сопоставить оба аромата.

## TypeScript в проекте

Часть непривычных конструкций относится к языку. Их можно использовать и в файлах без Angular.

### Как прочитать тип из справочника

Из [`fragrance.model.ts`](src/app/fragrance/fragrance.model.ts) взято такое объявление.

```ts
type FragranceStatus = (typeof PERSONAL_STATUSES)[number]['value'];
```

Разверни его по частям.

1. `typeof PERSONAL_STATUSES` в позиции типа получает тип массива.
2. `[number]` берёт тип любого элемента этого массива.
3. `['value']` оставляет только возможные значения поля `value`.
4. Результат — `null | 'enjoy' | 'dislike'`. Изменишь справочник, и тип изменится вместе с ним.

В конце массива стоит `as const satisfies readonly StatusOption<string | null>[]`. Часть `as const` сохраняет точные строковые литералы. Оператор [`satisfies`](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html#the-satisfies-operator) проверяет, что элементы подходят под контракт `StatusOption`, сохраняя выведенный тип. Так компилятор заметит, например, пропущенное поле `legend`. Аналогичный приём [доступа к типу по индексу](https://www.typescriptlang.org/docs/handbook/2/indexed-access-types.html) есть в `TierId`.

### Как тип подсказывает, какие данные доступны

В [`fragrance-dialogs.ts`](src/app/fragrance-dialogs.ts) тип запроса группирует команды по входным данным.

```ts
type DialogRequest =
  | { kind: 'import' | 'refine' | 'suggest' }
  | { kind: 'line' | 'placement'; fragrance: Fragrance };
```

Для `openDialog({ kind: 'refine' })` достаточно имени сценария. Для `'line'` компилятор потребует `fragrance`. В ветке `case 'line'` TypeScript уже знает, что запись присутствует. Такой приём называется **сужением типа по признаку**. У `BackupReadResult` этим признаком служит `ok`. В успешной ветке доступны `items`, в ошибочной — `error`.

| Выражение в коде | Что означает |
| --- | --- |
| `Pick<DialogConfig, …>` | Из типа настроек выбраны нужные поля |
| `Record<'left' \| 'right', Card>` | Объект, у которого обязательны обе карточки |
| `ReadonlyMap<string, string>` | У получателя есть `get` и `has`, а запись через `set` типом закрыта |
| `ReturnType<typeof setTimeout>` | Тип результата таймера берётся из его объявления |
| `const parsed: unknown = JSON.parse(raw)` | Внешние данные нужно проверить, прежде чем читать их поля |
| `map.get(id)!` | Автор уверен, что запись существует. Такой `!` не добавляет проверку во время выполнения |
| `previous?.value ?? null` | Безопасно прочитать поле и подставить запасное значение для `null` или `undefined`. Ноль и `false` сохраняются |

В [`tsconfig.json`](tsconfig.json) включены строгие проверки. Например, `noPropertyAccessFromIndexSignature` объясняет обращение `item['name']` к `Record<string, unknown>`, а в известном типе `Fragrance` можно обращаться к `item.name`.

## Запуск и тесты

В [`package.json`](package.json) есть готовые команды. Ниже вариант для PowerShell в корне проекта. Для этой версии Angular подходит установленный здесь Node.js 24.15.0. Если параллельно работаешь с Angular 11, сначала проверь активную версию Node по [таблице совместимости](https://angular.dev/reference/versions).

Если для Angular 11 активен Node.js 14, а версия 24.15.0 установлена через NVM for Windows в стандартную папку, можно переключить только текущий сеанс PowerShell. Другие окна терминала сохранят свою версию.

```powershell
$env:Path = "$env:APPDATA\nvm\v24.15.0;$env:Path"
node --version
```

| Команда | Что проверить |
| --- | --- |
| `node --version` | Какая версия Node запустит CLI |
| `npm.cmd start` | Страница разработки. Открой адрес из терминала с учётом `/fragrances/` |
| `npm.cmd test -- --watch=false --include=src/app/app.spec.ts` | Пример со счётчиками и другие проверки корневого компонента |
| `npm.cmd test -- --watch=false` | Все тесты за один запуск |
| `npm.cmd run lint` | Правила ESLint |
| `npm.cmd run build` | Production-сборка, компиляция шаблонов и проверка бюджетов |

Если открываешь свежую копию репозитория без зависимостей, сначала выполни `npm.cmd ci`. В уже настроенной рабочей копии для чтения гайда переустановка не нужна.

В [`angular.json`](angular.json) сборку выполняет [`@angular/build:application`](https://angular.dev/tools/cli/build) с esbuild. Там же заданы `baseHref` и `skipTests: true` для генератора компонентов. При добавлении компонента в этом проекте файл тестов нужно создать отдельно или переопределить настройку генератора.

### Как читать тест вместо отладки

[`TestBed` остался](src/app/app.testing.ts). Тест регистрирует standalone-компонент через `TestBed.configureTestingModule({ imports: [App] })` и вызывает `TestBed.createComponent(App)`. [Vitest и jsdom](https://angular.dev/guide/testing) запускают проверки в Node.js с имитацией DOM. При проверке реальной вёрстки, размеров и жестов перетаскивания нужен браузер.

Вот сокращённый вариант существующего теста из [`fragrance-filters.spec.ts`](src/app/fragrance-filters/fragrance-filters.spec.ts).

```ts
beforeEach(setupApp);

it('сохраняет место аромата при поиске', async (): Promise<void> => {
  seed(SAMPLE);
  const page: Page = await render();

  await page.search('NOIR');

  expect(page.names()).toEqual(['Tom Ford Noir Extreme']);
  expect(page.ranks()).toEqual(['3']);
});
```

- `setupApp` готовит тестовый инжектор и очищает хранилище jsdom. `seed` задаёт коллекцию **до** создания сервиса.
- `render` создаёт экземпляр `App`. Даже многие тесты в папках дочерних компонентов проверяют взаимодействие с целым экраном.
- `Page` — вспомогательный класс проекта. `page.search` меняет значение поля и отправляет событие `input`. Одного присваивания `input.value` мало, чтобы Angular вызвал обработчик.
- [`await fixture.whenStable()`](https://angular.dev/guide/testing/components-scenarios) даёт Angular завершить запланированную работу перед проверкой DOM. Для чтения файла в [тесте импорта](src/app/import-dialog/import-dialog.spec.ts) дополнительно ожидают результат через `vi.waitFor`.
- `vi.spyOn` позволяет подменить метод, `vi.useFakeTimers` и `vi.advanceTimersByTimeAsync` — проверить двухсекундный сброс кнопки копирования без реального ожидания. Пример есть в [`fragrance-export.spec.ts`](src/app/fragrance-export/fragrance-export.spec.ts).

Если проверяешь только правило ранжирования, открой [`fragrance.refine.spec.ts`](src/app/fragrance/fragrance.refine.spec.ts). Там функции вызываются напрямую, без `TestBed`. Для проверки всей цепочки от кнопки до сохранения подходит [`refine-dialog.spec.ts`](src/app/refine-dialog/refine-dialog.spec.ts).

## Практика

### Задание 1. Добавить счётчик ароматов без оценки

Открой [`fragrance-stats.html`](src/app/fragrance-stats/fragrance-stats.html). Допустим, после `Disliked` нужно показывать `Not rated`. Прежде чем писать код, ответь на два вопроса.

1. Какое значение обозначает отсутствие **личной** оценки в [справочнике](src/app/fragrance/fragrance.model.ts)?
2. Есть ли оно уже в `CollectionStats`, или нужно менять сервис?

<details>
<summary>Показать решение и ожидаемые результаты теста</summary>

Ключ для личной оценки — `null`. Значение `'unknown'` относится к оценке бабушки. Сервис уже считает все ключи, в том числе `null`. Достаточно добавить одну строку внутрь блока `.stats`.

```html
<span class="stats__item">○ Not rated: {{ stats().personal.get(null) ?? 0 }}</span>
```

В [`app.spec.ts`](src/app/app.spec.ts) ищи `page.stats()`. Метод возвращает массив текстов всех счётчиков. Добавь четвёртый элемент в каждый из трёх ожидаемых массивов.

| Проверка | Что добавить в конец массива |
| --- | --- |
| Пустая сохранённая коллекция | `'○ Not rated: 0'` |
| `SAMPLE` до нажатия | `'○ Not rated: 2'` |
| После оценки `Xerjoff Naxos` | `'○ Not rated: 1'` |

Запусти `npm.cmd test -- --watch=false --include=src/app/app.spec.ts`. На узком экране проверь, помещаются ли четыре счётчика. Настройки переноса и отступов находятся в [`fragrance-stats.scss`](src/app/fragrance-stats/fragrance-stats.scss).

</details>

### Задание 2. Предсказать поведение поиска

Пользователь открыл переименование у `Xerjoff Naxos`, изменил черновик, затем набрал `NOIR` в поиске и очистил строку. Сохранится ли черновик? Будут ли остальные строки заблокированы? Попробуй назвать три поля, от которых зависит ответ.

<details>
<summary>Сверить ход событий</summary>

`filter` обновляет `visibleItems`. Когда редактируемый аромат пропадает из списка, `editingId` сбрасывается в `null`, за ним `isRenaming` становится `false`. Строка с локальным `draft` уничтожена. После очистки поиска виден прежний сохранённый текст, блокировка снята.

Если нужно сохранять незавершённый ввод между поисками, придётся держать черновик в компоненте, который переживает исчезновение строки, и определить момент его удаления. Одного `track entry.item.id` для этого недостаточно.

</details>

## Диагностика

| Наблюдение | С чего начать проверку |
| --- | --- |
| Появилась ошибка `NG0203` | Проверь, где вызывается [`inject`](https://angular.dev/errors/NG0203). Перенеси получение сервиса в инициализатор поля |
| Появилась ошибка `NG0950` | Ищи чтение `input.required` при создании класса. Проверь, можно ли перенести его внутрь `computed` |
| Шаблон получает функцию вместо числа или строки | Проверь, читаешь ли значение сигнала через `()`. Учитывай исключение для цели `[(…)]` |
| Счётчик отстаёт после изменения строки | Проверь, возвращает ли `update` новый массив и заменён ли изменённый объект |
| После таймера значение изменилось только в отладчике | Проверь, что изменённый сигнал читается шаблоном, или явно уведомляй Angular через `markForCheck()` |
| Новый тег неизвестен шаблону | Проверь `selector` и `imports` компонента, которому принадлежит шаблон. Для `button[appComparisonCard]` проверь также наличие атрибута на кнопке |
| `viewChild` возвращает `undefined` | Проверь имя ссылки без `#` в запросе, ветку `@if` и момент чтения |
| Применение первого места или снятие линейки не срабатывает | Проверь, различает ли обработчик `0`, `null` и отмену через `undefined` |
| Тест не находит диалог | Загляни в `document.body` после `await fixture.whenStable()`. Общие методы `Page` уже делают поиск там |
| Изменение пропало после перезагрузки | Сначала проверь `store.storageError()`, затем `FragranceStorage.save` и активный адрес сайта |

## Короткая хронология

В таблице собраны изменения, которые объясняют код этого приложения. Появление API и получение им стабильного статуса иногда разделяют несколько версий.

| Версия | Что важно для чтения проекта |
| --- | --- |
| [14](https://v19.angular.dev/roadmap) и [15.1](https://github.com/angular/angular/releases/tag/15.1.0) | В 14 появились предварительные standalone API. С 15.1 можно писать самозакрывающиеся теги пользовательских компонентов |
| [16](https://github.com/angular/angular/releases/tag/16.0.0) | Сигналы вошли в публичный API Angular |
| [17](https://github.com/angular/angular/releases/tag/17.0.0) | Базовые сигналы получили стабильный статус, появился `styleUrl`. Стал доступен [встроенный синтаксис блоков](https://angular.dev/reference/migrations/control-flow) |
| [17.1](https://github.com/angular/angular/releases/tag/17.1.0), [17.2](https://github.com/angular/angular/releases/tag/17.2.0), [17.3](https://angular.dev/reference/migrations/outputs) | Последовательно появились сигнальные входы, `model` и сигнальные запросы, затем `output`. Сам `output` остаётся API событий |
| [18](https://v19.angular.dev/roadmap) и [18.1](https://github.com/angular/angular/releases/tag/18.1.0) | Блоки управления стали стабильными, затем добавился `@let` |
| [19](https://github.com/angular/angular/releases/tag/19.0.0) | [Standalone по умолчанию](https://angular.dev/guide/components). Стабилизировались `input`, `output`, `model` и сигнальные запросы. Появились `linkedSignal` и `afterRenderEffect` |
| 20 | [`linkedSignal`](https://angular.dev/api/core/linkedSignal) и [`effect`](https://angular.dev/api/core/effect) получили стабильный статус |
| 21 | [Zoneless по умолчанию](https://angular.dev/guide/zoneless) и [Vitest для новых проектов CLI](https://github.com/angular/angular-cli/releases/tag/21.0.0) |
| 22 | [`OnPush` стал стратегией по умолчанию](https://angular.dev/best-practices/skipping-subtrees) |

Если вернёшься к проекту после перерыва, начни с трёх вопросов. **Кто хранит значение? Кто его читает? Кто имеет право его изменить?** Для счётчиков ответы уже знакомы. Коллекцию хранит `FragranceStore`, статистику читают `FragranceStats` и `FragranceFilters`, а запрос на изменение приходит из строки через событие в `App`.
