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
    { id: 'library', name: 'Library', group: 'colony', req: (s) => done(s, 'charter'), cost: { stone: 2000, timber: 2000 }, k: 1.15, prod: { knowledge: 0.3 }, cap: { knowledge: 3000 }, tag: 'know', text: 'Every book the ship carried, and new ones.' },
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

  // ---------------------------------------------------------------- research
  const pathReq = (p, extra) => (s) => onPath(s, p) && (!extra || extra(s));
  const TECH = [
    // Act 1 (data)
    { id: 'sort', name: 'Sorting protocols', act: 1, req: (s) => done(s, 'archive'), cost: { data: 30 }, mult: { salvage: 0.4 }, text: 'All salvage +40%.' },
    { id: 'routing', name: 'Power routing', act: 1, req: (s) => done(s, 'archive'), cost: { data: 45 }, mult: { cell: 0.5, line: 0.5 }, text: 'Fuel cells and linemen +50%.' },
    { id: 'firmware', name: 'Drone firmware', act: 1, req: (s) => done(s, 'archive'), cost: { data: 60 }, text: 'Drones reboot twice as fast.' },
    { id: 'compress', name: 'Compression', act: 1, req: (s) => done(s, 'archive'), cost: { data: 80 }, text: 'Cargo racks hold 50% more.' },
    { id: 'arc', name: 'Arc furnaces', act: 1, req: (s) => done(s, 'foundry'), cost: { data: 110 }, mult: { smelt: 0.5 }, text: 'Smelters work 50% faster.' },
    { id: 'deep', name: 'Deep archive', act: 1, req: (s) => done(s, 'foundry'), cost: { data: 140 }, mult: { archive: 0.5 }, text: 'Archives +50% data and storage.' },
    { id: 'saws', name: 'Thermal saws', act: 1, req: (s) => done(s, 'ice'), cost: { data: 180 }, mult: { ice: 0.5 }, text: 'Ice +50%.' },
    { id: 'tandem', name: 'Tandem cradles', act: 1, req: (s) => done(s, 'fab'), cost: { data: 240, alloy: 200 }, text: 'Room for 3 more drones.' },
    { id: 'microfab', name: 'Microfabrication', act: 1, req: (s) => done(s, 'fab'), cost: { data: 260, circuits: 10 }, mult: { fab: 0.5 }, text: 'Circuits +50%.' },
    { id: 'heat', name: 'Heat recovery', act: 1, req: (s) => done(s, 'life'), cost: { data: 350, circuits: 20 }, text: 'All power draw 25% lower.' },
    { id: 'reactorTheory', name: 'Reactor theory', act: 1, req: (s) => done(s, 'life'), cost: { data: 350, circuits: 30 }, text: 'Needed to restore the reactor.', key: true },
    { id: 'magnet', name: 'Magnetic salvage', act: 1, req: (s) => done(s, 'cryo'), cost: { data: 500, alloy: 600 }, mult: { salvage: 0.6, smelt: 0.25 }, text: 'Salvage +60%, smelters +25%.' },
    { id: 'starcharts', name: 'Star charts', act: 1, req: (s) => done(s, 'reactor'), cost: { data: 700, circuits: 100 }, text: 'Needed to restore the bridge.', key: true },
    { id: 'fold', name: 'Fold mathematics', act: 1, req: (s) => done(s, 'bridge'), cost: { data: 1000, circuits: 180 }, text: 'Needed to light the fold drive.', key: true },
    // Act 2 (survey data)
    { id: 'cargo', name: 'Cargo spine', act: 2, req: (s) => done(s, 'sensor'), cost: { survey: 120 }, text: 'Unlocks cargo pods: huge storage for ship resources.' },
    { id: 'foldA', name: 'Fold calibration', act: 2, req: (s) => done(s, 'sensor'), cost: { survey: 150 }, text: 'Fold range reaches the second ring.', key: true },
    { id: 'deepscan', name: 'Deep scanning', act: 2, req: (s) => done(s, 'sensor'), cost: { survey: 220 }, mult: { sensor: 0.5 }, text: 'Survey data +50%.' },
    { id: 'probeauto', name: 'Probe autonomy', act: 2, req: (s) => done(s, 'probebay'), cost: { survey: 260 }, text: 'Probes travel twice as fast.' },
    { id: 'skimtune', name: 'Skimmer tuning', act: 2, req: (s) => claimedAny(s, 'giant'), cost: { survey: 300 }, mult: { deut: 0.5 }, text: 'Deuterium +50%.' },
    { id: 'crawltune', name: 'Crawler tuning', act: 2, req: (s) => claimedAny(s, 'belt'), cost: { survey: 400 }, mult: { metal: 0.5 }, text: 'Rare metals +50%.' },
    { id: 'shielding', name: 'Radiation shielding', act: 2, req: (s) => has(s, 'foldA'), cost: { survey: 600, metal: 300 }, text: 'Needed to build the shield ring.', key: true },
    { id: 'foldB', name: 'Fold harmonics', act: 2, req: (s) => has(s, 'foldA') && !!s.sites.buoy2, cost: { survey: 800, deut: 300 }, text: 'Fold range reaches the third ring.', key: true },
    { id: 'geneseq', name: 'Gene sequencing', act: 2, req: (s) => s.r.samples > 0 || done(s, 'genelab'), cost: { survey: 700, samples: 60 }, text: 'Needed to build the gene lab.', key: true },
    { id: 'foldC', name: 'Long fold', act: 2, req: (s) => has(s, 'foldB') && !!s.sites.wreck, cost: { survey: 1500, exotics: 15 }, text: 'Fold range reaches the new world.', key: true },
    { id: 'landerTech', name: 'Lander design', act: 2, req: (s) => done(s, 'hangar2'), cost: { survey: 2000, exotics: 30 }, text: 'Needed to build the lander bay.', key: true },
    // Act 3 (knowledge)
    { id: 'rotation', name: 'Crop rotation', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 200 }, mult: { food: 0.4 }, text: 'Food +40%.' },
    { id: 'tools', name: 'Hand tools', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 250 }, mult: { timber: 0.4, stone: 0.4 }, text: 'Timber and stone +40%.' },
    { id: 'masonry', name: 'Masonry', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 400 }, text: 'Unlocks stone houses for 60.' },
    { id: 'remedies', name: 'Remedies', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 500 }, mult: { med: 0.5 }, text: 'Medicine +50%.' },
    { id: 'schooling', name: 'Schooling', act: 3, req: (s) => done(s, 'wave1'), cost: { knowledge: 600 }, mult: { know: 0.5 }, text: 'Knowledge +50%.' },
    { id: 'festivals', name: 'Festivals', act: 3, req: (s) => done(s, 'memorial'), cost: { knowledge: 800 }, text: 'Morale +10%.' },
    { id: 'geothermal', name: 'Geothermal', act: 3, req: (s) => done(s, 'harvest'), cost: { knowledge: 1200 }, text: 'Unlocks geothermal taps.' },
    { id: 'lift', name: 'Orbital lift', act: 3, req: (s) => done(s, 'child'), cost: { knowledge: 2500, circuits: 1000 }, mult: { salvage: 1, smelt: 1, fab: 1 }, text: 'The ship\'s machines work twice as hard.' },
    { id: 'arkDesign', name: 'Seed ark design', act: 3, req: (s) => done(s, 'ward'), cost: { knowledge: 5000 }, text: 'Needed to build the ark foundry.', key: true },
    // Path upgrades
    { id: 'overclock', name: 'Overclocking', act: 1, path: 'forge', req: pathReq('forge', (s) => done(s, 'foundry')), cost: { data: 120, alloy: 80 }, mult: { salvage: 0.3, smelt: 0.3, ice: 0.3, fab: 0.3 }, text: 'Machines +30%, power draw +20%.' },
    { id: 'arcForge', name: 'Arc forge', act: 1, path: 'forge', req: pathReq('forge', (s) => done(s, 'fab')), cost: { data: 300, circuits: 40 }, text: 'Unlocks the arc forge: alloy in bulk.' },
    { id: 'lattice', name: 'Fusion lattice', act: 2, path: 'forge', req: pathReq('forge', (s) => done(s, 'reactor')), cost: { data: 600, circuits: 120 }, mult: { reactor: 1 }, text: 'Reactor cells +100%.' },
    { id: 'swarm', name: 'Skimmer swarms', act: 2, path: 'forge', req: pathReq('forge', (s) => claimedAny(s, 'giant')), cost: { survey: 400 }, mult: { deut: 1, metal: 0.5 }, text: 'Deuterium +100%, rare metals +50%.' },
    { id: 'mechfarm', name: 'Machine farming', act: 3, path: 'forge', req: pathReq('forge', (s) => done(s, 'landing')), cost: { knowledge: 400 }, mult: { food: 0.5, timber: 0.3, stone: 0.3 }, text: 'Food +50%, timber and stone +30%.' },
    { id: 'insight', name: 'Insight engine', act: 1, path: 'survey', req: pathReq('survey', (s) => done(s, 'archive')), cost: { data: 70 }, mult: { archive: 1 }, text: 'Archive nodes and archivists +100%.' },
    { id: 'predict', name: 'Predictive folds', act: 2, path: 'survey', req: pathReq('survey', (s) => done(s, 'drive')), cost: { data: 800 }, text: 'Folds cost half as much.' },
    { id: 'baseline', name: 'Long-baseline sensors', act: 2, path: 'survey', req: pathReq('survey', (s) => done(s, 'sensor')), cost: { survey: 150 }, mult: { sensor: 1 }, text: 'Survey data +100%.' },
    { id: 'fastprobe', name: 'Fast probes', act: 2, path: 'survey', req: pathReq('survey', (s) => done(s, 'probebay')), cost: { survey: 200 }, text: 'Probes and away teams take half the time.' },
    { id: 'fieldlab', name: 'Field labs', act: 3, path: 'survey', req: pathReq('survey', (s) => done(s, 'landing')), cost: { knowledge: 300 }, mult: { know: 1, med: 0.3 }, text: 'Knowledge +100%, medicine +30%.' },
    { id: 'choir', name: 'Drone choir', act: 1, path: 'kin', req: pathReq('kin', (s) => done(s, 'archive')), cost: { data: 90 }, text: 'Each job gets 2% better per drone in it, up to +40%.' },
    { id: 'berths', name: 'Spare berths', act: 1, path: 'kin', req: pathReq('kin', (s) => done(s, 'life')), cost: { data: 300, ice: 200 }, text: 'Room for 6 more drones.' },
    { id: 'steady', name: 'Steady hands', act: 2, path: 'kin', req: pathReq('kin', (s) => done(s, 'drive')), cost: { data: 700 }, text: 'Away teams take half the time and bring back 50% more.' },
    { id: 'bedside', name: 'Bedside manner', act: 3, path: 'kin', req: pathReq('kin', (s) => done(s, 'genelab') || done(s, 'landing')), cost: { survey: 500 }, text: 'Waking a wave costs 40% less medicine.' },
    { id: 'kinship', name: 'Kinship', act: 3, path: 'kin', req: pathReq('kin', (s) => done(s, 'wave1')), cost: { knowledge: 400 }, text: 'Morale +20%.' }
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
    { id: 'twin', name: 'Twin paths', cost: 60, text: 'Walk two paths at once in every run.' }
  ];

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
      legacy: legacy || { points: 0, earned: 0, perks: {}, runs: 0, worlds: [] },
      codex: codex || {}
    };
    const pk = s.legacy.perks;
    if (pk.headstart) { s.proj.bay = 1; s.proj.spine = 1; s.r.scrap = 100; s.b.rig = 3; s.b.cell = 3; }
    if (pk.memory) { s.tech.sort = 1; s.tech.routing = 1; s.tech.compress = 1; }
    if (pk.charted) SYSTEMS.filter((x) => x.ring === 1).forEach((x) => { s.star.known[x.id] = 1; });
    return s;
  }

  // ---------------------------------------------------------------- multipliers and caps
  function mults(s) {
    const m = {};
    const add = (k, v) => { m[k] = (m[k] || 0) + v; };
    for (const t of TECH) if (s.tech[t.id] && t.mult) for (const k in t.mult) add(k, t.mult[k]);
    for (const p of PROJ) if (s.proj[p.id] && p.bonus && p.bonus.mult) for (const k in p.bonus.mult) add(k, p.bonus.mult[k]);
    if (onPath(s, 'survey')) add('archive', 0.25);
    if (s.legacy.perks.seedstock) add('food', 0.25);
    if (s.wreck === 'memorial') add('food', 0.25);
    const out = {};
    const world = 1 + 0.05 * (s.legacy.worlds || []).length;
    for (const k in m) out[k] = (1 + m[k]) * world;
    out._world = world;
    return out;
  }
  const mul = (m, tag) => m[tag] || m._world || 1;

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
      if (b.cap) for (const r in b.cap) c[r] += n * b.cap[r] * f;
      if (b.drone) drone += n * b.drone;
      if (b.house) house += n * b.house;
    }
    if (has(s, 'tandem')) drone += 3;
    if (has(s, 'berths')) drone += 6;
    return { res: c, drone, house };
  }
  function freeHousing(s) { return caps(s).house - s.pop; }
  function morale(s) {
    let m = 1;
    for (const p of PROJ) if (s.proj[p.id] && p.bonus && p.bonus.morale) m += p.bonus.morale;
    m += Math.min(10, s.b.commons || 0) * 0.04;
    if (has(s, 'festivals')) m += 0.1;
    if (has(s, 'kinship')) m += 0.2;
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
    for (const r in t.cost) {
      let v = t.cost[r];
      if (onPath(s, 'survey') && (r === 'data' || r === 'survey' || r === 'knowledge')) v *= 0.75;
      out[r] = Math.ceil(v);
    }
    return out;
  }
  function projCost(s, p) {
    if (p.id === 'wave') return waveCost(s);
    const out = {};
    let f = 1;
    if (s.wreck === 'strip' && (p.id === 'lander' || p.id === 'hangar2')) f = 0.6;
    for (const r in p.cost) out[r] = Math.ceil(p.cost[r] * f);
    return out;
  }
  function nextWave(s) { return WAVES[s.wave || 0] || 0; }
  function waveCost(s) {
    const n = nextWave(s);
    let med = Math.ceil(n * 1.2);
    if (has(s, 'bedside')) med = Math.ceil(med * 0.6);
    return { medicine: med, food: n * 8, power: n * 40 };
  }

  const canAfford = (s, c) => { for (const r in c) if ((s.r[r] || 0) < c[r] - 1e-9) return false; return true; };
  const pay = (s, c) => { for (const r in c) s.r[r] -= c[r]; };
  function overCap(s, c) { const cp = caps(s).res; return Object.keys(c).filter((r) => c[r] > cp[r]); }

  // ---------------------------------------------------------------- availability
  const reqOk = (s, x) => { if (!x.req) return true; const v = x.req(s); return v === true; };
  const reqText = (s, x) => { if (!x.req) return ''; const v = x.req(s); return typeof v === 'string' ? v : ''; };
  const unlockedBuild = (s, b) => reqOk(s, b);
  const unlockedJob = (s, j) => reqOk(s, j);
  const unlockedTech = (s, t) => reqOk(s, t);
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
  function tapValue(s) { return (1 + (s.legacy.perks.cutter || 0)) * mul(mults(s), 'salvage'); }
  function tap(s) { s.r.scrap = Math.min(caps(s).res.scrap, s.r.scrap + tapValue(s)); s.taps++; }

  function build(s, id) {
    const b = B[id];
    if (!b || !unlockedBuild(s, b)) return false;
    if (b.max && (s.b[id] || 0) >= b.max) return false;
    const c = buildCost(s, b);
    if (!canAfford(s, c)) return false;
    pay(s, c); s.b[id] = (s.b[id] || 0) + 1;
    return true;
  }
  function research(s, id) {
    const t = T[id];
    if (!t || s.tech[id] || !unlockedTech(s, t)) return false;
    const c = techCost(s, t);
    if (!canAfford(s, c)) return false;
    pay(s, c); s.tech[id] = 1;
    addLog(s, 'Research complete: ' + t.name + '. ' + t.text);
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
    pay(s, c); s.star.loc = id;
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
    let t = 150 * SYS[id].ring;
    if (has(s, 'probeauto')) t /= 2;
    if (has(s, 'fastprobe')) t /= 2;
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
  function siteDur(s, site) { let d = site.dur; if (has(s, 'steady')) d /= 2; if (has(s, 'fastprobe')) d *= 0.75; return d; }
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
    return n;
  }
  function canLaunch(s) { return done(s, 'arkfoundry'); }
  function launch(s, now) {
    if (!canLaunch(s)) return null;
    const lg = JSON.parse(JSON.stringify(s.legacy));
    const earned = legacyEarned(s);
    lg.points += earned; lg.earned += earned; lg.runs = (lg.runs || 0) + 1;
    lg.worlds = (lg.worlds || []).concat([{ name: s.worldName || 'Unnamed', pop: s.pop, path: s.path }]);
    const n = newGame(now, lg, s.codex);
    addLog(n, 'The seed ark folds out of orbit with M-0 aboard. Behind it, ' + (s.worldName || 'the colony') + ' keeps the lights on. Ahead, another derelict drifts in the dark.');
    return { state: n, earned };
  }
  function buyPerk(s, id) {
    const p = PERKS.find((x) => x.id === id); if (!p) return false;
    const lv = s.legacy.perks[id] || 0;
    if (lv >= (p.max || 1) || s.legacy.points < p.cost) return false;
    s.legacy.points -= p.cost; s.legacy.perks[id] = lv + 1;
    if (id === 'oldfirm' || id === 'memory' || id === 'charted' || id === 'headstart') {
      // take effect now where it makes sense
      if (id === 'memory') { s.tech.sort = 1; s.tech.routing = 1; s.tech.compress = 1; }
      if (id === 'charted') SYSTEMS.filter((x) => x.ring === 1).forEach((x) => { s.star.known[x.id] = 1; });
    }
    return true;
  }

  // ---------------------------------------------------------------- simulation
  function choirBonus(s, n) { return has(s, 'choir') ? Math.min(0.4, 0.02 * n) : 0; }
  function tick(s, dt) {
    const m = mults(s);
    const cp = caps(s);
    const draw = (has(s, 'heat') ? 0.75 : 1) * (has(s, 'overclock') ? 1.2 : 1);
    const mor = morale(s);
    const season = SEASONS[s.season];
    const colony = done(s, 'landing');
    const kin = onPath(s, 'kin') ? 1.25 : 1;
    const src = [];
    for (const b of BUILD) {
      const n = s.b[b.id] || 0;
      if (!n || !(b.prod || b.use) || !unlockedBuild(s, b)) continue;
      let mm = mul(m, b.tag);
      if (b.season && colony) mm *= season.food;
      src.push({ prod: b.prod || {}, use: b.use || {}, n, m: mm });
    }
    for (const j of JOBS) {
      const n = s.jobs[j.id] || 0;
      if (!n) continue;
      let mm = mul(m, j.tag);
      if (j.kind === 'drone') { mm *= kin * (1 + choirBonus(s, n)); src.push({ prod: j.prod, use: Object.assign({ power: DRONE_POWER }, j.use), n, m: mm }); }
      else { mm *= mor; if (j.season) mm *= season.food; src.push({ prod: j.prod, use: Object.assign({}, j.use), n, m: mm }); }
    }
    for (const p of PROJ) if (s.proj[p.id] && p.bonus && p.bonus.prod) src.push({ prod: p.bonus.prod, use: {}, n: 1, m: 1 });
    // colonists eat; winter heating draws power
    if (s.pop > 0) src.push({ prod: {}, use: { food: POP_FOOD }, n: s.pop, m: 1, eat: true });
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
      s.r[r] = Math.min(cp.res[r], Math.max(0, s.r[r] + delta[r]));
    }

    // drones reboot
    if (s.drones < cp.drone && (pp > 0 || s.r.power > 0)) {
      let speed = 30;
      if (has(s, 'firmware')) speed /= 2;
      if (s.legacy.perks.oldfirm) speed /= 2;
      if (onPath(s, 'kin')) speed /= 2;
      s.boot += dt / speed;
      while (s.boot >= 1 && s.drones < cp.drone) { s.drones++; s.boot -= 1; }
    } else if (s.drones >= cp.drone) s.boot = 0;

    s.played += dt;
    const events = [];

    // probes and away teams
    if (s.star.flights.length) {
      for (const f of s.star.flights.filter((f) => f.end <= s.played)) {
        s.star.known[f.sys] = 1;
        const bonus = 40 * SYS[f.sys].ring * mul(m, 'sensor');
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
        const boost = has(s, 'steady') ? 1.5 : 1;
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
    for (let i = 0; i < steps; i++) events.push(...tick(s, dt).events);
    const gain = {};
    for (const r of RES) gain[r] = s.r[r] - before[r];
    return { seconds, gain, drones: s.drones - d0, events };
  }

  const api = {
    RES, RES_INFO, BUILD, JOBS, TECH, PROJ, DECKS, PATHS, SYSTEMS, SITES, LOGS, PERKS, SEASONS, WAVES, B, J, T, P, SYS, SITE,
    SLEEPERS, DRONE_POWER, SEASON_LEN, PROBE_COST, WAVE_PROJ,
    newGame, mults, mul, caps, morale, freeHousing, buildCost, techCost, projCost, waveCost, nextWave, canAfford, overCap,
    nextDeck, act, projState, reqText, done, has, onPath, foldRange, sysName, sysOpen,
    tap, tapValue, build, research, complete, choosePath, nameWorld, assign, idle, idlePop,
    foldCost, canFold, fold, claimCost, claim, makeProbe, probeTime, canProbe, launchProbe, canSend, sendTeam, siteDur, visibleSites,
    legacyEarned, canLaunch, launch, buyPerk, tick, catchUp, resVisible, unlockedBuild, unlockedJob, unlockedTech, addLog
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LQ = api;
})(this);
