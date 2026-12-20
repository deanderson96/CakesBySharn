# Import the site into Cloudflare Pages

Only the static website moves. GitHub stays the source, Supabase holds the data and admin accounts, and Resend handles customer emails. Keep the current site live while testing.

## Connect once

1. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages). Choose **Create application**, **Continue to Pages** or **Get started** under Pages, then **Import an existing Git repository**.
2. Choose GitHub. Grant access to **deanderson96/CakesBySharn** only. Select that repository.
3. Apply these settings and choose **Save and Deploy**. The Cloudflare project name can be any available name.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | None |
| Root directory | Leave blank |
| Build command | `node scripts/build-pages.mjs` |
| Build output directory | `dist` |
| Environment secrets | None |

The build checks catalogue parity and only publishes the files on its allow-list. It includes the security headers and a Cloudflare-specific copy of the privacy notice. Never publish the repository root, import the database into Pages, or add a Supabase service key or Resend key in Cloudflare.

## Check the preview

Open the assigned `pages.dev` address. Check the home page on mobile, add and remove a product, and open the privacy notice and admin login page. Do not sign in or send enquiries from an untrusted branch preview. Production API access from arbitrary previews is deliberately unsupported. If a trusted staging deployment needs end-to-end testing, use a separate test project and inbox. Its Edge Functions may specify one exact HTTPS `CAKES_PREVIEW_ORIGIN`. Never allow every Pages hostname.

## Switch the domain when ready

1. Save the current DNS records and GitHub Pages settings for rollback. Keep the current website active. Preserve all mail, Resend verification, MX, SPF, DKIM and DMARC records. When changing nameservers, compare every imported DNS record with the original and check any existing DNSSEC configuration with the registrar first.
2. In the Pages project open **Custom domains** and add **www.cakesbysharn.co.uk**. With external DNS you can keep the current DNS provider for this subdomain and follow the Pages instructions for its CNAME. Associate the domain in Pages first. Do not point the root at a Pages hostname by guessing a record.
3. Keep the root domain working. If the existing apex redirect depends on GitHub Pages, move that redirect before retiring GitHub Pages. To host the apex directly with Pages, the zone must use Cloudflare nameservers. Redirect the apex to the canonical www host, preserving paths and query strings.
4. Verify HTTPS on both addresses, the menu, and the privacy and admin pages. Verify that Cloudflare serves the CSP and the admin page returns `Cache-Control: private, no-store`. Leave any extra HTML caching and script rewriting disabled. Check that Supabase Auth allows the existing exact `https://www.cakesbysharn.co.uk/admin.html` callback and test the redirect to the extensionless route. Keep verification links out of logs and screenshots.
5. With permission and a mailbox you control, test one clearly labelled enquiry, acknowledgement and approval. Check the agreed amount, reference and inbox. Confirm one record and one copy of each message. Arrange any financial or audit treatment of test data with the owner. Recheck email domain verification. Only then retire the old Pages publication and its custom domain binding. Keep the GitHub repository and its Actions workflow.

For rollback, restore the saved website DNS records and previous publication while that deployment remains available. Do not change mail records or restore a database to roll back a static deployment. Changes merged to `main` rebuild Pages automatically. Deploy backend changes separately before dependent site changes.

[Official Git integration instructions](https://developers.cloudflare.com/pages/get-started/git-integration/) · [Official domain instructions](https://developers.cloudflare.com/pages/configuration/custom-domains/) · [Operations and recovery](operations.md)
