<p align="center">
  <img src="https://raw.githubusercontent.com/carmanspb/k2-unlocked/main/assets/banner.png" alt="K2 Unlocked" width="830">
</p>

<p align="center">
  <a href="https://github.com/carmanspb/k2-unlocked-fluidd/releases/latest"><img alt="K2 Fluidd stable release" src="https://img.shields.io/github/v/release/carmanspb/k2-unlocked-fluidd?filter=%21%2A-%2A&amp;label=K2%20stable&amp;color=238636"></a>
  &ensp;
  <a href="LICENSE"><img alt="License GPL-3.0" src="https://img.shields.io/badge/License-GPL--3.0-0969DA?style=flat"></a>
  &ensp;
  <a href="https://github.com/sponsors/carmanspb"><img alt="Sponsor on GitHub" src="https://img.shields.io/badge/Sponsor%20Me!-white?style=social&amp;logo=github"></a>
  &ensp;
  <a href="https://ko-fi.com/k2unlocked"><img alt="Support K2 Unlocked on Ko-fi" src="https://img.shields.io/badge/Ko--fi-white?logo=kofi&amp;logoColor=F16061&amp;style=social"></a>
</p>

<h4 align="center">
  <a href="https://k2unlocked.org/install.html"><strong>Get K2 Unlocked</strong></a> &middot;
  <a href="https://k2unlocked.org/features/fluidd/index.html">Fluidd features</a> &middot;
  <a href="https://k2unlocked.org/features/performance-comparisons/index.html">Performance</a> &middot;
  <a href="https://k2unlocked.org/want-to-help.html">Contributing</a>
</h4>

### K2 Unlocked Fluidd

K2 Fluidd brings [upstream Fluidd](https://github.com/fluidd-core/fluidd)
to K2 Unlocked.

See the [K2 Fluidd feature guide](https://k2unlocked.org/features/fluidd/index.html)
([Markdown source](https://github.com/carmanspb/k2-unlocked/blob/main/site/content/features/07-fluidd/overview.md)).

## K2 integration

Fluidd connects to Klipper through Moonraker. The Creality Filament System (CFS) dashboard card follows the [K2 Unlocked Mainsail layout](https://github.com/carmanspb/k2-unlocked-mainsail/pull/1), with a separate spool holder, selectors for up to four CFS boxes, live slot colors, and a nozzle icon on the loaded spool. The Fluidd card uses the same CFS API as Mainsail for load, unload, per-slot RFID refresh, and profile editing. The card appears when Klipper reports CFS API version 1.

- [K2 Unlocked Klipper](https://github.com/carmanspb/k2-unlocked-klipper) owns CFS state, print interlocks, motion, and recovery.
- [K2 Unlocked Moonraker](https://github.com/carmanspb/k2-unlocked-moonraker) forwards CFS requests and live printer status.
- [K2 Unlocked Config](https://github.com/carmanspb/k2-unlocked-config) owns printer profiles and G-code macros.

## License and credits

This fork is distributed under the [GNU General Public License version 3](LICENSE). Fluidd was created by Craig Bassett and is maintained by the [Fluidd team and contributors](https://github.com/fluidd-core/fluidd/graphs/contributors). It relies on [Klipper](https://github.com/Klipper3d/klipper) and [Moonraker](https://github.com/Arksine/moonraker).

## Affiliation

K2 Unlocked is an independent open-source project for Creality K2 printers.
Creality has no affiliation with K2 Unlocked and does not endorse it.
K2 Unlocked does not bundle proprietary Creality code, scripts, or binaries.
The printer's controllers and MCUs continue to run the Creality firmware already installed on them.
