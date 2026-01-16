#!/usr/bin/env bash
#
# Script: template.sh
# Description: A well-structured bash script template
# Usage: ./template.sh [OPTIONS] ARGUMENT
#
# This template demonstrates bash scripting best practices.
# Copy and modify for your own scripts.

# ==============================================================================
# STRICT MODE
# ==============================================================================
# Exit on error, undefined variable, or pipe failure
set -euo pipefail

# ==============================================================================
# CONSTANTS
# ==============================================================================
readonly SCRIPT_NAME="$(basename "$0")"
readonly SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly VERSION="1.0.0"

# Colors (use only if terminal supports them)
if [[ -t 1 ]]; then
    readonly RED='\033[0;31m'
    readonly GREEN='\033[0;32m'
    readonly YELLOW='\033[1;33m'
    readonly BLUE='\033[0;34m'
    readonly NC='\033[0m' # No Color
else
    readonly RED=''
    readonly GREEN=''
    readonly YELLOW=''
    readonly BLUE=''
    readonly NC=''
fi

# ==============================================================================
# DEFAULT CONFIGURATION
# ==============================================================================
VERBOSE=0
DRY_RUN=0

# ==============================================================================
# LOGGING FUNCTIONS
# ==============================================================================
log() {
    echo -e "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

info() {
    log "${BLUE}[INFO]${NC} $1"
}

success() {
    log "${GREEN}[SUCCESS]${NC} $1"
}

warn() {
    log "${YELLOW}[WARN]${NC} $1" >&2
}

error() {
    log "${RED}[ERROR]${NC} $1" >&2
}

debug() {
    if [[ "$VERBOSE" -eq 1 ]]; then
        log "${BLUE}[DEBUG]${NC} $1"
    fi
}

# ==============================================================================
# UTILITY FUNCTIONS
# ==============================================================================

# Check if a command exists
has_command() {
    command -v "$1" &> /dev/null
}

# Check required commands
check_dependencies() {
    local deps=("$@")
    local missing=()

    for dep in "${deps[@]}"; do
        if ! has_command "$dep"; then
            missing+=("$dep")
        fi
    done

    if [[ ${#missing[@]} -gt 0 ]]; then
        error "Missing required commands: ${missing[*]}"
        exit 1
    fi
}

# ==============================================================================
# CLEANUP
# ==============================================================================
cleanup() {
    # Add cleanup tasks here (remove temp files, etc.)
    debug "Cleanup complete"
}

# Register cleanup function to run on exit
trap cleanup EXIT

# ==============================================================================
# HELP
# ==============================================================================
show_help() {
    cat << EOF
${SCRIPT_NAME} - A template bash script

Usage:
    ${SCRIPT_NAME} [OPTIONS] ARGUMENT

Options:
    -h, --help          Show this help message
    -v, --verbose       Enable verbose output
    -n, --dry-run       Show what would be done without doing it
    -V, --version       Show version

Arguments:
    ARGUMENT            Description of the required argument

Examples:
    ${SCRIPT_NAME} hello
    ${SCRIPT_NAME} --verbose hello
    ${SCRIPT_NAME} -n hello

EOF
}

show_version() {
    echo "${SCRIPT_NAME} version ${VERSION}"
}

# ==============================================================================
# ARGUMENT PARSING
# ==============================================================================
parse_args() {
    local positional_args=()

    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                show_help
                exit 0
                ;;
            -v|--verbose)
                VERBOSE=1
                shift
                ;;
            -n|--dry-run)
                DRY_RUN=1
                shift
                ;;
            -V|--version)
                show_version
                exit 0
                ;;
            --)
                shift
                positional_args+=("$@")
                break
                ;;
            -*)
                error "Unknown option: $1"
                echo "Try '${SCRIPT_NAME} --help' for more information."
                exit 1
                ;;
            *)
                positional_args+=("$1")
                shift
                ;;
        esac
    done

    # Restore positional arguments
    set -- "${positional_args[@]}"

    # Validate required arguments
    if [[ ${#positional_args[@]} -lt 1 ]]; then
        error "Missing required argument"
        echo "Try '${SCRIPT_NAME} --help' for more information."
        exit 1
    fi

    # Store the argument
    ARGUMENT="${positional_args[0]}"
}

# ==============================================================================
# MAIN LOGIC
# ==============================================================================
main() {
    parse_args "$@"

    info "Starting ${SCRIPT_NAME}..."
    debug "Verbose mode enabled"
    debug "Working directory: ${SCRIPT_DIR}"
    debug "Argument: ${ARGUMENT}"

    if [[ "$DRY_RUN" -eq 1 ]]; then
        warn "Dry run mode - no changes will be made"
    fi

    # ==== Your logic here ====

    info "Processing: ${ARGUMENT}"

    if [[ "$DRY_RUN" -eq 0 ]]; then
        # Do the actual work
        echo "Hello, ${ARGUMENT}!"
    else
        info "Would process: ${ARGUMENT}"
    fi

    # ==========================

    success "Done!"
}

# ==============================================================================
# ENTRY POINT
# ==============================================================================
main "$@"
