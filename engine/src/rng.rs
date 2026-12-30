#[derive(Clone)]
pub struct Rng {
    state: [u64; 4],
}

impl Rng {
    pub fn new(seed: u64) -> Self {
        let mut mixer = seed;
        let mut next = || {
            mixer = mixer.wrapping_add(0x9e37_79b9_7f4a_7c15);
            let mut z = mixer;
            z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
            z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
            z ^ (z >> 31)
        };
        Self { state: [next(), next(), next(), next()] }
    }

    pub fn bits(&mut self) -> u64 {
        let s = &mut self.state;
        let result = s[0].wrapping_add(s[3]).rotate_left(23).wrapping_add(s[0]);
        let shifted = s[1] << 17;
        s[2] ^= s[0];
        s[3] ^= s[1];
        s[1] ^= s[2];
        s[0] ^= s[3];
        s[2] ^= shifted;
        s[3] = s[3].rotate_left(45);
        result
    }

    pub fn uniform(&mut self) -> f64 {
        ((self.bits() >> 11) as f64 + 0.5) / (1u64 << 53) as f64
    }

    pub fn chance(&mut self, probability: f64) -> bool {
        self.uniform() < probability
    }

    pub fn between(&mut self, low: f64, high: f64) -> f64 {
        low + (high - low) * self.uniform()
    }

    pub fn exponential(&mut self, rate: f64) -> f64 {
        -libm::log(self.uniform()) / rate
    }

    pub fn erlang(&mut self, mean: f64, stages: usize) -> f64 {
        let rate = stages as f64 / mean;
        (0..stages).map(|_| self.exponential(rate)).sum()
    }

    pub fn kick(&mut self, spread: f64) -> (f64, f64) {
        let bits = self.bits();
        let unit = |half: u32| (half as f64 + 0.5) / 2f64.powi(31) - 1.0;
        let reach = spread * 3f64.sqrt();
        (reach * unit(bits as u32), reach * unit((bits >> 32) as u32))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn draws_have_the_right_mean_and_spread() {
        let mut rng = Rng::new(7);
        let n = 200_000;
        let mean = (0..n).map(|_| rng.uniform()).sum::<f64>() / n as f64;
        assert!((mean - 0.5).abs() < 0.003);
        let waits: Vec<f64> = (0..n).map(|_| rng.erlang(3.0, 20)).collect();
        let mean = waits.iter().sum::<f64>() / n as f64;
        let variance = waits.iter().map(|w| (w - mean).powi(2)).sum::<f64>() / n as f64;
        assert!((mean - 3.0).abs() < 0.01);
        assert!((variance - 9.0 / 20.0).abs() < 0.01);
        let squares = (0..n).map(|_| rng.kick(2.0)).map(|(x, y)| x * x + y * y).sum::<f64>() / n as f64;
        assert!((squares - 8.0).abs() < 0.05);
    }
}
