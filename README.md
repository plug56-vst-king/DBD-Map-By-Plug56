<div align="center">
  <img src="App/plug56-logo-transparent.png" width="270" alt="DBD Map By Plug56 logo">

# DBD Map By Plug56

**Your Dead by Daylight callouts, right where you need them.**

A lightweight Windows overlay that detects your map and brings Hens callouts into view.

[Download for Windows](https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/latest) - [Getting started](#getting-started) - [Source & credits](#source-and-credits)

</div>

---

## Built for the match

- **Automatic map detection** - reads the map name on screen and opens the matching callout.
- **Hens callouts** - checks for updated map images when the app starts; previously downloaded maps remain available offline.
- **English and Thai interface** - switch the app language from Settings or the first-launch guide.
- **Guided first launch** - a short quick start explains the required game display mode and language.
- **Your screen, your setup** - move and resize the overlay, adjust opacity, and set your own hotkeys.
- **Visual detection setup** - draw scan regions over a game capture or a screenshot.
- **Quiet background use** - runs in the system tray, with optional Windows startup and update notifications.

<img src="in-game.png" alt="Map overlay shown in Dead by Daylight" width="100%">

## Getting started

1. Download **DBD.Map.By.Plug56.exe** from the [latest release](https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/latest).
2. Open the app and allow the initial map sync to finish. The quick start guide opens on first launch. Start Dead by Daylight in **Windowed Fullscreen** with **English** game text.
3. Under **Settings - Detect**, capture the game or load a screenshot and place the scan boxes over the map name.
4. Under **Settings - Overlay**, position the map and adjust its size and opacity.

Default shortcuts: **Ctrl + O** scans; **Ctrl + X** closes the map and resumes detection. You can change both in Settings.

### Updating

Choose **Exit** from the tray, then replace the executable in its existing folder. Your saved settings stay in place.

## A closer look

| Overlay and hotkeys | Visual detection setup |
| :---: | :---: |
| ![Overlay and hotkey settings](settings-overview.png) | ![Detection region editor](region-editor.png) |

## Requirements

- Windows 64-bit and Microsoft Edge WebView2 Runtime.
- Internet for the first map sync and later map updates.
- **Windowed Fullscreen only** - set the game display mode to Windowed Fullscreen (borderless). Exclusive fullscreen and windowed mode cannot be captured.
- **English game text only** - map names are read in English. If the game is set to Thai, change the in-game text language to English; Thai map names are not detected.

## Source and credits

The application source is in [`App/`](App/). To build, run `npm install` followed by `npm run tauri build` from that folder. Release snapshots are available from the [releases page](https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases).

Based on [DBD Toolbox](https://github.com/ExeQOrg/dbd-toolbox), licensed under [GPL-3.0](LICENSE). Callout artwork by Lethia and diesermerlin, provided via [Hens](https://hens333.com/callouts/); artwork credits are separate from the software licence.

Independent fan project. Not affiliated with Behaviour Interactive or Hens.
