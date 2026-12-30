use phage_engine::epithelium::{
    healthy, infected, simulate, Barrier, Epithelium, Seeding, DEFENCE, DIFFERENTIATED, INFECTED_BASAL, PARABASAL,
    SURFACE, VIRUS,
};

fn skin() -> Epithelium {
    Epithelium {
        basal: 1e3,
        basal_growth: 0.03,
        parabasal_growth: 0.39,
        upper_growth: 0.78,
        basal_factor: 1.5,
        parabasal_factor: 2.0,
        basal_bias: 0.0,
        parabasal_bias: -0.012,
        migration: 0.4,
        shedding: 0.67,
        infection: 1e-10,
        burst: 1e4,
        clearance: 1.18,
        killing: 0.0024,
        immune_growth: 1e-4,
        immune_start: 1.0,
        extinction: 1.0,
        barrier: None,
    }
}

fn seeding() -> Seeding {
    Seeding { basal: 10.0, virus: 0.0 }
}

#[test]
fn healthy_skin_holds_its_layers() {
    let tissue = Epithelium { infection: 0.0, ..skin() };
    let course = simulate(&tissue, &Seeding { basal: 0.0, virus: 0.0 }, 400.0, 401).unwrap();
    let (parabasal, differentiated, surface) = tissue.resting();
    for y in &course.layers {
        assert!((y[PARABASAL] - parabasal).abs() < 1e-6 * parabasal);
        assert!((y[DIFFERENTIATED] - differentiated).abs() < 1e-6 * differentiated);
        assert!((y[SURFACE] - surface).abs() < 1e-6 * surface);
    }
    assert!(parabasal > 0.0 && differentiated > 0.0 && surface > 0.0);
}

#[test]
fn every_infected_cell_is_accounted_for() {
    let course = simulate(&skin(), &seeding(), 900.0, 901).unwrap();
    assert!(course.ledger_error() < 1e-6, "ledger error {}", course.ledger_error());
}

#[test]
fn the_immune_response_ends_a_slow_infection() {
    let course = simulate(&skin(), &seeding(), 3000.0, 3001).unwrap();
    let cleared = course.cleared_at.expect("this infection should end");
    assert!((365.0..3000.0).contains(&cleared), "cleared after {cleared} days");
    assert!(course.peak > 0.0 && course.peak_day > 1.0);
    assert!(course.last()[DEFENCE] > skin().immune_start);
}

#[test]
fn without_killing_the_infection_stays() {
    let course = simulate(&Epithelium { killing: 0.0, ..skin() }, &seeding(), 3000.0, 3001).unwrap();
    assert!(course.cleared_at.is_none());
    assert!(course.last()[INFECTED_BASAL] >= 10.0);
    assert!(course.last()[VIRUS] > 0.0);
}

#[test]
fn virions_reach_fresh_basal_cells() {
    let seed = Seeding { basal: 0.0, virus: 1e8 };
    let course = simulate(&skin(), &seed, 400.0, 401).unwrap();
    assert!(course.last()[INFECTED_BASAL] > 0.0 || infected(course.last()) > 0.0);
    let start = healthy(&course.layers[0], skin().basal);
    assert!(start > skin().basal);
}

#[test]
fn a_barrier_keeps_the_virions_out() {
    let tissue = Epithelium { barrier: Some(Barrier { day: 0.0, blocks_entry: 1.0 }), ..skin() };
    let course = simulate(&tissue, &Seeding { basal: 0.0, virus: 1e9 }, 200.0, 201).unwrap();
    assert_eq!(infected(course.last()), 0.0);
}
