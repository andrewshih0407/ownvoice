# OwnVoice phone app (Expo)

A simple conversation app for slurred (dysarthric) speech: speak, see it in large text, show it or have the phone say it.
Screens follow `app/screens/*.png`. Screenshots from the Android emulator are in `screenshots/`.

## Run it on this PC

1. Start the speech server (from the repo root): `py -3.11 backend/app.py` (port 7860).
2. Start the emulator: `%LOCALAPPDATA%\Android\Sdk\emulator\emulator.exe -avd ownvoice_pixel -gpu host -allow-host-audio -memory 2048`
3. In `mobile/`: `npx expo start --android` (opens the app in Expo Go).

The app talks to `http://10.0.2.2:7860`, which is this computer as seen from the emulator. On a real phone, set
the computer's LAN address in Settings → Speech server.

## What works

- Talk: record, `POST /transcribe` (`models=tuned`; "Them" uses `base` when `/models` offers it), large text, Show (with Flip), Say it (system voice).
- Tap a word to fix it. Fixes are saved on the phone; "You used before" lists your earlier fixes for that word.
- Phrases: tap to say, hold to show, add / edit / delete / reorder.
- Personal voice setup: 30 everyday sentences, recorded as WAV in the app's documents folder, play back / redo.
- First-run guide (3 screens), How to use, Settings (speech language, app language zh-TW / en, text size, high contrast, server URL + test).

## Not done

- "Make my personal model" is a disabled "coming soon" step. Nothing is trained, and recordings never leave the phone.
- Word alternatives come only from your own past fixes. The server does not return alternatives.
- Speech recognition runs on the server, not on the phone.
- Runs in Expo Go only. There is no standalone APK yet (`npx expo run:android` or EAS would build one).
