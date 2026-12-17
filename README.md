# Pulse

Record and replay six-lead ECGs from a KardiaMobile 6L or 6L Max in your browser. Pulse uses Web Bluetooth for capture and WebGL2 for the live trace. Explore the built-in sample without a device, account, or API key.

**[Open Pulse](https://pulse-ecg.pages.dev/)** · [Run locally](#development) · [Health chat](#health-chat) · [Device accounts](#optional-device-account)

> Pulse is an independent, experimental project with no affiliation to AliveCor. Do not use it for diagnosis, emergency assessment, or treatment decisions.

![Pulse desktop monitor with six simulated ECG leads and a 30-second recording selected](docs/screenshots/monitor.png)

## Screenshots

| Mobile monitor | Bluetooth pairing | Health review |
| :---: | :---: | :---: |
| [![Mobile six-lead playback](docs/screenshots/mobile.png)](docs/screenshots/mobile.png) | [![Illustrated finger placement and pairing instructions](docs/screenshots/pairing.png)](docs/screenshots/pairing.png) | [![Mobile AI review with a beat-spacing chart](docs/screenshots/mobile-review.png)](docs/screenshots/mobile-review.png) |

These screenshots use a simulated ECG and a mock AI response. [View the full desktop review](docs/screenshots/review.png).

## Getting started

Press **Play** to explore the sample, or choose **Import CSV** to open a compatible recording. Use **Me** to create a separate history for each person. Pulse starts in local mode. Pair a recorder to enable the optional **Cloud account**.

### Optional device account

1. Click **Pair Kardia** on the device card. Leave Bluetooth enabled on the device running Pulse. Close the Kardia app on other devices and turn off Bluetooth temporarily on a previously paired phone. Press lightly with two fingers of each hand on the corresponding silver pad. Choose **Choose Kardia** and select the K6LMax or Kardia6L name. Continue holding until device details appear. Pairing alone does not start an ECG. You can turn Bluetooth back on for your other phone after using Pulse.
2. Open **Cloud account** after pairing. For a new account, select **Claim device**, give the first profile a name and choose a unique password of at least 12 characters. Save it in a password manager. There is no password reset. For an existing account use **Unlock**, including when pairing the same recorder on a new browser. Reloading Pulse requires pairing again. Successful recording setup also pairs the recorder. You can clear the selection in Device details while locked.
3. Choose **Add profile** for each person with their consent. Check the selected name before each import or recording. Profiles have separate history and reviews. Everyone with the account credentials can see all profiles. Use the pencil to rename a profile.
4. New recordings, imports and health chats are saved to the active profile. Local history is separate. To transfer a previous recording, export its CSV and import it while unlocked with the intended profile selected. Reviews are not carried in the CSV. Refresh cloud history to pick up changes from another device. Avoid editing the same reading on two devices at once.
5. Use **Lock account** before leaving a shared device. Reloading also locks the account. The browser needs connectivity for all cloud operations. If saving fails, retry or export before leaving. Choosing **Keep in tab** leaves unsaved changes in memory only.

Pulse checks the Kardia recording service and subscribes to the command channel, then releases the connection. The UI displays manufacturer, model, hardware, firmware and battery when available. [Web Bluetooth blocks the hardware serial](https://github.com/WebBluetoothCG/registries/blob/master/gatt_blocklist.txt). Pulse hashes the [browser-assigned device ID](https://developer.mozilla.org/en-US/docs/Web/API/BluetoothDevice/id) for the initial account. A second browser may receive a different ID. To locate the account there, Pulse uses a separate PBKDF2 lookup derived from the full advertised device name and password. It still authenticates with the original account salt. Raw device names and Bluetooth IDs are excluded from the storage API.

Pairing gates the app interface. It cannot attest physical ownership to the server. Bluetooth names may repeat. Use a strong, unique password. The same recorder can get a separate account if claimed with a different password from a new browser. Browsers without Web Bluetooth can only use local mode.

The app derives separate authentication and AES-256-GCM encryption material using PBKDF2-SHA256 with a random account salt and 600,000 iterations. The API receives a derived authentication token over HTTPS. D1 stores its verifier, the salt, lookup ID, encrypted profile list and encrypted recording entries with opaque row IDs and revisions. Server metadata can reveal approximate sizes and record counts. The raw password, raw serial and AI keys are excluded from the storage API. Encryption depends on trusting the browser, the site code, and the deployment account. App limits are 40 profiles and 500 recordings per cloud account.

## Record and replay

### Hands-free recording

1. Select the person and recording length in **Monitor**. Turn on **Auto-record** below the recording controls. If prompted, hold both pads and choose the recorder in the Bluetooth picker. Pulse remembers the switch for that device in this browser. After a reload, select the device again.
2. Leave Monitor visible. While **Listening** is shown, hold both pads. If the recorder is already awake it may connect immediately. The countdown starts with the first samples. **Stop** during the countdown saves nothing.
3. Lift your fingers when finished. Return to Monitor and wait for **Listening** before the next reading. Pulse waits for about eight seconds of quiet to reduce repeat triggers. Turn the switch off for manual recording.

Pulse uses the paired recorder waking up as a proxy for contact. It cannot sense individual fingers. It watches for Bluetooth advertisements when available and otherwise tries to reconnect to that recorder. A wake-up can happen without good electrode contact. Listening pauses in History, dialogs and hidden tabs. Keep the page visible through the capture. The active profile and storage mode apply automatically. AI review still requires a separate send action.

### Manual recording

Select 30, 60, or 120 seconds next to **Record ECG**, choose **Record ECG**, then follow the connection guide. Select the device in the browser picker. Close any other Kardia reader first. Pairing to a computer can require re-pairing on the phone. Follow the device's own instructions for electrode placement. Leave the tab visible. The animated count-in skips the first 900 sample pairs (three seconds at 300 Hz) before the selected duration begins. Stopping during the countdown saves nothing. Stopping later keeps a partial recording. A browser or OS that doesn't expose Web Bluetooth can use **Import CSV**.

For a previous Swift capture, import the file named `samples.csv`. Pulse also imports its own CSV files. All imports expect consecutive numbered 300 Hz samples, two signed 16-bit channels and a maximum of ten minutes. The History date for an import reflects import time. The export keeps raw I and II, plus calculated III, aVR, aVL and aVF.

- The lead selector switches between all six leads and one lead. Display settings control relative amplitude, time window and baseline removal. The graph may clip large peaks. Download the CSV for the original values.
- The estimated bpm opens signal details. Estimates use median peak spacing, an experimental detector and rejection of some intervals. High counts can indicate motion or contact problems. Neither calibration nor polarity has been verified.
- For a review, select **Analyze recording**. The app asks before sending anything. Image-capable models receive the full ECG as consecutive, time-labeled six-lead PNGs in one request. Each image covers up to six seconds. A 60-second recording produces ten images. Browse them with the preview arrows or slider before sending. Playback position only affects the separate six-second PNG export.
- The app caches its own static files for offline use. AI requests require internet access. Browser storage may be cleared or evicted. Keep backups of important recordings.

## Phone or tablet

Open [pulse-ecg.pages.dev](https://pulse-ecg.pages.dev/) on your phone. Cloud storage requires the Pages Function and D1 binding.

Use Chrome on Android for live Bluetooth where supported. For browsers without Web Bluetooth, including iOS Safari, transfer a CSV and use replay, export and AI review. When available, use the browser's Install or Add to Home Screen action. Offline access begins after the first successful online load and cache installation. Local history is per origin and browser profile.

## Health chat

![Example desktop report and follow-up chat for a simulated ECG](docs/screenshots/review.png)

Select **Analyze recording** to preview the data and request an initial review. The prompt asks about the estimated heart rate, beat timing, signal reliability, potential health significance, and questions for a clinician. The simulated sample is labeled separately. The analysis is educational and can be wrong. For emergency symptoms contact local emergency services immediately. See [American Heart Association warning signs](https://www.heart.org/en/health-topics/heart-attack/warning-signs-of-a-heart-attack).

- The first response to each analysis uses structured JSON. The app validates it before displaying an AI impression, specific concerns with supporting observations, signal quality and next steps. **Normal-looking pattern** refers only to the submitted recording. **Potentially abnormal** requires a specific concern worth discussing. **Inconclusive** means the evidence is limited or unclear. Timing statistics alone, partial recordings, high sensor counts or poor quality cannot receive the normal-looking label. These experimental labels are independent of AliveCor and cannot rule out a medical problem. The rate and beat-spacing plot come from Pulse’s local detector. The plot shows successive accepted intervals in order and rescales to the recording. The signal indicator only describes suitability for timing estimates. It cannot establish heart health.
- Follow-ups use ordinary text. Earlier text reviews remain readable. Choose **Analyze again** to request a new visual review.
- Ask follow-up questions below the review. A question is saved before requesting a response. If interrupted, reopen the chat to retry or discard that question. Unsent drafts are temporary.
- In **History**, select the chat bubble next to a recording to resume. Older single reviews open as the first message. A chat on a simulated sample creates a saved entry marked as simulated. Local mode saves in this browser. With a cloud account unlocked, the conversation is encrypted with the recording. Anyone with account access can read all profiles’ conversations.
- Reading a saved conversation does not require a provider key. After reloading, enter a key again unless you chose to remember it. Each follow-up sends the latest analysis, up to six recent exchanges since that analysis, your new question, the same recording statistics and all waveform images approved for that review when the model supports them. This can increase the cost of each message. Earlier excerpt-only chats retain their original strip. Choose **Analyze again** to approve a full review. The selected provider can receive earlier messages written with another provider. Avoid personal identifiers in your questions.
- **Analyze again** starts a new analysis using the current playback position. Older messages stay visible without being included in the next analysis. Export the transcript using the monitor download menu. Delete the chat alone with the trash button inside Health chat. Deleting the recording also removes its chat.

## AI settings and privacy

In Settings, select OpenAI, Gemini, Anthropic or DeepSeek. Choose a preset from Model ID or select **Other** to enter an exact ID. Presets are bundled for offline use and were checked on December 17, 2026. OpenAI, Gemini, Anthropic and [DeepSeek Flash](https://api-docs.deepseek.com/guides/vision/) use image input. [DeepSeek V4 Pro](https://api-docs.deepseek.com/quick_start/pricing/) and unknown DeepSeek model IDs receive statistics only. For a previous statistics-only review, choose **Analyze again** with Flash and confirm the waveform preview to share the entire recording. Choose a model available on your account. Enter a key and press **Test** to check the current provider and model without saving. This sends a short prompt and, for image providers, a generated blue square. It can incur API charges. No recordings are included. API access, billing and browser request support depend on the provider.

- The provider and model are saved locally. By default, reloading clears your key. Select **Remember API key in this browser** separately for each provider you want to keep. You can switch providers, enter several keys, then choose **Save settings** once. The last selected provider becomes active. To forget one provider’s key, select it, uncheck the box and save, then reload any open tabs. Each remembered key is encrypted using AES-GCM and kept in a separate IndexedDB database alongside a non-extractable browser key. Anyone using this browser profile can use it across Pulse profiles, even after locking the cloud account. It is never included in backups or cloud sync. Never embed a shared key in this build. Browser code and extensions can access an entered key. Use a trusted personal device and a restricted, low-limit key. Avoid entering keys on an untrusted deployment.
- The selected provider receives the approved ECG images if applicable, peak intervals, approximate rate, duration, signal statistics and an educational prompt. No raw CSV, device identifier, profile name, timestamp or other recording history is attached automatically. Follow-ups include recent conversation text as described above. The provider may log requests or charge the account. Cancelling a request cannot recall already transmitted data.
- In local mode, recordings and conversations use IndexedDB without additional application encryption. Delete a recording in History to remove its saved chat. Downloaded copies remain separate. Keep exported files private.
- This app and AI output are unvalidated. Never use them to diagnose, rule out a condition or make treatment decisions. For emergency symptoms, contact local emergency services immediately.

## Development

Use Node.js 22.12+ or a later supported release with npm.

```sh
git clone https://github.com/SnakeO/pulse-ecg.git
cd pulse-ecg
npm ci
npm run build
npm run preview
```

Open [localhost:4317](http://localhost:4317) in Chrome. The preview supports local storage without a Cloudflare account. On macOS, **Launch Pulse.command** starts the preview after installation and build. For hot reload, run `npm run dev`. Each browser profile and origin has its own local history.

### Tests and screenshots

| Command | Coverage |
| --- | --- |
| `npm test` | Protocol decoding, CSV, signal processing, analysis validation and chat history |
| `npm run check` | Playback, mock Bluetooth, provider requests, key persistence and offline reload |
| `node test/auto.mjs` | Hands-free capture, Bluetooth fallback, pause, cancellation and rearming |
| `node test/screenshots.mjs` | Regenerates the five README images in a clean Chrome profile |
| `node test/cloud.mjs` | Account and encrypted storage flows against the local Pages server |

The browser checks require Google Chrome. Keep the preview running for `npm run check` and screenshots. These checks use synthetic records and mock provider responses. They do not validate physical connectivity, paid API access or diagnostic accuracy.

### Optional Cloudflare setup

Copy `wrangler.example.jsonc` to `wrangler.jsonc` and set your own Pages project name and D1 database ID. Keep the binding named `DB`. The local configuration is ignored by Git.

With Wrangler installed and the app built, initialize a fresh local database and run the Pages server. Run `node test/cloud.mjs` in another terminal.

```sh
wrangler d1 execute pulse-ecg-vault --local --file schema.sql
wrangler pages dev dist --port 8796 --ip 127.0.0.1
```

For a hosted instance, create your own Pages project and D1 database, configure the [Pages D1 binding](https://developers.cloudflare.com/pages/functions/bindings/), and initialize the new database with `schema.sql` using `--remote`. Only databases from the older serial-based build need `migrations/0001_pairing.sql`. Deploy from the project root using `wrangler pages deploy dist --project-name YOUR_PROJECT --branch main`. Keep deployment credentials outside the project.

## References

Protocol background is available in [kardia-rs](https://github.com/ShaneBreazeale/kardia-rs), [KardiaMobile 6L protocol notes](https://github.com/ipanalytics/KardiaMobile-6L-Unlocked-Reverse-Engineering), the [Swift reader](https://github.com/Skjld-labs/kardia-ecg-reader-macos-public) and the [web reader](https://github.com/cmorche/kardia-ecg-web). See [Chrome Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth), [AliveCor's 6L guide](https://alivecor.com/assets/old/previous-labeling/km6l_ifu/19LB01.02%20English.pdf), [API key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety), and [heart attack warning signs](https://www.heart.org/en/health-topics/heart-attack/warning-signs-of-a-heart-attack). Dependency notices are in `public/licenses.txt`.
