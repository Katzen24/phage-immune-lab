use crate::drop::{unpack_place, Recording, HEIGHT, WIDTH};

pub type Colour = [f32; 3];
pub type Point = (f64, f64);

pub const SUSCEPTIBLE: Colour = [0.200, 0.549, 0.929];
pub const INFECTED: Colour = [0.906, 0.400, 0.141];
pub const RESISTANT: Colour = [0.886, 0.302, 0.545];
pub const PHAGE: Colour = [0.824, 0.557, 0.020];
pub const IMMUNE: Colour = [0.000, 0.659, 0.533];
pub const RIVAL: Colour = [0.400, 0.733, 0.255];
const NUCLEUS: Colour = [0.04, 0.30, 0.24];

pub struct Canvas {
    pub width: usize,
    pub height: usize,
    pixels: Vec<Colour>,
}

impl Canvas {
    pub fn new(width: usize, height: usize) -> Self {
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

    pub fn shape(&mut self, bounds: [f64; 4], colour: Colour, paint: impl Fn(f64, f64) -> (f32, f32)) {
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

    pub fn capsule(&mut self, a: Point, b: Point, radius: f64, colour: Colour, alpha: f32, shaded: bool) {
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

    pub fn ellipse(&mut self, centre: Point, rx: f64, ry: f64, colour: Colour, alpha: f32, shaded: bool) {
        let bounds = [centre.0 - rx - 1.0, centre.1 - ry - 1.0, centre.0 + rx + 1.0, centre.1 + ry + 1.0];
        let (rx, ry) = (rx.max(0.4), ry.max(0.4));
        let thin = rx.min(ry);
        self.shape(bounds, colour, |x, y| {
            let reach = ((x - centre.0) / rx).hypot((y - centre.1) / ry);
            let cover = ((1.0 - reach) * thin + 0.5).clamp(0.0, 1.0) as f32;
            let light = if shaded { 1.3 - 0.7 * reach.min(1.0) as f32 } else { 1.0 };
            (cover * alpha, light)
        });
    }

    pub fn disc(&mut self, centre: Point, radius: f64, colour: Colour, alpha: f32) {
        self.capsule(centre, centre, radius, colour, alpha, false);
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
