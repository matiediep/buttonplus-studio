# Button+ Studio

<a id="quick-start"></a>

**[Quickstart — Download and install Button+ Studio](Docs/INSTALLATIE.md)** (Dutch)

Windows · Mac · Homey · Home Assistant · [User guides](Docs/Guides.md)

**Design a Button+ panel, connect it to your smart home, and make the screen your own.**

<p align="center">
  <img src="homey-app/drivers/panel_hardware/assets/images/large.png" alt="Button+ panel with a screen and three rows of physical buttons" width="320">
</p>

Button+ Studio is an independent visual editor and controller for the original Button+ hardware. It includes **ButtonPlus-Studio**, alternative firmware that runs your designs on the panel.

## How to use your Button+ panel

Set up your panel in Button+ Studio and choose how it connects to your smart home. The panel runs the design on its own. Keep the hub, bridge or MQTT server for your setup online so the panel can reach it.

<!-- Homey press kit and Open Home Foundation brand assets. -->
| Integration | How it works |
| --- | --- |
| <a href="https://homey.app/nl-nl/app/nl.tielemanbeheer.buttonplus.studio/test/"><picture><source media="(prefers-color-scheme: dark)" srcset="Docs/logos/homey-dark.png"><img src="Docs/logos/homey-light.png" alt="Homey" width="76" height="28"></picture></a> | Use your Homey to control devices, show live values and trigger Flows. |
| <a href="https://github.com/matiediep/buttonplus-studio-home-assistant/releases"><picture><source media="(prefers-color-scheme: dark)" srcset="Docs/logos/home-assistant-dark.png"><img src="Docs/logos/home-assistant-light.png" alt="Home Assistant" width="134" height="28"></picture></a> | Use your Home Assistant instance to display entity values and control devices. |
| <img src="standalone-studio/vendor/studio/settings/philips-hue.svg" alt="Philips Hue" width="48" height="48"> | Control lights directly through a Hue Bridge, without Homey or Home Assistant. Direct control is in development and requires Studio Desktop 0.3.410 or later for setup and panel firmware 0.3.347 or later. Once set up, the computer can be off. [Hue setup](standalone-studio/README.md#philips-hue-bridge-in-desktop) |
| 📡 **MQTT** | Display live values from a separate MQTT server (broker), even without a smart-home hub. The panel subscribes directly to the configured MQTT topics. |

<a id="what-it-can-do"></a>

## Gallery

![Twelve Button+ panel previews showing the kitchen home screen, NPO Radio 2 with its station logo, the kitchen audio overview, compact waste collection, lighting colour, a thermostat, rain radar, electricity prices, a five-day weather forecast, a kitchen shade, solar energy flows and an EV charging schedule](Docs/public-gallery.png)

*Studio previews with sample data. The layouts are editable, and available controls and readings depend on the devices and sources you connect.*

## What you can do

- **Design screens and buttons.** Arrange text, icons, clocks and live values. Save main screens and button modules in the Library and reuse them across pages.
- **Control your home.** Use physical buttons for lights, media, heating and other devices through Homey, Home Assistant or MQTT. Use live readings for weather, energy and other information at a glance.
- **Manage your panel.** Install ButtonPlus-Studio over USB and make a backup first. Use Studio for signed firmware updates and Desktop for USB recovery.

## Choose a Studio edition

| Edition | What it provides |
| --- | --- |
| **Button+ Studio Desktop** | Standalone editor, local MQTT, USB setup and recovery on macOS (Apple Silicon) and Windows (x64). It can also connect to Homey or Home Assistant. |
| **Button+ Studio for Homey** | Editor, panel control, Homey device capabilities and Flows. |
| **Button+ Studio for Home Assistant** | A native integration with an editor in the sidebar and Home Assistant entities for live values and button actions. |

## Hardware and acknowledgements

Thanks to the makers of [Button+](https://button.plus/) for creating the modular hardware, tactile buttons and displays that Studio builds on. Visit their website for the original hardware, accessories, manufacturer firmware and support.

ButtonPlus-Studio is alternative software for **Button+ V2** and **Button+ V1 with the V1 to V2 Base PCB Upgrade**. An original V1 main display on the upgraded board requires ButtonPlus-Studio firmware **0.3.236 or newer**. [V1 to V2 upgrade board](https://button.plus/product/12)

Thanks also to the Homey, Home Assistant and open-source projects that Studio uses. The app lists bundled components and their notices under **Info → Libraries and licenses**. See the [third-party notices](THIRD_PARTY_NOTICES.md) for bundled components and source references.

## Beta updates and support

[Update Studio or your panel firmware](Docs/INSTALLATIE-DETAILS.md#updates) · [Restore a backup](Docs/INSTALLATIE-DETAILS.md#herstel) · [Report an issue](https://github.com/matiediep/buttonplus-studio/issues)

Each release lists supported versions and tested combinations. Open **Info** in Studio for the built-in guides.

## Source and development

This repository contains the source for [Button+ Studio Desktop](standalone-studio/), [Button+ Studio for Homey](homey-app/), [Button+ Studio for Home Assistant](home-assistant-studio/native/) and [ButtonPlus-Studio firmware](native-v2/). See the [maintainer guide](Docs/MAINTAINING.md) for build and release instructions.

## License

Button+ Studio project code is licensed under the [GNU General Public License version 3 only](LICENSE) (`GPL-3.0-only`). This covers the project code for Desktop, Homey, Home Assistant and ButtonPlus-Studio firmware. Bundled libraries, tools, fonts and other third-party material retain their own terms. See the [third-party notices](THIRD_PARTY_NOTICES.md) for attribution and component licenses.
