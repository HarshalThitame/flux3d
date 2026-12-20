import { journeyHeaders, activity } from "./activity.js";
import { arrange, scan, decodePaths, ghostPlate } from "./workbench.js";
import {
  exportPart,
  bestOrientation,
  faceDown,
  isOuterFace,
} from "./orientation.js";
import {
  createPlate,
  BEDS,
  disposePlate,
  fitsBed,
} from "../src/lib/quote/build-plate.js";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { projectPricing, prepareSources } from "./pricing.js";
import { openDraft } from "./draft.js";
import { convertedModel } from "./import-model.js";
const $ = (s) => document.getElementById(s),
  view = $("view"),
  scene = new T.Scene(),
  cam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
const canvas = document.createElement("canvas");
const context = canvas.getContext("webgl2", {
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
const renderer = context
  ? new T.WebGLRenderer({ canvas, context, alpha: true })
  : {
      domElement: canvas,
      render() {},
      setPixelRatio() {},
      setSize() {},
      setAnimationLoop() {},
    };
if (!context) {
  $("tools").style.display = "none";
  $("upload").disabled = true;
  $("filename").textContent = "Static preview · WebGL unavailable";
}
view.append(renderer.domElement);
const orbit = new OrbitControls(cam, renderer.domElement);
orbit.enablePan = false;
orbit.minZoom = 0.01;
orbit.maxZoom = 4;
orbit.maxPolarAngle = Math.PI;
// A single interaction can change camera, fit, materials and selection at once.
let queuedFrame = false;
function draw() {
  if (queuedFrame) return;
  queuedFrame = true;
  requestAnimationFrame(renderFrame);
}
function renderFrame() {
  queuedFrame = false;
  if (plate) {
    ghostPlate(plate, cam.position.y < 0);
    if (shadow) shadow.visible = cam.position.y >= 0;
  }
  renderer.render(scene, cam);
}
orbit.addEventListener("change", draw);
function fit() {
  const w = view.clientWidth,
    h = view.clientHeight,
    unit = Math.max(
      (Math.hypot(bed.width, bed.depth) + 20) / w,
      (bed.depth * 1.14) / h,
    );
  Object.assign(cam, {
    left: (-w * unit) / 2,
    right: (w * unit) / 2,
    top: (h * unit) / 2,
    bottom: (-h * unit) / 2,
  });
  cam.updateProjectionMatrix();
  const compact = w <= 600;
  const dense = compact && plateTriangles() > 250000;
  const ratio = Math.min(dense ? 1 : compact ? 1.5 : 2, devicePixelRatio);
  if (context) renderer.shadowMap.enabled = !dense;
  if (renderer.getPixelRatio?.() !== ratio) renderer.setPixelRatio(ratio);
  renderer.setSize(w, h);
  draw();
}
new ResizeObserver(fit).observe(view);
function resetView() {
  const size = arrange(currentPage.parts, bed);
  const radius = Math.hypot(bed.width, bed.depth) / 2 + 10;
  const reach = Math.max(radius, Math.hypot(size.x, size.z) / 2);
  const low = reach * 0.451;
  const high = Math.max(
    low,
    size.y * 0.895 + Math.hypot(size.x, size.z) * 0.225,
  );
  const y = (high - low) / 1.79;
  orbit.target.set(0, y, 0);
  cam.position.set(215, y + 270, 490);
  cam.zoom = Math.min(1, (bed.depth * 1.065) / (high + low), radius / reach);
  orbit.update();
  fit();
}
const light = (x, y, z, p) => {
  const a = new T.DirectionalLight(0xffffff, p);
  a.position.set(x, y, z);
  scene.add(a);
};
scene.add(new T.HemisphereLight(0xffffff, 0xffceb0, 0.62));
light(-4, 5, 3, 2.3);
light(3, 3, -4, 4.2);
light(4, 1, 2, 0.5);
let printer = "A1",
  bed = BEDS[printer],
  plate = createPlate(printer),
  shadow;
scene.add(plate);
if (context) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  light(0, -4, 0, 1.25);
  const key = scene.children.find((o) => o.isDirectionalLight);
  key.castShadow = true;
  key.position.multiplyScalar(100);
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, {
    left: -212,
    right: 212,
    top: 260,
    bottom: -180,
    near: 1,
    far: 1300,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.45;
  shadow = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShadowMaterial({ opacity: 0.33 }),
  );
  shadow.scale.set(bed.width, bed.depth, 1);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  shadow.receiveShadow = true;
  scene.add(shadow);
}
function vase() {
  const v = [],
    idx = [],
    N = 192,
    H = 48;
  for (let side = 0; side < 2; side++)
    for (let j = 0; j <= H; j++)
      for (let i = 0; i < N; i++) {
        const t = j / H,
          a = (i * 2 * Math.PI) / N,
          phase = 12 * (a - 1.45 * t),
          r =
            43 +
            18 * Math.sin(t * 5.45 + 0.1) +
            8 * t +
            4 * Math.cos(phase) -
            0.85 * Math.cos(phase * 2) -
            side * 1.6;
        v.push(r * Math.cos(a), t * 152 + side * 2 * (1 - t), r * Math.sin(a));
      }
  const ring = (a, b, reverse) => {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N,
        A = a * N + i,
        B = a * N + j,
        C = b * N + i,
        D = b * N + j;
      idx.push(...(reverse ? [A, B, C, C, B, D] : [A, C, B, C, D, B]));
    }
  };
  for (let j = 0; j < H; j++) {
    ring(j, j + 1, false);
    ring(j + H + 1, j + H + 2, true);
  }
  ring(H, 2 * H + 1, false);
  for (let side = 0; side < 2; side++) {
    let c = v.length / 3;
    v.push(0, side * 2, 0);
    for (let i = 0; i < N; i++) {
      let j = side * (H + 1) * N;
      idx.push(c, j + ((i + side) % N), j + ((i + 1 - side) % N));
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
let model = new T.Mesh(
  vase(),
  new T.MeshStandardMaterial({
    roughness: 0.55,
    metalness: 0.1,
    side: T.DoubleSide,
  }),
);
model.castShadow = true;
model.name = "Helix vase.stl";
model.userData.demo = true;
const pages = [];
let draft, workerReady;
let currentPage,
  adding = false,
  batch = false;
function newPage() {
  const page = {
    parts: new T.Group(),
    result: null,
    paths: null,
    selected: null,
  };
  pages.push(page);
  return page;
}
currentPage = newPage();
currentPage.parts.add(model);
currentPage.selected = model;
scene.add(currentPage.parts);
const glow = scan(scene);
const reduce = matchMedia("(prefers-reduced-motion: reduce)");
function plateTriangles() {
  let triangles = 0;
  currentPage.parts.traverse((part) => {
    if (part.isMesh)
      triangles +=
        (part.geometry.index || part.geometry.attributes.position).count / 3;
  });
  return triangles;
}
function animate() {
  const dense = running && plateTriangles() > 250000;
  $("view").classList.toggle("busy-plate", dense);
  const showGlow = running && !reduce.matches && !dense;
  if (showGlow) glow.start(currentPage.parts);
  else {
    glow.stop();
    for (const part of currentPage.parts.children) {
      part.material.emissive.setHex(0);
      part.material.emissiveIntensity = 1;
    }
  }
  let lastFrame = -Infinity;
  renderer.setAnimationLoop(
    showGlow || (orbit.autoRotate && !dense)
      ? (t) => {
          if (t - lastFrame < 30) return;
          lastFrame = t;
          if (showGlow) glow.frame(t, currentPage.parts);
          if (orbit.autoRotate) orbit.update();
          else draw();
        }
      : null,
  );
  draw();
}
function clearPage(page) {
  page.result = null;
  if (page.paths) {
    scene.remove(page.paths);
    page.paths.geometry.dispose();
    page.paths.material.dispose();
    page.paths = null;
  }
}
function selectPart(part) {
  model = currentPage.selected = part;
  $("filename").textContent = part.name;
  orientation = part.userData.placement || "Original";
  picking(false);
  measure();
}
function switchPage(page) {
  if (page === currentPage) return;
  scene.remove(currentPage.parts);
  if (currentPage.paths) scene.remove(currentPage.paths);
  currentPage = page;
  scene.add(page.parts);
  if (page.paths) scene.add(page.paths);
  metrics = page.result;

  model = page.selected;
  resetView();
  selectPart(model);
}
function removePart(page, part) {
  page.parts.remove(part);
  part.geometry.dispose();
  part.material.dispose();
}
function removePage(page) {
  if (pages.length < 2) return;
  pages.splice(pages.indexOf(page), 1);
  if (page === currentPage) switchPage(pages[0]);
  clearPage(page);
  for (const part of [...page.parts.children]) removePart(page, part);
  refresh();
}
function control(text, fn, title, active = false) {
  const b = document.createElement("button");
  b.textContent = text;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.classList.toggle("chosen", active);
  b.disabled = running || batch || !context;
  b.onclick = fn;
  return b;
}
function projectList() {
  for (const part of currentPage.parts.children) {
    part.material.transparent = part !== model;
    part.material.opacity = part === model ? 1 : 0.68;
  }
  $("plates").replaceChildren();
  pages.forEach((page, i) => {
    const btn = control(
      String(i + 1) +
        (page.result?.needsSupport ? " ⚠" : page.result ? " ✓" : ""),
      () => switchPage(page),
      "Plate " + (i + 1),
      page === currentPage,
    );
    $("plates").append(btn);
  });
  if (pages.length > 1)
    $("plates").append(
      control("×", () => removePage(currentPage), "Remove current plate"),
    );
  $("objects").replaceChildren();
  for (const part of currentPage.parts.children) {
    const row = document.createElement("div");
    row.append(
      control(
        part.name,
        () => selectPart(part),
        "Select " + part.name,
        part === model,
      ),
    );
    if (currentPage.parts.children.length > 1) {
      row.append(
        control(
          "↗",
          () => {
            currentPage.parts.remove(part);
            const dest = newPage();
            dest.parts.add(part);
            dest.selected = part;
            model = currentPage.selected = currentPage.parts.children[0];
            invalidate(true);
            resetView();
            switchPage(dest);
          },
          "Move to new plate",
        ),
      );
      row.append(
        control(
          "×",
          () => {
            removePart(currentPage, part);
            selectPart(currentPage.parts.children[0]);
            resetView();
            measure();
            invalidate(true);
          },
          "Remove " + part.name,
        ),
      );
    }
    $("objects").append(row);
  }
  for (const id of [
    "add",
    "auto",
    "newPlate",
    "upload",
    "picker",
    "orient",
    "resize",
    "reset",
  ])
    $(id).disabled = running || batch || !context;
  $("all").hidden = !live || pages.length < 2;
  $("all").disabled = running || batch;
  $("paths").hidden = !currentPage.paths;
  $("paths").textContent = currentPage.paths?.visible
    ? "Hide supports"
    : "Show supports";
}
$("paths").onclick = () => {
  currentPage.paths.visible = !currentPage.paths.visible;
  projectList();
  draw();
};
let catalog = [],
  loading = false;
const selectedMaterial = () => catalog.find((m) => m.name === $("mat").value);
const needsEnclosure = (name) => ["ABS", "ASA"].includes(name);
const compatible = (name) =>
  ["PLA", "PETG", "TPU", "ABS", "ASA"].includes(name);
function renderColors(preferred = "orange") {
  const colors =
    selectedMaterial()?.colors?.filter((c) => c.name && c.name !== "Default") ||
    [];
  $("swatches").replaceChildren();
  $("colour").textContent = "Confirm availability";
  function paint(color) {
    for (const page of pages)
      for (const part of page.parts.children) part.material.color.set(color);
    draw();
  }
  if (!colors.length) paint("#ffb40b");
  colors.forEach(({ name }, i) => {
    const btn = document.createElement("button");
    const cssColor = name.replace(/\s+/g, "");
    const color = CSS.supports("color", cssColor) ? cssColor : "#a5a5a5";
    btn.style.backgroundColor = color;
    btn.title = name;
    btn.setAttribute("aria-label", name);
    btn.onclick = () => {
      choose("swatches", i);
      $("colour").textContent = name;
      paint(color);
      if (advancedPrice) pricing();
    };
    $("swatches").append(btn);
    btn.disabled = !context;
  });
  const first = colors.findIndex((c) => c.name === preferred);
  $("swatches").children[Math.max(0, first)]?.click();
}
async function loadCatalog() {
  if (!live || loading || running || batch) return;
  loading = true;
  $("rates").disabled = true;
  $("rates").textContent = "Refreshing…";
  const previous = selectedMaterial();
  const previousColor = $("colour").textContent;
  refresh();
  try {
    let response;
    for (let i = 0; i < 2; i++) {
      response = await fetch("/api/materials", { cache: "no-store" }).catch(
        () => null,
      );
      if (response?.ok) break;
    }
    if (!response?.ok) throw Error();
    const { materials } = await response.json();
    if (!materials.length) throw Error();
    catalog = materials;
    $("mat").replaceChildren(
      ...catalog.map(
        (m) =>
          new Option(m.name + " · " + rupees(m.pricePerGram) + "/g", m.name),
      ),
    );
    $("mat").disabled = false;
    const pick =
      catalog.find((m) => m.id === previous?.id) ??
      catalog.find(
        (m) => m.id === initialMaterial || m.name === initialMaterial,
      ) ??
      catalog.find((m) => m.name === "PLA") ??
      catalog[0];
    $("mat").value = pick.name;
    if (needsEnclosure(pick.name) && printer !== "X2D") selectBed("X2D");
    renderColors(previous?.id === pick.id ? previousColor : undefined);
    if (
      previous &&
      (pick.id !== previous.id ||
        pick.pricePerGram !== previous.pricePerGram ||
        pick.name !== previous.name)
    )
      invalidate();
  } catch {
    catalog = [];
    $("mat").replaceChildren(new Option("Materials unavailable", ""));
    $("mat").disabled = true;
    renderColors();
    invalidate();
  } finally {
    loading = false;
    $("rates").disabled = false;
    $("rates").textContent = catalog.length
      ? "Refresh materials"
      : "Retry materials";
    refresh();
  }
}
$("rates").onclick = loadCatalog;
const rupees = (n) =>
  "₹" +
  n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
function cost(r) {
  if (Number.isSafeInteger(r.estimatePaise)) return r.estimatePaise / 100;
  const paise = Math.round(100 * selectedMaterial().pricePerGram);
  return Math.round((Math.round(r.grams * 100) * paise) / 100) / 100;
}
const advancedPrice = document.body.dataset.pricing === "v2";
const priceProject = projectPricing($, advancedPrice);
$("finishing").onchange =
  $("repeats").oninput =
  $("retryPrice").onclick =
    () => pricing();
function pricing() {
  if (draft) queueMicrotask(saveDraft);
  const material = selectedMaterial();
  const complete = pages.filter((p) => p.result);
  $("estimate").textContent = metrics ? rupees(cost(metrics)) : "₹ —";
  $("rateSummary").textContent = material
    ? "Plate " +
      (pages.indexOf(currentPage) + 1) +
      " · " +
      material.name +
      " · " +
      rupees(material.pricePerGram) +
      "/g"
    : loading
      ? "Loading materials…"
      : "Rates unavailable";
  $("grams").textContent = metrics ? metrics.grams + " g" : "—";
  $("hours").textContent = metrics ? duration(metrics.seconds) : "—";
  $("total").textContent =
    complete.length === pages.length
      ? rupees(pages.reduce((sum, p) => sum + cost(p.result), 0))
      : complete.length + " / " + pages.length + " sliced";
  $("advice").textContent =
    "Total filament × rate per gram. Supports included. Shared settings across plates.";
  priceProject(pages, running || batch || loading);
  $("warning").hidden = !metrics?.needsSupport;
  $("warning").textContent = metrics?.needsSupport
    ? "Bambu detected unsupported regions. Enable supports or reorient before printing. You can keep Off."
    : "";
}
activity("Opened");
const remote = document.body.dataset.relay === "true";
const initialMaterial = new URLSearchParams(location.search).get("material");
const endpoint = remote ? "/api/quote/studio" : "/slice";
const statusUrl = (id) => endpoint + (remote ? "?id=" : "/") + id;
const live = remote || location.origin === "http://127.0.0.1:8791";
let online = null,
  allowedUpload = false;
function workerState(value) {
  online = value;
  const badge = document.querySelector("small");
  badge.textContent =
    value === null ? "Retrying" : value ? "Online" : "Offline";
  badge.title =
    value === null
      ? "Checking slicer connection"
      : value
        ? "Slicer connected"
        : "Jobs wait for the slicer for up to 24 hours";
  badge.style.color = value ? "#117459" : "#984309";
}
let pendingStatus, nextStatus;
function checkWorker() {
  if (pendingStatus) return pendingStatus;
  clearTimeout(nextStatus);
  pendingStatus = readWorkerStatus().finally(() => {
    pendingStatus = null;
    if (remote && !document.hidden)
      nextStatus = setTimeout(recheckWorker, online ? 45000 : 8000);
  });
  return pendingStatus;
}
function recheckWorker() {
  clearTimeout(nextStatus);
  if (document.hidden) return;
  if (running) nextStatus = setTimeout(recheckWorker, 8000);
  else checkWorker();
}
async function readWorkerStatus() {
  try {
    const res = await fetch(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw Error();
    const info = await res.json();
    $("picker").dataset.max = String(info.fileMiB || 50);
    $("picker").accept = ".stl";
    if (info.formats) {
      const extensions = [
        "stl",
        ...(info.supported || ["obj", "3mf", "step", "iges"]),
      ];
      if (extensions.includes("step")) extensions.push("stp");
      if (extensions.includes("iges")) extensions.push("igs");
      $("picker").accept = extensions.map((ext) => "." + ext).join(",");
      $("upload").querySelector("span").textContent = "Open model";
      $("upload").title =
        extensions.join(", ").toUpperCase() +
        " · " +
        $("picker").dataset.max +
        " MB per file";
      $("add").lastChild.textContent = " Model";
    }
    workerState(info.online);
    return info;
  } catch {
    workerState(null);
    return null;
  }
}
if (remote) {
  const classic = document.createElement("a");
  classic.href =
    "/instant-quote?classic=1&material=" +
    encodeURIComponent(initialMaterial || "");
  classic.target = "_top";
  classic.textContent = "Classic";
  classic.title = "Open the classic quote and checkout";
  classic.style.cssText =
    "font-size:13px;letter-spacing:0;text-decoration:underline";
  $("help").before(classic);
  workerReady = checkWorker();
  document.addEventListener("visibilitychange", recheckWorker);
  window.addEventListener("online", recheckWorker);
}
let ticket = 0,
  metrics = null,
  phase = "";
if (live) {
  document.querySelector("small").textContent = remote ? "Connecting" : "Local";

  $("price").parentElement.querySelector("p").textContent = "Bambu Studio";
  $("price").style.fontSize = "15px";
  $("breakdown").style.maxWidth = "220px";
  $("action").style.minWidth = "0";
}
let layer = 1,
  running = false,
  timer,
  valid = true;
function refresh() {
  pricing();
  projectList();
  $("height").textContent =
    [printer === "A1" ? "0.28" : "0.24", "0.20", "0.12", "0.08"][layer] + " mm";
  $("quality").textContent = [
    "Quick print with visible layers.",
    "Balanced speed and surface detail.",
    "Smoother curves. Takes longer to print.",
    "For tiny details. Longest print time.",
  ][layer];
  const selected = selectedMaterial();
  $("materialNote").textContent = selected
    ? [
        selected.summary,
        selected.density ? selected.density + " g/cm³" : "",
        needsEnclosure(selected.name) ? "X2D profile" : "",
        compatible(selected.name) ? "" : "Slicer profile unavailable",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  $("rates").disabled = loading || running || batch;
  $("all").disabled =
    loading || running || batch || !compatible(selected?.name);
  $("breakdown").disabled = !metrics;
  if (!live) {
    $("actionLabel").textContent = valid ? "Open local studio" : "Resize model";
    $("price").textContent = "Offline";
  }
  if (live) {
    $("price").textContent = metrics
      ? metrics.grams + " g · " + duration(metrics.seconds)
      : phase || "Ready to slice";
    if (!running) $("sliceSteps").hidden = true;
    $("action").setAttribute("aria-busy", String(running || loading));
    $("actionLabel").textContent = !valid
      ? currentPage.parts.children.length > 1
        ? "Check plate"
        : "Resize model"
      : running
        ? "Slicing…"
        : metrics
          ? metrics.needsSupport
            ? "⚠ Review slice"
            : "View results"
          : "Slice model";
    $("action").disabled =
      running || batch || !context || loading || !compatible(selected?.name);
  }
}
function invalidate(local = false) {
  if (local === true) clearPage(currentPage);
  else pages.forEach(clearPage);
  ticket++;
  metrics = null;
  phase = "";
  clearTimeout(timer);
  running = false;
  animate();

  refresh();
}
function measure() {
  const s = new T.Box3().setFromObject(model, true).getSize(new T.Vector3());
  $("dims").textContent =
    [s.x, s.z, s.y].map((n) => n.toFixed(1)).join(" × ") + " mm";
  const full = arrange(currentPage.parts, bed);
  valid = fitsBed(full, bed);
  $("fit").textContent = valid
    ? "✓ Fits " + printer
    : fitsBed(full, BEDS.A2L)
      ? "Too large for " + printer + " · Fits A2L"
      : "Outside build volume";
  $("fit").style.color = valid ? "" : "crimson";
  refresh();
  draw();
}
function selectBed(id) {
  if (id !== "X2D" && needsEnclosure($("mat").value)) {
    const allowed = catalog.find(
      (m) => !needsEnclosure(m.name) && compatible(m.name),
    );
    if (!allowed) return;
    $("mat").value = allowed.name;
    renderColors();
  }
  if (!context)
    view.style.background =
      id !== "A2L"
        ? "center / contain no-repeat url(FALLBACK_A1)"
        : "center / contain no-repeat url(FALLBACK_A2L)";
  if (id !== printer) {
    scene.remove(plate);
    disposePlate(plate);
    printer = id;
    bed = BEDS[id];
    plate = createPlate(id);
    scene.add(plate);
    shadow?.scale.set(bed.width, bed.depth, 1);
    invalidate();
  }
  for (const button of $("machines").children)
    button.setAttribute("aria-pressed", String(button.value === id));
  $("machineName").textContent = "Bambu Lab " + id;
  $("volume").textContent =
    bed.width + " × " + bed.depth + " × " + bed.height + " mm";
  resetView();
  measure();
}
for (const button of $("machines").children) {
  if (!context && button.value === "X2D") button.disabled = true;
  button.onclick = () => selectBed(button.value);
}
selectBed("A1");
$("home").onclick = resetView;
$("top").onclick = () => {
  cam.position.set(0, orbit.target.y + 600, 0.01);
  cam.zoom = Math.min(cam.zoom, 1);
  cam.updateProjectionMatrix();
  orbit.update();
};
for (const id of ["plus", "minus"])
  $(id).onclick = () => {
    cam.zoom = T.MathUtils.clamp(
      cam.zoom * (id === "plus" ? 1.2 : 1 / 1.2),
      0.01,
      4,
    );
    cam.updateProjectionMatrix();
    draw();
  };
$("rotate").onclick = () => {
  orbit.autoRotate = $("rotate").classList.toggle("active");
  animate();
};
$("full").onclick = () => $("stage").classList.toggle("expanded");
const modal = document.querySelector("dialog");
function show(title, html) {
  modal.querySelector("h2").textContent = title;
  $("body").innerHTML = html;
  modal.showModal();
}
$("close").onclick = () => modal.close();
let orientation = "Original",
  startTap = null;
function picking(active) {
  $("pickHint").hidden = !active;
  $("orient").classList.toggle("active", active);
  canvas.style.cursor = active ? "crosshair" : "";
  $("orient").title = "Orientation · " + orientation;
}
function orient(q, name) {
  picking(false);
  modal.close();
  if (!q)
    return show(
      "No fit",
      "No tested orientation fits this plate. Try a larger printer or reduce scale.",
    );
  model.quaternion.copy(q);
  orientation = model.userData.placement = name;
  picking(false);
  resetView();
  measure();
  invalidate(true);
}
$("orient").onclick = () => {
  if (orbit.autoRotate) $("rotate").click();
  if (!$("pickHint").hidden) return picking(false);
  show(
    "Print orientation",
    "<p>Current · " +
      orientation +
      '</p><button id="original">Original STL</button><button id="autoOrient">Auto orient</button><p>Compare bed contact, overhangs and height.</p><div class="axes"><button id="turnX">X +90°</button><button id="turnY">Y +90°</button><button id="turnZ">Z +90°</button></div><button class="primary" id="layFace">Lay on face</button>',
  );
  for (const [axis, v] of Object.entries({
    X: [1, 0, 0],
    Y: [0, 0, -1],
    Z: [0, 1, 0],
  }))
    $("turn" + axis).onclick = () =>
      orient(
        model.quaternion
          .clone()
          .premultiply(
            new T.Quaternion().setFromAxisAngle(
              new T.Vector3(...v),
              Math.PI / 2,
            ),
          ),
        "Manual · " + axis,
      );
  $("original").onclick = () => orient(new T.Quaternion(), "Original");
  $("autoOrient").onclick = () =>
    orient(bestOrientation(model, bed), "Auto orient");
  $("layFace").onclick = () => {
    modal.close();
    picking(true);
  };
};
$("auto").onclick = () => orient(bestOrientation(model, bed), "Auto orient");
$("pickHint").onclick = () => picking(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") picking(false);
});
canvas.addEventListener("pointerdown", (e) => {
  startTap = [e.clientX, e.clientY];
});
canvas.addEventListener("pointerup", (e) => {
  if (
    $("pickHint").hidden ||
    !startTap ||
    Math.hypot(e.clientX - startTap[0], e.clientY - startTap[1]) > 5
  )
    return;
  const r = canvas.getBoundingClientRect();
  const ray = new T.Raycaster();
  ray.setFromCamera(
    new T.Vector2(
      (2 * (e.clientX - r.left)) / r.width - 1,
      1 - (2 * (e.clientY - r.top)) / r.height,
    ),
    cam,
  );
  const hit = ray.intersectObject(model)[0];
  if (!hit) return;
  if (!isOuterFace(model.geometry, hit.face)) {
    return show(
      "Choose an outside face",
      "That face is recessed. Tap a flat outer face to place it on the bed.",
    );
  }
  orient(faceDown(hit.face.normal), "Lay on face");
});
$("resize").onclick = () => {
  show(
    "Uniform scale",
    'Scale in percent<input type="number" min="1" max="500" id="scale"><button class="primary" id="apply">Apply scale</button>',
  );
  $("scale").value = Math.round(model.scale.x * 100);
  $("apply").onclick = () => {
    if (!$("scale").reportValidity() || !$("scale").value) return;
    model.scale.setScalar(Number($("scale").value) / 100);
    resetView();
    measure();
    invalidate(true);
    modal.close();
  };
};
function pick(mode) {
  adding = mode;
  $("picker").click();
}
$("upload").onclick = () => pick("replace");
$("newPlate").onclick = () => pick("plate");
$("add").onclick = () => pick("add");
function makePart(asset, mesh) {
  const file = asset.file;
  // Reject truncated binary headers before STLLoader allocates by face count.

  if (mesh.byteLength < 84) throw Error();
  if (84 + new DataView(mesh).getUint32(80, true) * 50 !== mesh.byteLength) {
    const decoder = new TextDecoder();
    if (
      !/^solid\b/.test(decoder.decode(mesh.slice(0, 64))) ||
      !/\bendsolid\b/.test(decoder.decode(mesh.slice(-1024)))
    )
      throw Error();
  }
  const geo = new STLLoader().parse(mesh);
  geo.rotateX(-Math.PI / 2);
  geo.center();
  geo.computeBoundingBox();
  const dims = geo.boundingBox.getSize(new T.Vector3());
  if (!dims.toArray().every((d) => Number.isFinite(d) && d > 0)) throw Error();
  geo.translate(0, dims.y / 2, 0);
  geo.computeVertexNormals();
  const part = new T.Mesh(geo, model.material.clone());
  part.name = file.name;
  part.sourceFile = file;
  part.asset = asset;
  part.conversion = asset.conversion;
  part.castShadow = true;
  return part;
}
$("picker").onchange = async (e) => {
  const files = Array.from(e.target.files);
  e.target.value = "";
  if (!files.length) return;
  activity("Selected", files.length);
  const parts = [];
  const importing = files.some((file) => !/\.stl$/i.test(file.name));
  const current = ticket;
  let message = "Choose valid STL files up to 50 MB each.";
  try {
    if (importing) {
      if ($("picker").accept === ".stl") throw Error();
      show(
        "Opening models",
        "<p id='importProgress'></p><p>STL and OBJ use millimetres. CAD and 3MF use file units. Parts in one file stay together. Only geometry is imported. Colours, project settings and G-code are ignored.</p>",
      );
      message =
        "Check the file format and size. Each model must be 50 MB or smaller.";
    }
    let total = 0;
    for (const [index, file] of files.entries()) {
      const max = Number($("picker").dataset.max || 50);
      if (file.size > max * 1024 ** 2) {
        message = "Choose a file up to " + max + " MB.";
        throw Error(message);
      }
      if (
        !$("picker")
          .accept.split(",")
          .some((ext) => file.name.toLowerCase().endsWith(ext))
      )
        throw Error("This format is unavailable.");
      if (
        !file.size ||
        file.size > 50 * 1024 ** 2 ||
        !/\.(stl|obj|3mf|step|stp|iges|igs)$/i.test(file.name)
      )
        throw Error();
      const active = () =>
        current === ticket && modal.open && !!$("importProgress");
      const progress = (text) => {
        if (active())
          $("importProgress").textContent =
            index +
            1 +
            " of " +
            files.length +
            " · " +
            file.name +
            " · " +
            text;
      };
      const convert = !/\.stl$/i.test(file.name);
      progress("Securing upload…");
      const source = convert
        ? await convertedModel(
            file,
            (bytes) => sendPlate(bytes, "convert=geometry", current, progress),
            statusUrl,
            progress,
            active,
          )
        : { stl: await file.arrayBuffer() };
      if (importing && !active()) throw Error();
      total += source.stl.byteLength;
      if (total > 100 * 1024 ** 2)
        throw Error(
          "Open fewer models at a time to keep the preview responsive.",
        );
      const asset = {
        file,
        conversion: source.receipt,
        preview: convert ? new Blob([source.stl]) : null,
      };
      const part = makePart(asset, source.stl);
      parts.push(part);
    }
    activity("Imported", files.length);
    if (importing) modal.close();
  } catch (error) {
    activity("Import failed", files.length);
    for (const p of parts) {
      p.geometry.dispose();
      p.material.dispose();
    }
    if (importing && (!modal.open || !$("importProgress"))) return;
    show("Could not open file", "<p id='importError'></p>");
    $("importError").textContent =
      importing && error.message ? error.message : message;
    return;
  }
  const target =
    adding === "plate" && !model.userData.demo ? newPage() : currentPage;
  if ((adding !== "add" || model.userData.demo) && target === currentPage)
    removePart(target, model);
  target.parts.add(...parts);
  target.selected = parts[0];
  if (target !== currentPage) switchPage(target);
  else {
    resetView();
    selectPart(parts[0]);
  }
  invalidate(true);
};
function choose(group, index) {
  [...$(group).children].forEach((el, i) =>
    el.classList.toggle("active", i === index),
  );
}
model.material.color.set("#ffb40b");
for (const [i, l] of ["Draft", "Standard", "Fine", "Ultra"].entries()) {
  const btn = document.createElement("button");
  btn.textContent = l;
  $("levels").append(btn);
  btn.onclick = () => {
    layer = i;
    choose("levels", i);
    invalidate();
  };
}
choose("levels", 1);
$("density").oninput = () => {
  $("percent").textContent = $("density").value + "%";
  invalidate();
};
$("mat").onchange = () => {
  if (needsEnclosure($("mat").value)) selectBed("X2D");
  renderColors();
  invalidate();
};
const compact = matchMedia("(max-width:960px)");
let page = 0,
  expanded = false;
function layout() {
  const mobile = compact.matches;
  $("purpose").hidden = mobile && page !== 0;
  $("settings").hidden = mobile && page === 0;
  $("basic").hidden = mobile ? page === 2 : expanded;
  $("tabs").querySelector("span").textContent = expanded
    ? "Back to finish"
    : "Advanced settings";
  $("heading").querySelector(".eyebrow").textContent = expanded
    ? "03 / Advanced"
    : "02 / Finish";
  $("advanced").hidden = mobile ? page !== 2 : !expanded;
  $("tabs").firstElementChild.setAttribute("aria-expanded", String(expanded));
  choose("mobile", page);
}
function navigate(i) {
  page = i;
  layout();
  window.scrollTo({ top: 0, behavior: "instant" });
}
compact.onchange = layout;
for (const [i, button] of [...$("mobile").children].entries())
  button.onclick = () => navigate(i);
document.querySelector(".next").onclick = () => navigate(1);
$("tabs").firstElementChild.onclick = () => {
  expanded = !expanded;
  layout();
  $("settings").scrollTop = 0;
};
layout();
for (const [title, fields] of Object.entries({
  "Printer & plate": {
    Nozzle: live ? ["0.4 mm"] : ["0.4 mm", "0.2 mm", "0.6 mm"],
    "Build plate": live ? ["Textured PEI"] : ["Textured PEI", "Smooth PEI"],
  },
  "Walls & strength": {
    "Wall loops": [2, 3, 4, 5, 6],
    "Infill pattern": ["Grid", "Gyroid", "Cubic", "Honeycomb"],
    "Top shell layers": [5, 4, 6, 7],
    "Bottom shell layers": [3, 4, 5, 6],
  },
  Quality: {
    Seam: ["Aligned", "Back", "Nearest", "Random"],
    "Wall generator": ["Classic", "Arachne"],
    Ironing: ["Off", "Top surfaces"],
  },
  "Supports & adhesion": {
    "Threshold angle": ["30°", "45°", "60°"],
    Brim: ["Auto", "Outer", "Off"],
    "Raft layers": [0, 1, 2, 3],
  },
  "Speed · mm/s": {
    "Initial layer": [50, 30, 40],
    "Outer wall": [200, 100, 150],
    "Inner wall": [300, 150, 200],
    "Sparse infill": [270, 150, 200],
  },
})) {
  const d = document.createElement("details");
  d.open = title.startsWith("Walls");
  d.innerHTML = "<summary>" + title + "</summary>";
  for (const [field, options] of Object.entries(fields))
    d.innerHTML +=
      '<label class="row">' +
      field +
      '<b></b><select data-field="' +
      field +
      '">' +
      options.map((o) => "<option>" + o + "</option>").join("") +
      "</select></label>";
  $("advanced").append(d);
}
// Let Bambu supply the values that vary by printer and layer height.
for (const field of [
  "Infill pattern",
  "Top shell layers",
  "Bottom shell layers",
  "Threshold angle",
  "Outer wall",
  "Inner wall",
  "Sparse infill",
  "Initial layer",
]) {
  const control = document.querySelector('[data-field="' + field + '"]');
  control.add(new Option("Preset", "preset"), 0);
  control.selectedIndex = 0;
}
const raft = document.querySelector('[data-field="Raft layers"]');
const threshold = document.querySelector('[data-field="Threshold angle"]');
function syncSupports() {
  const off = $("supports").value === "off";
  if (off) raft.value = "0";
  raft.disabled = threshold.disabled = off;
}
syncSupports();
$("supports").onchange = () => {
  syncSupports();
  invalidate();
  if (
    live &&
    (!remote || allowedUpload) &&
    valid &&
    $("supports").value === "off"
  ) {
    const page = currentPage;
    timer = setTimeout(() => {
      if (currentPage === page && !running && !metrics && valid) slice("check");
    }, 850);
  }
};
$("advanced").onchange = invalidate;
$("reset").onclick = () => {
  for (const sel of document.querySelectorAll("select")) sel.selectedIndex = 0;
  $("density").value = 15;
  $("density").oninput();
  renderColors();
  syncSupports();
  $("levels").children[1].click();

  model.scale.setScalar(1);
  model.quaternion.identity();
  orientation = model.userData.placement = "Original";
  picking(false);
  selectBed("A1");
};
function duration(seconds) {
  return [
    Math.floor(seconds / 3600) + "h",
    Math.floor((seconds % 3600) / 60) + "m",
    (seconds % 60) + "s",
  ].join(" ");
}
function sliceConfig() {
  const get = (name) =>
    document.querySelector('[data-field="' + name + '"]').value.toLowerCase();
  const params = new URLSearchParams({
    printer,
    material: $("mat").value,
    materialId: selectedMaterial().id,
    quotedRate: selectedMaterial().pricePerGram,
    ...(advancedPrice ? { pricing: "v2" } : {}),
    layer: $("height").textContent.split(" ")[0],
    support: $("supports").value,
    axes: "z-up-v1",
    paths: "1",
    walls: get("Wall loops"),
    pattern: get("Infill pattern"),
    infill: $("density").value,
    brim: get("Brim") === "off" ? "none" : get("Brim"),
    top_shell_layers: get("Top shell layers"),
    bottom_shell_layers: get("Bottom shell layers"),
    seam_position: get("Seam"),
    wall_generator: get("Wall generator"),
    ironing_type: get("Ironing") === "off" ? "no ironing" : "top",
    support_threshold_angle: get("Threshold angle").replace("°", ""),
    raft_layers: get("Raft layers"),
    outer_wall_speed: get("Outer wall"),
    inner_wall_speed: get("Inner wall"),
    initial_layer_speed: get("Initial layer"),
    sparse_infill_speed: get("Sparse infill"),
  });
  for (const [field, value] of [...params])
    if (value === "preset") params.delete(field);
  return params;
}
const stageNames = new Map(
  Object.entries({
    layers: "Generating layers",
    walls: "Generating walls",
    infill: "Preparing infill",
    overhangs: "Checking overhangs",
    supports: "Generating supports",
    gcode: "Exporting G-code",
    metrics: "Calculating print time and material",
  }),
);
function stageLabels(stages) {
  return Array.isArray(stages)
    ? stages.map((key) => stageNames.get(key)).filter(Boolean)
    : [];
}
function showMetrics() {
  if (!metrics) return;
  const r = metrics;
  show(
    "Bambu Studio · " + r.printer,
    [
      ["Filament", r.material],
      ["Models", currentPage.parts.children.length],
      [
        "Placement",
        currentPage.parts.children.length === 1 ? orientation : "Per model",
      ],
      ["Support mode", $("supports").selectedOptions[0].textContent],
      ...(r.split
        ? [
            ["Model ≈", r.split.model.toFixed(2) + " g"],
            ["Support ≈", r.split.support.toFixed(2) + " g"],
            ...(r.split.other
              ? [["Other ≈", r.split.other.toFixed(2) + " g"]]
              : []),
          ]
        : [["Weight split", "Unavailable"]]),
      ["Material used", r.grams + " g"],
      [advancedPrice ? "Filament only" : "Plate estimate", rupees(cost(r))],
      ["Supports generated", r.support ? "Yes" : "No"],
      ["Estimated print time", duration(r.seconds)],
      ["Total layers", r.layers + " · " + r.layer + " mm preset"],
      ["Dimensions", r.dimensions.join(" × ") + " mm"],
    ]
      .map(
        ([k, v]) =>
          '<div class="row">' + k + "<b></b><strong>" + v + "</strong></div>",
      )
      .join("") +
      (stageLabels(r.stages).length
        ? '<details open class="sliceLog"><summary>Slice history</summary>' +
          stageLabels(r.stages)
            .map((label) => "<p>✓ " + label + "</p>")
            .join("") +
          "</details>"
        : "") +
      "<p>One plate · 0.4 mm nozzle · Textured PEI<br>Bambu Studio " +
      r.version +
      " · Total includes supports. Split estimated from extrusion paths.</p>" +
      (r.needsSupport
        ? '<p class="risk">Unsupported regions detected by Bambu. Reorient or enable supports. You can keep Off.</p>'
        : r.warning
          ? "<p>Review slicer warnings before printing.</p>"
          : "") +
      (currentPage.paths
        ? '<button id="inspect">View supports on plate</button>'
        : r.support
          ? "<p>Support preview unavailable for this slice.</p>"
          : "") +
      '<button class="primary" id="save">Save slice summary</button>',
  );
  if ($("inspect"))
    $("inspect").onclick = () => {
      currentPage.paths.visible = true;
      projectList();
      draw();
      modal.close();
    };
  $("save").onclick = () => {
    saved.push(
      printer +
        " · " +
        $("filename").textContent +
        " · " +
        r.grams +
        " g · " +
        duration(r.seconds),
    );
    modal.close();
  };
}
let guestUpload = false;
async function sendPlate(bytes, config, current, conversionProgress) {
  const url = endpoint + "?" + config;
  const headers = {
    ...journeyHeaders,
    "Content-Type": "application/octet-stream",
  };
  if (
    !remote ||
    (!conversionProgress && !guestUpload && bytes.byteLength <= 4 * 1024 ** 2)
  )
    return fetch(url, { method: "POST", body: bytes, headers });
  const stage = (name, extra = {}) =>
    fetch(url, {
      method: "POST",
      headers: {
        ...headers,
        "x-studio-stage": name,
        "x-studio-size": String(bytes.byteLength),
        ...extra,
      },
    });
  const progress = (text) => {
    if (conversionProgress) return conversionProgress(text);
    if (current === ticket) {
      phase = text;
      $("price").textContent = text;
    }
  };
  progress("Securing upload…");
  const res = await stage("start");
  if (!res.ok) return res;
  const upload = await res.json();
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(upload.key.match(/../g), (x) => parseInt(x, 16)),
    "AES-GCM",
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    bytes,
  );
  if (current !== ticket) throw Error("Upload cancelled");
  const hex = (bytes) =>
    Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
  const tag = new Uint8Array(encrypted, bytes.byteLength);
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", upload.url);
    xhr.timeout = 600000;
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (current !== ticket) {
        xhr.abort();
        return;
      }
      progress(
        "Uploading " + Math.floor((e.loaded * 100) / bytes.byteLength) + "%",
      );
    };
    xhr.onerror =
      xhr.ontimeout =
      xhr.onabort =
        () => reject(Error("Upload interrupted. Please try again."));
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(Error("Storage could not accept the plate. Please retry."));
    xhr.send(new Uint8Array(encrypted, 0, bytes.byteLength));
  });
  if (current !== ticket) throw Error("Upload cancelled");
  progress("Verifying upload…");
  return stage("finish", {
    "x-studio-ticket": upload.ticket,
    "x-studio-tag": hex(tag),
    "x-studio-iv": hex(iv),
  });
}
function trackSlice(id, current) {
  let stream,
    finishWait,
    done = false,
    seen = -1;
  function update({ state, stages, online: connected, busy, ahead }) {
    if (current !== ticket || done) return;
    const labels = stageLabels(stages);
    if (state === "queued") {
      if (connected === false) phase = "Slicer offline · waiting to reconnect";
      else if (seen >= 0) return;
      else if (ahead)
        phase =
          "Slicer busy · " +
          ahead +
          (ahead === 1 ? " job ahead" : " jobs ahead");
      else phase = busy ? "Slicer busy" : "Connecting to slicer…";
    } else {
      if (labels.length < seen) return;
      seen = labels.length;
      const completed = labels.slice(0, -1);
      $("sliceSteps").hidden = !completed.length;
      $("sliceSteps").textContent = completed
        .map((name) => "✓ " + name)
        .join("   ");
      phase = labels.at(-1) || "Starting Bambu Studio…";
    }
    refresh();
  }
  if (remote && id.includes(".") && typeof EventSource !== "undefined") {
    stream = new EventSource(statusUrl(id) + "&events=1");
    stream.onmessage = (event) => {
      if (current !== ticket) return stream.close();
      const message = JSON.parse(event.data);
      if (message.done) {
        done = true;
        stream.close();
        finishWait?.();
      } else {
        workerState(true);
        update({ state: "slicing", stages: message.stages });
      }
    };
    // The signed result endpoint still works if streaming is blocked.
    let failures = 0;
    stream.onopen = () => {
      failures = 0;
    };
    stream.onerror = () => {
      if (++failures >= 2 || current !== ticket) stream.close();
    };
  }
  return {
    update,
    wait(i) {
      if (done) {
        done = false;
        return Promise.resolve();
      }
      const delay = !remote
        ? 600
        : i > 0 && stream?.readyState === 1
          ? seen < 0
            ? 2000
            : 5000
          : i < 60
            ? 1250
            : 5000;
      return new Promise((resolve) => {
        const timer = setTimeout(() => finishWait(), delay);
        finishWait = () => {
          clearTimeout(timer);
          finishWait = null;
          done = false;
          resolve();
        };
      });
    },
    close() {
      stream?.close();
    },
  };
}
async function slice(mode = "single") {
  if (!compatible(selectedMaterial()?.name) || loading) return;
  clearTimeout(timer);
  if (metrics) return showMetrics();
  if (remote && !allowedUpload) {
    show(
      "Send to Flux3D for slicing?",
      `<p>Each plate is uploaded as an encrypted STL (up to 50 MB). Slice and support checks use the Flux3D printer server. Slices are available for 24 hours. Adding to cart saves your original files and prepared plates privately for production.</p><p id="availability"></p><button id="sendPlate" style="background:#252522;color:white;padding:12px 18px;border-radius:12px" disabled>Checking…</button>`,
    );
    const send = $("sendPlate");
    const info = await checkWorker();
    if (!modal.open || !send.isConnected) return;
    $("availability").textContent = !info
      ? "Could not reach the queue. Close and retry."
      : !info.signedIn && !info.guestSlicing
        ? "Sign in to keep your jobs private. You can return here after signing in."
        : online
          ? "The slicer is online."
          : "The slicer is offline. Your job will wait up to 24 hours and start automatically when it reconnects.";
    if (!info) return;
    send.disabled = false;
    send.textContent =
      !info.signedIn && !info.guestSlicing
        ? "Sign in ↗"
        : online
          ? "Send for slicing"
          : "Join queue";
    send.onclick = () => {
      if (!info.signedIn && !info.guestSlicing) {
        window.open("/login?next=%2Finstant-quote", "_blank", "noopener");
        modal.close();
        return;
      }
      guestUpload = !!info.guestSlicing;
      allowedUpload = true;
      modal.close();
      if (mode === "batch") $("all").click();
      else slice(mode);
    };
    return;
  }
  const current = ++ticket;
  running = true;
  picking(false);
  animate();
  $("sliceSteps").hidden = true;
  let tracker;
  phase = mode === "check" ? "Checking supports…" : "Preparing STL";
  refresh();
  try {
    if (84 + plateTriangles() * 50 > 50 * 1024 ** 2)
      throw Error(
        "Each plate can contain up to 50 MB of binary STL. Split the parts across plates or simplify the mesh.",
      );
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    if (current !== ticket) return;
    const bytes = exportPart(currentPage.parts);
    const config = sliceConfig();
    const sources = advancedPrice
      ? await prepareSources(currentPage.parts.children)
      : null;
    if (current !== ticket) return;
    if (sources) config.set("sourceDigest", sources.digest);
    phase = "Uploading model…";
    refresh();
    const req = await sendPlate(bytes, config, current);
    if (!req.ok) activity("Upload failed");
    if (req.status === 401) {
      allowedUpload = false;
      throw Error("Reopen the upload dialog to start a new session.");
    }
    if (req.status === 409)
      throw Error(
        "This material or its rate changed. Refresh materials and slice again.",
      );
    if (req.status === 503)
      throw Error("The quote service is unavailable. Please retry.");
    if (!req.ok)
      throw Error(
        req.status === 429
          ? "The queue is full. Retry shortly."
          : "The slicer could not accept this file.",
      );
    const { id } = await req.json();
    if (current !== ticket) return;
    sessionStorage.setItem("flux-local-job", id);
    tracker = trackSlice(id, current);
    if (remote) {
      phase =
        online === false
          ? "Slicer offline · waiting to reconnect"
          : "Connecting to slicer…";
      refresh();
    }
    for (let i = 0; i < (remote ? 240 : 1500) && current === ticket; i++) {
      await tracker.wait(i);
      if (current !== ticket) return;
      let res;
      try {
        res = await fetch(statusUrl(id), { headers: journeyHeaders });
      } catch {
        if (current === ticket) {
          phase = "Reconnecting…";
          refresh();
        }
        continue;
      }
      if (current !== ticket) return;
      if (res.status >= 500) continue;
      if (!res.ok) throw Error("The job is no longer available.");
      const status = await res.json();
      const { state, result, online: connected } = status;
      if (remote && connected !== undefined) workerState(connected);
      if (current !== ticket) return;
      if (state === "failed" && result?.error === "timeout")
        throw Error(
          "Bambu Studio took longer than 120 seconds. Try a coarser layer or a simpler model.",
        );
      if (state === "failed")
        throw Error(
          "Bambu Studio rejected this model or configuration. Check bed clearance and print settings.",
        );
      if (state === "ready") {
        let preview = null;
        if (result.paths) {
          try {
            preview = await decodePaths(result.paths);
          } catch {
            preview = null;
          }
          delete result.paths;
        }
        if (current !== ticket) {
          preview?.geometry.dispose();
          preview?.material.dispose();
          return;
        }
        if (preview) {
          currentPage.paths = preview;
          scene.add(preview);
        }
        if (advancedPrice) {
          result.receipt = id;
          result.slicedAt = Date.now();
          result.sources = sources;
        }
        metrics = currentPage.result = result;

        phase = "";
        if (mode === "single" && !modal.open) showMetrics();
        return true;
      }
      tracker.update(status);
    }
    throw Error("Slice is still pending. Check Saved slices.");
  } catch (error) {
    if (current === ticket) {
      phase = "Retry available";
      show("Could not slice", "");
      $("body").textContent = error.message;
    }
  } finally {
    tracker?.close();
    if (current === ticket) {
      running = false;
      animate();
      refresh();
    }
  }
}
$("all").onclick = async () => {
  if (batch || running) return;
  batch = true;
  const first = currentPage;
  try {
    for (const page of pages) {
      if (page.result) continue;
      switchPage(page);
      if (!valid)
        return show(
          "Check plate " + (pages.indexOf(page) + 1),
          "Move a model to a new plate or resize it.",
        );
      if (!(await slice("batch"))) return;
    }
    switchPage(first);
    show(
      "Project estimate",
      pages
        .map(
          (p, i) =>
            '<div class="row">Plate ' +
            (i + 1) +
            "<b></b>" +
            p.result.grams +
            " g · " +
            duration(p.result.seconds) +
            "</div>" +
            (p.result.needsSupport
              ? '<p class="risk">Unsupported regions detected on this plate.</p>'
              : ""),
        )
        .join("") +
        "<h2>" +
        (advancedPrice
          ? "See Pricing for your project total"
          : $("total").textContent) +
        "</h2>",
    );
  } finally {
    batch = false;
    refresh();
  }
};
$("action").onclick = () => {
  if (!valid && currentPage.parts.children.length > 1)
    return show(
      "Plate too full",
      "Move a model to another plate with ↗ or resize it.",
    );

  if (!valid) return $("resize").click();
  if (live) return slice();
  location.href = "http://127.0.0.1:8791/";
};
$("breakdown").onclick = showMetrics;
const saved = [];
if (live) $("saved").querySelector("em").textContent = "Saved slices";
$("saved").onclick = async () => {
  show(
    live ? "Saved slices" : "Saved quotes",
    remote
      ? "<p>Last request in this tab · available for 24 hours. Offline jobs start when the slicer reconnects.</p>"
      : "<p>Saved in this preview until you reload.</p>",
  );
  const last = live && sessionStorage.getItem("flux-local-job");
  if (last && /^[a-f0-9-]{36}(?:\.\d{13}\.[a-f0-9]{64})?$/.test(last)) {
    const row = document.createElement("p");
    $("body").append(row);
    try {
      const response = await fetch(statusUrl(last));
      const { result, state, online } = response.ok
        ? await response.json()
        : {
            state:
              response.status === 401
                ? "Sign in to view"
                : response.status === 404
                  ? "Expired or unavailable"
                  : "Try again shortly",
          };
      row.textContent =
        "Last job · " +
        (state === "ready" && result
          ? result.printer +
            " · " +
            result.grams +
            " g · " +
            duration(result.seconds) +
            " · " +
            result.layers +
            " layers"
          : online === false
            ? "Offline · queued"
            : state || "expired");
    } catch {
      row.textContent = "Worker offline";
    }
  }
  for (const t of saved) {
    const r = document.createElement("div");
    r.className = "row";
    r.textContent = t;
    $("body").append(r);
  }
};
$("help").onclick = () =>
  show(
    "Quote Studio",
    remote
      ? advancedPrice
        ? "Open a model and slice every plate. Review the results, choose a finish and quantity, then use the checkout buttons next to View results."
        : "Open a model. Add parts with + or start another plate with + Plate. Offline jobs wait up to 24 hours. View your latest request in Saved slices. For checkout, open Classic and upload there."
      : live
        ? "Open replaces the selected part. + adds parts to this plate. + Plate opens files on a new plate. Select a file in Pricing to orient or scale it. Auto supports are on by default. Turning them off runs a Bambu check. Drag below the plate to inspect it. Teal lines show generated supports after slicing. Rates and available colours come from Flux3D Materials. ABS and ASA select X2D."
        : "Drag to orbit. Pinch or scroll to zoom. Use the file name to preview an STL locally in millimetres. No files are uploaded.<br><br>Open the local studio to load current material prices and slice your model.",
  );
