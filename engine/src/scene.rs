use crate::render::{Canvas, Colour, Point, INFECTED, PHAGE, RESISTANT, RIVAL, SUSCEPTIBLE};

const DEAD: Colour = [0.42, 0.35, 0.39];
const KILLER: Colour = [0.000, 0.659, 0.533];
const NUCLEUS: Colour = [0.05, 0.10, 0.20];
const WALL: Colour = [0.63, 0.72, 0.86];
const PLASMA: Colour = [0.20, 0.33, 0.52];
const FLESH: Colour = [0.35, 0.16, 0.26];
const MOST: usize = 34;

pub enum Scene {
    Flask { bacteria: f64, infected: f64, resistant: f64, rival: f64, phages: f64, food: f64, floor: f64 },
    Lung { bacteria: f64, infected: f64, resistant: f64, phages: f64, immune: f64, floor: f64 },
    Airway { sick: f64, dead: f64, virus: f64, guards: f64, floor: f64 },
    Blood { sick: f64, crowd: f64, virus: f64, guards: f64, floor: f64 },
    Skin { layers: [f64; 4], virus: f64, guards: f64, floor: f64 },
}

fn noise(seed: usize) -> f64 {
    let mut state = (seed as u64).wrapping_mul(0x9e37_79b9_7f4a_7c15).wrapping_add(0x0123_4567_89ab_cdef);
    state ^= state >> 30;
    state = state.wrapping_mul(0xbf58_476d_1ce4_e5b9);
    state ^= state >> 27;
    (state >> 11) as f64 / (1u64 << 53) as f64
}

fn crowd(value: f64, floor: f64) -> usize {
    if value <= floor {
        return 0;
    }
    ((3.4 * (value / floor).log10()).round() as usize).clamp(1, MOST)
}

struct Brush<'a> {
    canvas: &'a mut Canvas,
    width: f64,
    height: f64,
}

impl Brush<'_> {
    fn unit(&self) -> f64 {
        self.width.min(self.height)
    }

    fn virion(&mut self, x: f64, y: f64, size: f64, seed: usize) {
        self.canvas.disc((x, y), size, PHAGE, 0.95);
        for spike in 0..6 {
            let angle = std::f64::consts::TAU * (spike as f64 / 6.0 + 0.1 * noise(seed));
            let reach = 1.7 * size;
            self.canvas.disc((x + reach * angle.cos(), y + reach * angle.sin()), 0.42 * size, PHAGE, 0.75);
        }
    }

    fn killer(&mut self, x: f64, y: f64, size: f64) {
        self.canvas.disc((x, y), size, KILLER, 0.85);
        self.canvas.disc((x - 0.2 * size, y - 0.1 * size), 0.52 * size, NUCLEUS, 0.8);
    }

    fn cell(&mut self, centre: Point, wide: f64, tall: f64, state: usize) {
        let colour = [SUSCEPTIBLE, INFECTED, DEAD][state];
        let alpha = if state == 2 { 0.75 } else { 0.9 };
        self.canvas.ellipse(centre, wide / 2.0, tall / 2.0, colour, alpha, true);
        let nucleus = if state == 1 { PHAGE } else { NUCLEUS };
        self.canvas.disc(centre, 0.24 * wide.min(tall), nucleus, 0.8);
    }

    fn bacteria(&mut self, place: impl Fn(f64, f64) -> Point, counts: [f64; 4], floor: f64, size: f64) {
        for (state, value) in counts.into_iter().enumerate() {
            let colour = [SUSCEPTIBLE, INFECTED, RESISTANT, RIVAL][state];
            for i in 0..crowd(value, floor) {
                let seed = 160 * state + i;
                let (x, y) = place(noise(seed), noise(seed + 1));
                let angle = std::f64::consts::TAU * noise(seed + 2);
                let half = size * (0.9 + 0.5 * noise(seed + 3));
                self.canvas.capsule(
                    (x - half * angle.cos(), y - half * angle.sin()),
                    (x + half * angle.cos(), y + half * angle.sin()),
                    0.62 * size,
                    colour,
                    1.0,
                    true,
                );
            }
        }
    }
}

