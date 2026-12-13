# Installation guide

OpenSME Egypt is a static web app: HTML, CSS and JavaScript modules, with no build step and no packages to install. You can run it on your computer, or publish it for free on GitHub Pages.

## 1. Run on your computer

### Requirements

* A modern browser (Chrome, Edge, Firefox or Safari from the last two years).
* [Node.js](https://nodejs.org) 20 or newer — used only for the small development server and the tests.

### Steps

```bash
git clone https://github.com/davidateff22-onic/opensme-egypt.git
cd opensme-egypt
npm start
```

Open <http://localhost:8080>. To use another port: `node scripts/serve.mjs 3000`.

No Node.js? Any static server works, for example:

```bash
python3 -m http.server 8080
```

> Opening `index.html` by double-clicking it (a `file://` address) will show a blank page, because browsers do not load JavaScript modules from disk. Always use a local server or GitHub Pages.

### Run the tests

```bash
npm test
npm run check   # also checks the syntax of every source file
```

## 2. Publish on GitHub Pages (free hosting)

The repository includes a workflow (`.github/workflows/pages.yml`) that runs the tests and then publishes the site every time you push to `main`.

1. Push the code to the `main` branch of your repository (see section 3 if you are uploading the files for the first time).
2. On GitHub, open the repository → **Settings** → **Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Open the **Actions** tab and wait for **Deploy to GitHub Pages** to finish (re-run it from the Actions tab if it ran before you changed the setting).
5. Your app is at `https://<your-username>.github.io/opensme-egypt/`.

Alternative without Actions: in **Settings → Pages**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`. The app works from the root as-is.

Each visitor's data stays in their own browser; nothing is uploaded to GitHub.

## 3. Uploading the source files to GitHub for the first time

If you received the project as a ZIP file:

### Option A — GitHub website (no tools needed)

1. Unzip `opensme-egypt.zip` on your computer.
2. Open your repository on GitHub, click **Add file → Upload files**.
3. Open the unzipped `opensme-egypt` folder, select **everything inside it** (not the folder itself) and drag it into the upload area.
   Folders whose names start with a dot (`.github`, and the files `.gitignore`, `.nojekyll`, `.editorconfig`) are hidden by default on some computers:
   * Windows: in File Explorer choose **View → Show → Hidden items**.
   * macOS: in Finder press **Cmd + Shift + .**
4. Write a commit message such as `Initial MVP` and click **Commit changes**.
5. Check that `.github/workflows/ci.yml` and `pages.yml` appear in the repository. If the upload skipped them, create them with **Add file → Create new file**, type the path `.github/workflows/ci.yml`, and paste the file's content.

### Option B — Git command line

```bash
unzip opensme-egypt.zip
cd opensme-egypt
git init
git add .
git commit -m "Initial MVP"
git branch -M main
git remote add origin https://github.com/davidateff22-onic/opensme-egypt.git
git push -u origin main
```

If the repository already has commits (for example a README created by GitHub), run `git pull origin main --allow-unrelated-histories` before pushing, and keep this project's README when resolving the conflict.

## 4. Backups and moving to another device

Your records are saved in the browser's local storage for that site address. To move or protect them:

1. **Settings → Download backup (JSON)** on the old device.
2. **Settings → Restore from backup** on the new device or browser.

Clearing browsing data, using a private window, or changing the address (for example from `localhost` to GitHub Pages) means starting from empty unless you restore a backup.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Blank page | You opened the file directly. Use `npm start` or GitHub Pages. Check the browser console for errors. |
| Font looks different offline | The app uses the free IBM Plex Sans Arabic font from Google Fonts and falls back to system fonts when offline. Nothing breaks. |
| Pages site shows 404 | Make sure Pages **Source** is set (section 2) and the workflow finished successfully. |
| PDF button opens the print dialog | That is intended: choose **Save as PDF** as the printer. |
