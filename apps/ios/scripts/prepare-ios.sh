#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
IOS_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${IOS_DIR}/../.." && pwd)"

PUBLIC_API_BASE_URL="${PUBLIC_API_BASE_URL:-https://little-by-little-api.aggre-progress.workers.dev}"
PUBLIC_APP_URL="${PUBLIC_APP_URL:-https://aggre.github.io/progress/}"

echo "==> Building @little/web for iOS (BASE_PATH=/, API=${PUBLIC_API_BASE_URL})"
(
  cd "${REPO_ROOT}"
  PUBLIC_BASE_PATH=/ \
  PUBLIC_API_BASE_URL="${PUBLIC_API_BASE_URL}" \
  PUBLIC_APP_URL="${PUBLIC_APP_URL}" \
  npm run build:web
)

cd "${IOS_DIR}"

if [ ! -d "${IOS_DIR}/ios/App/App.xcodeproj" ]; then
  echo "==> Adding Capacitor iOS platform (Swift Package Manager)"
  npx cap add ios --packagemanager SPM
fi

echo "==> Syncing web assets into Capacitor iOS project"
npx cap sync ios

echo "==> Configuring Xcode project (WidgetBridgePlugin + LittleWidgetExtension)"
if ! ruby -e "require 'xcodeproj'" 2>/dev/null; then
  echo "Installing Ruby 'xcodeproj' gem..."
  gem install --user-install xcodeproj
  export GEM_PATH="$(ruby -e 'puts Gem.user_dir'):${GEM_PATH:-}"
fi

ruby "${SCRIPT_DIR}/configure-xcode.rb"

echo "==> Done! Open in Xcode with: npm run ios:open"