fn flask(brush: &mut Brush, counts: [f64; 4], phages: f64, food: f64, floor: f64) {
    let (w, h) = (brush.width, brush.height);
    let alive: f64 = counts.iter().sum();
    let cloudy = (alive.max(1.0).log10() / 9.0).clamp(0.0, 1.0) as f32;
    let liquid = [
        0.10 + 0.34 * food as f32 + 0.30 * cloudy,
        0.17 + 0.17 * food as f32 + 0.30 * cloudy,
        0.34 - 0.10 * food as f32 + 0.26 * cloudy,
    ];
    let top = 0.3 * h;
    brush.canvas.shape([0.06 * w, top, 0.94 * w, 0.94 * h], liquid, |_, y| {
        ((0.75 + 0.25 * (y - top) / (0.64 * h)) as f32, 1.0)
    });
    brush.canvas.capsule((0.06 * w, top), (0.94 * w, top), 0.008 * h, WALL, 0.45, false);
    let place = |x: f64, y: f64| (0.09 * w + x * 0.82 * w, top + 0.06 * h + y * 0.56 * h);
    let unit = 0.016 * brush.unit();
    brush.bacteria(place, counts, floor, unit);
    for i in 0..crowd(phages, floor) {
        let (x, y) = place(noise(900 + i), noise(901 + i));
        brush.virion(x, y, 0.5 * unit, i);
    }
}

fn lung(brush: &mut Brush, bacteria: f64, infected: f64, resistant: f64, phages: f64, immune: f64, floor: f64) {
    let (w, h) = (brush.width, brush.height);
    brush.canvas.shape([0.0, 0.0, w, h], FLESH, |_, y| ((0.25 + 0.5 * (y / h)) as f32, 1.0));
    for i in 0..26 {
        let (x, y) = (noise(40 + i) * w, noise(41 + i) * h);
        brush.canvas.disc((x, y), 0.05 * brush.unit(), [0.10, 0.06, 0.12], 0.5);
    }
    let unit = 0.017 * brush.unit();
    let place = |x: f64, y: f64| (0.06 * w + x * 0.88 * w, 0.06 * h + y * 0.88 * h);
    brush.bacteria(place, [bacteria, infected, resistant, 0.0], floor, unit);
    for i in 0..crowd(phages, floor) {
        let (x, y) = place(noise(700 + i), noise(701 + i));
        brush.virion(x, y, 0.5 * unit, i);
    }
    for i in 0..crowd(immune, floor).min(7) {
        let (x, y) = place(noise(800 + i), noise(801 + i));
        brush.killer(x, y, 1.6 * unit);
    }
}

fn lining(brush: &mut Brush, sick: f64, dead: f64, virus: f64, guards: f64, floor: f64) {
    let (w, h) = (brush.width, brush.height);
    brush.canvas.shape([0.0, 0.0, w, 0.44 * h], PLASMA, |_, y| ((0.30 * (1.0 - y / (0.44 * h))) as f32, 1.0));
    let columns = ((w / (0.11 * h)).round() as usize).clamp(8, 40);
    let step = w / columns as f64;
    let wide = 0.94 * step;
    let tall = 0.42 * h;
    let middle = 0.46 * h + tall / 2.0;
    let mut order: Vec<usize> = (0..columns).collect();
    order.sort_by(|a, b| noise(*a + 3).total_cmp(&noise(*b + 3)));
    let gone = (dead.clamp(0.0, 1.0) * columns as f64).round() as usize;
    let ill = (sick.clamp(0.0, 1.0) * columns as f64).round() as usize;
    for (rank, column) in order.into_iter().enumerate() {
        let state = if rank < gone {
            2
        } else if rank < gone + ill {
            1
        } else {
            0
        };
        let x = (column as f64 + 0.5) * step;
        let shrink = if state == 2 { 0.82 } else { 1.0 };
        brush.cell((x, middle), wide * shrink, tall * shrink, state);
    }
    let unit = 0.013 * brush.unit();
    for i in 0..crowd(virus, floor) {
        let (x, y) = (noise(300 + i) * w, 0.03 * h + noise(301 + i) * 0.36 * h);
        brush.virion(x, y, unit, i);
    }
    brush.canvas.capsule((0.0, 0.9 * h), (w, 0.9 * h), 0.009 * h, WALL, 0.6, false);
    let count = crowd(guards, floor).min(6);
    for i in 0..count {
        let x = ((i as f64 + 0.5) / count as f64) * w;
        brush.killer(x, 0.955 * h, 2.4 * unit);
    }
}

