use crate::error::{within, EngineError};
use crate::population::{Field, Integrator, MAX_STEPS};

pub const TARGET: usize = 0;
pub const EXPOSED: usize = 1;
pub const SHEDDING: usize = 2;
pub const VIRUS: usize = 3;
pub const DEFENCE: usize = 4;
pub const CAUGHT: usize = 5;
pub const DIED: usize = 6;
pub const PARTS: usize = 7;

pub type Course = [f64; PARTS];

#[derive(Clone, Copy, Debug)]
pub struct Defence {
    pub start: f64,
    pub growth: f64,
    pub half: f64,
    pub kill: f64,
    pub ceiling: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Treatment {
    pub day: f64,
    pub blocks_entry: f64,
    pub blocks_output: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Body {
    pub supply: f64,
    pub renewal: f64,
    pub infection: f64,
    pub eclipse: f64,
    pub death: f64,
    pub output: f64,
    pub clearance: f64,
    pub absorb: bool,
    pub defence: Option<Defence>,
    pub treatment: Option<Treatment>,
    pub extinction: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Exposure {
    pub target: f64,
    pub shedding: f64,
    pub virus: f64,
}

#[derive(Clone, Debug)]
pub struct History {
    pub days: Vec<f64>,
    pub courses: Vec<Course>,
    pub peak: f64,
    pub peak_day: f64,
    pub cleared_at: Option<f64>,
    pub steps: usize,
}

impl History {
    pub fn column(&self, index: usize) -> Vec<f64> {
        self.courses.iter().map(|y| y[index]).collect()
    }

    pub fn last(&self) -> &Course {
        self.courses.last().expect("a history always holds its first day")
    }

    pub fn ledger_error(&self) -> f64 {
        let peak = self.courses.iter().map(|y| y[CAUGHT]).fold(f64::MIN_POSITIVE, f64::max);
        self.courses.iter().map(|y| (y[CAUGHT] - y[EXPOSED] - y[SHEDDING] - y[DIED]).abs() / peak).fold(0.0, f64::max)
    }
}

impl Body {
    pub fn reproduction(&self, target: f64) -> f64 {
        if self.clearance <= 0.0 || self.death <= 0.0 {
            return f64::INFINITY;
        }
        self.infection * self.output * target / (self.clearance * self.death)
    }

    pub fn resting_target(&self) -> Option<f64> {
        (self.renewal > 0.0).then_some(self.supply / self.renewal)
    }

    pub fn check(&self) -> Result<(), EngineError> {
        within("the supply of new cells", self.supply, 0.0, 1e12)?;
        within("the turnover of target cells", self.renewal, 0.0, 10.0)?;
        within("the infection rate", self.infection, 0.0, 1e6)?;
        within("the eclipse rate", self.eclipse, 0.0, 1e4)?;
        within("the death rate of infected cells", self.death, 1e-6, 1e4)?;
        within("the virus output", self.output, 0.0, 1e9)?;
        within("the clearance of free virus", self.clearance, 1e-6, 1e4)?;
        within("the extinction threshold", self.extinction, 0.0, 1e9)?;
        if let Some(defence) = self.defence {
            within("the first amount of defence", defence.start, 0.0, 1e12)?;
            within("the growth of the defence", defence.growth, 0.0, 100.0)?;
            within("the half point of the defence", defence.half, 1e-9, 1e12)?;
            within("the killing by the defence", defence.kill, 0.0, 1e6)?;
            within("the ceiling of the defence", defence.ceiling, 1e-9, 1e12)?;
        }
        if let Some(treatment) = self.treatment {
            within("the day treatment starts", treatment.day, 0.0, 1e4)?;
            within("the share of entry blocked", treatment.blocks_entry, 0.0, 1.0)?;
            within("the share of output blocked", treatment.blocks_output, 0.0, 1.0)?;
        }
        Ok(())
    }

    fn blocks(&self, day: f64) -> (f64, f64) {
        match self.treatment {
            Some(treatment) if day >= treatment.day => (treatment.blocks_entry, treatment.blocks_output),
            _ => (0.0, 0.0),
        }
    }

    fn at(&self, day: f64) -> Moment<'_> {
        let (entry, output) = self.blocks(day);
        Moment { body: self, entry, output }
    }
}

struct Moment<'a> {
    body: &'a Body,
    entry: f64,
    output: f64,
}

impl Field<PARTS> for Moment<'_> {
    fn rates(&self, y: &Course) -> Course {
        let body = self.body;
        let (target, exposed, shedding, virus) = (y[TARGET], y[EXPOSED], y[SHEDDING], y[VIRUS]);
        let entering = (1.0 - self.entry) * body.infection * target * virus;
        let mut d = [0.0; PARTS];
        d[TARGET] = body.supply - body.renewal * target - entering;
        let arriving = if body.eclipse > 0.0 {
            d[EXPOSED] = entering - body.eclipse * exposed;
            body.eclipse * exposed
        } else {
            entering
        };
        let hunted = body.defence.map_or(0.0, |defence| defence.kill * y[DEFENCE] * shedding);
        d[SHEDDING] = arriving - body.death * shedding - hunted;
        d[VIRUS] = (1.0 - self.output) * body.output * shedding - body.clearance * virus;
        if body.absorb {
            d[VIRUS] -= entering;
        }
        if let Some(defence) = body.defence {
            let room = 1.0 - y[DEFENCE] / defence.ceiling;
            d[DEFENCE] = defence.growth * y[DEFENCE] * shedding / (shedding + defence.half) * room;
        }
        d[CAUGHT] = entering;
        d[DIED] = body.death * shedding + hunted;
        d
    }
}

