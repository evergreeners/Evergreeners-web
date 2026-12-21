# AWS Backend Deployment

This documents the production deployment of the Evergreeners Fastify backend on AWS.

Supabase remains the source of truth for PostgreSQL and `community-images` storage. This deployment does **not** replace Supabase, run database migrations, change the schema, or modify Supabase Storage.

## Current Status

Verified on 2026-12-21:

- CloudFormation stack `evergreeners-backend-prod` is `CREATE_COMPLETE`.
- First GitHub Actions deployment from commit `7ffcb14` succeeded: [run 50824876956](https://github.com/evergreeners/Evergreeners-web/actions/runs/50824876956).
- Vercel production deployment rebuilt with the new `vercel.json` rewrites.
- Direct `https://api.evergreeners.dev/api/health` returns `{"status":"ok",...}` over HTTPS with a Let's Encrypt certificate.
- Proxied `https://evergreeners.dev/api/health` and `https://www.evergreeners.dev/api/health` return `{"status":"ok",...}`.
- Read-only Supabase-backed endpoints (including `/api/community/stats` and `/api/leaderboard`) and `/api/auth/get-session` respond through the Vercel rewrite.

## Architecture

```text
Browser
  -> Vercel (https://evergreeners.dev)
       /api/*, /w/*, /learn-git-branching/* proxied to
  -> https://api.evergreeners.dev  (Caddy/Let's Encrypt on EC2)
  -> Docker container: Fastify API on 127.0.0.1:3000
  -> Supabase PostgreSQL (DATABASE_URL) + Supabase Storage

GitHub push to main (server/**)
  -> GitHub Actions (OIDC, no stored AWS keys)
  -> Build linux/arm64 Docker image
  -> Push to Amazon ECR
  -> AWS Systems Manager Run Command on EC2
  -> Pull new image, restart container, health check
```

## AWS Resources

All resources are in `eu-north-1` (Stockholm), project `823909002110`.

CloudFormation stack: `evergreeners-backend-prod`
Template: `infra/aws/backend.yml`

| Resource | Value |
| --- | --- |
| EC2 instance | `i-03acf22b10be083d1` (`t4g.micro`, Amazon Linux 2023 arm64) |
| Elastic IP | `16.192.19.117` |
| Backend hostname | `api.evergreeners.dev` (Vercel DNS `A` record to the Elastic IP) |
| EBS | 20 GB gp3, encrypted, deleted on instance termination |
| ECR repository | `823909002110.dkr.ecr.eu-north-1.amazonaws.com/evergreeners-backend` |
| SSM env parameter | `/evergreeners/prod/env` (`SecureString`) |
| Instance role | `evergreeners-prod-backend-instance` |
| GitHub Actions role | `arn:aws:iam::823909002110:role/evergreeners-prod-github-deploy` |
| GitHub OIDC provider | `token.actions.githubusercontent.com`, audience `sts.amazonaws.com` |
| Security group | TCP 80/443 public; no SSH port; TCP 3000 bound to localhost only |
| Access | SSM Session Manager; no SSH key pair |

The EC2 user data installs Docker, AWS CLI v2, configures SSM, writes `/usr/local/bin/evergreeners-deploy`, and starts a Caddy container that terminates HTTPS for `api.evergreeners.dev` and proxies to `127.0.0.1:3000`.

## Supabase and Uploads

The backend reads these existing environment variables from SSM:

- `DATABASE_URL` — Supabase PostgreSQL pooler connection
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

The upload route uses Supabase Storage bucket `community-images` when those variables are present. The local-disk fallback in `server/src/index.ts` is not used in production. Because the container filesystem is ephemeral, do not remove the Supabase Storage variables.

The deployment explicitly does **not** run `npm run db:migrate` (the old Railway `Procfile` did). Apply any future Drizzle migrations separately after review so the existing Supabase database is not changed implicitly on deploy.

## Environment Variables

Production values are stored only in SSM Parameter Store as a `SecureString` at `/evergreeners/prod/env`. Secret values are not committed to the repo or written into this document.

Parameter keys currently stored:

```text
ALLOWED_ORIGINS
APP_BASE
PORT
APP_URL
BETTER_AUTH_SECRET
BETTER_AUTH_URL
DATABASE_URL
EMAIL_FROM
GEMINI_API_KEY
GITHUB_CLIENT_ID
GITHUB_CLIENT_SECRET
GITHUB_COMMUNITY_ORG
GITHUB_ORG_ADMIN_TOKEN
NODE_ENV
RESEND_API_KEY
SUPABASE_SERVICE_ROLE_KEY
SUPABASE_URL
```

To update an env value:

```bash
aws ssm get-parameter \
  --name /evergreeners/prod/env \
  --with-decryption \
  --region eu-north-1 \
  --profile Adams-01 \
  --query Parameter.Value \
  --output text > /tmp/evergreeners-prod.env

# edit /tmp/evergreeners-prod.env, then:
aws ssm put-parameter \
  --name /evergreeners/prod/env \
  --type SecureString \
  --overwrite \
  --region eu-north-1 \
  --profile Adams-01 \
  --value "$(cat /tmp/evergreeners-prod.env)"

rm /tmp/evergreeners-prod.env
```

Then redeploy the backend (or restart the container) so `/usr/local/bin/evergreeners-deploy` fetches the updated parameter:

```bash
gh workflow run deploy-backend.yml -R evergreeners/Evergreeners-web
```

The SSM parameter is fetched on each deploy into `/opt/evergreeners/.env` with mode `600` on the instance.

## Automatic Deployment from GitHub

Workflow: `.github/workflows/deploy-backend.yml`

Triggers:
- Push to `main` changing `server/**` or the workflow file
- Manual `workflow_dispatch`

Flow:
1. GitHub Actions assumes `evergreeners-prod-github-deploy` using GitHub OIDC. No long-lived AWS keys are stored in GitHub.
2. Builds `server/Dockerfile` for `linux/arm64` (Graviton) and pushes tags `:<commit-sha>` and `:latest` to ECR.
3. Sends an SSM `AWS-RunShellScript` command to the EC2 instance:
   `/usr/local/bin/evergreeners-deploy <ECR_URI>:<commit-sha>`
4. The instance logs in to ECR, fetches `/evergreeners/prod/env`, pulls the image, replaces the `evergreeners-backend` container, and waits for `http://127.0.0.1:3000/api/health`.
5. The workflow waits for the SSM command and fails if the deployment or health check fails.

The workflow concurrency group prevents overlapping production deploys.

GitHub repository variables configured for the workflow:

| Variable | Value |
| --- | --- |
| `AWS_REGION` | `eu-north-1` |
| `AWS_ROLE_ARN` | `arn:aws:iam::823909002110:role/evergreeners-prod-github-deploy` |
| `ECR_REPOSITORY` | `evergreeners-backend` |
| `EC2_INSTANCE_ID` | `i-03acf22b10be083d1` |

The frontend `vercel.json` rewrites `/api/*`, `/learn-git-branching/*`, and `/w/*` to `https://api.evergreeners.dev`. `BETTER_AUTH_URL` and `APP_URL` stay `https://evergreeners.dev`, so GitHub OAuth callback URLs, cookies, and public links do not change.

## Initial Provisioning (what was run)

1. Validate and deploy the CloudFormation stack:

```bash
aws cloudformation deploy \
  --template-file infra/aws/backend.yml \
  --stack-name evergreeners-backend-prod \
  --region eu-north-1 \
  --profile Adams-01 \
  --parameter-overrides \
    ProjectName=evergreeners \
    EnvironmentName=prod \
    VpcId=vpc-0c7cf19122c7fdf72 \
    SubnetId=subnet-025e413de06aa11b8 \
    DomainName=api.evergreeners.dev \
    GitHubRepository=evergreeners/Evergreeners-web \
    GitHubBranch=main \
  --capabilities CAPABILITY_IAM CAPABILITY_NAMED_IAM \
  --tags Project=evergreeners Environment=prod
```

2. Create the SSM `SecureString` parameter `/evergreeners/prod/env` with the production environment file.

3. Set the four GitHub repository variables listed above.

4. Create the Vercel DNS record:

```bash
vercel dns add evergreeners.dev api A 16.192.19.117
```

5. Update `vercel.json` rewrites to `https://api.evergreeners.dev` and push the workflow + backend container files to `main`. Completed in commit `7ffcb14`; the push triggered the first GitHub Actions deployment, which succeeded.

The Vercel DNS zone has a wildcard ALIAS to Vercel plus an explicit `api` `A` record pointing at the Elastic IP. The explicit record takes precedence; allow up to the 60-second DNS TTL for resolvers with a cached wildcard answer to pick up the new value.

## Operations

### Health checks

```bash
curl https://api.evergreeners.dev/api/health
curl https://evergreeners.dev/api/health
```

### View logs

```bash
aws ssm start-session \
  --target i-03acf22b10be083d1 \
  --region eu-north-1 \
  --profile Adams-01
# then on the instance:
docker logs -f evergreeners-backend
docker logs -f evergreeners-caddy
```

### Manual deploy / rollback

Re-run a specific image tag on the instance via SSM Session Manager:

```bash
/usr/local/bin/evergreeners-deploy \
  823909002110.dkr.ecr.eu-north-1.amazonaws.com/evergreeners-backend:<commit-sha>
```

`latest` is updated by each workflow run; every commit also keeps an immutable `:<commit-sha>` tag. ECR lifecycle keeps the most recent 8 images.

### Instance restart behavior

Docker is enabled at boot, and both containers run with `--restart unless-stopped`. The SSM agent starts at boot for keyless access via Session Manager. The Elastic IP keeps the public address stable across stop/start.

## Monthly Cost Estimate

Prices retrieved from the AWS Price List API for `eu-north-1` on 2026-12-21, using 730 hours/month and `t4g.micro` on-demand pricing. The AWS account currently reports plan type `PAID` with `$0` remaining credits, so this is pay-as-you-go cost.

| Item | Calculation | Approx. monthly |
| --- | --- | --- |
| EC2 `t4g.micro` | `$0.0086/hr × 730` | `$6.28` |
| Public IPv4 / Elastic IP | `$0.005/hr × 730` | `$3.65` |
| EBS gp3 20 GB | `$0.0836/GB-mo × 20` | `$1.67` |
| ECR image storage | ~0.5–1 GB at `$0.10/GB-mo` | `$0.05–$0.10` |
| GitHub Actions (public repo), SSM, Let's Encrypt, ACME | included/free | `$0` |
| Data transfer out | first 100 GB/month free; low-traffic app expected inside this | `$0` typical |
| **Estimated total** | | **~$11.70–$12.00/month** |

Notes:
- Excludes tax and any variable data transfer beyond 100 GB/month.
- Supabase, Vercel, Resend, Gemini, and GitHub costs are separate existing services.
- If the app outgrows 1 GiB RAM, changing the stack parameter to `t4g.small` adds about `$6.28/month` (roughly `$18/month` total).
- Railway can be decommissioned after verifying the AWS deployment; keeping it running adds Railway's separate cost.

## Monthly Budget Alert

AWS Budgets is configured with a monthly cost budget:

- **Name:** `evergreeners-monthly-15`
- **Period:** monthly, recurring
- **Limit:** `$15 USD`
- **Alert:** actual cost greater than 100% of the budget (`$15`)
- **Subscriber:** `muhammadadamualiyu33@gmail.com` (email from local Git config)

This is a notification-only budget; it does not pause resources. View or edit it under **Billing and Cost Management → Budgets** or with:

```bash
aws budgets describe-budgets \
  --account-id 823909002110 \
  --region us-east-1 \
  --profile Adams-01

aws budgets describe-subscribers-for-notification \
  --account-id 823909002110 \
  --budget-name evergreeners-monthly-15 \
  --notification '{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"}' \
  --region us-east-1 \
  --profile Adams-01
```

The alert email uses direct email delivery; no SNS topic was created. Additional early-warning thresholds (for example 80%) can be added to the same budget later.

## Post-deployment Checklist

- [x] GitHub Actions deployment succeeds on push to `main`.
- [x] `https://api.evergreeners.dev/api/health` returns `status: ok`.
- [x] `https://evergreeners.dev/api/health` works through the Vercel rewrite.
- [x] Backend can reach Supabase for read-only API requests; no migrations or schema changes were run.
- [ ] Manually confirm a full GitHub OAuth login in a browser after the cutover.
- [ ] Rotate credentials that were pasted into chat (database password, Supabase service-role key, auth secret, API keys, GitHub tokens) in their provider dashboards, update `/evergreeners/prod/env`, and redeploy. See the env update steps above.
- [ ] Cancel the Railway service once the AWS backend has been watched in production for a while (keeping it running adds Railway's separate cost).
