use std::f64::consts::PI;

use rayon::prelude::*;

use crate::error::{within, EngineError};
use crate::food::{Eater, FoodMap};
use crate::model::{Growth, Model, Target, STAGES};
use crate::rng::Rng;
use crate::theory::NEUTROPHIL_SPEED;

pub const WIDTH: f64 = 160.0;
pub const HEIGHT: f64 = 100.0;
pub const DEPTH: f64 = 20.0;
pub const VOLUME_ML: f64 = WIDTH * HEIGHT * DEPTH * 1e-12;
pub const MAX_PHAGES: usize = 60_000;
pub const SHOWN_PHAGES: usize = 7_000;
pub const MAP_STRIDE: usize = 4;
const STEP: f64 = 0.1 / 60.0;
const NEUTROPHIL_REACH: f64 = 7.0;
const NEUTROPHIL_SIGHT: f64 = 45.0;
const CELL_RADIUS: f64 = 0.55;
const SPLIT_LENGTH: f64 = 3.4;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Medium {
    Liquid,
    Gel,
}

impl std::str::FromStr for Medium {
    type Err = EngineError;

    fn from_str(name: &str) -> Result<Self, EngineError> {
        match name {
            "liquid" => Ok(Self::Liquid),
            "gel" => Ok(Self::Gel),
            _ => Err(EngineError::Unknown(format!("there is no medium called '{name}'"))),
        }
    }
}

struct Motion {
    phage: f64,
    bacterium: f64,
    turn: f64,
    reach: f64,
}