for (const btn of document.querySelectorAll("button[title]"))
  btn.setAttribute("aria-label", btn.title);

if (live) {
  const materialsReady = loadCatalog();
  if (remote) startDraft(materialsReady);
  if (!remote) window.addEventListener("focus", loadCatalog);
} else {
  $("mat").replaceChildren(new Option("Open local studio", ""));
  $("rates").hidden = true;
}

if (!remote) $("studioStart").remove();
else $("studioStart").style.display = "none";

function draftFields() {
  return document.querySelectorAll(
    "#supports, #density, #repeats, #finishing, #advanced [data-field]",
  );
}

function draftNotice(message) {
  $("draftInfo").hidden = false;
  $("draftStatus").textContent = message;
  $("clearDraft").hidden = !draft;
}

async function saveDraft() {
  if (!draft || loading || !selectedMaterial()) return;
  const files = [];
  const data = {
    printer,
    layer,
    material: selectedMaterial().id,
    color: $("colour").textContent,
    active: pages.indexOf(currentPage),
    fields: Object.fromEntries(
      [...draftFields()].map((el) => [el.id || el.dataset.field, el.value]),
    ),
    plates: pages.map((p) => ({
      selected: p.parts.children.indexOf(p.selected),
      parts: p.parts.children.map((part) => ({
        asset: part.asset ? files.push(part.asset) - 1 : null,
        scale: part.scale.x,
        rotation: part.quaternion.toArray(),
        placement: part.userData.placement,
      })),
      result: p.result?.sources
        ? { ...p.result, sources: { ...p.result.sources, files: undefined } }
        : null,
    })),
  };
  try {
    if (!files.length && !draft.hasModels) return;
    draft.hasModels = !!files.length;
    await draft.save(files.length ? data : null, files);
    if (files.length) draftNotice("Saved on this browser");
    else $("draftInfo").hidden = true;
  } catch {
    draftNotice("Draft not saved. Check browser storage.");
  }
}

