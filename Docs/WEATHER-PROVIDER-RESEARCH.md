# Additional Homey weather providers

Research date: 2026-11-24. This is an integration proposal, not a list of newly released adapters.

## Verified current behaviour

`homey-app/settings/weather-templates.js` and the Desktop editor copy currently recognise two KNMI app IDs and the internal Open-Meteo provider. The source picker groups actual catalogue devices by recognised app driver ID. Installing an app without adding a weather device supplies no usable source.

Desktop standalone mode builds a local catalogue with system values and Open-Meteo locations. Homey controller mode obtains its catalogue through the existing authenticated Homey bridge. There is no reason to add independent Homey credentials or weather-service API keys to Desktop.

Read-only inspection of the active project Homey found `nl.bochove.knmi` 0.1.15 and its available `KNMI weather` device. OpenWeather, Weather Forecast, KMI, Buienradar and the other KNMI implementation were not installed. No apps were installed, devices added, or panel settings changed during this research.

## Provider findings

### OpenWeather — first additional adapter

- App ID: `nu.baretta.openweathermap`.
- Primary source: <https://github.com/RonnyWinkler/homey.openweathermap>.
- Current and daily forecasts are different drivers. Air-quality and alert drivers must not become weather-template sources just because their app ID matches.
- `owmCurrentWeather` and `owmOnecallCurrent` expose current temperature and weather conditions.
- `owmOnecallDaily` exposes one selected forecast day per device, controlled by the `days` setting. It supplies `measure_temperature_min`, `measure_temperature_max`, `measure_pop`, `measure_ultraviolet`, `measure_humidity`, `measure_windstrength_beaufort`, pressure and precipitation amount.
- `conditioncode_detail` is a language-independent enum of OpenWeather condition IDs. Use this for icon normalisation; do not parse translated descriptions. Retain an unknown-condition fallback.
- `measure_pop` is already a percentage: the provider device multiplies the upstream fraction by 100. Do not multiply it again.
- Several daily devices are needed for a multi-day template. Group by a verified common location and distinct forecast day; never combine arbitrary devices by display name. The current Studio catalogue does not expose the settings required for this grouping, so add a narrow, provider-specific metadata projection on Homey, rather than forwarding all device settings.
- `forecast_time` is a formatted string. Do not pass it blindly into the current numeric/ISO-date template label logic. Resolve forecast dates using verified provider metadata and location/time-zone semantics.
- The public repository may be ahead of the App Store release. Check the installed driver and fields rather than relying on repository version alone. Account/API access remains the responsibility of the existing Homey app.

Sources inspected: `app.json`, `drivers/owmOnecallDaily/device.js`, `drivers/owmOnecallDaily/driver.settings.compose.json` and `driver.compose.json` in the repository above.

### Weather Forecast — MET Norway, formerly Yr

- App ID: `no.yr`; driver: `myr`.
- Primary source: <https://github.com/balmli/weather.forecast>.
- Each device selects a forecast period, such as now or an hour offset. Its reading is not a complete daily forecast.
- Exposed fields include `measure_temperature`, next-six-hour temperature extremes, humidity, pressure, wind in m/s, UV and one-/six-hour rain probability and amount.
- Do not present six-hour extrema as daily extrema, hourly rain probability as daily rain probability, or wind in m/s as Beaufort.
- The inspected driver exposes a translated `weather_description` string as a capability. Its raw MET symbol code is included in a Flow event token, not in that normal capability. Reliable multilingual icon mapping therefore needs a verified raw-code route or an explicit, tested mapping of the provider's supported descriptions. Do not assume the normal catalogue already contains the raw symbol code.
- Suitable initial support: explicitly labelled current/selected-period layouts. Daily three-/five-day templates require additional data access and cannot be inferred from the normal device readings alone.

Sources inspected: `app.json`, `drivers/myr/device.ts` and the provider README.

### KMI — promising, not yet mapped

