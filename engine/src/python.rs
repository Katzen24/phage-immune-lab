use pyo3::exceptions::{PyKeyError, PyValueError};
use pyo3::prelude::*;
use pyo3::types::{PyBytes, PyDict, PyList};

use crate::body::{
    self, Body, Defence, Exposure, History, Treatment, CAUGHT, DEFENCE, DIED, EXPOSED, SHEDDING, TARGET, VIRUS,
};
use crate::drop::{self, Incident, Recording, Settings, Tap, VOLUME_ML};
use crate::error::EngineError;
use crate::food;
use crate::gillespie::{self, Counts, Setup};
use crate::model::{
    Dose, Growth, Immunity, Model, Phage, Rival, Start, Target, EATEN, IMMUNE, LYSED, NUTRIENT, PHAGE, POISONED,
    RESISTANT, RIVAL, SUSCEPTIBLE, WASHED,
};
use crate::outcome::{self, classify, Case};
use crate::population::{simulate, Series};
use crate::reliability::{assess, assess_body, drop_facts, Facts, Setting, Verdict};
use crate::render::{self, chart_picture, drop_picture, Line};
use crate::{theory, validation};

type Payload<'py> = (Bound<'py, PyDict>, Bound<'py, PyBytes>);
type RawDose = (f64, String, f64);
type RawTap = (f64, String, f64, f64, u32);

const CHANCE_RUNS: u64 = 100;

impl From<EngineError> for PyErr {
    fn from(error: EngineError) -> Self {
        PyValueError::new_err(error.to_string())
    }
}

#[derive(Default)]
struct Buffers {
    layout: Vec<(&'static str, &'static str, usize)>,
    bytes: Vec<u8>,
}

impl Buffers {
    fn floats(mut self, name: &'static str, values: &[f64]) -> Self {
        self.layout.push((name, "f32", values.len()));
        values.iter().for_each(|v| self.bytes.extend_from_slice(&(*v as f32).to_le_bytes()));
        self
    }

    fn integers(mut self, name: &'static str, values: &[u32]) -> Self {
        self.layout.push((name, "u32", values.len()));
        values.iter().for_each(|v| self.bytes.extend_from_slice(&v.to_le_bytes()));
        self
    }

    fn finish<'py>(self, py: Python<'py>, meta: Bound<'py, PyDict>) -> PyResult<Payload<'py>> {
        meta.set_item("layout", self.layout)?;
        Ok((meta, PyBytes::new(py, &self.bytes)))
    }
}

fn target(name: &str) -> PyResult<Target> {
    match name {
        "phage" => Ok(Target::Phage),
        "bacteria" => Ok(Target::Bacteria),
        "immune" => Ok(Target::Immune),
        _ => Err(PyValueError::new_err(format!("nothing called '{name}' can be added"))),
    }
}

fn dose_list(raw: Vec<RawDose>) -> PyResult<Vec<Dose>> {
    raw.into_iter().map(|(time, kind, amount)| Ok(Dose { time, target: target(&kind)?, amount })).collect()
}

fn need(spec: &Bound<'_, PyDict>, key: &str) -> PyResult<f64> {
    spec.get_item(key)?.ok_or_else(|| PyKeyError::new_err(format!("{key} is missing")))?.extract()
}

fn maybe(spec: &Bound<'_, PyDict>, key: &str) -> PyResult<f64> {
    spec.get_item(key)?.map_or(Ok(0.0), |value| value.extract())
}

struct Spec {
    model: Model,
    start: Start,
}

