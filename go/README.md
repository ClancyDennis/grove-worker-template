# Go Workspace

This workspace is for Go development. **Use Go modules** for dependency management.

## Setup

### 1. Install Go (if not installed)

**Option A: Official installer**
Download from https://go.dev/dl/

**Option B: Using a version manager (goenv)**
```bash
# Install goenv
git clone https://github.com/syndbg/goenv.git ~/.goenv
echo 'export GOENV_ROOT="$HOME/.goenv"' >> ~/.bashrc
echo 'export PATH="$GOENV_ROOT/bin:$PATH"' >> ~/.bashrc
echo 'eval "$(goenv init -)"' >> ~/.bashrc
source ~/.bashrc

# Install Go version
goenv install 1.22.0
goenv global 1.22.0
```

### 2. Verify installation

```bash
go version
```

### 3. Download dependencies

```bash
go mod download
```

## Quick Reference

| Command | Description |
|---------|-------------|
| `go build` | Compile the project |
| `go run .` | Build and run |
| `go test ./...` | Run all tests |
| `go test -v ./...` | Run tests with verbose output |
| `go mod tidy` | Clean up dependencies |
| `go mod download` | Download dependencies |
| `go fmt ./...` | Format all code |
| `go vet ./...` | Run static analysis |

## Module Management

| Command | Description |
|---------|-------------|
| `go mod init <module>` | Initialize new module |
| `go get <package>` | Add/update dependency |
| `go get <package>@latest` | Get latest version |
| `go get <package>@v1.2.3` | Get specific version |
| `go mod tidy` | Remove unused dependencies |
| `go mod vendor` | Vendor dependencies |

## Project Structure

```
go/
├── README.md       # This file
├── go.mod          # Module definition
├── go.sum          # Dependency checksums (auto-generated)
└── main.go         # Entry point
```

## Environment Variables

| Variable | Description |
|----------|-------------|
| `GOPATH` | Workspace directory (usually `~/go`) |
| `GOROOT` | Go installation directory |
| `GOPROXY` | Module proxy (default: `proxy.golang.org`) |
| `GOPRIVATE` | Private modules (no proxy) |

Set private modules for internal repos:
```bash
go env -w GOPRIVATE=github.com/myorg/*
```

## Tips

- **Commit `go.sum`**: It ensures reproducible builds
- **Run `go mod tidy`**: Keep dependencies clean
- **Use `go fmt`**: Standard formatting is enforced by convention
- **Use `go vet`**: Catch common mistakes
- **Use `golangci-lint`**: More comprehensive linting

## Recommended Tools

Install useful development tools:

```bash
# Linter aggregator
go install github.com/golangci/golangci-lint/cmd/golangci-lint@latest

# Language server (for IDE support)
go install golang.org/x/tools/gopls@latest

# Test coverage viewer
go install github.com/mattn/goveralls@latest
```

## Running with golangci-lint

```bash
golangci-lint run ./...
```

## Common Issues

### Module not found
```bash
go mod tidy
```

### Private repo access
```bash
# Set GOPRIVATE for private repos
go env -w GOPRIVATE=github.com/yourorg/*

# Configure git for SSH
git config --global url."git@github.com:".insteadOf "https://github.com/"
```

### Outdated dependencies
```bash
# Update all dependencies
go get -u ./...
go mod tidy
```
