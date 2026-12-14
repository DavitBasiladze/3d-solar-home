/*
 * 3D Solar Home — independent Home Assistant Lovelace card.
 * The card is frontend-only and does not change or depend on Epever Solar.
 */

const SOLAR_HOME_VERSION = "0.1.0";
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

  getCardSize() {
    return 6;
  }

  _render() {
    const asset = this._config.image || new URL("./solar-home.png", import.meta.url).href;
    const scene = (mobile = false) => `
      <div class="scene ${mobile ? "scene-mobile" : "scene-desktop"}">
        <img class="house-art" src="${asset}" alt="3D solar home with rooftop panels and battery storage" loading="eager">
        <svg class="wiring" viewBox="0 0 1200 800" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <filter id="wireGlow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <linearGradient id="wire-solar" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff2a8"/><stop offset=".5" stop-color="#ffbd43"/><stop offset="1" stop-color="#ff8d27"/></linearGradient>
            <linearGradient id="wire-grid" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#89e3ff"/><stop offset=".5" stop-color="#29aaff"/><stop offset="1" stop-color="#658cff"/></linearGradient>
            <linearGradient id="wire-battery" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#b8ff83"/><stop offset=".5" stop-color="#51ef84"/><stop offset="1" stop-color="#00bc85"/></linearGradient>
            <linearGradient id="wire-home" x1="0" x2="1" y1="0" y2="0"><stop stop-color="#a9fff2"/><stop offset=".5" stop-color="#50e8dc"/><stop offset="1" stop-color="#73caff"/></linearGradient>
          </defs>

          <!-- Quiet cable beds define each real connection; the moving field rides on top. -->
          <path class="wire-bed" d="M500 312 V374 Q500 401 509 421 V457" />
          <path class="wire-bed" d="M119 447 H145 V507 Q145 542 211 542 H456" />
          <path class="wire-bed" d="M550 499 H653 Q696 499 710 463 V398 H740" />
          <path class="wire-bed" d="M548 549 Q590 549 610 572 H640" />

          <path id="flow-solar" class="wire-flow solar" pathLength="100" d="M500 312 V374 Q500 401 509 421 V457" />
          <path id="flow-grid" class="wire-flow grid" pathLength="100" d="M119 447 H145 V507 Q145 542 211 542 H456" />
          <path id="flow-home" class="wire-flow home" pathLength="100" d="M550 499 H653 Q696 499 710 463 V398 H740" />
          <path id="flow-battery" class="wire-flow battery" pathLength="100" d="M548 549 Q590 549 610 572 H640" />

          <!-- Utility pole and small home distribution box complete the cable endpoints. -->
          <g class="utility-pole">
            <path d="M111 396 V526 M92 409 H132 M99 400 V416 M124 400 V416" />
            <path d="M103 431 H119 V463 H103 Z" />
            <circle cx="111" cy="447" r="4" />
          </g>
          <g class="distribution-box">
            <rect x="740" y="374" width="34" height="48" rx="5" />
            <path d="M748 386 H766 M748 393 H766 M748 400 H760" />
            <circle cx="766" cy="412" r="2" />
          </g>

          <!-- Thin white leader lines connect the readouts to the devices they describe. -->
          <path class="leader" d="M220 208 H295 Q350 208 380 242 L414 268" />
          <path class="leader" d="M988 208 H920 Q870 208 835 265 L759 374" />
          <path class="leader" d="M144 536 V492 Q144 480 144 466" />
          <path class="leader" d="M988 624 H908 Q860 624 816 600 L695 574" />
        </svg>

        <div class="weather" id="weather-desktop" hidden>
          <span class="weather-icon" aria-hidden="true">☁</span>
          <span class="weather-temp">—°</span>
          <span class="weather-condition"></span>
        </div>

        <button class="metric solar-metric" data-more-info="solar" type="button" aria-label="Solar production history">
          ${this._gauge("solar")}
        </button>
        <button class="metric home-metric" data-more-info="home" type="button" aria-label="Home consumption history">
          ${this._gauge("home")}
        </button>
        <button class="metric grid-metric" data-more-info="grid" type="button" aria-label="Grid power history">
          ${this._gauge("grid")}
        </button>
        <button class="metric battery-metric" data-more-info="battery_power" type="button" aria-label="Battery power history">
          ${this._gauge("battery")}
        </button>
      </div>`;

    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; color:#f0f6ff; font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
        ha-card { overflow:hidden; padding:0; border:0; box-shadow:none; background:transparent; }
        .scene { position:relative; width:100%; max-width:960px; margin-inline:auto; aspect-ratio:3/2; overflow:hidden; border:1px solid rgba(111,151,190,.22); border-radius:24px; background:radial-gradient(ellipse at 50% 60%,#172a3d 0,#0c1929 55%,#07111f 100%); isolation:isolate; }
        .house-art { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; mix-blend-mode:screen; opacity:.98; pointer-events:none; }
        .wiring { position:absolute; inset:0; width:100%; height:100%; overflow:visible; pointer-events:none; }
        .wire-bed { fill:none; stroke:#d9e8f9; stroke-opacity:.19; stroke-width:7; stroke-linecap:round; stroke-linejoin:round; }
        .wire-flow { fill:none; stroke-width:7; stroke-linecap:round; stroke-linejoin:round; stroke-dasharray:18 14; stroke-dashoffset:0; opacity:0; filter:url(#wireGlow); transition:opacity .4s ease,stroke-width .4s ease; }
        .wire-flow.solar { stroke:url(#wire-solar); }
        .wire-flow.grid { stroke:url(#wire-grid); }
        .wire-flow.battery { stroke:url(#wire-battery); }
        .wire-flow.home { stroke:url(#wire-home); }
        .wire-flow[data-moving="true"] { opacity:var(--flow-opacity,.9); stroke-width:var(--flow-width,7); animation:field-forward var(--flow-duration,3s) linear infinite; }
        .wire-flow[data-moving="true"][data-reverse="true"] { animation-name:field-reverse; }
        @keyframes field-forward { to { stroke-dashoffset:-32; } }
        @keyframes field-reverse { to { stroke-dashoffset:32; } }
        .leader { fill:none; stroke:#f5f8ff; stroke-opacity:.72; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
        .utility-pole { fill:none; stroke:#b8cadd; stroke-width:5; stroke-linecap:round; stroke-linejoin:round; filter:drop-shadow(0 0 5px #09101a); }
        .utility-pole circle { fill:#66c9ff; stroke:none; }
        .distribution-box rect { fill:#d7e3ec; fill-opacity:.96; stroke:#5d778e; stroke-width:2; filter:drop-shadow(0 0 5px #050b12); }
        .distribution-box path { fill:none; stroke:#677e90; stroke-width:2; stroke-linecap:round; }
        .distribution-box circle { fill:#47e6bb; }
        .weather { position:absolute; z-index:3; left:2.6%; top:3%; display:flex; align-items:center; gap:8px; min-height:32px; padding:4px 10px; border-radius:18px; color:#f1f5fb; background:rgba(9,19,32,.64); backdrop-filter:blur(10px); font-size:clamp(12px,1.35vw,18px); font-weight:650; }
        .weather[hidden] { display:none; }
        .weather-icon { color:#d6e8fa; font-size:1.15em; }
        .weather-condition { color:#a9bbcf; font-size:.72em; font-weight:500; }
        .metric { --metric:#ffd166; position:absolute; z-index:4; width:clamp(96px,15%,174px); aspect-ratio:1; padding:0; border:0; border-radius:50%; color:inherit; background:transparent; cursor:pointer; transform:translate(-50%,-50%); }
        .metric:hover .gauge-ring { filter:drop-shadow(0 0 12px var(--metric)); }
        .metric:focus-visible { outline:2px solid #d5e7ff; outline-offset:3px; }
        .solar-metric { --metric:#ffb12e; left:12%; top:26%; }
        .home-metric { --metric:#45ded5; left:88%; top:26%; }
        .grid-metric { --metric:#3aaeff; left:12%; top:78%; }
        .battery-metric { --metric:#56e765; left:88%; top:78%; }
        .gauge-svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; transform:rotate(-90deg); }
        .gauge-track,.gauge-ring { fill:none; stroke-width:8; }
        .gauge-track { stroke:#31475b; stroke-opacity:.9; }
        .gauge-ring { stroke:var(--metric); stroke-linecap:round; stroke-dasharray:276.46; stroke-dashoffset:276.46; filter:drop-shadow(0 0 7px var(--metric)); transition:stroke-dashoffset .6s ease; }
        .gauge-center { position:absolute; inset:10%; display:flex; flex-direction:column; justify-content:center; align-items:center; gap:3px; border-radius:50%; background:rgba(8,17,30,.87); backdrop-filter:blur(8px); }
        .gauge-value { max-width:92%; overflow:hidden; color:#f4f8ff; font-size:clamp(16px,2.2vw,29px); font-weight:740; line-height:1.12; letter-spacing:-.04em; text-overflow:ellipsis; white-space:nowrap; }
        .gauge-label { color:#a8b9cb; font-size:clamp(9px,1vw,13px); font-weight:650; letter-spacing:.11em; text-transform:uppercase; }
        .gauge-sub { max-width:92%; overflow:hidden; color:var(--metric); font-size:clamp(9px,1vw,13px); font-weight:650; text-overflow:ellipsis; white-space:nowrap; }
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
          .metric { width:14%; min-width:46px; }
          .gauge-track,.gauge-ring { stroke-width:11; }
          .solar-metric { left:12%; top:26%; } .home-metric { left:88%; top:26%; }
          .grid-metric,.battery-metric { display:none; }
          .gauge-center { inset:13%; gap:1px; }
          .gauge-value { font-size:clamp(10px,3vw,14px); }
          .gauge-label { font-size:7px; letter-spacing:.06em; }
          .gauge-sub { display:none; }
          .leader { display:none; }
          .wire-bed { stroke-width:10; }
          .wire-flow { stroke-width:10; }
          .distribution-box { display:none; }
          .mobile-metrics { display:grid; }
        }
        @media (prefers-reduced-motion: reduce) {
          .wire-flow[data-moving="true"] { animation:none; opacity:.82; stroke-dasharray:none; }
          .gauge-ring { transition:none; }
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

  _gauge(key) {
    const title = { solar: "Solar", home: "Home", grid: "Grid", battery: "Battery" }[key];
    const suffix = key === "battery" ? '<span class="gauge-sub" data-sub="battery">—</span>' : `<span class="gauge-sub" data-sub="${key}">${key === "solar" ? "Production" : key === "home" ? "Consumption" : "Power"}</span>`;
    return `<svg class="gauge-svg" viewBox="0 0 100 100" aria-hidden="true"><circle class="gauge-track" cx="50" cy="50" r="44"/><circle class="gauge-ring" data-ring="${key}" cx="50" cy="50" r="44"/></svg><span class="gauge-center"><span class="gauge-value" data-value="${key}">—</span><span class="gauge-label" data-label="${key}">${title}</span>${suffix}</span>`;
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
    const path = this.shadowRoot.getElementById(`flow-${id}`);
    if (!path) return;
    const threshold = Math.max(0, Number(this._config.deadband_w) || 0);
    const magnitude = Math.abs(watts || 0);
    const moving = watts !== null && magnitude > threshold && magnitude > 0;
    path.dataset.moving = String(moving);
    path.dataset.reverse = String(Boolean(reverse));
    this._flowRatios ||= {};
    if (!moving) {
      delete this._flowRatios[id];
      return;
    }
    const target = Math.min(1, magnitude / Math.max(1, scale));
    const previous = this._flowRatios[id];
    const fraction = this._flowRatios[id] = previous === undefined ? target : previous + ((target - previous) * .35);
    const energy = Math.sqrt(fraction);
    const duration = 5.2 - (4.35 * energy);
    path.style.setProperty("--flow-duration", `${Math.max(.72, duration).toFixed(2)}s`);
    path.style.setProperty("--flow-opacity", `${(.38 + energy * .58).toFixed(2)}`);
    path.style.setProperty("--flow-width", `${(4.5 + energy * 4.5).toFixed(1)}`);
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

    const ratios = {
      solar: solar === null ? 0 : Math.max(0, Math.min(1, Math.abs(solar) / solarMax)),
      home: home === null ? 0 : Math.max(0, Math.min(1, Math.abs(home) / homeMax)),
      grid: gridAvailable ? Math.max(gridImport, gridExport) / gridMax : 0,
      battery: soc === null ? (hasBatteryWatts ? Math.min(1, batteryWatts / homeMax) : 0) : Math.max(0, Math.min(1, soc / 100)),
    };
    for (const [key, ratioValue] of Object.entries(ratios)) {
      this.shadowRoot.querySelectorAll(`[data-ring="${key}"]`).forEach((ring) => {
        ring.style.strokeDashoffset = String(276.46 * (1 - Math.max(0, Math.min(1, ratioValue))));
      });
    }

    this._flow("solar", solar === null ? null : Math.max(0, solar), solarMax);
    this._flow("home", home, homeMax);
    this._flow("grid", gridAvailable ? Math.max(gridImport, gridExport) : null, gridMax, gridExport > gridImport);
    this._flow("battery", batteryWatts, homeMax, batteryDischarge > batteryCharge);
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
      { name: "solar_max_w", label: "Solar gauge and flow scale (W)", selector: { number: { min: 1, max: 100000, step: 1, mode: "box", unit_of_measurement: "W" } } },
      { name: "home_max_w", label: "Home and battery flow scale (W)", selector: { number: { min: 1, max: 100000, step: 1, mode: "box", unit_of_measurement: "W" } } },
      { name: "grid_max_w", label: "Grid gauge and flow scale (W)", selector: { number: { min: 1, max: 100000, step: 1, mode: "box", unit_of_measurement: "W" } } },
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
        <p class="editor-note">The scale values only set the gauge range and animation response. They never limit or control your inverter. Power in kW is converted to W automatically.</p>
      </div>`;
    this._form = this.shadowRoot.querySelector("ha-form");
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = formData;
    this._form.computeLabel = (schema) => schema.label || schema.name;
    this._form.addEventListener("value-changed", (event) => {
      const value = event.detail.value || {};
      const next = { ...this._config, ...value, entities: {} };
      const entityKeys = ["solar", "home", "grid", "grid_export", "battery_power", "battery_charge", "battery_discharge", "soc", "voltage", "battery_flow", "weather"];
      for (const key of entityKeys) if (value[key]) next.entities[key] = value[key];
      this._config = next;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: next }, bubbles: true, composed: true }));
    });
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
