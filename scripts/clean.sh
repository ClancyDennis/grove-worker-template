#!/usr/bin/env bash
#
# Grove Worker - Cleanup Script
#
# This script removes generated files and build artifacts from all workspaces.
# Run from the repository root: ./scripts/clean.sh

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

# Safely remove directory or file
safe_remove() {
    local path="$1"
    if [[ -e "$path" ]]; then
        rm -rf "$path"
        info "Removed: $path"
    fi
}

# Clean Node.js workspace
clean_node() {
    info "Cleaning Node.js workspace..."

    safe_remove "${ROOT_DIR}/node/node_modules"
    safe_remove "${ROOT_DIR}/node/package-lock.json"
    safe_remove "${ROOT_DIR}/node/dist"
    safe_remove "${ROOT_DIR}/node/build"

    success "Node.js workspace cleaned!"
}

# Clean Python workspace
clean_python() {
    info "Cleaning Python workspace..."

    safe_remove "${ROOT_DIR}/python/venv"
    safe_remove "${ROOT_DIR}/python/.venv"
    safe_remove "${ROOT_DIR}/python/__pycache__"
    safe_remove "${ROOT_DIR}/python/src/__pycache__"
    safe_remove "${ROOT_DIR}/python/.pytest_cache"
    safe_remove "${ROOT_DIR}/python/.mypy_cache"
    safe_remove "${ROOT_DIR}/python/.ruff_cache"
    safe_remove "${ROOT_DIR}/python/dist"
    safe_remove "${ROOT_DIR}/python/build"
    safe_remove "${ROOT_DIR}/python/*.egg-info"

    # Remove all .pyc files
    find "${ROOT_DIR}/python" -type f -name "*.pyc" -delete 2>/dev/null || true
    find "${ROOT_DIR}/python" -type d -name "__pycache__" -delete 2>/dev/null || true

    success "Python workspace cleaned!"
}

# Clean Rust workspace
clean_rust() {
    info "Cleaning Rust workspace..."

    safe_remove "${ROOT_DIR}/rust/target"

    success "Rust workspace cleaned!"
}

# Clean Go workspace
clean_go() {
    info "Cleaning Go workspace..."

    # Remove binary with same name as module
    safe_remove "${ROOT_DIR}/go/grove-worker-go"

    # Clean Go cache for this module
    cd "${ROOT_DIR}/go"
    go clean 2>/dev/null || true

    success "Go workspace cleaned!"
}

# Clean shared/root files
clean_shared() {
    info "Cleaning shared files..."

    # Don't remove .env as it may contain user configuration
    # Just warn about it
    if [[ -f "${ROOT_DIR}/.env" ]]; then
        warn "Note: .env file was not removed (may contain user configuration)"
    fi

    success "Shared files cleaned!"
}

# Show help
show_help() {
    cat << EOF
Grove Worker Cleanup Script

Usage: ./scripts/clean.sh [OPTIONS] [WORKSPACE...]

Options:
    -h, --help      Show this help message
    -a, --all       Clean all workspaces

Workspaces:
    node            Clean Node.js workspace
    python          Clean Python workspace
    rust            Clean Rust workspace
    go              Clean Go workspace
    shared          Clean shared files

Examples:
    ./scripts/clean.sh --all           # Clean everything
    ./scripts/clean.sh node python     # Clean Node.js and Python only

EOF
}

# Main
main() {
    local workspaces=()
    local clean_all=false

    # Parse arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -a|--all)
                clean_all=true
                shift
                ;;
            node|python|rust|go|shared)
                workspaces+=("$1")
                shift
                ;;
            *)
                echo -e "${RED}[ERROR]${NC} Unknown option: $1"
                show_help
                exit 1
                ;;
        esac
    done

    # If --all or no workspaces specified, clean everything
    if [[ "$clean_all" == true ]] || [[ ${#workspaces[@]} -eq 0 ]]; then
        workspaces=(node python rust go shared)
    fi

    echo ""
    info "Grove Worker Cleanup"
    info "===================="
    echo ""

    for workspace in "${workspaces[@]}"; do
        case $workspace in
            node)   clean_node ;;
            python) clean_python ;;
            rust)   clean_rust ;;
            go)     clean_go ;;
            shared) clean_shared ;;
        esac
        echo ""
    done

    success "Cleanup complete!"
}

main "$@"
