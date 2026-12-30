use rayon::prelude::*;

use crate::body::{self, Body, Exposure, Treatment, SHEDDING, TARGET, VIRUS};
use crate::drop::{self, Medium, Settings, VOLUME_ML};
use crate::epithelium::{self, Epithelium, Seeding};
use crate::error::EngineError;
use crate::food::{self, FoodMap};
use crate::gillespie::{self, Counts, Setup};
use crate::model::{
    bacteria, Dose, Growth, Immunity, Model, Phage, Rival, Start, Target, BORN, NUTRIENT, PHAGE, RIVAL, SUSCEPTIBLE,
};
use crate::outcome::{classify, Outcome};
use crate::population::simulate;
use crate::theory;

pub struct Check {
    pub group: &'static str,
    pub name: &'static str,
    pub error: f64,
    pub limit: f64,
}

impl Check {
    pub fn passes(&self) -> bool {
        self.error <= self.limit
    }
}

const EQUATIONS: &str = "Equations";
const CHANCE: &str = "Chance";
const COMPETITION: &str = "Competition";
const BODY: &str = "Virus inside a body";
const PUBLISHED: &str = "Published results";
const SKIN: &str = "Virus in the skin and mucosa";
const COLONIES: u64 = 4000;

pub fn quiet() -> Model {
    Model {
        growth: Growth::Logistic { rate: 0.0, capacity: 1e12 },
        dilution: 0.0,
        phage: Phage { adsorption: 0.0, burst: 0.0, latency: 0.0, decay: 0.0, crowding: None },
        immunity: None,
        rival: None,
        mutation: 0.0,
        cost: 0.0,
        extinction: 0.0,
    }
}

pub fn chemostat(supply: f64) -> Model {
    Model {
        growth: Growth::Monod { rate: 0.7726, half: 0.0727, cells_per_unit: 5e5, supply },
        dilution: 0.2,
        phage: Phage { adsorption: 3e-7, burst: 80.0, latency: 0.6, decay: 0.0, crowding: None },
        ..quiet()
    }
}

pub fn mouse_lung(defence: f64) -> Model {
    let immunity = Immunity { kill: 8.2e-8, half_kill: 4.1e7, recruit: 0.97, capacity: 2.4e7 * defence, trigger: 1e7 };
    Model {
        growth: Growth::Logistic { rate: 0.75, capacity: 1e10 },
        phage: Phage { adsorption: 5.4e-8, burst: 100.0, latency: 0.0, decay: 0.07, crowding: Some(1.5e7) },
        immunity: Some(immunity),
        mutation: 2.85e-8,
        extinction: 1.0,
        ..quiet()
    }
}

pub fn two_species(dilution: f64) -> Model {
    let rival = Rival {
        growth: Growth::Monod { rate: 0.45, half: 0.02, cells_per_unit: 5e5, supply: 0.5 },
        poisons: 0.0,
        poisoned: 0.0,
    };
    Model { dilution, rival: Some(rival), extinction: 1.0, ..chemostat(0.5) }
}

pub fn influenza() -> Body {
    Body {
        supply: 0.0,
        renewal: 0.0,
        infection: 3.2e-5,
        eclipse: 4.0,
        death: 5.2,
        output: 4.6e-2,
        clearance: 5.2,
        absorb: false,
        defence: None,
        treatment: None,
        extinction: 0.0,
    }
}

pub fn persisting() -> Body {
    Body {
        supply: 0.17,
        renewal: 0.01,
        infection: 6.5e-4,
        eclipse: 0.0,
        death: 0.39,
        output: 850.0,
        clearance: 3.0,
        absorb: false,
        defence: None,
        treatment: None,
        extinction: 0.0,
    }
}

fn largest(pairs: impl IntoIterator<Item = (f64, f64)>) -> f64 {
    pairs.into_iter().map(|(found, exact)| ((found - exact) / exact).abs()).fold(0.0, f64::max)
}

fn logistic() -> Result<f64, EngineError> {
    let model = Model { growth: Growth::Logistic { rate: 0.75, capacity: 1e10 }, ..quiet() };
    let run = simulate(&model, &Start { susceptible: 1e3, ..Default::default() }, &[], 60.0, 200)?;
    Ok(largest(run.times.iter().zip(&run.states).map(|(t, y)| (y[SUSCEPTIBLE], theory::logistic(1e3, 0.75, 1e10, *t)))))
}

