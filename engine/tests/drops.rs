use phage_engine::drop::{
    pack_place, simulate, unpack_place, Incident, Medium, Recording, Settings, Tap, HEIGHT, MAP_STRIDE, VOLUME_ML,
    WIDTH,
};
use phage_engine::food::{FoodMap, COLUMNS, ROWS};
use phage_engine::model::{Growth, Immunity, Model, Phage, Target};

fn model(mutation: f64) -> Model {
    Model {
        growth: Growth::Logistic { rate: 1.6636, capacity: 260.0 / VOLUME_ML },
        dilution: 0.0,
        phage: Phage { adsorption: 2.01e-7, burst: 110.0, latency: 25.0 / 60.0, decay: 0.05, crowding: None },
        rival: None,
        immunity: Some(Immunity { kill: 6e-7, half_kill: 3.5e7, recruit: 0.0, capacity: 0.0, trigger: 1e7 }),
        mutation,
        cost: 0.0,
        extinction: 0.0,
    }
}

fn settings(seed: u64) -> Settings {
    Settings {
        medium: Medium::Liquid,
        hunting: true,
        bacteria: 60,
        resistant: 0,
        rivals: 0,
        phages: 8,
        neutrophils: 2,
        food: 0.0,
        clustered: false,
        phage_time: 0.05,
        duration: 1.5,
        frames: 91,
        seed,
    }
}

fn total(film: &Recording, frame: usize) -> f64 {
    film.susceptible[frame] + film.infected[frame] + film.resistant[frame]
}

#[test]
fn the_same_seed_repeats_the_same_film() {
    let film = |seed| simulate(&model(0.0), &settings(seed), &[]).unwrap();
    assert_eq!(film(7).bacteria, film(7).bacteria);
    assert_ne!(film(7).bacteria, film(8).bacteria);
}

#[test]
fn every_bacterium_is_accounted_for_in_every_run() {
    for seed in 0..20 {
        let film = simulate(&model(0.0), &settings(seed), &[]).unwrap();
        let last = film.times.len() - 1;
        assert_eq!(60.0 + film.born as f64, total(&film, last) + film.lysed[last] + film.eaten[last], "seed {seed}");
        let count = |kind: Incident| film.events.iter().filter(|event| event.kind == kind).count() as f64;
        assert_eq!(count(Incident::Burst), film.lysed[last]);
        assert_eq!(count(Incident::Eaten), film.eaten[last]);
    }
}

#[test]
fn frames_hold_as_many_bodies_as_the_counts_say() {
    let film = simulate(&model(0.0), &settings(3), &[]).unwrap();
    let mut before = 0;
    for (frame, end) in film.bacteria_ends.iter().enumerate() {
        assert_eq!((end - before) as f64, total(&film, frame));
        before = *end;
    }
    assert_eq!(before as usize, film.bacteria.len());
    assert_eq!(film.neutrophils.len(), 2 * film.times.len());
}

#[test]
fn a_tap_leaves_the_past_unchanged() {
    let tap = Tap { time: 0.5, target: Target::Immune, x: 40.0, y: 30.0, count: 3 };
    let alone = simulate(&model(0.0), &settings(5), &[]).unwrap();
    let helped = simulate(&model(0.0), &settings(5), &[tap]).unwrap();
    let before = alone.times.iter().filter(|time| **time < 0.5).count();
    let cells = alone.bacteria_ends[before - 1] as usize;
    assert_eq!(alone.bacteria[..cells], helped.bacteria[..cells]);
    assert_eq!(*alone.immune.last().unwrap(), 2.0);
    assert_eq!(*helped.immune.last().unwrap(), 5.0);
}

#[test]
fn mutants_are_never_infected() {
    let film = simulate(&model(0.05), &Settings { neutrophils: 0, duration: 3.0, ..settings(3) }, &[]).unwrap();
    assert!(film.events.iter().any(|event| event.kind == Incident::Mutant));
    let grown = film.resistant.windows(2).all(|pair| pair[1] >= pair[0]);
    assert!(grown, "nothing here can kill a resistant bacterium");
    assert!(*film.resistant.last().unwrap() > 0.0);
}

#[test]
fn a_gel_keeps_the_infection_near_its_centre() {
    let gel = Settings {
        medium: Medium::Gel,
        clustered: true,
        phages: 3,
        neutrophils: 0,
        bacteria: 130,
        duration: 0.9,
        ..settings(1)
    };
    let film = simulate(&model(0.0), &gel, &[]).unwrap();
    let bursts: Vec<f64> = film
        .events
        .iter()
        .filter(|event| event.kind == Incident::Burst)
        .map(|event| (event.x - WIDTH / 2.0).hypot(event.y - HEIGHT / 2.0))
        .collect();
    assert!(!bursts.is_empty());
    let mean = bursts.iter().sum::<f64>() / bursts.len() as f64;
    assert!(mean < 25.0, "bursts happen {mean} micrometres from the centre on average");
}

#[test]
fn places_survive_packing() {
    for (x, y) in [(0.0, 0.0), (12.345, 67.89), (99.99, 69.99)] {
        let (a, b) = unpack_place(pack_place(x, y));
        assert!((a - x).abs() < 0.002 && (b - y).abs() < 0.002);
    }
}

#[test]
fn a_drop_refuses_what_it_cannot_simulate() {
    assert!(simulate(&Model { dilution: 0.2, ..model(0.0) }, &settings(1), &[]).is_err());
    assert!(simulate(&model(0.0), &Settings { food: -1.0, ..settings(1) }, &[]).is_err());
    let negative = Phage { adsorption: -1.0, ..model(0.0).phage };
    assert!(simulate(&Model { phage: negative, ..model(0.0) }, &settings(1), &[]).is_err());
}

