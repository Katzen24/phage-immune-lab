use phage_engine::drop::{simulate, Medium, Settings, VOLUME_ML};
use phage_engine::model::{Growth, Immunity, Model, Phage};
use phage_engine::render::drop_picture;
use phage_engine::scene::{scene_picture, Scene};

fn brightest(pixels: &[u8]) -> u8 {
    pixels.iter().copied().max().unwrap()
}

#[test]
fn a_drop_with_bacteria_is_brighter_than_an_empty_one() {
    let model = Model {
        growth: Growth::Logistic { rate: 1.6, capacity: 300.0 / VOLUME_ML },
        dilution: 0.0,
        phage: Phage { adsorption: 0.0, burst: 50.0, latency: 0.4, decay: 0.0, crowding: None },
        rival: None,
        immunity: Some(Immunity { kill: 0.0, half_kill: 1e7, recruit: 0.0, capacity: 0.0, trigger: 1.0 }),
        mutation: 0.0,
        cost: 0.0,
        extinction: 0.0,
    };
    let picture = |bacteria| {
        let settings = Settings {
            medium: Medium::Liquid,
            hunting: false,
            bacteria,
            resistant: 0,
            rivals: 0,
            phages: 0,
            neutrophils: 0,
            food: 0.0,
            clustered: false,
            phage_time: 0.0,
            duration: 0.1,
            frames: 2,
            seed: 1,
        };
        drop_picture(&simulate(&model, &settings, &[]).unwrap(), 0, 200, 140).bytes()
    };
    let (empty, full) = (picture(0), picture(80));
    assert_eq!(empty.len(), 3 * 200 * 140);
    assert!(brightest(&full) > brightest(&empty) + 60);
}

#[test]
fn an_infected_lining_turns_orange_and_a_healthy_one_does_not() {
    let lining = |sick, dead| {
        let scene = Scene::Airway { sick, dead, virus: 0.0, guards: 0.0, floor: 1.0 };
        scene_picture(&scene, 300, 200).bytes()
    };
    let orange = |bytes: Vec<u8>| bytes.chunks_exact(3).filter(|pixel| pixel[0] > 150 && pixel[2] < 90).count();
    assert_eq!(orange(lining(0.0, 0.0)), 0);
    assert!(orange(lining(1.0, 0.0)) > 1200);
    assert!(orange(lining(1.0, 1.0)) < orange(lining(1.0, 0.0)));
}

#[test]
fn the_virions_of_a_lining_float_above_the_cells() {
    let bright = |virus: f64| {
        let scene = Scene::Airway { sick: 0.0, dead: 0.0, virus, guards: 0.0, floor: 1.0 };
        let bytes = scene_picture(&scene, 300, 200).bytes();
        let gold = |rows: std::ops::Range<usize>| {
            rows.flat_map(|y| (0..300).map(move |x| 3 * (300 * y + x)))
                .filter(|i| bytes[*i] > 150 && bytes[i + 1] > 90 && bytes[i + 2] < 70)
                .count()
        };
        (gold(0..80), gold(100..180))
    };
    assert_eq!(bright(0.0), (0, 0));
    let (above, below) = bright(1e6);
    assert!(above > 20);
    assert_eq!(below, 0);
}
