#!/usr/bin/env bash
set -euo pipefail

# Render's existing service uses the native Python runtime. Install Node 22
# in the build environment so the Angular bundle is available to FastAPI.
NODE_VERSION="$(node --version 2>/dev/null || true)"
if [[ "$NODE_VERSION" != v22.* ]]; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [[ ! -s "$NVM_DIR/nvm.sh" ]]; then
    curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
  fi
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
  nvm install 22
  nvm use 22
fi

python -m pip install --no-cache-dir -r requirements.txt
(
  cd frontend
  npm ci --include=dev --no-audit --no-fund
  npm run build
)
