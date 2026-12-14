const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "..", "dist", "3d-solar-home.js");
const source = fs.readFileSync(sourcePath, "utf8")
  .replace('new URL("./solar-home.png", import.meta.url).href', '"/solar-home.png"')
  + "\nglobalThis.__Card = ThreeDSolarHomeCard; globalThis.__Editor = ThreeDSolarHomeEditor;";

class FakeStyle {
  constructor() { this.values = {}; }
  setProperty(name, value) { this.values[name] = value; }
  getPropertyValue(name) { return this.values[name] || ""; }
}

class FakeNode {
  constructor(attributes = {}) {
    this.attributes = attributes;
    this.id = attributes.id || "";
    const classes = new Set((attributes.class || "").split(/\s+/).filter(Boolean));
    this.classList = { contains: (name) => classes.has(name) };
    this.dataset = {};
    for (const [name, value] of Object.entries(attributes)) {
      if (name.startsWith("data-")) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
        this.dataset[key] = value;
      }
    }
    this.style = new FakeStyle();
    this.textContent = "";
    this.value = attributes.value || "";
    this.hidden = false;
    this.listeners = {};
    this.animations = [];
  }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  dispatch(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
  querySelector() { return new FakeNode(); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getTotalLength() { return Number(this.attributes["data-length"]) || ({ solar: 145, grid: 530, home: 380, battery: 130 }[this.dataset.anchor] || 120); }
  getPointAtLength(distance) { return { x: distance, y: 0 }; }
  animate(keyframes, options) {
    const animation = {
      keyframes,
      options,
      playbackRate: 1,
      played: false,
      paused: false,
      canceled: false,
      timings: [],
      effect: { updateTiming: (timing) => animation.timings.push(timing) },
      pause() { this.paused = true; },
      play() { this.played = true; this.paused = false; this.canceled = false; },
      cancel() { this.canceled = true; this.played = false; },
    };
    this.animations.push(animation);
    return animation;
  }
}

class FakeForm extends FakeNode {
  constructor() { super(); this.data = {}; this.schema = []; this.hass = null; this.computeLabel = null; }
}

class FakeShadowRoot {
  constructor() { this.nodes = []; this.form = new FakeForm(); }
  set innerHTML(html) {
    this.html = html;
    this.nodes = [...html.matchAll(/<[a-zA-Z][\w-]*\b([^>]*)>/g)].map((match) => {
      const attributes = {};
      for (const item of match[1].matchAll(/([\w-]+)="([^"]*)"/g)) attributes[item[1]] = item[2];
      return new FakeNode(attributes);
    });
  }
  getElementById(id) { return this.nodes.find((node) => node.id === id) || null; }
  querySelectorAll(selector) {
    const matches = [...selector.matchAll(/\[([^=]+)="([^"]+)"\]/g)];
    const attributes = [...selector.matchAll(/\[([^\]=]+)\]/g)];
    if (!matches.length && !attributes.length) return [];
    return this.nodes.filter((node) => matches.every(([, name, value]) => node.attributes[name] === value)
      && attributes.every(([, name]) => Object.hasOwn(node.attributes, name)));
  }
  querySelector(selector) { return selector === "ha-form" ? this.form : this.querySelectorAll(selector)[0] || null; }
}

class FakeHTMLElement {
  constructor() { this.shadowRoot = null; this.listeners = {}; this.events = []; }
  attachShadow() { this.shadowRoot = new FakeShadowRoot(); return this.shadowRoot; }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  dispatchEvent(event) { this.events.push(event); for (const callback of this.listeners[event.type] || []) callback(event); return true; }
}

class FakeCustomEvent {
  constructor(type, init = {}) { this.type = type; Object.assign(this, init); }
}

function loadCard({ reducedMotion = false } = {}) {
  const registry = new Map();
  const window = { customCards: [], matchMedia: () => ({ matches: reducedMotion }) };
  const context = {
    HTMLElement: FakeHTMLElement,
    CustomEvent: FakeCustomEvent,
    customElements: {
      get(name) { return registry.get(name); },
      define(name, value) { registry.set(name, value); },
    },
    window,
    Intl,
    Number,
    Object,
    String,
    Math,
    Boolean,
    RegExp,
    URL,
    globalThis: null,
  };
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: sourcePath });
  return { Card: context.__Card, Editor: context.__Editor, window };
}

function state(state, unit = "W", attributes = {}) {
  return { state: String(state), attributes: { unit_of_measurement: unit, ...attributes } };
}

