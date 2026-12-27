use phage_engine::drop::{simulate, Medium, Settings, VOLUME_ML};
use phage_engine::model::{Growth, Immunity, Model, Phage};
use phage_engine::render::{chart_picture, drop_picture, Line, SUSCEPTIBLE};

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
fn a_curve_ends_where_the_values_vanish() {
    let times: Vec<f64> = (0..50).map(f64::from).collect();
    let values = times.iter().map(|t| if *t < 25.0 { 1e6 } else { 0.0 }).collect();
    let line = Line { name: "bacteria", colour: SUSCEPTIBLE, values };
    let canvas = chart_picture(&times, &[line], 1.0, 200, 140, false);
    let blue = |from: usize, to: usize| {
        let bytes = canvas.bytes();
        (0..140).flat_map(|y| (from..to).map(move |x| 3 * (200 * y + x))).filter(|i| bytes[i + 2] > 180).count()
    };
    assert!(blue(10, 90) > 60);
    assert_eq!(blue(115, 200), 0);
}
