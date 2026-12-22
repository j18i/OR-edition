# OR-edition — 작업 규칙

## 프로젝트 규칙
1. 세부 사항이 애매하면 먼저 질문하고 정한 뒤 작성
2. PHP 8.0 이상 대응 — `never` 반환형, `readonly`, enum, `new` 기본값 등 8.1+ 문법 금지
3. 무조건 반응형, 모바일 UI를 함께 제작 (375px에서 가로 스크롤 없음)

## 디자인
UI·스킨·템플릿·CSS를 만들거나 고치기 전에 **`or-design` 스킬**(`.claude/skills/or-design/SKILL.md`)을 먼저 따른다.
색은 `var(--base)` 등 8개 토큰만, 패딩은 기본 ≤ 8px(창 · 본문 같은 큰 면은 넉넉히 가능), 글자 10~13px(보조 · 장식 글자는 더 작아도 됨), 둥글기는 `--r1/--r2/--r3` 토큰(관리자 설정 0~20px에 비례), 시간은 `var(--ani)`.

## 확인 · 배포
- 로컬: `C:\tools\php80\php.exe -l <파일>` 로 문법 검사, `.claude/launch.json`의 `php80`(localhost:8080, SQLite)으로 실행
  - 로컬 테스트 관리자 계정은 `data/dev-admin.txt` (git·배포 제외)
- 배포: `python deploy.py --target home2` → http://v10l37.com/home/ (바뀐 파일만, `data/` 제외). 닷홈 testhome 은 쓰지 않음
- 저장소: https://github.com/j18i/OR-edition (`main`)
