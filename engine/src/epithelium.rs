use crate::error::{within, EngineError};
use crate::population::{Field, Integrator, MAX_STEPS};

pub const PARABASAL: usize = 0;
pub const DIFFERENTIATED: usize = 1;
pub const SURFACE: usize = 2;
pub const INFECTED_BASAL: usize = 3;
pub const INFECTED_PARABASAL: usize = 4;
pub const INFECTED_DIFFERENTIATED: usize = 5;
pub const INFECTED_SURFACE: usize = 6;
pub const VIRUS: usize = 7;
pub const DEFENCE: usize = 8;
pub const ENTERED: usize = 9;
pub const GROWN: usize = 10;
pub const SHED: usize = 11;
pub const SLOUGHED: usize = 12;
pub const KILLED: usize = 13;
pub const PARTS: usize = 14;

pub type Layers = [f64; PARTS];

#[derive(Clone, Copy, Debug)]
pub struct Barrier {
    pub day: f64,
    pub blocks_entry: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Epithelium {
    pub basal: f64,
    pub basal_growth: f64,
    pub parabasal_growth: f64,
    pub upper_growth: f64,
    pub basal_factor: f64,
    pub parabasal_factor: f64,
    pub basal_bias: f64,
    pub parabasal_bias: f64,
    pub migration: f64,
    pub shedding: f64,
    pub infection: f64,
    pub burst: f64,
    pub clearance: f64,
    pub killing: f64,
    pub immune_growth: f64,
    pub immune_start: f64,
    pub extinction: f64,
    pub barrier: Option<Barrier>,
}

#[derive(Clone, Copy, Debug)]
pub struct Seeding {
    pub basal: f64,
    pub virus: f64,
}

#[derive(Clone, Debug)]
pub struct Course {
    pub days: Vec<f64>,
    pub layers: Vec<Layers>,
    pub peak: f64,
    pub peak_day: f64,
    pub cleared_at: Option<f64>,
    pub steps: usize,
}

impl Course {
    pub fn column(&self, index: usize) -> Vec<f64> {
        self.layers.iter().map(|y| y[index]).collect()
    }

    pub fn basal(&self, held: f64) -> Vec<f64> {
        self.layers.iter().map(|y| (held - y[INFECTED_BASAL]).max(0.0)).collect()
    }

    pub fn last(&self) -> &Layers {
        self.layers.last().expect("a course always holds its first day")
    }

    pub fn ledger_error(&self) -> f64 {
        let peak = self.layers.iter().map(|y| y[ENTERED] + y[GROWN]).fold(f64::MIN_POSITIVE, f64::max);
        self.layers
            .iter()
            .map(|y| (y[ENTERED] + y[GROWN] - infected(y) - y[KILLED] - y[SLOUGHED]).abs() / peak)
            .fold(0.0, f64::max)
    }
}

impl Epithelium {
    pub fn resting(&self) -> (f64, f64, f64) {
        let loss = -self.parabasal_growth * self.parabasal_bias;
        let parabasal = if loss > 0.0 { self.basal_growth * (1.0 - self.basal_bias) * self.basal / loss } else { 0.0 };
        let differentiated = if self.migration > 0.0 {
            self.parabasal_growth * (1.0 - self.parabasal_bias) * parabasal / self.migration
        } else {
            0.0
        };
        let surface = if self.shedding > 0.0 { self.migration * differentiated / self.shedding } else { 0.0 };
        (parabasal, differentiated, surface)
    }

    pub fn virions_per_day(&self, surface: f64) -> f64 {
        self.shedding * self.burst * surface
    }

    pub fn check(&self) -> Result<(), EngineError> {
        within("the number of basal cells", self.basal, 1.0, 1e9)?;
        within("the division rate of basal cells", self.basal_growth, 0.0, 10.0)?;
        within("the division rate of parabasal cells", self.parabasal_growth, 1e-6, 10.0)?;
        within("the division rate driven by the virus", self.upper_growth, 0.0, 10.0)?;
        within("the basal division factor", self.basal_factor, 0.0, 20.0)?;
        within("the parabasal division factor", self.parabasal_factor, 0.0, 20.0)?;
        within("the basal division bias", self.basal_bias, -1.0, 1.0)?;
        within("the parabasal division bias", self.parabasal_bias, -1.0, -1e-6)?;
        within("the rate at which cells climb", self.migration, 1e-6, 10.0)?;
        within("the rate at which surface cells are shed", self.shedding, 1e-6, 10.0)?;
        within("the infection rate", self.infection, 0.0, 1.0)?;
        within("the number of virions made by one cell", self.burst, 0.0, 1e9)?;
        within("the clearance of virions", self.clearance, 1e-6, 1e4)?;
        within("the killing by the immune response", self.killing, 0.0, 10.0)?;
        within("the growth of the immune response", self.immune_growth, 0.0, 10.0)?;
        within("the first amount of immune response", self.immune_start, 0.0, 1e12)?;
        within("the extinction threshold", self.extinction, 0.0, 1e9)?;
        if let Some(barrier) = self.barrier {
            within("the day the barrier starts", barrier.day, 0.0, 1e5)?;
            within("the share of virions blocked", barrier.blocks_entry, 0.0, 1.0)?;
        }
        Ok(())
    }

    fn blocked(&self, day: f64) -> f64 {
        match self.barrier {
            Some(barrier) if day >= barrier.day => barrier.blocks_entry,
            _ => 0.0,
        }
    }

