use crate::error::{within, EngineError};
use crate::model::{
    bacteria, infected, Dose, Model, Start, State, Target, BORN, EATEN, IMMUNE, INFECTED, LYSED, NUTRIENT, PHAGE,
    POISONED, RESISTANT, RIVAL, SIZE, SUSCEPTIBLE, WASHED,
};

pub const MAX_STEPS: usize = 4_000_000;
const CLOSE_ENOUGH: f64 = 0.01;
const TOLERANCE: f64 = 1e-8;
const NODES: [&[f64]; 6] = [
    &[1.0 / 5.0],
    &[3.0 / 40.0, 9.0 / 40.0],
    &[44.0 / 45.0, -56.0 / 15.0, 32.0 / 9.0],
    &[19372.0 / 6561.0, -25360.0 / 2187.0, 64448.0 / 6561.0, -212.0 / 729.0],
    &[9017.0 / 3168.0, -355.0 / 33.0, 46732.0 / 5247.0, 49.0 / 176.0, -5103.0 / 18656.0],
    &[35.0 / 384.0, 0.0, 500.0 / 1113.0, 125.0 / 192.0, -2187.0 / 6784.0, 11.0 / 84.0],
];
const ERROR: [f64; 7] =
    [71.0 / 57600.0, 0.0, -71.0 / 16695.0, 71.0 / 1920.0, -17253.0 / 339200.0, 22.0 / 525.0, -1.0 / 40.0];

#[derive(Clone, Debug)]
pub struct Series {
    pub times: Vec<f64>,
    pub states: Vec<State>,
    pub sterile_at: Option<f64>,
    pub phages_gone_at: Option<f64>,
    pub lowest: f64,
    pub steps: usize,
}

impl Series {
    pub fn column(&self, index: usize) -> Vec<f64> {
        self.states.iter().map(|y| y[index]).collect()
    }

    pub fn infected(&self) -> Vec<f64> {
        self.states.iter().map(infected).collect()
    }

    pub fn bacteria(&self) -> Vec<f64> {
        self.states.iter().map(bacteria).collect()
    }

    pub fn last(&self) -> &State {
        self.states.last().expect("a series always holds its starting state")
    }

    pub fn ledger_error(&self) -> f64 {
        let first = bacteria(&self.states[0]);
        let peak = self.states.iter().map(|y| y[BORN]).fold(first, f64::max).max(f64::MIN_POSITIVE);
        self.states
            .iter()
            .map(|y| (first + y[BORN] - y[LYSED] - y[EATEN] - y[WASHED] - y[POISONED] - bacteria(y)).abs() / peak)
            .fold(0.0, f64::max)
    }
}

pub trait Field<const N: usize> {
    fn rates(&self, y: &[f64; N]) -> [f64; N];

    fn longest_step(&self, _y: &[f64; N], _slope: &[f64; N]) -> f64 {
        f64::INFINITY
    }

    fn settle(&self, _y: &mut [f64; N]) {}
}

pub struct Integrator<'a, const N: usize, F: Field<N>> {
    pub field: &'a F,
    pub floor: f64,
    pub step: f64,
    pub steps: usize,
}

impl<const N: usize, F: Field<N>> Integrator<'_, N, F> {
    pub fn advance(
        &mut self,
        y: &mut [f64; N],
        from: f64,
        to: f64,
        mut after: impl FnMut(f64, &mut [f64; N]),
    ) -> Result<(), EngineError> {
        let mut time = from;
        let mut slope = self.field.rates(y);
        while time < to {
            self.steps += 1;
            if self.steps > MAX_STEPS {
                return Err(EngineError::TooManySteps(MAX_STEPS));
            }
            let reach = self.step.min(self.field.longest_step(y, &slope));
            let last = time + reach >= to;
            let h = if last { to - time } else { reach };
            let mut k = [slope; 7];
            let mut next = *y;
            for (stage, weights) in NODES.iter().enumerate() {
                next = *y;
                for (slope, weight) in k.iter().zip(*weights) {
                    for i in 0..N {
                        next[i] += h * weight * slope[i];
                    }
                }
                k[stage + 1] = self.field.rates(&next);
            }
            let mut worst: f64 = 0.0;
            for i in 0..N {
                let error: f64 = h * k.iter().zip(ERROR).map(|(slope, weight)| weight * slope[i]).sum::<f64>();
                worst = worst.max(error.abs() / (self.floor + TOLERANCE * y[i].abs().max(next[i].abs())));
            }
            let factor = (0.9 * worst.max(1e-10).powf(-0.2)).clamp(0.2, 5.0);
            if worst <= 1.0 {
                time = if last { to } else { time + h };
                next.iter_mut().for_each(|v| *v = v.max(0.0));
                *y = next;
                after(time, y);
                slope = self.field.rates(y);
                if !last || factor < 1.0 {
                    self.step = h * factor;
                }
            } else {
                self.step = h * factor;
            }
        }
        Ok(())
    }
}

impl Field<SIZE> for Model {
    fn rates(&self, y: &State) -> State {
        Model::rates(self, y)
    }

