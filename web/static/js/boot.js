const boot = JSON.parse(document.getElementById("boot").textContent);

export { boot };
export const { field, choices, defaults, ranges, tapLimits, mostTaps, viruses, phages, examples } = boot;