fn blood(brush: &mut Brush, sick: f64, filled: f64, virus: f64, guards: f64, floor: f64) {
    let (w, h) = (brush.width, brush.height);
    brush.canvas.shape([0.0, 0.0, w, h], PLASMA, |_, y| ((0.16 + 0.2 * (y / h)) as f32, 1.0));
    let columns = ((w / (0.11 * w.min(1.8 * h))).round() as usize).clamp(4, 14);
    let rows = ((h / (w / columns as f64)).round() as usize).clamp(2, 9);
    let step = w / columns as f64;
    let room = ((columns * rows) as f64 * filled.clamp(0.0, 1.0)).round().max(1.0) as usize;
    let mut places: Vec<(usize, f64)> = (0..columns * rows).map(|i| (i, noise(i + 11))).collect();
    places.sort_by(|a, b| a.1.total_cmp(&b.1));
    places.truncate(room);
    let ill = (sick.clamp(0.0, 1.0) * places.len() as f64).round() as usize;
    for (rank, (index, _)) in places.into_iter().enumerate() {
        let state = usize::from(rank < ill);
        let (column, row) = (index % columns, index / columns);
        let x = (column as f64 + 0.5 + 0.3 * (noise(index) - 0.5) + (row % 2) as f64 / 2.0) * step;
        let y = (row as f64 + 0.5 + 0.3 * (noise(index + 5) - 0.5)) * (h / rows as f64);
        let size = 0.33 * step;
        brush.cell((x, y), 2.0 * size, 2.0 * size, state);
    }
    let unit = 0.012 * brush.unit();
    for i in 0..crowd(virus, floor) {
        brush.virion(noise(500 + i) * w, noise(501 + i) * h, unit, i);
    }
    for i in 0..crowd(guards, floor).min(5) {
        brush.killer(noise(600 + i) * w, noise(601 + i) * h, 2.6 * unit);
    }
}

fn skin(brush: &mut Brush, layers: [f64; 4], virus: f64, guards: f64, floor: f64) {
    let (w, h) = (brush.width, brush.height);
    let bands = [(0.14, 0.3, 2, 0.3), (0.3, 0.55, 3, 0.52), (0.55, 0.74, 3, 0.78), (0.74, 0.88, 2, 1.0)];
    brush.canvas.shape([0.0, 0.0, w, 0.14 * h], PLASMA, |_, y| ((0.3 * (1.0 - y / (0.14 * h))) as f32, 1.0));
    for (band, (top, bottom, rows, flat)) in bands.into_iter().enumerate() {
        let sick = layers[band].clamp(0.0, 1.0);
        let tall = (bottom - top) * h;
        let high = 0.42 * tall / rows as f64;
        let wide = high / flat;
        let across = ((0.5 * w / wide).round() as usize).max(4);
        for row in 0..rows {
            for column in 0..across {
                let seed = 97 * (100.0 * top) as usize + 11 * row + column;
                let x =
                    ((column as f64 + 0.5 + 0.26 * (noise(seed) - 0.5) + (row % 2) as f64 / 2.0) / across as f64) * w;
                let y = top * h + ((row as f64 + 0.5) / rows as f64) * tall;
                let jiggle = 0.85 + 0.3 * noise(seed + 3);
                let state = usize::from(noise(seed + 9) < sick);
                brush.cell((x, y), 2.0 * wide * jiggle, 2.0 * high * jiggle, state);
            }
        }
    }
    brush.canvas.capsule((0.0, 0.895 * h), (w, 0.895 * h), 0.008 * h, WALL, 0.6, false);
    let unit = 0.012 * brush.unit();
    for i in 0..crowd(virus, floor) {
        brush.virion(noise(200 + i) * w, 0.02 * h + noise(201 + i) * 0.1 * h, unit, i);
    }
    let count = crowd(guards, floor).min(6);
    for i in 0..count {
        let x = ((i as f64 + 0.5) / count as f64) * w;
        brush.killer(x, 0.955 * h, 2.2 * unit);
    }
}

pub fn scene_picture(scene: &Scene, width: usize, height: usize) -> Canvas {
    let mut canvas = Canvas::new(width, height);
    {
        let mut brush = Brush { canvas: &mut canvas, width: width as f64, height: height as f64 };
        match *scene {
            Scene::Flask { bacteria, infected, resistant, rival, phages, food, floor } => {
                flask(&mut brush, [bacteria, infected, resistant, rival], phages, food, floor)
            }
            Scene::Lung { bacteria, infected, resistant, phages, immune, floor } => {
                lung(&mut brush, bacteria, infected, resistant, phages, immune, floor)
            }
            Scene::Airway { sick, dead, virus, guards, floor } => lining(&mut brush, sick, dead, virus, guards, floor),
            Scene::Blood { sick, crowd, virus, guards, floor } => blood(&mut brush, sick, crowd, virus, guards, floor),
            Scene::Skin { layers, virus, guards, floor } => skin(&mut brush, layers, virus, guards, floor),
        }
    }
    canvas
}