impl<'py> FromPyObject<'_, 'py> for Spec {
    type Error = PyErr;

    fn extract(object: Borrowed<'_, 'py, PyAny>) -> PyResult<Self> {
        let spec = object.cast::<PyDict>()?;
        let spec = &*spec;
        let growth = if spec.contains("half")? {
            Growth::Monod {
                rate: need(spec, "growth")?,
                half: need(spec, "half")?,
                cells_per_unit: need(spec, "cells_per_unit")?,
                supply: need(spec, "supply")?,
            }
        } else {
            Growth::Logistic { rate: need(spec, "growth")?, capacity: need(spec, "capacity")? }
        };
        let immunity = if spec.contains("kill")? {
            Some(Immunity {
                kill: need(spec, "kill")?,
                half_kill: need(spec, "half_kill")?,
                recruit: maybe(spec, "recruit")?,
                capacity: maybe(spec, "immune_capacity")?,
                trigger: need(spec, "trigger")?,
            })
        } else {
            None
        };
        let rival = if spec.contains("rival_growth")? {
            let growth = if spec.contains("rival_half")? {
                Growth::Monod {
                    rate: need(spec, "rival_growth")?,
                    half: need(spec, "rival_half")?,
                    cells_per_unit: need(spec, "rival_cells_per_unit")?,
                    supply: maybe(spec, "supply")?,
                }
            } else {
                Growth::Logistic { rate: need(spec, "rival_growth")?, capacity: need(spec, "capacity")? }
            };
            Some(Rival { growth, poisons: maybe(spec, "poisons")?, poisoned: maybe(spec, "poisoned")? })
        } else {
            None
        };
        let crowding = maybe(spec, "crowding")?;
        let phage = Phage {
            adsorption: need(spec, "adsorption")?,
            burst: need(spec, "burst")?,
            latency: need(spec, "latency")?,
            decay: need(spec, "decay")?,
            crowding: (crowding > 0.0).then_some(crowding),
        };
        let model = Model {
            growth,
            dilution: maybe(spec, "dilution")?,
            phage,
            immunity,
            rival,
            mutation: maybe(spec, "mutation")?,
            cost: maybe(spec, "cost")?,
            extinction: maybe(spec, "extinction")?,
        };
        let start = Start {
            nutrient: maybe(spec, "start_nutrient")?,
            susceptible: maybe(spec, "start_susceptible")?,
            resistant: maybe(spec, "start_resistant")?,
            rival: maybe(spec, "start_rival")?,
            phage: maybe(spec, "start_phage")?,
            immune: maybe(spec, "start_immune")?,
        };
        Ok(Self { model, start })
    }
}

fn thresholds(meta: &Bound<'_, PyDict>, model: &Model, cells: f64) -> PyResult<()> {
    let known = PyDict::new(meta.py());
    known.set_item("proliferation", theory::proliferation_threshold(model))?;
    known.set_item("inundation", theory::inundation_threshold(model))?;
    known.set_item("critical_immune", theory::critical_immune_density(model))?;
    known.set_item("clearable", theory::largest_clearable_density(model, cells))?;
    known.set_item("without_phages", theory::bacteria_without_phages(model))?;
    known.set_item("nutrient_at_rest", theory::nutrient_at_rest(model))?;
    known.set_item("rival_at_rest", theory::rival_floor(model))?;
    known.set_item("crossing_dilution", theory::crossing_dilution(model))?;
    known.set_item("winner", theory::winner(model).map(|side| side.name()))?;
    meta.set_item("thresholds", known)
}

fn trust(meta: &Bound<'_, PyDict>, verdict: Verdict) -> PyResult<()> {
    meta.set_item("level", verdict.level.name())?;
    meta.set_item("reasons", verdict.reasons)
}

fn run_series(spec: &Spec, doses: &[Dose], duration: f64, points: usize) -> PyResult<Series> {
    Ok(simulate(&spec.model, &spec.start, doses, duration, points)?)
}

#[pyfunction]
fn population<'py>(
    py: Python<'py>,
    spec: Spec,
    doses: Vec<RawDose>,
    duration: f64,
    points: usize,
    setting: &str,
    volume: f64,
) -> PyResult<Payload<'py>> {
    let doses = dose_list(doses)?;
    let series = py.detach(|| simulate(&spec.model, &spec.start, &doses, duration, points)).map_err(PyErr::from)?;
    let meta = PyDict::new(py);
    let all = series.bacteria();
    let last = series.last();
    let outcome = classify(&series, spec.model.extinction);
    meta.set_item("outcome", outcome.name())?;
    meta.set_item("sterile_at", series.sterile_at)?;
    meta.set_item("phages_gone_at", series.phages_gone_at)?;
    meta.set_item("lowest", series.lowest)?;
    meta.set_item("steps", series.steps)?;
    let peak = all.iter().copied().fold(0.0, f64::max);
    meta.set_item("peak", peak)?;
    let uses_phages = spec.start.phage > 0.0 || doses.iter().any(|d| d.target == Target::Phage && d.amount > 0.0);
    let facts = Facts {
        setting: if setting == "infection" { Setting::Infection } else { Setting::Culture },
        duration,
        volume,
        lowest: series.lowest,
        born: last[crate::model::BORN],
        densest: peak,
        sterile: series.sterile_at.is_some(),
        uses_phages,
    };
    trust(&meta, assess(&spec.model, &facts))?;
    thresholds(&meta, &spec.model, last[IMMUNE])?;
    let column = |index| series.column(index);
    Buffers::default()
        .floats("time", &series.times)
        .floats("susceptible", &column(SUSCEPTIBLE))
        .floats("infected", &series.infected())
        .floats("resistant", &column(RESISTANT))
        .floats("rival", &column(RIVAL))
        .floats("phages", &column(PHAGE))
        .floats("immune", &column(IMMUNE))
        .floats("nutrient", &column(NUTRIENT))
        .floats("lysed", &column(LYSED))
        .floats("eaten", &column(EATEN))
        .floats("washed", &column(WASHED))
        .floats("poisoned", &column(POISONED))
        .finish(py, meta)
}

