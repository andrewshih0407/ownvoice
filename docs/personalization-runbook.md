# Running the personalization experiment on a GPU PC (with a Claude agent)

This runs `src/personalize.py` (per-patient LoRA adaptation on MDSC) end to end on a single
NVIDIA GPU, with a Claude Code agent watching it, fixing crashes and writing up results.
Written for an RTX 3060 (12 GB) on Windows; Linux notes are inline.

Expected time: about 20 hours for all three stages (estimate, not yet measured on a 3060).

## Part 1: what you do (about 15 minutes)

### 1. Prepare the PC

- **Turn off sleep.** Windows: Settings → System → Power & battery → Screen and sleep → set
  "When plugged in, put my device to sleep after" to **Never**. A sleeping PC stops training.
- **Install Git for Windows** from https://git-scm.com/download/win (default options). Claude
  Code on Windows needs it.
- **Install Python 3.11 or 3.12** from https://www.python.org/downloads/ if `python --version`
  doesn't work. Tick "Add python.exe to PATH" in the installer.
- **NVIDIA driver:** `nvidia-smi` in PowerShell should print the GPU. If not, install the latest
  driver from nvidia.com.

### 2. Copy the data onto the PC

The MDSC corpus is not in the repo (licence: CC BY-NC 4.0, never upload or redistribute it).
Copy these three files from the Mac (USB stick or a private transfer) into `C:\ownvoice-data\`:

```
Uncontrol.zip
Control.zip
Intelligibility.xlsx
```

### 3. Clone the repo

Open **PowerShell** (Start menu → type "PowerShell" → Enter). Then:

```powershell
mkdir C:\work
cd C:\work
git clone https://github.com/Alex-duh/ownvoice
cd ownvoice
git checkout feat/personalize
```

Linux: open a terminal and use `~/work` instead of `C:\work`.

### 4. Install and start Claude Code

```powershell
irm https://claude.ai/install.ps1 | iex
```

If that fails, install Node.js from https://nodejs.org and run
`npm install -g @anthropic-ai/claude-code`. Linux: `curl -fsSL https://claude.ai/install.sh | bash`.

Close and reopen PowerShell, then:

```powershell
cd C:\work\ownvoice
claude --model sonnet
```

Log in when it asks. Press **Shift+Tab** until the mode shown at the bottom lets it run commands
without asking each time (auto mode), or approve prompts as they appear for the first few minutes.

### 5. Hand over

Type this into Claude and press Enter:

```
Read docs/personalization-runbook.md, Part 2, and carry it out.
```

You can leave. Check progress any time by opening `docs\personalization-log.md` or by asking the
Claude window "status?".

When the log says **ALL STAGES DONE**, the results are in `docs\personalization-log.md` and
`runs\personalize\summary.json`.

## Part 2: instructions for the agent

You are running a pre-registered ML experiment unattended on this PC. Work autonomously.
**Keep cost low:** run long jobs in the background and wait for them to exit; never check more
often than every 30 minutes.

### Setup

1. You are in the repo on branch `feat/personalize`. Confirm with `git status`.
2. Install CUDA torch **first**, then the rest (the CPU wheel in requirements.txt must not win):
   ```
   pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu124
   pip install -r requirements.txt peft
   ```
   `python -c "import torch; print(torch.cuda.is_available())"` must print `True`.
3. `huggingface-cli download anonymous6623/ownvoice-asr --local-dir runs/asr_v1`
4. Unzip `C:\ownvoice-data\Uncontrol.zip` and `Control.zip` so that
   `data/mdsc/extracted/Uncontrol` and `data/mdsc/extracted/Control` exist (flatten any extra
   top-level folder). Copy `Intelligibility.xlsx` to `data/mdsc/Intelligibility.xlsx`.
   Check: 21 dysarthric speakers (DF*/DM*) and 25 controls.
5. From `src/`: `python test_personalize.py`, `python test_metrics.py`, `python test_real_cv.py`,
   then `python personalize.py --smoke`. All must pass before continuing.

### Free up the GPU and memory

The owner will not use this PC while it trains. Before stage 1, and again if you hit
out-of-memory:

