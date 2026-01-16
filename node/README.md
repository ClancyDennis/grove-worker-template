# Node.js Workspace

This workspace is for Node.js development. **Always use nvm** to manage your Node.js version.

## Setup with nvm

### 1. Install nvm (if not installed)

```bash
# Install nvm
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash

# Reload shell
source ~/.bashrc  # or ~/.zshrc
```

### 2. Use the correct Node version

```bash
# Install and use the version specified in .nvmrc
nvm install
nvm use

# Verify
node --version
```

### 3. Install dependencies

```bash
npm install
```

## Quick Reference

| Command | Description |
|---------|-------------|
| `nvm install` | Install Node version from .nvmrc |
| `nvm use` | Switch to Node version from .nvmrc |
| `nvm ls` | List installed Node versions |
| `nvm ls-remote --lts` | List available LTS versions |
| `nvm alias default <version>` | Set default Node version |

## Automatic Version Switching

Add this to your `~/.bashrc` or `~/.zshrc` to auto-switch Node versions when entering directories:

```bash
# Auto-switch Node version on cd (for bash)
cdnvm() {
    cd "$@" || return
    if [[ -f .nvmrc && -r .nvmrc ]]; then
        nvm use
    fi
}
alias cd='cdnvm'
```

For Zsh with Oh My Zsh, the nvm plugin handles this automatically:

```bash
plugins=(... nvm)
```

## Project Structure

```
node/
├── README.md       # This file
├── package.json    # Dependencies and scripts
├── .nvmrc          # Node version specification
└── src/
    └── index.js    # Entry point
```

## Available Scripts

```bash
npm start           # Run the application
npm run dev         # Run in development mode
npm test            # Run tests
npm run lint        # Run linter
```

## Tips

- **Pin your Node version**: Always commit `.nvmrc` so teammates use the same version
- **Use LTS versions**: For stability, prefer LTS releases (e.g., `lts/iron`)
- **Lock dependencies**: Commit `package-lock.json` for reproducible installs
- **Use `npx`**: Run CLI tools without global installs: `npx eslint .`
