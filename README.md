# 3D Solar Home

**3D Solar Home** is a standalone Home Assistant Lovelace card for visualizing solar production, home consumption, grid import/export, and battery flow around a compact 3D home scene. Sensor selection is available in Home Assistant's native card editor. The card is frontend-only: it does not install, configure, or modify an inverter integration.

![3D Solar Home visual preview](dist/solar-home.png)

[![Open in Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=DavitBasiladze&repository=3d-solar-home&category=plugin)

## Highlights

- Four selectable power channels with separate colors and carefully routed cables.
- Two thin, continuous electric-field strands ripple along each cable; measured watts set their speed and brightness, with no dots or segmented bars.
- Grid direction and battery charge/discharge direction follow signed sensors, with polarity choices for different integrations.
- Optional split import/export and split battery charge/discharge sensors.
- Power sensors in kW are converted to W automatically.
- Weather can be shown as a small condition and temperature label.
- Tapping a reading opens that sensor's Home Assistant details and history.
- Responsive Home Assistant layout: compact glass readouts on desktop and a two-by-two reading grid on narrow screens.
- Configurable deadband suppresses near-zero sensor noise and stops the corresponding flow animation.
- Scale settings in the card editor tune visual flow speed and brightness only; they never limit inverter output.

<!-- ha-marketplace:exclude-start -->
## Install

On Home Assistant 2026.11 and newer, use the **Open in Home Assistant** button above and choose **Add repository** if prompted.

For Home Assistant versions using HACS, open **HACS → Dashboard**, add this repository as a custom repository, and select **Dashboard**.

If adding the resource manually, use:

```text
/hacsfiles/3d-solar-home/3d-solar-home.js
```

Resource type: **JavaScript module**.

Marketplace installs the card resource automatically. If a YAML-managed dashboard asks for a manual resource, use:

```text
/local/community/3d-solar-home/3d-solar-home.js
```

<!-- ha-marketplace:exclude-end -->

## Sensor setup

The visual editor lets each Home Assistant user choose their own sensors; no entity IDs or code edits are required. If Home Assistant exposes Epever Solar entities in its entity registry, adding the card can preselect matching PV, load, grid, battery power, state of charge, flow status, and voltage entities. Check the selections in **Edit** before using the readings.

Example YAML:

```yaml
type: custom:three-d-solar-home
entities:
  solar: sensor.solar_pv_power
  home: sensor.house_load_power
  grid: sensor.grid_power
  battery_power: sensor.battery_power
  soc: sensor.battery_state_of_charge
  voltage: sensor.battery_voltage
  battery_flow: sensor.battery_flow
  weather: weather.home
grid_polarity: positive_import
battery_polarity: positive_charging
deadband_w: 8
solar_max_w: 7000
home_max_w: 7000
grid_max_w: 10000
```

`grid` can be one signed sensor or an import sensor. Set `grid_polarity` for a signed sensor. If import and export have separate sensors, select the export sensor too. Battery power can be signed, or use separate `battery_charge` and `battery_discharge` sensors. The default signed battery convention is positive while charging; change it in the editor if your integration reports the opposite sign.

The default noise threshold is 8 W. At or below this level, the battery status reads **Idle** and its cable highlight stays off, even if an enum sensor briefly reports charging/discharging. The enum sensor can still be selected in the editor and checked in Home Assistant.

## Phone and home-screen widgets

The card itself resizes for the Home Assistant mobile dashboard. On a narrow screen, it keeps the home scene at the top and shows the four readings in compact tiles below it.

For an iPhone/iPad or Android **home-screen widget**, add Home Assistant Companion's native widget and select the same solar, home, grid, and battery/SOC entities. Companion widgets display entity values; they cannot embed a third-party Lovelace card's interactive 3D scene. The native widget therefore complements the responsive card. Select the sensors again in the Companion widget, because Home Assistant does not expose a Lovelace card's sensor selections as reusable settings for operating-system widgets.

### iPhone and iPad

1. Touch and hold the Home Screen, tap **Add Widget**, and choose **Home Assistant**.
2. Choose a **Custom** widget, then select the solar, home, grid, and battery/SOC entities.
3. Place the widget beside the Home Assistant dashboard shortcut for a quick glance at values.

### Android

1. Touch and hold the Home Screen, open **Widgets**, and choose a Home Assistant widget.
2. Use **Entity State** for a single value, or **Template** for a compact combined status. Example template:

   ```jinja
   Solar {{ states('sensor.solar_pv_power') }} W  ·  Home {{ states('sensor.house_load_power') }} W
   Grid {{ states('sensor.grid_power') }} W  ·  Battery {{ states('sensor.battery_state_of_charge') }}%
   ```

   Replace the example entity IDs with the sensors selected in the card editor.

- [Set up iOS Home Assistant widgets](https://companion.home-assistant.io/docs/integrations/ios-widgets/)
- [Set up Android Home Assistant widgets](https://companion.home-assistant.io/docs/integrations/android-widgets/)

The companion app controls operating-system widget refresh. Android can use notification-based updates where enabled; iOS decides refresh timing. Open the Home Assistant app to see live sensor readings and animated power flow.

## Flow rendering

The visual approach follows the configurable sensor mapping and measured power flow used by [Fronius Flow Card](https://github.com/tsrz/fronius-flow-card). 3D Solar Home uses its own house scene and fixed cable paths. An active path shows two thin, softly glowing sine-wave strands that stay attached to the cable route. Measured watts relative to each channel's visual scale set the traveling waves' speed, amplitude, and brightness. Grid import/export and battery charge/discharge reverse the wave direction. These effects illustrate sensor readings and do not control inverter behavior. Reduced-motion settings show a stationary, subdued field.

## Development

This repository contains only the independent Lovelace card and its visual asset. It does not contain or replace the released Epever Solar integration.

```text
dist/3d-solar-home.js
dist/solar-home.png
```

## License

MIT. The custom visual asset is included with this project.
