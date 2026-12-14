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
    this.dataset = {};
    for (const [name, value] of Object.entries(attributes)) {
      if (name.startsWith("data-")) {
        const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
        this.dataset[key] = value;
      }
    }
    this.style = new FakeStyle();
    this.textContent = "";
    this.hidden = false;
    this.listeners = {};
    this.animations = [];
  }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  dispatch(name, event) { for (const callback of this.listeners[name] || []) callback(event); }
  querySelector() { return new FakeNode(); }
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
    const match = selector.match(/^\[([^=]+)="([^"]+)"\]$/);
    if (!match) return [];
    return this.nodes.filter((node) => node.attributes[match[1]] === match[2]);
  }
  querySelector(selector) { return selector === "ha-form" ? this.form : null; }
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

function pathFor(card, id) { return card.shadowRoot.getElementById(`flow-${id}`); }
function valueFor(card, key) { return card.shadowRoot.querySelectorAll(`[data-value="${key}"]`)[0].textContent; }

test("power readings drive visible, speed-scaled flow in the correct direction", () => {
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
    assert.equal(path.dataset.active, "true", `${id} path should be active`);
    assert.ok(Number(path.style.getPropertyValue("--flow-opacity")) >= 0.6, `${id} path should be visible`);
    assert.equal(path.animations.length, 1, `${id} should have one continuous animation`);
    assert.equal(path.animations[0].played, true, `${id} animation should be running`);
    assert.equal(path.animations[0].options.iterations, Infinity);
    assert.deepEqual(Array.from(path.animations[0].keyframes, (frame) => frame.strokeDashoffset), ["0", "-100"]);
    assert.equal(path.style.strokeDasharray, "42 58", "the active wave should read as a broad line segment, not particle dots");
  }
  assert.equal(pathFor(card, "solar").dataset.reverse, "false");
  assert.equal(pathFor(card, "home").dataset.reverse, "false");
  assert.equal(pathFor(card, "grid").dataset.reverse, "false", "import flows from the grid toward the house");
  assert.equal(pathFor(card, "battery").dataset.reverse, "true", "discharge flows from battery toward the house");
  assert.ok(pathFor(card, "grid").animations[0].playbackRate > pathFor(card, "home").animations[0].playbackRate, "the configured 800 W grid scale makes 636 W move faster than 636 W against a 5500 W home scale");
  assert.match(valueFor(card, "home"), /636 W/);
  assert.match(card.shadowRoot.querySelectorAll('[data-sub="battery"]')[0].textContent, /Discharging/);
});

test("live sensor changes update speed and direction, then stop cleanly at zero", () => {
  const { Card } = loadCard();
  const card = new Card();
  card.setConfig({ type: "custom:three-d-solar-home", entities: { grid: "sensor.grid", battery_power: "sensor.battery" }, grid_max_w: 800, home_max_w: 1000, deadband_w: 8 });
  card.hass = { locale: { language: "en-US" }, states: { "sensor.grid": state(100), "sensor.battery": state(-300) } };
  const gridAnimation = pathFor(card, "grid").animations[0];
  const slowGridSpeed = gridAnimation.playbackRate;
  const batteryAnimation = pathFor(card, "battery").animations[0];
  assert.equal(pathFor(card, "battery").dataset.reverse, "true");

  card.hass = { locale: { language: "en-US" }, states: { "sensor.grid": state(800), "sensor.battery": state(500) } };
  assert.equal(pathFor(card, "grid").animations[0], gridAnimation, "updates should reuse the existing running animation");
  assert.ok(gridAnimation.playbackRate > slowGridSpeed, "higher measured watts increase flow speed");
  assert.equal(gridAnimation.timings.at(-1).direction, "normal");
  assert.equal(pathFor(card, "battery").animations[0], batteryAnimation);
  assert.equal(pathFor(card, "battery").dataset.reverse, "false", "charging reverses the discharge route");

  card.hass = { locale: { language: "en-US" }, states: { "sensor.grid": state(0), "sensor.battery": state(0) } };
  assert.equal(pathFor(card, "grid").dataset.active, "false");
  assert.equal(pathFor(card, "battery").dataset.active, "false");
  assert.equal(gridAnimation.canceled, true);
  assert.equal(batteryAnimation.canceled, true);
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

test("reduced-motion preference keeps a steady active cable and creates no motion", () => {
  const card = makeCard({ entities: { grid: "sensor.grid" } }, { "sensor.grid": state(400) }, { reducedMotion: true });
  const path = pathFor(card, "grid");
  assert.equal(path.dataset.active, "true");
  assert.equal(path.animations.length, 0);
  assert.equal(path.style.strokeDasharray, "none");
  assert.equal(path.style.animation, "none");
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