    fn at(&self, day: f64) -> Moment<'_> {
        Moment { tissue: self, blocked: self.blocked(day) }
    }
}

struct Moment<'a> {
    tissue: &'a Epithelium,
    blocked: f64,
}

impl Field<PARTS> for Moment<'_> {
    fn rates(&self, y: &Layers) -> Layers {
        let t = self.tissue;
        let (up, ud, us) = (y[PARABASAL], y[DIFFERENTIATED], y[SURFACE]);
        let (ib, ip, id, is) =
            (y[INFECTED_BASAL], y[INFECTED_PARABASAL], y[INFECTED_DIFFERENTIATED], y[INFECTED_SURFACE]);
        let (virus, guards) = (y[VIRUS], y[DEFENCE]);
        let free_basal = (t.basal - ib).max(0.0);
        let entering = (1.0 - self.blocked) * t.infection * virus * free_basal;
        let hunted = t.killing * guards;
        let mut d = [0.0; PARTS];
        d[PARABASAL] = t.basal_growth * (1.0 - t.basal_bias) * free_basal + t.parabasal_growth * t.parabasal_bias * up;
        d[DIFFERENTIATED] = t.parabasal_growth * (1.0 - t.parabasal_bias) * up - t.migration * ud;
        d[SURFACE] = t.migration * ud - t.shedding * us;
        d[INFECTED_BASAL] = entering + (t.basal_factor * t.basal_growth * t.basal_bias - hunted) * ib;
        d[INFECTED_PARABASAL] = t.basal_factor * t.basal_growth * (1.0 - t.basal_bias) * ib
            + (t.parabasal_factor * t.parabasal_growth * t.parabasal_bias - hunted) * ip;
        d[INFECTED_DIFFERENTIATED] = t.parabasal_factor * t.parabasal_growth * (1.0 - t.parabasal_bias) * ip
            + (t.upper_growth * t.parabasal_bias - t.migration - hunted) * id;
        d[INFECTED_SURFACE] =
            t.upper_growth * (1.0 - t.parabasal_bias) * id + t.migration * id - (t.shedding + hunted) * is;
        d[VIRUS] = t.shedding * t.burst * is - t.clearance * virus;
        d[DEFENCE] = t.immune_growth * ib * guards;
        d[ENTERED] = entering;
        d[GROWN] =
            t.basal_factor * t.basal_growth * ib + t.parabasal_factor * t.parabasal_growth * ip + t.upper_growth * id;
        d[SHED] = t.shedding * t.burst * is;
        d[SLOUGHED] = t.shedding * is;
        d[KILLED] = hunted * (ib + ip + id + is);
        d
    }
}

pub fn infected(y: &Layers) -> f64 {
    y[INFECTED_BASAL] + y[INFECTED_PARABASAL] + y[INFECTED_DIFFERENTIATED] + y[INFECTED_SURFACE]
}

pub fn healthy(y: &Layers, basal: f64) -> f64 {
    (basal - y[INFECTED_BASAL]).max(0.0) + y[PARABASAL] + y[DIFFERENTIATED] + y[SURFACE]
}

pub fn simulate(tissue: &Epithelium, seeding: &Seeding, days: f64, points: usize) -> Result<Course, EngineError> {
    tissue.check()?;
    within("the length of the infection", days, 1e-6, 1e5)?;
    within("the infected basal cells at the start", seeding.basal, 0.0, tissue.basal)?;
    within("the virions at the start", seeding.virus, 0.0, 1e12)?;
    let points = points.clamp(2, 20_000);
    let (parabasal, differentiated, surface) = tissue.resting();
    let mut y: Layers = [0.0; PARTS];
    y[PARABASAL] = parabasal;
    y[DIFFERENTIATED] = differentiated;
    y[SURFACE] = surface;
    y[INFECTED_BASAL] = seeding.basal;
    y[VIRUS] = seeding.virus;
    y[DEFENCE] = tissue.immune_start;
    y[ENTERED] = seeding.basal;
    let mut course =
        Course { days: vec![0.0], layers: vec![y], peak: y[VIRUS], peak_day: 0.0, cleared_at: None, steps: 0 };
    let gap = days / (points - 1) as f64;
    let mut steps = 0;
    for point in 1..points {
        let now = gap * (point - 1) as f64;
        let stop = gap * point as f64;
        let switch = tissue.barrier.map(|barrier| barrier.day).filter(|day| *day > now && *day < stop);
        for (from, to) in [(now, switch.unwrap_or(stop)), (switch.unwrap_or(stop), stop)] {
            if to <= from {
                continue;
            }
            let mut integrator =
                Integrator { field: &tissue.at(from), floor: tissue.extinction, step: 1e-4 * days.min(1.0), steps };
            integrator.advance(&mut y, from, to, |_, _| {})?;
            steps = integrator.steps;
        }
        if steps > MAX_STEPS {
            return Err(EngineError::TooManySteps(MAX_STEPS));
        }
        if y[VIRUS] > course.peak {
            course.peak = y[VIRUS];
            course.peak_day = stop;
        }
        let limit = tissue.extinction;
        if infected(&y) < limit && y[VIRUS] < limit {
            for part in [INFECTED_BASAL, INFECTED_PARABASAL, INFECTED_DIFFERENTIATED, INFECTED_SURFACE, VIRUS] {
                y[part] = 0.0;
            }
            course.cleared_at.get_or_insert(stop);
        }
        course.days.push(stop);
        course.layers.push(y);
    }
    course.steps = steps;
    Ok(course)
}
