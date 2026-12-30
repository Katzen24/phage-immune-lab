
export const KINDS = {
  susceptible: { colour: "#338ced", name: "Bacteria" },
  infected: { colour: "#e76624", name: "Infected bacteria" },
  immune: { colour: "#00a888", name: "White cells" },
  phages: { colour: "#d28e05", name: "Phages" },
  resistant: { colour: "#e24d8b", name: "Resistant bacteria" },
  rival: { colour: "#66bb41", name: "Rival species" },
  target: { colour: "#338ced", name: "Target cells" },
  exposed: { colour: "#b8c7e0", name: "Infected, not shedding" },
  shedding: { colour: "#e76624", name: "Shedding virus" },
  virus: { colour: "#d28e05", name: "Virus" },
  defence: { colour: "#00a888", name: "Killer cells" },
  basal: { colour: "#338ced", name: "Dividing cells, bottom" },
  parabasal: { colour: "#6aa9f0", name: "Healthy, second layer" },
  differentiated: { colour: "#9dc4f4", name: "Healthy, middle layers" },
  surface: { colour: "#d3e2f8", name: "Healthy, surface" },
  infected_basal: { colour: "#e24d8b", name: "Infected, bottom" },
  infected_parabasal: { colour: "#e76624", name: "Infected, second layer" },
  infected_differentiated: { colour: "#f0922f", name: "Infected, middle layers" },
  infected_surface: { colour: "#f5c344", name: "Infected, surface" },
};

export const SKIN_FATES = {
  killed: { colour: "#00a888", name: "Killed by the defence" },
  sloughed: { colour: "#8494ad", name: "Shed from the surface" },
  infected: { colour: "#e76624", name: "Infected now" },
  healthy: { colour: "#338ced", name: "Never infected" },
};

export const OUTCOMES = {
  cleared: { colour: "#27525c", name: "Bacteria gone" },
  fading: { colour: "#4f8d8f", name: "Almost gone" },
  standoff: { colour: "#d28e05", name: "Both survive" },
  resistant: { colour: "#e24d8b", name: "Resistant bacteria win" },
  persistent: { colour: "#338ced", name: "Bacteria win" },
  nobody: { colour: "#27525c", name: "Both washed out" },
  first: { colour: "#338ced", name: "First species wins" },
  rival: { colour: "#66bb41", name: "Rival species wins" },
  together: { colour: "#d28e05", name: "Both still there at the end" },
};

export const CELL_FATES = {
  died: { colour: "#e76624", name: "Infected and dead" },
  shedding: { colour: "#d28e05", name: "Infected now" },
  healthy: { colour: "#338ced", name: "Never infected" },
};

export const DROP_RIVAL = { colour: "#66bb41", name: "Rival bacteria win" };

export const FATES = {
  lysed: { colour: "#e76624", name: "Burst by phages" },
  eaten: { colour: "#00a888", name: "Eaten by white cells" },
  washed: { colour: "#8494ad", name: "Washed out" },
  alive: { colour: "#338ced", name: "Still alive" },
};
