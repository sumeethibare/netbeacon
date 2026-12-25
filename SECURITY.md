# Security Policy

Maintained by **isuh & co** for [`netbeacon`](https://github.com/sumeethibare/network-status).

## Supported Versions

| Version | Supported |
| --- | --- |
| 0.1.x | Yes |

## Security Design Notes

- `netbeacon` has **zero runtime dependencies**.
- It **never** makes outbound requests to hard-coded third-party servers.
- Endpoint checks only contact URLs explicitly supplied by the caller.
- Callers are responsible for validating dynamic URLs and avoiding sensitive credentials in cross-origin health check headers.

## Reporting a Vulnerability

If you discover a security vulnerability, please do **not** open a public issue with exploit details.

Instead, submit a private report through GitHub Security Advisories:

https://github.com/sumeethibare/network-status/security/advisories/new

Please include:

- A description of the issue and its potential impact
- Steps to reproduce or a minimal proof of concept
- Affected version(s) and environment (browser, Node.js, framework)
- Any suggested fix or mitigation, if available

We will review private reports promptly and coordinate a fix and advisory before public disclosure.
