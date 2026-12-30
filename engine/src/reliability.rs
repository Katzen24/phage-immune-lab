use crate::body::Body;
use crate::drop::VOLUME_ML;
use crate::epithelium::Epithelium;
use crate::model::Model;
use crate::theory::diffusion_limit;

pub const MEASURED_MUTATION: f64 = 2.85e-8;
const WEEK: f64 = 168.0;
const FASTEST_ASSEMBLY: f64 = 30.0;
const ENCOUNTER_RADIUS_UM: f64 = 2.0;
const DENSEST_CULTURE: f64 = 5e9;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Level {
    Ok,
    Caution,
    Unreliable,
}

impl Level {
    pub fn name(self) -> &'static str {
        match self {
            Self::Ok => "ok",
            Self::Caution => "caution",
            Self::Unreliable => "unreliable",
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Setting {
    Drop,
    Culture,
    Infection,
}

pub struct Facts {
    pub setting: Setting,
    pub duration: f64,
    pub volume: f64,
    pub lowest: f64,
    pub born: f64,
    pub densest: f64,
    pub sterile: bool,
    pub uses_phages: bool,
}

pub struct Verdict {
    pub level: Level,
    pub reasons: Vec<String>,
}

fn grouped(value: f64) -> String {
    let digits = format!("{value:.0}");
    let mut text = String::new();
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index) % 3 == 0 {
            text.push(',');
        }
        text.push(digit);
    }
    text
}

pub fn rounded(value: f64) -> String {
    if value < 10.0 {
        return format!("{value:.0}");
    }
    let power = 10f64.powf(value.log10().floor() - 1.0);
    grouped((value / power).round() * power)
}

pub fn drop_facts(duration: f64, born: f64, sterile: bool, uses_phages: bool) -> Facts {
    let setting = Setting::Drop;
    Facts {
        setting,
        duration,
        volume: VOLUME_ML,
        lowest: 0.0,
        born: born / VOLUME_ML,
        densest: 0.0,
        sterile,
        uses_phages,
    }
}

pub fn assess_body(body: &Body, target: f64, days: f64) -> Verdict {
    let mut verdict = Verdict { level: Level::Ok, reasons: vec![] };
    let mut add = |level: Level, reason: String| {
        verdict.level = verdict.level.max(level);
        verdict.reasons.push(reason);
    };
    let source = "The rates come from models fitted to patient data in published papers. This is a teaching model of those papers and cannot guide any medical decision.";
    add(Level::Caution, source.into());
    if body.reproduction(target) < 1.0 {
        let quiet = "With these rates one infected cell makes less than one more, so the virus can only fall.";
        add(Level::Caution, quiet.into());
    }
    if body.defence.is_some() {
        let guess = "The immune response drawn here is a generic curve. Its numbers were chosen to look like a recovery, not measured.";
        add(Level::Caution, guess.into());
    } else if body.supply == 0.0 && days > 10.0 {
        let late = "After about a week antibodies and killer cells take over. This run has neither, so the late days mean little.";
        add(if days > 21.0 { Level::Unreliable } else { Level::Caution }, late.into());
    }
    if body.treatment.is_some_and(|t| t.blocks_entry > 0.0 || t.blocks_output > 0.0) {
        let drug = "Treatment here is one fixed share of the virus blocked from a chosen day. Real drugs rise and fall in the blood and meet resistant virus.";
        add(Level::Caution, drug.into());
    }
    verdict
}