fn settings_of(spec: &Spec, setup: &Bound<'_, PyDict>) -> PyResult<Settings> {
    let count = |density: f64| (density * VOLUME_ML).round() as u32;
    let flag = |key: &str| setup.get_item(key)?.map_or(Ok(false), |v| v.extract::<bool>());
    let medium: String = setup.get_item("medium")?.map_or(Ok("liquid".into()), |v| v.extract())?;
    Ok(Settings {
        medium: medium.parse()?,
        hunting: flag("hunting")?,
        bacteria: count(spec.start.susceptible),
        resistant: count(spec.start.resistant),
        rivals: count(spec.start.rival),
        phages: need(setup, "phages")? as u32,
        neutrophils: count(spec.start.immune),
        food: spec.start.nutrient,
        clustered: flag("clustered")?,
        phage_time: maybe(setup, "phage_time")?,
        duration: need(setup, "duration")?,
        frames: need(setup, "frames")? as usize,
        seed: need(setup, "seed")? as u64,
    })
}

fn tap_list(raw: Vec<RawTap>) -> PyResult<Vec<Tap>> {
    raw.into_iter().map(|(time, kind, x, y, count)| Ok(Tap { time, target: target(&kind)?, x, y, count })).collect()
}

fn film_events(film: &Recording) -> (Vec<f64>, Vec<u32>) {
    let mut places = Vec::with_capacity(3 * film.events.len());
    let mut names = Vec::with_capacity(3 * film.events.len());
    for event in &film.events {
        places.extend([event.time, event.x, event.y]);
        let kind = match event.kind {
            Incident::Burst => 0,
            Incident::Eaten => 1,
            Incident::Attached => 2,
            Incident::Mutant => 3,
        };
        names.extend([kind, event.subject, event.actor]);
    }
    (places, names)
}

