# Run PashuBreed-AI locally from GitHub

A fresh clone runs with Node.js, Python, and SQLite. You don't need PostgreSQL, raw datasets, a GPU, or the author's local database. The trained ONNX model is the only required app artifact downloaded separately.

## Fresh clone: Windows PowerShell

Install Git, Node.js 22 with npm, and Python 3.11. The steps assume `python` points to that installation. After cloning, run all commands from the repository root in the same PowerShell session.

### 1. Clone and install dependencies

If you already cloned the repository, skip the first two commands.

```powershell
git clone "https://github.com/MayurK-92/Pashubreed-AI.git" pashubreed-ai
cd pashubreed-ai

python -m venv .venv
$projectPython = ".\.venv\Scripts\python.exe"

& $projectPython -c "import pathlib, subprocess, sys, tomllib; deps = tomllib.loads(pathlib.Path('backend/pyproject.toml').read_text(encoding='utf-8'))['project']['dependencies']; subprocess.check_call([sys.executable, '-m', 'pip', 'install', *deps])"

npm.cmd --prefix frontend ci
```

The Python command installs the runtime dependencies from [pyproject.toml](../backend/pyproject.toml) without activating the virtual environment.

### 2. Download and verify the model

Download the pinned ONNX export and verify its checksum. No training is needed.

```powershell
curl.exe --fail --location "https://huggingface.co/MayurK92x/pashubreed-ai/resolve/b80658a071623c4268710fc843b0f7eb89552986/model.onnx" --output "backend/models/model.onnx"
if ($LASTEXITCODE -ne 0) { throw "Model download failed." }

$expected = "a93e39320d15dca304dc616f785015fafa07dc3a2f5e421f2bd17de489d2c569"
if ((Get-FileHash "backend/models/model.onnx" -Algorithm SHA256).Hash -ne $expected) {
    throw "Model checksum mismatch. Do not start the app with this download."
}
```

### 3. Build the UI, create the first admin, and start the app

```powershell
npm.cmd --prefix frontend run build
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }

# Use local SQLite and allow login over localhost HTTP.
Remove-Item Env:DATABASE_URL, Env:AUTH_DB_PATH -ErrorAction SilentlyContinue
$env:AUTH_SECURE_COOKIE = "0"
$env:PYTHONPATH = "backend"

& $projectPython -m app.provision_admin
if ($LASTEXITCODE -ne 0) { throw "Administrator provisioning failed." }

& $projectPython -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 7860
```

Enter an administrator username and a password of at least 12 characters when prompted. Provisioning creates the local SQLite database at `backend/private/auth.sqlite3`. You only need to provision once. To restart from a new terminal, go to the repository root, set `$projectPython` again, and run the Uvicorn command with the same database settings. Stop the server with `Ctrl+C`.

### 4. Verify and try a scan

1. Open [the health endpoint](http://127.0.0.1:7860/api/health). Check that `status` is `ok` and `model_version` is not `not-loaded`.
2. Open [the app](http://127.0.0.1:7860/) and sign in with the admin credentials.
3. In **Users**, select **Add User** to create a field worker. Sign out, then sign in as that worker.
4. Open **Capture or Upload**, upload a cattle or buffalo photo, and select **Identify breed**.

## macOS and Linux

Follow the same steps using `.venv/bin/python` instead of `& $projectPython`, `npm` instead of `npm.cmd`, and `curl` instead of `curl.exe`. Stop if an install, download, build, or provisioning command fails. Compare the model hash from `shasum -a 256 backend/models/model.onnx` on macOS or `sha256sum backend/models/model.onnx` on Linux with the expected hash above.

For the SQLite setup in a Bash-compatible shell:

```bash
unset DATABASE_URL AUTH_DB_PATH
export AUTH_SECURE_COOKIE=0 PYTHONPATH=backend
.venv/bin/python -m app.provision_admin
.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 7860
```
