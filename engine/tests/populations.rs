use phage_engine::model::{bacteria, Dose, Growth, Immunity, Model, Phage, Start, Target, IMMUNE, PHAGE, RESISTANT};
use phage_engine::outcome::{classify, map, phage_doses, Case, Outcome};
use phage_engine::population::simulate;
use phage_engine::theory;
use phage_engine::validation::{mouse_outcome, report};

fn lung() -> Model {
    Model {
        growth: Growth::Logistic { rate: 0.75, capacity: 1e10 },
        dilution: 0.0,
        phage: Phage { adsorption: 5.4e-8, burst: 100.0, latency: 0.0, decay: 0.07, crowding: Some(1.5e7) },
        rival: None,
        immunity: Some(Immunity { kill: 8.2e-8, half_kill: 4.1e7, recruit: 0.97, capacity: 2.4e7, trigger: 1e7 }),
        mutation: 2.85e-8,
        cost: 0.0,
        extinction: 1.0,
    }
}

const INFECTED_LUNG: Start =
    Start { nutrient: 0.0, susceptible: 7.4e7, resistant: 0.0, rival: 0.0, phage: 0.0, immune: 2.7e6 };

#[test]
fn every_check_of_the_report_passes() {
    let checks = report().unwrap();
    assert_eq!(checks.len(), 28);
    for check in &checks {
        assert!(check.passes(), "{}: {} is above {}", check.name, check.error, check.limit);
    }
}

#[test]
fn a_mouse_needs_both_phages_and_white_cells() {
    assert_eq!(mouse_outcome(1.0, 7.4e8).unwrap(), Outcome::Cleared);
    assert_eq!(mouse_outcome(0.0, 7.4e8).unwrap(), Outcome::Resistant);
    assert_eq!(mouse_outcome(1.0, 0.0).unwrap(), Outcome::Persistent);
}

#[test]
fn doses_arrive_on_time_and_add_up() {
    let still = Model {
        growth: Growth::Logistic { rate: 0.0, capacity: 1e10 },
        phage: Phage { adsorption: 0.0, decay: 0.0, ..lung().phage },
        ..lung()
    };
    let run = simulate(&still, &INFECTED_LUNG, &phage_doses(5e6, 2.0, 3.0, 3), 10.0, 11).unwrap();
    let phages = run.column(PHAGE);
    assert_eq!(phages[1], 0.0);
    assert!((phages[4] - 5e6).abs() < 1.0 && (phages[7] - 1e7).abs() < 1.0 && (phages[10] - 1.5e7).abs() < 1.0);
}

#[test]
fn white_cells_stay_between_their_start_and_their_ceiling() {
    let run = simulate(&lung(), &INFECTED_LUNG, &[], 48.0, 200).unwrap();
    assert!(run.states.iter().all(|y| (2.7e6..=2.4e7 * 1.000001).contains(&y[IMMUNE])));
}

#[test]
fn extinction_is_final() {
    let dose = [Dose { time: 2.0, target: Target::Phage, amount: 7.4e8 }];
    let run = simulate(&lung(), &INFECTED_LUNG, &dose, 96.0, 400).unwrap();
    let gone = run.sterile_at.unwrap();
    assert!((14.0..18.0).contains(&gone), "bacteria gone after {gone} h");
    for (time, state) in run.times.iter().zip(&run.states) {
        assert_eq!(bacteria(state) == 0.0, *time >= gone, "at {time} h");
    }
}

#[test]
fn resistance_from_the_start_defeats_the_phages() {
    let start = Start { susceptible: 3.7e7, resistant: 3.7e7, ..INFECTED_LUNG };
    let run = simulate(&lung(), &start, &phage_doses(7.4e8, 2.0, 0.0, 1), 96.0, 100).unwrap();
    assert_eq!(classify(&run, 1.0), Outcome::Resistant);
    assert!(run.last()[RESISTANT] > 1e9);
}

#[test]
fn a_map_agrees_with_single_runs() {
    let cases: Vec<Case> = [2.0, 40.0]
        .iter()
        .map(|first| Case { model: lung(), start: INFECTED_LUNG, doses: phage_doses(7.4e8, *first, 0.0, 1) })
        .collect();
    let found = map(&cases, 96.0).unwrap();
    for (case, (outcome, when)) in cases.iter().zip(&found) {
        let run = simulate(&case.model, &case.start, &case.doses, 96.0, 97).unwrap();
        assert_eq!(classify(&run, 1.0), *outcome);
        if let Some(gone) = run.sterile_at {
            assert!((gone - when).abs() < 0.05);
        }
    }
}

#[test]
fn the_white_cell_limit_matches_rabbit_skin() {
    let critical = theory::critical_immune_density(&lung()).unwrap();
    assert!((7.6e6..1.0e7).contains(&critical), "Li et al. measured about 7.7e6 per ml, the model gives {critical}");
}

#[test]
fn phages_cannot_beat_diffusion() {
    let limit = theory::diffusion_limit(1.0);
    assert!((2.0e-9..1.0e-8).contains(&(limit / 60.0)));
}

#[test]
fn impossible_numbers_are_refused() {
    let broken = [
        Model { dilution: f64::NAN, ..lung() },
        Model { mutation: 1.5, ..lung() },
        Model { growth: Growth::Logistic { rate: 0.75, capacity: 0.0 }, ..lung() },
        Model { phage: Phage { burst: -3.0, ..lung().phage }, ..lung() },
    ];
    for model in broken {
        assert!(simulate(&model, &INFECTED_LUNG, &[], 10.0, 10).is_err());
    }
    let negative = Start { susceptible: -1.0, ..INFECTED_LUNG };
    assert!(simulate(&lung(), &negative, &[], 10.0, 10).is_err());
}