fn nutrient_balance() -> Result<f64, EngineError> {
    let model = Model { dilution: 0.0, ..chemostat(0.0) };
    let start = Start { nutrient: 10.0, susceptible: 1e4, phage: 1.0, ..Default::default() };
    let run = simulate(&model, &start, &[], 30.0, 200)?;
    Ok(largest(run.states.iter().map(|y| (y[NUTRIENT] + y[BORN] / 5e5, 10.0))))
}

fn empty_chemostat() -> Result<f64, EngineError> {
    let model = chemostat(0.5);
    let run = simulate(&model, &Start { nutrient: 0.5, susceptible: 1e4, ..Default::default() }, &[], 400.0, 50)?;
    let bacteria = theory::bacteria_without_phages(&model).unwrap_or(f64::NAN);
    let left = theory::nutrient_at_rest(&model).unwrap_or(f64::NAN);
    Ok(largest([(run.last()[SUSCEPTIBLE], bacteria), (run.last()[NUTRIENT], left)]))
}

fn coexistence() -> Result<f64, EngineError> {
    let model = chemostat(0.07);
    let start = Start { nutrient: 0.07, susceptible: 1e4, phage: 1e4, ..Default::default() };
    let run = simulate(&model, &start, &[], 4000.0, 50)?;
    Ok(largest([(run.last()[SUSCEPTIBLE], theory::proliferation_threshold(&model).unwrap_or(f64::NAN))]))
}

fn one_step_growth() -> Result<f64, EngineError> {
    let model = Model { phage: chemostat(0.0).phage, ..quiet() };
    let run = simulate(&model, &Start { susceptible: 1e8, phage: 1e3, ..Default::default() }, &[], 1.1, 50)?;
    let waiting = run.infected().last().copied().unwrap_or(0.0);
    let caught = 1e8 - run.last()[SUSCEPTIBLE];
    Ok(largest([(run.last()[PHAGE] + 80.0 * waiting, 1e3 + 79.0 * caught)]))
}

fn predator_prey() -> Result<f64, EngineError> {
    let (rate, attack, burst, decay) = (0.5, 1e-7, 51.0, 0.4);
    let phage = Phage { adsorption: attack, burst, latency: 0.0, decay, crowding: None };
    let model = Model { growth: Growth::Logistic { rate, capacity: 1e300 }, phage, ..quiet() };
    let run = simulate(&model, &Start { susceptible: 2e5, phage: 2e6, ..Default::default() }, &[], 200.0, 400)?;
    let constant = |s: f64, p: f64| (burst - 1.0) * attack * s - decay * s.ln() + attack * p - rate * p.ln();
    Ok(largest(run.states.iter().map(|y| (constant(y[SUSCEPTIBLE], y[PHAGE]), constant(2e5, 2e6)))))
}

fn mouse_start(defence: f64) -> Start {
    Start { susceptible: 7.4e7, immune: 2.7e6 * defence, ..Default::default() }
}

fn ledger() -> Result<f64, EngineError> {
    let dose = [Dose { time: 2.0, target: Target::Phage, amount: 7.4e8 }];
    let lung = simulate(&mouse_lung(1.0), &mouse_start(1.0), &dose, 96.0, 100)?.ledger_error();
    let vessel = Start { nutrient: 0.1, susceptible: 1e4, phage: 1e4, ..Default::default() };
    Ok(lung.max(simulate(&chemostat(0.1), &vessel, &[], 300.0, 100)?.ledger_error()))
}

fn colony(model: &Model, founders: u32, duration: f64, seed: u64) -> Counts {
    let start = Counts { susceptible: founders, ..Default::default() };
    gillespie::run(model, &Setup { volume: 1.0, start, food: None, doses: &[] }, &[duration], seed)[0]
}

fn colonies(model: &Model, founders: u32, duration: f64, measure: impl Fn(Counts) -> f64 + Sync) -> f64 {
    let total: f64 = (0..COLONIES).into_par_iter().map(|seed| measure(colony(model, founders, duration, seed))).sum();
    total / COLONIES as f64
}

fn free_growth(dilution: f64, mutation: f64) -> Model {
    Model { growth: Growth::Logistic { rate: 1.0, capacity: 1e300 }, dilution, mutation, ..quiet() }
}

fn mean_growth() -> f64 {
    largest([(colonies(&free_growth(0.0, 0.0), 20, 2.0, |c| c.susceptible as f64), 20.0 * 2f64.exp())])
}

