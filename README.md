# The Long Quiet

A space idle game for the phone. You wake as a lone repair drone on a derelict colony ark. Restore the ship deck by deck, fold across the stars following a lost ark's beacons, then wake 4,096 sleepers and build them a home. When the colony is ready, launch a seed ark and go again with lasting bonuses.

## Play

Open `index.html` in a browser, or play the GitHub Pages site once it's turned on (see below). It is built for phones first and works on desktop too.

- **Act 1, the ship:** 12 decks, power management, drones and jobs, research.
- **Act 2, the stars:** star map, probes, folds, claimed systems and outposts, away teams, the Lantern's story.
- **Act 3, the colony:** wake the sleepers in waves, housing, food, seasons, morale, colony research and milestones.
- **Paths:** Forge, Survey or Kin, chosen when the archive comes back. Each has its own upgrades and story logs.
- **Prestige:** build the ark foundry, launch a seed ark, earn legacy and spend it on lasting upgrades.

The game saves in your browser every few seconds and catches up on up to 24 hours of time away. The Log tab has a save code to copy as a backup.

## Turn on GitHub Pages

Settings > Pages > Build and deployment > Source: **Deploy from a branch**, Branch: **main**, folder **/ (root)**. The site appears at `https://adworetzky.github.io/the-long-quiet/` a minute later.

## Code

Plain HTML, CSS and JavaScript with no build step.

- `js/core.js`: all game rules and the simulation. No DOM, so it runs in Node too.
- `js/app.js`: the page: pictures, panels, saving, offline catch-up.
- `index.html`: layout and styles.

Design doc: the story, all three acts, paths, prestige and balance targets live in the Long Quiet story and design doc.