function makeCard(config, states, options) {
  const { Card } = loadCard(options);
  const card = new Card();
  card.setConfig({ type: "custom:three-d-solar-home", ...config });
  card.hass = { states, locale: { language: "en-US" } };
  return card;
}

function pathFor(card, id) { return card.shadowRoot.querySelectorAll(`[data-flow="${id}"][data-layer="strand-a"]`)[0]; }
function pathLayerFor(card, id, layer) { return card.shadowRoot.querySelectorAll(`[data-flow="${id}"][data-layer="${layer}"]`)[0]; }
function valueFor(card, key) { return card.shadowRoot.querySelectorAll(`[data-value="${key}"]`)[0].textContent; }

test("power readings drive visible traveling energy pulses on fixed cables", () => {
  const config = {
    entities: { solar: "sensor.solar", home: "sensor.home", grid: "sensor.grid", battery_power: "sensor.battery", soc: "sensor.soc", voltage: "sensor.voltage" },
    solar_max_w: 5000, home_max_w: 5500, grid_max_w: 800, deadband_w: 8,
  };
  const card = makeCard(config, {
    "sensor.solar": state(2400),
    "sensor.home": state(636),
    "sensor.grid": state(636),
    "sensor.battery": state(-19),
    "sensor.soc": state(95, "%"),
    "sensor.voltage": state(49.1, "V"),
  });

  for (const id of ["solar", "home", "grid", "battery"]) {
    const path = pathFor(card, id);
    const layers = [pathLayerFor(card, id, "glow-a"), path, pathLayerFor(card, id, "glow-b"), pathLayerFor(card, id, "strand-b")];
    assert.equal(path.dataset.active, "true", `${id} path should be active`);
    assert.ok(Number(path.style.getPropertyValue("--field-strand")) >= 0.34, `${id} field should be visible`);
    assert.ok(Number(path.style.getPropertyValue("--field-glow")) >= 0.12, `${id} should have a soft aura`);
    for (const layer of layers) {
      assert.equal(layer.dataset.active, "true", `${id} ${layer.dataset.layer} field strand should be active`);
      assert.match(layer.attributes.d, /^M/, "field pulses should follow the fixed cable route");
      assert.equal(layer.attributes.d, card.shadowRoot.querySelectorAll(`[data-anchor="${id}"]`)[0].attributes.d,
        "the visible flow must stay precisely attached to the physical route");
      assert.equal(layer.animations.length, 0, "field motion is driven by the watt responsive frame loop");
    }
  }
  assert.equal(pathFor(card, "solar").dataset.reverse, "false");
  assert.equal(pathFor(card, "home").dataset.reverse, "false");
  assert.equal(pathFor(card, "grid").dataset.reverse, "false", "import flows from the grid toward the house");
  assert.equal(pathFor(card, "battery").dataset.reverse, "true", "discharge flows from battery toward the house");
  assert.ok(card._flowStates.get("home").speed > 140, "a typical 358 W household load should show a clearly moving field, not a near-static ripple");
  assert.ok(card._flowStates.get("grid").speed > card._flowStates.get("home").speed, "the configured grid scale should make 636 W move faster than the home flow");
  assert.ok(Number(pathLayerFor(card, "grid", "glow-a").style.getPropertyValue("--field-glow")) > Number(pathLayerFor(card, "home", "glow-a").style.getPropertyValue("--field-glow")));
  assert.match(valueFor(card, "home"), /636 W/);
  assert.match(card.shadowRoot.querySelectorAll('[data-sub="battery"]')[0].textContent, /Discharging/);
});

