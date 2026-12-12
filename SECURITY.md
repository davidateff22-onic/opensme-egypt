# Security policy

OpenSME Egypt runs entirely in the browser. It has no server, collects no data, and uses no API keys or credentials. Business data stays in the user's own browser storage unless they download a backup.

## Reporting a vulnerability

Please report security problems privately using GitHub's **Security → Report a vulnerability** feature on this repository rather than opening a public issue. Include steps to reproduce and the affected version or commit.

## Scope notes

* Backup files are parsed as JSON and checked for the expected structure before import. Rendering uses DOM APIs and text nodes; please report any way imported or typed data can execute script.
* Because data is stored unencrypted in the browser, anyone with access to the device and browser profile can read it. Use device-level protection (screen lock, separate OS accounts).