- Run `nvidia-smi` and list processes using GPU memory. Close any **user application** that is
  using the GPU or lots of RAM (games, launchers like Steam/Epic, Discord, OneDrive, Teams,
  Spotify, Adobe, other Python processes that aren't this experiment).
- **Keep running:** this terminal, Claude Code, and **Chrome**.
- **Never kill** Windows system processes or services (anything under `C:\Windows\`, `explorer.exe`,
  `dwm.exe`, `csrss`, `svchost`, `lsass`, `winlogon`, antivirus, NVIDIA driver services). Killing
  these can crash or lock the PC, which would stop the run. When unsure, leave it running.
- Close apps gracefully first (`Stop-Process -Name <name>` without `-Force`); use `-Force` only
  for a user app that won't close. Write down what you closed in the log.

### Runs

From `src/`, each command in the background; start the next when the previous one exits. Save
console output to `runs/logs/stageN.log`.

```
# Stage 1: headline (tuning, then K 0/10/40/160 and the other-patient control, seed 0)
python personalize.py
python personalize.py --summarize

# Stage 2: full curve, 3 seeds (skips everything stage 1 already did)
python personalize.py --ks 10 20 40 80 160 --seeds 0 1 2
python personalize.py --summarize

# Stage 3: stock Whisper as the base instead of OwnVoice (lr = the "lr" value in runs/personalize/summary.json)
python personalize.py --base openai/whisper-small --out ../runs/personalize_stock --ks 40 --seeds 0 1 2 --no-control --lr <lr>
python summarize_personalize.py ../runs/personalize_stock/preds.jsonl
```

**Timing check:** after the first `own40` line of stage 1, note its seconds. If it's over 360 s,
run stage 2 with `--seeds 0 1` instead, and record that.

### Rules (do not break)

- **The methodology is pre-registered** in the `personalize.py` docstring. Do NOT change the test
  clips, the enrollment filtering, the tuning patients, the lr choice rule, the K values beyond
  those listed, the LoRA settings, the decoding settings, or the analysis. Never rerun a
  condition to get a better number.
- **You may fix what stops a run:** install/environment problems, out-of-memory (restart with
  `--batch-size 4`, which only changes memory use), paths, a crash bug. Runs resume
  automatically, so restarting the same command is safe. Keep code fixes minimal and commit them
  locally on `feat/personalize`, saying what broke and why the fix doesn't change results.
- **Never push.** Never `git reset --hard`, force anything, or delete `runs/`.
- If something would need a methodology change, stop that stage, write it down, and continue
  with what you can.
- Never upload MDSC audio or transcripts anywhere.

### Documentation (update as you go)

Keep `docs/personalization-log.md` (do not commit it):

- **Top:** a short plain-English summary you keep current: headline K40 vs K0 for CER and STER
  (patients better/worse, p, Holm p), the own-vs-other-patient control, and whether stage 3
  changes the picture. Quote numbers exactly as printed; don't interpret beyond them. Caveats:
  closed-vocabulary smart-home commands, likely one recording session per patient, 20 test clips
  per patient, tuning patients excluded from the headline.
- **Setup:** GPU, driver, torch version, git commit, absolute dates and times.
- **Per stage:** start and end time, seconds per run, processes closed, errors and fixes, and the
  full tables printed by `--summarize`, pasted verbatim.
- When everything is finished, put **ALL STAGES DONE** on the first line.

## Part 3: stage 4, adapters on Andrew's fold models (agent)

Pre-registration: `docs/prereg-2026-11-29-personalize-on-folds.md`. Read it first. Same rules as
Part 2. Start only after stages 1–3 are done.

1. `git pull` on `feat/personalize` (this adds `--fold-models`). Rerun `python test_personalize.py`.
2. The owner puts Andrew's CV run folder on this PC (from Google Drive). It must contain
   `folds.json` and `fold0/model` … `fold3/model`, each with `config.json` and
   `model.safetensors`. Check every fold folder before starting; if Andrew gave a SHA-256 for a
   file, verify it (`certutil -hashfile <file> SHA256` in PowerShell).
3. From `src/`, in the background:
   ```
   python personalize.py --fold-models <that folder> --out ../runs/personalize_folds
   python personalize.py --summarize --out ../runs/personalize_folds
   ```
   Then, if time allows: the same first command with `--ks 10 40 160 --seeds 0 1 2`, and summarize again.
4. **Positive control before anything else:** after the first patients' `k0` lines, compare the
   mean k0 CER with Andrew's 0.159 (over all 21 patients when complete). If it is off by more
   than 0.02, stop and write down the mismatch; don't interpret adapter results.
5. Log it in `docs/personalization-log.md` under "Stage 4", same format as before.
