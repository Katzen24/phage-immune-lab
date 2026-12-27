use thiserror::Error;

#[derive(Debug, Error, PartialEq)]
pub enum EngineError {
    #[error("{name} must lie between {low} and {high}")]
    OutOfRange { name: &'static str, low: f64, high: f64 },
    #[error("the experiment needs more than {0} integration steps. Shorten it or use smaller numbers")]
    TooManySteps(usize),
    #[error("the drop would hold more than {0} phages. Use fewer bacteria or a smaller burst")]
    TooManyPhages(usize),
    #[error("{0}")]
    Unknown(String),
}

pub fn within(name: &'static str, value: f64, low: f64, high: f64) -> Result<(), EngineError> {
    if value.is_finite() && (low..=high).contains(&value) {
        Ok(())
    } else {
        Err(EngineError::OutOfRange { name, low, high })
    }
}
