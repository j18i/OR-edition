---
name: or-design
description: OR-edition 홈페이지 엔진의 디자인 지침. 스킨·관리자 화면·템플릿(HTML/CSS/JS)·UI 컴포넌트를 만들거나 고칠 때, 색·글자·간격·아이콘·애니메이션을 정할 때 반드시 먼저 읽는다. 브루탈리즘·스위스 그리드·HUD 톤, 8색 토큰(var(--base) 등), 오밀조밀한 정보 밀도 규칙을 담고 있다.
---

# OR-edition 디자인 지침

## 0. 한 줄 요약
**"쓸모 있는 정보로 빽빽하게 채운 계기판."** 구조가 딱딱 맞아떨어지는 리듬, 작은 코드 라벨과 선으로 가득 찬 밀도, 그러면서도 모든 요소는 실제로 쓰이는 기능이어야 한다. 장식은 가끔, 기능을 돕는 선에서만 쓴다.

참고 이미지(PANSPERMIA HUD 시트, 포스터 타이포, SHIKA 프로필 시트)는 **느낌을 참고하는 용도**다. 레이아웃·문구·그래픽을 베끼지 않는다.

## 1. 토큰 — 색은 이 8개만 사용
값은 관리자 > 디자인에서 바뀌므로 **헥스 코드를 직접 쓰지 않는다.** 항상 변수로만 쓴다.

| 변수 | 이름 | 쓰는 곳 |
|---|---|---|
| `--base` | 메인 베이스 | 패널·카드·입력칸의 면 |
| `--base-sub` | 서브 베이스 | 페이지 배경 |
| `--text` | 메인 텍스트 | 본문·제목·굵은 선(2px 구분선) |
| `--text-sub` | 서브 텍스트 | 날짜·설명·코드 라벨 |
| `--point` | 메인 포인트 | 주 버튼·선택 상태·포커스 |
| `--point-sub` | 서브 포인트 | 보조 강조(태그, 형광펜) |
| `--base-op` | 불투명 베이스 | 겹쳐 뜨는 패널·고정 바 (+ backdrop-filter) |
| `--text-op` | 불투명 텍스트 | 1px 선·옅은 면·hover 배경 |
| `--ani` | 애니메이션 시간 | 모든 transition/animation 기준 |

파생 변수 (ui.css): `--line`(=text-op) · `--on-point`(포인트 면 위 글자 = base) · `--ani-fast`(×0.5) · `--ani-slow`(×2)

**기본 화면 변수** (관리자 > 디자인 > 기본 화면): `--fs-base`(기본 글자 px) · `--u`(=1rem, 엔진 고정. 부모를 따라야 하는 곳만 em 직접 사용) · `--lh` · `--ls` · `--wrap`(내용 최대 폭) · `--r-max`(둥글기 최대) · `--bw`(선 두께) · `--select` · `--btn-style`(basic / morph)
배경은 아래부터 **색(`--base-sub`) → 업로드 이미지(합성 모드) → 무늬** 순으로 쌓인다. 스킨에서 body 배경을 덮어쓰지 않는다.
→ 테두리는 `var(--bw) solid var(--line)`, 내용 폭은 `max-width:var(--wrap)`, 글자 크기는 `--fs*` 토큰만 쓴다(px 직접 금지, 디스플레이용 큰 숫자 제외).

**애니메이션 테마 변수** (BOUNCE / SMOOTH / SIMPLE / ELASTIC / SNAPPY / FLOAT … 이 값을 바꿈):
`--ease` · `--ease-back` · `--lift`(hover 시 떠오름) · `--press`(누를 때 크기) · `--hover-shadow` · `--rise`(나타날 때 이동) · `--grow`(나타날 때 시작 크기)
→ 새 컴포넌트의 hover/active/등장 효과는 **반드시 이 변수로** 만든다. 그래야 테마를 바꿨을 때 함께 바뀐다.
   예) `transform:translateY(var(--lift))`, `box-shadow:var(--hover-shadow)`, `transition:transform var(--ani) var(--ease)`

**폰트 역할 변수**: `--f-sans`(본문) · `--f-head`(h3 이하) · `--f-display`(h1·h2·.display) · `--f-mono`(라벨·숫자)
역할마다 영문/일문/한글 폰트가 글자 범위로 나뉘어 들어가 있으므로(core/fonts.php), 스킨에서 `font-family`에 폰트 이름을 직접 쓰지 않는다.

