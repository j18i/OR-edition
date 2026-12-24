# 외부 리소스 (내려받아 직접 호스팅)

| 폴더 | 이름 · 버전 | 라이선스 | 출처 |
|---|---|---|---|
| `phosphor/` | Phosphor Icons 2.1.2 (regular, light, bold, fill) | MIT | npm `@phosphor-icons/web` |
| `pretendard/` | Pretendard Variable 1.3.9 (dynamic subset) | SIL OFL 1.1 | npm `pretendard` |
| `anton/` | Anton 5.3.0 (400 / latin, latin-ext) | SIL OFL 1.1 | npm `@fontsource/anton` |
| `dm-sans/` | DM Sans v17 (가변 400–700 / latin, latin-ext) — 관리 화면 라벨 · 숫자 | SIL OFL 1.1 | Google Fonts |
| `jersey-10/` | Jersey 10 v4 (400 / latin, latin-ext) — 숫자 `--f-num` | SIL OFL 1.1 | Google Fonts |
| `yarndings-12/` | Yarndings 12 v4 (400 / latin, symbols) — 장식 `.yarn` | SIL OFL 1.1 | Google Fonts |
| `freesentation/` | Freesentation 1.002 | SIL OFL 1.1 | www.designptn.com |
| `paperlogy/` | Paperlogy 1.000 | SIL OFL 1.1 | www.designptn.com |
| `galmuri/` | Galmuri 2.40.3 (9 · 11 · 11 Bold) | SIL OFL 1.1 | https://github.com/quiple/galmuri |
| `libre-caslon-condensed/` | Libre Caslon Condensed 5.3.0 | SIL OFL 1.1 | Fontsource |
| `petit-formal-script/` | Petit Formal Script | SIL OFL 1.1 | Google Fonts |
| `unifrakturmaguntia/` | UnifrakturMaguntia | SIL OFL 1.1 | Google Fonts |
| `noto-sans-jp/` · `noto-serif-jp/` | Noto Sans JP · Noto Serif JP | SIL OFL 1.1 | Google Fonts |
| `dela-gothic-one/` | Dela Gothic One | SIL OFL 1.1 | Google Fonts |
| `hachi-maru-pop/` | Hachi Maru Pop | SIL OFL 1.1 | Google Fonts |
| `hina-mincho/` | Hina Mincho | SIL OFL 1.1 | Google Fonts |

라이선스 원문은 각 폴더의 `LICENSE.txt`. 글꼴은 엔진의 MIT 라이선스에 포함되지 않음.

- 엔진이 `regular` 아이콘과 폰트를 모든 화면에 자동으로 넣음 (`core/design.php`의 `head_assets()`).
- 다른 굵기 아이콘이 필요하면 스킨 `layout.html`에 직접 추가:
  `<link rel="stylesheet" href="assets/vendor/phosphor/fill/style.css">` → `<i class="ph-fill ph-heart"></i>`
- 아이콘 목록: https://phosphoricons.com
- Pretendard는 글자 범위별로 쪼갠 파일이라, 화면에 실제로 나온 글자의 파일만 받아짐.