    fn longest_step(&self, y: &State, slope: &State) -> f64 {
        time_to_extinction(self, y, slope)
    }

    fn settle(&self, y: &mut State) {
        silence(self, y);
    }
}

fn time_to_extinction(model: &Model, y: &State, slope: &State) -> f64 {
    let limit = model.extinction;
    let line = |state: &State| state[SUSCEPTIBLE] + infected(state);
    [(line(y), line(slope)), (y[RESISTANT], slope[RESISTANT]), (y[RIVAL], slope[RIVAL]), (y[PHAGE], slope[PHAGE])]
        .into_iter()
        .filter(|(amount, change)| limit > 0.0 && *amount >= limit && *change < 0.0)
        .map(|(amount, change)| (amount / limit).ln().max(CLOSE_ENOUGH) * amount / -change)
        .fold(f64::INFINITY, f64::min)
}

fn silence(model: &Model, y: &mut State) {
    let limit = model.extinction;
    if limit <= 0.0 {
        return;
    }
    let line = y[SUSCEPTIBLE] + infected(y);
    if line == 0.0 && y[RESISTANT] == 0.0 && y[PHAGE] == 0.0 && y[RIVAL] == 0.0 {
        return;
    }
    let slope = model.rates(y);
    if line < limit && slope[SUSCEPTIBLE] + slope[INFECTED..].iter().sum::<f64>() < 0.0 {
        y[SUSCEPTIBLE] = 0.0;
        y[INFECTED..].fill(0.0);
    }
    if y[RESISTANT] < limit && slope[RESISTANT] < 0.0 {
        y[RESISTANT] = 0.0;
    }
    if y[RIVAL] < limit && slope[RIVAL] < 0.0 {
        y[RIVAL] = 0.0;
    }
    if y[PHAGE] < limit && slope[PHAGE] < 0.0 && infected(y) < limit {
        y[PHAGE] = 0.0;
    }
}

pub fn simulate(
    model: &Model,
    start: &Start,
    doses: &[Dose],
    duration: f64,
    points: usize,
) -> Result<Series, EngineError> {
    model.check()?;
    within("the duration", duration, 1e-6, 1e5)?;
    within("the number of points", points as f64, 2.0, 100_000.0)?;
    let mut y = [0.0; SIZE];
    y[NUTRIENT] = start.nutrient;
    y[SUSCEPTIBLE] = start.susceptible;
    y[RESISTANT] = start.resistant;
    y[PHAGE] = start.phage;
    y[RIVAL] = start.rival;
    y[IMMUNE] = start.immune;
    if y.iter().any(|v| !v.is_finite() || *v < 0.0) {
        return Err(EngineError::OutOfRange { name: "every starting amount", low: 0.0, high: f64::MAX });
    }
    let mut doses: Vec<Dose> = doses.iter().copied().filter(|dose| dose.time <= duration).collect();
    doses.sort_by(|a, b| a.time.total_cmp(&b.time));
    let last_phage = doses.iter().filter(|d| d.target == Target::Phage).map(|d| d.time).fold(0.0, f64::max);
    let last_bacteria = doses.iter().filter(|d| d.target == Target::Bacteria).map(|d| d.time).fold(0.0, f64::max);
    let mut pending = doses.into_iter().peekable();
    let mut lowest = f64::INFINITY;
    let mut sterile_at = None;
    let mut phages_gone_at = None;
    let mut has_phages = start.phage > 0.0;
    let floor = 1e-3 * model.extinction.max(1e-9);
    let mut integrator = Integrator { field: model, floor, step: 1e-4 * duration.min(1.0), steps: 0 };
    let mut times = Vec::with_capacity(points);
    let mut states = Vec::with_capacity(points);
    let mut now = 0.0;
    for index in 0..points {
        let target = duration * index as f64 / (points - 1) as f64;
        loop {
            let dose = pending.next_if(|dose| dose.time <= target);
            let stop = dose.map_or(target, |dose| dose.time.max(now));
            integrator.advance(&mut y, now, stop, |time, y| {
                model.settle(y);
                let alive = bacteria(y);
                lowest = lowest.min(if alive > 0.0 { alive } else { lowest });
                if alive == 0.0 && time >= last_bacteria {
                    sterile_at.get_or_insert(time);
                }
                if y[PHAGE] == 0.0 && has_phages && time >= last_phage && infected(y) == 0.0 {
                    phages_gone_at.get_or_insert(time);
                }
            })?;
            now = stop;
            let Some(dose) = dose else { break };
            let slot = match dose.target {
                Target::Phage => PHAGE,
                Target::Bacteria => SUSCEPTIBLE,
                Target::Immune => IMMUNE,
            };
            has_phages |= dose.target == Target::Phage;
            y[slot] += dose.amount;
            integrator.step = integrator.step.min(1e-4);
        }
        times.push(target);
        states.push(y);
    }
    Ok(Series { times, states, sterile_at, phages_gone_at, lowest, steps: integrator.steps })
}
