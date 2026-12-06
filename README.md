# LG – Defect Shield: QA Automation

QA automation framework for the LG Defect Shield project.
It covers **UI (Playwright)**, **API**, **Database** and **Performance** testing, plus **manual** test cases, all in **Python + pytest**.

---

## 1. Folder structure

```
LG - Defect Shield/
├── tests/
│   ├── ui/            ← Playwright browser tests
│   ├── api/           ← API tests (requests)
│   ├── db/            ← Database tests
│   └── performance/   ← Load tests (Locust, added later)
├── pages/             ← Page Objects: one file per screen (buttons, fields, actions)
├── utils/             ← Helper code (API client, DB connection, config loader)
├── test_data/         ← Test input data (JSON / CSV)
├── manual/            ← Manual test cases and bug notes
├── .env.example       ← Template for URLs/credentials (copy to .env, never commit .env)
├── .gitignore         ← Files Git must NOT upload
├── requirements.txt   ← Python libraries this project needs
├── pytest.ini         ← pytest settings (test folders, markers)
└── README.md          ← This file
```

> **Why the `.gitkeep` files?** Git does not track empty folders. An empty `.gitkeep` file keeps a folder in the repo until real files are added to it.

---

## 2. Setup log (what we did, step by step)

### Step 0: Checked the laptop
Ran in the VS Code terminal:
```powershell
python --version; pip --version; git --version; node --version; code --version
pip list | Select-String "playwright|pytest|requests"
```
Result: Python 3.14, pip, Node 24, VS Code, Playwright, pytest, pytest-playwright and requests were installed. **Git was missing.**

### Step 1: Installed Git
```powershell
winget install --id Git.Git -e --source winget
```
Then restarted VS Code (the terminal only sees new tools after a restart) and checked:
```powershell
git --version
```

### Step 2: Told Git who I am (one time per laptop)
```powershell
git config --global user.name "<your GitHub username>"
git config --global user.email "<email used on GitHub>"
git config --global init.defaultBranch main
git config --global --list      # check settings (press q to exit the pager)
```
- `--global` = the setting applies to all projects on this laptop.
- The email must match the GitHub account, so that commits are linked to the profile.

### Step 3: Made the folder a repo and created a virtual environment
```powershell
git init                          # folder becomes a Git repository (creates hidden .git folder)
python -m venv .venv              # private box of libraries for this project
.\.venv\Scripts\Activate.ps1      # use the venv; terminal shows (.venv)
git status                        # see what Git sees
```
If activation fails with *"running scripts is disabled"*:
```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

### Step 4: Created the framework structure
Created the folders and the config files listed in section 1.

### Step 5: Installed project libraries into the venv
```powershell
pip install -r requirements.txt   # installs everything in requirements.txt into .venv
playwright install                # downloads Chromium, Firefox and WebKit for Playwright
```

### Step 6: First commit
```powershell
git add .                                          # stage all files (green in git status)
git commit -m "Initial QA automation framework setup"
git log --oneline                                  # see the commit history
```
- `git commit` without `-m` opens a text editor (the `COMMIT_EDITMSG` file) for the message. Using `-m "message"` is simpler.

### Step 7: Push to GitHub *(next)*

---

## 3. How to run tests

Always activate the venv first: `.\.venv\Scripts\Activate.ps1`

| What | Command |
|---|---|
| All tests | `pytest` |
| Only UI tests | `pytest tests/ui` |
| Only API tests | `pytest -m api` |
| UI tests with a visible browser | `pytest tests/ui --headed` |
| HTML report | `pytest --html=reports/report.html` |

---

## 4. Daily Git workflow

```powershell
git status                        # what changed?
git add .                         # stage all changes (put them in the "box")
git commit -m "Add login tests"   # save a snapshot with a message
git push                          # upload to GitHub
git pull                          # download latest changes from GitHub
```

---

## 5. Glossary (terms for SDET beginners)

| Term | Meaning |
|---|---|
| **Repository (repo)** | A project folder tracked by Git |
| **Git** | Tool on your laptop that records every change |
| **GitHub** | Website that stores a copy of your repo online |
| **Commit** | A saved snapshot of your work with a message |
| **Push / Pull** | Upload to / download from GitHub |
| **Branch** | A separate line of work; `main` is the primary one |
| **Terminal** | Window where you type commands |
| **pip** | Python's package installer |
| **venv** | A private set of libraries for one project |
| **pytest** | Runs test files and reports pass/fail |
| **Playwright** | Library that controls a browser for UI testing |
| **requests** | Library for calling APIs from Python (like Postman in code) |
| **Page Object** | A class that holds one screen's locators and actions, reused by many tests |
| **Fixture** | Reusable setup code pytest gives to tests (e.g. an open browser page) |
| **Marker** | A tag on a test (`@pytest.mark.api`) to run groups of tests |
| **.env file** | Local file with URLs/passwords; never uploaded to GitHub |
| **Pager** | Scrolling viewer Git opens for long output; press `q` to quit |
| **CI/CD** | Running tests automatically on every code change (e.g. GitHub Actions) |
