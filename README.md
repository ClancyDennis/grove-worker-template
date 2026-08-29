# Grove Worker Template

> **TurtleBoss** — a recursive, skill-native agent kernel — lives in [turtleboss/](turtleboss/). See its [README](turtleboss/README.md) and [DESIGN.md](turtleboss/DESIGN.md).

A multi-language workspace template for Grove workers. This repository provides organized workspaces for different programming languages with environment management best practices.

## Quick Start

Choose your language workspace and follow the setup instructions:

| Language | Workspace | Environment Tool |
|----------|-----------|------------------|
| Node.js  | [node/](node/) | [nvm](https://github.com/nvm-sh/nvm) |
| Python   | [python/](python/) | [venv](https://docs.python.org/3/library/venv.html) / [pyenv](https://github.com/pyenv/pyenv) |
| Rust     | [rust/](rust/) | [rustup](https://rustup.rs/) |
| Go       | [go/](go/) | [Go modules](https://go.dev/doc/modules) |
| Shell    | [scripts/](scripts/) | bash |

## Directory Structure

```
grove-worker-template/
├── node/           # Node.js workspace (use nvm)
├── python/         # Python workspace (use venv)
├── rust/           # Rust workspace (use rustup)
├── go/             # Go workspace (use go modules)
├── scripts/        # Shell scripts and utilities
└── shared/         # Shared configuration and data
    ├── config/     # Environment templates
    └── data/       # Shared data files
```

## Environment Management Philosophy

**Always isolate your development environments.** This prevents version conflicts and makes your setup reproducible.

### Why Use Environment Managers?

- **Reproducibility**: Pin exact versions for consistent behavior
- **Isolation**: Project dependencies don't conflict
- **Collaboration**: Team members use identical setups
- **Clean System**: Your global system stays clean

### Recommended Tools

| Tool | Purpose | Install |
|------|---------|---------|
| **nvm** | Node.js version management | `curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh \| bash` |
| **pyenv** | Python version management | `curl https://pyenv.run \| bash` |
| **venv** | Python virtual environments | Built into Python 3.3+ |
| **rustup** | Rust toolchain management | `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \| sh` |

## Universal Setup

Run the setup script to initialize all workspaces:

```bash
./scripts/setup.sh
```

Or set up individual workspaces:

```bash
# Node.js
cd node && nvm use && npm install

# Python
cd python && python -m venv venv && source venv/bin/activate && pip install -r requirements.txt

# Rust
cd rust && cargo build

# Go
cd go && go mod download
```

## Shared Resources

The `shared/` directory contains resources used across all workspaces:

- `shared/config/.env.example` - Template for environment variables
- `shared/data/` - Shared data files

Copy `.env.example` to `.env` and fill in your values:

```bash
cp shared/config/.env.example .env
```

## Contributing

1. Create a feature branch
2. Work in the appropriate language workspace
3. Test your changes
4. Submit a pull request

## License

MIT License - See LICENSE file for details
