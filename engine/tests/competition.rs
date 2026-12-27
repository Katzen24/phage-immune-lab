use phage_engine::drop::{self, Medium, Settings};
use phage_engine::model::{Growth, Model, Rival, Start, NUTRIENT, RIVAL, SUSCEPTIBLE};
use phage_engine::population::simulate;
use phage_engine::theory;
use phage_engine::validation::two_species;

fn even_start() -> Start {
    Start { nutrient: 0.5, susceptible: 1e4, rival: 1e4, ..Default::default() }
}

#[test]
fn the_hungrier_species_wins_at_a_slow_flow() {
    let model = two_species(0.2);
    assert_eq!(theory::winner(&model), Some(theory::Side::Rival));
    let end = *simulate(&model, &even_start(), &[], 2000.0, 400).unwrap().last();
    let crop = 5e5 * (0.5 - theory::rival_floor(&model).unwrap());
    assert!((end[RIVAL] - crop).abs() / crop < 1e-3, "{} against {crop}", end[RIVAL]);
    assert_eq!(end[SUSCEPTIBLE], 0.0, "the first species should be washed out");
}

#[test]
fn the_faster_species_wins_at_a_fast_flow() {
    let model = two_species(0.42);
    assert_eq!(theory::winner(&model), Some(theory::Side::First));
    let end = *simulate(&model, &even_start(), &[], 2000.0, 400).unwrap().last();
    let crop = 5e5 * (0.5 - theory::nutrient_at_rest(&model).unwrap());
    assert!((end[SUSCEPTIBLE] - crop).abs() / crop < 1e-3, "{} against {crop}", end[SUSCEPTIBLE]);
    assert_eq!(end[RIVAL], 0.0);
}

#[test]
fn a_species_alone_leaves_exactly_its_own_food_behind() {
    let model = two_species(0.2);
    let alone = Start { rival: 0.0, ..even_start() };
    let end = *simulate(&model, &alone, &[], 2000.0, 400).unwrap().last();
    let floor = theory::nutrient_at_rest(&model).unwrap();
    assert!((end[NUTRIENT] - floor).abs() / floor < 1e-6, "{} against {floor}", end[NUTRIENT]);
}

#[test]
fn two_poisons_let_whoever_starts_bigger_win() {
    let rival = Rival {
        growth: Growth::Monod { rate: 0.7726, half: 0.0727, cells_per_unit: 5e5, supply: 0.5 },
        poisons: 1e-9,
        poisoned: 1e-9,
    };
    let model = Model { rival: Some(rival), ..two_species(0.2) };
    for (susceptible, rival_start, first_ahead) in [(1e6, 1e4, true), (1e4, 1e6, false)] {
        let start = Start { nutrient: 0.5, susceptible, rival: rival_start, ..Default::default() };
        let end = *simulate(&model, &start, &[], 1000.0, 400).unwrap().last();
        assert_eq!(end[SUSCEPTIBLE] > end[RIVAL], first_ahead, "{end:?}");
    }
}

#[test]
fn a_rival_in_the_drop_divides_at_its_own_pace() {
    let model = Model {
        growth: Growth::Logistic { rate: 0.75, capacity: 1e12 },
        rival: Some(Rival { growth: Growth::Logistic { rate: 0.25, capacity: 1e12 }, poisons: 0.0, poisoned: 0.0 }),
        ..phage_engine::validation::quiet()
    };
    let settings = Settings {
        medium: Medium::Liquid,
        hunting: false,
        bacteria: 40,
        resistant: 0,
        rivals: 40,
        phages: 0,
        neutrophils: 0,
        food: 0.0,
        clustered: false,
        phage_time: 0.0,
        duration: 4.0,
        frames: 20,
        seed: 7,
    };
    let film = drop::simulate(&model, &settings, &[]).unwrap();
    let first = film.susceptible.last().copied().unwrap();
    let rival = film.rival.last().copied().unwrap();
    assert!(first > 1.8 * rival, "{first} against {rival}");
}
