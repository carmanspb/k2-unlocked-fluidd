# K2 Unlocked Fluidd

The Fluidd web interface adapted for [K2 Unlocked](https://github.com/carmanspb/k2-unlocked), a community software distribution for Creality K2 printers. This fork is based on [upstream Fluidd](https://github.com/fluidd-core/fluidd).

## K2 integration

Fluidd connects to Klipper through Moonraker. The Creality Filament System (CFS) dashboard card follows the [K2 Unlocked Mainsail layout](https://github.com/carmanspb/k2-unlocked-mainsail/pull/1), with a separate spool holder, selectors for up to four CFS boxes, live slot colors, and a nozzle icon on the loaded spool. The Fluidd card uses the same CFS API as Mainsail for load, unload, per-slot RFID refresh, and profile editing. The card appears when Klipper reports CFS API version 1.

- [K2 Unlocked Klipper](https://github.com/carmanspb/k2-unlocked-klipper) owns CFS state, print interlocks, motion, and recovery.
- [K2 Unlocked Moonraker](https://github.com/carmanspb/k2-unlocked-moonraker) forwards CFS requests and live printer status.
- [K2 Unlocked Config](https://github.com/carmanspb/k2-unlocked-config) owns printer profiles and G-code macros.

## Development

Use the Node.js and pnpm versions declared in [package.json](package.json). Run `pnpm install --frozen-lockfile` to install dependencies, `pnpm dev` to start the development server, and `pnpm build` to build Fluidd. See the [Fluidd documentation](https://docs.fluidd.xyz/) for standard setup and configuration, and [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidance.

## License and credits

This fork is distributed under the [GNU General Public License version 3](LICENSE). Fluidd was created by Craig Bassett and is maintained by the [Fluidd team and contributors](https://github.com/fluidd-core/fluidd/graphs/contributors). It relies on [Klipper](https://github.com/Klipper3d/klipper) and [Moonraker](https://github.com/Arksine/moonraker).
