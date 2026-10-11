# 팩 만들기

OR-edition 의 추가 디자인 · 화면 효과 · 게시판 유형 · 원룸 가구는 모두 **팩** 하나로 배포·판매합니다.
팩은 폴더 하나와 그 안의 `pack.json` 입니다. 이 폴더를 zip 으로 묶으면 관리자 > 팩 에서 바로 설치됩니다.
견본: [`docs/pack-examples/`](pack-examples/) (효과 `sample-fx` · 게시판 `sample-memo` · 디자인 `sample-theme`)

## 공통 칸

```json
{
  "id": "my-pack",
  "kind": "effect",
  "name": "보여 줄 이름",
  "version": "1.0.0",
  "author": "만든 사람",
  "license": "사용 조건 (관리자 화면에 그대로 보임)",
  "desc": "한두 줄 설명",
  "url": "https://판매 페이지"
}
```

- `id`: 소문자·숫자·`-`·`_` 30자까지. 설치하면 `assets/packs/<id>/` 에 들어갑니다. 같은 id 를 다시 올리면 새 버전으로 바뀝니다.
- `base-` 로 시작하는 id 는 엔진 기본 팩 전용입니다.
- `kind`: `design` · `effect` · `board` · `room`

## zip 에 넣을 수 있는 것

- 확장자: json · png · jpg · gif · webp · css · js · html · txt · md · woff · woff2 · mp3 · ogg · wav
- `pack.json` 은 zip 맨 위 또는 폴더 하나 안에 둡니다.
- 서버 실행 파일(.php 등), 숨김 파일(.htaccess 등), `..` 가 들어간 경로는 받지 않습니다.
- html 은 게시판 팩의 `boards/<유형>/` 안에만 둘 수 있습니다.
- 파일 하나 8MB, 풀었을 때 합계 80MB, 4000개까지입니다.
- 서버 업로드 한도보다 큰 팩은 FTP 로 `assets/packs/<id>/` 에 폴더째 올려도 됩니다.

## 디자인 팩 (`kind: design`)

프리셋(설정값 묶음)과 덧입히는 CSS 하나입니다. 화면 구조(템플릿)는 바꾸지 않으므로 엔진을 올려도 깨지지 않습니다.

```json
"css": "style.css",
"presets": [
  { "key": "mint", "name": "MINT / 박하", "desc": "…",
    "design": { "colors": { … 8색 #RRGGBBAA … }, "base": { … }, "fonts": { … }, "theme": { "menu": { … }, "motion": "smooth", "look": "none", "panel": "glass" } } }
]
```

- `design` 에 비운 칸은 기본값이 들어갑니다. 칸 이름은 `assets/packs/base-design/pack.json` 을 참고하세요.
- 관리자 > 디자인 > 테마에서 이 프리셋을 불러와 저장하면 `css` 가 사이트에 붙습니다(디자인 CSS 다음).
- CSS 에서 색은 토큰만 씁니다: `var(--base)` `var(--base-sub)` `var(--text)` `var(--text-sub)` `var(--point)` `var(--point-sub)` `var(--base-op)` `var(--text-op)`. 시간은 `var(--ani)`.

프리셋과 따로 골라 쓰는 부품도 담을 수 있습니다. id 는 `<팩 id>.<key>` 입니다.

```json
"palettes": [{ "key": "xp", "name": "XP / LUNA", "colors": { … 8색 #RRGGBBAA … } }],
"panels":   [{ "key": "pixel", "name": "PIXEL WINDOW", "desc": "…", "vars": "--pn-bg:var(--base);--pn-blur:none", "css": "panel.css" }],
"buttons":  [{ "key": "pixel", "name": "PIXEL BUTTON", "desc": "…", "css": "button.css" }],
"effects":  [ … 효과 팩과 같은 모양 … ]
```

- `palettes` 는 관리자 > 디자인 > 컬러의 색 조합에, `panels` 는 테마 > 창 · 패널에, `buttons` 는 테마 > 버튼 모양에 나옵니다.
- 고른 창 · 버튼 모양은 `<body>` 에 `pn-<팩id>-<key>` · `bt-<팩id>-<key>` 클래스로 붙습니다. `css` 의 선택자는 이 클래스 아래에 씁니다.
- 관리자 미리보기에서는 `.dz-pv` 와 카드(`.pn-demo` · `.bk-demo`)에 같은 클래스가 붙습니다. 관리 화면 안의 단추는 바꾸지 않도록 `:not(.adm-app *)` 를 붙입니다.
- 프리셋의 `theme` 에서 `"panel": "<팩id>.<key>"`, `"button": "<팩id>.<key>"`, `"look": "<팩id>.<key>"` 로 함께 고를 수 있습니다.