**스킨에서 쓸 수 있는 테마 값**: `{{theme.menu.pos}}`(top/bottom/left/right) · `{{theme.menu.mode}}`(attach/float) · `{{theme.menu.style}}`(bar/tab/dock/index) · `{{theme.main.type}}`(oneroom/grid) · `{{theme.main.room_menu}}` · `{{theme.motion}}`
→ 기본 스킨처럼 `<body class="menu-{{theme.menu.pos}} menu-{{theme.menu.mode}} menu-{{theme.menu.style}}">`로 받아 CSS로 배치한다.
- 색을 섞어야 하면 `color-mix(in srgb, var(--text) 35%, transparent)`처럼 토큰끼리만 섞는다.
- 예외는 위험 표시 빨강(`#D7261E`) 하나뿐이다. (삭제·오류)
- 관리자 화면은 사이트 색을 따르지 않고 항상 기본값을 쓴다. 사이트 색은 스킨에만 적용된다.

## 2. 크기 규칙 (지킬 것)
- **패딩은 기본 8px 이하** (`--s1`2 · `--s2`4 · `--s3`6 · `--s4`8) — 오밀조밀한 디자인이 기조다. 칸 · 줄 · 단추 · 카드 안처럼 작은 것은 이 안에서, 칸 사이는 `gap`·`margin`과 선으로 구획한다.
  단, **안정적인 여백이 필요한 큰 면**(창 · 페이지 바탕, 본문 읽기 영역, 큰 카드)은 8px 를 넘겨도 된다 (예: 12~16px). 넘길 때도 `--s*` 배수 · `calc(var(--s4) * 1.5)` 처럼 토큰으로. (`select` 의 화살표 자리도 예외)
- **글자는 보통 10px 이상**, 기본 본문은 **최대 13px** (`--fs-xs`10 · `--fs-s`11 · `--fs-m`12 · `--fs`13). 아이콘 옆 보조 글자 · 미리보기 축소판 · 장식 숫자처럼 읽기용이 아닌 것은 10px 보다 작아도 된다.
  강조 텍스트(제목·숫자·디스플레이)는 더 커도 된다: `--fs-h3`16 · `--fs-h2`22 · `--fs-h1`34 · `--fs-hero`64.
- **둥글기는 관리자 설정값(`--r-max`, 0~20px, 기본 8)에 비례**: `--r1`(×0.25) · `--r2`(×0.5) · `--r3`(×1). px 를 직접 쓰지 말고 이 토큰만 쓴다. 알약 모양이 필요하면 `calc(var(--r-max) * 2.5)` (둥글기 0이면 알약도 직각이 됨). 예외는 전송 버튼이 동그라미로 줄어드는 순간뿐이다.
- 조작 요소 높이는 `--h-ctl` 28px로 통일한다.
- 간격은 4의 배수만 쓴다. 정렬선이 어긋나지 않게 한다.

## 3. 글자
- `--f-sans` **Freesentation (프리젠테이션)**: 기본 글꼴. 본문, UI 전반 (관리자가 디자인 > 글꼴에서 바꾸면 그것을 따름. 관리 화면만 Pretendard 고정)
- `--f-mono` DM Sans: 코드 · **코드 라벨** (`.lbl`) · 날짜 (한글은 기본 글꼴로 이어짐). JetBrains Mono 는 쓰지 않는다 (엔진에서 뺐음)
- `--f-display` Anton: 영문 대제목. 한글이 섞이면 Pretendard 800으로 대체된다 (`font-synthesis:none`)

### 숫자 — 홈페이지 전체가 관리 화면과 같은 숫자 글꼴 (같은 톤 유지)
숫자는 크기에 따라 두 글꼴만 쓴다. 다른 숫자 글꼴을 새로 들이지 않는다.

| 구분 | 글꼴 · 변수 | 굵기 | 크기 | 쓰는 곳 |
|---|---|---|---|---|
| **작은 숫자** | **DM Sans** `var(--f-digit)` + `font-variant-numeric:tabular-nums` | 500 (강조 600~700) | **10px** `--fs-xs` · **11px** `--fs-s` | 날짜 · 시각 · 개수 · 용량 · 안 읽음 배지 · 표 안의 값 |
| **작지 않은 숫자** | **Jersey 10** `var(--f-num)` | 400 고정, 자간 `.02em` | 패널 번호 **11px** `--fs-s` · 목록 번호 · 쪽 번호 **13px** `--fs` · 머리줄 번호 **16px** `--fs-h3` · 큰 통계 **약 39px** `calc(var(--fs-h1) * 1.15)` | 순서 번호(01 · 02) · 카운터 · 통계 · 쪽 번호 |

