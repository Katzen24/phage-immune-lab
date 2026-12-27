use rayon::prelude::*;

use crate::error::EngineError;
use crate::model::{bacteria, infected, Dose, Model, Start, Target, PHAGE, RESISTANT, RIVAL, SUSCEPTIBLE};
use crate::population::{simulate, Series};

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Outcome {
    Cleared,
    Resistant,
    Standoff,
    Persistent,
    Fading,
}

impl Outcome {
    pub const ALL: [Outcome; 5] = [Self::Cleared, Self::Resistant, Self::Standoff, Self::Persistent, Self::Fading];

    pub fn name(self) -> &'static str {
        match self {
            Self::Cleared => "cleared",
            Self::Resistant => "resistant",
            Self::Standoff => "standoff",
            Self::Persistent => "persistent",
            Self::Fading => "fading",
        }
    }

    pub fn code(self) -> u32 {
        Self::ALL.iter().position(|o| *o == self).expect("every outcome is listed") as u32
    }
}

const NEARLY_GONE: f64 = 1e-3;

pub fn classify(series: &Series, extinction: f64) -> Outcome {
    let last = series.last();
    let before = &series.states[series.states.len().saturating_sub(2)];
    let peak = series.states.iter().map(bacteria).fold(0.0, f64::max);
    if bacteria(last) == 0.0 {
        Outcome::Cleared
    } else if bacteria(last) < bacteria(before) && bacteria(last) < NEARLY_GONE * peak {
        Outcome::Fading
    } else if last[RESISTANT] > last[SUSCEPTIBLE] + infected(last) {
        Outcome::Resistant
    } else if last[PHAGE] > extinction.max(1.0) {
        Outcome::Standoff
    } else {
        Outcome::Persistent
    }
}

pub struct Case {
    pub model: Model,
    pub start: Start,
    pub doses: Vec<Dose>,
}

pub fn phage_doses(amount: f64, first: f64, every: f64, count: usize) -> Vec<Dose> {
    (0..count).map(|i| Dose { time: first + every * i as f64, target: Target::Phage, amount }).collect()
}

pub fn map(cases: &[Case], duration: f64) -> Result<Vec<(Outcome, f64)>, EngineError> {
    cases
        .par_iter()
        .map(|case| {
            let series = simulate(&case.model, &case.start, &case.doses, duration, 60)?;
            Ok((classify(&series, case.model.extinction), series.sterile_at.unwrap_or(f64::NAN)))
        })
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Winner {
    Nobody,
    First,
    Rival,
    Together,
}

impl Winner {
    pub const ALL: [Winner; 4] = [Self::Nobody, Self::First, Self::Rival, Self::Together];

    pub fn name(self) -> &'static str {
        match self {
            Self::Nobody => "nobody",
            Self::First => "first",
            Self::Rival => "rival",
            Self::Together => "together",
        }
    }

    pub fn code(self) -> u32 {
        Self::ALL.iter().position(|side| *side == self).expect("every winner is listed") as u32
    }
}

pub fn who_won(series: &Series, extinction: f64) -> (Winner, f64) {
    let limit = extinction.max(f64::MIN_POSITIVE);
    let last = series.last();
    let first = last[SUSCEPTIBLE] + infected(last);
    let rival = last[RIVAL];
    let side = match (first > limit, rival > limit) {
        (false, false) => Winner::Nobody,
        (true, false) => Winner::First,
        (false, true) => Winner::Rival,
        (true, true) => Winner::Together,
    };
    let gone = series
        .times
        .iter()
        .zip(&series.states)
        .find(|(_, y)| {
            let alive = |value: f64| value > limit;
            match side {
                Winner::First => !alive(y[RIVAL]),
                Winner::Rival => !alive(y[SUSCEPTIBLE] + infected(y)),
                _ => false,
            }
        })
        .map_or(f64::NAN, |(time, _)| *time);
    (side, gone)
}

pub fn winner_map(cases: &[Case], duration: f64) -> Result<Vec<(Winner, f64)>, EngineError> {
    cases
        .par_iter()
        .map(|case| {
            let series = simulate(&case.model, &case.start, &case.doses, duration, 120)?;
            Ok(who_won(&series, case.model.extinction))
        })
        .collect()
}