#[pyfunction]
fn drop_film<'py>(
    py: Python<'py>,
    spec: Spec,
    setup: &Bound<'py, PyDict>,
    taps: Vec<RawTap>,
) -> PyResult<Payload<'py>> {
    let settings = settings_of(&spec, setup)?;
    let taps = tap_list(taps)?;
    let model = &spec.model;
    let film = py.detach(|| drop::simulate(model, &settings, &taps)).map_err(PyErr::from)?;
    let density = |count: u32| count as f64 / VOLUME_ML;
    let mut doses = vec![Dose { time: settings.phage_time, target: Target::Phage, amount: density(settings.phages) }];
    doses.extend(taps.iter().map(|tap| Dose { time: tap.time, target: tap.target, amount: density(tap.count) }));
    let start = Counts {
        susceptible: settings.bacteria,
        resistant: settings.resistant,
        immune: settings.neutrophils,
        rival: settings.rivals,
        ..Default::default()
    };
    let times: Vec<f64> = film.times.iter().step_by(4).copied().collect();
    let (theory_run, chance) = py
        .detach(|| {
            let points = film.times.len();
            let end = film.times.last().copied().unwrap_or(1.0);
            let curve = simulate(model, &spec.start, &doses, end, points)?;
            let food = model.growth.eats().then_some(settings.food);
            let setup = Setup { volume: VOLUME_ML, start, food, doses: &doses };
            Ok::<_, EngineError>((curve, gillespie::band(model, &setup, &times, CHANCE_RUNS)))
        })
        .map_err(PyErr::from)?;
    let meta = PyDict::new(py);
    let last = |values: &[f64]| values.last().copied().unwrap_or(0.0);
    let alive = last(&film.susceptible) + last(&film.infected) + last(&film.resistant) + last(&film.rival);
    let mixed = last(&film.resistant) > last(&film.susceptible) + last(&film.infected);
    let taken = 2.0 * last(&film.rival) > alive;
    let name = match (alive == 0.0, mixed, last(&film.phage_count) > 0.0) {
        (true, _, _) => "cleared",
        _ if taken => "rival",
        (_, true, _) => "resistant",
        (_, _, true) => "standoff",
        _ => "persistent",
    };
    meta.set_item("outcome", name)?;
    meta.set_item("sterile_at", film.sterile_at)?;
    meta.set_item("thinning", film.thinning)?;
    meta.set_item("sterile_share", chance.sterile_share)?;
    meta.set_item("born", film.born)?;
    meta.set_item("food_map", (food::COLUMNS, food::ROWS))?;
    let uses_phages = doses.iter().any(|d| d.target == Target::Phage && d.amount > 0.0);
    trust(&meta, assess(model, &drop_facts(settings.duration, film.born as f64, alive == 0.0, uses_phages)))?;
    thresholds(&meta, model, density(settings.neutrophils))?;
    let curve: Vec<f64> = theory_run.bacteria().iter().map(|v| v * VOLUME_ML).collect();
    let flat3 = |rows: &[[u32; 3]]| rows.iter().flatten().copied().collect::<Vec<u32>>();
    let (places, names) = film_events(&film);
    Buffers::default()
        .floats("time", &film.times)
        .floats("susceptible", &film.susceptible)
        .floats("infected", &film.infected)
        .floats("resistant", &film.resistant)
        .floats("rival", &film.rival)
        .floats("phages", &film.phage_count)
        .floats("immune", &film.immune)
        .floats("lysed", &film.lysed)
        .floats("eaten", &film.eaten)
        .floats("divided", &film.divided)
        .floats("food", &film.food)
        .floats("food_map", &film.food_map)
        .floats("theory", &curve)
        .floats("band_time", &times)
        .floats("band_low", &chance.low)
        .floats("band_high", &chance.high)
        .integers("bacteria_ends", &film.bacteria_ends)
        .integers("bacteria_cells", &flat3(&film.bacteria))
        .integers("phage_ends", &film.phage_ends)
        .integers("phage_cells", &film.phages.iter().flatten().copied().collect::<Vec<u32>>())
        .integers("immune_ends", &film.neutrophil_ends)
        .integers("immune_cells", &flat3(&film.neutrophils))
        .floats("event_places", &places)
        .integers("event_names", &names)
        .finish(py, meta)
}

#[pyfunction]
fn outcome_map(py: Python<'_>, cases: Vec<(Spec, Vec<RawDose>)>, duration: f64) -> PyResult<(Vec<u32>, Vec<f64>)> {
    let cases = cases
        .into_iter()
        .map(|(spec, doses)| Ok(Case { model: spec.model, start: spec.start, doses: dose_list(doses)? }))
        .collect::<PyResult<Vec<Case>>>()?;
    let found = py.detach(|| outcome::map(&cases, duration)).map_err(PyErr::from)?;
    Ok(found.into_iter().map(|(outcome, time)| (outcome.code(), if time.is_nan() { -1.0 } else { time })).unzip())
}

#[pyfunction]
fn winner_map(py: Python<'_>, cases: Vec<(Spec, Vec<RawDose>)>, duration: f64) -> PyResult<(Vec<u32>, Vec<f64>)> {
    let cases = cases
        .into_iter()
        .map(|(spec, doses)| Ok(Case { model: spec.model, start: spec.start, doses: dose_list(doses)? }))
        .collect::<PyResult<Vec<Case>>>()?;
    let found = py.detach(|| outcome::winner_map(&cases, duration)).map_err(PyErr::from)?;
    Ok(found.into_iter().map(|(side, time)| (side.code(), if time.is_nan() { -1.0 } else { time })).unzip())
}

