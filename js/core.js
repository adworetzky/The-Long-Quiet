// The Long Quiet: game rules and simulation. No DOM here, so it also runs in Node for balance tests.
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- resources
  const RES_INFO = {
    scrap: { name: 'Scrap', base: 100, act: 1 },
    power: { name: 'Power', base: 50, act: 1 },
    data: { name: 'Data', base: 60, act: 1 },
    alloy: { name: 'Alloy', base: 80, act: 1 },
    ice: { name: 'Ice', base: 120, act: 1 },
    circuits: { name: 'Circuits', base: 40, act: 1 },
    deut: { name: 'Deuterium', base: 200, act: 2 },
    metal: { name: 'Rare metals', base: 300, act: 2 },
    survey: { name: 'Survey data', base: 300, act: 2 },
    samples: { name: 'Samples', base: 100, act: 2 },
    exotics: { name: 'Exotics', base: 25, act: 2 },
    food: { name: 'Food', base: 1000, act: 3 },
    timber: { name: 'Timber', base: 600, act: 3 },
    stone: { name: 'Stone', base: 600, act: 3 },
    medicine: { name: 'Medicine', base: 150, act: 3 },
    knowledge: { name: 'Knowledge', base: 300, act: 3 }
  };
  const RES = Object.keys(RES_INFO);
  // when each resource first appears on screen
  const RES_SHOW = {
    scrap: () => true, power: (s) => done(s, 'bay'), data: (s) => done(s, 'archive'), alloy: (s) => done(s, 'foundry'),
    ice: (s) => done(s, 'ice'), circuits: (s) => done(s, 'fab'),
    deut: (s) => done(s, 'drive'), survey: (s) => done(s, 'sensor'), metal: (s) => claimedAny(s, 'belt') || s.r.metal > 0,
    samples: (s) => s.r.samples > 0 || claimedAny(s, 'ocean') || done(s, 'genelab'), exotics: (s) => s.r.exotics > 0 || claimedAny(s, 'red'),
    food: (s) => done(s, 'landing'), timber: (s) => done(s, 'landing'), stone: (s) => done(s, 'landing'),
    medicine: (s) => done(s, 'genelab') || done(s, 'landing'), knowledge: (s) => done(s, 'landing')
  };

  const DRONE_POWER = 0.1;
  const SLEEPERS = 4096;
  const SEASON_LEN = 480;
  const SEASONS = [
    { name: 'Spring', food: 1.1, heat: 0 },
    { name: 'Summer', food: 1.3, heat: 0 },
    { name: 'Autumn', food: 1.0, heat: 0 },
    { name: 'Winter', food: 0.45, heat: 0.02 }
  ];
  const WAVES = [100, 150, 250, 400, 600, 800, 900, 896];

  // ---------------------------------------------------------------- helpers
  const done = (s, id) => !!(s.proj && s.proj[id]);
  const has = (s, id) => !!(s.tech && s.tech[id]);
  const onPath = (s, p) => s.path === p || s.path2 === p;
  const claimedAny = (s, type) => SYSTEMS.some((x) => x.type === type && s.star && s.star.claimed[x.id]) ||
    (type === 'giant' && SYSTEMS.some((x) => (x.type === 'gas' || x.type === 'ice') && s.star && s.star.claimed[x.id]));
  const foldRange = (s) => (done(s, 'drive') ? 1 : 0) + ['foldA', 'foldB', 'foldC'].filter((t) => has(s, t)).length;

  // ---------------------------------------------------------------- paths
  const PATHS = {
    forge: { name: 'Forge', who: 'Chief engineer Mara Quill', style: 'Machines and power. Very idle-friendly.',
      perks: 'Machines cost less to add more of. Path upgrades overclock machines and add stronger power.' },
    survey: { name: 'Survey', who: 'Navigator Idris Bell', style: 'Research and exploration. Plan ahead and use timers.',
      perks: 'Research costs a quarter less and data comes faster. Path upgrades speed up probes and folds.' },
    kin: { name: 'Kin', who: 'Dr. Lena Moss', style: 'Drones now, people later. Hands-on crew management.',
      perks: 'Drones reboot twice as fast and work harder. Path upgrades grow crews and keep colonists happy.' }
  };

  // ---------------------------------------------------------------- star map
  const SYSTEMS = [
    { id: 'harrow', name: 'Harrow', ring: 1, a: 200, type: 'ice', kind: 'Pale ice giant' },
    { id: 'tallow', name: 'Tallow', ring: 1, a: 320, type: 'belt', kind: 'Asteroid belt' },
    { id: 'mire', name: 'Mire', ring: 1, a: 80, type: 'comet', kind: 'Comet cloud' },
    { id: 'vesper', name: 'Vesper', ring: 2, a: 150, type: 'gas', kind: 'Banded gas giant' },
    { id: 'hollow', name: 'Hollow', ring: 2, a: 265, type: 'belt', kind: 'Shattered belt' },
    { id: 'lumen', name: 'Lumen', ring: 2, a: 30, type: 'white', kind: 'White dwarf' },
    { id: 'ashfall', name: 'Ashfall', ring: 3, a: 300, type: 'red', kind: 'Red dwarf, radiation belt', needs: 'shield' },
    { id: 'brine', name: 'Brine', ring: 3, a: 100, type: 'ocean', kind: 'Ocean moon' },
    { id: 'kestrel', name: 'Kestrel', ring: 3, a: 200, type: 'gas', kind: 'Storm giant' },
    { id: 'home', name: 'The new world', ring: 4, a: 345, type: 'home', kind: 'Blue-green world, orange star', needs: 'ember' }
  ];
  const SYS = Object.fromEntries(SYSTEMS.map((x) => [x.id, x]));
  const sysName = (s, id) => (id === 'home' && s.worldName ? s.worldName : SYS[id].name);

  const SITES = [
    { id: 'buoy1', sys: 'tallow', name: 'Lantern relay buoy', drones: 3, dur: 300, reward: { survey: 150 }, once: true, log: 'abara1' },
    { id: 'tallowMine', sys: 'tallow', name: 'Strip a mining moonlet', drones: 4, dur: 600, reward: { metal: 350, scrap: 2000 } },
    { id: 'harrowIce', sys: 'harrow', name: 'Harvest ring ice', drones: 3, dur: 420, reward: { ice: 1500, deut: 60 } },
    { id: 'mireRun', sys: 'mire', name: 'Comet run', drones: 4, dur: 600, reward: { ice: 2000, samples: 30 } },
    { id: 'vesperDive', sys: 'vesper', name: 'Upper-cloud dive', drones: 6, dur: 900, reward: { deut: 400, survey: 120 } },
    { id: 'buoy2', sys: 'hollow', name: 'Lantern relay buoy', drones: 5, dur: 600, reward: { survey: 400 }, once: true, log: 'abara2' },
    { id: 'hollowCache', sys: 'hollow', name: 'Crack a derelict freighter', drones: 6, dur: 1200, reward: { circuits: 400, alloy: 2500, metal: 400 } },
    { id: 'lumenScan', sys: 'lumen', name: 'Long-baseline survey', drones: 4, dur: 900, reward: { survey: 600 } },
    { id: 'brineDive', sys: 'brine', name: 'Under-ice dive', drones: 6, dur: 1200, reward: { samples: 160, ice: 3000 } },
    { id: 'kestrelSkim', sys: 'kestrel', name: 'Storm skim', drones: 8, dur: 1200, reward: { deut: 1200, exotics: 4 } },
    { id: 'buoy3', sys: 'ashfall', name: 'Lantern relay buoy', drones: 8, dur: 900, reward: { survey: 800 }, once: true, log: 'abara3' },
    { id: 'wreck', sys: 'ashfall', name: 'Board the Lantern', drones: 10, dur: 1800, reward: { exotics: 20 }, once: true, req: (s) => !!s.sites.buoy3, log: 'ember' },
    { id: 'ashSift', sys: 'ashfall', name: 'Sift the radiation belt', drones: 8, dur: 1500, reward: { exotics: 12, metal: 600 }, req: (s) => !!s.sites.wreck },
    { id: 'homeLand', sys: 'home', name: 'Surface sampling', drones: 6, dur: 900, reward: { samples: 250, survey: 300 } }
  ];
  const SITE = Object.fromEntries(SITES.map((x) => [x.id, x]));

  // ---------------------------------------------------------------- buildings
  const BUILD = [
    // Act 1: ship
    { id: 'rig', name: 'Salvage rig', group: 'ship', req: (s) => done(s, 'bay'), cost: { scrap: 12 }, k: 1.14, prod: { scrap: 0.25 }, tag: 'salvage', text: 'A cutter arm on a track. Peels loose plating off the hull.' },
    { id: 'cell', name: 'Fuel cell', group: 'ship', req: (s) => done(s, 'bay'), cost: { scrap: 20 }, k: 1.15, prod: { power: 0.6 }, tag: 'cell', text: 'An emergency cell, coaxed back to life.' },
    { id: 'cap', name: 'Capacitor bank', group: 'ship', req: (s) => done(s, 'spine'), cost: { scrap: 45 }, k: 1.18, cap: { power: 150 }, text: 'Holds charge for the hungry decks ahead.' },
    { id: 'rack', name: 'Cargo rack', group: 'ship', req: (s) => done(s, 'spine'), cost: { scrap: 60 }, k: 1.17, cap: { scrap: 150, alloy: 100, ice: 100, circuits: 40 }, tag: 'rack', text: 'Bolted shelving. More room for everything.' },
    { id: 'cradle', name: 'Drone cradle', group: 'ship', req: (s) => done(s, 'hangar'), cost: { scrap: 90, power: 20 }, k: 1.22, drone: 1, text: 'A charging berth. Room for one more drone.' },
    { id: 'node', name: 'Archive node', group: 'ship', req: (s) => done(s, 'archive'), cost: { scrap: 120, power: 30 }, k: 1.16, prod: { data: 0.06 }, use: { power: 0.2 }, cap: { data: 60 }, tag: 'archive', text: 'Reads the ship\'s old memory, one sector at a time.' },
    { id: 'smelter', name: 'Smelter', group: 'ship', req: (s) => done(s, 'foundry'), cost: { scrap: 220, power: 40 }, k: 1.16, prod: { alloy: 0.3 }, use: { scrap: 0.8, power: 0.6 }, tag: 'smelt', text: 'Melts scrap down into clean alloy.' },
    { id: 'forge', name: 'Arc forge', group: 'ship', req: (s) => has(s, 'arcForge'), cost: { alloy: 600, circuits: 40 }, k: 1.2, prod: { alloy: 1.2 }, use: { scrap: 2.5, power: 2 }, tag: 'smelt', text: 'Mara Quill\'s design. A smelter that does not know when to stop.' },
    { id: 'drill', name: 'Ice drill', group: 'ship', req: (s) => done(s, 'ice'), cost: { scrap: 260, alloy: 30 }, k: 1.16, prod: { ice: 0.3 }, use: { power: 0.4 }, tag: 'ice', text: 'Bores into the frozen water tanks.' },
    { id: 'fab', name: 'Fabricator', group: 'ship', req: (s) => done(s, 'fab'), cost: { scrap: 320, alloy: 120 }, k: 1.17, prod: { circuits: 0.08 }, use: { alloy: 0.3, power: 1 }, tag: 'fab', text: 'Prints circuits from alloy. Very power hungry.' },
    { id: 'hydro', name: 'Hydroponic bay', group: 'ship', req: (s) => done(s, 'life'), cost: { ice: 60, alloy: 80 }, k: 1.25, drone: 2, text: 'Green light and clean air. Two more drone berths.' },
    { id: 'reactor', name: 'Reactor cell', group: 'ship', req: (s) => done(s, 'reactor'), cost: { alloy: 200, circuits: 12 }, k: 1.2, prod: { power: 4 }, tag: 'reactor', text: 'A slice of the main reactor, brought back online.' },
    { id: 'pod', name: 'Cargo pod', group: 'ship', req: (s) => has(s, 'cargo'), cost: { alloy: 800, metal: 60 }, k: 1.1, cap: { scrap: 3000, alloy: 4000, ice: 2500, circuits: 800, power: 2000, data: 500, metal: 600, deut: 400 }, text: 'A pressurised module bolted to the hull.' },
    // Act 2: outposts and modules
    { id: 'cracker', name: 'Ice cracker', group: 'out', req: (s) => done(s, 'drive'), cost: { alloy: 600, circuits: 60 }, k: 1.16, prod: { deut: 0.06 }, use: { ice: 1.5, power: 2 }, tag: 'deut', text: 'Splits ice into fuel. Slow, but it gets you moving.' },
    { id: 'mast', name: 'Sensor mast', group: 'out', req: (s) => done(s, 'sensor'), cost: { alloy: 300, circuits: 40 }, k: 1.15, prod: { survey: 0.08 }, use: { power: 1 }, cap: { survey: 250 }, tag: 'sensor', text: 'Listens to the whole sky at once.' },
    { id: 'tank', name: 'Fuel tank', group: 'out', req: (s) => done(s, 'tanks'), cost: { alloy: 500, metal: 40 }, k: 1.14, cap: { deut: 500, metal: 500, samples: 150, exotics: 15 }, text: 'Cold storage for fuel and rare cargo.' },
    { id: 'skimmer', name: 'Deuterium skimmer', group: 'out', req: (s) => claimedAny(s, 'giant'), cost: { alloy: 400, circuits: 30 }, k: 1.15, prod: { deut: 0.2 }, use: { power: 0.5 }, tag: 'deut', text: 'Dips into a giant\'s atmosphere and comes back full.' },
    { id: 'crawler', name: 'Ore crawler', group: 'out', req: (s) => claimedAny(s, 'belt'), cost: { alloy: 500, deut: 20 }, k: 1.15, prod: { metal: 0.15 }, use: { power: 0.5 }, tag: 'metal', text: 'Walks across asteroids, chewing.' },
    { id: 'tug', name: 'Ice tug', group: 'out', req: (s) => claimedAny(s, 'comet'), cost: { alloy: 300, deut: 10 }, k: 1.15, prod: { ice: 1.5 }, tag: 'ice', text: 'Tows comet chunks home.' },
    { id: 'tide', name: 'Tide station', group: 'out', req: (s) => claimedAny(s, 'ocean'), cost: { metal: 300, alloy: 600 }, k: 1.16, prod: { samples: 0.03 }, use: { power: 1 }, tag: 'samples', text: 'Filters strange life from a dark ocean.' },
    { id: 'trap', name: 'Exotics trap', group: 'out', req: (s) => claimedAny(s, 'red'), cost: { metal: 800, circuits: 300 }, k: 1.18, prod: { exotics: 0.005 }, use: { power: 3 }, tag: 'exotics', text: 'Catches what the red dwarf throws off.' },
    { id: 'press', name: 'Gene press', group: 'out', req: (s) => done(s, 'genelab'), cost: { alloy: 1200, circuits: 200 }, k: 1.16, prod: { medicine: 0.05 }, use: { samples: 0.02, power: 2 }, cap: { medicine: 100 }, tag: 'med', text: 'Turns samples into medicine for waking sleepers.' },
    // Act 3: colony
    { id: 'shelter', name: 'Prefab shelter', group: 'colony', req: (s) => done(s, 'landing'), cost: { alloy: 300 }, k: 1.1, house: 20, text: 'A folded box that unfolds into a home for twenty.' },
    { id: 'home', name: 'Stone house', group: 'colony', req: (s) => has(s, 'masonry'), cost: { timber: 400, stone: 300 }, k: 1.1, house: 60, text: 'Thick walls, real windows.' },
    { id: 'dome', name: 'Hydro dome', group: 'colony', req: (s) => done(s, 'landing'), cost: { alloy: 400, ice: 200 }, k: 1.13, prod: { food: 1.2 }, use: { power: 1 }, tag: 'food', text: 'Ship farming, under a dome.' },
    { id: 'field', name: 'Field', group: 'colony', req: (s) => done(s, 'harvest'), cost: { timber: 200 }, k: 1.12, prod: { food: 3 }, tag: 'food', season: true, text: 'Open sky. Tied to the seasons.' },
    { id: 'sawmill', name: 'Sawmill', group: 'colony', req: (s) => done(s, 'landing'), cost: { alloy: 300 }, k: 1.14, prod: { timber: 0.6 }, use: { power: 0.5 }, tag: 'timber', text: 'Cuts reedwood into planks.' },
    { id: 'quarry', name: 'Quarry', group: 'colony', req: (s) => done(s, 'landing'), cost: { alloy: 400, timber: 100 }, k: 1.14, prod: { stone: 0.4 }, use: { power: 0.8 }, tag: 'stone', text: 'Cuts blocks from the valley wall.' },
    { id: 'clinic', name: 'Clinic', group: 'colony', req: (s) => done(s, 'landing'), cost: { timber: 300, alloy: 300, circuits: 20 }, k: 1.15, prod: { medicine: 0.06 }, cap: { medicine: 200 }, tag: 'med', text: 'Beds, light and a doctor on call.' },
    { id: 'school', name: 'School', group: 'colony', req: (s) => done(s, 'landing'), cost: { timber: 500, stone: 300 }, k: 1.15, prod: { knowledge: 0.1 }, cap: { knowledge: 300 }, tag: 'know', text: 'Everyone teaches. Everyone learns.' },
    { id: 'granary', name: 'Granary and depot', group: 'colony', req: (s) => done(s, 'landing'), cost: { timber: 300, stone: 100 }, k: 1.13, cap: { food: 2000, timber: 800, stone: 800 }, text: 'Storage for the colony.' },
    { id: 'turbine', name: 'Wind turbine', group: 'colony', req: (s) => done(s, 'landing'), cost: { alloy: 500, timber: 100 }, k: 1.12, prod: { power: 4 }, tag: 'cell', text: 'The valley is never still.' },
    { id: 'commons', name: 'Commons', group: 'colony', req: (s) => done(s, 'wave1'), cost: { timber: 800, stone: 800 }, k: 1.3, morale: 0.04, max: 10, text: 'A place to sit, talk and play music.' },
    { id: 'works', name: 'Ore works', group: 'colony', req: (s) => done(s, 'ward'), cost: { stone: 3000, timber: 2000 }, k: 1.15, prod: { alloy: 2.5, metal: 0.2 }, use: { stone: 1, power: 4 }, tag: 'smelt', text: 'Real industry on the ground, smelting the valley\'s ore.' },
    { id: 'library', name: 'Library', group: 'colony', req: (s) => done(s, 'wave1'), cost: { stone: 2000, timber: 2000 }, k: 1.15, prod: { knowledge: 0.3 }, cap: { knowledge: 3000 }, tag: 'know', text: 'Every book the ship carried, and new ones.' },
    { id: 'geo', name: 'Geothermal tap', group: 'colony', req: (s) => has(s, 'geothermal'), cost: { stone: 2000, circuits: 200 }, k: 1.15, prod: { power: 20 }, tag: 'cell', text: 'Heat from deep under the valley.' }
  ];

  // ---------------------------------------------------------------- jobs
  const JOBS = [
    { id: 'salvager', name: 'Salvager', kind: 'drone', req: (s) => done(s, 'hangar'), prod: { scrap: 0.5 }, tag: 'salvage', text: 'Strips wreckage for scrap.' },
    { id: 'lineman', name: 'Lineman', kind: 'drone', req: (s) => done(s, 'hangar'), prod: { power: 0.35 }, tag: 'line', text: 'Patches cables and recovers stray charge.' },
    { id: 'archivist', name: 'Archivist', kind: 'drone', req: (s) => done(s, 'archive'), prod: { data: 0.08 }, tag: 'archive', text: 'Pieces together corrupted logs.' },
    { id: 'cutter', name: 'Cutter', kind: 'drone', req: (s) => done(s, 'ice'), prod: { ice: 0.2 }, tag: 'ice', text: 'Hacks ice by hand from the tanks.' },
    { id: 'engineer', name: 'Engineer', kind: 'drone', req: (s) => done(s, 'fab'), prod: { circuits: 0.04 }, use: { alloy: 0.12 }, tag: 'fab', text: 'Hand-solders circuits from alloy.' },
    { id: 'analyst', name: 'Analyst', kind: 'drone', req: (s) => done(s, 'sensor'), prod: { survey: 0.03 }, tag: 'sensor', text: 'Sorts the sky\'s noise into maps.' },
    { id: 'farmer', name: 'Farmer', kind: 'pop', req: (s) => done(s, 'landing'), prod: { food: 0.3 }, tag: 'food', season: true, text: 'Grows food, by hand and by season.' },
    { id: 'forester', name: 'Forester', kind: 'pop', req: (s) => done(s, 'landing'), prod: { timber: 0.12 }, tag: 'timber', text: 'Fells reedwood and plants more.' },
    { id: 'mason', name: 'Mason', kind: 'pop', req: (s) => done(s, 'landing'), prod: { stone: 0.08 }, tag: 'stone', text: 'Cuts and lays stone.' },
    { id: 'medic', name: 'Medic', kind: 'pop', req: (s) => done(s, 'landing'), prod: { medicine: 0.012 }, tag: 'med', text: 'Keeps people well, and makes remedies.' },
    { id: 'teacher', name: 'Teacher', kind: 'pop', req: (s) => done(s, 'landing'), prod: { knowledge: 0.02 }, tag: 'know', text: 'Turns what we know into what we can do.' },
    { id: 'technician', name: 'Technician', kind: 'pop', req: (s) => done(s, 'landing'), prod: { power: 0.3 }, tag: 'line', text: 'Keeps the grid running.' }
  ];
  const POP_FOOD = 0.08; // food each colonist eats per second

  // ---------------------------------------------------------------- research web
  // needs: every listed tech first. gate: the game state that reveals it. excl: pick one per group, for good.
  // br: branch for grouping. repeat: can be researched again and again, costs grow.
  const pathReq = (p, extra) => (s) => onPath(s, p) && (!extra || extra(s));
  const BRANCHES = { ind: 'Industry', pow: 'Power', crew: 'Crew', sci: 'Science', nav: 'Navigation', life: 'Life', soc: 'Society', path: 'Your path' };
  const EXCL = {
    salvageDoc: 'How to strip the hull', powerDoc: 'How to power the ship', crewDoc: 'What the drones become', sciDoc: 'How to do science',
    navDoc: 'How to cross the Drift', colonyDoc: 'How the colony shares work'
  };
  const TECH = [
    // ship era (data)
    { id: 'sort', br: 'ind', name: 'Sorting protocols', act: 1, req: (s) => done(s, 'archive'), cost: { data: 30 }, mult: { salvage: 0.4 }, text: 'All salvage +40%.' },
    { id: 'indexing', br: 'sci', name: 'Indexing', act: 1, req: (s) => done(s, 'archive'), cost: { data: 35 }, mult: { archive: 0.3 }, text: 'Data +30%.' },
    { id: 'routing', br: 'pow', name: 'Power routing', act: 1, req: (s) => done(s, 'archive'), cost: { data: 45 }, mult: { cell: 0.5, line: 0.5 }, text: 'Fuel cells and linemen +50%.' },
    { id: 'firmware', br: 'crew', name: 'Drone firmware', act: 1, req: (s) => done(s, 'archive'), cost: { data: 60 }, text: 'Drones reboot twice as fast.' },
    { id: 'compress', br: 'ind', name: 'Compression', act: 1, req: (s) => done(s, 'archive'), cost: { data: 80 }, text: 'Cargo racks hold 50% more.' },
    { id: 'precision', br: 'ind', name: 'Precision cutting', act: 1, needs: ['sort'], excl: 'salvageDoc', cost: { data: 90 }, mult: { rig: 0.8 }, text: 'Salvage rigs +80%. Machines do the work.' },
    { id: 'swarm', br: 'ind', name: 'Swarm salvage', act: 1, needs: ['sort'], excl: 'salvageDoc', cost: { data: 90 }, mult: { salvager: 1, salvage: 0.1 }, text: 'Salvager drones +100%. Many hands.' },
    { id: 'lattice2', br: 'pow', name: 'Capacitor lattice', act: 1, needs: ['routing'], cost: { data: 100 }, text: 'Capacitor banks hold twice as much.' },
    { id: 'arc', br: 'ind', name: 'Arc furnaces', act: 1, needs: ['sort'], req: (s) => done(s, 'foundry'), cost: { data: 110 }, mult: { smelt: 0.5 }, text: 'Smelters work 50% faster.' },
    { id: 'deep', br: 'sci', name: 'Deep archive', act: 1, needs: ['indexing'], req: (s) => done(s, 'foundry'), cost: { data: 140 }, mult: { archive: 0.5 }, text: 'Archives +50% data and storage.' },
    { id: 'theory', br: 'sci', name: 'Theory first', act: 1, needs: ['deep'], excl: 'sciDoc', cost: { data: 160 }, text: 'All research costs 20% less.' },
    { id: 'applied', br: 'sci', name: 'Applied research', act: 1, needs: ['deep'], excl: 'sciDoc', cost: { data: 160 }, text: 'Every idea you know adds 1% to all production.' },
    { id: 'saws', br: 'life', name: 'Thermal saws', act: 1, req: (s) => done(s, 'ice'), cost: { data: 180 }, mult: { ice: 0.5 }, text: 'Ice +50%.' },
    { id: 'tandem', br: 'crew', name: 'Tandem cradles', act: 1, needs: ['firmware'], req: (s) => done(s, 'fab'), cost: { data: 240, alloy: 200 }, text: 'Room for 3 more drones.' },
    { id: 'microfab', br: 'ind', name: 'Microfabrication', act: 1, needs: ['arc'], req: (s) => done(s, 'fab'), cost: { data: 260, circuits: 10 }, mult: { fab: 0.5 }, text: 'Circuits +50%.' },
    { id: 'rails', br: 'ind', name: 'Hardpoint rails', act: 1, needs: ['microfab'], cost: { data: 320, circuits: 40 }, text: 'One more module slot on the hull.' },
    { id: 'heat', br: 'pow', name: 'Heat recovery', act: 1, needs: ['routing'], req: (s) => done(s, 'life'), cost: { data: 350, circuits: 20 }, text: 'All power draw 25% lower.' },
    { id: 'hive', br: 'crew', name: 'Hive protocols', act: 1, needs: ['tandem'], excl: 'crewDoc', req: (s) => done(s, 'life'), cost: { data: 380 }, mult: { drone: 0.35 }, text: 'Drones work 35% harder as one mind. Colonists find them unsettling: morale -10%.' },
    { id: 'minds', br: 'crew', name: 'Individual minds', act: 1, needs: ['tandem'], excl: 'crewDoc', req: (s) => done(s, 'life'), cost: { data: 380 }, mult: { drone: 0.1 }, text: 'Drones +10%, away teams bring back 50% more, colonists like them: morale +10%.' },
    { id: 'reactorTheory', br: 'pow', name: 'Reactor theory', act: 1, needs: ['heat'], cost: { data: 350, circuits: 30 }, text: 'Needed to restore the reactor.', key: true },
    { id: 'biometrics', br: 'life', name: 'Sleeper biometrics', act: 1, needs: ['saws'], req: (s) => done(s, 'cryo'), cost: { data: 420 }, mult: { archive: 0.25, ice: 0.25 }, text: 'Data and ice +25%. Ward learns the sleepers by heart.' },
    { id: 'magnet', br: 'ind', name: 'Magnetic salvage', act: 1, needs: ['microfab'], req: (s) => done(s, 'cryo'), cost: { data: 500, alloy: 600 }, mult: { salvage: 0.6, smelt: 0.25 }, text: 'Salvage +60%, smelters +25%.' },
    { id: 'fission', br: 'pow', name: 'Fission stacks', act: 1, needs: ['reactorTheory'], excl: 'powerDoc', req: (s) => done(s, 'reactor'), cost: { data: 550, circuits: 60 }, mult: { reactor: 0.7 }, text: 'Reactor cells +70%. A few big sources.' },
    { id: 'breeder', br: 'pow', name: 'Breeder cells', act: 1, needs: ['reactorTheory'], excl: 'powerDoc', req: (s) => done(s, 'reactor'), cost: { data: 550, circuits: 60 }, mult: { cell: 1.5, line: 0.5 }, text: 'Fuel cells +150%, linemen +50%. Many small sources.' },
    { id: 'starcharts', br: 'nav', name: 'Star charts', act: 1, needs: ['deep'], req: (s) => done(s, 'reactor'), cost: { data: 700, circuits: 100 }, text: 'Needed to restore the bridge.', key: true },
    { id: 'fold', br: 'nav', name: 'Fold mathematics', act: 1, needs: ['starcharts'], req: (s) => done(s, 'bridge'), cost: { data: 1000, circuits: 180 }, text: 'Needed to light the fold drive.', key: true },
    { id: 'refine1', br: 'sci', name: 'Refinement', act: 1, needs: ['deep'], req: (s) => done(s, 'cryo'), repeat: true, grow: 1.7, cost: { data: 600 }, text: 'All production +4% per level.' },
    // stars era (survey data)
    { id: 'cargo', br: 'ind', name: 'Cargo spine', act: 2, req: (s) => done(s, 'sensor'), cost: { survey: 120 }, text: 'Unlocks cargo pods: huge storage for ship resources.' },
    { id: 'foldA', br: 'nav', name: 'Fold calibration', act: 2, req: (s) => done(s, 'sensor'), cost: { survey: 150 }, text: 'Fold range reaches the second ring.', key: true },
    { id: 'deepscan', br: 'sci', name: 'Deep scanning', act: 2, req: (s) => done(s, 'sensor'), cost: { survey: 220 }, mult: { sensor: 0.5 }, text: 'Survey data +50%.' },
    { id: 'bold', br: 'nav', name: 'Bold folds', act: 2, needs: ['foldA'], excl: 'navDoc', cost: { survey: 250 }, text: 'Folds cost half as much and probes fly 30% faster.' },
    { id: 'careful', br: 'nav', name: 'Careful charts', act: 2, needs: ['foldA'], excl: 'navDoc', cost: { survey: 250 }, mult: { sensor: 0.5 }, text: 'Survey data +50% and away teams finish 25% sooner.' },
    { id: 'probeauto', br: 'nav', name: 'Probe autonomy', act: 2, req: (s) => done(s, 'probebay'), cost: { survey: 260 }, text: 'Probes travel twice as fast.' },
    { id: 'kits', br: 'nav', name: 'Field kits', act: 2, req: (s) => done(s, 'probebay'), cost: { survey: 280, alloy: 1500 }, text: 'Away teams bring back 25% more.' },
    { id: 'skimtune', br: 'ind', name: 'Skimmer tuning', act: 2, req: (s) => claimedAny(s, 'giant'), cost: { survey: 300 }, mult: { deut: 0.5 }, text: 'Deuterium +50%.' },
    { id: 'crawltune', br: 'ind', name: 'Crawler tuning', act: 2, req: (s) => claimedAny(s, 'belt'), cost: { survey: 400 }, mult: { metal: 0.5 }, text: 'Rare metals +50%.' },
    { id: 'outauto', br: 'ind', name: 'Outpost automation', act: 2, needs: ['skimtune', 'crawltune'], cost: { survey: 700, circuits: 400 }, mult: { outpost: 0.5 }, text: 'Every outpost +50%.' },
    { id: 'shielding', br: 'pow', name: 'Radiation shielding', act: 2, needs: ['foldA'], cost: { survey: 600, metal: 300 }, text: 'Needed to build the shield ring.', key: true },
    { id: 'hull2', br: 'ind', name: 'Modular hull', act: 2, needs: ['rails'], req: (s) => done(s, 'shield'), cost: { survey: 900, metal: 500 }, text: 'One more module slot on the hull.' },
    { id: 'foldB', br: 'nav', name: 'Fold harmonics', act: 2, needs: ['foldA'], req: (s) => !!s.sites.buoy2, cost: { survey: 800, deut: 300 }, text: 'Fold range reaches the third ring.', key: true },
    { id: 'geneseq', br: 'life', name: 'Gene sequencing', act: 2, req: (s) => s.r.samples > 0 || done(s, 'genelab'), cost: { survey: 700, samples: 60 }, text: 'Needed to build the gene lab.', key: true },
    { id: 'xenobio', br: 'life', name: 'Xenobiology', act: 2, needs: ['geneseq'], cost: { survey: 900, samples: 120 }, mult: { samples: 0.5, med: 0.25 }, text: 'Samples +50%, medicine +25%.' },
    { id: 'exotic', br: 'sci', name: 'Exotic physics', act: 2, needs: ['shielding'], req: (s) => !!s.sites.wreck, cost: { survey: 1200, exotics: 10 }, mult: { exotics: 0.6 }, text: 'Exotics +60%.' },
    { id: 'foldC', br: 'nav', name: 'Long fold', act: 2, needs: ['foldB'], req: (s) => !!s.sites.wreck, cost: { survey: 1500, exotics: 15 }, text: 'Fold range reaches the new world.', key: true },
    { id: 'landerTech', br: 'nav', name: 'Lander design', act: 2, needs: ['foldC'], req: (s) => done(s, 'hangar2'), cost: { survey: 2000, exotics: 30 }, text: 'Needed to build the lander bay.', key: true },
    { id: 'refine2', br: 'sci', name: 'Survey refinement', act: 2, needs: ['deepscan'], repeat: true, grow: 1.7, cost: { survey: 800 }, text: 'All production +4% per level.' },
    // colony era (knowledge)
    { id: 'laws', br: 'soc', name: 'Charter of laws', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 150 }, text: 'Unlocks colony laws, which change how everyone lives and works.' },
    { id: 'rotation', br: 'life', name: 'Crop rotation', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 200 }, mult: { food: 0.4 }, text: 'Food +40%.' },
    { id: 'tools', br: 'ind', name: 'Hand tools', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 250 }, mult: { timber: 0.4, stone: 0.4 }, text: 'Timber and stone +40%.' },
    { id: 'communal', br: 'soc', name: 'Communal stores', act: 3, needs: ['laws'], excl: 'colonyDoc', cost: { knowledge: 350 }, mult: { food: 0.3, med: 0.2 }, text: 'Food +30%, medicine +20%. Everyone eats from one pot.' },
    { id: 'guilds', br: 'soc', name: 'Guild workshops', act: 3, needs: ['laws'], excl: 'colonyDoc', cost: { knowledge: 350 }, mult: { timber: 0.4, stone: 0.4, know: 0.15 }, text: 'Timber and stone +40%, knowledge +15%. Crafts pass down.' },
    { id: 'masonry', br: 'ind', name: 'Masonry', act: 3, needs: ['tools'], cost: { knowledge: 400 }, text: 'Unlocks stone houses for 60.' },
    { id: 'remedies', br: 'life', name: 'Remedies', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 500 }, mult: { med: 0.5 }, text: 'Medicine +50%.' },
    { id: 'schooling', br: 'soc', name: 'Schooling', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 600 }, mult: { know: 0.5 }, text: 'Knowledge +50%.' },
    { id: 'aqueducts', br: 'life', name: 'Aqueducts', act: 3, needs: ['rotation', 'masonry'], cost: { knowledge: 700, stone: 1500 }, mult: { food: 0.3 }, text: 'Food +30%. Water reaches every field.' },
    { id: 'festivals', br: 'soc', name: 'Festivals', act: 3, needs: ['schooling'], req: (s) => done(s, 'memorial'), cost: { knowledge: 800 }, text: 'Morale +10%.' },
    { id: 'civil', br: 'ind', name: 'Civil engineering', act: 3, needs: ['masonry'], cost: { knowledge: 900 }, text: 'Every home holds 30% more people.' },
    { id: 'vaccines', br: 'life', name: 'Vaccines', act: 3, needs: ['remedies'], cost: { knowledge: 1000, samples: 200 }, mult: { med: 0.5 }, text: 'Medicine +50%, morale +5%.' },
    { id: 'geothermal', br: 'pow', name: 'Geothermal', act: 3, needs: ['tools'], req: (s) => done(s, 'harvest'), cost: { knowledge: 1200 }, text: 'Unlocks geothermal taps.' },
    { id: 'press2', br: 'soc', name: 'Printing press', act: 3, needs: ['schooling'], cost: { knowledge: 1400 }, mult: { know: 0.5 }, text: 'Knowledge +50%.' },
    { id: 'docks', br: 'ind', name: 'Orbital docks', act: 3, needs: ['hull2'], req: (s) => done(s, 'landing'), cost: { knowledge: 1500, metal: 2000 }, text: 'One more module slot on the hull.' },
    { id: 'lift', br: 'ind', name: 'Orbital lift', act: 3, needs: ['docks'], req: (s) => done(s, 'child'), cost: { knowledge: 2500, circuits: 1000 }, mult: { salvage: 1, smelt: 1, fab: 1 }, text: 'The ship\'s machines work twice as hard.' },
    { id: 'arkDesign', br: 'nav', name: 'Seed ark design', act: 3, needs: ['press2'], req: (s) => done(s, 'ward'), cost: { knowledge: 5000 }, text: 'Needed to build the ark foundry.', key: true },
    { id: 'refine3', br: 'sci', name: 'Colony refinement', act: 3, needs: ['schooling'], repeat: true, grow: 1.6, cost: { knowledge: 1000 }, text: 'All production +4% per level.' },
    // path upgrades
    { id: 'overclock', br: 'path', name: 'Overclocking', act: 1, path: 'forge', req: pathReq('forge', (s) => done(s, 'foundry')), cost: { data: 120, alloy: 80 }, mult: { salvage: 0.3, smelt: 0.3, ice: 0.3, fab: 0.3 }, text: 'Machines +30%, power draw +20%.' },
    { id: 'arcForge', br: 'path', name: 'Arc forge', act: 1, path: 'forge', req: pathReq('forge', (s) => done(s, 'fab')), cost: { data: 300, circuits: 40 }, text: 'Unlocks the arc forge: alloy in bulk.' },
    { id: 'quillRig', br: 'path', name: 'Quill\'s rig', act: 1, path: 'forge', req: pathReq('forge', (s) => done(s, 'cryo')), cost: { data: 450, circuits: 80 }, text: 'One more module slot on the hull.' },
    { id: 'latticeF', br: 'path', name: 'Fusion lattice', act: 2, path: 'forge', req: pathReq('forge', (s) => done(s, 'reactor')), cost: { data: 600, circuits: 120 }, mult: { reactor: 1 }, text: 'Reactor cells +100%.' },
    { id: 'swarmF', br: 'path', name: 'Skimmer swarms', act: 2, path: 'forge', req: pathReq('forge', (s) => claimedAny(s, 'giant')), cost: { survey: 400 }, mult: { deut: 1, metal: 0.5 }, text: 'Deuterium +100%, rare metals +50%.' },
    { id: 'mechfarm', br: 'path', name: 'Machine farming', act: 3, path: 'forge', req: pathReq('forge', (s) => done(s, 'landing')), cost: { knowledge: 400 }, mult: { food: 0.5, timber: 0.3, stone: 0.3 }, text: 'Food +50%, timber and stone +30%.' },
    { id: 'insight', br: 'path', name: 'Insight engine', act: 1, path: 'survey', req: pathReq('survey', (s) => done(s, 'archive')), cost: { data: 70 }, mult: { archive: 1 }, text: 'Archive nodes and archivists +100%.' },
    { id: 'bellNotes', br: 'path', name: 'Bell\'s notebooks', act: 1, path: 'survey', req: pathReq('survey', (s) => done(s, 'fab')), cost: { data: 250 }, text: 'Switch any either-or research choice for free.' },
    { id: 'predict', br: 'path', name: 'Predictive folds', act: 2, path: 'survey', req: pathReq('survey', (s) => done(s, 'drive')), cost: { data: 800 }, text: 'Folds cost half as much.' },
    { id: 'baseline', br: 'path', name: 'Long-baseline sensors', act: 2, path: 'survey', req: pathReq('survey', (s) => done(s, 'sensor')), cost: { survey: 150 }, mult: { sensor: 1 }, text: 'Survey data +100%.' },
    { id: 'fastprobe', br: 'path', name: 'Fast probes', act: 2, path: 'survey', req: pathReq('survey', (s) => done(s, 'probebay')), cost: { survey: 200 }, text: 'Probes and away teams take half the time.' },
    { id: 'fieldlab', br: 'path', name: 'Field labs', act: 3, path: 'survey', req: pathReq('survey', (s) => done(s, 'landing')), cost: { knowledge: 300 }, mult: { know: 1, med: 0.3 }, text: 'Knowledge +100%, medicine +30%.' },
    { id: 'choir', br: 'path', name: 'Drone choir', act: 1, path: 'kin', req: pathReq('kin', (s) => done(s, 'archive')), cost: { data: 90 }, text: 'Each job gets 2% better per drone in it, up to +40%.' },
    { id: 'berths', br: 'path', name: 'Spare berths', act: 1, path: 'kin', req: pathReq('kin', (s) => done(s, 'life')), cost: { data: 300, ice: 200 }, text: 'Room for 6 more drones.' },
    { id: 'mossFiles', br: 'path', name: 'Moss\'s files', act: 1, path: 'kin', req: pathReq('kin', (s) => done(s, 'cryo')), cost: { data: 400 }, text: 'Every 10 drones add 2% to all production.' },
    { id: 'steady', br: 'path', name: 'Steady hands', act: 2, path: 'kin', req: pathReq('kin', (s) => done(s, 'drive')), cost: { data: 700 }, text: 'Away teams take half the time and bring back 50% more.' },
    { id: 'bedside', br: 'path', name: 'Bedside manner', act: 3, path: 'kin', req: pathReq('kin', (s) => done(s, 'genelab') || done(s, 'landing')), cost: { survey: 500 }, text: 'Waking a wave costs 40% less medicine.' },
    { id: 'kinship', br: 'path', name: 'Kinship', act: 3, path: 'kin', req: pathReq('kin', (s) => done(s, 'wave1')), cost: { knowledge: 400 }, text: 'Morale +20%.' }
  ];

  // ---------------------------------------------------------------- projects (decks, modules, milestones)
  const after = (id) => (s) => done(s, id);
  const PROJ = [
    // Act 1: twelve decks
    { id: 'bay', act: 1, deck: true, name: 'Maintenance bay', cost: { scrap: 10 }, unlocks: 'Salvage rigs and fuel cells',
      story: 'Emergency lights stutter on. You are maintenance unit M-0, and you are alone. The bay\'s tool racks hum awake.' },
    { id: 'spine', act: 1, deck: true, name: 'Power spine', req: after('bay'), cost: { scrap: 80, power: 25 }, unlocks: 'Capacitor banks and cargo racks',
      story: 'Current runs the length of the ship for the first time in years. Somewhere aft, a single green light answers.' },
    { id: 'hangar', act: 1, deck: true, name: 'Drone hangar', req: after('spine'), cost: { scrap: 220, power: 60 }, bonus: { drone: 2 }, unlocks: 'Drone cradles, 2 drone berths, jobs',
      story: 'Rows of dormant drones hang in their cradles. As power reaches them, the first one twitches.' },
    { id: 'archive', act: 1, deck: true, name: 'Archive core', req: after('hangar'), cost: { scrap: 450, power: 120 }, unlocks: 'Archive nodes, archivists, research, your path',
      story: 'A voice crackles out of the walls. "Unit... M... nought. I am Ward. I was... more than this." Then the first of Captain Varga\'s logs: "Jump nine. Something is wrong with the fold."', log: 'varga1' },
    { id: 'foundry', act: 1, deck: true, name: 'Foundry', req: after('archive'), cost: { scrap: 700, data: 50 }, bonus: { cap: { alloy: 200 } }, unlocks: 'Smelters and alloy',
      story: 'The foundry was built to make a colony from nothing. Today it makes bolts. That is a start.', log: 'varga2' },
    { id: 'ice', act: 1, deck: true, name: 'Ice hold', req: after('foundry'), cost: { scrap: 1100, alloy: 120, power: 180 }, bonus: { cap: { ice: 400 } }, unlocks: 'Ice drills and cutters',
      story: 'Ten thousand tonnes of water, frozen solid. Enough to drink, to breathe, to grow things.' },
    { id: 'fab', act: 1, deck: true, name: 'Fabrication lab', req: after('ice'), cost: { alloy: 350, data: 180, power: 250 }, bonus: { cap: { circuits: 100 } }, unlocks: 'Fabricators, engineers, circuits',
      story: 'Precise little arms unfold from the walls. They remember how to build things finer than you can.', log: 'varga3' },
    { id: 'life', act: 1, deck: true, name: 'Life support', req: after('fab'), cost: { ice: 350, alloy: 450, circuits: 25 }, bonus: { cap: { alloy: 300 } }, unlocks: 'Hydroponic bays',
      story: 'Air begins to move. Ward reports in: 4,096 pods, and every one still holds a living sleeper. "I never let the vault go warm," it says. "Not once."' },
    { id: 'cryo', act: 1, deck: true, name: 'Cryo vault', req: after('life'), cost: { ice: 600, alloy: 700, circuits: 80 }, bonus: { cap: { data: 300, ice: 500 }, prod: { data: 0.3 } }, unlocks: 'Sleeper telemetry, more storage',
      story: 'You walk the rows. Frost on the glass, faces underneath. Farmers, doctors, children. At the end of the vault, an empty pod with the captain\'s name on it.', log: 'varga4' },
    { id: 'reactor', act: 1, deck: true, name: 'Reactor', req: (s) => done(s, 'cryo') && (has(s, 'reactorTheory') || 'Research Reactor theory first'), cost: { alloy: 1300, circuits: 160, ice: 400 }, bonus: { cap: { power: 1000, alloy: 1000, circuits: 200 } }, unlocks: 'Reactor cells, big storage',
      story: 'The core lights blue. The whole ship shudders, then settles, warm for the first time since the accident.' },
    { id: 'bridge', act: 1, deck: true, name: 'Bridge', req: (s) => done(s, 'reactor') && (has(s, 'starcharts') || 'Research Star charts first'), cost: { circuits: 300, data: 900, power: 700 }, unlocks: 'Command of the ship',
      story: 'The bridge screens flicker on, showing stars that match no chart. You are very far from anywhere.' },
    { id: 'drive', act: 1, deck: true, name: 'Fold drive', req: (s) => done(s, 'bridge') && (has(s, 'fold') || 'Research Fold mathematics first'), cost: { alloy: 2500, circuits: 500, power: 2000, ice: 1000 }, bonus: { cap: { deut: 200 } }, unlocks: 'The star map, probes and away teams',
      story: 'The drive folds space around the ship like paper. The Long Quiet can move again. Ward: "I can take us anywhere. I just don\'t know where anywhere is."' },
    // Act 2: modules and the world survey
    { id: 'sensor', act: 2, name: 'Sensor array', req: after('drive'), cost: { alloy: 1500, circuits: 200, power: 800 }, unlocks: 'Sensor masts, analysts, survey research',
      story: 'The array unfolds like a flower. Ward names the region the Drift: two dozen stars, none of them on any chart.' },
    { id: 'tanks', act: 2, name: 'Fuel tanks', req: after('drive'), cost: { alloy: 1200, ice: 800 }, bonus: { cap: { deut: 600, metal: 300 } }, unlocks: 'Fuel tanks for deuterium and rare cargo',
      story: 'Old tanks, scrubbed and sealed. The ship will need fuel to go far.' },
    { id: 'probebay', act: 2, name: 'Probe bay', req: after('sensor'), cost: { alloy: 2000, circuits: 300 }, unlocks: 'Probes to scout systems',
      story: 'The first probe slides out on a spark of cold gas. It will see what you cannot.' },
    { id: 'shield', act: 2, name: 'Shield ring', req: (s) => has(s, 'shielding') || 'Research Radiation shielding first', cost: { metal: 1500, circuits: 800, power: 3000 }, unlocks: 'Safe passage through radiation belts',
      story: 'A ring of field coils wraps the hull. The ship hums at a pitch you can feel.' },
    { id: 'genelab', act: 2, name: 'Gene lab', req: (s) => has(s, 'geneseq') || 'Research Gene sequencing first', cost: { alloy: 4000, circuits: 1000, samples: 80 }, unlocks: 'Gene presses: medicine for waking sleepers',
      story: 'Under the microscope, the samples from the Drift are strange but gentle. Medicine can be made from them.' },
    { id: 'hangar2', act: 2, name: 'Shuttle hangar', req: (s) => has(s, 'foldC') || 'Research Long fold first', cost: { metal: 3000, alloy: 6000, circuits: 1500 }, unlocks: 'Lander research',
      story: 'The big doors grind open for the first time since launch. The shuttles inside were never used.' },
    { id: 'surveyAir', act: 2, name: 'Survey: air', req: (s) => (s.star.loc === 'home') || 'Fold to the new world first', cost: { survey: 800 }, story: 'Nitrogen, oxygen, a little too much carbon dioxide. Breathable with filters.' },
    { id: 'surveyWater', act: 2, name: 'Survey: water', req: (s) => (s.star.loc === 'home') || 'Fold to the new world first', cost: { survey: 800, ice: 3000 }, story: 'Oceans, rivers, rain. Fresh water nearly everywhere.' },
    { id: 'surveySoil', act: 2, name: 'Survey: soil', req: (s) => (s.star.loc === 'home') || 'Fold to the new world first', cost: { survey: 1000, samples: 200 }, story: 'Thin, but alive. Earth crops will grow with help.' },
    { id: 'surveySeasons', act: 2, name: 'Survey: seasons', req: (s) => (s.star.loc === 'home') || 'Fold to the new world first', cost: { survey: 1200 }, story: 'A tilted axis. Real seasons, and a hard winter.' },
    { id: 'surveyLife', act: 2, name: 'Survey: life', req: (s) => (s.star.loc === 'home') || 'Fold to the new world first', cost: { survey: 1500, samples: 400 }, story: 'Low mats of something plant-like cover the valleys, turning slowly to follow the light. Nothing dangerous. Something to share the world with.', name_world: true },
    { id: 'lander', act: 2, name: 'Lander bay', req: (s) => (done(s, 'hangar2') && has(s, 'landerTech') && ['surveyAir', 'surveyWater', 'surveySoil', 'surveySeasons', 'surveyLife'].every((x) => done(s, x))) || 'Needs the shuttle hangar, Lander design and all five surveys', cost: { metal: 6000, circuits: 2500, exotics: 50, deut: 1500 }, unlocks: 'The landing',
      story: 'Ward, quietly: "M-0. Who should wake first?"' },
    // Act 3: the colony
    { id: 'landing', act: 3, name: 'First landing', req: (s) => (done(s, 'lander') && !!s.worldName) || 'Build the lander bay first', cost: { deut: 1500, power: 5000, alloy: 5000 }, unlocks: 'The colony map, shelters, domes and more',
      story: 'M-0 rides the first shuttle down and touches soil. Ward reads out the numbers: air breathable with filters, gravity a little lighter than home, days 27 hours long.' },
    { id: 'wave1', act: 3, name: 'Wake the first hundred', req: (s) => done(s, 'landing') && (freeHousing(s) >= 100 || 'Needs homes for 100'), cost: { medicine: 100, food: 600, power: 3000 }, unlocks: 'Colonists and their jobs',
      story: 'The first person you wake is Tova Lind, a farmer who packed seeds from her grandmother\'s garden. She looks at the sky for a long time. Then Dr. Samir Haddad, who brought a violin, and ninety-eight more.', log: 'tova' },
    { id: 'memorial', act: 3, name: 'The memorial', req: after('wave1'), cost: { stone: 600, timber: 600 }, bonus: { morale: 0.1 }, unlocks: 'Morale +10%',
      story: 'The colonists learn what happened: the misfold, the long drift, Varga\'s choice. They raise a stone for the crew, with twelve names on it.' },
    { id: 'harvest', act: 3, name: 'First harvest', req: after('wave1'), cost: { food: 3000 }, unlocks: 'Open fields',
      story: 'Tova\'s grandmother\'s beans, grown under a new sun. Samir plays at the harvest supper. People cry and do not say why.' },
    { id: 'winter', act: 3, name: 'First winter', auto: true, req: () => 'Get through one winter on the surface', cost: {}, story: 'The first winter was long and hard, and everyone came through it. The spring thaw feels like a promise.' },
    { id: 'child', act: 3, name: 'First child', req: (s) => (done(s, 'winter') && s.pop >= 400 && morale(s) >= 1) || 'Needs 400 colonists, good morale and a winter behind you', cost: { medicine: 500, food: 5000 }, unlocks: 'The orbital lift',
      story: 'The first baby born on the new world arrives just before dawn. Her parents name her Varga.' },
    { id: 'ward', act: 3, name: 'Ward moves down', req: after('child'), cost: { knowledge: 3000, circuits: 3000, power: 20000 }, unlocks: 'The seed ark design',
      story: 'Ward leaves the ship and settles into the colony\'s network. M-0 stands at the edge of the fields at night, looking up at the Long Quiet in orbit. The long quiet is over.' },
    { id: 'charter', act: 3, name: 'Town charter', req: (s) => s.pop >= 1000 || 'Needs 1,000 colonists', cost: { knowledge: 4000, stone: 8000, timber: 8000 }, bonus: { morale: 0.05, mult: { food: 0.2, timber: 0.2, stone: 0.2, know: 0.2 } }, unlocks: 'All colony work +20%',
      story: 'The landing camp becomes a town, with a name everyone argued about for a month.' },
    { id: 'arkfoundry', act: 3, name: 'Ark foundry', req: (s) => (done(s, 'ward') && has(s, 'arkDesign')) || 'Needs Ward to move down and the Seed ark design', cost: { alloy: 20000, metal: 10000, circuits: 8000, deut: 6000, knowledge: 8000 }, unlocks: 'Launch a seed ark (prestige)',
      story: 'In orbit, beside the Long Quiet, a new hull takes shape. Smaller, faster, and built to find others.' },
    { id: 'city', act: 3, name: 'The first city', req: (s) => (done(s, 'charter') && s.pop >= SLEEPERS) || 'Wake all 4,096 sleepers', cost: { stone: 40000, timber: 40000, knowledge: 20000 }, bonus: { morale: 0.1, mult: { food: 0.3, timber: 0.3, stone: 0.3, know: 0.3, med: 0.3 } }, unlocks: 'All colony work +30%',
      story: 'Every pod is empty now. The vault is silent, and the city is loud.' },
    { id: 'beacon', act: 3, name: 'The Beacon Project', req: (s) => done(s, 'arkfoundry') || 'Needs the ark foundry', cost: { exotics: 300, circuits: 15000, knowledge: 20000, power: 60000 }, unlocks: '+50 legacy for this run',
      story: 'The beacon fires once, a pulse that will take years to cross the Drift. Three weeks later, very faint, something answers.' }
  ];
  const P = Object.fromEntries(PROJ.map((x) => [x.id, x]));
  const B = Object.fromEntries(BUILD.map((x) => [x.id, x]));
  const J = Object.fromEntries(JOBS.map((x) => [x.id, x]));
  const T = Object.fromEntries(TECH.map((x) => [x.id, x]));
  const DECKS = PROJ.filter((p) => p.deck);

  // ---------------------------------------------------------------- story logs (kept across runs)
  const LOGS = {
    biscuit: { who: 'Pet carrier label', title: 'Biscuit', text: 'BISCUIT. Ship\'s cat, unofficial. Please do not wake unless there is somewhere to sit in the sun. Feed twice a day. She will tell you if you forget. Love, Bay 3.' },
    probe0: { who: 'Survey probe LQ-1', title: 'Sixty years out', text: 'Launched before jump nine to look ahead. Kept looking. Ring one: rock. Ring two: ice and a storm giant. Ring three: something green. Transmitting. Transmitting. Transmitting. No acknowledgement. Transmitting.' },
    council: { who: 'Minutes of the first council', title: 'Item one', text: 'Item one: what to call ourselves. Proposed: the Sleepers. Rejected, we are awake. Proposed: the Quiet. Accepted, with laughter. Item two: who fixes the east pump. Item three: the tree.' },
    m7: { who: 'Maintenance drone M-7', title: 'Forty years of hull', text: 'Unit M-7. Hull walk, cycle 14,600. Crack at frame 211 sealed. Crack at frame 212 sealed. No reply from the bay. No reply from the bridge. Continuing. Someone will want the hull whole when they wake.' },
    whale: { who: 'Ward', title: 'The singer', text: 'It passed within forty thousand kilometres. Its skin bends starlight like water bends a stick. Every instrument we have heard the same slow pattern, rising and falling. I have stopped calling it noise.' },
    orchard: { who: 'A colony child', title: 'Our tree', text: 'We found the seeds in a pocket of a coat in the cargo. The label said plant me where the sun goes down. So we did. Now it is taller than Pell and it has apples, or something like apples. They taste like the ship smelled, before.' },
    varga1: { who: 'Captain Ines Varga', title: 'Jump nine', text: 'The drive is singing a note I have never heard. Quill says it is fine. Bell says it is not. I am going to trust the navigator and abort. If you are hearing this, I was too late.' },
    varga2: { who: 'Captain Ines Varga', title: 'The first night', text: 'Hull breaches on four decks. Reactor scrammed. We have lost Tomas, Ayo and the twins. The sleepers are fine. I keep saying that to myself. The sleepers are fine.' },
    varga3: { who: 'Captain Ines Varga', title: 'The arithmetic', text: 'Ward has done the numbers twice. There is enough power for the vault or for the crew. Not both. Not for long enough to matter.' },
    varga4: { who: 'Captain Ines Varga', title: 'Last log', text: 'I have moved the crew pods\' power to the vault. The others agreed. Ward argued with me for an hour, which I will take as a compliment. Look after them. Get them somewhere green.' },
    abara1: { who: 'Captain Theo Abara, the Lantern', title: 'Buoy one', text: 'Day 4,112. We have left the charts behind. The crew are in good spirits. We are dropping these buoys so anyone who follows can find the way. Hello, whoever you are.' },
    abara2: { who: 'Captain Theo Abara, the Lantern', title: 'Buoy two', text: 'Day 9,870. Ember says the radiation shielding is failing. We have lost the forward labs. I have stopped telling the crew how far we have left to go.' },
    abara3: { who: 'Captain Theo Abara, the Lantern', title: 'Buoy three', text: 'We found it. A green world, an orange sun. The storm came the day we tried to land. I am sorry. I am so sorry. Ember, keep the seeds safe.' },
    ember: { who: 'Ember, the Lantern\'s mind', title: 'Ember', text: 'Hello, Ward. Hello, little drone. I kept them as long as I could. The seeds are still cold. The survey is still true. Take them both. I would like to rest now.' },
    tova: { who: 'Tova Lind, pod 1,117', title: 'Waking', text: 'They told me we were nearly there when I went under. I suppose we were, in a way. Show me the soil.' },
    // path logs
    forge1: { who: 'Chief engineer Mara Quill', title: 'Quill: the note', text: 'I heard the drive change pitch. I told the captain it was nothing because I wanted it to be nothing. If anyone finds this, the coupling on drive ring three is mine to answer for.' },
    forge2: { who: 'Chief engineer Mara Quill', title: 'Quill: the forge', text: 'Plans for a better smelter, sketched on the back of a maintenance log. If I cannot fix what I broke, maybe whoever comes next can build something better.' },
    forge3: { who: 'Chief engineer Mara Quill', title: 'Quill: gift', text: 'Ward, if the ship ever lands, give the colony my tools. Tell them to break things carefully.' },
    survey1: { who: 'Navigator Idris Bell', title: 'Bell: the warning', text: 'The fold geometry is drifting. I have told the captain three times. She listens. The drive does not.' },
    survey2: { who: 'Navigator Idris Bell', title: 'Bell: star notes', text: 'Wherever we have ended up, the stars here are young and crowded. There will be worlds. There are always worlds.' },
    survey3: { who: 'Navigator Idris Bell', title: 'Bell: for the colony', text: 'Teach the children to read the sky. It is the only map that never lies.' },
    kin1: { who: 'Dr. Lena Moss', title: 'Moss: the files', text: 'I keep a file on every sleeper. Not the medical record. The other things. Who snores. Who packed a violin. Somebody should know them as people.' },
    kin2: { who: 'Dr. Lena Moss', title: 'Moss: the drones', text: 'The maintenance drones follow me on rounds. I talk to them. I think they listen. Be good to them, Ward.' },
    kin3: { who: 'Dr. Lena Moss', title: 'Moss: waking', text: 'When they wake, wake them gently. Warm hands, a familiar voice, and tell them the truth.' }
  };
  // which path log arrives on which event
  const PATH_LOGS = {
    archive: { forge: 'forge1', survey: 'survey1', kin: 'kin1' },
    reactor: { forge: 'forge2', survey: 'survey2', kin: 'kin2' },
    landing: { forge: 'forge3', survey: 'survey3', kin: 'kin3' }
  };

  // ---------------------------------------------------------------- legacy (prestige) perks
  const PERKS = [
    { id: 'headstart', name: 'Head start', cost: 10, text: 'Start each run with the maintenance bay and power spine restored, three salvage rigs, three fuel cells and a full scrap store.' },
    { id: 'cutter', name: 'Keen cutter', cost: 5, max: 5, text: 'Salvage taps give +100% per level.' },
    { id: 'oldfirm', name: 'Old firmware', cost: 15, text: 'Drones reboot twice as fast from the start.' },
    { id: 'memory', name: 'Deep memory', cost: 25, text: 'Start with Sorting protocols, Power routing and Compression known.' },
    { id: 'longwatch', name: 'Long watch', cost: 20, text: 'The ship catches up 48 hours of time away instead of 24.' },
    { id: 'charted', name: 'Charted drift', cost: 40, text: 'Every system in the first ring starts scouted.' },
    { id: 'seedstock', name: 'Seed stock', cost: 30, text: 'Colony food +25%.' },
    { id: 'twin', name: 'Twin paths', cost: 60, text: 'Walk two paths at once in every run.' },
    { id: 'wider', name: 'Wider choice', cost: 20, text: 'Choose your ark condition from four instead of three.' },
    { id: 'hardpoint', name: 'Spare hardpoint', cost: 35, text: 'One extra hull module slot in every run.' },
    { id: 'archive2', name: 'Ward remembers', cost: 45, text: 'Start every run with 3 levels of Refinement.' },
    { id: 'bigbay', name: 'Bigger cradles', cost: 20, text: '+2 drone berths in every run.' },
    { id: 'ears', name: 'Keen ears', cost: 15, text: 'Signals come 30% more often and wait twice as long.' },
    { id: 'rethink', name: 'Second thoughts', cost: 30, text: 'Switching a research direction costs the normal price, not double.' },
    { id: 'wakers', name: 'Practiced wakers', cost: 35, text: 'Waking each wave of sleepers costs 20% less.' },
    { id: 'pick2', name: 'Two conditions', cost: 60, text: 'Each run starts with two ark conditions instead of one.' },
    { id: 'tools', name: 'Ancestral tools', cost: 25, max: 10, grow: 1.5, text: 'All production +5% per level. Each level costs more.' }
  ];
  const perkCost = (s, p) => Math.ceil(p.cost * Math.pow(p.grow || 1, s.legacy.perks[p.id] || 0));

  // the Chorus: a second, slower layer. Once three worlds are founded they can sing to each other.
  // Singing gives up legacy, upgrades and the worlds' bonus for echoes, which buy much larger changes.
  const CHORUS_AT = 3;
  const CHORUS = [
    { id: 'harmony', name: 'Harmony', cost: 2, max: 6, grow: 1.8, text: 'All production x1.5 per level, on top of everything else.' },
    { id: 'resonance', name: 'Resonance', cost: 1, max: 10, grow: 1.4, text: 'Every seed ark earns 25% more legacy per level.' },
    { id: 'foreman', name: 'Foreman protocol', cost: 2, text: 'Ward builds for you: every 10 seconds, the cheapest machine that makes something.' },
    { id: 'scholar', name: 'Scholar protocol', cost: 2, text: 'Ward researches for you: every 20 seconds, the cheapest open idea (never an either-or choice).' },
    { id: 'veterans', name: 'Veteran crew', cost: 3, text: 'Every run starts with the first four decks restored and six drones awake.' },
    { id: 'chorusWorlds', name: 'Louder worlds', cost: 3, text: 'Each world founded adds 20% instead of 10%.' },
    { id: 'echoPerks', name: 'Old habits', cost: 4, text: 'After each song, keep Head start, Deep memory and Old firmware without buying them again.' }
  ];
  const CH = Object.fromEntries(CHORUS.map((x) => [x.id, x]));
  const chorusLv = (s, id) => (s.legacy.chorus && s.legacy.chorus[id]) || 0;
  const chorusCost = (s, c) => Math.ceil(c.cost * Math.pow(c.grow || 1, chorusLv(s, c.id)));
  const everWorlds = (s) => (s.legacy.allWorlds || []).concat(s.legacy.worlds || []);
  const canSing = (s) => (s.legacy.worlds || []).length >= CHORUS_AT;
  const echoesEarned = (s) => Math.floor(Math.pow((s.legacy.earned || 0) / 50, 0.75));
  function sing(s, now) {
    if (!canSing(s)) return null;
    const lg = s.legacy, e = echoesEarned(s);
    const keep = chorusLv(s, 'echoPerks') ? { headstart: 1, memory: 1, oldfirm: 1 } : {};
    const nl = { points: 0, earned: 0, pastEarned: (lg.pastEarned || 0) + (lg.earned || 0), perks: keep, runs: lg.runs, worlds: [], allWorlds: everWorlds(s), deeds: lg.deeds, chals: lg.chals, stories: lg.stories, best: lg.best,
      echoes: (lg.echoes || 0) + e, echoesEarned: (lg.echoesEarned || 0) + e, chorus: lg.chorus || {}, songs: (lg.songs || 0) + 1 };
    const n = newGame(now, nl, s.codex);
    addLog(n, 'The worlds sing to each other across the dark, and the song reaches back to a new derelict. Everything else is quiet again.');
    return { state: n, echoes: e };
  }
  function buyChorus(s, id) {
    const c = CH[id]; if (!c) return false;
    const lv = chorusLv(s, id), cc = chorusCost(s, c);
    if (lv >= (c.max || 1) || (s.legacy.echoes || 0) < cc) return false;
    s.legacy.echoes -= cc; s.legacy.chorus = s.legacy.chorus || {}; s.legacy.chorus[id] = lv + 1;
    return true;
  }
  // the protocols Ward runs for you once bought; the page calls this, so it never runs during catch-up
  function autoStep(s) {
    const done1 = [];
    if (chorusLv(s, 'foreman') && !(s.autoOff && s.autoOff.build) && s.played - (s.autoB || 0) >= 10) {
      s.autoB = s.played;
      const list = BUILD.filter((b) => b.prod && unlockedBuild(s, b) && !(b.max && (s.b[b.id] || 0) >= b.max)).map((b) => ({ b, c: buildCost(s, b) })).filter((x) => canAfford(s, x.c));
      list.sort((x, y) => Object.values(x.c).reduce((a, v) => a + v, 0) - Object.values(y.c).reduce((a, v) => a + v, 0));
      if (list.length && build(s, list[0].b.id)) done1.push(list[0].b.name);
    }
    if (chorusLv(s, 'scholar') && !(s.autoOff && s.autoOff.research) && s.played - (s.autoR || 0) >= 20) {
      s.autoR = s.played;
      const list = TECH.filter((t) => !t.excl && !s.tech[t.id] && unlockedTech(s, t) && (!t.path || onPath(s, t.path))).map((t) => ({ t, c: techCost(s, t) })).filter((x) => canAfford(s, x.c));
      list.sort((x, y) => Object.values(x.c).reduce((a, v) => a + v, 0) - Object.values(y.c).reduce((a, v) => a + v, 0));
      if (list.length && research(s, list[0].t.id)) done1.push(list[0].t.name);
    }
    return done1;
  }

  // optional challenges: harder runs that pay more legacy
  const CHALLENGES = [
    { id: 'skeleton', name: 'Skeleton crew', bonus: 0.6, text: 'Never more than 20 drones. Legacy +60%.', reward: 'Drones work 25% better in every run.' },
    { id: 'dim', name: 'Dim reactor', bonus: 0.4, text: 'All power output -35%. Legacy +40%.', reward: 'Power output +20% in every run.' },
    { id: 'bare', name: 'Bare hull', bonus: 0.4, text: 'No hull modules this run. Legacy +40%.', reward: 'One extra module slot in every run.' },
    { id: 'lost', name: 'Lost archive', bonus: 0.5, text: 'Research costs double. Legacy +50%.', reward: 'Research costs 15% less in every run.' }
  ];
  const CHAL = Object.fromEntries(CHALLENGES.map((x) => [x.id, x]));
  const inChal = (s, id) => s.challenge === id;
  const beat = (s, id) => !!(s.legacy.chals && s.legacy.chals[id]);
  function chooseChallenge(s, id) {
    if (s.challenge || s.chalDone || !s.legacy.runs) return false;
    if (id && !CHAL[id]) return false;
    s.chalDone = 1;
    if (id) { s.challenge = id; s.mods = id === 'bare' ? [] : s.mods; addLog(s, 'Challenge taken: ' + CHAL[id].name + '. ' + CHAL[id].text); }
    return true;
  }

  // ---------------------------------------------------------------- hull modules (loadout)
  // Slots are few, modules are many: what you install shapes the run.
  const MODULES = [
    { id: 'overrig', name: 'Overclock rig', req: (s) => done(s, 'foundry'), cost: { alloy: 150, circuits: 0 }, mult: { salvage: 0.5 }, text: 'Salvage +50%, power draw +10%.' },
    { id: 'recycler', name: 'Recycler', req: (s) => done(s, 'foundry'), cost: { alloy: 200 }, mult: { smelt: 0.35 }, text: 'Smelters +35%.' },
    { id: 'cryobat', name: 'Cryo battery', req: (s) => done(s, 'ice'), cost: { alloy: 250, ice: 200 }, text: 'Power storage doubled, fuel cells +25%.' },
    { id: 'dronefab', name: 'Drone foundry', req: (s) => done(s, 'hangar') && done(s, 'foundry'), cost: { alloy: 300 }, text: 'Drones reboot three times as fast, +2 berths.' },
    { id: 'siphon', name: 'Data siphon', req: (s) => done(s, 'archive') && done(s, 'foundry'), cost: { alloy: 250 }, mult: { archive: 0.5, sensor: 0.25 }, text: 'Data +50%, survey data +25%.' },
    { id: 'icerefine', name: 'Ice refinery', req: (s) => done(s, 'ice'), cost: { alloy: 300 }, mult: { ice: 0.6 }, text: 'Ice +60%.' },
    { id: 'loom', name: 'Circuit loom', req: (s) => done(s, 'fab'), cost: { alloy: 500, circuits: 50 }, mult: { fab: 0.5 }, text: 'Circuits +50%.' },
    { id: 'cargobay', name: 'Cargo bay', req: (s) => done(s, 'spine') && done(s, 'foundry'), cost: { alloy: 300 }, text: 'All storage +35%.' },
    { id: 'array', name: 'Long-range array', req: (s) => done(s, 'sensor'), cost: { alloy: 1500, circuits: 300 }, mult: { sensor: 0.6 }, text: 'Survey data +60%, probes 25% faster.' },
    { id: 'scoop', name: 'Fuel scoop', req: (s) => done(s, 'drive'), cost: { alloy: 1200, circuits: 200 }, mult: { deut: 0.7 }, text: 'Deuterium +70%.' },
    { id: 'hammer', name: 'Ore hammer', req: (s) => claimedAny(s, 'belt'), cost: { alloy: 2000, metal: 200 }, mult: { metal: 0.6 }, text: 'Rare metals +60%.' },
    { id: 'teamkit', name: 'Away-team bay', req: (s) => done(s, 'probebay'), cost: { alloy: 2000, circuits: 300 }, text: 'Away teams finish 30% sooner and bring back 25% more.' },
    { id: 'lens', name: 'Exotic lens', req: (s) => s.r.exotics > 0 || claimedAny(s, 'red'), cost: { metal: 1500, circuits: 800 }, mult: { exotics: 0.7 }, text: 'Exotics +70%.' },
    { id: 'medbay', name: 'Medbay', req: (s) => done(s, 'genelab') || done(s, 'landing'), cost: { alloy: 3000, circuits: 500 }, mult: { med: 0.5 }, text: 'Medicine +50%, waking waves cost 20% less medicine.' },
    { id: 'agrilab', name: 'Agri-lab', req: (s) => done(s, 'landing'), cost: { alloy: 3000, samples: 200 }, mult: { food: 0.4 }, text: 'Food +40%.' },
    { id: 'mill', name: 'Orbital mill', req: (s) => done(s, 'landing'), cost: { alloy: 4000, metal: 500 }, mult: { timber: 0.5, stone: 0.5 }, text: 'Timber and stone +50%.' },
    { id: 'beaconlink', name: 'Ward relay', req: (s) => done(s, 'landing'), cost: { circuits: 2000 }, mult: { know: 0.5 }, text: 'Knowledge +50%.' },
    { id: 'override', name: 'Manual override', req: (s) => done(s, 'foundry'), cost: { alloy: 200 }, text: 'Salvage taps are worth 10 times as much, and each tap also gives data. For hands-on play.' },
    { id: 'nightcore', name: 'Night-shift core', req: (s) => done(s, 'reactor'), cost: { alloy: 600, circuits: 80 }, text: 'While you are away, everything makes 60% more. For playing in short visits.' },
    { id: 'bus', name: 'Lattice bus', req: (s) => done(s, 'fab'), cost: { alloy: 800, circuits: 150 }, text: 'All production +6% for each module installed, this one included. For a full loadout.' },
    { id: 'commune', name: 'Drone commune', req: (s) => done(s, 'hangar') && done(s, 'foundry'), cost: { alloy: 400 }, text: 'Each idle drone adds 1% to all production. For running with fewer jobs.' }
  ];
  const MOD = Object.fromEntries(MODULES.map((x) => [x.id, x]));
  function slots(s) {
    let n = 0;
    for (const id of ['foundry', 'reactor', 'bridge', 'landing']) if (done(s, id)) n++;
    for (const id of ['rails', 'hull2', 'docks', 'quillRig']) if (has(s, id)) n++;
    if (hasTrait(s, 'scrapyard')) n++;
    n += s.legacy.perks.hardpoint || 0;
    if (beat(s, 'bare')) n++;
    return inChal(s, 'bare') ? 0 : n;
  }
  const hasMod = (s, id) => (s.mods || []).includes(id);
  function modCost(s, m) {
    const out = {}; const f = Math.pow(1.6, s.modSwaps || 0) * (onPath(s, 'forge') ? 0.75 : 1);
    for (const r in m.cost) if (m.cost[r]) out[r] = Math.ceil(m.cost[r] * Math.min(f, 6));
    return out;
  }
  function install(s, id) {
    const m = MOD[id];
    if (!m || hasMod(s, id) || (s.mods || []).length >= slots(s) || !reqOk(s, m)) return false;
    const c = modCost(s, m);
    if (!canAfford(s, c)) return false;
    pay(s, c); s.mods = (s.mods || []).concat([id]); s.modSwaps = (s.modSwaps || 0) + 1;
    addLog(s, m.name + ' installed on the hull.');
    return true;
  }
  function uninstall(s, id) {
    if (!hasMod(s, id)) return false;
    s.mods = s.mods.filter((x) => x !== id);
    return true;
  }

  // ---------------------------------------------------------------- colony laws (one per category, change with a cooldown)
  const LAWS = [
    { cat: 'Work', opts: [
      { id: 'longshifts', name: 'Long shifts', text: 'Colonists produce 20% more. Morale -15%.' },
      { id: 'restdays', name: 'Rest days', text: 'Morale +15%. Colonists produce 5% less.' }] },
    { cat: 'Food', opts: [
      { id: 'rationing', name: 'Rationing', text: 'Colonists eat 25% less. Morale -10%.' },
      { id: 'feasts', name: 'Shared feasts', text: 'Morale +20%. Colonists eat 30% more.' }] },
    { cat: 'Growth', opts: [
      { id: 'opendoors', name: 'Open doors', text: 'Waking a wave costs 30% less food and power.' },
      { id: 'gentlewake', name: 'Careful waking', text: 'Waking a wave costs 30% less medicine.' }] },
    { cat: 'Learning', opts: [
      { id: 'apprentice', name: 'Apprenticeships', text: 'Knowledge +30%, timber and stone +10%.' },
      { id: 'freehours', name: 'Free hours', text: 'Morale +10%, knowledge +10%.' }] },
    { cat: 'Signals', opts: [
      { id: 'listening', name: 'Always listening', text: 'Signals come twice as often.' },
      { id: 'steadyhands', name: 'Steady hands', text: 'No random signals at all (season days still come). All production +8%.' }] }
  ];
  const LAW = {}; for (const c of LAWS) for (const o of c.opts) LAW[o.id] = Object.assign({ cat: c.cat }, o);
  const hasLaw = (s, id) => !!s.laws && Object.values(s.laws).includes(id);
  const LAW_COOLDOWN = 300;
  function setLaw(s, cat, id) {
    if (!has(s, 'laws')) return false;
    if ((s.played - (s.lawT || -1e9)) < LAW_COOLDOWN) return false;
    s.laws = s.laws || {};
    if (id && (!LAW[id] || LAW[id].cat !== cat)) return false;
    if ((s.laws[cat] || null) === (id || null)) return false;
    if (id) s.laws[cat] = id; else delete s.laws[cat];
    s.lawT = s.played;
    addLog(s, id ? 'New law: ' + LAW[id].name + '.' : 'The ' + cat.toLowerCase() + ' law was repealed.');
    return true;
  }

  // ---------------------------------------------------------------- ark conditions (pick one at the start of each new run)
  const TRAITS = [
    { id: 'richwreck', name: 'Rich wreckage', text: 'Scrap +50%, but one fewer drone berth.' },
    { id: 'coldcore', name: 'Cold core', text: 'Ice +100%, power output -15%.' },
    { id: 'ghostcrew', name: 'Ghost crew', text: 'Start with 3 drones awake. Research costs 15% more.' },
    { id: 'oldcharts', name: 'Old charts', text: 'The first ring starts scouted. Folds cost 25% more.' },
    { id: 'hardy', name: 'Hardy sleepers', text: 'Colony morale +15%. Waking waves costs 20% more food.' },
    { id: 'hotfabs', name: 'Hot fabricators', text: 'Circuits +50%, alloy -15%.' },
    { id: 'signals', name: 'Noisy sky', text: 'Signals and events come twice as often.' },
    { id: 'archivist', name: 'Intact archive', text: 'Data +50%, scrap -15%.' },
    { id: 'bighangar', name: 'Big hangar', text: '+4 drone berths, power draw +10%.' },
    { id: 'scrapyard', name: 'Scrapyard hull', text: 'One extra module slot. Storage -20%.' },
    { id: 'fertile', name: 'Fertile manifest', text: 'Food +40%, knowledge -10%.' },
    { id: 'swift', name: 'Swift drive', text: 'Away teams and probes 30% faster, deuterium -20%.' }
  ];
  const TRAIT = Object.fromEntries(TRAITS.map((x) => [x.id, x]));
  const hasTrait = (s, id) => (s.traits || []).includes(id);
  function offerTraits(s) {
    const pool = TRAITS.map((t) => t.id);
    const n = s.legacy.perks.wider ? 4 : 3;
    const out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    s.traitOffer = out;
  }
  function chooseTrait(s, id) {
    if (!s.traitOffer || !s.traitOffer.includes(id)) return false;
    s.traits = (s.traits || []).concat([id]); s.traitOffer = null;
    if (s.legacy.perks.pick2 && s.traits.length < 2) { offerTraits(s); s.traitOffer = s.traitOffer.filter((x) => !s.traits.includes(x)); if (!s.traitOffer.length) s.traitOffer = null; }
    if (id === 'ghostcrew') s.drones += 3;
    if (id === 'oldcharts') SYSTEMS.filter((x) => x.ring === 1).forEach((x) => { s.star.known[x.id] = 1; });
    addLog(s, 'Ark condition: ' + TRAIT[id].name + '. ' + TRAIT[id].text);
    return true;
  }

  // ---------------------------------------------------------------- signals (random events with choices)
  // when(s): can it show now. Each option: cost, gain, buff {mult, dur, name}, text.
  const EVENTS = [
    { id: 'meteor', when: (s) => done(s, 'spine') && !done(s, 'drive'), title: 'Debris storm', text: 'A cloud of wreckage is drifting across the hull.',
      opts: [{ label: 'Catch what you can', gain: { scrap: 'cap12' }, text: 'Drones net a quarter of a hold of scrap.' }, { label: 'Shields up', cost: { power: 'cap10' }, buff: { mult: { salvage: 0.5 }, dur: 600, name: 'Clean hull' }, text: 'Salvage +50% for 10 minutes.' }] },
    { id: 'cache', when: (s) => done(s, 'hangar') && !done(s, 'drive'), title: 'Sealed locker', text: 'A drone finds a locker no one has opened since launch.',
      opts: [{ label: 'Pry it open', gain: { scrap: 'cap20', power: 'cap10' }, text: 'Spare parts and a charged cell.' }, { label: 'Leave it for Ward', gain: { data: 'cap15' }, text: 'It holds a crewman\'s private journal.' }] },
    { id: 'ghost', when: (s) => done(s, 'archive') && !done(s, 'drive'), title: 'A voice in the vents', text: 'Ward hears a recording looping somewhere aft.',
      opts: [{ label: 'Trace it', buff: { mult: { archive: 1 }, dur: 600, name: 'Old recording' }, text: 'Data +100% for 10 minutes.' }, { label: 'Ignore it', text: 'The voice fades.' }] },
    { id: 'surge', when: (s) => done(s, 'reactor') && !done(s, 'landing'), title: 'Reactor surge', text: 'The core spikes. Ward can vent it or ride it.',
      opts: [{ label: 'Ride the surge', buff: { mult: { all: 0.25 }, dur: 300, name: 'Surge' }, text: 'Everything +25% for 5 minutes.' }, { label: 'Vent safely', gain: { power: 'cap25' }, text: 'Bank half a store of power.' }] },
    { id: 'frozen', when: (s) => done(s, 'ice'), title: 'Frozen pocket', text: 'Cutters break into a sealed tank of clean ice.',
      opts: [{ label: 'Harvest it', gain: { ice: 'cap17' }, text: 'Fill a third of the ice hold.' }, { label: 'Study it', gain: { data: 'cap10' }, text: 'The ice holds old samples.' }] },
    { id: 'drifter', when: (s) => done(s, 'drive') && !done(s, 'landing'), title: 'Tumbling derelict', text: 'An old cargo hauler crosses your path.',
      opts: [{ label: 'Board it', gain: { alloy: 'cap10', circuits: 'cap7' }, text: 'Alloy and circuits from its hold.' }, { label: 'Scan it', gain: { survey: 'cap20' }, text: 'Its logs hold charts of the Drift.' }] },
    { id: 'flare', when: (s) => done(s, 'sensor') && !done(s, 'landing'), title: 'Stellar flare', text: 'A nearby star throws off a burst of charged particles.',
      opts: [{ label: 'Fly into it', buff: { mult: { sensor: 1, exotics: 0.5 }, dur: 600, name: 'Flare readings' }, text: 'Survey data +100%, exotics +50% for 10 minutes.' }, { label: 'Shelter', text: 'Nothing happens.' }] },
    { id: 'whale', when: (s) => done(s, 'probebay'), title: 'Something huge', text: 'A probe catches a slow, enormous shape moving between stars.',
      opts: [{ label: 'Follow it', gain: { survey: 'cap30', samples: 'cap10' }, text: 'Whatever it is, it leaves a trail of data.' }, { label: 'Let it go', buff: { mult: { all: 0.1 }, dur: 900, name: 'Wonder' }, text: 'The crew is in a good mood: everything +10% for 15 minutes.' }] },
    { id: 'trader', when: (s) => done(s, 'tanks'), title: 'Fuel cache', text: 'A buoy from the Lantern\'s era still holds fuel.',
      opts: [{ label: 'Drain it', gain: { deut: 'cap20' }, text: 'Deuterium for the drive.' }, { label: 'Leave it as a marker', buff: { mult: { deut: 0.5 }, dur: 900, name: 'Waymarker' }, text: 'Deuterium +50% for 15 minutes.' }] },
    { id: 'storm', when: (s) => done(s, 'landing') && s.pop > 0, title: 'Valley storm', text: 'A storm is coming down the valley.',
      opts: [{ label: 'Shelter everyone', buff: { mult: { food: -0.3, timber: -0.3 }, dur: 300, name: 'Sheltering' }, text: 'Food and timber -30% for 5 minutes, but no harm done.' }, { label: 'Harvest early', gain: { food: 'cap15' }, buff: { mult: { all: -0.1 }, dur: 300, name: 'Storm damage' }, text: 'Bring in a big harvest, then repair: everything -10% for 5 minutes.' }] },
    { id: 'aurora', when: (s) => done(s, 'landing') && s.pop > 0, title: 'Aurora', text: 'The sky lights up green and violet. Nobody can work.',
      opts: [{ label: 'Call a holiday', buff: { mult: { morale: 0.2 }, dur: 600, name: 'Holiday' }, text: 'Morale +20% for 10 minutes.' }, { label: 'Keep working', gain: { knowledge: 'cap10' }, text: 'The teachers use it as a lesson.' }] },
    { id: 'mats', when: (s) => done(s, 'landing') && s.pop > 0, title: 'The mats are moving', text: 'The native mats are crawling toward the fields.',
      opts: [{ label: 'Study them', gain: { samples: 'cap15', knowledge: 'cap7' }, text: 'Samples and knowledge.' }, { label: 'Make room for them', buff: { mult: { food: 0.3 }, dur: 900, name: 'Living soil' }, text: 'They enrich the soil: food +30% for 15 minutes.' }] },
    { id: 'newborn', when: (s) => done(s, 'child'), title: 'A baby boom', text: 'Many families are expecting at once.',
      opts: [{ label: 'Build a nursery', cost: { timber: 'cap7', stone: 'cap7' }, buff: { mult: { morale: 0.15 }, dur: 1200, name: 'Nursery' }, text: 'Morale +15% for 20 minutes.' }, { label: 'Carry on', text: 'Life goes on.' }] }
  ];
  // each run lands on a different kind of world, with its own look and a small lean
  const BIOMES = [
    { id: 'valley', name: 'a river valley', mult: { timber: 0.2 }, text: 'Timber +20%.' },
    { id: 'coast', name: 'a cold coast', mult: { food: 0.15 }, text: 'Food +15%.' },
    { id: 'mesa', name: 'red mesas', mult: { stone: 0.3 }, text: 'Stone +30%.' },
    { id: 'marsh', name: 'a mat marsh', mult: { med: 0.2 }, text: 'Medicine +20%.' },
    { id: 'tundra', name: 'bright tundra', mult: { know: 0.15, food: -0.05 }, text: 'Knowledge +15%, food -5%.' }
  ];
  const BIO = Object.fromEntries(BIOMES.map((x) => [x.id, x]));
  // chained signals: each step waits on a flag the last one set, so a story unfolds across a run
  const flag = (s, f) => !!(s.flags && s.flags[f]);
  EVENTS.push(
    { id: 'walker1', chain: 'walker', when: (s) => done(s, 'archive') && !done(s, 'drive') && !flag(s, 'walkerA'), title: 'Someone answers', text: 'A drone signal answers yours from the outer hull. Old firmware. It has been out there a long time.',
      opts: [{ label: 'Call it in', flag: 'walkerA', text: 'It turns toward the airlock, slowly.' }, { label: 'Leave it be', flag: 'walkerA', flag2: 'walkerEnd', gain: { data: 'cap10' }, text: 'You copy its hull maps and let it walk on.' }] },
    { id: 'walker2', chain: 'walker', when: (s) => flag(s, 'walkerA') && !flag(s, 'walkerEnd') && !flag(s, 'walkerB') && done(s, 'hangar'), title: 'M-7 is fading', text: 'The old drone, M-7, has reached the airlock with almost no power left. It is carrying a memory core.',
      opts: [{ label: 'Bring it home', cost: { power: 'cap15' }, flag: 'walkerB', text: 'Linemen run a cable out to it.' }, { label: 'Take the core', flag: 'walkerB', flag2: 'walkerEnd', gain: { data: 'cap20' }, log: 'm7', text: 'The core holds forty years of hull walks.' }] },
    { id: 'walker3', chain: 'walker', when: (s) => flag(s, 'walkerB') && !flag(s, 'walkerEnd') && done(s, 'foundry'), title: 'M-7 wakes in the bay', text: 'M-7 is charged and patched. It remembers every frame of the hull, and every crew member by name.',
      opts: [{ label: 'Let it teach the drones', flag: 'walkerEnd', flag2: 'walkerTeach', log: 'm7', text: 'For the rest of this run, drones work 10% better.' }, { label: 'Let it rest', flag: 'walkerEnd', gain: { scrap: 'cap25', data: 'cap15' }, log: 'm7', text: 'It points you to every stash it found.' }] },
    { id: 'whale2', chain: 'whale', when: (s) => flag(s, 'whaleA') && !flag(s, 'whaleB') && done(s, 'probebay'), title: 'The shape returns', text: 'The huge shape is back, closer, drifting along the edge of a star\'s light as if feeding on it.',
      opts: [{ label: 'Fly alongside', cost: { deut: 'cap10' }, flag: 'whaleB', text: 'The ship matches its course.' }, { label: 'Keep your distance', flag: 'whaleB', flag2: 'whaleEnd', gain: { survey: 'cap20' }, text: 'You chart it from afar.' }] },
    { id: 'whale3', chain: 'whale', when: (s) => flag(s, 'whaleB') && !flag(s, 'whaleEnd'), title: 'It turns toward you', text: 'Every sensor on the ship picks up a slow, rising pattern. The shape is turning toward the Long Quiet.',
      opts: [{ label: 'Hold still and listen', flag: 'whaleEnd', flag2: 'whaleSong', log: 'whale', text: 'For the rest of this run, survey data comes 25% faster.' }, { label: 'Fold away', flag: 'whaleEnd', gain: { exotics: 'cap25' }, log: 'whale', text: 'It sheds something bright as you go.' }] },
    { id: 'orchard1', chain: 'orchard', when: (s) => done(s, 'landing') && s.pop > 0 && !flag(s, 'orchardA'), title: 'A pocket of seeds', text: 'A child finds seeds in a coat pocket from the cargo. The label says: plant me where the sun goes down.',
      opts: [{ label: 'Plant them', flag: 'orchardA', text: 'The children pick a spot at the west fence.' }, { label: 'Give them to the gene lab', flag: 'orchardA', flag2: 'orchardEnd', gain: { samples: 'cap15' }, text: 'The lab files them carefully.' }] },
    { id: 'orchard2', chain: 'orchard', when: (s) => flag(s, 'orchardA') && !flag(s, 'orchardEnd') && !flag(s, 'orchardB') && s.pop >= 900, title: 'The sapling', text: 'The seedling at the west fence is waist high now. The children have named it, and argue about the name.',
      opts: [{ label: 'Build a bench by it', cost: { timber: 'cap7', stone: 'cap7' }, flag: 'orchardB', text: 'Old colonists start sitting there in the evenings.' }, { label: 'Let it grow wild', flag: 'orchardB', text: 'Native mats creep in around its roots.' }] },
    { id: 'orchard3', chain: 'orchard', when: (s) => flag(s, 'orchardB') && !flag(s, 'orchardEnd') && s.pop >= 2400, title: 'First fruit', text: 'The tree has fruited for the first time. Everyone wants to see it.',
      opts: [{ label: 'Share the fruit', flag: 'orchardEnd', flag2: 'orchardFruit', log: 'orchard', text: 'For the rest of this run, morale is 8% higher.' }, { label: 'Save every seed', flag: 'orchardEnd', flag2: 'orchardSeeds', log: 'orchard', text: 'For the rest of this run, food comes 15% faster.' }] }
  );
  EVENTS.push(
    { id: 'cat1', chain: 'cat', when: (s) => done(s, 'life') && !flag(s, 'catA'), title: 'Someone is breathing', text: 'Life support shows a tiny, steady draw of oxygen from a pod that is not on the manifest.',
      opts: [{ label: 'Send a drone to look', flag: 'catA', text: 'The drone heads for cargo bay 3.' }, { label: 'Log it as a sensor fault', flag: 'catA', flag2: 'catEnd', gain: { data: 'cap10' }, text: 'Ward files a note and moves on.' }] },
    { id: 'cat2', chain: 'cat', when: (s) => flag(s, 'catA') && !flag(s, 'catEnd') && !flag(s, 'catB') && done(s, 'cryo'), title: 'A pet carrier pod', text: 'Inside the unlisted pod: a cat in stasis. The collar says Biscuit.',
      opts: [{ label: 'Wake her', cost: { power: 'cap10' }, flag: 'catB', text: 'She is furious, then hungry, then asleep on a warm vent.' }, { label: 'Let her sleep', flag: 'catB', flag2: 'catEnd', log: 'biscuit', text: 'She will wake on the new world, in the sun.' }] },
    { id: 'cat3', chain: 'cat', when: (s) => flag(s, 'catB') && !flag(s, 'catEnd') && done(s, 'bridge'), title: 'Biscuit claims the bridge', text: 'Biscuit has taken the captain\'s chair and will not be moved. The drones have started working around her.',
      opts: [{ label: 'Let her hunt the wiring', flag: 'catEnd', flag2: 'catHunt', log: 'biscuit', text: 'She finds every chewed cable. For the rest of this run, circuits +15%.' }, { label: 'Give her to Ward', flag: 'catEnd', flag2: 'catWard', log: 'biscuit', text: 'Ward is delighted. For the rest of this run, data +20%.' }] },
    { id: 'lq1a', chain: 'lq1', when: (s) => done(s, 'probebay') && !flag(s, 'lq1A'), title: 'A familiar ping', text: 'Something out in the Drift is sending the Long Quiet\'s own identifier. It is one of your probes, launched before the accident.',
      opts: [{ label: 'Track it', flag: 'lq1A', text: 'Ward starts plotting where it is heading.' }, { label: 'Copy what it sends', flag: 'lq1A', flag2: 'lq1End', gain: { survey: 'cap20' }, log: 'probe0', text: 'Sixty years of looking ahead.' }] },
    { id: 'lq1b', chain: 'lq1', when: (s) => flag(s, 'lq1A') && !flag(s, 'lq1End') && Object.keys(s.star.known).length >= 5, title: 'Catching LQ-1', text: 'The old probe is passing close. A drone could grab it, or you could let it keep going.',
      opts: [{ label: 'Bring it aboard', flag: 'lq1End', flag2: 'lq1Home', log: 'probe0', text: 'Its old charts make every probe 30% faster for the rest of this run.' }, { label: 'Let it keep looking', flag: 'lq1End', gain: { survey: 'cap30', exotics: 'cap15' }, log: 'probe0', text: 'It sends you one last bundle and flies on.' }] },
    { id: 'vote1', chain: 'vote', when: (s) => done(s, 'charter') && !flag(s, 'voteA'), title: 'Who speaks for us?', text: 'The town wants a council. Two names keep coming up: Odile, who runs the fields, and Pell, who runs the school.',
      opts: [{ label: 'Hold an election', flag: 'voteA', text: 'Ballots are scratched on stone.' }, { label: 'Let Ward decide', flag: 'voteA', flag2: 'voteEnd', text: 'Ward politely refuses and tells them to vote. They do not, yet.' }] },
    { id: 'vote2', chain: 'vote', when: (s) => flag(s, 'voteA') && !flag(s, 'voteEnd') && s.pop >= 2000, title: 'The count', text: 'It is close. Ward is asked to read the result.',
      opts: [{ label: 'Odile wins', flag: 'voteEnd', flag2: 'voteFarm', log: 'council', text: 'For the rest of this run, food +12% and morale +3%.' }, { label: 'Pell wins', flag: 'voteEnd', flag2: 'voteSchool', log: 'council', text: 'For the rest of this run, knowledge +20%.' }] }
  );
  // season days: one for each season of the colony year, offered as each season begins
  const SL = 480;
  EVENTS.push(
    { id: 'season0', season: 0, when: () => false, title: 'Planting day', text: 'The ground has thawed. Everyone wants a say in what goes in first.',
      opts: [{ label: 'Plant grain', buff: { mult: { food: 0.3 }, dur: SL, name: 'Spring grain' }, text: 'Food +30% this spring.' }, { label: 'Plant flowers too', buff: { mult: { food: 0.1, morale: 0.1 }, dur: SL, name: 'Spring flowers' }, text: 'Food +10% and morale +10% this spring.' }] },
    { id: 'season1', season: 1, when: () => false, title: 'The long days', text: 'Summer light lasts until late. The crews could work longer, or the town could rest by the river.',
      opts: [{ label: 'Work the long light', buff: { mult: { timber: 0.35, stone: 0.35 }, dur: SL, name: 'Long light' }, text: 'Timber and stone +35% this summer.' }, { label: 'Swim and rest', buff: { mult: { morale: 0.15 }, dur: SL, name: 'River days' }, text: 'Morale +15% this summer.' }] },
    { id: 'season2', season: 2, when: () => false, title: 'Harvest festival', text: 'The fields are full. The colony can store it all, or hold its first proper feast.',
      opts: [{ label: 'Fill the stores', gain: { food: 'cap25' }, text: 'A quarter of the food store, filled at once.' }, { label: 'Hold the feast', buff: { mult: { morale: 0.2, know: 0.1 }, dur: SL, name: 'Harvest feast' }, text: 'Morale +20% and knowledge +10% this autumn.' }] },
    { id: 'season3', season: 3, when: () => false, title: 'The long night', text: 'Winter is here. Fields lie under frost and everyone is indoors.',
      opts: [{ label: 'Light the great hearth', cost: { timber: 'cap10' }, buff: { mult: { morale: 0.15, med: 0.2 }, dur: SL, name: 'Great hearth' }, text: 'Morale +15% and medicine +20% this winter.' }, { label: 'Tell stories by the fire', buff: { mult: { know: 0.3 }, dur: SL, name: 'Fireside stories' }, text: 'Knowledge +30% this winter.' }] }
  );
  EVENTS.find((e) => e.id === 'whale').opts[0].flag = 'whaleA';
  const EVT = Object.fromEntries(EVENTS.map((x) => [x.id, x]));
  function eventInterval(s) { return (hasTrait(s, 'signals') ? 0.5 : 1) * (hasLaw(s, 'listening') ? 0.5 : 1) * (s.legacy.perks.ears ? 0.7 : 1) * (240 + Math.random() * 300); }
  // call from the live page only, not during catch-up
  function maybeEvent(s) {
    if (s.event && s.played > s.event.until) s.event = null;
    if (s.event) return null;
    if (done(s, 'landing') && s.pop > 0 && s.seasonEvt !== s.season) {
      s.seasonEvt = s.season;
      const se = EVENTS.find((x) => x.season === s.season);
      if (se) { s.event = { id: se.id, until: s.played + Math.max(120, SL - (s.seasonT || 0)) }; return se; }
    }
    if (hasLaw(s, 'steadyhands')) return null;
    if (!s.nextEvent) { s.nextEvent = s.played + eventInterval(s); return null; }
    if (s.played < s.nextEvent) return null;
    const pool = EVENTS.filter((e) => e.when(s) && e.id !== s.lastEvent);
    s.nextEvent = s.played + eventInterval(s);
    if (!pool.length) return null;
    const chained = pool.filter((x) => x.chain);
    const from = chained.length && Math.random() < 0.6 ? chained : pool;
    const e = from[Math.floor(Math.random() * from.length)];
    s.event = { id: e.id, until: s.played + (s.legacy.perks.ears ? 1200 : 600) }; s.lastEvent = e.id;
    return e;
  }
  function resolveAmt(s, v, r) { return typeof v === 'string' && v.startsWith('cap') ? Math.floor(caps(s).res[r] * (+v.slice(3)) / 100) : v; }
  function eventCost(s, o) { const c = {}; for (const r in (o.cost || {})) c[r] = resolveAmt(s, o.cost[r], r); return c; }
  function eventGain(s, o) { const g = {}; for (const r in (o.gain || {})) g[r] = resolveAmt(s, o.gain[r], r); return g; }
  function answerEvent(s, i) {
    if (!s.event) return null;
    const e = EVT[s.event.id]; const o = e && e.opts[i];
    if (!o) return null;
    const c = eventCost(s, o);
    if (!canAfford(s, c)) return null;
    pay(s, c);
    const g = eventGain(s, o); const cp = caps(s).res;
    for (const r in g) s.r[r] = Math.min(cp[r], s.r[r] + g[r]);
    s.flags = s.flags || {};
    if (o.flag) s.flags[o.flag] = 1;
    if (o.flag2) s.flags[o.flag2] = 1;
    if (e.chain && [o.flag, o.flag2].some((f) => f && /End$/.test(f))) { s.legacy.stories = s.legacy.stories || {}; s.legacy.stories[e.chain] = 1; }
    const log = o.log ? findLog(s, o.log) : null;
    if (o.buff) s.buffs = (s.buffs || []).filter((b) => b.until > s.played).concat([{ mult: o.buff.mult, until: s.played + o.buff.dur, name: o.buff.name }]);
    s.event = null;
    addLog(s, e.title + ': ' + o.label + '. ' + o.text);
    s.stats.events = (s.stats.events || 0) + 1;
    return { e, o, g, log };
  }

  // ---------------------------------------------------------------- milestones (kept forever, each +1% to everything)
  const totalBuilt = (s) => Object.values(s.b).reduce((a, x) => a + x, 0);
  const techCount = (s) => Object.keys(s.tech).length;
  const DEEDS = [
    { id: 'tap10', name: 'First light', text: 'Salvage by hand 10 times.', at: (s) => s.taps, goal: 10 },
    { id: 'tap500', name: 'Calloused', text: 'Salvage by hand 500 times.', at: (s) => s.taps, goal: 500 },
    { id: 'build10', name: 'Tinkerer', text: 'Build 10 machines.', at: totalBuilt, goal: 10 },
    { id: 'build50', name: 'Engineer', text: 'Build 50 machines.', at: totalBuilt, goal: 50 },
    { id: 'build200', name: 'Shipwright', text: 'Build 200 machines.', at: totalBuilt, goal: 200 },
    { id: 'build600', name: 'Architect', text: 'Build 600 machines.', at: totalBuilt, goal: 600 },
    { id: 'drone1', name: 'Not alone', text: 'Wake your first drone.', at: (s) => s.drones, goal: 1 },
    { id: 'drone10', name: 'A crew', text: 'Have 10 drones.', at: (s) => s.drones, goal: 10 },
    { id: 'drone40', name: 'A swarm', text: 'Have 40 drones.', at: (s) => s.drones, goal: 40 },
    { id: 'drone100', name: 'A hundred hands', text: 'Have 100 drones.', at: (s) => s.drones, goal: 100 },
    { id: 'deck3', name: 'Lights on', text: 'Restore 3 decks.', at: (s) => DECKS.filter((d) => s.proj[d.id]).length, goal: 3 },
    { id: 'deck6', name: 'Half a ship', text: 'Restore 6 decks.', at: (s) => DECKS.filter((d) => s.proj[d.id]).length, goal: 6 },
    { id: 'deck12', name: 'Whole again', text: 'Restore all 12 decks.', at: (s) => DECKS.filter((d) => s.proj[d.id]).length, goal: 12 },
    { id: 'tech5', name: 'Curious', text: 'Learn 5 ideas.', at: techCount, goal: 5 },
    { id: 'tech20', name: 'Scholar', text: 'Learn 20 ideas.', at: techCount, goal: 20 },
    { id: 'tech45', name: 'Sage', text: 'Learn 45 ideas.', at: techCount, goal: 45 },
    { id: 'choice1', name: 'Decisive', text: 'Make an either-or research choice.', at: (s) => TECH.filter((t) => t.excl && s.tech[t.id]).length, goal: 1 },
    { id: 'choice5', name: 'Doctrine', text: 'Make 5 either-or research choices.', at: (s) => TECH.filter((t) => t.excl && s.tech[t.id]).length, goal: 5 },
    { id: 'mod1', name: 'Kitted out', text: 'Install a hull module.', at: (s) => (s.mods || []).length, goal: 1 },
    { id: 'mod4', name: 'Fully fitted', text: 'Have 4 hull modules installed.', at: (s) => (s.mods || []).length, goal: 4 },
    { id: 'power1k', name: 'Charged', text: 'Hold 1,000 power.', at: (s) => s.r.power, goal: 1000 },
    { id: 'power20k', name: 'Thunderhead', text: 'Hold 20,000 power.', at: (s) => s.r.power, goal: 20000 },
    { id: 'scrap1m', name: 'Mountain of scrap', text: 'Salvage a million scrap in one run.', at: (s) => (s.stats.made && s.stats.made.scrap) || 0, goal: 1e6 },
    { id: 'alloy100k', name: 'Foundry fire', text: 'Make 100,000 alloy in one run.', at: (s) => (s.stats.made && s.stats.made.alloy) || 0, goal: 1e5 },
    { id: 'signal3', name: 'Listener', text: 'Answer 3 signals.', at: (s) => s.stats.events || 0, goal: 3 },
    { id: 'signal15', name: 'Tuned in', text: 'Answer 15 signals.', at: (s) => s.stats.events || 0, goal: 15 },
    { id: 'fold1', name: 'Underway', text: 'Fold the ship for the first time.', at: (s) => s.stats.folds || 0, goal: 1 },
    { id: 'fold10', name: 'Wanderer', text: 'Fold 10 times.', at: (s) => s.stats.folds || 0, goal: 10 },
    { id: 'claim3', name: 'Prospector', text: 'Claim 3 systems.', at: (s) => Object.keys(s.star.claimed).length, goal: 3 },
    { id: 'claim8', name: 'Lord of the Drift', text: 'Claim 8 systems.', at: (s) => Object.keys(s.star.claimed).length, goal: 8 },
    { id: 'team5', name: 'Away team', text: 'Bring 5 away teams home.', at: (s) => s.stats.teams || 0, goal: 5 },
    { id: 'team25', name: 'Expedition leader', text: 'Bring 25 away teams home.', at: (s) => s.stats.teams || 0, goal: 25 },
    { id: 'lantern', name: 'Lantern bearer', text: 'Hear all three of Abara\'s buoys.', at: (s) => ['buoy1', 'buoy2', 'buoy3'].filter((x) => s.sites[x]).length, goal: 3 },
    { id: 'land', name: 'Landfall', text: 'Land on the new world.', at: (s) => (done(s, 'landing') ? 1 : 0), goal: 1 },
    { id: 'pop500', name: 'Village', text: 'Have 500 colonists awake.', at: (s) => s.pop, goal: 500 },
    { id: 'pop2000', name: 'Town', text: 'Have 2,000 colonists awake.', at: (s) => s.pop, goal: 2000 },
    { id: 'pop4096', name: 'Everyone home', text: 'Wake all 4,096 sleepers.', at: (s) => s.pop, goal: 4096 },
    { id: 'law2', name: 'Lawgiver', text: 'Have 2 laws in force.', at: (s) => Object.keys(s.laws || {}).length, goal: 2 },
    { id: 'morale130', name: 'Joy', text: 'Reach 130% morale.', at: (s) => Math.round(morale(s) * 100), goal: 130 },
    { id: 'logs10', name: 'Historian', text: 'Find 10 story logs.', at: (s) => Object.keys(s.codex).length, goal: 10 },
    { id: 'ark1', name: 'Seed ark', text: 'Launch a seed ark.', at: (s) => s.legacy.runs || 0, goal: 1 },
    { id: 'ark3', name: 'Fleet', text: 'Launch 3 seed arks.', at: (s) => s.legacy.runs || 0, goal: 3 },
    { id: 'chal1', name: 'Hard road', text: 'Launch a seed ark under a challenge.', at: (s) => Object.keys(s.legacy.chals || {}).length, goal: 1 },
    { id: 'chal4', name: 'Every hardship', text: 'Launch a seed ark under each of the four challenges.', at: (s) => Object.keys(s.legacy.chals || {}).length, goal: 4 },
    { id: 'story3', name: 'Storyteller', text: 'See a story signal through to its end.', at: (s) => Object.keys(s.legacy.stories || {}).length, goal: 1 },
    { id: 'story6', name: 'Every tale', text: 'See all six story signals through to their end, across any runs.', at: (s) => Object.keys(s.legacy.stories || {}).length, goal: 6 },
    { id: 'song1', name: 'First song', text: 'Sing to the Chorus.', at: (s) => s.legacy.songs || 0, goal: 1 },
    { id: 'song3', name: 'A long song', text: 'Sing to the Chorus 3 times.', at: (s) => s.legacy.songs || 0, goal: 3 },
    { id: 'biome5', name: 'Many worlds', text: 'Found worlds of 3 different kinds.', at: (s) => new Set(everWorlds(s).map((w) => w.biome).filter(Boolean)).size, goal: 3 },
    { id: 'paths3', name: 'Every road', text: 'Found a world on each of the three paths.', at: (s) => new Set(everWorlds(s).map((w) => w.path)).size, goal: 3 }
  ];
  function checkDeeds(s) {
    const got = [];
    s.legacy.deeds = s.legacy.deeds || {};
    for (const d of DEEDS) if (!s.legacy.deeds[d.id] && d.at(s) >= d.goal) { s.legacy.deeds[d.id] = 1; got.push(d); addLog(s, 'Milestone: ' + d.name + '. All production +1%.'); }
    return got;
  }
  const deedCount = (s) => Object.keys((s.legacy && s.legacy.deeds) || {}).length;

  // ---------------------------------------------------------------- state
  function newGame(now, legacy, codex) {
    const s = {
      v: 2,
      r: Object.fromEntries(RES.map((r) => [r, 0])),
      b: {}, jobs: {}, tech: {}, proj: {}, sites: {},
      path: null, path2: null,
      drones: 0, boot: 0, away: 0,
      pop: 0, season: 0, seasonT: 0,
      star: { loc: null, known: {}, claimed: {}, probes: 0, flights: [], missions: [] },
      worldName: '', wreck: null,
      log: [{ t: 0, text: 'Cold. Dark. A single maintenance drone powers up on emergency reserves. Salvage enough scrap to wake the bay.' }],
      played: 0, taps: 0, saved: now || 0, created: now || 0,
      legacy: legacy || { points: 0, earned: 0, perks: {}, runs: 0, worlds: [], deeds: {} },
      codex: codex || {},
      mods: [], modSwaps: 0, laws: {}, lawT: -1e9, traits: [], traitOffer: null,
      event: null, nextEvent: 0, lastEvent: null, buffs: [], flags: {},
      challenge: null, chalDone: 0, seasonEvt: null,
      biome: BIOMES[Math.floor(Math.random() * BIOMES.length)].id,
      stats: { made: {}, events: 0, folds: 0, teams: 0 }
    };
    if (!s.legacy.deeds) s.legacy.deeds = {};
    const pk = s.legacy.perks;
    if (pk.headstart) { s.proj.bay = 1; s.proj.spine = 1; s.r.scrap = 100; s.b.rig = 3; s.b.cell = 3; }
    if ((s.legacy.chorus || {}).veterans) { for (const id of ['bay', 'spine', 'hangar', 'archive']) s.proj[id] = 1; s.drones = 6; s.r.scrap = 300; s.b.rig = Math.max(s.b.rig || 0, 4); s.b.cell = Math.max(s.b.cell || 0, 4); }
    if (pk.memory) { s.tech.sort = 1; s.tech.routing = 1; s.tech.compress = 1; }
    if (pk.charted) SYSTEMS.filter((x) => x.ring === 1).forEach((x) => { s.star.known[x.id] = 1; });
    if (pk.archive2) s.tech.refine1 = 3;
    if (s.legacy.runs > 0) offerTraits(s);
    return s;
  }

  // ---------------------------------------------------------------- multipliers and caps
  const BOOST = 1.25; // output boost for every 25 of one building
  const PROJ_SCALE = { 1: 1.3, 2: 2, 3: 2.5 }, TECH_SCALE = { 1: 1, 2: 1.5, 3: 1.6 };
  const OUTPOSTS = new Set(['skimmer', 'crawler', 'tug', 'tide', 'trap']);
  const TRAIT_MULT = {
    richwreck: { salvage: 0.5 }, coldcore: { ice: 1, cell: -0.15, reactor: -0.15, line: -0.15 }, hotfabs: { fab: 0.5, smelt: -0.15 },
    archivist: { archive: 0.5, salvage: -0.15 }, fertile: { food: 0.4, know: -0.1 }, swift: { deut: -0.2 }
  };
  const LAW_MULT = { longshifts: { pop: 0.2 }, restdays: { pop: -0.05 }, apprentice: { know: 0.3, timber: 0.1, stone: 0.1 }, freehours: { know: 0.1 } };
  function refineLevels(s) { return (s.tech.refine1 || 0) + (s.tech.refine2 || 0) + (s.tech.refine3 || 0); }
  function mults(s) {
    const b = {};
    const add = (k, v) => { b[k] = (b[k] || 0) + v; };
    const addAll = (o) => { if (o) for (const k in o) add(k, o[k]); };
    for (const t of TECH) if (s.tech[t.id] && t.mult && !t.repeat) addAll(t.mult);
    for (const p of PROJ) if (s.proj[p.id] && p.bonus) addAll(p.bonus.mult);
    for (const id of s.mods || []) if (MOD[id]) addAll(MOD[id].mult);
    for (const id of s.traits || []) addAll(TRAIT_MULT[id]);
    for (const id of Object.values(s.laws || {})) addAll(LAW_MULT[id]);
    for (const x of s.buffs || []) if (x.until > s.played) addAll(x.mult);
    if (hasMod(s, 'cryobat')) add('cell', 0.25);
    if (onPath(s, 'survey')) add('archive', 0.25);
    if (s.legacy.perks.seedstock) add('food', 0.25);
    if (s.wreck === 'memorial') add('food', 0.25);
    if (flag(s, 'walkerTeach')) add('drone', 0.1);
    if (done(s, 'landing') && BIO[s.biome]) addAll(BIO[s.biome].mult);
    if (flag(s, 'whaleSong')) add('sensor', 0.25);
    if (flag(s, 'orchardSeeds')) add('food', 0.15);
    if (flag(s, 'catHunt')) add('fab', 0.15);
    if (flag(s, 'catWard')) add('archive', 0.2);
    if (flag(s, 'voteFarm')) add('food', 0.12);
    if (flag(s, 'voteSchool')) add('know', 0.2);
    let all = 1 + 0.0025 * (s.legacy.earned || 0) + 0.001 * (s.legacy.pastEarned || 0) + 0.05 * (s.legacy.perks.tools || 0) + 0.01 * deedCount(s) + 0.04 * refineLevels(s) + (chorusLv(s, 'chorusWorlds') ? 0.2 : 0.1) * (s.legacy.worlds || []).length + (b.all || 0);
    if (has(s, 'applied')) all += 0.01 * techCount(s);
    if (has(s, 'mossFiles')) all += 0.02 * Math.floor(s.drones / 10);
    if (hasMod(s, 'bus')) all += 0.06 * (s.mods || []).length;
    if (hasMod(s, 'commune')) all += 0.01 * idle(s);
    if (hasLaw(s, 'steadyhands')) all += 0.08;
    if (s._away && hasMod(s, 'nightcore')) all *= 1.6;
    all *= Math.pow(1.5, chorusLv(s, 'harmony'));
    return { b, all: Math.max(0.1, all) };
  }
  // total output multiplier for one building or job
  function prodMult(s, m, def) {
    let f = m.all;
    const tags = new Set([def.tag, def.id]);
    if (def.kind) tags.add(def.kind);
    if (OUTPOSTS.has(def.id)) tags.add('outpost');
    for (const t of tags) if (t && m.b[t]) f *= Math.max(0, 1 + m.b[t]);
    if (def.kind === 'drone' && onPath(s, 'kin')) f *= 1.25;
    if (inChal(s, 'dim') && def.prod && def.prod.power) f *= 0.65;
    if (beat(s, 'dim') && def.prod && def.prod.power) f *= 1.2;
    if (beat(s, 'skeleton') && def.kind === 'drone') f *= 1.25;
    if (def.group && s.b[def.id]) f *= Math.pow(BOOST, Math.min(4, Math.floor(s.b[def.id] / 25)));
    return f;
  }
  const mul = (m, tag) => m.all * (1 + (m.b[tag] || 0));
  function nextBoost(s, b) { const n = s.b[b.id] || 0; return n >= 100 ? 0 : (Math.floor(n / 25) + 1) * 25; }

  function caps(s) {
    const c = {};
    for (const r of RES) c[r] = RES_INFO[r].base;
    let drone = 0, house = 0;
    for (const p of PROJ) {
      if (!s.proj[p.id] || !p.bonus) continue;
      if (p.bonus.cap) for (const r in p.bonus.cap) c[r] += p.bonus.cap[r];
      if (p.bonus.drone) drone += p.bonus.drone;
    }
    for (const b of BUILD) {
      const n = s.b[b.id] || 0;
      if (!n) continue;
      let f = 1;
      if (b.id === 'rack' && has(s, 'compress')) f = 1.5;
      if (b.id === 'node' && has(s, 'deep')) f = 1.5;
      if (b.id === 'cap' && has(s, 'lattice2')) f = 2;
      if (b.cap) for (const r in b.cap) c[r] += n * b.cap[r] * f;
      if (b.drone) drone += n * b.drone;
      if (b.house) house += n * b.house;
    }
    if (has(s, 'tandem')) drone += 3;
    if (has(s, 'berths')) drone += 6;
    if (hasMod(s, 'dronefab')) drone += 2;
    if (hasTrait(s, 'bighangar')) drone += 4;
    if (hasTrait(s, 'richwreck') && drone > 0) drone -= 1;
    drone += 2 * (s.legacy.perks.bigbay || 0);
    if (inChal(s, 'skeleton')) drone = Math.min(drone, 20);
    let sf = 1;
    if (hasMod(s, 'cargobay')) sf *= 1.35;
    if (hasTrait(s, 'scrapyard')) sf *= 0.8;
    if (sf !== 1) for (const r of RES) c[r] = Math.floor(c[r] * sf);
    if (hasMod(s, 'cryobat')) c.power *= 2;
    if (has(s, 'civil')) house = Math.floor(house * 1.3);
    return { res: c, drone, house };
  }
  function freeHousing(s) { return caps(s).house - s.pop; }
  function morale(s) {
    let m = 1;
    for (const p of PROJ) if (s.proj[p.id] && p.bonus && p.bonus.morale) m += p.bonus.morale;
    m += Math.min(10, s.b.commons || 0) * 0.04;
    if (has(s, 'festivals')) m += 0.1;
    if (has(s, 'kinship')) m += 0.2;
    if (has(s, 'hive')) m -= 0.1;
    if (has(s, 'minds')) m += 0.1;
    if (has(s, 'vaccines')) m += 0.05;
    if (hasTrait(s, 'hardy')) m += 0.15;
    if (flag(s, 'orchardFruit')) m += 0.08;
    if (flag(s, 'voteFarm')) m += 0.03;
    if (hasLaw(s, 'longshifts')) m -= 0.15;
    if (hasLaw(s, 'restdays')) m += 0.15;
    if (hasLaw(s, 'rationing')) m -= 0.1;
    if (hasLaw(s, 'feasts')) m += 0.2;
    if (hasLaw(s, 'freehours')) m += 0.1;
    for (const x of s.buffs || []) if (x.until > s.played && x.mult.morale) m += x.mult.morale;
    if (s.wreck === 'memorial') m += 0.05;
    if (s.starving) m -= 0.5;
    return Math.max(0.4, Math.min(1.5, m));
  }

  // ---------------------------------------------------------------- costs
  function buildCost(s, b) {
    const n = s.b[b.id] || 0;
    let k = b.k || 1;
    if (onPath(s, 'forge') && (b.group === 'ship' || b.group === 'out')) k = Math.max(1.06, k - 0.025);
    const f = Math.pow(k, n);
    const out = {};
    for (const r in b.cost) out[r] = Math.ceil(b.cost[r] * f);
    return out;
  }
  function techCost(s, t) {
    const out = {};
    const lv = t.repeat ? (s.tech[t.id] || 0) : 0;
    for (const r in t.cost) {
      let v = t.cost[r] * Math.pow(t.grow || 1, lv) * (TECH_SCALE[t.act] || 1);
      const sci = r === 'data' || r === 'survey' || r === 'knowledge';
      if (onPath(s, 'survey') && sci) v *= 0.75;
      if (has(s, 'theory') && sci) v *= 0.8;
      if (hasTrait(s, 'ghostcrew') && sci) v *= 1.15;
      if (inChal(s, 'lost')) v *= 2;
      if (beat(s, 'lost')) v *= 0.85;
      out[r] = Math.ceil(v);
    }
    return out;
  }
  function projCost(s, p) {
    if (p.id === 'wave') return waveCost(s);
    const out = {};
    let f = ['bay', 'spine', 'hangar'].includes(p.id) ? 1 : PROJ_SCALE[p.act] || 1;
    if (s.wreck === 'strip' && (p.id === 'lander' || p.id === 'hangar2')) f *= 0.6;
    for (const r in p.cost) out[r] = Math.ceil(p.cost[r] * f);
    return out;
  }
  function nextWave(s) { return WAVES[s.wave || 0] || 0; }
  function waveCost(s) {
    const n = nextWave(s);
    let med = n * 1.2, food = n * 8, power = n * 40;
    if (has(s, 'bedside')) med *= 0.6;
    if (hasLaw(s, 'gentlewake')) med *= 0.7;
    if (hasMod(s, 'medbay')) med *= 0.8;
    if (hasLaw(s, 'opendoors')) { food *= 0.7; power *= 0.7; }
    if (hasTrait(s, 'hardy')) food *= 1.2;
    if (s.legacy.perks.wakers) { med *= 0.8; food *= 0.8; power *= 0.8; }
    return { medicine: Math.ceil(med), food: Math.ceil(food), power: Math.ceil(power) };
  }

  const canAfford = (s, c) => { for (const r in c) if ((s.r[r] || 0) < c[r] - 1e-9) return false; return true; };
  const pay = (s, c) => { for (const r in c) s.r[r] -= c[r]; };
  function overCap(s, c) { const cp = caps(s).res; return Object.keys(c).filter((r) => c[r] > cp[r]); }

  // ---------------------------------------------------------------- availability
  const reqOk = (s, x) => { if (!x.req) return true; const v = x.req(s); return v === true; };
  const reqText = (s, x) => { if (!x.req) return ''; const v = x.req(s); return typeof v === 'string' ? v : ''; };
  const unlockedBuild = (s, b) => reqOk(s, b);
  const unlockedJob = (s, j) => reqOk(s, j);
  const needsMet = (s, t) => (t.needs || []).every((n) => s.tech[n]);
  const unlockedTech = (s, t) => reqOk(s, t) && needsMet(s, t);
  const exclTaken = (s, t) => (t.excl ? TECH.find((x) => x.excl === t.excl && x.id !== t.id && s.tech[x.id]) : null);
  const resVisible = (s, r) => RES_SHOW[r](s);
  function nextDeck(s) { return DECKS.find((d) => !s.proj[d.id]) || null; }
  function act(s) { return done(s, 'lander') ? 3 : done(s, 'drive') ? 2 : 1; }
  // projects visible in the Goals list: done ones, available ones, and the next locked one in each act
  function projState(s, p) {
    if (p.id !== 'wave' && s.proj[p.id]) return 'done';
    if (p.deck) { if (nextDeck(s) !== p) return 'locked'; }
    const v = p.req ? p.req(s) : true;
    if (v === true) return 'open';
    if (typeof v === 'string') return 'blocked';
    return 'locked';
  }

  function addLog(s, text) { s.log.push({ t: s.played, text }); if (s.log.length > 80) s.log.shift(); }
  function findLog(s, id) {
    if (!id || !LOGS[id] || s.codex[id]) return null;
    s.codex[id] = s.played || 1;
    return LOGS[id];
  }
  function pathLog(s, ev) {
    const m = PATH_LOGS[ev]; if (!m) return [];
    return [s.path, s.path2].filter(Boolean).map((p) => findLog(s, m[p])).filter(Boolean);
  }

  // ---------------------------------------------------------------- actions
  function tapValue(s) { return (1 + (s.legacy.perks.cutter || 0)) * mul(mults(s), 'salvage') * (hasMod(s, 'override') ? 10 : 1); }
  function tap(s) {
    const cp = caps(s).res, v = tapValue(s);
    s.r.scrap = Math.min(cp.scrap, s.r.scrap + v); s.taps++;
    if (hasMod(s, 'override') && done(s, 'archive')) s.r.data = Math.min(cp.data, s.r.data + v * 0.05);
  }

  function build(s, id) {
    const b = B[id];
    if (!b || !unlockedBuild(s, b)) return false;
    if (b.max && (s.b[id] || 0) >= b.max) return false;
    const c = buildCost(s, b);
    if (!canAfford(s, c)) return false;
    pay(s, c); s.b[id] = (s.b[id] || 0) + 1;
    return true;
  }
  // total cost of the next n of one building (n capped by its max)
  function buildCostN(s, b, n) {
    const have = s.b[b.id] || 0;
    if (b.max) n = Math.min(n, b.max - have);
    const out = {};
    for (let i = 0; i < n; i++) { const c = buildCost(Object.assign({}, s, { b: Object.assign({}, s.b, { [b.id]: have + i }) }), b); for (const r in c) out[r] = (out[r] || 0) + c[r]; }
    return out;
  }
  function buildMany(s, id, n) { let k = 0; while (k < n && build(s, id)) k++; return k; }
  function maxAfford(s, b) {
    const sim = { r: Object.assign({}, s.r) }; let k = 0, have = s.b[b.id] || 0;
    while (k < 500 && (!b.max || have + k < b.max)) {
      const c = buildCost(Object.assign({}, s, { b: Object.assign({}, s.b, { [b.id]: have + k }) }), b);
      if (!Object.keys(c).every((r) => sim.r[r] >= c[r])) break;
      for (const r in c) sim.r[r] -= c[r]; k++;
    }
    return k;
  }
  function switchCost(s, t) { if (has(s, 'bellNotes')) return {}; const c = techCost(s, t); const o = {}; const f = s.legacy.perks.rethink ? 1 : 2; for (const r in c) o[r] = c[r] * f; return o; }
  function research(s, id) {
    const t = T[id];
    if (!t || (s.tech[id] && !t.repeat) || !unlockedTech(s, t)) return false;
    const other = exclTaken(s, t);
    const c = other ? switchCost(s, t) : techCost(s, t);
    if (!canAfford(s, c)) return false;
    pay(s, c);
    if (other) { delete s.tech[other.id]; addLog(s, 'Changed course: ' + other.name + ' set aside for ' + t.name + '.'); }
    s.tech[id] = t.repeat ? (s.tech[id] || 0) + 1 : 1;
    addLog(s, 'Research complete: ' + t.name + (t.repeat ? ' level ' + s.tech[id] : '') + '. ' + t.text);
    return true;
  }
  // returns { logs:[...], nameWorld:bool } on success
  function complete(s, id) {
    const p = id === 'wave' ? WAVE_PROJ : P[id];
    if (!p || p.auto || projState(s, p) !== 'open') return null;
    const c = projCost(s, p);
    if (!canAfford(s, c)) return null;
    pay(s, c);
    const out = { logs: [], nameWorld: false, story: p.story, name: p.name };
    if (id === 'wave') {
      const n = nextWave(s);
      s.pop += n; s.wave = (s.wave || 0) + 1;
      out.name = 'Woke ' + n + ' sleepers';
      out.story = WAVE_TEXT[Math.min(WAVE_TEXT.length - 1, s.wave - 2)];
      addLog(s, out.name + '. ' + out.story);
      return out;
    }
    s.proj[id] = s.played || 1;
    if (id === 'wave1') { s.pop += WAVES[0]; s.wave = 1; }
    if (id === 'drive') { s.star.loc = 'drift'; s.r.deut = Math.max(s.r.deut, 150); }
    if (id === 'landing') { s.season = 0; s.seasonT = 0; }
    addLog(s, p.name + (p.deck ? ' restored. ' : ' complete. ') + p.story);
    const l = findLog(s, p.log); if (l) out.logs.push(l);
    out.logs.push(...pathLog(s, id));
    if (p.name_world) out.nameWorld = true;
    return out;
  }
  const WAVE_PROJ = { id: 'wave', name: 'Wake the next wave', act: 3, req: (s) => (done(s, 'wave1') && nextWave(s) > 0 && (freeHousing(s) >= nextWave(s) || ('Needs homes for ' + nextWave(s)))) },
  WAVE_TEXT = [
    'The builders come next. By the end of the week there is a street.',
    'Teachers, cooks, a glassblower. The town gets louder.',
    'A choir forms by accident in the clinic queue.',
    'Families wake together now. Someone plants an orchard.',
    'There are more people awake than asleep.',
    'Nearly everyone. The vault echoes.',
    'The last pods open. Every sleeper is home.'
  ];

  function choosePath(s, p, second) {
    if (!PATHS[p]) return false;
    if (second) { if (!s.legacy.perks.twin || s.path === p) return false; s.path2 = p; }
    else { if (s.path) return false; s.path = p; }
    addLog(s, 'Path chosen: ' + PATHS[p].name + '. ' + PATHS[p].style);
    const l = findLog(s, PATH_LOGS.archive[p]);
    return l ? [l] : [];
  }
  function nameWorld(s, name) {
    name = String(name || '').replace(/[<>]/g, '').trim().slice(0, 24);
    if (!name) return false;
    s.worldName = name;
    addLog(s, 'The world has a name: ' + name + '.');
    return true;
  }

  function idle(s) {
    let used = 0;
    for (const j of JOBS) if (j.kind === 'drone') used += s.jobs[j.id] || 0;
    return s.drones - used - s.away;
  }
  function idlePop(s) {
    let used = 0;
    for (const j of JOBS) if (j.kind === 'pop') used += s.jobs[j.id] || 0;
    return s.pop - used;
  }
  function assign(s, id, n) {
    const j = J[id]; if (!j || !unlockedJob(s, j)) return false;
    const cur = s.jobs[id] || 0;
    const free = j.kind === 'pop' ? idlePop(s) : idle(s);
    if (n > 0) n = Math.min(n, free);
    if (n < 0) n = Math.max(n, -cur);
    if (!n) return false;
    s.jobs[id] = cur + n; return true;
  }

  // ---------------------------------------------------------------- star map actions
  function foldCost(s, id) {
    const x = SYS[id]; let f = has(s, 'predict') ? 0.5 : 1;
    if (has(s, 'bold')) f *= 0.5;
    if (hasTrait(s, 'oldcharts')) f *= 1.25;
    return { deut: Math.ceil(30 * x.ring * f), power: Math.ceil(300 * x.ring * f) };
  }
  function sysOpen(s, id) {
    const x = SYS[id];
    if (x.needs === 'ember' && !s.sites.wreck) return false;
    return true;
  }
  function canFold(s, id) {
    const x = SYS[id];
    if (!x || !done(s, 'drive') || s.star.loc === id) return 'Already here';
    if (!sysOpen(s, id)) return 'Not on any chart yet';
    if (!s.star.known[id]) return 'Scout it with a probe first';
    if (x.ring > foldRange(s)) return 'Out of fold range';
    if (x.needs === 'shield' && !done(s, 'shield')) return 'Needs the shield ring';
    return true;
  }
  function fold(s, id) {
    if (canFold(s, id) !== true) return false;
    const c = foldCost(s, id);
    if (!canAfford(s, c)) return false;
    pay(s, c); s.star.loc = id; s.stats.folds = (s.stats.folds || 0) + 1;
    addLog(s, 'Folded to ' + sysName(s, id) + '. ' + SYS[id].kind + '.');
    return true;
  }
  function claimCost(s, id) { const x = SYS[id]; return { alloy: 500 * x.ring, power: 500 * x.ring }; }
  function claim(s, id) {
    if (s.star.loc !== id || s.star.claimed[id] || SYS[id].type === 'home') return false;
    const c = claimCost(s, id);
    if (!canAfford(s, c)) return false;
    pay(s, c); s.star.claimed[id] = 1;
    addLog(s, sysName(s, id) + ' claimed. Outposts can be built for it now.');
    return true;
  }
  const PROBE_COST = { alloy: 100, circuits: 20 };
  function makeProbe(s) {
    if (!done(s, 'probebay') || !canAfford(s, PROBE_COST)) return false;
    pay(s, PROBE_COST); s.star.probes++; return true;
  }
  function probeTime(s, id) {
    let t = 150 * SYS[id].ring * veteran(s);
    if (has(s, 'probeauto')) t /= 2;
    if (flag(s, 'lq1Home')) t *= 0.7;
    if (has(s, 'fastprobe')) t /= 2;
    if (has(s, 'bold')) t *= 0.7;
    if (hasMod(s, 'array')) t *= 0.75;
    if (hasTrait(s, 'swift')) t *= 0.7;
    return t;
  }
  function canProbe(s, id) {
    const x = SYS[id];
    if (!x || s.star.known[id]) return 'Already scouted';
    if (!sysOpen(s, id)) return 'Not on any chart yet';
    if (s.star.flights.some((f) => f.sys === id)) return 'Probe on the way';
    if (x.ring > foldRange(s) + 1) return 'Too far for a probe';
    if (s.star.probes < 1) return 'Build a probe first';
    return true;
  }
  function launchProbe(s, id) {
    if (canProbe(s, id) !== true) return false;
    s.star.probes--; s.star.flights.push({ sys: id, end: s.played + probeTime(s, id) });
    return true;
  }
  // every world founded makes the crew quicker at the Drift's slow work
  function veteran(s) { return Math.max(0.5, 1 - 0.1 * (s.legacy.worlds || []).length); }
  function siteDur(s, site) {
    let d = site.dur * veteran(s); if (has(s, 'steady')) d /= 2; if (has(s, 'fastprobe')) d *= 0.75;
    if (has(s, 'careful')) d *= 0.75; if (hasMod(s, 'teamkit')) d *= 0.7; if (hasTrait(s, 'swift')) d *= 0.7;
    return d;
  }
  function teamBoost(s) { let b = 1; if (has(s, 'steady')) b *= 1.5; if (has(s, 'minds')) b *= 1.5; if (has(s, 'kits')) b *= 1.25; if (hasMod(s, 'teamkit')) b *= 1.25; return b; }
  function canSend(s, id) {
    const site = SITE[id];
    if (!site) return 'Unknown';
    if (s.star.loc !== site.sys) return 'The ship must be at ' + sysName(s, site.sys);
    if (site.once && s.sites[id]) return 'Done';
    if (site.req && !site.req(s)) return 'Not yet';
    if (s.star.missions.some((m) => m.site === id)) return 'Team already out';
    if (idle(s) < site.drones) return 'Needs ' + site.drones + ' idle drones';
    return true;
  }
  function sendTeam(s, id) {
    if (canSend(s, id) !== true) return false;
    const site = SITE[id];
    s.away += site.drones;
    s.star.missions.push({ site: id, end: s.played + siteDur(s, site), drones: site.drones });
    return true;
  }
  function visibleSites(s) {
    return SITES.filter((x) => s.star.known[x.sys] && (!x.once || !s.sites[x.id]) && (!x.req || x.req(s)));
  }

  // ---------------------------------------------------------------- prestige
  function legacyEarned(s) {
    let n = 0;
    n += DECKS.filter((d) => s.proj[d.id]).length;
    n += PROJ.filter((p) => p.act === 2 && s.proj[p.id]).length * 2;
    n += Object.keys(s.star.claimed).length * 3;
    n += Math.floor(s.pop / 100) * 2;
    n += PROJ.filter((p) => p.act === 3 && s.proj[p.id]).length * 5;
    if (s.proj.beacon) n += 50;
    n += Math.floor(Object.values(s.b).reduce((a, x) => a + x, 0) / 40) + 2 * refineLevels(s);
    if (s.played < 5 * 3600) n += Math.floor((5 * 3600 - s.played) / 360);
    if (s.challenge && CHAL[s.challenge]) n = Math.floor(n * (1 + CHAL[s.challenge].bonus));
    n = Math.floor(n * (1 + 0.25 * chorusLv(s, 'resonance')));
    return n;
  }
  function canLaunch(s) { return done(s, 'arkfoundry'); }
  function launch(s, now) {
    if (!canLaunch(s)) return null;
    const lg = JSON.parse(JSON.stringify(s.legacy));
    const earned = legacyEarned(s);
    lg.points += earned; lg.earned += earned; lg.runs = (lg.runs || 0) + 1;
    lg.worlds = (lg.worlds || []).concat([{ name: s.worldName || 'Unnamed', pop: s.pop, path: s.path, biome: s.biome, challenge: s.challenge || null, time: Math.round(s.played), earned }]);
    if (s.challenge) { lg.chals = lg.chals || {}; lg.chals[s.challenge] = 1; }
    lg.best = Math.min(lg.best || Infinity, Math.round(s.played));
    const n = newGame(now, lg, s.codex);
    addLog(n, 'The seed ark folds out of orbit with M-0 aboard. Behind it, ' + (s.worldName || 'the colony') + ' keeps the lights on. Ahead, another derelict drifts in the dark.');
    return { state: n, earned };
  }
  function buyPerk(s, id) {
    const p = PERKS.find((x) => x.id === id); if (!p) return false;
    const lv = s.legacy.perks[id] || 0;
    const pc = perkCost(s, p);
    if (lv >= (p.max || 1) || s.legacy.points < pc) return false;
    s.legacy.points -= pc; s.legacy.perks[id] = lv + 1;
    if (id === 'oldfirm' || id === 'memory' || id === 'charted' || id === 'headstart') {
      // take effect now where it makes sense
      if (id === 'memory') { s.tech.sort = 1; s.tech.routing = 1; s.tech.compress = 1; }
      if (id === 'charted') SYSTEMS.filter((x) => x.ring === 1).forEach((x) => { s.star.known[x.id] = 1; });
    }
    return true;
  }

  // ---------------------------------------------------------------- simulation
  function powerDraw(s) {
    let d = (has(s, 'heat') ? 0.75 : 1) * (has(s, 'overclock') ? 1.2 : 1);
    if (hasMod(s, 'overrig')) d *= 1.1;
    if (hasTrait(s, 'bighangar')) d *= 1.1;
    return d;
  }
  function choirBonus(s, n) { return has(s, 'choir') ? Math.min(0.4, 0.02 * n) : 0; }
  function tick(s, dt) {
    const m = mults(s);
    const cp = caps(s);
    const draw = powerDraw(s);
    const mor = morale(s);
    const season = SEASONS[s.season];
    const colony = done(s, 'landing');
    const src = [];
    for (const b of BUILD) {
      const n = s.b[b.id] || 0;
      if (!n || !(b.prod || b.use) || !unlockedBuild(s, b)) continue;
      let mm = prodMult(s, m, b);
      if (b.season && colony) mm *= season.food;
      src.push({ prod: b.prod || {}, use: b.use || {}, n, m: mm });
    }
    for (const j of JOBS) {
      const n = s.jobs[j.id] || 0;
      if (!n) continue;
      let mm = prodMult(s, m, j);
      if (j.kind === 'drone') { mm *= (1 + choirBonus(s, n)); src.push({ prod: j.prod, use: Object.assign({ power: DRONE_POWER }, j.use), n, m: mm }); }
      else { mm *= mor; if (j.season) mm *= season.food; src.push({ prod: j.prod, use: Object.assign({}, j.use), n, m: mm }); }
    }
    for (const p of PROJ) if (s.proj[p.id] && p.bonus && p.bonus.prod) src.push({ prod: p.bonus.prod, use: {}, n: 1, m: 1 });
    // colonists eat; winter heating draws power
    if (s.pop > 0) src.push({ prod: {}, use: { food: POP_FOOD * (hasLaw(s, 'rationing') ? 0.75 : 1) * (hasLaw(s, 'feasts') ? 1.3 : 1) }, n: s.pop, m: 1, eat: true });
    if (colony && season.heat) src.push({ prod: {}, use: { power: season.heat }, n: s.pop, m: 1, heat: true });

    let pp = 0, pu = 0;
    for (const x of src) {
      if (x.prod.power) pp += x.prod.power * x.n * x.m;
      if (x.use.power) pu += x.use.power * x.n * (x.heat ? 1 : draw);
    }
    const avail = s.r.power + pp * dt;
    const pf = pu * dt <= avail || pu === 0 ? 1 : Math.max(0, avail / (pu * dt));

    const delta = {}; for (const r of RES) delta[r] = 0;
    delta.power = pp * dt - pu * dt * pf;
    const isConv = (x) => Object.keys(x.use).some((r) => r !== 'power');
    let foodShort = false;
    for (const pass of [false, true]) {
      for (const x of src) {
        if (isConv(x) !== pass) continue;
        let f = x.use.power ? pf : 1;
        if (pass) {
          for (const r in x.use) {
            if (r === 'power') continue;
            const need = x.use[r] * x.n * f * dt;
            const have = Math.max(0, s.r[r] + delta[r]);
            if (need > have) { f *= need > 0 ? have / need : 0; if (x.eat) foodShort = true; }
          }
          for (const r in x.use) if (r !== 'power') delta[r] -= x.use[r] * x.n * f * dt;
        }
        for (const r in x.prod) if (r !== 'power') delta[r] += x.prod[r] * x.n * x.m * f * dt;
      }
    }
    s.starving = foodShort;

    const rates = {};
    for (const r of RES) {
      rates[r] = delta[r] / dt;
      if (delta[r] > 0) s.stats.made[r] = (s.stats.made[r] || 0) + delta[r];
      s.r[r] = Math.min(cp.res[r], Math.max(0, s.r[r] + delta[r]));
    }

    // drones reboot
    if (s.drones < cp.drone && (pp > 0 || s.r.power > 0)) {
      let speed = 30;
      if (has(s, 'firmware')) speed /= 2;
      if (s.legacy.perks.oldfirm) speed /= 2;
      if (onPath(s, 'kin')) speed /= 2;
      if (hasMod(s, 'dronefab')) speed /= 3;
      s.boot += dt / speed;
      while (s.boot >= 1 && s.drones < cp.drone) { s.drones++; s.boot -= 1; }
    } else if (s.drones >= cp.drone) s.boot = 0;

    s.played += dt;
    if (s.buffs && s.buffs.length && s.buffs[0].until <= s.played) s.buffs = s.buffs.filter((x) => x.until > s.played);
    const events = [];

    // probes and away teams
    if (s.star.flights.length) {
      for (const f of s.star.flights.filter((f) => f.end <= s.played)) {
        s.star.known[f.sys] = 1;
        const bonus = 40 * SYS[f.sys].ring * mul(m, 'sensor');
        s.stats.probes = (s.stats.probes || 0) + 1;
        s.r.survey = Math.min(cp.res.survey, s.r.survey + bonus);
        addLog(s, 'Probe report: ' + sysName(s, f.sys) + ', ' + SYS[f.sys].kind.toLowerCase() + '.');
        events.push({ kind: 'probe', sys: f.sys });
      }
      s.star.flights = s.star.flights.filter((f) => f.end > s.played);
    }
    if (s.star.missions.length) {
      for (const ms of s.star.missions.filter((x) => x.end <= s.played)) {
        const site = SITE[ms.site];
        s.away = Math.max(0, s.away - ms.drones);
        const boost = teamBoost(s); s.stats.teams = (s.stats.teams || 0) + 1;
        const got = {};
        for (const r in site.reward) { const v = Math.floor(site.reward[r] * boost); got[r] = v; s.r[r] = Math.min(cp.res[r], s.r[r] + v); }
        if (site.once) s.sites[ms.site] = s.played || 1;
        addLog(s, 'Away team back from ' + site.name.toLowerCase() + ' at ' + sysName(s, site.sys) + '.');
        const l = findLog(s, site.log);
        events.push({ kind: 'mission', site: ms.site, got, log: l });
      }
      s.star.missions = s.star.missions.filter((x) => x.end > s.played);
    }
    // seasons on the colony
    if (colony) {
      s.seasonT += dt;
      while (s.seasonT >= SEASON_LEN) {
        s.seasonT -= SEASON_LEN;
        const was = s.season;
        s.season = (s.season + 1) % 4;
        if (was === 3 && s.pop > 0 && !s.proj.winter) {
          s.proj.winter = s.played;
          addLog(s, 'First winter complete. ' + P.winter.story);
          events.push({ kind: 'milestone', id: 'winter' });
        }
      }
    }
    return { rates, pf, pp, pu, caps: cp, events, morale: mor };
  }

  // Catch up time away in bounded steps. Returns gains and events.
  function catchUp(s, seconds, maxSeconds) {
    seconds = Math.min(seconds, maxSeconds || (s.legacy.perks.longwatch ? 172800 : 86400));
    if (seconds < 1) return null;
    const before = Object.assign({}, s.r), d0 = s.drones;
    const steps = Math.min(20000, Math.ceil(seconds));
    const dt = seconds / steps;
    const events = [];
    s._away = 1;
    try { for (let i = 0; i < steps; i++) events.push(...tick(s, dt).events); } finally { delete s._away; }
    const gain = {};
    for (const r of RES) gain[r] = s.r[r] - before[r];
    return { seconds, gain, drones: s.drones - d0, events };
  }

  const api = {
    RES, RES_INFO, BUILD, JOBS, TECH, PROJ, DECKS, PATHS, SYSTEMS, SITES, LOGS, PERKS, SEASONS, WAVES, B, J, T, P, SYS, SITE,
    SLEEPERS, DRONE_POWER, SEASON_LEN, PROBE_COST, WAVE_PROJ,
    newGame, mults, mul, caps, morale, freeHousing, buildCost, techCost, projCost, waveCost, nextWave, canAfford, overCap,
    nextDeck, act, projState, reqText, done, has, onPath, foldRange, sysName, sysOpen,
    tap, tapValue, build, buildCostN, buildMany, maxAfford, research, complete, choosePath, nameWorld, assign, idle, idlePop,
    foldCost, canFold, fold, claimCost, claim, makeProbe, probeTime, canProbe, launchProbe, canSend, sendTeam, siteDur, visibleSites,
    legacyEarned, canLaunch, launch, buyPerk, tick, catchUp, resVisible, unlockedBuild, unlockedJob, unlockedTech, addLog,
    BIOMES, BIO, BRANCHES, EXCL, MODULES, MOD, LAWS, LAW, LAW_COOLDOWN, TRAITS, TRAIT, EVENTS, EVT, DEEDS,
    CHORUS, CH, CHORUS_AT, chorusLv, chorusCost, everWorlds, canSing, echoesEarned, sing, buyChorus, autoStep, perkCost, CHALLENGES, CHAL, chooseChallenge, prodMult, powerDraw, nextBoost, needsMet, exclTaken, switchCost, slots, hasMod, modCost, install, uninstall, hasLaw, setLaw, hasTrait,
    offerTraits, chooseTrait, maybeEvent, eventCost, eventGain, answerEvent, checkDeeds, deedCount, refineLevels, teamBoost, techCount
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LQ = api;
})(this);