fn dying_out() -> f64 {
    let (death, duration) = (0.7, 14.0);
    let found = colonies(&free_growth(death, 0.0), 3, duration, |c| (c.susceptible == 0) as u8 as f64);
    let growth = ((1.0 - death) * duration).exp();
    (found - (death * (growth - 1.0) / (growth - death)).powi(3)).abs()
}

fn luria_delbruck() -> f64 {
    let (mutation, duration) = (0.005, 5.0);
    let found = colonies(&free_growth(0.0, mutation), 1, duration, |c| (c.resistant == 0) as u8 as f64);
    let shrink = (-duration).exp();
    (found - shrink / (1.0 - (1.0 - shrink) * (1.0 - mutation))).abs()
}

fn drop_against_equations(phages: u32, neutrophils: u32, runs: u64) -> Result<f64, EngineError> {
    let immunity = Immunity { kill: 6e-7, half_kill: 3.5e7, recruit: 0.0, capacity: 0.0, trigger: 1.0 };
    let adsorption = if phages > 0 { 2e-8 } else { 0.0 };
    let model = Model {
        growth: Growth::Logistic { rate: 1.6636, capacity: 300.0 / VOLUME_ML },
        phage: Phage { adsorption, burst: 40.0, latency: 0.4, decay: 0.5, crowding: None },
        immunity: (neutrophils > 0).then_some(immunity),
        ..quiet()
    };
    let films: Vec<drop::Recording> = (0..runs)
        .into_par_iter()
        .map(|seed| {
            let settings = Settings {
                medium: Medium::Liquid,
                hunting: false,
                bacteria: 100,
                resistant: 0,
                rivals: 0,
                phages,
                neutrophils,
                food: 0.0,
                clustered: false,
                phage_time: 0.0,
                duration: 1.0,
                frames: 7,
                seed,
            };
            drop::simulate(&model, &settings, &[])
        })
        .collect::<Result<_, EngineError>>()?;
    let density = |count: u32| count as f64 / VOLUME_ML;
    let start =
        Start { susceptible: density(100), phage: density(phages), immune: density(neutrophils), ..Default::default() };
    let curve = simulate(&model, &start, &[], 1.0, 7)?;
    let gaps = curve.states.iter().enumerate().map(|(i, y)| {
        let mean = films.iter().map(|film| film.susceptible[i] + film.infected[i]).sum::<f64>() / runs as f64;
        (mean - bacteria(y) * VOLUME_ML).abs() / 100.0
    });
    Ok(gaps.fold(0.0, f64::max))
}

fn shared_food(runs: u64) -> Result<f64, EngineError> {
    let sugar = |rate, half| Growth::Monod { rate, half, cells_per_unit: 5e5, supply: 0.0 };
    let rival = Rival { growth: sugar(1.0, 0.02), poisons: 0.0, poisoned: 0.0 };
    let model = Model { growth: sugar(1.6636, 0.0727), rival: Some(rival), ..quiet() };
    let food = 200.0 / (5e5 * VOLUME_ML);
    let films: Vec<drop::Recording> = (0..runs)
        .into_par_iter()
        .map(|seed| {
            let settings = Settings {
                medium: Medium::Liquid,
                hunting: false,
                bacteria: 60,
                resistant: 0,
                rivals: 60,
                phages: 0,
                neutrophils: 0,
                food,
                clustered: false,
                phage_time: 0.0,
                duration: 1.5,
                frames: 10,
                seed,
            };
            drop::simulate(&model, &settings, &[])
        })
        .collect::<Result<_, EngineError>>()?;
    let start = Start { nutrient: food, susceptible: 60.0 / VOLUME_ML, rival: 60.0 / VOLUME_ML, ..Default::default() };
    let curve = simulate(&model, &start, &[], 1.5, 10)?;
    let gaps = curve.states.iter().enumerate().flat_map(|(i, y)| {
        let mean = |values: fn(&drop::Recording) -> &Vec<f64>| {
            films.iter().map(|film| values(film)[i]).sum::<f64>() / runs as f64
        };
        [
            (mean(|film| &film.susceptible) - y[SUSCEPTIBLE] * VOLUME_ML).abs() / 320.0,
            (mean(|film| &film.rival) - y[RIVAL] * VOLUME_ML).abs() / 320.0,
            (mean(|film| &film.food) - y[NUTRIENT]).abs() / food,
        ]
    });
    Ok(gaps.fold(0.0, f64::max))
}