async function restoreDraft(data, files) {
  const restored = [];
  for (const plateData of data.plates) {
    const parts = new T.Group();
    for (const item of plateData.parts) {
      const asset = files[item.asset];
      if (!asset) throw Error("Missing model");
      const part = makePart(
        asset,
        await (asset.preview || asset.file).arrayBuffer(),
      );
      part.quaternion.fromArray(item.rotation);
      part.scale.setScalar(item.scale);
      part.userData.placement = item.placement;
      parts.add(part);
    }
    restored.push({
      parts,
      selected: parts.children[plateData.selected],
      paths: null,
      result: null,
    });
  }
  const mat = catalog.find((m) => m.id === data.material);
  if (mat) $("mat").value = mat.name;
  selectBed(needsEnclosure($("mat").value) ? "X2D" : data.printer);
  for (const el of draftFields()) {
    const value = data.fields[el.id || el.dataset.field];
    if (
      value !== undefined &&
      (!el.options || [...el.options].some((o) => o.value === value))
    )
      el.value = value;
  }
  layer = data.layer;
  choose("levels", layer);
  $("percent").textContent = $("density").value + "%";
  syncSupports();
  scene.remove(currentPage.parts);
  removePart(currentPage, model);
  pages.splice(0, pages.length, ...restored);
  for (const [i, p] of pages.entries()) {
    arrange(p.parts, bed);
    const result = data.plates[i].result;
    if (
      mat &&
      advancedPrice &&
      result?.printer === printer &&
      Date.now() - result.slicedAt < 86400000
    ) {
      result.sources.files = p.parts.children.map((part) => part.sourceFile);
      p.result = result;
    }
  }
  renderColors(data.color);
  switchPage(pages[data.active]);
}

