# Python Workspace

This workspace is for Python development. **Always use a virtual environment** to isolate your dependencies.

## Setup with venv (Recommended)

### 1. Create a virtual environment

```bash
# Create venv in the python/ directory
python3 -m venv venv
```

### 2. Activate the virtual environment

```bash
# Linux/macOS
source venv/bin/activate

# Windows (Command Prompt)
venv\Scripts\activate.bat

# Windows (PowerShell)
venv\Scripts\Activate.ps1
```

You'll see `(venv)` in your prompt when activated.

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Deactivate when done

```bash
deactivate
```

## Alternative: Setup with pyenv

For managing multiple Python versions:

### 1. Install pyenv

```bash
# Install pyenv
curl https://pyenv.run | bash

# Add to ~/.bashrc or ~/.zshrc:
export PYENV_ROOT="$HOME/.pyenv"
export PATH="$PYENV_ROOT/bin:$PATH"
eval "$(pyenv init -)"
eval "$(pyenv virtualenv-init -)"
```

### 2. Install and use Python version

```bash
# Install Python version from .python-version
pyenv install

# Verify
python --version
```

## Quick Reference

| Command | Description |
|---------|-------------|
| `python -m venv venv` | Create virtual environment |
| `source venv/bin/activate` | Activate venv (Linux/macOS) |
| `deactivate` | Deactivate venv |
| `pip install -r requirements.txt` | Install dependencies |
| `pip freeze > requirements.txt` | Export dependencies |
| `pip install -e .` | Install package in dev mode |

## Project Structure

```
python/
├── README.md           # This file
├── requirements.txt    # pip dependencies
├── pyproject.toml      # Modern Python project config
├── .python-version     # pyenv version specification
└── src/
    └── __init__.py     # Package initialization
```

## Modern Python: pyproject.toml

This project uses `pyproject.toml` for configuration. Install in development mode:

```bash
pip install -e ".[dev]"
```

## Tips

- **Always activate venv**: Run `source venv/bin/activate` before working
- **Pin versions**: Use `pip freeze > requirements.txt` to lock versions
- **Use `.python-version`**: Commit this file for pyenv users
- **Don't commit venv/**: It's in `.gitignore` for a reason
- **Use `pip-tools`**: For better dependency management: `pip-compile requirements.in`

## Common Issues

### "python not found"
Use `python3` instead of `python`, or ensure your venv is activated.

### Dependencies conflict
Delete and recreate the venv:
```bash
rm -rf venv
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### pyenv version not installing
Install build dependencies first:
```bash
# Ubuntu/Debian
sudo apt-get install -y make build-essential libssl-dev zlib1g-dev \
  libbz2-dev libreadline-dev libsqlite3-dev wget curl llvm \
  libncursesw5-dev xz-utils tk-dev libxml2-dev libxmlsec1-dev libffi-dev liblzma-dev
```
