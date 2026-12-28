[中文主页](README.md) · [Release notes](https://github.com/hiofq8787-148ujh/research-routes/releases/tag/v1.0.1-beta.1) · [Gallery](docs/gallery.md) · [Report a problem](https://github.com/hiofq8787-148ujh/research-routes/issues/new/choose)

# Research Routes

**A local workspace for following a result back to its evidence.** Start with a question, connect experiments and derivations, then zoom from a whole project to a single reading. Each step can hold a method, findings, evidence, a status and the next task. The interface is available in English and Simplified Chinese.

[![A sample project showing two temperature measurements, paired differences and a chart of six readings](docs/images/map.png)](docs/images/map.png)

## Try version 1.0.1

| File | Who it is for |
| --- | --- |
| [Offline demo and four templates](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-Trial.zip) | Unzip and open `Research-Routes.html` in a modern browser. Reloading resets edits. Live connections are disabled. |
| [Windows installer](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-Windows-x64.exe) | Windows 10 or 11 on x64. Installs for the current user. If WebView2 is missing, the installer offers to fetch the runtime from Microsoft. |
| [macOS universal disk image](https://github.com/hiofq8787-148ujh/research-routes/releases/download/v1.0.1-beta.1/Research-Routes-1.0.1-macOS-universal.dmg) | macOS 13 or later. Drag Research Routes to Applications. Includes Apple silicon and Intel builds. |

This is a **public beta**. The Windows installer is unsigned. The Mac build is ad hoc signed and has no Apple notarization. Your OS may block the download or first launch. Keep system protection enabled. Check the [SHA-256 values](docs/SHA256SUMS.txt) and choose the offline demo if you cannot verify a build. Apple silicon passed a local startup self-check. Intel Mac and Windows still need real-device validation.

## Your first map

1. Select **Overview → Import project**. Pick `templates/paired-experiment.json` from the demo package. The sample readings and project names are fictional. For an empty project, choose **New project** instead.
2. Click a step. Its details show what changed, the next action and the steps it depends on. Switch between a single branch, a direction and the full project. Solid lines mark prerequisites. Dashed lines mark references.
3. Use the menu next to the zoom percentage. At 72% you can scan titles and status. At 100% you see the task. At 139% you get the result. At 194% you see the next action and two readings. At 229% you can preview up to six rows or a note. Open **Evidence** for the full record.
4. Pick **Edit** to add data as `label = value unit`, one measurement per line. Write inline math between single dollar signs and display math between double dollar signs. The proof example walks through the least-squares property of the mean.
5. Use **+** to add steps. Pick one or more prerequisites, or add a reference without asserting a sequence. Drag cards on the project map to arrange them. Use Ctrl/⌘ K to search and Ctrl/⌘ 0 to fit the map.
6. Use the top-right menu to export a project JSON for another computer, or create a PNG, SVG, PDF or PowerPoint presentation. PowerPoint includes a map and editable step summaries.

[![A selected proof with an equation on the map and a detailed derivation in the side panel](docs/images/proof-detail.png)](docs/images/proof-detail.png)

## Optional sources

GitHub and local Git read commit history. Obsidian reads local Markdown notes and resolvable wiki links. Notion reads an authorized page and its top-level blocks. Custom sources use a [JSON feed](docs/plugin-feed.schema.json). Choose the sources you need under **Plugins**. The desktop app works without accounts.

Read-only sync runs at startup and then every 30 minutes by default while the app is open. You can turn it off. It does not push commits or edit your notes. Projects and previews are stored in local, unencrypted files. Tokens stay in memory unless you choose to use the OS credential store. Exports omit credentials, connection settings and source caches. Text, data or excerpts you added to steps are included. Review them before sharing.

The trial includes a temperature comparison, a mathematical derivation, a desktop testing snapshot and a blank research plan. The recorded timings apply only to the documented test environment. No continuous cloud sync or account is required.

[Quick start](docs/Quick-Start.txt) · [Build notes](docs/build.md) · [Plugin example](examples/demo.feed.json) · [Apache-2.0](LICENSE) · [Third-party notices](NOTICE)
