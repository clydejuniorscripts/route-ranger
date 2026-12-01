# Route Ranger - credits

Made by **Clyde Junior** (@clydejuniorscripts).
- Games: https://clydejuniorscripts.itch.io
- YouTube: https://www.youtube.com/@pokemonapexarena
- Discord: https://discord.gg/B3UUkz6PFE
- Ko-fi: https://ko-fi.com/clydejuniorscripts
- X: https://x.com/clydejuniordev

Route Ranger is a free, non-commercial Pokemon fan game prototype (part of Pokemon Apex Arena). It is not
affiliated with or endorsed by Nintendo, Creatures, Game Freak or The Pokemon Company.

## Art

- **Map tiles** - "HGSS for RMXP" tileset by **SirMalo**, Eevee Expo resource 462:
  https://eeveeexpo.com/resources/462/
  Only the pieces the route uses are cut into `assets/tiles.png` by `tools/cut_tiles.py` (single forest trees are
  rebuilt from the sheet's forest clumps, the autumn trees are recoloured from them); the full sheets stay in the
  git-ignored `vendor/hgss-tiles/` and are not redistributed. Weather, the dry-ground patches, berries, water glints
  and the UI are drawn in code.
- **Pokemon sprites and portraits** - PMD Sprite Collab contributors, licensed CC BY-NC 4.0:
  https://sprites.pmdcollab.org/ (per-sprite credits are listed there).
- **Ranger overworld sprite** - PurpleZaffre, "ULTIMATE Gen 4 Overworlds Pack" (Eevee Expo resource 609). The pack
  itself is not redistributed; only the one sheet this game uses ships with the build.

## Sound

- **Sound effects** - "Gen 4 Sound Effects (Essentials v17.2)", ripped and compiled by **Deo** (Relic Castle,
  https://reliccastle.com/). The 18 effects the game uses are converted to small mp3s in `assets/sfx/`.
- Birdsong, crickets, rain and the evolution sparkle are synthesized in `render/sound.ts`.

## Font

- **Pixelify Sans** by Stefie Justprince (The Pixelify Sans Project Authors), SIL Open Font License 1.1. Bundled in
  `assets/fonts/`; its licence is `assets/fonts/OFL.txt` and ships with the build as `fonts/OFL.txt`.

## Pokemon

Pokemon and all related names and characters are (c) Nintendo / Creatures Inc. / GAME FREAK inc. /
The Pokemon Company. This is a non-commercial fan project.