- DM Sans 는 영문 · 숫자만 있으므로 한글은 `--f-sans` 로 이어진다. 고정폭 코딩 글꼴(JetBrains Mono 등)로 숫자 · 라벨을 쓰지 않는다.
- Jersey 10 은 픽셀 글꼴이라 작으면 뭉개진다. 11px 미만에는 쓰지 않는다 (그 크기는 DM Sans).
- 관리 화면(`.adm-app`)은 `--f-mono` 자체가 DM Sans 이다. 사이트 화면에서는 `--f-mono` 가 관리자 글꼴 설정을 따르므로, 숫자에는 반드시 `--f-digit` · `--f-num` 을 쓴다.

### 떠 있는 창 · 패널 (메신저 · 옆 창 · 팝업 등)
- 바탕은 `background:var(--pn-bg)` + `backdrop-filter:var(--pn-blur)` — 디자인 > 창 · 패널 테마(GLASS · SOLID · FROST · TINT · DOTS · STRIPE · GRID)를 따른다. `var(--base)` 로 바탕을 칠하지 않는다.
- 디자인 팩의 창 테마(예: pack-a 의 PIXEL WINDOW · WINDOW 98)는 정해진 목록에 클래스를 넣어야 입혀진다. 새 창을 만들면 팩 `panel*.css` 의 목록(`:is(.as-card,.msg-panel,…)`)과 제목 줄 규칙에도 추가한다.
- `--f-yarn` **Yarndings 12**: 장식 전용(글자 하나 = 십자수 무늬 하나). 읽는 글에는 절대 쓰지 않는다.
  `<span class="yarn" aria-hidden="true">GLG</span>` 처럼 늘 `aria-hidden`, 색은 `--text-sub`·`--line`·`--point` 토큰.
  구분선은 `.yarn-rule`(무늬가 한 줄로 이어짐). 남용하지 말고 머리줄 끝 · 빈 자리 채우기 · 구분선 정도로 (HUD 장식과 같은 원칙).
  글자 → 무늬: `A`~`H` 작은 십자 · 꽃, `I`~`P` X 땀 · 눈송이, `Q`~`X` 꽃 · 클로버, `Y` `Z` `a`~`f` 잎 · 꽃,
  `t` 웃는 얼굴 · `u` 찡그린 얼굴 · `w` 해골 · `x` 로봇 · `y` 꽉 찬 하트 · `z` 빈 하트, `0`~`9` 작은 땀 블록, `!` 동그라미 · `?` 빈 동그라미 · `#` 모서리 삼각
- **코드 라벨** `.lbl`: 10px mono 대문자에 자간을 넓힌다. 예) `SEC.02 / USERS`, `P-01`, `8 TOKENS`.
  구조에 리듬을 주는 핵심 장치다. 패널 머리줄·필드 이름·표 머리에 쓴다.
- 대비는 크기 차이로 만든다. 거대한 디스플레이 숫자/영문과 10px 라벨을 나란히 둔다.

## 4. 구조와 리듬
- **패널** `.panel` > `.panel-head`(번호 `.no` · 제목 · 우측 `.lbl`) + `.panel-body`
- **번호를 붙인다**: 섹션 A/B/C, 항목 01/02/03. 목록 순서가 눈에 보이게 한다.
- **선으로 구획한다**: 1px `--line`은 일반 구분, 2px `--text`는 섹션의 끝, 점선은 같은 그룹 안의 구분에 쓴다.
- 격자: `.grid`(auto-fill, `--col`로 최소 폭) · `.grid-12` · `.fields`
- 다양한 태그를 의미에 맞게 자유롭게 쓴다: `section` `header` `nav` `details/summary` `dl/dt/dd` `figure/figcaption` `time` `kbd` `mark` `abbr` `table` `output` `meter` `progress` `fieldset/legend`
- HUD 장식(기능을 돕는 선에서만): `.ticks`(눈금자) · `.gridbg`/`.dotbg`(배경 격자) · `.stripe`(사선 경고띠) · `.barcode` · `.crop`(재단선) · `.blink`
- 십자수 장식(Yarndings 12): `.yarn`(무늬 글자) · `.yarn-rule`(무늬 구분선) — 위 3장 글자 참고
  → 예: 눈금자는 헤더 아래 구분선으로, 경고띠는 위험 구역 경계로, 바코드는 푸터의 빈 공간을 채우는 데 쓴다.

