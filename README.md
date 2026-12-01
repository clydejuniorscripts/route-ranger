# Route Ranger - project files

Made by **Clyde Junior** (@clydejuniorscripts). Play it free: https://clydejuniorscripts.itch.io/route-ranger

Follow me on X: [@clydejuniordev](https://x.com/clydejuniordev)

You don't battle. You're a Ranger keeping one Johto route alive for a whole year: 12 species, a real food web, and a crisis every season.

## Watch the trailer

[![Route Ranger trailer (click to watch on YouTube)](docs/media/trailer.jpg)](https://www.youtube.com/watch?v=3xeHg440bXU)

*Click the picture to watch the trailer on YouTube.*

## Screenshots

<p>
<img src="docs/media/spring.jpg" width="49%" alt="Spring on the route">
<img src="docs/media/outbreak.jpg" width="49%" alt="A bug outbreak crisis with the HUD">
<img src="docs/media/winter.jpg" width="49%" alt="Winter woods">
<img src="docs/media/results.jpg" width="49%" alt="End-of-year results">
</p>

These are the full project files so you can run it, pull it apart and make your own version. Free to learn from and build on for non-commercial fan projects. Please credit Clyde Junior (see LICENSE.txt).

## Run it

You need Node.js 22 or newer: https://nodejs.org

```
npm install
npm run dev
```

Open the link it prints (usually http://localhost:5173).

Other commands:
- `npm run build` - builds the finished game into `dist/`. Zip what's inside `dist/` and upload it to itch.io as an HTML game.
- `npm run check` - runs the sim test: plays the Ranger Year with bots and fails if the balance breaks. Run it after you change any numbers.

## Controls

- Mouse: use the selected tool; 1-7 pick a tool
- WASD / Arrows: walk the route; Z or mouse wheel: zoom
- Space / Esc: pause; F: speed up time; H: hide panels; M: sound on / off

## What's where

- `game/index.html`, `game/main.ts` - the game loop, screens, input and the tutorial
- `game/sim/sim.ts` - the ecosystem: every species, who eats who, breeding, seasons, the crises, goals and scoring. Most of the numbers you'll want to tweak are at the top (`P`, `DEFS`, `INCIDENTS`).
- `game/sim/map.ts` - the map layout: forest, tall grass, the pond, the berry grove, the river and bridge
- `game/render/` - drawing: the world and tiles, the Pokemon, the HUD and windows, the menus, sound
- `game/tools/` - the sim tests and balance experiments
- `game/assets/` - the HGSS tile atlas, sound effects and the font
- `shared/pmd.ts` - loads and animates the PMD Pokemon sprites
- `public/sprites/`, `public/overworlds/` - the Pokemon and trainer sprites the game uses (credits in `CREDITS.md` and `public/sprites/CREDITS.txt`)

## Ideas to make it yours

- Swap the species: change the list in `game/sim/sim.ts` and add their sprites to `public/sprites` (from PMD Sprite Collab: https://sprites.pmdcollab.org).
- Make a new route: change the biomes in `game/sim/map.ts`.
- Add a new crisis to `INCIDENTS`, then run `npm run check` to see if the year is still winnable.

## Credits

Everything the game uses from fan artists is listed in `CREDITS.md`. Keep those credits if you share anything you make.

Pokemon is (c) Nintendo / Creatures / Game Freak / The Pokemon Company. This is an unofficial, non-commercial fan project.

More from Clyde Junior: https://clydejuniorscripts.itch.io · Discord: https://discord.gg/B3UUkz6PFE
