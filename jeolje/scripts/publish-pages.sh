#!/usr/bin/env bash
# dist-pages의 내용만 gh-pages 브랜치에 올린다. 지금 브랜치와 작업 중인 파일은 건드리지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(git rev-parse --show-toplevel); gitdir=$(git rev-parse --absolute-git-dir)
out="$PWD/dist-pages"
[ -f "$out/index.html" ] || { echo "먼저 npm run build:pages를 실행해야 함" >&2; exit 1; }
rm -f "$out/_headers" "$out/_redirects"   # 다른 호스팅용
touch "$out/.nojekyll"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
export GIT_INDEX_FILE="$tmp/index"
(cd "$out" && git --git-dir="$gitdir" --work-tree=. add -A -f .)
tree=$(git write-tree)
parent=()
if git -C "$root" fetch -q origin gh-pages 2>/dev/null; then
  parent=(-p "$(git rev-parse FETCH_HEAD)")
  [ "$(git rev-parse 'FETCH_HEAD^{tree}')" = "$tree" ] && { echo "바뀐 내용이 없음"; exit 0; }
fi
commit=$(git commit-tree "$tree" "${parent[@]}" -m "${1:-절제 배포 $(git rev-parse --short HEAD)}")
git push origin "$commit:refs/heads/gh-pages"
