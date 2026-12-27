use std::f64::consts::TAU;
use std::sync::OnceLock;

use crate::drop::{DEPTH, HEIGHT, WIDTH};

pub const COLUMNS: usize = 40;
pub const ROWS: usize = 28;
pub const DIFFUSION: f64 = 600.0 * 3600.0;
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
        let mut response = vec![0.0; COLUMNS * ROWS];
        for (place, value) in response.iter_mut().enumerate() {
            let (x, y) = ((place % COLUMNS) as f64 / COLUMNS as f64, (place / COLUMNS) as f64 / ROWS as f64);
            for wave in 1..COLUMNS * ROWS {
                let (across, down) = (wave % COLUMNS, wave / COLUMNS);
                let kx = TAU * signed(across, COLUMNS) / WIDTH;
                let ky = TAU * signed(down, ROWS) / HEIGHT;
                *value += (TAU * (across as f64 * x + down as f64 * y)).cos() / (DIFFUSION * (kx * kx + ky * ky));
            }
            *value /= (COLUMNS * ROWS) as f64;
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
            for (line, cells) in food.chunks_exact_mut(COLUMNS).enumerate() {
                let start = (line + ROWS - row) % ROWS * COLUMNS;
                let response = &self.response[start..start + COLUMNS];
                let (left, right) = cells.split_at_mut(column);
                right.iter_mut().zip(response).for_each(|(cell, share)| *cell -= eaten * share);
                left.iter_mut().zip(&response[COLUMNS - column..]).for_each(|(cell, share)| *cell -= eaten * share);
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
                    let column = (left + dx).rem_euclid(COLUMNS as f64) as usize % COLUMNS;
                    let row = (top + dy).rem_euclid(ROWS as f64) as usize % ROWS;
                    uptake[row * COLUMNS + column] += eater.uptake * across * down / CELL_ML;
                }
            }
        }
        self.settle(&uptake)
    }
}