## 5. 아이콘 — Phosphor (내려받아 자체 호스팅)
- `<i class="ph ph-house"></i>` (regular는 자동 로드). 목록: https://phosphoricons.com
- 다른 굵기(light / bold / fill)는 스킨에서 `assets/vendor/phosphor/<굵기>/style.css`를 추가해 사용한다.
- **항목이 여러 개인 곳은 아이콘과 글자를 함께 쓰고, 좁아지면 아이콘만 남긴다**:
  ```html
  <nav class="il-wrap">  <!-- 560px 미만이면 글자 숨김. 작은 영역은 il-wrap s (360px) -->
    <a class="il" href="…" title="게시판"><i class="ph ph-note"></i><span class="t">게시판</span></a>
  </nav>
  ```
  글자가 숨겨져도 `title`과 스크린리더용 텍스트는 남긴다.
- 아이콘만 있는 버튼에는 반드시 `title`과 `<span class="sr">설명</span>`을 붙인다.

## 6. 버튼 — 활발하게 반응
- `.btn` / `button`: hover 시 1px 떠오르며 아래 그림자, active 시 눌림(scale .97)
- 변형: `.pt`(포인트 면) · `.ghost` · `.danger` · `.sq`(정사각 아이콘 버튼)
- **전송 버튼** `.btn-send`: 누르면 동그라미로 줄어들고 → 완료되면 체크 → 다시 늘어난다. 실패하면 ✕와 흔들림.
  ```html
  <form method="post" action="…" data-send>   <!-- data-send: fetch로 전송, 페이지 이동 없음 -->
    <button class="btn-send pt"><i class="ph ph-floppy-disk"></i>저장</button>
  </form>
  ```
  - `data-send`가 있으면 서버는 `X-Requested-With: fetch` 요청에 `{"ok":bool,"msg":"…"}`로 답해야 한다 (관리자 화면은 `FormError`를 던지면 됨).
  - `data-reload`(form 또는 button): 성공 후 새로고침 (목록이 바뀌는 추가·삭제)
  - `data-send`가 없으면 일반 전송이며, 버튼이 줄어드는 단계까지만 보여 준다.
  - `data-confirm="정말 삭제할까요?"`: 전송 전에 확인을 받는다 (form 또는 button).
  - 폼 맨 앞에 `<button name="do" value="save" class="sr" tabindex="-1" aria-hidden="true">` 를 둔다. Enter 를 누르면 이 버튼이 눌리므로, 목록의 삭제 버튼이 대신 눌리는 사고를 막는다. 대표 버튼에는 `data-main`.
- **MORPH 전송 버튼** (`--btn-style: morph`): 하나의 덩어리가 크기·둥글기·색만 바꾸며 버튼 → 로더 → 체크 → 버튼. 스프링(닫힌 식, 감쇠 0.84 = 아주 작은 오버슈트)이고, 내용은 블러로 교체되며, 나가는 내용은 빠르게·들어오는 내용은 늦게 들어온다. 통통 튀는 이징·파티클·글로우·크롬 그라데이션은 쓰지 않는다. 스프링 도구는 `UI.spring`.
- `.pt`는 '포인트 면' 변형이다. 글자색만 포인트로 바꿀 때는 `.t-pt`를 쓴다.

