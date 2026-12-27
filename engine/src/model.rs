use crate::error::{within, EngineError};

pub const STAGES: usize = 20;
pub const NUTRIENT: usize = 0;
pub const SUSCEPTIBLE: usize = 1;
pub const RESISTANT: usize = 2;
pub const PHAGE: usize = 3;
pub const IMMUNE: usize = 4;
pub const BORN: usize = 5;
pub const LYSED: usize = 6;
pub const EATEN: usize = 7;
pub const WASHED: usize = 8;
pub const POISONED: usize = 9;
pub const RIVAL: usize = 10;
pub const INFECTED: usize = 11;
pub const SIZE: usize = INFECTED + STAGES;

pub type State = [f64; SIZE];

#[derive(Clone, Copy, Debug)]
pub enum Growth {
    Logistic { rate: f64, capacity: f64 },
    Monod { rate: f64, half: f64, cells_per_unit: f64, supply: f64 },
}

#[derive(Clone, Copy, Debug)]
pub struct Phage {
    pub adsorption: f64,
    pub burst: f64,
    pub latency: f64,
    pub decay: f64,
    pub crowding: Option<f64>,
}

#[derive(Clone, Copy, Debug)]
pub struct Rival {
    pub growth: Growth,
    pub poisons: f64,
    pub poisoned: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Immunity {
    pub kill: f64,
    pub half_kill: f64,
    pub recruit: f64,
    pub capacity: f64,
    pub trigger: f64,
}

#[derive(Clone, Copy, Debug)]
pub struct Model {
    pub growth: Growth,
    pub dilution: f64,
    pub phage: Phage,
    pub immunity: Option<Immunity>,
    pub rival: Option<Rival>,
    pub mutation: f64,
    pub cost: f64,
    pub extinction: f64,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Start {
    pub nutrient: f64,
    pub susceptible: f64,
    pub rival: f64,
    pub resistant: f64,
    pub phage: f64,
    pub immune: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Target {
    Phage,
    Bacteria,
    Immune,
}

#[derive(Clone, Copy, Debug)]
pub struct Dose {
    pub time: f64,
    pub target: Target,
    pub amount: f64,
}

impl Phage {
    pub fn attack(&self, phages: f64) -> f64 {
        match self.crowding {
            Some(limit) => self.adsorption * phages / (1.0 + phages / limit),
            None => self.adsorption * phages,
        }
    }
}

impl Immunity {
    pub fn killing(&self, cells: f64, bacteria: f64) -> f64 {
        self.kill * cells / (1.0 + bacteria / self.half_kill)
    }

    pub fn arrival(&self, cells: f64, bacteria: f64) -> f64 {
        if self.capacity <= 0.0 {
            return 0.0;
        }
        (self.recruit * cells * (1.0 - cells / self.capacity) * bacteria / (bacteria + self.trigger)).max(0.0)
    }
}

impl Growth {
    pub fn maximum(&self) -> f64 {
        match *self {
            Growth::Logistic { rate, .. } | Growth::Monod { rate, .. } => rate,
        }
    }

    pub fn eats(&self) -> bool {
        matches!(self, Growth::Monod { .. })
    }

    pub fn speed(&self, bacteria: f64, nutrient: f64) -> f64 {
        match *self {
            Growth::Logistic { rate, capacity } => (rate * (1.0 - bacteria / capacity)).max(0.0),
            Growth::Monod { rate, half, .. } => rate * nutrient.max(0.0) / (half + nutrient.max(0.0)),
        }
    }
}

impl Model {
    pub fn check(&self) -> Result<(), EngineError> {
        match self.growth {
            Growth::Logistic { rate, capacity } => {
                within("the growth rate", rate, 0.0, 10.0)?;
                within("the carrying capacity", capacity, 1e-6, f64::MAX)?;
            }
            Growth::Monod { rate, half, cells_per_unit, supply } => {
                within("the growth rate", rate, 0.0, 10.0)?;
                within("the half-saturation constant", half, 1e-6, 1e6)?;
                within("the yield", cells_per_unit, 1e-6, 1e15)?;
                within("the nutrient supply", supply, 0.0, 1e6)?;
            }
        }
        within("the dilution rate", self.dilution, 0.0, 10.0)?;
        within("the adsorption rate", self.phage.adsorption, 0.0, 1.0)?;
        within("the burst size", self.phage.burst, 0.0, 10_000.0)?;
        within("the latent period", self.phage.latency, 0.0, 100.0)?;
        within("the phage decay rate", self.phage.decay, 0.0, 100.0)?;
        within("the mutation probability", self.mutation, 0.0, 1.0)?;
        within("the cost of resistance", self.cost, 0.0, 1.0)?;
        within("the extinction threshold", self.extinction, 0.0, 1e9)?;
        let Some(rival) = self.rival else { return Ok(()) };
        match rival.growth {
            Growth::Logistic { rate, capacity } => {
                within("the growth rate of the rival", rate, 0.0, 10.0)?;
                within("the carrying capacity", capacity, 1e-6, f64::MAX)?;
            }
            Growth::Monod { rate, half, cells_per_unit, .. } => {
                within("the growth rate of the rival", rate, 0.0, 10.0)?;
                within("the half-saturation constant of the rival", half, 1e-6, 1e6)?;
                within("the yield of the rival", cells_per_unit, 1e-6, 1e15)?;
            }
        }
        within("the poison made by the first species", rival.poisoned, 0.0, 1.0)?;
        within("the poison made by the rival", rival.poisons, 0.0, 1.0)
    }

    pub fn rates(&self, y: &State) -> State {
        let mut d = [0.0; SIZE];
        let waiting: f64 = y[INFECTED..].iter().sum();
        let (s, r, p, n) = (y[SUSCEPTIBLE], y[RESISTANT], y[PHAGE], y[RIVAL]);
        let bacteria = s + r + n + waiting;
        let speed = self.growth.speed(bacteria, y[NUTRIENT]);
        let born_s = speed * s;
        let born_r = speed * (1.0 - self.cost) * r;
        let caught = self.phage.attack(p) * s;
        let killing = self.immunity.map_or(0.0, |i| i.killing(y[IMMUNE], bacteria));
        let leaving = killing + self.dilution;
        let poison = self.rival.map_or(0.0, |rival| rival.poisons * n);

        d[SUSCEPTIBLE] = born_s * (1.0 - self.mutation) - caught - (leaving + poison) * s;
        d[RESISTANT] = born_r + self.mutation * born_s - (leaving + poison) * r;
        let lysis = if self.phage.latency > 0.0 {
            let pace = STAGES as f64 / self.phage.latency;
            let mut arriving = caught;
            for stage in INFECTED..SIZE {
                let moving = pace * y[stage];
                d[stage] = arriving - moving - (leaving + poison) * y[stage];
                arriving = moving;
            }
            arriving
        } else {
            caught
        };
        d[PHAGE] = self.phage.burst * lysis - caught - (self.phage.decay + self.dilution) * p;
        if let Some(immunity) = self.immunity {
            d[IMMUNE] = immunity.arrival(y[IMMUNE], bacteria);
        }
        let mut born_rival = 0.0;
        let mut poisoned_rival = 0.0;
        if let Some(rival) = self.rival {
            born_rival = rival.growth.speed(bacteria, y[NUTRIENT]) * n;
            poisoned_rival = rival.poisoned * s * n;
            d[RIVAL] = born_rival - leaving * n - poisoned_rival;
        }
        if let Growth::Monod { cells_per_unit, supply, .. } = self.growth {
            let rival_yield = match self.rival.map(|rival| rival.growth) {
                Some(Growth::Monod { cells_per_unit, .. }) => cells_per_unit,
                _ => cells_per_unit,
            };
            d[NUTRIENT] =
                self.dilution * (supply - y[NUTRIENT]) - (born_s + born_r) / cells_per_unit - born_rival / rival_yield;
        }
        d[BORN] = born_s + born_r + born_rival;
        d[LYSED] = lysis;
        d[EATEN] = killing * bacteria;
        d[WASHED] = self.dilution * bacteria;
        d[POISONED] = poison * (s + r + waiting) + poisoned_rival;
        d
    }
}

pub fn infected(y: &State) -> f64 {
    y[INFECTED..].iter().sum()
}

pub fn bacteria(y: &State) -> f64 {
    y[SUSCEPTIBLE] + y[RESISTANT] + y[RIVAL] + infected(y)
}

pub fn host(y: &State) -> f64 {
    y[SUSCEPTIBLE] + infected(y)
}
