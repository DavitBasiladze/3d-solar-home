/*
 * 3D Solar Home — independent Home Assistant Lovelace card.
 * The card is frontend-only and does not change or depend on Epever Solar.
 */

const SOLAR_HOME_VERSION = "0.2.3";
const SOLAR_HOME_DEFAULTS = {
  entities: {},
  grid_polarity: "positive_import",
  battery_polarity: "positive_charging",
  deadband_w: 8,
  solar_max_w: 7000,
  home_max_w: 7000,
  grid_max_w: 10000,
};

class ThreeDSolarHomeCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("three-d-solar-home-editor");
  }

  static getStubConfig(hass) {
    const registry = hass?.entities || {};
    const candidates = Object.entries(registry).map(([entityId, item]) => ({
      entityId: item.entity_id || entityId,
      platform: String(item.platform || "").toLowerCase(),
      key: `${item.translation_key || ""} ${item.original_name || ""} ${item.entity_id || entityId}`.toLowerCase(),
    }));
    const epever = candidates.filter((item) => item.platform === "epever_solar");
    const sources = epever;
    const find = (pattern) => sources.find((item) => pattern.test(item.key))?.entityId;
    const entities = {
      solar: find(/pv[_ ]?power/),
      home: find(/load[_ ]?power/),
      grid: find(/grid[_ ]?power/),
      battery_power: find(/battery[_ ]?power/),
      battery_flow: find(/battery[_ ]?flow/),
      soc: find(/battery.*(?:state[_ ]?of[_ ]?charge|soc)|state[_ ]?of[_ ]?charge/),
      voltage: find(/battery[_ ]?voltage/),
    };
    return {
      type: "custom:three-d-solar-home",
      entities: Object.fromEntries(Object.entries(entities).filter(([, value]) => Boolean(value))),
    };
  }

  setConfig(config) {
    if (!config || typeof config !== "object") throw new Error("3D Solar Home needs a card configuration.");
    this._config = {
      ...SOLAR_HOME_DEFAULTS,
      ...config,
      entities: { ...SOLAR_HOME_DEFAULTS.entities, ...(config.entities || {}) },
    };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._render();
    if (this._hass) this._update();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._config && this.shadowRoot) this._update();
  }

  connectedCallback() {
    this._scheduleFlowFrame();
  }

  disconnectedCallback() {
    if (this._flowFrame !== null && this._flowFrame !== undefined) window.cancelAnimationFrame?.(this._flowFrame);
    this._flowFrame = null;
    this._flowLastTime = null;
  }

  getCardSize() {
    return 6;
  }

  _render() {
    const asset = this._config.image || new URL("./solar-home.png", import.meta.url).href;
    if (this._flowFrame !== null && this._flowFrame !== undefined) window.cancelAnimationFrame?.(this._flowFrame);
    this._flowStates = new Map();
    this._flowFrame = null;
    this._flowLastTime = null;
    const routes = {
      solar: "M500 312 V374 Q500 401 509 421 V457",
      grid: "M0 580 H430 Q450 580 450 560 V480 Q450 460 470 460",
      home: "M553 468 Q564 468 564 450 V444 H712 Q740 444 740 416 V398",
      battery: "M548 549 Q590 549 610 572 H640",
    };
    const fieldPaths = Object.entries(routes).map(([id, route]) => `
      <path class="wire-bed" data-anchor="${id}" d="${route}" />
      <path class="field-line field-glow ${id}" data-flow="${id}" data-layer="glow-a" data-strand="a" d="${route}" />
      <path class="field-line field-strand ${id}" data-flow="${id}" data-layer="strand-a" data-strand="a" d="${route}" />
      <path class="field-line field-glow ${id}" data-flow="${id}" data-layer="glow-b" data-strand="b" d="${route}" />
      <path class="field-line field-strand ${id}" data-flow="${id}" data-layer="strand-b" data-strand="b" d="${route}" />`).join("");
    const scene = (mobile = false) => `
      <div class="scene ${mobile ? "scene-mobile" : "scene-desktop"}">
        <img class="house-art" src="${asset}" alt="3D solar home with rooftop panels and battery storage" loading="eager">
        <svg class="wiring" viewBox="0 0 1200 800" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="wire-solar" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffbd43"/><stop offset="1" stop-color="#ff8d27"/></linearGradient>
            <linearGradient id="wire-grid" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#89e3ff"/><stop offset=".5" stop-color="#29aaff"/><stop offset="1" stop-color="#658cff"/></linearGradient>
            <linearGradient id="wire-battery" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#b8ff83"/><stop offset=".5" stop-color="#51ef84"/><stop offset="1" stop-color="#00bc85"/></linearGradient>
            <linearGradient id="wire-home" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#a9fff2"/><stop offset=".5" stop-color="#50e8dc"/><stop offset="1" stop-color="#73caff"/></linearGradient>
          </defs>

          <!-- Continuous field strands ripple along each measured energy route. -->
          ${fieldPaths}
        </svg>

        <div class="weather" id="weather-desktop" hidden>
          <span class="weather-icon" aria-hidden="true">☁</span>
          <span class="weather-temp">—°</span>
          <span class="weather-condition"></span>
        </div>

        <button class="metric solar-metric" data-more-info="solar" type="button" aria-label="Solar production history">
          ${this._metricReadout("solar")}
        </button>
        <button class="metric home-metric" data-more-info="home" type="button" aria-label="Home consumption history">
          ${this._metricReadout("home")}
        </button>
        <button class="metric grid-metric" data-more-info="grid" type="button" aria-label="Grid power history">
          ${this._metricReadout("grid")}
        </button>
        <button class="metric battery-metric" data-more-info="battery_power" type="button" aria-label="Battery power history">
          ${this._metricReadout("battery")}
        </button>
      </div>`;

    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; color:#f0f6ff; font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
        ha-card { overflow:hidden; padding:0; border:0; box-shadow:none; background:transparent; }
        .scene { position:relative; width:100%; max-width:1040px; margin-inline:auto; aspect-ratio:3/2; overflow:hidden; border:1px solid rgba(111,151,190,.22); border-radius:24px; background:radial-gradient(ellipse at 50% 60%,#172a3d 0,#0c1929 55%,#07111f 100%); isolation:isolate; }
        .house-art { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; mix-blend-mode:screen; opacity:.98; pointer-events:none; }
        .wiring { position:absolute; inset:0; width:100%; height:100%; overflow:visible; pointer-events:none; }
        .wire-bed { fill:none; stroke:#d9e8f9; stroke-opacity:.24; stroke-width:3.2; stroke-linecap:round; stroke-linejoin:round; vector-effect:non-scaling-stroke; }
        .field-line { fill:none; stroke-linecap:round; stroke-linejoin:round; vector-effect:non-scaling-stroke; opacity:0; pointer-events:none; }
        .field-line.solar { stroke:url(#wire-solar); }
        .field-line.grid { stroke:url(#wire-grid); }
        .field-line.battery { stroke:url(#wire-battery); }
        .field-line.home { stroke:url(#wire-home); }
        .field-glow { stroke-width:7px; filter:blur(2.8px); opacity:var(--field-glow,0); }
        .field-strand { stroke-width:1.8px; filter:drop-shadow(0 0 3px currentColor); opacity:var(--field-strand,0); }
        .field-line[data-active="true"] { opacity:var(--field-strand,0); }
        .field-line.field-glow[data-active="true"] { opacity:var(--field-glow,0); }
        
        
        
        .weather { position:absolute; z-index:3; left:2.6%; top:3%; display:flex; align-items:center; gap:8px; min-height:32px; padding:4px 10px; border-radius:18px; color:#f1f5fb; background:rgba(9,19,32,.64); backdrop-filter:blur(10px); font-size:clamp(12px,1.35vw,18px); font-weight:650; }
        .weather[hidden] { display:none; }
        .weather-icon { color:#d6e8fa; font-size:1.15em; }
        .weather-condition { color:#a9bbcf; font-size:.72em; font-weight:500; }
        .metric { --metric:#ffd166; position:absolute; z-index:4; width:clamp(116px,18%,188px); min-height:64px; padding:9px 12px 8px 14px; border:1px solid rgba(151,177,200,.2); border-radius:14px; color:inherit; background:linear-gradient(145deg,rgba(10,23,38,.88),rgba(8,18,31,.8)); box-shadow:0 8px 22px rgba(1,8,17,.2),inset 0 1px 0 rgba(255,255,255,.035); backdrop-filter:blur(12px); cursor:pointer; text-align:left; transform:translate(-50%,-50%); transition:background-color .2s ease,border-color .2s ease,transform .2s ease; }
        .metric::before { content:""; position:absolute; left:0; top:14px; bottom:14px; width:3px; border-radius:0 3px 3px 0; background:var(--metric); opacity:.8; }
        .metric:hover { border-color:color-mix(in srgb,var(--metric) 45%,rgba(151,177,200,.2)); background:linear-gradient(145deg,rgba(14,30,48,.94),rgba(9,20,34,.9)); transform:translate(-50%,-52%); }
        .metric:focus-visible { outline:2px solid #d5e7ff; outline-offset:3px; }
        .solar-metric { --metric:#ffb12e; left:12%; top:16%; }
        .home-metric { --metric:#45ded5; left:88%; top:16%; }
        .grid-metric { --metric:#3aaeff; left:12%; top:84%; }
        .battery-metric { --metric:#56e765; left:88%; top:84%; }
        .metric-center { position:relative; display:flex; width:100%; min-height:44px; flex-direction:column; justify-content:center; align-items:flex-start; gap:3px; }
        .metric-value { max-width:100%; color:#f4f8ff; font-size:clamp(17px,1.8vw,22px); font-weight:720; line-height:1.05; letter-spacing:-.04em; white-space:nowrap; }
        .metric-label { color:#a8b9cb; font-size:8px; font-weight:700; letter-spacing:.15em; text-transform:uppercase; }
        .metric-sub { max-width:100%; color:var(--metric); font-size:clamp(9px,.82vw,10px); font-weight:600; line-height:1.25; white-space:normal; overflow-wrap:anywhere; text-align:left; }
        .mobile-metrics { display:none; }
        .metric-tile { --metric:#ffd166; position:relative; min-width:0; padding:12px 13px 11px; text-align:left; border:1px solid color-mix(in srgb,var(--metric) 35%,#24394d); border-radius:15px; color:#edf5ff; background:linear-gradient(145deg,rgba(20,39,57,.98),rgba(9,22,37,.98)); cursor:pointer; }
        .metric-tile:focus-visible { outline:2px solid #d5e7ff; outline-offset:2px; }
        .metric-tile .tile-label { display:block; color:#9eb1c4; font-size:10px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; }
        .metric-tile .tile-value { display:block; margin-top:5px; font-size:clamp(18px,5vw,25px); font-weight:740; letter-spacing:-.04em; }
        .metric-tile .tile-sub { display:block; min-height:13px; margin-top:3px; color:var(--metric); font-size:11px; font-weight:600; }
        .mobile-metrics { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin-top:8px; }
        .tile-solar { --metric:#ffb12e; } .tile-home { --metric:#45ded5; } .tile-grid { --metric:#3aaeff; } .tile-battery { --metric:#56e765; }
        .editor { display:block; padding:4px 0; }
        .editor-note { margin:12px 0 4px; color:var(--secondary-text-color,#9aaabd); font-size:13px; line-height:1.5; }
        @media (max-width:560px) {
          .scene { aspect-ratio:3/2; border-radius:18px; }
          .weather { left:3%; top:4%; min-height:26px; padding:3px 8px; gap:6px; font-size:12px; }
          
          
          
          
          
          
          
          
          .metric { display:none; }
          .wire-bed { stroke-width:2.8; }
          .mobile-metrics { display:grid; }
        }
        @media (prefers-reduced-motion: reduce) {
          .field-line.field-glow[data-active="true"] { opacity:.16; }
          .field-line.field-strand[data-active="true"] { opacity:.42; }
          .metric { transition:none; }
        }
      </style>
      <ha-card>
        ${scene()}
        <div class="mobile-metrics" aria-label="Energy overview">
          <button class="metric-tile tile-solar" data-more-info="solar" type="button"><span class="tile-label">Solar</span><span class="tile-value" data-value="solar">—</span><span class="tile-sub" data-sub="solar">Production</span></button>
          <button class="metric-tile tile-home" data-more-info="home" type="button"><span class="tile-label">Home</span><span class="tile-value" data-value="home">—</span><span class="tile-sub" data-sub="home">Consumption</span></button>
          <button class="metric-tile tile-grid" data-more-info="grid" type="button"><span class="tile-label" data-label="grid">Grid</span><span class="tile-value" data-value="grid">—</span><span class="tile-sub" data-sub="grid">Power</span></button>
          <button class="metric-tile tile-battery" data-more-info="battery_power" type="button"><span class="tile-label">Battery</span><span class="tile-value" data-value="battery">—</span><span class="tile-sub" data-sub="battery">—</span></button>
        </div>
      </ha-card>`;

    this.shadowRoot.querySelectorAll("[data-more-info]").forEach((button) => {
      button.addEventListener("click", () => {
        const key = button.dataset.moreInfo;
        const entityId = this._config.entities[key] || (key === "battery_power" ? this._config.entities.soc : "");
        if (entityId) this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId }, bubbles: true, composed: true }));
      });
    });
  }

  _metricReadout(key) {
    const title = { solar: "Solar", home: "Home", grid: "Grid", battery: "Battery" }[key];
    const suffix = key === "battery" ? '<span class="metric-sub" data-sub="battery">—</span>' : `<span class="metric-sub" data-sub="${key}">${key === "solar" ? "Production" : key === "home" ? "Consumption" : "Power"}</span>`;
    return `<span class="metric-center"><span class="metric-value" data-value="${key}">—</span><span class="metric-label" data-label="${key}">${title}</span>${suffix}</span>`;
  }

  _entity(key) {
    const entityId = this._config.entities?.[key];
    return entityId ? this._hass?.states?.[entityId] || null : null;
  }

  _number(key) {
    const entity = this._entity(key);
    if (!entity || ["unknown", "unavailable", "none", ""].includes(String(entity.state).toLowerCase())) return null;
    const value = Number.parseFloat(entity.state);
    if (!Number.isFinite(value)) return null;
    const rawUnit = String(entity.attributes?.unit_of_measurement || "");
    const unit = rawUnit.toLowerCase();
    const powerKey = ["solar", "home", "grid", "grid_export", "battery_power", "battery_charge", "battery_discharge"].includes(key);
    if (powerKey && (unit === "kw" || unit === "kilowatt" || unit === "kilowatts")) return value * 1000;
    if (powerKey && (rawUnit === "MW" || unit === "megawatt" || unit === "megawatts")) return value * 1000000;
    if (powerKey && (rawUnit === "mW" || unit === "milliwatt" || unit === "milliwatts")) return value / 1000;
    if (key === "voltage" && (unit === "mv" || unit === "millivolt" || unit === "millivolts")) return value / 1000;
    return value;
  }

  _format(value, digits = 0) {
    if (value === null || !Number.isFinite(value)) return "—";
    const language = this._hass?.locale?.language || "en-US";
    return new Intl.NumberFormat(language, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
  }

  _power(value) {
    if (value === null) return "—";
    const absolute = Math.abs(value);
    if (absolute >= 10000) return `${this._format(value / 1000, 1)} kW`;
    return `${this._format(value)} W`;
  }

  _setText(selector, value) {
    this.shadowRoot.querySelectorAll(selector).forEach((node) => { node.textContent = value; });
  }

  _flow(id, watts, scale, reverse = false) {
    const paths = [...this.shadowRoot.querySelectorAll(`[data-flow="${id}"]`)];
    if (!paths.length) return;
    const threshold = Math.max(0, Number(this._config.deadband_w) || 0);
    const magnitude = Math.abs(watts || 0);
    const active = watts !== null && magnitude > threshold;
    const reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (!active) {
      paths.forEach((path) => {
        path.dataset.active = "false";
        path.dataset.reverse = String(reverse);
        path.style.setProperty("--field-glow", "0");
        path.style.setProperty("--field-strand", "0");
      });
      this._flowStates?.delete(id);
      return;
    }
    const level = Math.min(1, magnitude / Math.max(1, scale));
    const state = this._flowStates.get(id) || {
      anchor: this.shadowRoot.querySelector(`[data-anchor="${id}"]`),
      paths,
      offset: 0,
    };
    state.paths = paths;
    state.level = level;
    state.speed = 12 + Math.pow(level, .68) * 85;
    state.direction = reverse ? -1 : 1;
    state.reducedMotion = reducedMotion;
    for (const path of paths) {
      path.dataset.active = "true";
      path.dataset.reverse = String(reverse);
      path.style.setProperty("--field-glow", `${(.12 + level * .48).toFixed(2)}`);
      path.style.setProperty("--field-strand", `${(.34 + level * .58).toFixed(2)}`);
    }
    if (reducedMotion) {
      state.offset = 0;
      this._drawField(state);
      this._flowStates.delete(id);
      return;
    }
    this._flowStates.set(id, state);
    this._drawField(state);
    this._scheduleFlowFrame();
  }

  _drawField(state) {
    const anchor = state.anchor;
    if (!anchor?.getTotalLength || !anchor?.getPointAtLength) return;
    const length = anchor.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return;
    const count = Math.max(24, Math.ceil(length / 4));
    const samples = [];
    for (let index = 0; index <= count; index += 1) {
      const distance = length * index / count;
      const point = anchor.getPointAtLength(distance);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
      samples.push({ distance, x: point.x, y: point.y });
    }
    const wavelength = 72;
    const strandOffsets = { a: 0, b: Math.PI * .82 };
    for (const strand of ["a", "b"]) {
      const amplitude = (1.1 + state.level * 2.6) * (strand === "b" ? .78 : 1);
      const phase = state.offset * Math.PI * 2 / wavelength - strandOffsets[strand];
      const coordinates = samples.map((point, index) => {
        const previous = samples[Math.max(0, index - 1)];
        const next = samples[Math.min(count, index + 1)];
        const tangentX = next.x - previous.x;
        const tangentY = next.y - previous.y;
        const magnitude = Math.hypot(tangentX, tangentY) || 1;
        const normalX = -tangentY / magnitude;
        const normalY = tangentX / magnitude;
        const envelope = Math.max(0, Math.min(1, point.distance / 14, (length - point.distance) / 14));
        const displacement = amplitude * Math.sin(point.distance * Math.PI * 2 / wavelength - phase) * envelope;
        return `${(point.x + normalX * displacement).toFixed(1)},${(point.y + normalY * displacement).toFixed(1)}`;
      });
      const d = `M${coordinates.join(" L")}`;
      state.paths.filter((path) => path.dataset.strand === strand).forEach((path) => path.setAttribute("d", d));
    }
  }

  _scheduleFlowFrame() {
    if (this._flowFrame !== null || !this._flowStates?.size || typeof window.requestAnimationFrame !== "function") return;
    this._flowFrame = window.requestAnimationFrame((timestamp) => {
      this._flowFrame = null;
      this._animateFlows(timestamp);
    });
  }

  _animateFlows(timestamp) {
    if (!this._flowStates?.size) {
      this._flowLastTime = null;
      return;
    }
    const now = Number.isFinite(timestamp) ? timestamp : Date.now();
    const elapsed = this._flowLastTime === null ? 0 : Math.max(0, Math.min(.08, (now - this._flowLastTime) / 1000));
    this._flowLastTime = now;
    for (const state of this._flowStates.values()) {
      state.offset += state.direction * state.speed * elapsed;
      this._drawField(state);
    }
    this._scheduleFlowFrame();
  }

  _update() {
    const solar = this._number("solar");
    const home = this._number("home");
    const gridRaw = this._number("grid");
    const gridExportSeparate = this._number("grid_export");
    const batteryRaw = this._number("battery_power");
    const batteryChargeSeparate = this._number("battery_charge");
    const batteryDischargeSeparate = this._number("battery_discharge");
    const soc = this._number("soc");
    const voltage = this._number("voltage");

    const gridSplit = Boolean(this._config.entities?.grid_export && gridExportSeparate !== null);
    const gridImport = gridSplit
      ? Math.max(0, gridRaw || 0)
      : this._config.grid_polarity === "positive_export" ? Math.max(0, -(gridRaw || 0)) : Math.max(0, gridRaw || 0);
    const gridExport = gridSplit
      ? Math.max(0, gridExportSeparate || 0)
      : this._config.grid_polarity === "positive_export" ? Math.max(0, gridRaw || 0) : Math.max(0, -(gridRaw || 0));

    const batterySplit = Boolean((this._config.entities?.battery_charge && batteryChargeSeparate !== null) || (this._config.entities?.battery_discharge && batteryDischargeSeparate !== null));
    let batteryCharge;
    let batteryDischarge;
    if (batterySplit) {
      batteryCharge = Math.max(0, batteryChargeSeparate || 0);
      batteryDischarge = Math.max(0, batteryDischargeSeparate || 0);
    } else {
      const chargePositive = this._config.battery_polarity !== "positive_discharging";
      batteryCharge = Math.max(0, chargePositive ? (batteryRaw || 0) : -(batteryRaw || 0));
      batteryDischarge = Math.max(0, chargePositive ? -(batteryRaw || 0) : (batteryRaw || 0));
    }
    const batteryWatts = Math.max(batteryCharge, batteryDischarge);
    const hasBatteryWatts = batteryRaw !== null || batteryChargeSeparate !== null || batteryDischargeSeparate !== null;
    const deadband = Math.max(0, Number(this._config.deadband_w) || 0);
    const rawFlow = String(this._entity("battery_flow")?.state || "").toLowerCase();
    const rawFlowIsKnown = /discharg|charg|idle|standby|float|absorb|boost|maintain/.test(rawFlow)
      && !/unknown|unavailable|not[_ ]?charging/.test(rawFlow);
    const batteryFlow = hasBatteryWatts
      ? batteryWatts <= deadband ? "Idle" : batteryCharge >= batteryDischarge ? "Charging" : "Discharging"
      : rawFlowIsKnown
        ? rawFlow.includes("discharg") ? "Discharging" : rawFlow.includes("charg") ? "Charging" : "Idle"
        : null;
    const gridAvailable = gridRaw !== null || gridExportSeparate !== null;
    const gridReverse = gridExport > gridImport;
    const batteryReverse = batteryDischarge > batteryCharge;

    const solarMax = Number(this._config.solar_max_w) || SOLAR_HOME_DEFAULTS.solar_max_w;
    const homeMax = Number(this._config.home_max_w) || SOLAR_HOME_DEFAULTS.home_max_w;
    const gridMax = Number(this._config.grid_max_w) || SOLAR_HOME_DEFAULTS.grid_max_w;

    this._setText('[data-value="solar"]', this._power(solar));
    this._setText('[data-value="home"]', this._power(home));
    this._setText('[data-value="grid"]', gridAvailable ? this._power(gridImport || gridExport) : "—");
    this._setText('[data-value="battery"]', this._power(hasBatteryWatts ? batteryWatts : null));
    this._setText('[data-sub="solar"]', solar === null ? "No sensor selected" : "Production");
    this._setText('[data-sub="home"]', home === null ? "No sensor selected" : "Consumption");
    this._setText('[data-sub="grid"]', gridExport > 0 ? "Exporting" : gridImport > 0 ? "Importing" : "Power");
    this._setText('[data-label="grid"]', gridExport > 0 ? "Grid export" : "Grid import");

    const batteryDetails = batteryFlow ? [batteryFlow] : [];
    if (soc !== null) batteryDetails.push(`${this._format(soc)}%`);
    if (voltage !== null) batteryDetails.push(`${this._format(voltage, 1)} V`);
    const batterySub = hasBatteryWatts || soc !== null || voltage !== null || rawFlowIsKnown
      ? batteryDetails.join(" · ") || "Status unavailable"
      : "No sensor selected";
    this._setText('[data-sub="battery"]', batterySub);
    if (soc !== null && !hasBatteryWatts) this._setText('[data-value="battery"]', `${this._format(soc)}%`);
    else if (!hasBatteryWatts && voltage !== null) this._setText('[data-value="battery"]', `${this._format(voltage, 1)} V`);

    this._flow("solar", solar === null ? null : Math.max(0, solar), solarMax);
    this._flow("home", home, homeMax);
    this._flow("grid", gridAvailable ? Math.max(gridImport, gridExport) : null, gridMax, gridReverse);
    this._flow("battery", batteryWatts, homeMax, batteryReverse);
    this._updateWeather();
  }

  _updateWeather() {
    const entityId = this._config.entities?.weather;
    const weather = entityId ? this._hass?.states?.[entityId] : null;
    const node = this.shadowRoot.getElementById("weather-desktop");
    if (!node) return;
    node.hidden = !weather;
    if (!weather) return;
    const weatherState = String(weather.state || "");
    const stateTemperature = Number(weatherState);
    const attributeTemperature = weather.attributes?.temperature == null ? Number.NaN : Number(weather.attributes.temperature);
    const temperature = Number.isFinite(attributeTemperature) ? attributeTemperature : stateTemperature;
    const unit = weather.attributes?.temperature_unit || weather.attributes?.unit_of_measurement || this._hass?.config?.unit_system?.temperature || "°";
    const glyphs = { sunny:"☀", clear:"☀", partlycloudy:"◐", cloudy:"☁", rainy:"☂", pouring:"☂", snowy:"❄", fog:"〰", windy:"≋", lightning:"ϟ", "lightning-rainy":"ϟ" };
    node.querySelector(".weather-icon").textContent = glyphs[String(weather.state).toLowerCase()] || "☁";
    node.querySelector(".weather-temp").textContent = Number.isFinite(temperature) ? `${this._format(temperature, 1)}${unit}` : weatherState.replaceAll("_", " ");
    node.querySelector(".weather-condition").textContent = Number.isFinite(attributeTemperature) ? weatherState.replaceAll("_", " ") : "";
  }
}

class ThreeDSolarHomeEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...SOLAR_HOME_DEFAULTS, ...config, entities: { ...(config.entities || {}) } };
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
  }

  _schema() {
    const entityField = (name, label, domain = "sensor") => ({ name, label, selector: { entity: { filter: [{ domain }] } } });
    return [
      entityField("solar", "Solar production sensor"),
      entityField("home", "Home consumption sensor"),
      entityField("grid", "Grid power sensor (signed or import)"),
      entityField("grid_export", "Grid export sensor (optional)"),
      entityField("battery_power", "Battery power sensor (signed)"),
      entityField("battery_charge", "Battery charge power sensor (optional)"),
      entityField("battery_discharge", "Battery discharge power sensor (optional)"),
      entityField("soc", "Battery state of charge sensor"),
      entityField("voltage", "Battery voltage sensor"),
      entityField("battery_flow", "Battery flow status sensor"),
      { name: "weather", label: "Weather entity (optional)", selector: { entity: { filter: [{ domain: "weather" }, { domain: "sensor" }] } } },
      { name: "grid_polarity", label: "Single grid sensor sign", selector: { select: { mode: "dropdown", options: [{ value: "positive_import", label: "Positive means importing from grid" }, { value: "positive_export", label: "Positive means exporting to grid" }] } } },
      { name: "battery_polarity", label: "Signed battery sensor sign", selector: { select: { mode: "dropdown", options: [{ value: "positive_charging", label: "Positive means charging" }, { value: "positive_discharging", label: "Positive means discharging" }] } } },
      { name: "deadband_w", label: "Ignore power below (W)", selector: { number: { min: 0, max: 500, step: 1, mode: "box", unit_of_measurement: "W" } } },
      { name: "solar_max_w", label: "Solar cable highlight scale (W)", selector: { number: { min: 1, max: 100000, step: 1, mode: "box", unit_of_measurement: "W" } } },
      { name: "home_max_w", label: "Home and battery cable scale (W)", selector: { number: { min: 1, max: 100000, step: 1, mode: "box", unit_of_measurement: "W" } } },
      { name: "grid_max_w", label: "Grid cable highlight scale (W)", selector: { number: { min: 1, max: 100000, step: 1, mode: "box", unit_of_measurement: "W" } } },
    ];
  }

  _build() {
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    const entities = this._config.entities || {};
    const formData = { ...entities, ...this._config };
    delete formData.entities;
    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; }
        .editor-note { margin:12px 0 4px; color:var(--secondary-text-color,#9aaabd); font:13px/1.5 var(--paper-font-body1_-_font-family, sans-serif); }
      </style>
      <div class="editor">
        <ha-form></ha-form>
        <p class="editor-note">The scale values adjust the displayed current's speed and strength only. They never limit or control your inverter. Power in kW is converted to W automatically.</p>
      </div>`;
    this._form = this.shadowRoot.querySelector("ha-form");
    this._form.hass = this._hass;
    this._form.computeLabel = (schema) => schema.label || schema.name;
    this._form.addEventListener("value-changed", (event) => {
      const value = event.detail.value || {};
      const next = { ...this._config, ...value, entities: {} };
      const entityKeys = ["solar", "home", "grid", "grid_export", "battery_power", "battery_charge", "battery_discharge", "soc", "voltage", "battery_flow", "weather"];
      for (const key of entityKeys) if (value[key]) next.entities[key] = value[key];
      this._config = next;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: next }, bubbles: true, composed: true }));
    });
    this._form.schema = this._schema();
    this._form.data = formData;
  }
}

if (!customElements.get("three-d-solar-home-editor")) {
  customElements.define("three-d-solar-home-editor", ThreeDSolarHomeEditor);
}
if (!customElements.get("three-d-solar-home")) {
  customElements.define("three-d-solar-home", ThreeDSolarHomeCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "three-d-solar-home",
    name: "3D Solar Home",
    description: "Compact solar home energy flow with editable sensor selection",
    preview: true,
  });
  console.info(`%c 3D Solar Home %c ${SOLAR_HOME_VERSION} `, "background:#10223a;color:#8ee8df;font-weight:700", "background:#1b3853;color:#fff");
}