pub fn assess_epithelium(tissue: &Epithelium, days: f64, cleared: bool) -> Verdict {
    let mut verdict = Verdict { level: Level::Ok, reasons: vec![] };
    let mut add = |level: Level, reason: String| {
        verdict.level = verdict.level.max(level);
        verdict.reasons.push(reason);
    };
    let source = "The layers, the rates and the burst size come from a published model of infected skin and mucosa. This is a teaching model of that paper and cannot guide any medical decision.";
    add(Level::Caution, source.into());
    let guess = "The immune response is one number growing on the infected basal cells. The paper calibrated it; it was not measured in patients.";
    add(Level::Caution, guess.into());
    if !cleared && days >= 365.0 {
        let long = "The infection is still here at the end of the run. Real infections of this kind are watched for years, and most clear.";
        add(Level::Caution, long.into());
    }
    if tissue.killing <= 0.0 {
        let never = "With no killing the infection can never end: this run shows what happens when the immune response never finds it.";
        add(Level::Caution, never.into());
    }
    if tissue.barrier.is_some_and(|barrier| barrier.blocks_entry > 0.0) {
        let shield =
            "Blocking is one fixed share of virions kept out from a chosen day. No vaccine or drug was modelled.";
        add(Level::Caution, shield.into());
    }
    verdict
}

pub fn assess(model: &Model, facts: &Facts) -> Verdict {
    let mut verdict = Verdict { level: Level::Ok, reasons: vec![] };
    let mut add = |level: Level, reason: String| {
        verdict.level = verdict.level.max(level);
        verdict.reasons.push(reason);
    };
    if facts.setting == Setting::Infection {
        let source = "The numbers come from a published model of lung infection in mice. It is for learning and cannot guide any treatment.";
        add(Level::Caution, source.into());
        if facts.duration > WEEK {
            let antibodies =
                "After about a week the body makes antibodies against the bacteria and the phages. This model has none.";
            add(Level::Unreliable, antibodies.into());
        }
    }
    if facts.uses_phages {
        let phage = &model.phage;
        let limit = diffusion_limit(ENCOUNTER_RADIUS_UM);
        if phage.adsorption > limit {
            let fastest = limit / 60.0 * 1e9;
            add(
                Level::Unreliable,
                format!("Phages drift by diffusion and cannot find bacteria this fast. The physical limit is about {fastest:.1}e-9 mL per minute."),
            );
        }
        let pace = phage.burst / (phage.latency * 60.0);
        if phage.latency > 0.0 && pace > FASTEST_ASSEMBLY {
            let pace = rounded(pace);
            add(
                Level::Caution,
                format!("Each bacterium would build {pace} phages per minute. Measured phages stay near 20 or below."),
            );
        }
        let expected = facts.born * facts.volume * MEASURED_MUTATION;
        if model.mutation == 0.0 && expected > 10.0 {
            let expected = rounded(expected);
            add(
                Level::Caution,
                format!("Mutation is off, but this many divisions would produce about {expected} resistant bacteria at the measured rate."),
            );
        }
    }
    if facts.setting == Setting::Drop {
        if model.mutation > 0.0 {
            let times = rounded(model.mutation / MEASURED_MUTATION);
            add(
                Level::Caution,
                format!("Resistance appears about {times} times more often than measured, so that you can see it in a drop this small."),
            );
        }
        return verdict;
    }
    let fewest = facts.lowest * facts.volume;
    if !facts.sterile && fewest < 100.0 {
        let fewest = rounded(fewest.max(1.0));
        add(
            Level::Caution,
            format!("At the lowest point only about {fewest} bacteria were left. With so few, chance decides, and a smooth curve cannot show it."),
        );
    }
    if facts.setting == Setting::Culture {
        if model.dilution > 0.0 && facts.sterile && facts.uses_phages {
            let walls = "In real chemostats some bacteria hide on the glass walls and start again. The model has no walls, so it wipes them out too easily.";
            add(Level::Caution, walls.into());
        }
        if facts.densest > DENSEST_CULTURE {
            let crowd = "No ordinary culture gets this crowded. Oxygen and waste would stop it earlier.";
            add(Level::Unreliable, crowd.into());
        }
    }
    verdict
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_in_sentences_are_short_and_grouped() {
        assert_eq!(rounded(3.2), "3");
        assert_eq!(rounded(35_087.7), "35,000");
        assert_eq!(rounded(1_234_567.0), "1,200,000");
        assert_eq!(rounded(100.0), "100");
    }
}
