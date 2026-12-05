# my-portfolio

Portfolio site of Manish Sharma, Frontend & UI Developer, live at [manishsharma.online](https://manishsharma.online).

The `public/` folder is the complete, ready-to-serve site (HTML, CSS, JavaScript, fonts and images). There is no build step.

## Run it locally

```sh
python3 -m http.server 8080 --directory public
```

Then open http://localhost:8080.

## Deploy

Deploy the `public/` folder as static files, for example to Cloudflare:

```sh
npx wrangler pages deploy public
```

## Pages

- `/`: home
- `/projects/`: all projects, with filters

## Automatic deploys

Every push to `main` that changes `public/` deploys the site to Cloudflare Pages
(project `manish-sharma-portfolio`) through `.github/workflows/deploy.yml`.
It needs two repository secrets: `CLOUDFLARE_API_TOKEN` (a token with
Account > Cloudflare Pages > Edit) and `CLOUDFLARE_ACCOUNT_ID`.
You can also start a deploy by hand: Actions tab > Deploy to Cloudflare Pages > Run workflow.