#[pyfunction]
#[pyo3(signature = (spec, doses, duration, floor, width, height, labels))]
#[allow(clippy::too_many_arguments)]
fn chart_pixels<'py>(
    py: Python<'py>,
    spec: Spec,
    doses: Vec<RawDose>,
    duration: f64,
    floor: f64,
    width: usize,
    height: usize,
    labels: bool,
) -> PyResult<Bound<'py, PyBytes>> {
    check_size(width, height)?;
    let series = run_series(&spec, &dose_list(doses)?, duration, 400)?;
    let mut lines = vec![
        Line { name: "SENSITIVE", colour: render::SUSCEPTIBLE, values: series.column(SUSCEPTIBLE) },
        Line { name: "INFECTED", colour: render::INFECTED, values: series.infected() },
        Line { name: "RESISTANT", colour: render::RESISTANT, values: series.column(RESISTANT) },
        Line { name: "RIVAL", colour: render::RIVAL, values: series.column(RIVAL) },
        Line { name: "PHAGES", colour: render::PHAGE, values: series.column(PHAGE) },
        Line { name: "WHITE CELLS", colour: render::IMMUNE, values: series.column(IMMUNE) },
    ];
    lines.retain(|line| line.values.iter().any(|v| *v >= floor));
    let canvas = chart_picture(&series.times, &lines, floor, width, height, labels);
    Ok(PyBytes::new(py, &canvas.bytes()))
}

#[pyfunction]
fn drop_pixels<'py>(
    py: Python<'py>,
    spec: Spec,
    setup: &Bound<'py, PyDict>,
    taps: Vec<RawTap>,
    moment: f64,
    width: usize,
    height: usize,
) -> PyResult<Bound<'py, PyBytes>> {
    check_size(width, height)?;
    let settings = settings_of(&spec, setup)?;
    let film = drop::simulate(&spec.model, &settings, &tap_list(taps)?)?;
    let share = (moment / settings.duration).clamp(0.0, 1.0);
    let frame = (share * (film.times.len() - 1) as f64).round() as usize;
    Ok(PyBytes::new(py, &drop_picture(&film, frame, width, height).bytes()))
}

fn check_size(width: usize, height: usize) -> PyResult<()> {
    if (32..=2400).contains(&width) && (32..=2400).contains(&height) {
        Ok(())
    } else {
        Err(PyValueError::new_err("the picture must be between 32 and 2400 pixels on each side"))
    }
}

struct BodySpec {
    body: Body,
    exposure: Exposure,
}

impl<'py> FromPyObject<'_, 'py> for BodySpec {
    type Error = PyErr;

    fn extract(object: Borrowed<'_, 'py, PyAny>) -> PyResult<Self> {
        let spec = object.cast::<PyDict>()?;
        let spec = &*spec;
        let defence = if spec.contains("defence_growth")? {
            Some(Defence {
                start: need(spec, "defence_start")?,
                growth: need(spec, "defence_growth")?,
                half: need(spec, "defence_half")?,
                kill: need(spec, "defence_kill")?,
                ceiling: need(spec, "defence_ceiling")?,
            })
        } else {
            None
        };
        let treatment = if spec.contains("treatment_day")? {
            Some(Treatment {
                day: need(spec, "treatment_day")?,
                blocks_entry: maybe(spec, "blocks_entry")?,
                blocks_output: maybe(spec, "blocks_output")?,
            })
        } else {
            None
        };
        let body = Body {
            supply: maybe(spec, "supply")?,
            renewal: maybe(spec, "renewal")?,
            infection: need(spec, "infection")?,
            eclipse: maybe(spec, "eclipse")?,
            death: need(spec, "death")?,
            output: need(spec, "output")?,
            clearance: need(spec, "clearance")?,
            absorb: spec.get_item("absorb")?.map_or(Ok(false), |v| v.extract())?,
            defence,
            treatment,
            extinction: maybe(spec, "extinction")?,
        };
        let exposure = Exposure {
            target: need(spec, "start_target")?,
            shedding: maybe(spec, "start_shedding")?,
            virus: maybe(spec, "start_virus")?,
        };
        Ok(Self { body, exposure })
    }
}