test("the four energy readouts use segmented circular gauges that follow live sensor values", () => {
  const card = makeCard({
    entities: { solar: "sensor.solar", home: "sensor.home", grid: "sensor.grid", battery_power: "sensor.battery", soc: "sensor.soc" },
    solar_max_w: 5000, home_max_w: 5500, grid_max_w: 800,
  }, {
    "sensor.solar": state(2400), "sensor.home": state(636), "sensor.grid": state(636),
    "sensor.battery": state(-19), "sensor.soc": state(95, "%"),
  });

  for (const key of ["solar", "home", "grid", "battery"]) {
    const segments = card.shadowRoot.querySelectorAll(`[data-gauge="${key}"]`);
    assert.equal(segments.length, 32, `${key} should have a complete segmented ring`);
    assert.ok(segments.filter((segment) => segment.dataset.lit === "true").length > 0, `${key} should light segments for a live value`);
  }
  assert.equal(card.shadowRoot.querySelectorAll('[data-gauge="battery"]').filter((segment) => segment.dataset.lit === "true").length, 30, "battery ring tracks state of charge linearly");
  assert.ok(card.shadowRoot.querySelectorAll('[data-gauge="grid"]').filter((segment) => segment.dataset.lit === "true").length > 20, "grid ring responds to its configured 800 W scale");
  assert.match(card.shadowRoot.html, /class="gauge-icon"/);
  assert.match(card.shadowRoot.html, /class="metric solar-metric"/);
  assert.match(card.shadowRoot.html, /class="metric battery-metric"/);
  assert.match(card.shadowRoot.html, /\.battery-metric \.metric-sub \{ font-size:clamp\(9px,\.78vw,11px\); white-space:nowrap; \}/);
  const quietGrid = makeCard({ entities: { grid: "sensor.grid" }, deadband_w: 8 }, { "sensor.grid": state(5) });
  assert.equal(quietGrid.shadowRoot.querySelectorAll('[data-sub="grid"]')[0].textContent, "Idle",
    "sub-deadband grid readings should not claim active import");
  assert.equal(pathFor(quietGrid, "grid").dataset.active, "false");
  const lowSoc = makeCard({ entities: { soc: "sensor.soc" } }, { "sensor.soc": state(27, "%") });
  assert.equal(lowSoc.shadowRoot.querySelectorAll('[data-gauge="battery"]').filter((segment) => segment.dataset.lit === "true").length, 9,
    "battery ring should not exaggerate the actual state of charge");
});

test("the house and all four gauges are centered in a symmetric card layout", () => {
  const { Card } = loadCard();
  const card = new Card();
  card.setConfig({ type: "custom:three-d-solar-home" });
  const styles = card.shadowRoot.html;
  const position = (name) => {
    const match = styles.match(new RegExp(`\\.${name} \\{[^}]*left:(\\d+)%[^}]*top:(\\d+)%`));
    assert.ok(match, `${name} should define explicit placement`);
    return { left: Number(match[1]), top: Number(match[2]) };
  };
  const solar = position("solar-metric");
  const home = position("home-metric");
  const grid = position("grid-metric");
  const battery = position("battery-metric");
  assert.equal(solar.left + home.left, 100, "top gauges are mirrored around the centerline");
  assert.equal(grid.left + battery.left, 100, "bottom gauges are mirrored around the centerline");
  assert.equal(solar.top, home.top, "top gauge centers share a row");
  assert.equal(grid.top, battery.top, "bottom gauge centers share a row");
  assert.equal(solar.top + grid.top, 100, "top and bottom gauge rows are vertically mirrored");
  assert.equal(home.top + battery.top, 100, "right gauge rows are vertically mirrored");
  const badgeCenterPercent = (groupCenter, groupWidth, badgeWidth) => groupCenter - groupWidth / 2 + badgeWidth / 2;
  const leftBadgeCenter = badgeCenterPercent(solar.left, 32, 32 * .30);
  const rightBadgeCenter = home.left + 32 / 2 - (32 * .30) / 2;
  assert.ok(leftBadgeCenter > 13 && leftBadgeCenter < 22, "left gauge stays comfortably inside the scene");
  assert.equal(Math.round(leftBadgeCenter + rightBadgeCenter), 100, "gauge centers are mirrored, not just their metric groups");
  assert.match(styles, /\.scene \{[^}]*max-width:920px;[^}]*aspect-ratio:16\/10;/);
  assert.match(styles, /\.house-art \{[^}]*left:11%; top:14%; width:78%; height:68%;/);
  assert.match(styles, /\.solar-metric \{[^}]*left:25%; top:18%;/);
  assert.match(styles, /\.home-metric \{[^}]*left:75%; top:18%;/);
  assert.match(styles, /\.grid-metric \{[^}]*left:25%; top:82%;/);
  assert.match(styles, /\.battery-metric \{[^}]*left:75%; top:82%;/);
  assert.match(styles, /\.field-glow \{ stroke-dasharray:270 730; \}/);
  assert.match(styles, /\.field-strand \{ stroke-dasharray:112 888; \}/);
  const anchorPath = (key) => card.shadowRoot.querySelectorAll(`[data-anchor="${key}"]`)[0].attributes.d;
  assert.match(anchorPath("solar"), /^M490 264/);
  assert.match(anchorPath("grid"), /^M318 612/);
  assert.match(anchorPath("home"), /^M556 478/);
  assert.match(anchorPath("battery"), /^M664 502/);
  assert.match(card.shadowRoot.html, /class="wire-bed grid" data-flow="grid" data-anchor="grid"/);
});

