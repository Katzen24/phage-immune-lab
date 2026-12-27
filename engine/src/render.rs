use crate::drop::{unpack_place, Recording, HEIGHT, WIDTH};

type Colour = [f32; 3];
type Point = (f64, f64);

pub const SUSCEPTIBLE: Colour = [0.200, 0.549, 0.929];
pub const INFECTED: Colour = [0.906, 0.400, 0.141];
pub const RESISTANT: Colour = [0.886, 0.302, 0.545];
pub const PHAGE: Colour = [0.824, 0.557, 0.020];
pub const IMMUNE: Colour = [0.000, 0.659, 0.533];
pub const RIVAL: Colour = [0.400, 0.733, 0.255];
const NUCLEUS: Colour = [0.04, 0.30, 0.24];
const INK: Colour = [0.91, 0.93, 0.96];
const SOFT: Colour = [0.55, 0.61, 0.70];
const GRID: Colour = [0.15, 0.19, 0.28];

pub struct Canvas {
    pub width: usize,
    pub height: usize,
    pixels: Vec<Colour>,
}

fn glyph(letter: char) -> [u8; 7] {
    match letter {
        '0' => [14, 17, 19, 21, 25, 17, 14],
        '1' => [4, 12, 4, 4, 4, 4, 14],
        '2' => [14, 17, 1, 2, 4, 8, 31],
        '3' => [31, 2, 4, 2, 1, 17, 14],
        '4' => [2, 6, 10, 18, 31, 2, 2],
        '5' => [31, 16, 30, 1, 1, 17, 14],
        '6' => [6, 8, 16, 30, 17, 17, 14],
        '7' => [31, 1, 2, 4, 8, 8, 8],
        '8' => [14, 17, 17, 14, 17, 17, 14],
        '9' => [14, 17, 17, 15, 1, 2, 12],
        'A' => [14, 17, 17, 31, 17, 17, 17],
        'B' => [30, 17, 17, 30, 17, 17, 30],
        'C' => [14, 17, 16, 16, 16, 17, 14],
        'D' => [28, 18, 17, 17, 17, 18, 28],
        'E' => [31, 16, 16, 30, 16, 16, 31],
        'F' => [31, 16, 16, 30, 16, 16, 16],
        'G' => [14, 17, 16, 23, 17, 17, 15],
        'H' => [17, 17, 17, 31, 17, 17, 17],
        'I' => [14, 4, 4, 4, 4, 4, 14],
        'L' => [16, 16, 16, 16, 16, 16, 31],
        'M' => [17, 27, 21, 21, 17, 17, 17],
        'N' => [17, 17, 25, 21, 19, 17, 17],
        'O' => [14, 17, 17, 17, 17, 17, 14],
        'P' => [30, 17, 17, 30, 16, 16, 16],
        'R' => [30, 17, 17, 30, 20, 18, 17],
        'S' => [15, 16, 16, 14, 1, 1, 30],
        'T' => [31, 4, 4, 4, 4, 4, 4],
        'U' => [17, 17, 17, 17, 17, 17, 14],
        'V' => [17, 17, 17, 17, 17, 10, 4],
        'W' => [17, 17, 17, 21, 21, 21, 10],
        _ => [0; 7],
    }
}

impl Canvas {
    fn new(width: usize, height: usize) -> Self {
        let (cx, cy) = (0.5 * width as f64, 0.5 * height as f64);
        let far = cx.hypot(cy);
        let pixels = (0..width * height)
            .map(|i| {
                let t = (((i % width) as f64 - cx).hypot((i / width) as f64 - cy) / far) as f32;
                let mix = |inner: f32, outer: f32| inner + (outer - inner) * t;
                [mix(0.085, 0.027), mix(0.13, 0.039), mix(0.20, 0.067)]
            })
            .collect();
        Self { width, height, pixels }
    }

    fn shape(&mut self, bounds: [f64; 4], colour: Colour, paint: impl Fn(f64, f64) -> (f32, f32)) {
        let range = |low: f64, high: f64, size: usize| {
            (low.floor().max(0.0) as usize)..(high.ceil().max(0.0) as usize).min(size)
        };
        for y in range(bounds[1], bounds[3], self.height) {
            for x in range(bounds[0], bounds[2], self.width) {
                let (alpha, light) = paint(x as f64 + 0.5, y as f64 + 0.5);
                for (channel, wanted) in self.pixels[y * self.width + x].iter_mut().zip(colour) {
                    *channel += ((wanted * light).min(1.0) - *channel) * alpha.clamp(0.0, 1.0);
                }
            }
        }
    }

    fn capsule(&mut self, a: Point, b: Point, radius: f64, colour: Colour, alpha: f32, shaded: bool) {
        let edge = radius + 1.0;
        let bounds = [a.0.min(b.0) - edge, a.1.min(b.1) - edge, a.0.max(b.0) + edge, a.1.max(b.1) + edge];
        let (dx, dy) = (b.0 - a.0, b.1 - a.1);
        let span = (dx * dx + dy * dy).max(1e-9);
        self.shape(bounds, colour, |x, y| {
            let along = (((x - a.0) * dx + (y - a.1) * dy) / span).clamp(0.0, 1.0);
            let distance = (x - a.0 - along * dx).hypot(y - a.1 - along * dy);
            let cover = (radius + 0.5 - distance).clamp(0.0, 1.0) as f32;
            let light = if shaded { 1.35 - 0.75 * (distance / radius).min(1.0) as f32 } else { 1.0 };
            (cover * alpha, light)
        });
    }

