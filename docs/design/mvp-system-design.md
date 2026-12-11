# MeeMeals MVP — system design

Decisions and rationale live in `docs/adr/002-mvp-definition.md`. This doc shows how the pieces fit.

## Shape

```
                 Internet
                    │ 443/80
┌───────────────────┼──────────────── VPC ─────────────────────────────┐
│ Public subnet     ▼                          Private subnet          │
│  ┌──────────────────────────────┐            ┌─────────────────────┐ │
│  │ EC2 instance                 │  5432      │ RDS Postgres        │ │
│  │  Caddy (HTTPS) → Go service  │──────────► │ (no internet route) │ │
│  │    /api/*  REST JSON         │            └─────────────────────┘ │
│  │    /*      React build       │                                    │
│  └──────────────────────────────┘                                    │
│        │ outbound via internet gateway (no NAT)                      │
└────────┼─────────────────────────────────────────────────────────────┘
         ▼
   Cognito signing keys · ECR image pulls · CloudWatch logs
```

## Components

| Piece | What it does |
|---|---|
| Go service | REST/JSON API under `/api/*`; serves the React build for everything else |
| Data layer | Only code touching Postgres; ownership and visibility enforced in SQL |
| Postgres (RDS) | Source of truth; modeled tables plus an append-only events table |
| Cognito | Google sign-in; issues the tokens the API verifies |
| React web app | Phone-friendly UI built with Vite; talks to the API with Bearer tokens |
| Caddy | HTTPS termination with automatic Let's Encrypt certificates |

## Data model (entities, not columns)

- **users** — keyed on Cognito user id; username unique; email optional
- **meals** — owner, visibility (public/private), `forked_from` (nullable, one hop), soft delete, prep time, servings
- **meal_ingredients** — ordered rows: name, amount, unit
- **meal_steps** — ordered rows
- **tags** — per meal
- **meal_slots** — per user, ordered, user-named
- **scheduled_meals** — user, date, slot, meal, position (several per slot per day)
- **follows** — follower → followed, one-way
- **share_links** — meal, token, revoked_at
- **shopping_lists** / **shopping_list_items** — frozen rows with checked state
- **events** — append-only: actor, verb (created / forked / scheduled), object, timestamp

M1 creates every table it uses plus the M2-ready meal columns (owner, visibility, `forked_from`). M2 adds follows and share links.

## Key read paths

- **Feed** — public meals and forks whose owner is followed by the caller, newest first, paged.
- **Fork count** — count of meals whose `forked_from` is this meal (indexed).
- **Shopping list generation** — ingredients of meals scheduled in a ≤14-day range, summed on exact name + unit, written once as list rows.
- **Profile** — a user's public, non-deleted meals.

## Auth flow

1. The web app signs the user in with Google through Cognito and holds the token.
2. Every API call sends `Authorization: Bearer <token>`.
3. The Go service verifies signature, issuer, audience, and expiry against Cognito's published keys (cached, fail closed), then resolves or creates the `users` row.
4. Share-link and public-profile reads are the only routes allowed without a token.

## Network and access

- Security groups: internet → EC2 on 443/80 only; EC2 → RDS on 5432 only. Nothing else inbound.
- No SSH. Shell access via SSM Session Manager.
- No NAT gateway: the instance reaches AWS APIs and Cognito through the internet gateway; RDS needs no outbound access.

## Delivery

- **Terraform** defines VPC, subnets, security groups, EC2, RDS, ECR, Cognito, IAM roles, and the GitHub OIDC provider. State is remote and locked.
- **GitHub Actions**
  - PR: Go tests + lint, web tests + lint, `terraform plan`
  - main: build image → push to ECR → redeploy on EC2 via SSM
  - `terraform apply`: by hand for now
- **GitHub → AWS** via OIDC and a narrowly scoped deploy role. No stored keys.

## Cost (estimate)

Roughly $20–25/month: smallest RDS Postgres instance (~$12) plus a small EC2 instance, storage, a public IP, DNS, and logs. No load balancer, no NAT gateway.

## Later

ECS + load balancer, app in a private subnet with VPC endpoints, a cache, an analytics/trending service reading the events table, Kubernetes + Helm as a learning step, iOS with Apple sign-in.
