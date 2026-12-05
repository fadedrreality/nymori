# nymori server

The server behind nymori accounts, profiles, friends and the extension marketplace. It runs on
Cloudflare Workers with a D1 database.

1. `npm install` and `npx wrangler login`
2. Create a D1 database and put its name and id in `wrangler.toml`, then `npm run db:init`
3. Add the secrets: `npx wrangler secret put DISCORD_CLIENT_SECRET` and `YOUTUBE_API_KEY`
4. `npm run deploy`
5. Put the server address in the app's `package.json` (`nymori.apiUrl`) and add
   `<address>/auth/callback` as a redirect in Discord's developer portal

To update an existing database, run the new files in `migrations/` once, in order.
