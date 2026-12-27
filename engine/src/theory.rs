use crate::model::{Growth, Model, STAGES};

pub const PHAGE_DIFFUSION: f64 = 4.9;
pub const NEUTROPHIL_SPEED: f64 = 17.0;

pub fn survival_until_lysis(model: &Model) -> f64 {
    (1.0 + model.dilution * model.phage.latency / STAGES as f64).powi(-(STAGES as i32))
}

pub fn proliferation_threshold(model: &Model) -> Option<f64> {
    let gain = model.phage.burst * survival_until_lysis(model) - 1.0;
    let loss = model.phage.decay + model.dilution;
    (gain > 0.0 && model.phage.adsorption > 0.0).then_some(loss / (model.phage.adsorption * gain))
}

pub fn inundation_threshold(model: &Model) -> Option<f64> {
    let speed = (model.growth.maximum() - model.dilution).max(0.0);
    let attack = model.phage.adsorption;
    let limit = model.phage.crowding.unwrap_or(f64::INFINITY);
    (attack * limit > speed).then_some(speed / (attack - speed / limit))
}

pub fn critical_immune_density(model: &Model) -> Option<f64> {
    model.immunity.map(|immunity| model.growth.maximum() / immunity.kill)
}

pub fn largest_clearable_density(model: &Model, cells: f64) -> Option<f64> {
    let immunity = model.immunity?;
    let speed = model.growth.maximum();
    Some((immunity.half_kill * (immunity.kill * cells / speed - 1.0)).max(0.0))
}

pub fn nutrient_at_rest(model: &Model) -> Option<f64> {
    match model.growth {
        Growth::Monod { rate, half, .. } if model.dilution > 0.0 && rate > model.dilution => {
            Some(half * model.dilution / (rate - model.dilution))
        }
        _ => None,
    }
}

pub fn bacteria_without_phages(model: &Model) -> Option<f64> {
    match model.growth {
        Growth::Logistic { capacity, .. } => Some(capacity),
        Growth::Monod { cells_per_unit, supply, .. } if model.dilution > 0.0 => {
            nutrient_at_rest(model).map(|left| (cells_per_unit * (supply - left)).max(0.0))
        }
        Growth::Monod { .. } => None,
    }
}

pub fn diffusion_limit(radius_um: f64) -> f64 {
    4.0 * std::f64::consts::PI * PHAGE_DIFFUSION * radius_um * 1e-12 * 3600.0
}

pub fn logistic(start: f64, rate: f64, capacity: f64, time: f64) -> f64 {
    capacity / (1.0 + (capacity / start - 1.0) * (-rate * time).exp())
}

pub fn resource_floor(growth: &Growth, dilution: f64) -> Option<f64> {
    match *growth {
        Growth::Monod { rate, half, .. } if dilution > 0.0 && rate > dilution => {
            Some(half * dilution / (rate - dilution))
        }
        _ => None,
    }
}

pub fn rival_floor(model: &Model) -> Option<f64> {
    model.rival.and_then(|rival| resource_floor(&rival.growth, model.dilution))
}

pub fn crossing_dilution(model: &Model) -> Option<f64> {
    let (Growth::Monod { rate: first, half: low, .. }, Some(Growth::Monod { rate: second, half: high, .. })) =
        (model.growth, model.rival.map(|rival| rival.growth))
    else {
        return None;
    };
    if (high - low).abs() < f64::EPSILON {
        return None;
    }
    let crossing = (high * first - low * second) / (high - low);
    (crossing > 0.0 && crossing < first.min(second)).then_some(crossing)
}

pub fn winner(model: &Model) -> Option<Side> {
    let mine = resource_floor(&model.growth, model.dilution);
    let theirs = rival_floor(model);
    match (mine, theirs) {
        (Some(a), Some(b)) if (a - b).abs() <= 1e-12 * a.max(b) => Some(Side::Both),
        (Some(a), Some(b)) => Some(if a < b { Side::First } else { Side::Rival }),
        (Some(_), None) => Some(Side::First),
        (None, Some(_)) => Some(Side::Rival),
        (None, None) => None,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side {
    First,
    Rival,
    Both,
}

impl Side {
    pub fn name(&self) -> &'static str {
        match self {
            Side::First => "first",
            Side::Rival => "rival",
            Side::Both => "both",
        }
    }
}