const FEEDS: f64 = 5e5 * VOLUME_ML;

fn hungry(seed: u64) -> Recording {
    let sugar = Growth::Monod { rate: 1.6636, half: 0.0727, cells_per_unit: 5e5, supply: 0.0 };
    let alone = Settings { phages: 0, neutrophils: 0, food: 120.0 / FEEDS, duration: 3.0, ..settings(seed) };
    simulate(&Model { growth: sugar, ..model(0.0) }, &alone, &[]).unwrap()
}

#[test]
fn division_stops_when_the_food_is_gone() {
    let runs = 40;
    let mut divided = 0.0;
    for seed in 0..runs {
        let film = hungry(seed);
        assert!(film.food.windows(2).all(|pair| pair[1] <= pair[0]), "food never comes back");
        assert_eq!(*film.food.last().unwrap(), 0.0);
        assert_eq!(film.divided[80], film.divided[90]);
        divided += film.divided[90] / runs as f64;
    }
    assert!((divided - 120.0).abs() < 6.0, "food for 120 divisions gave {divided}");
}

#[test]
fn the_food_map_averages_zero_and_dips_under_the_eaters() {
    let film = hungry(1);
    let map = &film.food_map[..COLUMNS * ROWS];
    assert_eq!(film.food_map.len(), film.times.len().div_ceil(MAP_STRIDE) * COLUMNS * ROWS);
    let size = map.iter().fold(0.0, |a: f64, b| a.max(b.abs()));
    assert!(map.iter().sum::<f64>().abs() < 1e-9 * size * map.len() as f64);
    let under = film.bacteria[..film.bacteria_ends[0] as usize].iter().map(|cell| {
        let (x, y) = unpack_place(cell[1]);
        map[(y / HEIGHT * ROWS as f64) as usize * COLUMNS + (x / WIDTH * COLUMNS as f64) as usize]
    });
    assert!(under.sum::<f64>() < 0.0);
    assert!(size < 0.01 * film.food[0], "sugar spreads far faster than bacteria eat it");
}

#[test]
fn a_burst_names_the_first_phage_it_frees() {
    let film = simulate(&model(0.0), &settings(3), &[]).unwrap();
    let firsts: Vec<u32> = film.events.iter().filter(|e| e.kind == Incident::Burst).map(|e| e.actor).collect();
    assert!(firsts.windows(2).all(|pair| pair[1] - pair[0] == 110));
    assert_eq!(firsts[0], 9);
}

#[test]
fn nothing_crosses_the_walls() {
    let slow = Settings { medium: Medium::Gel, phages: 400, neutrophils: 3, clustered: true, ..settings(4) };
    let film = simulate(&model(0.0), &slow, &[]).unwrap();
    let inside = |(x, y): (f64, f64)| (0.0..=WIDTH).contains(&x) && (0.0..=HEIGHT).contains(&y);
    let mut start = 0;
    let mut before: Vec<(u32, (f64, f64))> = vec![];
    for (frame, &end) in film.phage_ends.iter().enumerate() {
        let now: Vec<(u32, (f64, f64))> =
            film.phages[start..end as usize].iter().map(|p| (p[0], unpack_place(p[1]))).collect();
        assert!(now.iter().all(|(_, place)| inside(*place)), "a phage left the drop in frame {frame}");
        for (id, place) in &now {
            let Some((_, was)) = before.iter().find(|(other, _)| other == id) else { continue };
            let jump = (place.0 - was.0).hypot(place.1 - was.1);
            assert!(jump < 0.25 * WIDTH, "phage {id} jumped {jump:.1} um: the walls are not holding");
        }
        before = now;
        start = end as usize;
    }
    let cells: Vec<(f64, f64)> = film.bacteria.iter().map(|cell| unpack_place(cell[1])).collect();
    assert!(cells.iter().all(|place| inside(*place)), "a bacterium left the drop");
    let immune: Vec<(f64, f64)> = film.neutrophils.iter().map(|cell| unpack_place(cell[1])).collect();
    assert!(immune.iter().all(|place| inside(*place)), "a white cell left the drop");
}

#[test]
fn the_food_map_leaks_nothing_through_the_walls() {
    let mut uptake = vec![0.0; COLUMNS * ROWS];
    for row in [ROWS / 2 - 1, ROWS / 2] {
        for column in [COLUMNS / 2 - 1, COLUMNS / 2] {
            uptake[row * COLUMNS + column] = 1.0;
        }
    }
    let map = FoodMap::shared().settle(&uptake);
    let at = |column: usize, row: usize| map[row * COLUMNS + column];
    let size = map.iter().fold(0.0, |a: f64, b| a.max(b.abs()));
    for row in 0..ROWS {
        for column in 0..COLUMNS {
            let mirrored = at(COLUMNS - 1 - column, ROWS - 1 - row);
            assert!((at(column, row) - mirrored).abs() < 1e-9 * size, "the map is not symmetric");
        }
    }
    let dip = |column: usize, row: usize| {
        let mut alone = vec![0.0; COLUMNS * ROWS];
        alone[row * COLUMNS + column] = 1.0;
        let found = FoodMap::shared().settle(&alone);
        found[row * COLUMNS + column]
    };
    let corner = dip(0, 0);
    let middle = dip(COLUMNS / 2, ROWS / 2);
    assert!(corner < middle, "a wall should hold the hole in the sugar, not let it out");
    assert!((corner / middle - 4.0).abs() < 0.6, "a corner mirrors the eater four times: {corner} against {middle}");
}