fn diffusing_food() -> f64 {
    let wave = std::f64::consts::TAU * 2.0 / drop::WIDTH;
    let ripple =
        |index: usize| (wave * ((index % food::COLUMNS) as f64 + 0.5) * drop::WIDTH / food::COLUMNS as f64).cos();
    let cells = food::COLUMNS * food::ROWS;
    let eaten: Vec<f64> = (0..cells).map(|i| 1e6 * (1.0 + ripple(i))).collect();
    let depth = 1e6 / (food::DIFFUSION * wave * wave);
    let found = FoodMap::shared().settle(&eaten);
    largest(
        found.iter().enumerate().map(|(i, value)| (depth + value, depth - depth * ripple(i))).filter(|p| p.1 > 1e-9),
    )
}

fn critical_density() -> Result<f64, EngineError> {
    let mut model = mouse_lung(1.0);
    model.immunity = model.immunity.map(|i| Immunity { recruit: 0.0, ..i });
    let critical = theory::critical_immune_density(&model).unwrap_or(f64::NAN);
    let (mut low, mut high) = (0.0, 10.0 * critical);
    for _ in 0..40 {
        let cells = 0.5 * (low + high);
        let run = simulate(&model, &Start { susceptible: 1e3, immune: cells, ..Default::default() }, &[], 1.0, 2)?;
        if run.last()[SUSCEPTIBLE] > 1e3 {
            low = cells;
        } else {
            high = cells;
        }
    }
    Ok(largest([(low, critical)]))
}

pub fn mouse_outcome(defence: f64, phages: f64) -> Result<Outcome, EngineError> {
    let dose = [Dose { time: 2.0, target: Target::Phage, amount: phages }];
    let run = simulate(&mouse_lung(defence), &mouse_start(defence), &dose, 96.0, 97)?;
    Ok(classify(&run, 1.0))
}

fn synergy() -> Result<f64, EngineError> {
    let cured = |defence, phages| Ok::<bool, EngineError>(mouse_outcome(defence, phages)? == Outcome::Cleared);
    let wrong = [!cured(1.0, 7.4e8)?, cured(0.0, 7.4e8)?, cured(1.0, 0.0)?];
    Ok(wrong.into_iter().filter(|w| *w).count() as f64)
}

fn exclusion() -> Result<f64, EngineError> {
    let mut worst: f64 = 0.0;
    for (dilution, expected) in [(0.25, theory::Side::Rival), (0.40, theory::Side::First)] {
        let model = two_species(dilution);
        let start = Start { nutrient: 0.5, susceptible: 1e4, rival: 1e4, ..Default::default() };
        let run = simulate(&model, &start, &[], 2000.0, 400)?;
        let end = run.last();
        let floor = match expected {
            theory::Side::Rival => theory::rival_floor(&model),
            _ => theory::nutrient_at_rest(&model),
        }
        .expect("both species grow at these dilution rates");
        let (winner, loser) = match expected {
            theory::Side::Rival => (end[RIVAL], end[SUSCEPTIBLE]),
            _ => (end[SUSCEPTIBLE], end[RIVAL]),
        };
        if theory::winner(&model) != Some(expected) || winner < 1.0 || loser > 1.0 {
            return Ok(1.0);
        }
        worst = worst.max(((end[NUTRIENT] - floor) / floor).abs());
    }
    Ok(worst)
}

fn crossing() -> Result<f64, EngineError> {
    let model = two_species(0.2);
    let Some(crossing) = theory::crossing_dilution(&model) else {
        return Ok(1.0);
    };
    let mut wrong = 0.0;
    for step in [-0.05, 0.05] {
        let model = two_species(crossing + step);
        let start = Start { nutrient: 0.5, susceptible: 1e4, rival: 1e4, ..Default::default() };
        let end = *simulate(&model, &start, &[], 3000.0, 400)?.last();
        let ahead = if step < 0.0 { end[RIVAL] > end[SUSCEPTIBLE] } else { end[SUSCEPTIBLE] > end[RIVAL] };
        if !ahead {
            wrong += 1.0;
        }
    }
    Ok(wrong)
}

