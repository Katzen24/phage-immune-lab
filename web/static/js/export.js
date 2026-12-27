import { element } from "./format.js";
import { viewTitle } from "./pane.js";
import { momentsOf, reportOrder } from "./report.js";
import { hashOf, viewParams } from "./state.js";
import { fill } from "./text.js";

const byId = (id) => document.getElementById(id);
const VIDEO_SECONDS = 16;
const FORMATS = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

function download(address, name) {
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.click();
}

function save(blob, name) {
  const address = URL.createObjectURL(blob);
  download(address, name);
  setTimeout(() => URL.revokeObjectURL(address), 2000);
}

const NAMES = { drop: "drop", culture: "flask", rivals: "rivals", infection: "infection", body: "human-virus" };
const fileName = (state) => NAMES[state.mode];

async function createPdf(pane, wanted) {
  const address = `${location.origin}/#${hashOf([pane.state], false, true)}`;
  const order = await reportOrder(pane, wanted, address);
  const response = await fetch("api/report.pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(order) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `The server answered ${response.status}`);
  return response.blob();
}

function preparePdf(getView, problem) {
  const form = byId("pdf-form");
  const { three, now, marked } = form.elements;
  const create = byId("export-pdf");
  const wanted = () => ({ three: three.checked, now: now.checked, marked: marked.checked });
  const refresh = () => {
    const { pane } = getView();
    const count = pane.marks.length;
    byId("pdf-now").textContent = `This moment, ${pane.clockAt(pane.share)}`;
    byId("pdf-marked").textContent = count ? `My marked moments (${count})` : "My marked moments. None yet: press Mark moment or M while it runs";
    marked.disabled = !count;
    if (!count) marked.checked = false;
    byId("mark-list").replaceChildren(
      ...pane.marks.map((share) => {
        const item = element("li");
        const button = element("button", `${pane.clockAt(share)} ×`);
        Object.assign(button, { type: "button", title: "Remove this moment" });
        button.addEventListener("click", () => {
          pane.unmark(share);
          refresh();
        });
        item.append(button);
        return item;
      }),
    );
    create.disabled = !momentsOf(pane, wanted()).length;
  };
  form.addEventListener("change", refresh);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const { pane, state } = getView();
    problem.textContent = "";
    create.disabled = true;
    create.textContent = "Creating the PDF";
    try {
      save(await createPdf(pane, wanted()), `phage-lab-${fileName(state)}.pdf`);
    } catch (error) {
      problem.textContent = error.message;
    }
    create.textContent = "Create the PDF";
    refresh();
  });
  return () => {
    marked.checked = getView().pane.marks.length > 0;
    refresh();
  };
}

export function prepareExport(getView, transport) {
  const dialog = byId("export-dialog");
  const problem = byId("export-problem");
  const video = byId("export-video");
  const openPdf = preparePdf(getView, problem);
  byId("export").addEventListener("click", () => {
    const { pane, state } = getView();
    if (!pane.result || pane.mode !== state.mode) return;
    transport({ playing: false, share: pane.share });
    problem.textContent = "";
    byId("export-what").textContent = viewTitle(state);
    openPdf();
    video.disabled = state.mode !== "drop" || typeof MediaRecorder === "undefined";
    dialog.showModal();
  });
  byId("export-png").addEventListener("click", async () => {
    const { pane, state } = getView();
    try {
      (await pane.image()).toBlob((blob) => save(blob, `${fileName(state)}.png`));
    } catch (error) {
      problem.textContent = error.message;
    }
  });
  byId("export-csv").addEventListener("click", () => {
    const { state } = getView();
    download(`api/table.csv?${new URLSearchParams(viewParams(state, { look: false }))}`, `${fileName(state)}.csv`);
  });
  video.addEventListener("click", () => {
    const { pane, state } = getView();
    const type = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
    if (!type) {
      problem.textContent = "This browser cannot record video.";
      return;
    }
    const recorder = new MediaRecorder(pane.canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 9e6 });
    const parts = [];
    recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
    recorder.addEventListener("stop", () => {
      transport({ playing: false, share: 1 });
      video.disabled = false;
      problem.textContent = "";
      save(new Blob(parts, { type }), `${fileName(state)}.${type.startsWith("video/mp4") ? "mp4" : "webm"}`);
    });
    video.disabled = true;
    const begin = performance.now();
    recorder.start();
    const step = () => {
      const share = (performance.now() - begin) / 1000 / VIDEO_SECONDS;
      transport({ playing: false, share: Math.min(1, share) });
      problem.textContent = fill("Recording {n}%", { n: Math.min(100, Math.round(100 * share)) });
      if (share < 1) requestAnimationFrame(step);
      else setTimeout(() => recorder.stop(), 400);
    };
    step();
  });
}