    fn disc(&mut self, centre: Point, radius: f64, colour: Colour, alpha: f32) {
        self.capsule(centre, centre, radius, colour, alpha, false);
    }

    fn text(&mut self, x: f64, y: f64, words: &str, size: f64, colour: Colour) {
        for (index, letter) in words.chars().enumerate() {
            for (row, bits) in glyph(letter).into_iter().enumerate() {
                for column in (0..5).filter(|column| bits >> (4 - column) & 1 == 1) {
                    let (px, py) = (x + (index * 6 + column) as f64 * size, y + row as f64 * size);
                    self.shape([px, py, px + size, py + size], colour, |_, _| (1.0, 1.0));
                }
            }
        }
    }

    pub fn bytes(&self) -> Vec<u8> {
        self.pixels.iter().flatten().map(|c| (c.clamp(0.0, 1.0) * 255.0).round() as u8).collect()
    }
}

fn frame_slice<'a, T>(all: &'a [T], ends: &[u32], frame: usize) -> &'a [T] {
    let start = if frame == 0 { 0 } else { ends[frame - 1] as usize };
    &all[start..ends[frame] as usize]
}

pub fn drop_picture(film: &Recording, frame: usize, width: usize, height: usize) -> Canvas {
    let mut canvas = Canvas::new(width, height);
    let scale = (width as f64 / WIDTH).min(height as f64 / HEIGHT);
    let shift = (0.5 * (width as f64 - scale * WIDTH), 0.5 * (height as f64 - scale * HEIGHT));
    let screen = |packed: u32| {
        let (x, y) = unpack_place(packed);
        (shift.0 + scale * x, shift.1 + scale * y)
    };
    let from =
        |(x, y): Point, reach: f64, angle: f64| (x + reach * scale * angle.cos(), y + reach * scale * angle.sin());
    let turn = |byte: u32| (byte & 255) as f64 / 256.0 * std::f64::consts::TAU;
    for phage in frame_slice(&film.phages, &film.phage_ends, frame) {
        canvas.disc(screen(phage[1]), (0.13 * scale).max(0.55), PHAGE, 0.8);
    }
    for cell in frame_slice(&film.neutrophils, &film.neutrophil_ends, frame) {
        let centre = screen(cell[1]);
        let heading = turn(cell[2]);
        canvas.capsule(centre, from(centre, 1.5, heading), 5.2 * scale, IMMUNE, 0.75, true);
        for lobe in [-1.6, 0.2, 2.0] {
            canvas.disc(from(centre, 1.9, heading + lobe), 1.5 * scale, NUCLEUS, 0.9);
        }
    }
    for cell in frame_slice(&film.bacteria, &film.bacteria_ends, frame) {
        let centre = screen(cell[1]);
        let angle = turn(cell[2]);
        let half = 0.5 * (cell[2] >> 8 & 255) as f64 / 40.0 - 0.55;
        let colour = [SUSCEPTIBLE, INFECTED, RESISTANT, RIVAL][(cell[2] >> 16 & 255) as usize];
        canvas.capsule(
            from(centre, -half, angle),
            from(centre, half, angle),
            (0.62 * scale).max(1.1),
            colour,
            1.0,
            true,
        );
    }
    canvas
}

pub struct Line {
    pub name: &'static str,
    pub colour: Colour,
    pub values: Vec<f64>,
}

pub fn chart_picture(times: &[f64], lines: &[Line], floor: f64, width: usize, height: usize, labels: bool) -> Canvas {
    let mut canvas = Canvas::new(width, height);
    let peak = lines.iter().flat_map(|l| &l.values).copied().fold(floor * 10.0, f64::max);
    let (low, high) = (floor.log10().floor(), peak.log10().ceil());
    let size = (width as f64 / 360.0).round().max(1.0);
    let margin = |labelled: f64| if labels { labelled * size } else { 7.0 };
    let (left, right, top, bottom) = (margin(34.0), margin(12.0), margin(24.0), margin(24.0));
    let (wide, tall) = (width as f64 - left - right, height as f64 - top - bottom);
    let up = |value: f64| top + tall * (1.0 - (value.max(floor).log10() - low) / (high - low));
    let end = times.last().copied().unwrap_or(1.0);
    if labels {
        let mut power = low;
        while power <= high {
            let y = up(10f64.powf(power));
            canvas.capsule((left, y), (left + wide, y), 0.3, GRID, 1.0, false);
            canvas.text(6.0 * size, y - 3.0 * size, &format!("E{power:.0}"), size, SOFT);
            power += if high - low > 8.0 { 2.0 } else { 1.0 };
        }
        for part in 0..=4 {
            let x = left + wide * part as f64 / 4.0;
            let text = format!("{:.0}", end * part as f64 / 4.0);
            canvas.text(x - 3.0 * size * text.len() as f64, top + tall + 8.0 * size, &text, size, SOFT);
        }
        let mut x = left;
        for line in lines {
            canvas.capsule((x, 12.0 * size), (x + 8.0 * size, 12.0 * size), 1.2 * size, line.colour, 1.0, false);
            canvas.text(x + 12.0 * size, 9.0 * size, line.name, size, INK);
            x += (20.0 + 6.0 * line.name.len() as f64) * size;
        }
    }
    let thick = if labels { 0.9 * size } else { 1.4 };
    for line in lines {
        let mut previous: Option<Point> = None;
        for (time, value) in times.iter().zip(&line.values) {
            if *value < floor {
                previous = None;
                continue;
            }
            let point = (left + wide * time / end, up(*value));
            canvas.capsule(previous.unwrap_or(point), point, thick, line.colour, 1.0, false);
            previous = Some(point);
        }
    }
    canvas
}
