# OR-edition — 홈페이지 엔진

[English](README.md)

PHP 8.0+ / MySQL·MariaDB 또는 SQLite. 빌드·Node 불필요.

디자인 지침은 `.claude/skills/or-design/SKILL.md`, 색·애니메이션은 관리자 > 디자인.

## 설치
1. 전체를 호스팅에 업로드
2. `data/` 쓰기 권한 (707 또는 755)
3. 주소 접속 → 설치 화면에서 DB·관리자 입력
4. 다시 설치하려면 `data/config.php`, `data/installed.lock` 삭제

긴 글을 올리려면 호스팅의 `post_max_size`가 글 크기보다 커야 합니다 (보통 8M~).
글 최대 크기·조각 크기는 `data/config.php`의 `max_post_bytes`, `chunk_bytes`.

## 폴더
| 폴더 | 내용 | 업데이트 시 |
|---|---|---|
| `core/` | 엔진 (웹 접근 차단) | 덮어씀 |
| `core/views/` | 관리자 화면 (스킨 적용 안 됨) | 덮어씀 |
| `skins/<이름>/` | 스킨 (템플릿 + CSS) | 유지 |
| `data/` | 설정·DB·업로드 (웹 접근 차단) | **절대 덮어쓰지 않음** |

Nginx 호스팅은 `.htaccess`가 안 먹으니 `core/`, `data/` 접근 차단을 서버 설정에 추가할 것.
(SQLite 파일명은 무작위라 추측은 어렵지만, 차단이 원칙)

## 권한
등급 0 = 손님, 1~9 = 회원 등급, 10 = 관리자. 이름은 관리자 > 사이트 설정에서 변경.
게시판마다 읽기/쓰기/댓글 최소 등급, 메뉴마다 보이는 최소 등급.

## 긴 글 저장
본문은 `post_chunks` 테이블에 512KB 조각으로 나눠 저장 (content, content2, content3… 를 행으로 둔 구조).
조각 수 제한 없음, 한글·이모지 안 깨지게 자름, 불러올 때 자동으로 이어붙임.
목록·홈 화면은 본문을 읽지 않고 `excerpt`(요약)만 씀.

## 스킨 템플릿 문법
| 문법 | 설명 |
|---|---|
| `{{site.title}}` | 값 출력 (자동 이스케이프) |
| `{{menu}}` `{{header}}` `{{content}}` | 엔진이 만든 조각 |
| `{{#each menus}} … {{/each}}` | 반복. 안에서 `{{label}}` `{{url}}` `{{@number}}` `{{@first}}` `{{@last}}` |
| `{{#each posts}} … {{else}} 없음 {{/each}}` | 빈 목록 처리 |
| `{{#if user}} … {{else}} … {{/if}}` | 조건. `{{#if !user}}` 부정 |
| `{{> pager}}` | 다른 템플릿 파일 끼워넣기 |
| `{{! 주석 }}` | 출력 안 됨 |

예) 메뉴 (`menu.html`)
```html
<nav>{{#each menus}}<a class="menu-div" href="{{url}}">{{label}}</a>{{/each}}</nav>
```

스킨 안에서는 PHP가 실행되지 않습니다. JS는 인라인 `<script>` 불가, 스킨 폴더의 `.js` 파일로만.

### 페이지별 변수
- 공통: `site.title` `site.skin_url` `user.nickname` `user.level_name` `is_admin` `menus` `urls.*` `flash` `page_title`
- `home.html`: `boards[]{name,url,posts[]}`
- `board.html`: `board{name,total}` `posts[]{no,title,url,author,date,views}` `pager` `can_write` `write_url`
- `post.html`: `post{title,author,date,views,size,body}` `board{name,url}` `can_edit` `edit_url` `delete_url`
- `write.html` `login.html` `register.html` `error.html`: 각 파일 참고

## 라이선스
엔진은 [MIT](LICENSE). 함께 들어 있는 글꼴 · 아이콘 · 라이브러리는 각자의 라이선스를 따릅니다 → [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

따로 배포 · 판매하는 추가 팩은 이 저장소에 없으며, 엔진을 쓰는 데 필요하지 않습니다.
