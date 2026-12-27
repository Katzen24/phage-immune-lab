use std::time::Instant;

fn main() {
    let begin = Instant::now();
    for check in phage_engine::validation::report().expect("the checks run") {
        let result = if check.passes() { "pass" } else { "FAIL" };
        println!("{result}  {:9.1e}  {:9.1e}  {}", check.error, check.limit, check.name);
    }
    println!("{:.2} s", begin.elapsed().as_secs_f64());
}
