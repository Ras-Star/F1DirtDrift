# Dirt Formula

Dirt Formula is the browser version of F1 Dirt Drift. It runs in a WebGL 2 browser and saves progress locally. The original [AI Studio project](https://ai.studio/apps/58583620-f6b5-40e5-9bf7-70022993af5e) is also available.

From this directory, use Node.js 24 and Bun:

```sh
bun install --frozen-lockfile
npm run dev
npm test
```

Racing and local saves don't require API credentials. The optional Google Drive backup uses Firebase Authentication and needs the hosting domain authorized in Firebase.

## First race weekend

- Set or edit your **driver name** in the paddock. It stays with your save and appears in race standings.
- On desktop, check **Keyboard controls** inside the race HUD. On touch devices, steering and pedals appear on screen.
- Start with **First Drive** in the paddock. **Driver School** also offers hybrid driving, drifting, pit stops, and track recovery lessons.
- In **Event Setup**, choose a circuit, weather and session light. **Auto** weather brings rain and then drying conditions; **Day → Night** changes the light as the race progresses.
- The timing tower measures gaps to the leader at common track points. A pit stop replaces tyres and, when needed, the front wing. Suspension and steering damage remain. Brake to the venue's limit before the pit timing line and stop fully in the box.
- **Rift Scout** is awarded after two clean competitive podiums. **Storm Raid** needs a clean podium at four different circuits. Both arrive in the garage at no credit cost.

## GitHub Pages test build

To preview the production build locally at the same path as GitHub Pages:

```sh
npm run build -- --base /F1DirtDrift/
npm run preview -- --base /F1DirtDrift/
```

Open [localhost:4173/F1DirtDrift/](http://localhost:4173/F1DirtDrift/). The [Pages workflow](../.github/workflows/dirt-formula-pages.yml) builds, type-checks, and tests pushes to the `web` branch that touch the game.

To publish the preview:

1. In the repository's **Settings → Pages**, set **Source** to **GitHub Actions**.
2. In **Settings → Secrets and variables → Actions → Variables**, set the repository variable `DIRT_FORMULA_PAGES` to `true`.
3. If the `github-pages` environment restricts deployment branches, allow `web` in **Settings → Environments**.
4. Re-run the [Dirt Formula Pages preview workflow](https://github.com/Ras-Star/F1DirtDrift/actions/workflows/dirt-formula-pages.yml) or push a game change to `web`.

After the deploy job succeeds, the expected project URL is [ras-star.github.io/F1DirtDrift/](https://ras-star.github.io/F1DirtDrift/).