## 효과 팩 (`kind: effect`)

```json
"effects": [
  { "key": "bubbles", "name": "BUBBLES", "desc": "…", "css": ["bubbles.css"], "js": ["bubbles.js"] }
]
```

- `options` 를 적으면 관리자 > 디자인 > 화면 효과에 조절 칸이 생깁니다: `[{ "key": "speed", "label": "속도", "type": "range", "min": 0, "max": 100, "step": 1, "unit": "%", "default": 50, "hint": "…" }]`, 선택이면 `"type": "select", "options": { "값": "이름" }`. 저장한 값은 스크립트의 `opts.o` 로 들어오고, 미리보기에서 값을 바로 바꾸려면 `{ set: function (o) { … } }` 를 돌려줍니다.

- 효과 id 는 `<팩 id>.<key>` 입니다(예: `sample-fx.bubbles`).
- 사이트에 켜지면 `<body>` 에 `look-<팩id>-<key>` 클래스가 붙고, 관리자 미리보기 상자에는 `lk-<팩id>-<key>` 가 붙습니다. CSS 만으로 되는 효과는 이 클래스로 만듭니다.
- 스크립트가 필요하면 아래처럼 등록합니다. `host` 가 null 이면 화면 전체, 상자이면 그 안(미리보기)입니다.

```js
ORFx.define('my-pack.bubbles', function (host, opts) {
  // opts.bg = 디자인 배경 그림 주소, opts.preview = 미리보기인지
  (host || document.body).appendChild(layer);
});
```

- 홈 위 창 안의 페이지에는 효과가 뜨지 않습니다.
- 글 위에 덮는 층의 높이는 `z-index: var(--fx-z, 998)` 로 씁니다. 홈 앱에서는 창 아래로 내려갑니다.
- 글 뒤에 까는 층은 `z-index: -1` 로 씁니다.
- `prefers-reduced-motion` 이면 움직임을 멈춥니다.

## 게시판 팩 (`kind: board`)

```json
"boards": [
  { "type": "memo", "name": "메모", "icon": "note", "desc": "…", "view": "boards/memo/view.js" }
]
```

```
boards/memo/list.html   목록 (없으면 bbs 것)
boards/memo/post.html   글 보기 (없으면 bbs 것)
boards/memo/style.css   그 유형 화면에서만 불러옴
boards/memo/script.js   ORBoard.on(선택자, 함수) 로 동작 등록 (assets/board.js)
```

- 템플릿 문법과 쓸 수 있는 값은 기본 팩 `assets/packs/base-boards/boards/bbs/` 를 참고하세요. `{{> board_head}}` · `{{> pager}}` · `{{> post_actions}}` 같은 조각은 스킨에서 옵니다.
- 홈 앱에서는 서버가 이 템플릿으로 그린 화면을 그대로 보여 줍니다.
- 앱 전용 React 화면을 따로 만들려면 `view` 스크립트에서 등록합니다. React 는 앱의 것을 씁니다.

```js
var R = ORApp.React, h = R.createElement, ui = ORApp.ui;   // ui: Html · Pager · WriteBtn · PostActions · Comments
ORApp.boards.register('memo', {
  List: function (p) { return h('div', null, p.c.posts.map(function (x) { return h('a', { key: x.url, href: x.url }, x.title); })); },
  Post: function (p) { return h(ui.Html, { html: p.c.post.body }); }
});
```

## 원룸 가구 팩 (`kind: room`)

`items` · `mats` · `walls` · `cats` 로 가구·바닥·벽지·분류를 적습니다. 가구 id 는 `p:<팩 id>/<이름>` 입니다.
형식은 기존 가구 팩의 `pack.json` 과 같습니다.

## 켜기 · 끄기 · 지우기

- 관리자 > 팩에서 끄면 그 팩의 가구·효과·프리셋·게시판 유형이 고르는 목록과 사이트에서 빠집니다. 그 유형을 쓰던 게시판은 BBS 로 보입니다.
- 다시 켜면 그대로 돌아옵니다.
- 기본 팩(`base-`)은 지울 수 없습니다. 기본 게시판 팩은 끌 수도 없습니다.
