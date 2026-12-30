use phage_engine::body::{simulate, Body, Exposure, Treatment, SHEDDING, TARGET, VIRUS};
use phage_engine::validation::{influenza, persisting};

const FLU_START: Exposure = Exposure { target: 4e8, shedding: 0.0, virus: 7.5e-2 };

#[test]
fn influenza_peaks_in_the_first_days_and_clears_the_cells() {
    let run = simulate(&influenza(), &FLU_START, 12.0, 600).unwrap();
    assert!((1.0..3.0).contains(&run.peak_day), "peak on day {}", run.peak_day);
    assert!(run.peak > 1e4, "peak {}", run.peak);
    let left = run.last()[TARGET] / FLU_START.target;
    assert!(left < 0.05, "{left} of the cells were left");
}

#[test]
fn a_weak_virus_only_falls() {
    let body = Body { output: 1e-4, ..influenza() };
    assert!(body.reproduction(FLU_START.target) < 1.0);
    let run = simulate(&body, &FLU_START, 10.0, 200).unwrap();
    let virus = run.column(VIRUS);
    assert!(virus.windows(2).all(|pair| pair[1] <= pair[0]), "the virus went up");
}

#[test]
fn blocking_most_of_the_output_lowers_the_peak() {
    let body = Body { treatment: Some(Treatment { day: 0.5, blocks_entry: 0.0, blocks_output: 0.99 }), ..influenza() };
    let treated = simulate(&body, &FLU_START, 12.0, 600).unwrap();
    let plain = simulate(&influenza(), &FLU_START, 12.0, 600).unwrap();
    assert!(treated.peak < 0.2 * plain.peak, "{} against {}", treated.peak, plain.peak);
    assert!(treated.last()[TARGET] > plain.last()[TARGET]);
}

#[test]
fn a_long_infection_settles_at_a_set_point() {
    let run = simulate(&persisting(), &Exposure { target: 10.0, shedding: 0.0, virus: 1e-6 }, 2000.0, 1000).unwrap();
    let end = run.last();
    let late = run.courses[900][VIRUS];
    assert!((end[VIRUS] - late).abs() / end[VIRUS] < 1e-3, "still moving: {late} to {}", end[VIRUS]);
    assert!(end[SHEDDING] > 0.0 && end[TARGET] > 0.0);
    assert!(run.ledger_error() < 1e-6, "ledger off by {}", run.ledger_error());
}

#[test]
fn starting_the_treatment_later_moves_only_what_comes_after() {
    let early = Body { treatment: Some(Treatment { day: 2.0, blocks_entry: 0.9, blocks_output: 0.0 }), ..influenza() };
    let late = Body { treatment: Some(Treatment { day: 6.0, blocks_entry: 0.9, blocks_output: 0.0 }), ..influenza() };
    let first = simulate(&early, &FLU_START, 12.0, 600).unwrap();
    let second = simulate(&late, &FLU_START, 12.0, 600).unwrap();
    assert!(first.peak < second.peak);
    let share = |run: &phage_engine::body::History| run.last()[TARGET] / FLU_START.target;
    assert!(share(&first) > share(&second), "{} against {}", share(&first), share(&second));
}