fn kill_the_winner() -> Result<f64, EngineError> {
    let model = two_species(0.40);
    let start = Start { nutrient: 0.5, susceptible: 1e4, rival: 1e4, phage: 1e4, ..Default::default() };
    let run = simulate(&model, &start, &[], 3000.0, 600)?;
    let end = run.last();
    let floor = theory::rival_floor(&model).expect("the rival grows at this dilution rate");
    if end[SUSCEPTIBLE] < 1.0 || end[RIVAL] < 1.0 || end[PHAGE] < 1.0 {
        return Ok(1.0);
    }
    Ok(((end[NUTRIENT] - floor) / floor).abs())
}

fn poisoned_ledger() -> Result<f64, EngineError> {
    let rival = Rival {
        growth: Growth::Monod { rate: 0.45, half: 0.02, cells_per_unit: 5e5, supply: 0.5 },
        poisons: 2e-10,
        poisoned: 4e-10,
    };
    let model = Model { rival: Some(rival), ..two_species(0.2) };
    let start = Start { nutrient: 0.5, susceptible: 1e5, rival: 1e5, phage: 1e4, ..Default::default() };
    Ok(simulate(&model, &start, &[], 600.0, 400)?.ledger_error())
}

fn final_size() -> Result<f64, EngineError> {
    let body = Body { eclipse: 0.0, ..influenza() };
    let target = 4e8;
    let run = body::simulate(&body, &Exposure { target, shedding: 0.0, virus: 7.5e-2 }, 40.0, 4000)?;
    let left = run.last()[TARGET];
    let spread = body.reproduction(target);
    Ok((((target / left).ln() - spread * (1.0 - left / target)) / (target / left).ln()).abs())
}

fn biexponential() -> Result<f64, EngineError> {
    let body = persisting();
    let resting = body::simulate(&body, &Exposure { target: 10.0, shedding: 0.0, virus: 1e-6 }, 2000.0, 2000)?;
    let settled = *resting.last();
    let treated = Body { treatment: Some(Treatment { day: 0.0, blocks_entry: 1.0, blocks_output: 0.0 }), ..body };
    let exposure = Exposure { target: settled[TARGET], shedding: settled[SHEDDING], virus: settled[VIRUS] };
    let run = body::simulate(&treated, &exposure, 14.0, 400)?;
    let (start, c, delta) = (settled[VIRUS], body.clearance, body.death);
    Ok(largest(run.days.iter().zip(&run.courses).skip(1).map(|(day, y)| {
        let exact = start * (c * (-delta * day).exp() - delta * (-c * day).exp()) / (c - delta);
        (y[VIRUS], exact)
    })))
}

fn settled_infection() -> Result<f64, EngineError> {
    let body = persisting();
    let run = body::simulate(&body, &Exposure { target: 10.0, shedding: 0.0, virus: 1e-6 }, 3000.0, 2000)?;
    let end = run.last();
    let target = body.clearance * body.death / (body.infection * body.output);
    let shedding = (body.supply - body.renewal * target) / body.death;
    let virus = body.output * shedding / body.clearance;
    Ok(largest([(end[TARGET], target), (end[SHEDDING], shedding), (end[VIRUS], virus)]))
}

fn body_ledger() -> Result<f64, EngineError> {
    let run = body::simulate(&influenza(), &Exposure { target: 4e8, shedding: 0.0, virus: 7.5e-2 }, 20.0, 400)?;
    Ok(run.ledger_error())
}

