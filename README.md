<h1 align="center">tgdiff</h1>
<p align="center">
  <img src="img/icon-readme.png" alt="tgdiff icon" width="160">
</p>
<p align="center">Compare text with ease.</p>

<p align="center">
  <img src="img/screenshot.svg" alt="tgdiff screenshot" width="800">
</p>

## Usage

```sh
task              # build and open the desktop app
task test         # unit, integration and e2e tests
task package      # build the app bundle (.app, .dmg, ...)
```

## Install on macOS with Homebrew

```sh
brew tap tgotwig/tgdiff
brew trust tgotwig/tgdiff
brew install --cask tgdiff
```

The app is ad-hoc signed and not notarized, so macOS blocks its first launch.
After trying to open `tgdiff`:

1. Open **System Settings > Privacy & Security**.
2. Click **Open Anyway** for `tgdiff`.
3. Launch `tgdiff` again.

This approval is required after every reinstall or upgrade.

Releases support Apple Silicon and Intel Macs.
