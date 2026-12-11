#!/usr/bin/env bash
# Create or update the AWS side (bucket, CloudFront, deploy role) from your own machine.
#   infra/create-stack.sh [stack-name] [extra "Key=Value" parameters...]
# Needs the AWS CLI logged in to the account that will host the site.
set -euo pipefail
STACK="${1:-psaltika}"
shift || true
cd "$(dirname "$0")"
ARGS=(--stack-name "$STACK" --template-file psaltika.yml --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset)
if [ "$#" -gt 0 ]; then ARGS+=(--parameter-overrides "$@"); fi
aws cloudformation deploy "${ARGS[@]}"
aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Outputs[].[OutputKey,OutputValue]" --output table
