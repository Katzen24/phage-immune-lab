use rayon::prelude::*;

use crate::model::{Dose, Growth, Model, Target, STAGES};
use crate::rng::Rng;

const MAX_EVENTS: usize = 6_000_000;

#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Counts {
    pub susceptible: u32,
    pub infected: u32,
    pub resistant: u32,
    pub phages: u32,
    pub immune: u32,
    pub rival: u32,
}

impl Counts {
    pub fn bacteria(&self) -> u32 {
        self.susceptible + self.infected + self.resistant + self.rival
    }
}

struct Tank<'a> {
    model: &'a Model,
    volume: f64,
    counts: Counts,
    food: Option<f64>,
    waiting: Vec<f64>,
}

impl Tank<'_> {
    fn speed(&self, growth: &Growth, density: f64) -> f64 {
        match (growth, self.food) {
            (Growth::Monod { rate, .. }, None) => *rate,
            (_, food) => growth.speed(density, food.unwrap_or(0.0)),
        }
    }

    fn feed(&mut self, growth: Growth) {
        if let (Growth::Monod { cells_per_unit, .. }, Some(food)) = (growth, self.food) {
            self.food = Some((food - 1.0 / (cells_per_unit * self.volume)).max(0.0));
        }
    }

    fn rates(&self) -> [f64; 10] {
        let Counts { susceptible, resistant, phages, immune, rival, .. } = self.counts;
        let density = self.counts.bacteria() as f64 / self.volume;
        let speed = self.speed(&self.model.growth, density);
        let rival_speed = self.model.rival.map_or(0.0, |other| self.speed(&other.growth, density));
        let (s, r) = (susceptible as f64, resistant as f64);
        let killing = self.model.immunity.map_or(0.0, |i| i.killing(immune as f64 / self.volume, density));
        let leaving = killing + self.model.dilution;
        let arrival =
            self.model.immunity.map_or(0.0, |i| i.arrival(immune as f64 / self.volume, density) * self.volume);
        [
            speed * s,
            speed * (1.0 - self.model.cost) * r,
            self.model.phage.attack(phages as f64 / self.volume) * s,
            (self.model.phage.decay + self.model.dilution) * phages as f64,
            leaving * s,
            leaving * r,
            leaving * self.counts.infected as f64,
            arrival,
            rival_speed * rival as f64,
            leaving * rival as f64,
        ]
    }

    fn fire(&mut self, event: usize, now: f64, rng: &mut Rng) {
        match event {
            0 | 1 => self.feed(self.model.growth),
            8 => self.model.rival.into_iter().for_each(|rival| self.feed(rival.growth)),
            _ => {}
        }
        let counts = &mut self.counts;
        match event {
            0 if rng.chance(self.model.mutation) => counts.resistant += 1,
            0 => counts.susceptible += 1,
            1 => counts.resistant += 1,
            2 => {
                counts.susceptible -= 1;
                counts.phages -= 1;
                if self.model.phage.latency > 0.0 {
                    counts.infected += 1;
                    let ready = now + rng.erlang(self.model.phage.latency, STAGES);
                    self.waiting.push(ready);
                } else {
                    counts.phages += self.model.phage.burst.round() as u32;
                }
            }
            3 => counts.phages -= 1,
            4 => counts.susceptible -= 1,
            5 => counts.resistant -= 1,
            6 => {
                let victim = (rng.uniform() * self.waiting.len() as f64) as usize;
                self.waiting.swap_remove(victim);
                counts.infected -= 1;
            }
            7 => counts.immune += 1,
            8 => counts.rival += 1,
            _ => counts.rival -= 1,
        }
    }

    fn next_lysis(&self) -> Option<(usize, f64)> {
        self.waiting.iter().enumerate().map(|(i, w)| (i, *w)).min_by(|a, b| a.1.total_cmp(&b.1))
    }
}

pub struct Setup<'a> {
    pub volume: f64,
    pub start: Counts,
    pub food: Option<f64>,
    pub doses: &'a [Dose],
}

pub fn run(model: &Model, setup: &Setup, times: &[f64], seed: u64) -> Vec<Counts> {
    let &Setup { volume, start, food, doses } = setup;
    let mut rng = Rng::new(seed);
    let mut tank = Tank { model, volume, counts: start, food, waiting: Vec::new() };
    for _ in 0..start.infected {
        tank.waiting.push(rng.erlang(model.phage.latency, STAGES));
    }
    let mut doses: Vec<Dose> = doses.to_vec();
    doses.sort_by(|a, b| a.time.total_cmp(&b.time));
    let mut pending = doses.into_iter().peekable();
    let mut now = 0.0;
    let mut seen = Vec::with_capacity(times.len());
    let mut events = 0;
    for &target in times {
        loop {
            let rates = tank.rates();
            let total: f64 = rates.iter().sum();
            let random = if total > 0.0 && events < MAX_EVENTS { now + rng.exponential(total) } else { f64::INFINITY };
            let lysis = tank.next_lysis();
            let dose_time = pending.peek().map_or(f64::INFINITY, |d| d.time.max(now));
            let lysis_time = lysis.map_or(f64::INFINITY, |(_, t)| t);
            let first = random.min(lysis_time).min(dose_time);
            if first > target {
                now = target;
                break;
            }
            now = first;
            events += 1;
            if first == dose_time {
                let dose = pending.next().expect("the dose was just seen");
                let amount = (dose.amount * volume).round() as u32;
                match dose.target {
                    Target::Phage => tank.counts.phages += amount,
                    Target::Bacteria => tank.counts.susceptible += amount,
                    Target::Immune => tank.counts.immune += amount,
                }
            } else if first == lysis_time {
                let (index, _) = lysis.expect("a finite time comes from a waiting cell");
                tank.waiting.swap_remove(index);
                tank.counts.infected -= 1;
                tank.counts.phages += model.phage.burst.round() as u32;
            } else {
                let mut pick = rng.uniform() * total;
                let mut event = rates.len() - 1;
                for (index, rate) in rates.iter().enumerate() {
                    if pick < *rate {
                        event = index;
                        break;
                    }
                    pick -= rate;
                }
                tank.fire(event, now, &mut rng);
            }
        }
        seen.push(tank.counts);
    }
    seen
}

pub struct Band {
    pub low: Vec<f64>,
    pub mean: Vec<f64>,
    pub high: Vec<f64>,
    pub sterile_share: f64,
}

pub fn band(model: &Model, setup: &Setup, times: &[f64], runs: u64) -> Band {
    let all: Vec<Vec<f64>> = (0..runs)
        .into_par_iter()
        .map(|i| run(model, setup, times, 9000 + i).iter().map(|c| c.bacteria() as f64).collect())
        .collect();
    let mut result = Band { low: vec![], mean: vec![], high: vec![], sterile_share: 0.0 };
    for index in 0..times.len() {
        let mut column: Vec<f64> = all.iter().map(|run| run[index]).collect();
        column.sort_by(f64::total_cmp);
        let at = |share: f64| column[((column.len() - 1) as f64 * share).round() as usize];
        result.low.push(at(0.1));
        result.high.push(at(0.9));
        result.mean.push(column.iter().sum::<f64>() / column.len() as f64);
    }
    result.sterile_share = all.iter().filter(|run| run.last() == Some(&0.0)).count() as f64 / runs as f64;
    result
}
