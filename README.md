<div align="center">

# DBD MAP
### BY PLUG56

**Dead by Daylight map callouts, right on your screen.**

[Download for Windows](https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/latest) · [Source downloads](https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/latest)

</div>

![In-game map overlay](in-game.png)

## Keep your callouts in view

A standalone Windows overlay that recognizes the map name on screen and displays the matching callout image.

- **Automatic map detection** — pauses after a match; Close & Detect clears the map and resumes scanning.
- **Direct Hens image updates** — checks [Hens callouts](https://hens333.com/callouts/) on launch and every 30 minutes, downloading new or changed Classic images.
- **Offline map cache** — keeps the last complete pack if an update fails. First use requires internet.
- **Drag to position** — move the map in the visual preview and adjust its size and opacity.
- **Custom hotkeys** — configure Scan and Close & Detect, with shortcut hints above the map.
- **System tray** — minimize or close the main window to hide it; use the tray icon to restore it or Exit to quit.
- **Optional Windows startup** — enable it in Settings.

## Quick start

1. Open the [latest release](https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/latest).
2. Download **DBD.Map.By.Plug56.exe** and open it.
3. Let the app sync its map images, then launch Dead by Daylight.
4. Check the capture window and scan regions in Settings. They should cover the on-screen map name.
5. Drag the overlay preview to your preferred position and set your hotkeys.

Default shortcuts: **Ctrl+O** to scan, **Ctrl+X** to close the map and resume auto detection. Saved settings are preserved when updating.

To update the app, choose **Exit** from its tray menu before opening the new executable.

### Detection settings

![Example scan region settings](detection-settings.png)

The screenshot is an example. Adjust scan regions to your resolution and map-name position.

## Requirements

- Windows x64 with Microsoft Edge WebView2 Runtime.
- Internet access for the initial map sync and subsequent image updates.

## Source code

The complete modified app source is attached to each release as **DBD-Map-By-Plug56-vVERSION-source.zip**. Use that named archive; GitHub's automatic source archives contain this repository's landing-page files. Build instructions are included in the app source archive.

## Credits & license

Based on [DBD Toolbox by ExeQOrg](https://github.com/ExeQOrg/dbd-toolbox). Application source is distributed under **GPL-3.0**.

Map artwork by **Lethia and diesermerlin**, provided through [Hens callouts](https://hens333.com/callouts/). Artwork credits are separate from the application code license.

Independent fan project. Not affiliated with Hens or Behaviour Interactive.