impl Medium {
    fn motion(self) -> Motion {
        match self {
            Self::Liquid => Motion { phage: 294.0 * 60.0, bacterium: 40.0 * 60.0, turn: 0.35, reach: 6.0 },
            Self::Gel => Motion { phage: 12.0 * 60.0, bacterium: 0.0, turn: 0.0, reach: 3.0 },
        }
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Tap {
    pub time: f64,
    pub target: Target,
    pub x: f64,
    pub y: f64,
    pub count: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct Settings {
    pub medium: Medium,
    pub hunting: bool,
    pub bacteria: u32,
    pub resistant: u32,
    pub rivals: u32,
    pub phages: u32,
    pub neutrophils: u32,
    pub food: f64,
    pub clustered: bool,
    pub phage_time: f64,
    pub duration: f64,
    pub frames: usize,
    pub seed: u64,
}

#[derive(Clone, Copy)]
enum Health {
    Susceptible,
    Resistant,
    Rival,
    Infected { since: f64, until: f64 },
}

#[derive(Clone)]
struct Bacterium {
    id: u32,
    x: f64,
    y: f64,
    angle: f64,
    born: f64,
    health: Health,
}

#[derive(Clone, Copy)]
struct Virion {
    id: u32,
    x: f64,
    y: f64,
}

struct Paces {
    usual: f64,
    resistant: f64,
    rival: f64,
}

impl Paces {
    fn of(&self, health: Health) -> f64 {
        match health {
            Health::Susceptible => self.usual,
            Health::Resistant => self.resistant,
            Health::Rival => self.rival,
            Health::Infected { .. } => 0.0,
        }
    }
}

struct Neutrophil {
    id: u32,
    x: f64,
    y: f64,
    heading: f64,
    eaten: u32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Incident {
    Burst,
    Eaten,
    Attached,
    Mutant,
}

#[derive(Clone, Copy, Debug)]
pub struct Event {
    pub time: f64,
    pub kind: Incident,
    pub x: f64,
    pub y: f64,
    pub subject: u32,
    pub actor: u32,
}

#[derive(Default)]
pub struct Recording {
    pub times: Vec<f64>,
    pub bacteria_ends: Vec<u32>,
    pub bacteria: Vec<[u32; 3]>,
    pub phage_ends: Vec<u32>,
    pub phages: Vec<[u32; 2]>,
    pub neutrophil_ends: Vec<u32>,
    pub neutrophils: Vec<[u32; 3]>,
    pub events: Vec<Event>,
    pub susceptible: Vec<f64>,
    pub infected: Vec<f64>,
    pub resistant: Vec<f64>,
    pub rival: Vec<f64>,
    pub phage_count: Vec<f64>,
    pub immune: Vec<f64>,
    pub lysed: Vec<f64>,
    pub eaten: Vec<f64>,
    pub divided: Vec<f64>,
    pub food: Vec<f64>,
    pub food_map: Vec<f64>,
    pub born: u32,
    pub thinning: u32,
    pub sterile_at: Option<f64>,
}

fn fold(value: f64, size: f64) -> (f64, bool) {
    let laps = (value / size).floor();
    let inside = value - laps * size;
    let turned = (laps as i64).rem_euclid(2) == 1;
    let place = if turned { size - inside } else { inside };
    (place.clamp(0.0, size - 1e-9), turned)
}

fn bounce(value: f64, size: f64) -> f64 {
    fold(value, size).0
}

fn circle(value: f64, size: f64) -> f64 {
    let folded = value.rem_euclid(size);
    if folded >= size {
        0.0
    } else {
        folded
    }
}

fn gap(from: f64, to: f64, _size: f64) -> f64 {
    to - from
}

pub fn pack_place(x: f64, y: f64) -> u32 {
    let unit = |value: f64, size: f64| ((value / size * 65536.0) as u32).min(65535);
    unit(x, WIDTH) | unit(y, HEIGHT) << 16
}

pub fn unpack_place(packed: u32) -> (f64, f64) {
    let real = |value: u32, size: f64| (value as f64 + 0.5) / 65536.0 * size;
    (real(packed & 0xffff, WIDTH), real(packed >> 16, HEIGHT))
}

struct Grid {
    cell: f64,
    columns: usize,
    rows: usize,
    starts: Vec<usize>,
    members: Vec<u32>,
}

impl Grid {
    fn new(reach: f64, places: &[(f64, f64)]) -> Self {
        let columns = ((WIDTH / reach).ceil() as usize).max(1);
        let rows = ((HEIGHT / reach).ceil() as usize).max(1);
        let cell = reach;
        let mut grid =
            Self { cell, columns, rows, starts: vec![0; columns * rows + 1], members: vec![0; places.len()] };
        let homes: Vec<usize> = places.iter().map(|&(x, y)| grid.home(x, y)).collect();
        homes.iter().for_each(|&home| grid.starts[home + 1] += 1);
        for i in 0..columns * rows {
            grid.starts[i + 1] += grid.starts[i];
        }
        let mut next = grid.starts.clone();
        for (index, home) in homes.into_iter().enumerate() {
            grid.members[next[home]] = index as u32;
            next[home] += 1;
        }
        grid
    }

    fn column_row(&self, x: f64, y: f64) -> (usize, usize) {
        let place = |value: f64, size: f64, count: usize| {
            ((value / size * count as f64).floor().max(0.0) as usize).min(count - 1)
        };
        (place(x, WIDTH, self.columns), place(y, HEIGHT, self.rows))
    }

    fn home(&self, x: f64, y: f64) -> usize {
        let (column, row) = self.column_row(x, y);
        row * self.columns + column
    }

    fn near(&self, x: f64, y: f64, mut visit: impl FnMut(usize)) {
        let (column, row) = self.column_row(x, y);
        for r in row.saturating_sub(1)..(row + 2).min(self.rows) {
            for c in column.saturating_sub(1)..(column + 2).min(self.columns) {
                let cell = r * self.columns + c;
                self.members[self.starts[cell]..self.starts[cell + 1]].iter().for_each(|&m| visit(m as usize));
            }
        }
    }

    fn within(&self, x: f64, y: f64, places: &[(f64, f64)], mut visit: impl FnMut(usize)) {
        self.near(x, y, |index| {
            let (dx, dy) = (gap(x, places[index].0, WIDTH), gap(y, places[index].1, HEIGHT));
            if dx * dx + dy * dy < self.cell * self.cell {
                visit(index);
            }
        });
    }
}

struct Drop<'a> {
    model: &'a Model,
    settings: &'a Settings,
    motion: Motion,
    rng: Rng,
    next_id: u32,
    next_phage: u32,
    bacteria: Vec<Bacterium>,
    phages: Vec<Virion>,
    neutrophils: Vec<Neutrophil>,
    events: Vec<Event>,
    lysed: u32,
    eaten: u32,
    born: u32,
    food: f64,
    meals: Vec<Vec<Eater>>,
}

impl Drop<'_> {
    fn density(&self) -> f64 {
        self.bacteria.len() as f64 / VOLUME_ML
    }

    fn id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id
    }

    fn add_bacteria(&mut self, count: u32, place: Option<(f64, f64)>, health: Health, now: f64) {
        for _ in 0..count {
            let (x, y) = self.place(place, 3.0);
            let angle = self.rng.between(0.0, PI);
            let born = now - self.rng.exponential(self.model.growth.maximum().max(0.1)).min(2.0);
            let id = self.id();
            self.bacteria.push(Bacterium { id, x, y, angle, born, health });
        }
    }

    fn add_phages(&mut self, count: u32, place: Option<(f64, f64)>, spread: f64) {
        for _ in 0..count {
            let (x, y) = self.place(place, spread);
            self.next_phage += 1;
            self.phages.push(Virion { id: self.next_phage, x, y });
        }
    }

    fn add_neutrophils(&mut self, count: u32, place: Option<(f64, f64)>) {
        for _ in 0..count {
            let (x, y) = self.place(place, 6.0);
            let heading = self.rng.between(-PI, PI);
            let id = self.id();
            self.neutrophils.push(Neutrophil { id, x, y, heading, eaten: 0 });
        }
    }

    fn place(&mut self, around: Option<(f64, f64)>, spread: f64) -> (f64, f64) {
        match around {
            Some((x, y)) => {
                let (dx, dy) = self.rng.kick(spread);
                (bounce(x + dx, WIDTH), bounce(y + dy, HEIGHT))
            }
            None => (self.rng.between(0.0, WIDTH), self.rng.between(0.0, HEIGHT)),
        }
    }

    fn report(&mut self, time: f64, kind: Incident, x: f64, y: f64, subject: u32, actor: u32) {
        self.events.push(Event { time, kind, x, y, subject, actor });
    }

    fn step_phages(&mut self, now: f64) {
        if self.phages.is_empty() {
            return;
        }
        let spread = (2.0 * self.motion.phage * STEP).sqrt();
        let fade = 1.0 - libm::exp(-self.model.phage.decay * STEP);
        let reach = self.motion.reach;
        let hunger = self.model.phage.adsorption * 1e12 * STEP / (PI * reach * reach * DEPTH);
        let targets: Vec<usize> =
            (0..self.bacteria.len()).filter(|&i| matches!(self.bacteria[i].health, Health::Susceptible)).collect();
        let places: Vec<(f64, f64)> = targets.iter().map(|&i| (self.bacteria[i].x, self.bacteria[i].y)).collect();
        let grid = Grid::new(reach, &places);
        let mut taken = vec![false; targets.len()];
        let mut phages = std::mem::take(&mut self.phages);
        phages.retain_mut(|phage| {
            if fade > 0.0 && self.rng.chance(fade) {
                return false;
            }
            let (dx, dy) = self.rng.kick(spread);
            phage.x = bounce(phage.x + dx, WIDTH);
            phage.y = bounce(phage.y + dy, HEIGHT);
            if targets.is_empty() {
                return true;
            }
            let mut near = [0usize; 64];
            let mut count = 0;
            grid.within(phage.x, phage.y, &places, |index| {
                if !taken[index] && count < near.len() {
                    near[count] = index;
                    count += 1;
                }
            });
            if count == 0 || !self.rng.chance(1.0 - libm::exp(-hunger * count as f64)) {
                return true;
            }
            let chosen = near[(self.rng.uniform() * count as f64) as usize];
            taken[chosen] = true;
            let until = now + STEP + self.rng.erlang(self.model.phage.latency.max(1e-6), STAGES);
            let victim = &mut self.bacteria[targets[chosen]];
            victim.health = Health::Infected { since: now, until };
            let (x, y, id) = (victim.x, victim.y, victim.id);
            self.report(now, Incident::Attached, x, y, id, phage.id);
            false
        });
        self.phages = phages;
    }

    fn step_lysis(&mut self, now: f64) {
        let burst = self.model.phage.burst;
        let mut bacteria = std::mem::take(&mut self.bacteria);
        bacteria.retain(|cell| {
            let Health::Infected { until, .. } = cell.health else { return true };
            if until > now {
                return true;
            }
            let extra = self.rng.chance(burst.fract()) as u32;
            let first = self.next_phage + 1;
            self.add_phages(burst as u32 + extra, Some((cell.x, cell.y)), 1.2);
            self.report(now, Incident::Burst, cell.x, cell.y, cell.id, first);
            self.lysed += 1;
            false
        });
        self.bacteria = bacteria;
    }

    fn paces(&self) -> Paces {
        let usual = self.model.growth.speed(self.density(), self.food);
        let rival = self.model.rival.map_or(usual, |rival| rival.growth.speed(self.density(), self.food));
        Paces { usual, resistant: usual * (1.0 - self.model.cost), rival }
    }

    fn appetite(&self, health: Health, paces: &Paces) -> f64 {
        let growth = match (health, self.model.rival) {
            (Health::Rival, Some(rival)) => rival.growth,
            _ => self.model.growth,
        };
        match growth {
            Growth::Monod { cells_per_unit, .. } => paces.of(health) / cells_per_unit,
            Growth::Logistic { .. } => 0.0,
        }
    }

    fn eat(&mut self, paces: &Paces) -> f64 {
        let wanted: f64 =
            self.bacteria.iter().map(|cell| self.appetite(cell.health, paces)).sum::<f64>() * STEP / VOLUME_ML;
        if wanted <= 0.0 {
            return 1.0;
        }
        let ration = (self.food / wanted).min(1.0);
        self.food = (self.food - wanted).max(0.0);
        ration
    }

    fn step_growth(&mut self, now: f64) {
        let paces = self.paces();
        let ration = self.eat(&paces);
        for index in 0..self.bacteria.len() {
            let health = self.bacteria[index].health;
            if matches!(health, Health::Infected { .. }) {
                continue;
            }
            let pace = ration * paces.of(health);
            if !self.rng.chance(1.0 - libm::exp(-pace * STEP)) {
                continue;
            }
            let half = SPLIT_LENGTH / 4.0;
            let mut child = self.bacteria[index].clone();
            let (dx, dy) = (half * libm::cos(child.angle), half * libm::sin(child.angle));
            let (x, turned_x) = fold(child.x + dx, WIDTH);
            let (y, turned_y) = fold(child.y + dy, HEIGHT);
            child.x = x;
            child.y = y;
            child.angle = turn_back(child.angle, turned_x, turned_y) + self.rng.between(-0.3, 0.3);
            child.born = now;
            child.id = self.id();
            if matches!(child.health, Health::Susceptible) && self.rng.chance(self.model.mutation) {
                child.health = Health::Resistant;
                self.report(now, Incident::Mutant, child.x, child.y, child.id, 0);
            }
            self.born += 1;
            let mother = &mut self.bacteria[index];
            let (x, turned_x) = fold(mother.x - dx, WIDTH);
            let (y, turned_y) = fold(mother.y - dy, HEIGHT);
            mother.x = x;
            mother.y = y;
            mother.angle = turn_back(mother.angle, turned_x, turned_y) + self.rng.between(-0.3, 0.3);
            mother.born = now;
            self.bacteria.push(child);
        }
    }

    fn step_neutrophils(&mut self, now: f64) {
        let Some(immunity) = self.model.immunity else { return };
        let arrivals = immunity.arrival(self.neutrophils.len() as f64 / VOLUME_ML, self.density()) * VOLUME_ML;
        if self.rng.chance(1.0 - libm::exp(-arrivals * STEP)) {
            let side = if self.rng.chance(0.5) { 0.0 } else { WIDTH - 0.01 };
            let y = self.rng.between(0.0, HEIGHT);
            self.add_neutrophils(1, Some((side, y)));
        }
        if self.neutrophils.is_empty() {
            return;
        }
        let area = PI * NEUTROPHIL_REACH * NEUTROPHIL_REACH;
        let stride = NEUTROPHIL_SPEED * 60.0 * STEP;
        let everywhere = self.density();
        let centres: Vec<(f64, f64)> = self.neutrophils.iter().map(|n| (n.x, n.y)).collect();
        for index in 0..self.neutrophils.len() {
            let (x, y) = centres[index];
            let mut pull = (0.0, 0.0);
            let mut reachable = Vec::new();
            for (i, cell) in self.bacteria.iter().enumerate() {
                let (dx, dy) = (gap(x, cell.x, WIDTH), gap(y, cell.y, HEIGHT));
                let distance = libm::hypot(dx, dy);
                if distance < NEUTROPHIL_REACH {
                    reachable.push(i);
                }
                if distance < NEUTROPHIL_SIGHT {
                    let weight = 1.0 / (distance * (distance + 6.0) + 1.0);
                    pull = (pull.0 + weight * dx, pull.1 + weight * dy);
                }
            }
            for (other, &(ox, oy)) in centres.iter().enumerate() {
                let (dx, dy) = (gap(x, ox, WIDTH), gap(y, oy, HEIGHT));
                let distance = libm::hypot(dx, dy);
                if other != index && distance < 11.0 {
                    let push = 0.4 * (11.0 - distance) / (distance + 0.1);
                    pull = (pull.0 - push * dx, pull.1 - push * dy);
                }
            }
            let wobble = self.rng.between(-0.5, 0.5);
            let hunting = self.settings.hunting && libm::hypot(pull.0, pull.1) > 1e-6;
            let cell = &mut self.neutrophils[index];
            if hunting {
                cell.heading += 0.35 * gap(cell.heading, libm::atan2(pull.1, pull.0), 2.0 * PI);
            }
            cell.heading += wobble;
            let pace = if hunting && reachable.len() > 2 { 0.4 * stride } else { stride };
            let (nx, turned_x) = fold(x + pace * libm::cos(cell.heading), WIDTH);
            let (ny, turned_y) = fold(y + pace * libm::sin(cell.heading), HEIGHT);
            cell.x = nx;
            cell.y = ny;
            cell.heading = turn_back(cell.heading, turned_x, turned_y);
            if reachable.is_empty() {
                continue;
            }
            let local = reachable.len() as f64 / (area * DEPTH * 1e-12);
            let crowd = if self.settings.hunting { local } else { everywhere };
            let rate = immunity.kill * local / (1.0 + crowd / immunity.half_kill);
            if self.rng.chance(1.0 - libm::exp(-rate * STEP)) {
                let chosen = reachable[(self.rng.uniform() * reachable.len() as f64) as usize];
                let victim = self.bacteria.swap_remove(chosen);
                self.neutrophils[index].eaten += 1;
                self.eaten += 1;
                let actor = self.neutrophils[index].id;
                self.report(now, Incident::Eaten, victim.x, victim.y, victim.id, actor);
            }
        }
    }

    fn step_bacteria(&mut self, now: f64) {
        let spread = (2.0 * self.motion.bacterium * STEP).sqrt();
        let turn = self.motion.turn;
        if spread > 0.0 {
            for cell in &mut self.bacteria {
                let along = self.rng.between(-1.0, 1.0) * spread * 2.1;
                let (dx, dy) = self.rng.kick(0.4 * spread);
                let (x, turned_x) = fold(cell.x + along * libm::cos(cell.angle) + dx, WIDTH);
                let (y, turned_y) = fold(cell.y + along * libm::sin(cell.angle) + dy, HEIGHT);
                cell.x = x;
                cell.y = y;
                cell.angle = turn_back(cell.angle, turned_x, turned_y) + self.rng.between(-turn, turn);
            }
        }
        self.shove(now);
    }

    fn shove(&mut self, now: f64) {
        let growth = self.model.growth.maximum();
        let places: Vec<(f64, f64)> = self.bacteria.iter().map(|c| (c.x, c.y)).collect();
        let grid = Grid::new(SPLIT_LENGTH + 2.0 * CELL_RADIUS, &places);
        let beads: Vec<[(f64, f64); 3]> = self
            .bacteria
            .iter()
            .map(|c| {
                let half = 0.5 * length(c, now, growth) - CELL_RADIUS;
                let (dx, dy) = (half * libm::cos(c.angle), half * libm::sin(c.angle));
                [(-dx, -dy), (0.0, 0.0), (dx, dy)]
            })
            .collect();
        let mut push = vec![(0.0, 0.0, 0.0); places.len()];
        for (i, &(x, y)) in places.iter().enumerate() {
            grid.near(x, y, |j| {
                if i == j {
                    return;
                }
                let (cx, cy) = (gap(x, places[j].0, WIDTH), gap(y, places[j].1, HEIGHT));
                for a in beads[i] {
                    for b in beads[j] {
                        let (dx, dy) = (cx + b.0 - a.0, cy + b.1 - a.1);
                        let distance = libm::hypot(dx, dy).max(1e-3);
                        let overlap = 2.0 * CELL_RADIUS - distance;
                        if overlap > 0.0 {
                            let (fx, fy) = (-0.22 * overlap * dx / distance, -0.22 * overlap * dy / distance);
                            push[i].0 += fx;
                            push[i].1 += fy;
                            push[i].2 += 0.25 * (a.0 * fy - a.1 * fx);
                        }
                    }
                }
            });
        }
        for ((cell, (dx, dy, turn)), beads) in self.bacteria.iter_mut().zip(push).zip(&beads) {
            let half = libm::hypot(beads[2].0, beads[2].1) + CELL_RADIUS;
            cell.x = (cell.x + dx.clamp(-1.0, 1.0)).clamp(half.min(0.5 * WIDTH), WIDTH - half.min(0.5 * WIDTH));
            cell.y = (cell.y + dy.clamp(-1.0, 1.0)).clamp(half.min(0.5 * HEIGHT), HEIGHT - half.min(0.5 * HEIGHT));
            cell.angle += turn.clamp(-0.3, 0.3);
        }
    }

    fn record(&mut self, now: f64, film: &mut Recording) {
        let growth = self.model.growth.maximum();
        film.times.push(now);
        let (mut susceptible, mut infected, mut resistant, mut rival) = (0.0, 0.0, 0.0, 0.0);
        for cell in &self.bacteria {
            let (state, progress) = match cell.health {
                Health::Susceptible => {
                    susceptible += 1.0;
                    (0, 0.0)
                }
                Health::Infected { since, until } => {
                    infected += 1.0;
                    (1, (now - since) / (until - since))
                }
                Health::Resistant => {
                    resistant += 1.0;
                    (2, 0.0)
                }
                Health::Rival => {
                    rival += 1.0;
                    (3, 0.0)
                }
            };
            let angle = (circle(cell.angle, 2.0 * PI) / (2.0 * PI) * 256.0) as u32 & 255;
            let size = (length(cell, now, growth) * 40.0).min(255.0) as u32;
            let progress = (progress.clamp(0.0, 1.0) * 255.0) as u32;
            film.bacteria.push([cell.id, pack_place(cell.x, cell.y), angle | size << 8 | state << 16 | progress << 24]);
        }
        film.bacteria_ends.push(film.bacteria.len() as u32);
        film.phages.extend(self.phages.iter().map(|p| [p.id, pack_place(p.x, p.y)]));
        film.phage_ends.push(film.phages.len() as u32);
        for cell in &self.neutrophils {
            let heading = (circle(cell.heading, 2.0 * PI) / (2.0 * PI) * 256.0) as u32 & 255;
            film.neutrophils.push([cell.id, pack_place(cell.x, cell.y), heading | cell.eaten.min(65535) << 8]);
        }
        film.neutrophil_ends.push(film.neutrophils.len() as u32);
        film.susceptible.push(susceptible);
        film.infected.push(infected);
        film.resistant.push(resistant);
        film.rival.push(rival);
        film.phage_count.push(self.phages.len() as f64);
        film.immune.push(self.neutrophils.len() as f64);
        film.lysed.push(self.lysed as f64);
        film.eaten.push(self.eaten as f64);
        film.divided.push(self.born as f64);
        if self.model.growth.eats() {
            film.food.push(self.food);
            if (film.food.len() - 1) % MAP_STRIDE != 0 {
                return;
            }
            let paces = self.paces();
            self.meals.push(
                self.bacteria
                    .iter()
                    .map(|cell| Eater { x: cell.x, y: cell.y, uptake: self.appetite(cell.health, &paces) })
                    .collect(),
            );
        }
    }
}

fn turn_back(angle: f64, across: bool, down: bool) -> f64 {
    let turned = if across { PI - angle } else { angle };
    if down {
        -turned
    } else {
        turned
    }
}

fn length(cell: &Bacterium, now: f64, growth: f64) -> f64 {
    let full = SPLIT_LENGTH - 1.6;
    1.6 + full * (1.0 - libm::exp(-growth * (now - cell.born).max(0.0)))
}

fn thin(film: &mut Recording) {
    let mut start = 0;
    let mut peak = 0;
    for &end in &film.phage_ends {
        peak = peak.max(end - start);
        start = end;
    }
    film.thinning = (peak as usize).div_ceil(SHOWN_PHAGES).max(1) as u32;
    if film.thinning == 1 {
        return;
    }
    let all = std::mem::take(&mut film.phages);
    let mut start = 0;
    for end in &mut film.phage_ends {
        film.phages.extend(all[start..*end as usize].iter().filter(|p| p[0] % film.thinning == 0));
        start = *end as usize;
        *end = film.phages.len() as u32;
    }
}

pub fn simulate(model: &Model, settings: &Settings, taps: &[Tap]) -> Result<Recording, EngineError> {
    model.check()?;
    if model.dilution > 0.0 {
        return Err(EngineError::Unknown("the drop is closed: nothing can flow through it".into()));
    }
    within("the food in the drop", settings.food, 0.0, 1e6)?;
    within("the number of bacteria", settings.bacteria as f64, 0.0, 600.0)?;
    within("the number of rival bacteria", settings.rivals as f64, 0.0, 600.0)?;
    within("the number of phages", settings.phages as f64, 0.0, 5000.0)?;
    within("the number of white blood cells", settings.neutrophils as f64, 0.0, 30.0)?;
    within("the duration", settings.duration, STEP, 24.0)?;
    within("the number of frames", settings.frames as f64, 2.0, 2000.0)?;
    let mut drop = Drop {
        model,
        settings,
        motion: settings.medium.motion(),
        rng: Rng::new(settings.seed),
        next_id: 0,
        next_phage: 0,
        bacteria: vec![],
        phages: vec![],
        neutrophils: vec![],
        events: vec![],
        lysed: 0,
        eaten: 0,
        born: 0,
        food: settings.food,
        meals: vec![],
    };
    drop.add_bacteria(settings.bacteria, None, Health::Susceptible, 0.0);
    drop.add_bacteria(settings.resistant, None, Health::Resistant, 0.0);
    drop.add_bacteria(settings.rivals, None, Health::Rival, 0.0);
    drop.add_neutrophils(settings.neutrophils, None);
    let mut taps = taps.to_vec();
    let place = if settings.clustered { (0.5 * WIDTH, 0.5 * HEIGHT) } else { (-1.0, -1.0) };
    let first =
        Tap { time: settings.phage_time, target: Target::Phage, x: place.0, y: place.1, count: settings.phages };
    taps.insert(0, first);
    taps.sort_by(|a, b| a.time.total_cmp(&b.time));
    let mut pending = taps.into_iter().peekable();
    let mut film = Recording::default();
    let total = (settings.duration / STEP).ceil() as usize;
    let mut shot = 0;
    for step in 0..=total {
        let now = step as f64 * STEP;
        while let Some(tap) = pending.next_if(|tap| tap.time <= now + 1e-9) {
            let place = (tap.x >= 0.0).then_some((tap.x, tap.y));
            match tap.target {
                Target::Phage => drop.add_phages(tap.count, place, 2.5),
                Target::Bacteria => drop.add_bacteria(tap.count, place, Health::Susceptible, now),
                Target::Immune => drop.add_neutrophils(tap.count, place),
            }
        }
        while shot < settings.frames && shot * total <= step * (settings.frames - 1) {
            drop.record(now, &mut film);
            shot += 1;
        }
        if drop.bacteria.is_empty() {
            film.sterile_at.get_or_insert(now);
        } else {
            film.sterile_at = None;
        }
        if step == total {
            break;
        }
        drop.step_growth(now);
        drop.step_phages(now);
        drop.step_lysis(now + STEP);
        drop.step_neutrophils(now);
        drop.step_bacteria(now);
        if drop.phages.len() > MAX_PHAGES {
            return Err(EngineError::TooManyPhages(MAX_PHAGES));
        }
    }
    film.events = drop.events;
    film.born = drop.born;
    let map = FoodMap::shared();
    film.food_map = drop.meals.par_iter().flat_map_iter(|eaters| map.differences(eaters)).collect();
    thin(&mut film);
    Ok(film)
}
