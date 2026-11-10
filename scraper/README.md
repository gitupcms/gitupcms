# Google Maps scraper engine

The engine of [google-maps-scraper-kit](https://github.com/Mahanaicoach/google-maps-scraper-kit) (MIT, see LICENSE),
copied as is: `engine/` (tests left out) and its `Dockerfile`. Gitupcms's "Find businesses on Google Maps" talks to its API
(`SCRAPER_URL`, `SCRAPER_API_KEY` in the CMS environment).

```bash
docker build -t wuppycms-scraper scraper
docker run -d --name wuppycms-scraper --restart unless-stopped --init -e SCRAPER_API_KEY=... \
  -p 127.0.0.1:8080:8080 -v wuppycms-scraper:/kit/.engine/data wuppycms-scraper
```

The port stays on 127.0.0.1: the engine trusts only localhost callers.
