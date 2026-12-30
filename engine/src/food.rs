use std::f64::consts::TAU;
use std::sync::OnceLock;

use crate::drop::{DEPTH, HEIGHT, WIDTH};

pub const COLUMNS: usize = 64;
pub const ROWS: usize = 40;
pub const DIFFUSION: f64 = 600.0 * 3600.0;
const WIDE: usize = 2 * COLUMNS;
const TALL: usize = 2 * ROWS;
const CELL_ML: f64 = WIDTH * HEIGHT * DEPTH * 1e-12 / (COLUMNS * ROWS) as f64;

#[derive(Clone, Copy, Debug)]
pub struct Eater {
    pub x: f64,
    pub y: f64,
    pub uptake: f64,
}

pub struct FoodMap {
    response: Vec<f64>,
}

fn signed(index: usize, size: usize) -> f64 {
    if 2 * index > size {
        index as f64 - size as f64
    } else {
        index as f64
    }
}

impl Default for FoodMap {
    fn default() -> Self {
        Self::new()
    }
}

impl FoodMap {
    pub fn new() -> Self {
        let mut response = vec![0.0; WIDE * TALL];
        for (place, value) in response.iter_mut().enumerate() {
            let (x, y) = ((place % WIDE) as f64 / WIDE as f64, (place / WIDE) as f64 / TALL as f64);
            for wave in 1..WIDE * TALL {
                let (across, down) = (wave % WIDE, wave / WIDE);
                let kx = TAU * signed(across, WIDE) / (2.0 * WIDTH);
                let ky = TAU * signed(down, TALL) / (2.0 * HEIGHT);
                *value += libm::cos(TAU * (across as f64 * x + down as f64 * y)) / (DIFFUSION * (kx * kx + ky * ky));
            }
            *value /= (WIDE * TALL) as f64;
        }
        Self { response }
    }

    pub fn shared() -> &'static Self {
        static MAP: OnceLock<FoodMap> = OnceLock::new();
        MAP.get_or_init(Self::new)
    }

    pub fn settle(&self, uptake: &[f64]) -> Vec<f64> {
        let mut food = vec![0.0; COLUMNS * ROWS];
        for (source, &eaten) in uptake.iter().enumerate().filter(|(_, eaten)| **eaten > 0.0) {
            let (column, row) = (source % COLUMNS, source / COLUMNS);
            for across in [column, WIDE - 1 - column] {
                for down in [row, TALL - 1 - row] {
                    for (line, cells) in food.chunks_exact_mut(COLUMNS).enumerate() {
                        let start = (line + TALL - down) % TALL * WIDE;
                        let response = &self.response[start..start + WIDE];
                        for (step, cell) in cells.iter_mut().enumerate() {
                            *cell -= eaten * response[(step + WIDE - across) % WIDE];
                        }
                    }
                }
            }
        }
        food
    }

    pub fn differences(&self, eaters: &[Eater]) -> Vec<f64> {
        let mut uptake = vec![0.0; COLUMNS * ROWS];
        for eater in eaters {
            let (x, y) = (eater.x / WIDTH * COLUMNS as f64 - 0.5, eater.y / HEIGHT * ROWS as f64 - 0.5);
            let (left, top) = (x.floor(), y.floor());
            for (dx, across) in [(0.0, 1.0 - (x - left)), (1.0, x - left)] {
                for (dy, down) in [(0.0, 1.0 - (y - top)), (1.0, y - top)] {
                    let column = (left + dx).clamp(0.0, COLUMNS as f64 - 1.0) as usize;
                    let row = (top + dy).clamp(0.0, ROWS as f64 - 1.0) as usize;
                    uptake[row * COLUMNS + column] += eater.uptake * across * down / CELL_ML;
                }
            }
        }
        self.settle(&uptake)
    }
}