pub fn skin() -> Epithelium {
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

fn resting_skin() -> Result<f64, EngineError> {
    let tissue = Epithelium { infection: 0.0, ..skin() };
    let run = epithelium::simulate(&tissue, &Seeding { basal: 0.0, virus: 0.0 }, 500.0, 300)?;
    let (parabasal, differentiated, surface) = tissue.resting();
    let wanted = [
        (epithelium::PARABASAL, parabasal),
        (epithelium::DIFFERENTIATED, differentiated),
        (epithelium::SURFACE, surface),
    ];
    Ok(largest(run.layers.iter().flat_map(|y| wanted.map(|(part, value)| (y[part], value)))))
}

fn skin_ledger() -> Result<f64, EngineError> {
    let run = epithelium::simulate(&skin(), &Seeding { basal: 10.0, virus: 0.0 }, 1200.0, 600)?;
    Ok(run.ledger_error())
}

fn virions_follow_their_cells() -> Result<f64, EngineError> {
    let tissue = skin();
    let run = epithelium::simulate(&tissue, &Seeding { basal: 10.0, virus: 0.0 }, 1200.0, 1200)?;
    let quasi =
        |y: &epithelium::Layers| tissue.shedding * tissue.burst * y[epithelium::INFECTED_SURFACE] / tissue.clearance;
    Ok(largest(run.layers.iter().skip(200).map(|y| (y[epithelium::VIRUS], quasi(y))).filter(|pair| pair.1 > 1.0)))
}

fn influenza_spread() -> f64 {
    let delayed = influenza().reproduction(4e8);
    let plain = Body { eclipse: 0.0, infection: 2.7e-5, output: 1.2e-2, clearance: 3.0, death: 4.0, ..influenza() }
        .reproduction(4e8);
    largest([(delayed, 21.5), (plain, 11.1)])
}

pub fn report() -> Result<Vec<Check>, EngineError> {
    let check = |group, name, error, limit| Check { group, name, error, limit };
    Ok(vec![
        check(EQUATIONS, "Growth without enemies against the exact logistic curve", logistic()?, 1e-6),
        check(EQUATIONS, "Food eaten plus food left stays constant", nutrient_balance()?, 1e-6),
        check(EQUATIONS, "Chemostat without phages against its exact resting point", empty_chemostat()?, 1e-6),
        check(EQUATIONS, "Bacteria that live with phages against the exact threshold", coexistence()?, 1e-4),
        check(EQUATIONS, "Every bacterium that bursts releases one full burst", one_step_growth()?, 1e-6),
        check(EQUATIONS, "Conserved quantity of the predator-prey cycle", predator_prey()?, 1e-5),
        check(EQUATIONS, "Bacteria born = alive + burst + eaten + washed out", ledger()?, 1e-6),
        check(CHANCE, "Mean of 4,000 random colonies against exponential growth", mean_growth(), 0.02),
        check(CHANCE, "Chance that a small colony dies out against the exact formula", dying_out(), 0.03),
        check(CHANCE, "Cultures without mutants, the Luria-Delbrück experiment", luria_delbruck(), 0.03),
        check(
            CHANCE,
            "Phages in the drop, mean of 96 runs against the equations",
            drop_against_equations(400, 0, 96)?,
            0.05,
        ),
        check(
            CHANCE,
            "White cells in the drop, mean of 96 runs against the equations",
            drop_against_equations(0, 4, 96)?,
            0.2,
        ),
        check(
            CHANCE,
            "Two species eating one sugar in the drop, mean of 40 runs against Monod",
            shared_food(40)?,
            0.05,
        ),
        check(EQUATIONS, "Food map against the exact diffusion of a rippled uptake", diffusing_food(), 1e-9),
        check(COMPETITION, "The species with the lower R* wins and the food left equals that R*", exclusion()?, 1e-4),
        check(
            COMPETITION,
            "The winner swaps around the crossing dilution rate, wrong cases out of 2",
            crossing()?,
            0.0,
        ),
        check(
            COMPETITION,
            "Phages on the better competitor let both live, food left at the rival R*",
            kill_the_winner()?,
            1e-3,
        ),
        check(COMPETITION, "Bacteria born = alive + burst + eaten + washed out + poisoned", poisoned_ledger()?, 1e-6),
        check(BODY, "Cells left after the illness against the exact final-size formula", final_size()?, 1e-3),
        check(
            BODY,
            "Virus falling after entry is blocked, against the exact two-exponential curve",
            biexponential()?,
            1e-5,
        ),
        check(BODY, "Long infection against its exact resting point", settled_infection()?, 1e-4),
        check(BODY, "Cells infected = waiting + shedding + dead", body_ledger()?, 1e-6),
        check(
            PUBLISHED,
            "Influenza R0 from the published rates against the published R0 (Baccam et al. 2006)",
            influenza_spread(),
            0.05,
        ),
        check(SKIN, "Healthy skin stays at its resting layers", resting_skin()?, 1e-6),
        check(SKIN, "Infected cells entered and born = alive + killed + shed", skin_ledger()?, 1e-6),
        check(SKIN, "Virions against the quasi-steady value their cells support", virions_follow_their_cells()?, 0.02),
        check(PUBLISHED, "White cells needed to stop growth against g/k (Li et al. 2004)", critical_density()?, 1e-3),
        check(PUBLISHED, "Mouse lung: only phages plus white cells cure it, wrong cases out of 3", synergy()?, 0.0),
    ])
}
