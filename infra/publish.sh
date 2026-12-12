#!/usr/bin/env bash
# Upload ./dist to the site bucket and refresh CloudFront.
#   infra/publish.sh <bucket> <distribution-id>
# Hashed files under assets/ never change, so browsers may keep them for a year;
# everything else (index.html, fonts) is revalidated on every visit, and the whole
# CloudFront cache is dropped so the new index.html is served at once.
# Order matters: new assets go up before the index.html that names them, and old
# assets stay for KEEP_DAYS, so a page loaded from the previous release (an open tab,
# or a request in the middle of a deploy) never asks for a file that is gone.
set -euo pipefail
BUCKET="${1:?bucket name}"
DIST_ID="${2:?CloudFront distribution id}"
KEEP_DAYS="${KEEP_DAYS:-30}"
cd "$(dirname "$0")/.."
[ -f dist/index.html ] || { echo "dist/ is missing: run 'npm run build' first" >&2; exit 1; }

aws s3 sync dist/assets "s3://$BUCKET/assets" --exclude "*.map" \
  --cache-control "public,max-age=31536000,immutable"
aws s3 sync dist "s3://$BUCKET" --delete --exclude "assets/*" \
  --cache-control "public,max-age=0,must-revalidate"

INV=$(aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/*" \
  --query "Invalidation.Id" --output text)
echo "invalidation $INV"
if aws cloudfront wait invalidation-completed --distribution-id "$DIST_ID" --id "$INV"; then
  echo "CloudFront serves the new release"
else
  echo "warning: could not wait for the invalidation (it still runs, usually under a minute)" >&2
fi

# drop assets of old releases once nobody can still be using them
CUTOFF=$(node -e "console.log(new Date(Date.now() - $KEEP_DAYS * 864e5).toISOString())")
aws s3api list-objects-v2 --bucket "$BUCKET" --prefix assets/ \
  --query "Contents[?LastModified<'$CUTOFF'].Key" --output text | tr '\t' '\n' |
  while read -r key; do
    [ -n "$key" ] && [ "$key" != "None" ] && [ ! -f "dist/$key" ] || continue
    aws s3 rm "s3://$BUCKET/$key"
  done
