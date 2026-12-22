# ChatToPDF 2

Save a ChatGPT conversation as a PDF with speaker labels, syntax-highlighted code, diagrams, tables, math and pictures. The ZIP includes a Chrome extension, an offline file and the React, JavaScript and Tailwind CSS source. No server, database, API key or Node installation is required to use the bundled app.

## Put Convert chat to PDF in ChatGPT

1. In File Explorer, right-click the ZIP and choose **Extract All**. Set your **Desktop** as the destination. The ZIP contains a folder named `ChatToPDF`. If you have made changes to an older copy, keep a backup or extract into a separate folder.
2. In Chrome, open `chrome://extensions`. Turn on **Developer mode** and choose **Load unpacked**. Select `Desktop\ChatToPDF\extension`. This is the folder containing `manifest.json`. Chrome uses files from this folder, so keep it in place.
3. Refresh the ChatGPT tab in your usual signed-in Chrome profile. Open a conversation and wait for the latest answer to finish. Expand any sections you want to include.
4. Click **Convert chat to PDF**. Look next to Share or along the right side of the page. On a narrow screen, a download icon appears. You can also use the **ChatToPDF** item in Chrome's Extensions menu.
5. Check the message count, first and last messages, diagrams and page breaks in the preview. Change the title, layout or font size if needed. Leave **Render diagrams** on to see the drawings.
6. Choose **Download PDF**. Chrome uses the document title as the filename. It saves to the configured download folder or asks for a destination.

If you already installed a previous build of the extension, replace its files, click **Reload** on its Chrome extensions card, then refresh your ChatGPT tabs. You can disable or remove it on that same page.

## Import a chat by URL

From the extension preview, select **Chat link**. Paste a link such as `https://chatgpt.com/c/…` or `https://chatgpt.com/share/…` and click **Import from link**. You can also open the extension from Chrome's Extensions menu on another site. A tab will open for the selected chat. The extension waits up to a minute for it to load and returns to the preview. If sign-in takes longer, use the button on the conversation page.

Use the Chrome profile that already has access to the conversation. You do not need to publish your private chat or provide a password to ChatToPDF. The extension ignores URL query parameters and fragments and accepts only supported HTTPS links on chatgpt.com.

## Paste or open a file without installing the extension

Double-click **ChatToPDF.html** in the extracted folder. Use **Import chat** and choose **Paste chat** or **Open file**. You can also drag a file into the preview. The standalone file can open a ChatGPT link in a new browser tab. Reading that tab automatically requires the extension.

| Input | What to expect |
| --- | --- |
| ChatGPT ZIP or conversations JSON | Select a conversation by title. Use **Switch chat** to choose another. The importer follows the selected branch when recorded. This is useful for long conversations with unloaded messages. |
| Markdown, plain text or clipboard | Speaker labels, headings, lists, links, tables, inline and fenced code, math, Mermaid and complete SVGs. Text without speaker labels becomes one ChatGPT reply. |
| HTML | Formatted turns, inline SVG, embedded raster images, code and supported older exports with embedded conversation data. |
| SVG file | Open a diagram by itself or insert it inside a conversation using **Edit chat** and **Add image**. |
| PNG, JPEG, WebP or GIF | Paste a picture or use **Add image** at the insertion point. A PDF contains a static image. |

### Try pasting this example

~~~~markdown
You:
What happens to a message if processing fails?

ChatGPT:
The worker processes each message. It retries temporary failures and sends repeated failures to a dead-letter queue.

```mermaid
flowchart TD
  Queue --> Worker
  Worker -->|Done| Delete
  Worker -->|Retry| Queue
  Queue -->|Retry limit| DLQ
```

```java
public record OrderCreated(long orderId, String customerId) {}
```

| Queue | Purpose |
| --- | --- |
| Main queue | Deliver new messages |
| Dead-letter queue | Hold repeated failures for review |
~~~~

Use a language after the opening backticks for highlighting. Use `mermaid` for diagram source. A complete SVG drawing can appear in a code block or on its own lines. Use `$...$` or `\(...\)` for inline math and `$$...$$` or `\[...\]` for a separate formula.

## When a figure or message is missing