pub fn simulate(body: &Body, exposure: &Exposure, days: f64, points: usize) -> Result<History, EngineError> {
    body.check()?;
    within("the length of the illness", days, 1e-6, 1e4)?;
    let points = points.clamp(2, 20_000);
    let mut y: Course = [0.0; PARTS];
    y[TARGET] = exposure.target;
    y[SHEDDING] = exposure.shedding;
    y[VIRUS] = exposure.virus;
    y[CAUGHT] = exposure.shedding;
    if let Some(defence) = body.defence {
        y[DEFENCE] = defence.start;
    }
    let mut history =
        History { days: vec![0.0], courses: vec![y], peak: y[VIRUS], peak_day: 0.0, cleared_at: None, steps: 0 };
    let gap = days / (points - 1) as f64;
    let mut steps = 0;
    for point in 1..points {
        let now = gap * (point - 1) as f64;
        let stop = gap * point as f64;
        let switch = body.treatment.map(|treatment| treatment.day).filter(|day| *day > now && *day < stop);
        for (from, to) in [(now, switch.unwrap_or(stop)), (switch.unwrap_or(stop), stop)] {
            if to <= from {
                continue;
            }
            let mut integrator =
                Integrator { field: &body.at(from), floor: body.extinction, step: 1e-4 * days.min(1.0), steps };
            integrator.advance(&mut y, from, to, |_, _| {})?;
            steps = integrator.steps;
        }
        if steps > MAX_STEPS {
            return Err(EngineError::TooManySteps(MAX_STEPS));
        }
        if y[VIRUS] > history.peak {
            history.peak = y[VIRUS];
            history.peak_day = stop;
        }
        let limit = body.extinction;
        if history.peak > limit && y[VIRUS] < limit && y[EXPOSED] + y[SHEDDING] < limit {
            y[VIRUS] = 0.0;
            y[EXPOSED] = 0.0;
            y[SHEDDING] = 0.0;
        }
        if history.cleared_at.is_none() && y[VIRUS] == 0.0 {
            history.cleared_at = Some(stop);
        }
        history.days.push(stop);
        history.courses.push(y);
    }
    history.steps = steps;
    Ok(history)
}
