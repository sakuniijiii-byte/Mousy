# Cheese Rider — a very small adventure

A mouse, a cheese wheel, and one whole house. Built with Vite, React 19 and three.js;
it ships as a single self-contained `dist/index.html`.

## Play

- **Download it:** [`dist/index.html`](https://github.com/sakuniijiii-byte/Mousy/blob/main/dist/index.html)
  (or the [latest release](https://github.com/sakuniijiii-byte/Mousy/releases/latest)) — one
  self-contained file, no install, works offline. Open it in any modern browser.
- **Play online:** the repo ships a GitHub Pages workflow. Turn Pages on once
  (Settings → Pages → Build and deployment → Source: **GitHub Actions**), then run
  **Actions → Publish game to GitHub Pages → Run workflow** once — after that every push to
  `main` publishes the build to <https://sakuniijiii-byte.github.io/Mousy/>.

## The story, in four connected chapters

| # | Chapter | Where | What you do |
|---|---------|-------|-------------|
| 1 | **The Basement** | `world.ts` — a basement under a bare bulb | Wake up, find your wheel, and climb out through the crack in the skirting board |
| 2 | **The Kitchen** | `kitchen.ts` — a kitchen the size of a country | Parkour across the worktop to the open window |
| 3 | **The Garden** | `garden.ts` + `chapter3.ts` — grass, rain, a toad | Win three battles for the golden acorns and roll out through the gate |
| 4 | **The Whole House** | `house.ts` + `housegame.ts` + `story.ts` | Six districts, six rulers, a colony behind the boiler, a cat and five endings |

The chapters hand off to each other with a title card and a continue button, carry the
same mouse, wheel and save file, and call back to each other in dialogue:

- chapter 1 ends at the skirting board → chapter 2 starts bursting out of it;
- chapter 2 ends at the open window → chapter 3 starts falling out of it;
- chapter 3 ends at the garden gate → chapter 4 starts back inside, through the kitchen
  door, in the same house — and the cellar you wake up in is the basement from chapter 1;
- the human's letter in the living room is signed **E.**, the same person whose kitchen you
  crossed to reach the garden, and the house cat is the one that followed you in.

## One save file

`src/game/journey.ts` keeps the whole adventure in `localStorage` under
`cheese-rider-journey`:

- `done` — chapters finished (they unlock in order, plus the next one along),
- `crumbs` / `times` — your best crumbs and fastest clear per chapter,
- `endings` — every house ending discovered, so the ending gallery stays complete and
  any discovered ending can be replayed as its cut-scene.

The title screen reads it to offer **Continue**, shows the four chapters with locked /
ready / done states, and the finale sums the journey up. Settings (sound, graphics, look
speed) live separately under `cheese-rider`.

## Controls

Desktop: `WASD` move · drag to look · `Space` jump · `E` interact / mount · `F` throw
cheese · `Q` sniff · `M` map · `Esc` pause.
Touch: left thumb to move, drag the right side to look, on-screen buttons to jump, sniff,
search and use the mouse hole.

## Development

```bash
npm install
npm run dev      # vite dev server on :5173
npm run build    # single-file build in dist/index.html
npx tsc --noEmit # type check
```

Debug hooks on `window.__game` (handy for checking a chapter or an ending quickly):

```js
__game.start(4)             // jump to the whole house
__game.dbgHouse()           // skip the house intro
__game.dbgEnding('king')    // play any ending cut-scene
__game.dbgAffection(12)     // fill affection, unlock the finale
__game.chooseEnding('pet')  // jump straight to an ending's card
```

## Credits

3D models and textures: Poly Haven (CC0). Photographs: Pexels. Chapter art: AI-generated.