## 6-2. 메뉴 (`data-nav`)
- 마크업: `<nav class="nav nav-{모양}" data-nav="{모양}"><span class="nav-ind"></span><a class="nav-i on"><i class="ph ph-…"></i><span class="t">이름</span></a>…</nav>` — 현재 메뉴는 `.on` + `aria-current`.
- 모양마다 움직임이 확실히 달라야 한다: **bar** 밑줄이 폭을 유지한 채 미끄러짐 · **tab** 알약의 앞 끝이 먼저·뒤 끝이 늦게 따라가며 늘어남(액체) · **dock** 커서 가까운 아이콘이 커지고 이웃도 조금 커짐, 이름은 말풍선 · **index** 번호 목차, 마름모 표식이 이동하고 밑줄이 그려짐 · **bracket** [ ] 꺾쇠가 감싸며 따라감 · **block** 글자색 네모 + 포인트 그림자 · **marker** 형광펜이 왼쪽부터 그어짐 · **slash** 칸 사이 / · **tick** 눈금자 위 바늘 · **file** 바닥선 위 서류철 탭.
- 메뉴 선택지는 위치 → 붙임 → 홈 배치 → 둥글기 → 모양 차례로 거른다 (core/design.php `DESIGN_MENU_FIT` · `DESIGN_MENU_ORDER`). 새 모양을 넣으면 세로 메뉴(.v) · 띄운 메뉴 · 아이콘만 남는 좁은 화면 · 폴더 표시(.nav-car)까지 확인하고, 어울리지 않는 짝은 규칙으로 숨긴다.
- 메뉴 아이콘은 관리자 > 메뉴에서 고른다(`{{icon}}`). 좁아지면 아이콘만 남는다.
- 띄워서(float): 가운데 떠 있는 알약 컨테이너(옅은 텍스트색 면) + 현재 메뉴는 포인트 색 알약.

## 7. 움직임 — 적극적으로, 그러나 시간은 `--ani` 하나로
- 모든 transition/animation 시간은 `var(--ani)` / `--ani-fast` / `--ani-slow`로만 쓴다. 숫자 ms를 직접 쓰지 않는다.
- `prefers-reduced-motion`이면 자동으로 거의 0이 된다. 관리자가 0을 넣으면 움직임이 꺼진다.
- **접기/펼치기**: `<details class="fold"><summary>…</summary><div class="fold-body">…</div></details>`. 높이 애니메이션은 ui.js가 처리한다. 긴 설정이나 부가 정보는 기본으로 접어 둔다.
- **나타나기**: `.reveal` + `style="--i:2"`(순서별 지연). 화면에 들어오면 올라오며 나타난다.
- **패럴렉스**: `data-parallax="0.15"`(스크롤 속도 차, 음수면 반대 방향) · `data-tilt="6"`(마우스를 따라 최대 6px 이동, 마우스 기기에서만)
- 키프레임: `ui-in` `ui-out` `ui-spin` `ui-blink` `ui-shake` `ui-scan`
- 알림: `UI.toast('메시지', true|false)`

## 8. 반응형 · 사용성 (무조건)
- 모든 화면은 **375px 폭에서 가로 스크롤이 없어야 한다.**
- 표는 `.tbl.stack-sm` + 각 `td`에 `data-label`을 붙이면, 640px 미만에서 카드형으로 바뀐다.
- 터치 대상은 28px 이상. hover에만 의존하는 기능은 만들지 않는다.
- 폼: 필드 이름은 `.field > span`(코드 라벨), 오류는 토스트나 `.flash`로 즉시 알린다. 입력값은 유지한다.
- 키보드: 모든 조작을 Tab/Enter/Esc로 할 수 있게 한다. `:focus-visible` 표시를 지우지 않는다.
- CSP 때문에 **인라인 `<script>`와 `onclick=""`은 막혀 있다.** 동작은 `.js` 파일에 두고 `data-` 속성으로 켠다. (인라인 `style`은 허용)

## 8-2. 메인 화면 (원룸 · 그리드)
- **원룸**: `assets/room.js`가 쿼터뷰 도트 방을 작은 캔버스에 픽셀로 직접 그리고 CSS로 확대한다(`image-rendering:pixelated`). 안티앨리어싱이 생기는 그리기 방식(drawImage 확대, 곡선)은 쓰지 않는다.
  - 가구 모델은 `assets/room-models.js`에 상자 묶음으로 정의한다(한 칸 = 8단위). 색은 재질 이름(wood, fabric, point…)으로만 지정하고, 실제 색은 '사이트 색' 또는 '내추럴' 팔레트에서 정한다.
  - 새 가구를 추가할 때: `cat`(분류) · `kind`(floor 바닥재=층0 / 기본 가구=층1 / small 소품=층2) · 바닥 가구는 `size:[가로,세로]`, 벽 가구는 `wall:폭` · `tint`(색을 바꿀 재질) · 효과 `blink`·`glow`·`sway` · 모델 효과 `steam`(+`steam:[x,y,z]`)·`zzz`. 모델 id 는 소문자·숫자·`-` 만.
  - 층 2 소품은 아래에 겹친 층 1 가구의 윗면에 자동으로 올라간다. `lift` 는 층 위의 미세 높이.
  - 가구 = 메뉴. 링크가 있는 가구만 반응하고, 같은 링크를 `.room-list`로도 출력한다(접근성·모바일).
  - 팝업은 `?frag=1`로 본문 조각만 받아 방 위를 덮는다. 720px 이하에서는 화면 전체를 덮는다.