- App ID: `nl.lrvdlinden.KMI`.
- App Store: <https://homey.app/nl-nl/app/nl.lrvdlinden.KMI/KMI/>.
- The published device/Flow descriptions include current conditions, temperature, humidity, wind and forecasts through day five.
- This makes KMI a candidate for the existing multi-day templates, but the Store descriptions do not establish exact capability IDs, types or icon values. Obtain the package manifest or inspect an installed device before claiming compatibility. Do not assume it is byte-for-byte identical to KNMI.

### Buienradar — separate rain feature

- App ID: `nl.buienradar`.
- App Store: <https://homey.app/nl-nl/app/nl.buienradar/Buienradar/>.
- The published interface focuses on rain Flow cards and dashboard widgets. This does not establish an ordinary temperature/condition device catalogue suitable for the existing weather templates.
- Investigate a separate rain tile through a supported API or Flow input if desired. Do not list it as a complete multi-day weather source on the basis of installation alone.

## Selection contract

1. Without a Homey link, Desktop offers only internal Open-Meteo.
2. With a Homey link, use only devices provided by that linked Homey. Recognise exact provider and driver IDs, then validate readable capabilities.
3. An installed app is necessary for Homey sources, but insufficient: require a configured weather device and the fields needed by the selected layout.
4. Group the dropdown by app, then location/device. A multi-day composite must retain the actual originating device ID for every field, rather than assuming all fields come from one device.
5. Only show layouts whose required fields and time periods are supported. Optional UV, wind, humidity and rain use their verified units and coloured built-in icons.
6. Preserve existing designs and source bindings when a Homey is offline or unlinked. Distinguish cached drafts from currently verified source availability; do not delete saved objects when rebuilding the picker.

## Proposed implementation and checks

Implement OpenWeather first, then KMI after its manifest has been verified. Add Weather Forecast with explicitly scoped time-period layouts. Share adapters, normalisation, picker behaviour and tests between Homey and Desktop; keep Homey discovery/metadata projection in the Homey backend.

Test exact driver discrimination, app absent, app installed without devices, multiple locations, missing days, condition codes, percentage units, multilingual labels, and standalone/linked/unlinked Desktop catalogues. Before a release, verify at least one real configured device per newly advertised provider. Update NL/EN/FR user documentation and the English developer reference when adapters become available. This research alone requires no firmware or software version change.

## Rain graph rendering follow-up

The current software now also has direct rain-point providers, independently of Homey weather apps. Buienradar publishes its two-hour location forecast as five-minute text values; its documented PNG/map products do not establish a supported PNG endpoint for the location-specific intensity graph. A graph can instead be rendered directly from the already fetched points. See <https://www.buienradar.nl/overbuienradar/gratis-weerdata>.

`Docs/examples/rain-forecast-chart.cjs` is a rendering prototype, not an installed live template. It draws 24 five-minute bars, a labelled intensity scale and local clock times. Missing buckets use crosses; zero rain has no bar. It exports an SVG and an RGBA-to-RGB565 conversion matching the existing main-screen asset orientation and byte order. A 320 by 96 graph occupies 61,440 pixel bytes. The demonstration image uses explicitly labelled synthetic data, not a current forecast.

The existing native design compiler can embed a static raster image. That proves the image format is usable, but it does not supply an automatically refreshing graph: `core/image/set` currently targets the small button screens and their persistent image store, not live main-screen image replacement. Reinstalling the whole design every five minutes is not an appropriate refresh mechanism. A production graph needs a bounded main-screen image/value-series update route, cache invalidation, freshness handling and both controller integrations, with a firmware version gate and a physical update test. No such live route or firmware change is claimed by the prototype.

## Implemented follow-up

The live chart is now implemented through main-screen wire type 7 and 24-character value series, rather than an image refresh route. It is available with Homey 0.1.217 / Desktop 0.3.48 and requires panel firmware 0.3.130. See the developer reference rain-chart section. The PNG/RGB565 script above remains an earlier rendering experiment. Physical rendering has not yet been confirmed.
