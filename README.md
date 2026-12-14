![alt text](https://github.com/Craigp10/MeeMeals/blob/main/client/public/meemeal.png?raw=true)

MeeMeals is a passion project that I developed to help users get organized with their meals. I have a lot of future plans for application but currently users can create meals, schedule their meals, and view the current week schedule of meals!

View MeeMeals [here](http://meemeals.com) **Disclaimer, website is no longer hosted on AWS**

The technologies used are React, NodeJS, MongoDB, Nginx, redis, Typescript, and AWS/EC2

## To run the application follow these steps

### Services

Run Docker Services
`docker compose down -v --remove-orphans docker compose up`

Rebuild
docker compose down -v --remove-orphans
docker compose up --build

## Running the new stack (Go API + Postgres + web)

`docker compose up --build` starts Postgres, the Go API and the web app (`http://localhost:5173`). Auth is a no-op for now, so there is no sign-in. The web app currently shows stub data until the meal, slot and calendar endpoints are wired (#40-#42).

**v1 is deprecated.** The Express/Mongo/Redis stack and `client/` no longer start by default; use `docker compose --profile legacy up` to run them. They are removed in #46.

To run the web app outside Docker: `cd web && cp .env.example .env && npm install && npm run dev`.


The Go service in `api/` and its Postgres database run alongside the v1 services above, on ports that don't collide with them.

1. `cp .env.example .env` and set `POSTGRES_PASSWORD` (Postgres won't start without it).
2. `docker compose up --build postgres api`
3. Check it: `curl localhost:8081/api/healthz` and `curl localhost:8081/api/readyz`.

The API is on `localhost:8081` and Postgres on `localhost:5432` (change them with `API_PORT` / `POSTGRES_PORT` in `.env`). Data lives in the `postgres_data` volume; `docker compose down -v` deletes it.

`docker compose up api` applies every pending migration before the service starts serving traffic — there is no flag or environment variable to skip this, so the API never serves against a schema it could not apply. A normal restart (`docker compose restart api`) is a no-op once the schema is current.

To run migrations by hand against `DATABASE_URL`:

- `api migrate up` — applies every pending migration; safe to run when already up to date.
- `api migrate down` — rolls back exactly one step (the most recently applied migration). This drops the tables that migration created, and the data in them is not recoverable. It acts on whatever database `DATABASE_URL` names, with no confirmation prompt, so make sure that variable points where you think before running it.
- `api migrate status` — lists every migration and whether it is applied or pending.

For example, against the compose stack: `docker compose run --rm api migrate status`.