- **그리드(벤토)**: 블록 바깥 틀은 엔진이, 안쪽은 스킨의 `block_<종류>.html`이 만든다. 블록은 `.blk-h`(코드 라벨 머리줄) + `.blk-b`(본문) 구조. 640px 이하에서는 2열로, 위→아래 순서로 쌓인다.
  - 블록 반응: hover 시 `--hover-shadow`, 누를 때 `--press`, 등장 `.reveal`, 마우스 `data-tilt`. 블록마다 고유한 작은 움직임(막대 올라오기, 도형 회전, 흐르는 글 일시정지)을 하나씩 준다.

## 8-3. 게시판 유형
- 기본: `bbs` · `gallery`(메이슨리/슬라이드) · `timeline`(로드비) · `article` · `memo`(짧은 글). 팩: `todo` · `character`. 관리자 > 게시판에서 고름.
- 템플릿: 스킨에 `board_<유형>.html` / `post_<유형>.html` 이 있으면 그것을, 없으면 `board.html` / `post.html`. 공통 조각 `board_head`, `post_actions`.
- 글 이미지: `post.images[] {src, no, w, h}`, 대표 `thumb`/`hero`. 본문에 `[img:2]` 줄이 있으면 그 자리에 이미지, 나머지는 `rest_images`. 크게 보기는 `<img data-zoom>`.
- 캐릭터: 스탠딩·대사·이름표 색·태그·관리자 정의 항목. 목록과 글 보기가 같은 화면이며 새로고침 없이 캐릭터를 바꾼다(`board.js`).

## 8-4. 원룸 칸 크기
- 원본 칸(32 또는 64px)으로 그리고 화면 칸(32/64/128px)에 맞춰 **정수 배율로만** 확대한다. 화면 칸은 원본보다 작을 수 없다. 자리가 모자라면 더 작은 정수 배율, 1배로도 넘치면 가로 스크롤.
- 올리는 가구 그림은 원본 칸 크기 기준으로 그린 픽셀아트여야 한다(32 기준이면 바닥 한 칸 = 가로 32px).

## 9. 파일
- `assets/ui.css` — 토큰·기본·컴포넌트 (스킨·관리자 공용)
- `assets/ui.js` — 전송 버튼·접기·나타나기·패럴렉스·토스트
- `assets/admin.css` / `assets/admin.js` — 관리자 배치, 색상 피커
- `core/design.php` — 토큰 목록·프리셋·`head_assets()`. 스킨 `layout.html`의 `<head>`에 `{{assets}}`를 넣으면 전부 들어간다.
- `assets/vendor/` — 폰트·아이콘 원본 (버전·라이선스는 README)

## 10. 완료 전 점검
1. 헥스 직접 사용 없음 (`#D7261E` 제외) → `grep -n "#[0-9A-Fa-f]\{3,8\}" skins/<스킨>/*.css`
2. 375px에서 다음 스크립트로 넘침 · 작은 글자 · 큰 여백 · 둥글기를 훑는다 (over 는 비어야 하고, small · pad · round 는 위 예외인지 확인):
   ```js
   const W=innerWidth, all=[...document.querySelectorAll('body *')].filter(e=>e.offsetParent);
   ({over: all.filter(e=>e.getBoundingClientRect().right>W+1).map(e=>e.className),
     small: all.filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<10).map(e=>e.className),
     pad: all.filter(e=>{const s=getComputedStyle(e);return ['paddingTop','paddingRight','paddingBottom','paddingLeft'].some(k=>parseFloat(s[k])>8)}).map(e=>e.className),
     round: all.filter(e=>parseFloat(getComputedStyle(e).borderTopLeftRadius)>8&&!e.matches('.btn-send,[class*=dot],.cp-dot')).map(e=>e.className)})
   ```
3. 색 프리셋 4종(MONO/COBALT/SIGNAL/HAZARD)으로 바꿔도 글자가 읽히는지 확인 (특히 어두운 SIGNAL)
4. 아이콘만 남는 폭에서 `title`이 있는지 확인
5. 콘솔 오류와 CSP 위반이 없는지 확인
