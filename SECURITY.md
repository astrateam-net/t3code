# Security policy

[Report a vulnerability privately](https://github.com/astrateam-net/t3code/security/advisories/new).
Include the AstraTeam release, server version, impact and minimal steps using
example paths. Never attach credentials, pairing links, cookies or unredacted logs.

This project maintains the web and server patches and packaging for its current release.
For a problem reproduced in the unmodified client, follow the
[upstream security policy](https://github.com/pingdotgg/t3code/security).

## Deployment

- Use an owner-only Coder app for T3 and both editor destinations. Each app must
  enforce authentication independently. A matching hostname only enables the UI.
- Opening a file or folder sends its absolute path to the sibling editor in the
  query string. Consider who can read browser history and proxy access logs.
- Keep the stock server's authentication and pairing routes. Never embed
  credentials in static assets.
- Pin the release and its reviewed SHA-256 digest in deployment configuration.
  Verify the digest before extracting the archive.

- Enter a Plane API key only in the trusted server's tracker settings. Treat
  access to the T3 environment as access to data available to that key. The
  tracker can now make changes using existing project credentials. Review
  existing keys before upgrading. Use a least-privilege account and restrict
  agent write access. Select Plane before entering private PQL expressions.
- Embedded Plane images may use temporary signed URLs. Treat rendered
  Markdown containing these links as private workspace data.
