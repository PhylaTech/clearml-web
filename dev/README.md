# Running the web app against a local server

These scripts serve the web app from this checkout and proxy its API calls to a ClearML API server on
localhost. To try the Storage tab or the Storage column of the Tasks table, point it at an apiserver that has
`organization.get_storage_stats` (see the clearml-server change that adds it).

Requirements: Node 24 and pnpm 10 (`npm install -g pnpm@10`, as in the top level README), a running apiserver, and,
for the screenshots, Chrome. Install the packages once from the root of the checkout:

```sh
pnpm install --frozen-lockfile
```

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `CLEARML_WEB_DEV_PORT` | `4210` | port of the web dev server |
| `CLEARML_API_URL` | `http://localhost:$CLEARML_DEV_PORT` | API server to proxy to (`CLEARML_DEV_PORT` defaults to `8009`, the port used by the server side `dev/` scripts) |
| `CLEARML_WEB_URL` | `http://localhost:$CLEARML_WEB_DEV_PORT` | base url used by `screenshots.mjs` |
| `CHROME_BIN` | the macOS Chrome location | Chrome used by `screenshots.mjs` |
| `CHROME_DEBUG_PORT` | `9333` | Chrome remote debugging port used by `screenshots.mjs` |
| `SCHEME` | `light` | `dark` for dark theme screenshots |

## Usage

```sh
CLEARML_API_URL=http://localhost:8008 dev/web-up.sh   # http://localhost:4210, stop it with Ctrl-C
```

Without `CLEARML_API_URL` the script proxies to `http://localhost:8009`. The first build takes a minute, the page
answers once the log shows `Local: http://127.0.0.1:4210/`. A fresh browser profile asks for a name, any name works.

Open the page, go to a project and use its Storage tab. For the Tasks table, open the column picker (gear icon)
and tick STORAGE, or add `columns=storage` to the `columns` parameters of the url.

Screenshots of pages of the running dev server:

```sh
node dev/screenshots.mjs <outdir> storage=/projects/<project id>/storage
node dev/screenshots.mjs <outdir> tasks="/projects/<project id>/tasks?deep=true&columns=selected&columns=name&columns=storage,500"
```

The project id is the part after `/projects/` in the address bar when the project is open. The second part of each
argument is the url path, optionally followed by `,<height>` in pixels. The first visit of a
fresh Chrome profile asks for a name, the script fills it in.

Against a server without `organization.get_storage_stats` the Storage tab says that storage usage is not available on
this server and the Storage column shows `n/a`, the rest of the app is not affected.

To run on another port next to an existing instance, set `CLEARML_WEB_DEV_PORT` (and `CLEARML_WEB_URL` for the
screenshots) to the other port.