test("live sensor changes update wave speed and direction, then stop cleanly at zero", () => {
  const { Card } = loadCard();
  const card = new Card();
  card.setConfig({ type: "custom:three-d-solar-home", entities: { grid: "sensor.grid", battery_power: "sensor.battery" }, grid_max_w: 800, home_max_w: 1000, deadband_w: 8 });
  card.hass = { locale: { language: "en-US" }, states: { "sensor.grid": state(100), "sensor.battery": state(-300) } };
  const gridState = card._flowStates.get("grid");
  const slowGridSpeed = gridState.speed;
  assert.ok(slowGridSpeed > 180, "a 100 W flow at the selected scale should remain visibly animated");
  const batteryState = card._flowStates.get("battery");
  assert.equal(pathFor(card, "battery").dataset.reverse, "true");
  card._animateFlows(0);
  const firstFrame = pathFor(card, "grid").attributes.d;
  const firstDashOffset = pathFor(card, "grid").style.getPropertyValue("--field-offset");
  card._animateFlows(100);
  assert.equal(pathFor(card, "grid").attributes.d, firstFrame, "the cable path should keep a stable shape");
  assert.notEqual(pathFor(card, "grid").style.getPropertyValue("--field-offset"), firstDashOffset,
    "the electric-field highlight should travel along the cable over time");
  assert.match(card.shadowRoot.html, /stroke-dasharray:112 888;/,
    "the moving bright core should be a clear, compact packet instead of a wavy cable");

  card.hass = { locale: { language: "en-US" }, states: { "sensor.grid": state(800), "sensor.battery": state(500) } };
  assert.equal(card._flowStates.get("grid"), gridState, "sensor updates should preserve the current wave phase");
  assert.ok(gridState.speed > slowGridSpeed, "higher measured watts increase the field-wave speed");
  assert.equal(card._flowStates.get("battery"), batteryState);
  assert.equal(pathFor(card, "battery").dataset.reverse, "false", "charging reverses the discharge route");

  card.hass = { locale: { language: "en-US" }, states: { "sensor.grid": state(0), "sensor.battery": state(0) } };
  assert.equal(pathFor(card, "grid").dataset.active, "false");
  assert.equal(pathFor(card, "battery").dataset.active, "false");
  assert.equal(card._flowStates.has("grid"), false);
  assert.equal(card._flowStates.has("battery"), false);
  for (const id of ["grid", "battery"]) {
    for (const layer of ["glow-a", "strand-a", "glow-b", "strand-b"]) {
      assert.equal(pathLayerFor(card, id, layer).dataset.active, "false");
    }
  }
});

test("grid export reverses the route and reports export", () => {
  const card = makeCard({ entities: { grid: "sensor.grid" }, grid_polarity: "positive_import" }, { "sensor.grid": state(-500) });
  assert.equal(pathFor(card, "grid").dataset.reverse, "true");
  assert.match(card.shadowRoot.querySelectorAll('[data-label="grid"]')[0].textContent, /Grid export/);
  assert.match(card.shadowRoot.querySelectorAll('[data-sub="grid"]')[0].textContent, /Exporting/);
  assert.match(valueFor(card, "grid"), /500 W/);
});

test("battery polarity, deadband, and separate flow sensors are respected", () => {
  const charging = makeCard({ entities: { battery_power: "sensor.battery" }, deadband_w: 8 }, { "sensor.battery": state(150) });
  assert.equal(pathFor(charging, "battery").dataset.reverse, "false");
  assert.match(cardText(charging, '[data-sub="battery"]'), /Charging/);

  const reversed = makeCard({ entities: { battery_power: "sensor.battery" }, battery_polarity: "positive_discharging" }, { "sensor.battery": state(150) });
  assert.equal(pathFor(reversed, "battery").dataset.reverse, "true");
  assert.match(cardText(reversed, '[data-sub="battery"]'), /Discharging/);

  const idle = makeCard({ entities: { battery_power: "sensor.battery" }, deadband_w: 8 }, { "sensor.battery": state(8) });
  assert.equal(pathFor(idle, "battery").dataset.active, "false", "the deadband boundary is idle");
  assert.equal(pathFor(idle, "battery").animations.length, 0, "idle readings do not start an animation");
  assert.match(cardText(idle, '[data-sub="battery"]'), /Idle/);

  const split = makeCard({ entities: { battery_charge: "sensor.charge", battery_discharge: "sensor.discharge" } }, {
    "sensor.charge": state(80), "sensor.discharge": state(0),
  });
  assert.equal(pathFor(split, "battery").dataset.reverse, "false");
  assert.match(cardText(split, '[data-sub="battery"]'), /Charging/);
});

