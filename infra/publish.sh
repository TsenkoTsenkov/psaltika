#!/usr/bin/env bash
# Upload ./dist to the site bucket and refresh CloudFront.
#   infra/publish.sh <bucket> <distribution-id>
# Hashed files under assets/ never change, so browsers may keep them for a year;
# everything else (index.html, fonts) is revalidated on every visit.
set -euo pipefail
BUCKET="${1:?bucket name}"
DIST_ID="${2:?CloudFront distribution id}"
cd "$(dirname "$0")/.."
[ -f dist/index.html ] || { echo "dist/ is missing: run 'npm run build' first" >&2; exit 1; }

aws s3 sync dist/assets "s3://$BUCKET/assets" --delete --exclude "*.map" \
  --cache-control "public,max-age=31536000,immutable"
aws s3 sync dist "s3://$BUCKET" --delete --exclude "assets/*" \
  --cache-control "public,max-age=0,must-revalidate"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/" "/index.html" "/fonts/*" \
  --query "Invalidation.Id" --output text
