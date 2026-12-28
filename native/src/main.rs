#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod local;
mod providers;
mod remote;
mod storage;
use std::sync::atomic::Ordering;
use storage::Storage;
use tauri::{Emitter, Manager};
type Result<T> = std::result::Result<T, &'static str>;

#[tauri::command]
fn check_sources(store: tauri::State<'_, Storage>) -> Result<Vec<providers::Batch>> {
    use providers::Provider;
    if !store.check {
        return Err("blocked");
    }
    let feed = store.root.join("example.feed.json");
    let vault = store.root.join("Demo Notes");
    std::fs::create_dir(&vault).map_err(|_| "storage")?;
    std::fs::write(&feed, include_bytes!("../../examples/demo.feed.json"))
        .map_err(|_| "storage")?;
    std::fs::write(vault.join("Lab.md"), "# Lab\n[[Method]]").map_err(|_| "storage")?;
    std::fs::write(vault.join("Method.md"), "# Method\nFixture").map_err(|_| "storage")?;
    let binding = |path: std::path::PathBuf| -> Result<providers::Binding> {
        Ok(providers::Binding {
            target: path
                .canonicalize()
                .map_err(|_| "storage")?
                .to_string_lossy()
                .to_string(),
            ..Default::default()
        })
    };
    Ok(vec![
        local::JsonFeed.read(&binding(feed)?, None)?,
        local::Vault.read(&binding(vault)?, None)?,
    ])
}

fn main() {
    let check = std::env::args().any(|a| a == "--self-check");
    let app = tauri::Builder::default()
        .setup(move |app| {
            let root = app.path().app_data_dir()?;
            let store = match Storage::open(root, check) {
                Ok(x) => x,
                Err(code) => {
                    if !check {
                        let _ = rfd::MessageDialog::new()
                            .set_title("Research Routes")
                            .set_description(if code == "locked" {
                                "工作区已在其他窗口打开。\nWorkspace already open."
                            } else {
                                "无法读取本机工作区。\nCannot access workspace."
                            })
                            .show();
                    }
                    return Err(code.into());
                }
            };
            app.manage(providers::Sources::init(&store.root)?);
            app.manage(store);
            Ok(())
        })
        .on_window_event(|win, ev| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = ev {
                if win
                    .try_state::<Storage>()
                    .is_some_and(|s| s.ready.load(Ordering::Acquire))
                    && win.emit("rr-close", ()).is_ok()
                {
                    api.prevent_close()
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            storage::load_workspace,
            storage::save_workspace,
            storage::native_ready,
            storage::finish_close,
            storage::check_complete,
            check_sources,
            storage::import_project,
            storage::export_file,
            providers::connect,
            providers::sync_source,
            providers::disconnect,
            providers::authorize,
            remote::open_original
        ])
        .build(tauri::generate_context!());
    let Ok(app) = app else {
        eprintln!("Research Routes failed to initialize");
        std::process::exit(1);
    };
    app.run(|handle, event| {
        if let tauri::RunEvent::ExitRequested { api, .. } = event {
            if handle
                .try_state::<Storage>()
                .is_some_and(|s| s.ready.load(Ordering::Acquire))
                && handle.emit("rr-close", ()).is_ok()
            {
                api.prevent_exit();
            }
        }
    });
}
