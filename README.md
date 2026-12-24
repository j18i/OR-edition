# OR-edition

[한국어](README.ko.md)

A self-hosted personal homepage engine whose front page is a pixel-art room.
It runs on ordinary PHP shared hosting: upload the files, open the address, and finish setup in the browser. No Node.js, build step or command line is needed on the server.

![A furnished pixel-art room as the home screen](docs/screenshots/home-desktop.png)

<img src="docs/screenshots/home-mobile.png" width="260" alt="The same home screen on a phone">

> **Status:** early development. The interface is currently in Korean only.

## Features

- **Room or grid home screen**: decorate an isometric room and link furniture to pages, or arrange widgets on a grid
- **Boards**: long-form, gallery, timeline, article and short-post skins, with comments
- **Permissions**: member levels control who can read, write and comment on each board
- **Design settings**: colors, fonts, menus, panels and effects, all from the admin screen
- **RSS**: publish selected boards and show new posts from neighboring sites
- **Backup and restore** from the admin screen
- **Packs**: add designs, effects, boards and furniture as a zip without changing the engine
- **Responsive**: designed for phones as well as desktops

## Requirements

- PHP 8.0 or later with `mbstring` and PDO
- MySQL / MariaDB, or SQLite
- Recommended: `gd` (image resizing), `zip` (backups and packs), `curl` (external connections)

## Installation

1. Upload the project to your web host. `client/`, `docs/`, `tools/`, `.claude/` and `deploy.py` are for development and can be left out.
2. Make `data/` and `assets/uploads/` writable (create `assets/uploads/` if it does not exist).
3. Open your site address and enter the database and administrator details.

**Nginx:** `.htaccess` files have no effect, so block web access to `core/` and `data/` in your server configuration.

When updating, never overwrite `data/` or `assets/uploads/`. They hold your settings, database and uploaded files.

## Development

The server is plain PHP. The home app is React and TypeScript, and its build output in `assets/app/` is committed, so you only need Node.js to change `client/`.

```sh
php -S localhost:8080 -t .

cd client
npm install
npm run build
```

| Path | Contents |
|---|---|
| `core/` | Engine |
| `client/` | Home app source |
| `skins/` | Templates and CSS |
| `assets/` | Built app, styles, fonts and base packs |
| `docs/` | Pack guide and examples |
| `data/` | Site settings and database (not committed) |

Guides, in Korean: [template syntax](README.ko.md) · [making packs](docs/PACKS.md) · [example packs](docs/pack-examples/)

## License

OR-edition is released under the [MIT License](LICENSE). Bundled fonts, icons and libraries keep their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Optional add-on packs distributed or sold separately are not part of this repository and are not required to run the engine.
