/*
 * 3D Solar Home — independent Home Assistant Lovelace card.
 * The card is frontend-only and does not change or depend on Epever Solar.
 */

const SOLAR_HOME_VERSION = "0.2.2";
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
    this._flowAnimations = new WeakMap();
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

          <!-- Fixed cable routes connect each energy source to the house system. -->
          <path class="wire-bed" d="M500 312 V374 Q500 401 509 421 V457" />
          <path class="wire-bed" d="M0 580 H430 Q450 580 450 560 V480 Q450 460 470 460" />
          <path class="wire-bed" d="M553 468 Q564 468 564 450 V444 H712 Q740 444 740 416 V398" />
          <path class="wire-bed" d="M548 549 Q590 549 610 572 H640" />

          <path id="flow-solar" class="wire-flow solar" pathLength="100" d="M500 312 V374 Q500 401 509 421 V457" />
          <path id="flow-grid" class="wire-flow grid" pathLength="100" d="M0 580 H430 Q450 580 450 560 V480 Q450 460 470 460" />
          <path id="flow-home" class="wire-flow home" pathLength="100" d="M553 468 Q564 468 564 450 V444 H712 Q740 444 740 416 V398" />
          <path id="flow-battery" class="wire-flow battery" pathLength="100" d="M548 549 Q590 549 610 572 H640" />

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
        .wire-bed { fill:none; stroke:#d9e8f9; stroke-opacity:.3; stroke-width:5; stroke-linecap:round; stroke-linejoin:round; }
        .wire-flow { fill:none; stroke-width:6; stroke-linecap:round; stroke-linejoin:round; stroke-dasharray:42 58; stroke-dashoffset:0; opacity:0; }
        .wire-flow.solar { stroke:url(#wire-solar); filter:drop-shadow(0 0 4px rgba(255,177,46,.82)) drop-shadow(0 0 10px rgba(255,151,38,.44)); }
        .wire-flow.grid { stroke:url(#wire-grid); filter:drop-shadow(0 0 4px rgba(58,174,255,.86)) drop-shadow(0 0 10px rgba(58,148,255,.5)); }
        .wire-flow.battery { stroke:url(#wire-battery); filter:drop-shadow(0 0 4px rgba(86,231,101,.82)) drop-shadow(0 0 10px rgba(54,218,113,.45)); }
        .wire-flow.home { stroke:url(#wire-home); filter:drop-shadow(0 0 4px rgba(69,222,213,.84)) drop-shadow(0 0 10px rgba(55,191,231,.48)); }
        .wire-flow[data-active="true"] { opacity:var(--flow-opacity,.9); animation:electric-field var(--flow-duration,1800ms) linear infinite; }
        @keyframes electric-field { to { stroke-dashoffset:-100; } }
        
        
        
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
          .wire-bed { stroke-width:4; }
          .mobile-metrics { display:grid; }
        }
        @media (prefers-reduced-motion: reduce) {
          .wire-flow[data-active="true"] { animation:none; stroke-dasharray:none; opacity:var(--flow-opacity,.9); }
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
    const path = this.shadowRoot.getElementById(`flow-${id}`);
    if (!path) return;
    const threshold = Math.max(0, Number(this._config.deadband_w) || 0);
    const magnitude = Math.abs(watts || 0);
    const active = watts !== null && magnitude > threshold;
    path.dataset.active = String(active);
    path.dataset.reverse = String(reverse);
    let animation = this._flowAnimations?.get(path);
    if (!active) {
      path.style.setProperty("--flow-opacity", "0");
      animation?.cancel();
      return;
    }
    const level = Math.sqrt(Math.min(1, magnitude / Math.max(1, scale)));
    const speed = .45 + level * 2.5;
    path.style.setProperty("--flow-opacity", `${(.6 + level * .38).toFixed(2)}`);
    path.style.setProperty("--flow-duration", `${(1800 / speed).toFixed(0)}ms`);

    const reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    if (reducedMotion) {
      animation?.cancel();
      path.style.strokeDasharray = "none";
      path.style.animation = "none";
      return;
    }

    path.style.strokeDasharray = "42 58";
    if (typeof path.animate === "function") {
      path.style.animation = "none";
      if (!animation) {
        animation = path.animate(
          [{ strokeDashoffset: "0" }, { strokeDashoffset: "-100" }],
          { duration: 1800, easing: "linear", iterations: Infinity },
        );
        animation.pause();
        this._flowAnimations.set(path, animation);
      }
      animation.effect?.updateTiming({ direction: path.dataset.reverse === "true" ? "reverse" : "normal" });
      animation.playbackRate = speed;
      animation.play();
    } else {
      path.style.animation = "electric-field var(--flow-duration,1800ms) linear infinite";
      path.style.animationDirection = path.dataset.reverse === "true" ? "reverse" : "normal";
    }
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
