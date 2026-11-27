# Plate Count

A free calorie tracker that runs in the browser and installs on the iPhone home screen.

- **Photo of meal:** an AI estimates each food, with portion buttons and oil and sauces listed separately.
- **Barcode:** live camera scanner, with values looked up in the free Open Food Facts database.
- **Type it:** describe what you ate in any language.
- **Bring your own AI:** OpenRouter login, or an API key from Google Gemini, OpenAI or Anthropic. Copy and paste works with any AI app.
- **Also:** quick calories, copy a meal, add again, a goal calculator, weight tracking, and backup and restore.

There is no server and no account. Everything is saved in the browser on the phone. See `privacy.html`.

## Put it online with GitHub Pages

1. Open your organization on github.com and click **New repository**.
   - Name: `plate-count-app.github.io`, using your organization's exact name followed by `.github.io`. The app will then live at `https://<org>.github.io/`. Any other name, such as `plate-count`, also works and gives `https://<org>.github.io/plate-count/`.
   - Choose **Public** and click **Create repository**.
2. On the new repository page, click **uploading an existing file**.
3. Drag in **everything inside** this folder: `index.html`, `app.js`, `sw.js`, `manifest.webmanifest`, `privacy.html`, `README.md`, `.nojekyll` and the `icons` and `vendor` folders. Then click **Commit changes**.
   - If your file browser hides `.nojekyll`, skip it; the app works without it.
4. Go to **Settings → Pages**. Under "Build and deployment", choose **Deploy from a branch**, then branch **main** and folder **/ (root)**, and click **Save**.
5. After a minute or two the address appears at the top of that page. Open it on your iPhone in **Safari**, then tap **Share → Add to Home Screen**.

### Updating later
Upload the changed files to the repository again with **Add file → Upload files**; they replace the old ones. The app picks up the new version the next time it opens with a connection.

## Connecting an AI (for each person)

| Option | Where to get it | Cost |
|---|---|---|
| OpenRouter | "Log in with OpenRouter" in the app | Pay-as-you-go credits; some models are free |
| Google Gemini | aistudio.google.com → Get API key | Free tier with daily limits |
| OpenAI | platform.openai.com → API keys | Pay per use (separate from ChatGPT Plus) |
| Anthropic | console.anthropic.com → API keys | Pay per use (separate from a Claude plan) |
| Claude subscription | The Claude version of the app (link inside) | Included in the Claude plan |
| Any AI app | "Copy and paste" in the app | Whatever plan you already have |

**iPhone note:** if "Log in with OpenRouter" doesn't come back to the app when it's opened from the home screen, log in once in Safari instead, or paste an OpenRouter key.

## Files

- `index.html`: the page layout and styles
- `app.js`: all app logic
- `sw.js`: offline support (saves the app's own files only)
- `vendor/zxing.min.js`: barcode decoding (@zxing/library 0.20.0)
- `icons/`: home screen icons
