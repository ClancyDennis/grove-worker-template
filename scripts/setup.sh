#!/usr/bin/env bash
#
# Grove Worker - Universal Setup Script
#
# This script helps set up development environments for all workspaces.
# Run from the repository root: ./scripts/setup.sh

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Get the directory where this script is located
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

# Print colored message
info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

warn() {
    echo -e "${YELLOW}[WARN]${NC} $1"
}

error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check if command exists
has_command() {
    command -v "$1" &> /dev/null
}

# Setup Node.js workspace
setup_node() {
    info "Setting up Node.js workspace..."

    if ! has_command nvm; then
        warn "nvm is not installed. Install it from: https://github.com/nvm-sh/nvm"
        warn "Skipping Node.js setup."
        return 1
    fi

    cd "${ROOT_DIR}/node"

    # Source nvm if available
    export NVM_DIR="${HOME}/.nvm"
    # shellcheck source=/dev/null
    [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"

    nvm install
    nvm use
    npm install

    success "Node.js workspace ready!"
}

# Setup Python workspace
setup_python() {
    info "Setting up Python workspace..."

    cd "${ROOT_DIR}/python"

    if [[ -d "venv" ]]; then
        warn "Python venv already exists. Skipping creation."
    else
        python3 -m venv venv
        info "Created Python virtual environment."
    fi

    # Activate and install dependencies
    # shellcheck source=/dev/null
    source venv/bin/activate
    pip install --upgrade pip
    pip install -r requirements.txt

    success "Python workspace ready!"
    info "Activate with: source python/venv/bin/activate"
}

# Setup Rust workspace
setup_rust() {
    info "Setting up Rust workspace..."

    if ! has_command cargo; then
        warn "Rust is not installed. Install it from: https://rustup.rs"
        warn "Skipping Rust setup."
        return 1
    fi

    cd "${ROOT_DIR}/rust"
    cargo build

    success "Rust workspace ready!"
}

# Setup Go workspace
setup_go() {
    info "Setting up Go workspace..."

    if ! has_command go; then
        warn "Go is not installed. Install it from: https://go.dev/dl"
        warn "Skipping Go setup."
        return 1
    fi

    cd "${ROOT_DIR}/go"
    go mod download
    go build

    success "Go workspace ready!"
}

# Setup shared configuration
setup_shared() {
    info "Setting up shared configuration..."

    cd "${ROOT_DIR}"

    if [[ ! -f ".env" ]] && [[ -f "shared/config/.env.example" ]]; then
        cp shared/config/.env.example .env
        info "Created .env from template. Please edit it with your values."
    fi

    success "Shared configuration ready!"
}

# Show help
show_help() {
    cat << EOF
Grove Worker Setup Script

Usage: ./scripts/setup.sh [OPTIONS] [WORKSPACE...]

Options:
    -h, --help      Show this help message
    -a, --all       Setup all workspaces

Workspaces:
    node            Setup Node.js workspace
    python          Setup Python workspace
    rust            Setup Rust workspace
    go              Setup Go workspace
    shared          Setup shared configuration

Examples:
    ./scripts/setup.sh --all           # Setup everything
    ./scripts/setup.sh node python     # Setup Node.js and Python only
    ./scripts/setup.sh shared          # Setup shared config only

EOF
}

# Main
main() {
    local workspaces=()
    local setup_all=false

    # Parse arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -a|--all)
                setup_all=true
                shift
                ;;
            node|python|rust|go|shared)
                workspaces+=("$1")
                shift
                ;;
            *)
                error "Unknown option: $1"
                show_help
                exit 1
                ;;
        esac
    done

    # If --all or no workspaces specified, setup everything
    if [[ "$setup_all" == true ]] || [[ ${#workspaces[@]} -eq 0 ]]; then
        workspaces=(shared node python rust go)
    fi

    echo ""
    info "Grove Worker Setup"
    info "=================="
    echo ""

    for workspace in "${workspaces[@]}"; do
        case $workspace in
            node)   setup_node || true ;;
            python) setup_python || true ;;
            rust)   setup_rust || true ;;
            go)     setup_go || true ;;
            shared) setup_shared || true ;;
        esac
        echo ""
    done

    success "Setup complete!"
}

main "$@"
