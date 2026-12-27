import { element } from "./format.js";
import { fill } from "./text.js";

const KEY = "phage-lab-experiments";
const MOST = 40;
const byId = (id) => document.getElementById(id);

function read() {
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(found) ? found.filter((entry) => typeof entry.name === "string" && typeof entry.link === "string") : [];
  } catch {
    return [];
  }
}

export class Saved {
  constructor({ current, suggest, open, compare }) {
    Object.assign(this, { current, suggest, open, compare, list: read() });
    byId("save-name").addEventListener("keydown", (event) => {
      if (event.key === "Enter") this.save();
    });
    byId("save").addEventListener("click", () => this.save());
    this.show();
  }

  save() {
    const box = byId("save-name");
    const name = box.value.trim().slice(0, 60) || this.suggest();
    this.list = [{ name, link: this.current() }, ...this.list].slice(0, MOST);
    box.value = "";
    this.store();
  }

  store() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.list));
      byId("save-note").textContent = "";
    } catch {
      byId("save-note").textContent = "This browser does not let the page keep data.";
    }
    this.show();
  }

  show() {
    const button = (label, action, name) => {
      const made = element("button", label);
      made.type = "button";
      if (name) made.setAttribute("aria-label", name);
      made.addEventListener("click", action);
      return made;
    };
    byId("saved").replaceChildren(
      ...this.list.map((entry, index) => {
        const row = element("li");
        const open = button(entry.name, () => this.open(entry.link));
        open.className = "saved-name";
        row.append(
          open,
          button("Compare", () => this.compare(entry.link)),
          button("×", () => {
            this.list.splice(index, 1);
            this.store();
          }, fill("Delete {name}", { name: entry.name })),
        );
        return row;
      }),
    );
  }
}
