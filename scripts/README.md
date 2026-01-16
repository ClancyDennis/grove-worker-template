# Scripts Workspace

This workspace is for shell scripts and automation utilities.

## Best Practices

### 1. Always use a shebang

```bash
#!/usr/bin/env bash
```

Using `env` makes scripts more portable across systems.

### 2. Enable strict mode

Add this at the top of every script:

```bash
set -euo pipefail
```

| Flag | Meaning |
|------|---------|
| `-e` | Exit on error |
| `-u` | Error on undefined variables |
| `-o pipefail` | Pipeline fails if any command fails |

### 3. Use shellcheck

Always lint your scripts with [shellcheck](https://www.shellcheck.net/):

```bash
# Install shellcheck
# Ubuntu/Debian
sudo apt-get install shellcheck

# macOS
brew install shellcheck

# Run shellcheck
shellcheck your-script.sh
```

## Project Structure

```
scripts/
├── README.md           # This file
├── setup.sh            # Universal setup script
├── clean.sh            # Cleanup script
└── examples/
    └── template.sh     # Example script template
```

## Script Template

See `examples/template.sh` for a well-structured script template.

## Quick Reference

### Variables

```bash
# Define variables
MY_VAR="value"

# Use variables (always quote!)
echo "${MY_VAR}"

# Default values
echo "${MY_VAR:-default}"

# Required variables
: "${REQUIRED_VAR:?Error: REQUIRED_VAR is not set}"
```

### Functions

```bash
my_function() {
    local arg1="$1"
    local arg2="${2:-default}"

    echo "Processing ${arg1}"
}
```

### Conditionals

```bash
# File checks
if [[ -f "$file" ]]; then echo "File exists"; fi
if [[ -d "$dir" ]]; then echo "Directory exists"; fi
if [[ -x "$script" ]]; then echo "Script is executable"; fi

# String checks
if [[ -z "$var" ]]; then echo "Variable is empty"; fi
if [[ -n "$var" ]]; then echo "Variable is not empty"; fi
if [[ "$a" == "$b" ]]; then echo "Strings are equal"; fi

# Numeric checks
if [[ "$a" -eq "$b" ]]; then echo "Numbers are equal"; fi
if [[ "$a" -gt "$b" ]]; then echo "a is greater than b"; fi
```

### Loops

```bash
# Loop over items
for item in a b c; do
    echo "$item"
done

# Loop over files
for file in *.sh; do
    echo "Processing $file"
done

# Loop over lines
while IFS= read -r line; do
    echo "$line"
done < "$file"
```

### Error Handling

```bash
# Trap errors
trap 'echo "Error on line $LINENO"' ERR

# Cleanup on exit
cleanup() {
    rm -f "$temp_file"
}
trap cleanup EXIT
```

## Tips

- **Quote variables**: Always use `"${var}"` not `$var`
- **Use `[[` not `[`**: Double brackets are safer and more powerful
- **Check commands**: Use `command -v` to check if a command exists
- **Use `local`**: Declare function variables as local
- **Exit codes**: Use meaningful exit codes (0 = success, 1+ = error)

## Common Patterns

### Check if command exists

```bash
if ! command -v docker &> /dev/null; then
    echo "Error: docker is not installed"
    exit 1
fi
```

### Parse arguments

```bash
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
        *)
            echo "Unknown option: $1"
            exit 1
            ;;
    esac
done
```

### Colored output

```bash
RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m' # No Color

echo -e "${GREEN}Success!${NC}"
echo -e "${RED}Error!${NC}"
```

## Making Scripts Executable

```bash
chmod +x script.sh
./script.sh
```