- Only messages present on the page can be captured. Scroll to load earlier replies, check the last reply, then try again. A ChatGPT export ZIP or conversations JSON is preferable if the page still contains only part of the chat.
- If a drawing appears as text, check **Render diagrams**. In **Edit chat**, confirm that the SVG includes both `<svg ...>` and `</svg>`, or that the Mermaid source is complete. Unsupported or invalid markup falls back to source with a warning. Ordinary snippets retain their code format.
- The extension can capture inline SVG, readable canvases and loaded pictures. Protected cross-origin images, frames, some embedded tools and interactive widgets can be inaccessible. If the clipboard also omitted the picture, insert a saved image or screenshot via **Edit chat** → **Add image**.
- Only static SVG elements and selected drawing attributes are kept. Some custom styles or labels may look different. ChatToPDF reflows content for a paper page and excludes the ChatGPT controls and sidebar.
- For a chat without a header button, refresh it after installation or use the Chrome toolbar extension. If ChatGPT changes its page structure, paste the chat or import an export file.

## Saving and privacy

- **Download PDF** creates high-resolution page images with a searchable text layer and web links. Diagram labels remain graphical. Text extraction can vary for formulas, emoji and some writing systems.
- For native text and vector printing, open the arrow next to **Download PDF**, choose **Print / Save as PDF**, and select **Save as PDF**. Match the page size, enable background graphics and turn off browser headers and footers.
- ChatToPDF formats and exports locally. The extension runs on chatgpt.com and reads the selected conversation when you request a conversion. Opening a URL loads ChatGPT in Chrome as usual. The converter has no external processing service and requests no cookie, history or clipboard permissions.
- Close the preview tab to clear the in-memory chat and edits. PDFs remain on your computer. Remote image links in pasted or imported text are skipped. The ZIP importer can match local raster attachments by asset ID.
- ZIP files are limited to 900 MB and extracted conversation data to 300 MB. For larger archives, extract a numbered conversations JSON file. Local raster images are limited to 15 MB each and archived images to 50 MB per conversation. Very long chats can exhaust browser memory.

## Keyboard shortcuts

| Windows or Linux | macOS | Action |
| --- | --- | --- |
| Ctrl+V | ⌘V | Paste a conversation into the workspace |
| Ctrl+O | ⌘O | Open the import dialog |
| Ctrl+Enter | ⌘Enter | Apply pasted or edited text |
| Ctrl+S | ⌘S | Download PDF |
| Ctrl+P | ⌘P | Open the print dialog |
| Esc | Esc | Close a dialog |

## Develop locally

Use Node.js 22.12 or newer with npm. This PowerShell example locates your Desktop even when OneDrive redirects it.

```powershell
Set-Location (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ChatToPDF')
npm ci
npm run dev
```

Open the local URL printed by Vite. For the extension, edit the source under `browser` and `src`, run `npm run build` and reload the unpacked extension. The development server provides the standalone interface. Installing dependencies and downloading Chromium require network access.

| Command | Purpose |
| --- | --- |
| `npm test` | Run parser, diagram and pagination checks. |
| `npm run build` | Regenerate `ChatToPDF.html`, `dist`, `extension` and third-party notices. |
| `npx playwright install chromium` | Install Chromium for browser tests. |
| `npm run test:browser` | Test the built offline app, page breaks, rendering, print layout, image insertion, ZIP import and PDF downloads. |
| `npm run test:extension` | Launch the unpacked extension with full Chromium in a temporary profile. Test the button, link import and PDF download on a locally supplied conversation fixture. |
| `npm run test:bridge` | Run those actions with a simulated Chrome messaging connection on a headless shell without an extension host. |
| `npm run format` | Format source, configuration and tests. |

Run the build before browser tests. Screenshots and test PDFs go to `test-output`. Set `CHROMIUM_PATH` to choose an existing executable. Both extension tests use a local test page and require no ChatGPT account.

## Source map

| Files | Responsibility |
| --- | --- |
| `browser/manifest.json`, `browser/background.js`, `browser/capture.js` | Chrome integration, page button, visible messages and figures |
| `src/live.js` | Link validation, tab messaging and import warnings |
| `src/main.jsx`, `src/Settings.jsx`, `src/Dialogs.jsx` | Preview, settings, import, editing and export controls |
| `src/conversation.js`, `src/imports.js`, `src/images.js` | Message parsing, archive selection, HTML conversion and local images |
| `src/diagrams.js`, `src/render.js` | SVG handling, Markdown, Highlight.js, Mermaid and KaTeX |
| `src/pagination.js`, `src/export.js` | Page measurement, break selection, PDF generation and print |
| `src/document.css`, `src/ui.css` | Document and Tailwind interface styles |
| `scripts/distribute.mjs` | Prepare the portable file, extension and dependency notices |

Bundled libraries and fonts have their own licenses in `THIRD-PARTY-NOTICES.md`.
