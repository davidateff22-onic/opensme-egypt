# Contributing to OpenSME Egypt

Thank you for helping. Bug reports, Arabic/English wording fixes, tests, documentation and features are all welcome. You do not need to be an accountant or an expert developer to help — reports from people who run small businesses are especially valuable.

## Ways to contribute

* **Report a bug**: open an issue with the steps to reproduce, what you expected, what happened, your browser and device, and the language you were using. Do not attach real customer data — use the sample data or invented values.
* **Suggest a feature**: describe the real-world task you are trying to do (for example "I need to record a purchase from a supplier"), not only the solution.
* **Improve translations**: edit `src/locales/ar.js` and `src/locales/en.js`. Both files must keep exactly the same keys — the test suite checks this.
* **Write code**: pick an issue, comment that you are working on it, and open a pull request.

## Development setup

```bash
git clone https://github.com/<your-fork>/opensme-egypt.git
cd opensme-egypt
npm start        # http://localhost:8080
npm run check    # syntax check + all tests — run before every pull request
```

There are no dependencies to install. Please keep it that way unless there is a strong reason; discuss it in an issue first.

## Project structure and rules

| Layer | Location | Rules |
|---|---|---|
| Core | `src/core/` | Generic helpers (money, validation, i18n, store). No business rules, no DOM. |
| Domain | `src/domain/` | Pure business logic. No DOM, no `localStorage`. Every function must be testable in Node. |
| Actions | `src/domain/actions.js` | Use-cases that change state. Always inside `store.transaction()` so failures leave data unchanged. Throw `ValidationError` with translation keys, never English sentences. |
| Libraries | `src/lib/` | Self-contained utilities (barcodes, xlsx). No imports from the app. |
| UI | `src/ui/` | One module per screen in `views/`. Views read state and call actions; they do not calculate totals themselves. |

### Coding conventions

* Modern JavaScript (ES2022) modules, two-space indentation (see `.editorconfig`).
* **Money is integer piasters.** Convert at the edges with `toPiasters()` / `toPounds()`; round with the helpers in `src/core/money.js`.
* **Every user-visible string goes through `t('key')`** and must exist in both locale files.
* Use CSS logical properties (`margin-inline-start`, `inset-inline-end`, …) so layouts work in RTL and LTR. Check every UI change in **both** Arabic and English, and on a phone-sized screen.
* Keep interactive elements keyboard-accessible with visible focus.
* Sample and test data must be **fictional** — no real companies, people, tax numbers or phone numbers.

### Tests

* Add or update tests in `tests/` for any change to `src/core`, `src/domain` or `src/lib`.
* Tests use Node's built-in runner (`node:test`) and `node:assert/strict`.
* For calculations, include at least one hand-checked example with the arithmetic in a comment.

## Pull requests

1. Create a branch from `main` (`fix/invoice-rounding`, `feat/purchases`, …).
2. Keep pull requests focused on one change.
3. Run `npm run check` and make sure it passes.
4. Describe what changed and why; add screenshots for UI changes (Arabic and English).
5. By contributing you agree that your contribution is licensed under the MIT License.

## Code of conduct

Be respectful and constructive. Assume good intent, welcome newcomers, and keep discussions focused on the work. Harassment or discrimination of any kind is not accepted; maintainers may remove comments or contributors that break this.

## Security

If you find a security problem (for example a way for an imported backup file to run code), please do not open a public issue. Contact the maintainers privately through the repository's security advisory feature (**Security → Report a vulnerability**).
