# Rust Workspace

This workspace is for Rust development. **Use rustup** to manage your Rust toolchain.

## Setup with rustup

### 1. Install rustup (if not installed)

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# Reload shell
source ~/.bashrc  # or ~/.zshrc
```

### 2. Use the project toolchain

The `rust-toolchain.toml` file specifies the required Rust version. It's applied automatically:

```bash
# Verify toolchain
rustc --version
cargo --version
```

### 3. Build the project

```bash
cargo build
```

## Quick Reference

| Command | Description |
|---------|-------------|
| `cargo build` | Compile the project |
| `cargo build --release` | Compile with optimizations |
| `cargo run` | Build and run the project |
| `cargo test` | Run tests |
| `cargo check` | Check for errors without building |
| `cargo fmt` | Format code |
| `cargo clippy` | Run linter |
| `cargo doc --open` | Generate and open documentation |

## Toolchain Management

| Command | Description |
|---------|-------------|
| `rustup update` | Update all toolchains |
| `rustup show` | Show installed toolchains |
| `rustup default stable` | Set default toolchain |
| `rustup component add clippy` | Add component |
| `rustup target add <target>` | Add compilation target |

## Project Structure

```
rust/
├── README.md               # This file
├── Cargo.toml              # Project manifest
├── rust-toolchain.toml     # Toolchain specification
└── src/
    └── main.rs             # Entry point
```

## Recommended Components

Install these for a better development experience:

```bash
# Formatter
rustup component add rustfmt

# Linter
rustup component add clippy

# Language server (for IDE support)
rustup component add rust-analyzer
```

## Tips

- **Use `rust-toolchain.toml`**: Commit this file to pin your Rust version
- **Run `cargo clippy`**: Catch common mistakes before they become bugs
- **Run `cargo fmt`**: Keep code consistently formatted
- **Use `cargo check`**: Faster than `cargo build` for quick feedback
- **Pin dependencies**: Use `Cargo.lock` for binaries (committed), not for libraries

## Cross-Compilation

Add targets for cross-compilation:

```bash
# List available targets
rustup target list

# Add a target
rustup target add x86_64-unknown-linux-musl

# Build for target
cargo build --target x86_64-unknown-linux-musl
```

## Common Issues

### Toolchain not found
```bash
rustup install stable
rustup default stable
```

### Missing linker
Install build essentials:
```bash
# Ubuntu/Debian
sudo apt-get install build-essential

# macOS
xcode-select --install
```

### Slow compilation
Use `sccache` for caching:
```bash
cargo install sccache
export RUSTC_WRAPPER=sccache
```