async function startDraft(materialsReady) {
  let storage;
  try {
    const info = await workerReady;
    if (!info) throw Error();
    storage = await openDraft(info.draftOwner || "guest");
    const { data, files } = storage;
    delete storage.data;
    delete storage.files;
    if (
      data &&
      pages.length === 1 &&
      model.userData.demo &&
      !running &&
      !modal.open
    ) {
      $("studioStart").style.display = "grid";
      $("studioStart").style.pointerEvents = "auto";
      await materialsReady;
      await restoreDraft(data, files);
      storage.hasModels = true;
      draft = storage;
      draftNotice("Restored from this browser");
    } else {
      draft = storage;
      saveDraft();
    }
  } catch {
    draft = storage;
    draftNotice(
      storage ? "Could not restore draft" : "Browser draft unavailable",
    );
  } finally {
    $("studioStart").remove();
  }
}

$("clearDraft").onclick = () => {
  if (!draft || running || batch) return;
  show(
    "Clear saved draft?",
    "<p>Remove these models and settings from this browser?</p><button class='primary' id='confirmClear'>Clear draft</button>",
  );
  $("confirmClear").onclick = async () => {
    const storage = draft;
    draft = null;
    try {
      await storage.save(null, []);
      location.replace(location.href);
    } catch {
      draft = storage;
      modal.close();
      draftNotice("Could not clear draft");
    }
  };
};