fn body_meta<'py>(py: Python<'py>, spec: &BodySpec, run: &History, days: f64) -> PyResult<Bound<'py, PyDict>> {
    let meta = PyDict::new(py);
    let last = run.last();
    meta.set_item("peak", run.peak)?;
    meta.set_item("peak_day", run.peak_day)?;
    meta.set_item("cleared_at", run.cleared_at)?;
    meta.set_item("steps", run.steps)?;
    meta.set_item("spread", spec.body.reproduction(spec.exposure.target))?;
    meta.set_item("target_left", last[TARGET] / spec.exposure.target.max(f64::MIN_POSITIVE))?;
    meta.set_item("caught", last[CAUGHT])?;
    meta.set_item("resting_target", spec.body.resting_target())?;
    trust(&meta, assess_body(&spec.body, spec.exposure.target, days))?;
    Ok(meta)
}

#[pyfunction]
fn body_course<'py>(py: Python<'py>, spec: BodySpec, days: f64, points: usize) -> PyResult<Payload<'py>> {
    let run = py.detach(|| body::simulate(&spec.body, &spec.exposure, days, points)).map_err(PyErr::from)?;
    let meta = body_meta(py, &spec, &run, days)?;
    let column = |index| run.column(index);
    Buffers::default()
        .floats("day", &run.days)
        .floats("target", &column(TARGET))
        .floats("exposed", &column(EXPOSED))
        .floats("shedding", &column(SHEDDING))
        .floats("virus", &column(VIRUS))
        .floats("defence", &column(DEFENCE))
        .floats("caught", &column(CAUGHT))
        .floats("died", &column(DIED))
        .finish(py, meta)
}

#[pyfunction]
fn body_pixels<'py>(
    py: Python<'py>,
    spec: BodySpec,
    days: f64,
    floor: f64,
    width: usize,
    height: usize,
    labels: bool,
) -> PyResult<Bound<'py, PyBytes>> {
    check_size(width, height)?;
    let run = body::simulate(&spec.body, &spec.exposure, days, 400)?;
    let mut lines = vec![
        Line { name: "TARGET CELLS", colour: render::SUSCEPTIBLE, values: run.column(TARGET) },
        Line { name: "INFECTED", colour: render::INFECTED, values: run.column(SHEDDING) },
        Line { name: "VIRUS", colour: render::PHAGE, values: run.column(VIRUS) },
        Line { name: "DEFENCE", colour: render::IMMUNE, values: run.column(DEFENCE) },
    ];
    lines.retain(|line| line.values.iter().any(|v| *v >= floor));
    let canvas = chart_picture(&run.days, &lines, floor, width, height, labels);
    Ok(PyBytes::new(py, &canvas.bytes()))
}

#[pyfunction]
fn validate(py: Python<'_>) -> PyResult<Bound<'_, PyList>> {
    let list = PyList::empty(py);
    for check in py.detach(validation::report).map_err(PyErr::from)? {
        let entry = PyDict::new(py);
        entry.set_item("group", check.group)?;
        entry.set_item("name", check.name)?;
        entry.set_item("error", check.error)?;
        entry.set_item("limit", check.limit)?;
        entry.set_item("passes", check.passes())?;
        list.append(entry)?;
    }
    Ok(list)
}

#[pymodule]
fn phage_engine(module: &Bound<'_, PyModule>) -> PyResult<()> {
    module.add("DROP_WIDTH", drop::WIDTH)?;
    module.add("DROP_HEIGHT", drop::HEIGHT)?;
    module.add("DROP_DEPTH", drop::DEPTH)?;
    module.add("DROP_VOLUME", VOLUME_ML)?;
    module.add("OUTCOMES", outcome::Outcome::ALL.map(|o| o.name()).to_vec())?;
    module.add("WINNERS", outcome::Winner::ALL.map(|side| side.name()).to_vec())?;
    module.add_function(wrap_pyfunction!(population, module)?)?;
    module.add_function(wrap_pyfunction!(drop_film, module)?)?;
    module.add_function(wrap_pyfunction!(outcome_map, module)?)?;
    module.add_function(wrap_pyfunction!(winner_map, module)?)?;
    module.add_function(wrap_pyfunction!(chart_pixels, module)?)?;
    module.add_function(wrap_pyfunction!(drop_pixels, module)?)?;
    module.add_function(wrap_pyfunction!(body_course, module)?)?;
    module.add_function(wrap_pyfunction!(body_pixels, module)?)?;
    module.add_function(wrap_pyfunction!(validate, module)?)
}