test("kW readings convert to W and unavailable sensors stop their flow", () => {
  const card = makeCard({ entities: { solar: "sensor.solar", home: "sensor.home" } }, {
    "sensor.solar": state(2.1, "kW"),
    "sensor.home": state("unavailable"),
  });
  assert.match(valueFor(card, "solar"), /2,100 W/);
  assert.equal(pathFor(card, "solar").dataset.active, "true");
  assert.equal(valueFor(card, "home"), "—");
  assert.equal(pathFor(card, "home").dataset.active, "false");
});

test("reduced-motion preference keeps a static field and creates no frame loop", () => {
  const card = makeCard({ entities: { grid: "sensor.grid" } }, { "sensor.grid": state(400) }, { reducedMotion: true });
  const path = pathFor(card, "grid");
  const glow = pathLayerFor(card, "grid", "glow-a");
  const strand = pathLayerFor(card, "grid", "strand-a");
  assert.equal(path.dataset.active, "true");
  assert.equal(card._flowStates.size, 0);
  assert.equal(glow.attributes.d, card.shadowRoot.querySelectorAll('[data-anchor="grid"]')[0].attributes.d);
  assert.equal(strand.attributes.d, glow.attributes.d, "reduced motion should preserve a fixed, smooth cable");
  assert.equal(strand.animations.length, 0);
});

test("editor labels fields and emits a complete, serializable sensor mapping", () => {
  const { Editor } = loadCard();
  const editor = new Editor();
  editor.setConfig({ type: "custom:three-d-solar-home", entities: { solar: "sensor.old" } });
  assert.equal(typeof editor._form.computeLabel, "function");
  assert.equal(editor._form.computeLabel(editor._form.schema[0]), "Solar production sensor");
  editor._form.dispatch("value-changed", { detail: { value: {
    solar: "sensor.pv_new", home: "sensor.home_new", grid: "sensor.grid_new", grid_export: "",
    battery_power: "sensor.battery_new", battery_charge: "", battery_discharge: "",
    soc: "sensor.soc_new", voltage: "sensor.voltage_new", battery_flow: "sensor.flow_new", weather: "",
    grid_polarity: "positive_export", battery_polarity: "positive_discharging", deadband_w: 8,
    solar_max_w: 7000, home_max_w: 6000, grid_max_w: 900,
  } } });
  const event = editor.events.find((item) => item.type === "config-changed");
  assert.ok(event, "editor must emit config-changed so Home Assistant can save the mapping");
  assert.deepEqual(JSON.parse(JSON.stringify(event.detail.config.entities)), {
    solar: "sensor.pv_new", home: "sensor.home_new", grid: "sensor.grid_new",
    battery_power: "sensor.battery_new", soc: "sensor.soc_new", voltage: "sensor.voltage_new", battery_flow: "sensor.flow_new",
  });
  assert.equal(event.detail.config.grid_polarity, "positive_export");
  assert.equal(event.detail.config.home_max_w, 6000);
});

test("scale settings accept a complete multi-digit entry without a number stepper", () => {
  const { Editor } = loadCard();
  const editor = new Editor();
  editor.setConfig({ type: "custom:three-d-solar-home", solar_max_w: 2100 });
  const schema = editor._form.schema;
  assert.equal(schema.some((field) => field.selector?.number), false, "power scales are plain text inputs, not stepper selectors");
  const input = editor.shadowRoot.querySelectorAll('[data-scale="solar_max_w"]')[0];
  assert.equal(input.attributes.type, "text");
  input.value = "5500";
  input.dispatch("change", {});
  const event = editor.events.find((item) => item.type === "config-changed");
  assert.equal(event.detail.config.solar_max_w, 5500, "the whole typed value is saved in one change");
});

test("card stub only preselects Epever entities", () => {
  const { Card } = loadCard();
  const config = Card.getStubConfig({ entities: {
    "sensor.epever_pv_power": { platform: "epever_solar", original_name: "PV Power", entity_id: "sensor.epever_pv_power" },
    "sensor.other_load_power": { platform: "other", original_name: "Load Power", entity_id: "sensor.other_load_power" },
  } });
  assert.equal(config.entities.solar, "sensor.epever_pv_power");
  assert.equal(config.entities.home, undefined);
});

function cardText(card, selector) { return card.shadowRoot.querySelectorAll(selector)[0].textContent; }
