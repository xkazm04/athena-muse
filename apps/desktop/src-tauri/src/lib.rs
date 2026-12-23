//! Athena's desktop shell: two windows (`main`, `athena`) over one loopback daemon (ADR 0002), and
//! her browser's tabs (`page-<n>`, ADR 0013).

mod browser;
mod daemon;
mod tray;

use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use daemon::{Daemon, DaemonInfo, Refusal};

/// Show and focus her window, or hide it when it is already up.
fn toggle(app: &AppHandle) {
    let Some(window) = app.get_webview_window("athena") else { return };
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
    } else {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// `{url, token}` for the daemon; waits through its first start.
#[tauri::command]
async fn daemon_info(state: State<'_, Daemon>) -> Result<DaemonInfo, Refusal> {
    let shared = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || daemon::wait_for_info(&shared))
        .await
        .map_err(|e| Refusal { why: "spawn", words: e.to_string() })?
}

/// "Try again" on a service that stopped.
#[tauri::command]
fn daemon_retry(state: State<'_, Daemon>) {
    daemon::retry(state.inner());
}

/// Same as the global shortcut, for a button in the main window.
#[tauri::command]
fn toggle_athena(app: AppHandle) {
    toggle(&app);
}

pub fn run() {
    let shared = daemon::new_shared();
    let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space);

    let mut builder = tauri::Builder::default();
    // One Athena on the person's own data: a second launch (the Task Scheduler entry, a second double
    // click) reaches the running one. A run on a data folder of its own (ADR 0065) stays apart.
    if daemon::own_data() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !tray::wants_background(args) {
                tray::open_main(app);
            }
        }));
    }

    let app = builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, pressed, event| {
                    if *pressed == shortcut && event.state() == ShortcutState::Pressed {
                        toggle(app);
                    }
                })
                .build(),
        )
        .manage(shared.clone())
        .manage(tray::words())
        .invoke_handler(tauri::generate_handler![
            daemon_info,
            daemon_retry,
            toggle_athena,
            browser::browser_reply,
            tray::tray_words
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                browser::forget(window.app_handle(), window.label());
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label().starts_with("page-") {
                    // A tab of her browser closes alone.
                } else if window.label() == "athena" {
                    // Her window is summoned again with the shortcut; closing only puts her away.
                    api.prevent_close();
                    let _ = window.hide();
                } else {
                    // Quits, unless a schedule is on: then she stays in the tray (`tray.rs`).
                    api.prevent_close();
                    tray::closing(window.app_handle());
                }
            }
        })
        .setup(move |app| {
            let data_dir = daemon::data_dir(app.path().app_data_dir()?);
            daemon::start(shared.clone(), data_dir.clone());
            let hands = browser::new_shared(data_dir);
            app.manage(hands.clone());
            browser::start(app.handle().clone(), hands, shared.clone());
            // Another app may own the chord; Athena still works from the button.
            if let Err(e) = app.global_shortcut().register(shortcut) {
                eprintln!("could not register Ctrl+Shift+Space: {e}");
            }
            // The main window is made hidden, so a background start never flashes it.
            if tray::wants_background(std::env::args()) {
                tray::started_hidden(app.handle());
            } else if let Some(main) = app.get_webview_window("main") {
                let _ = main.show();
                let _ = main.set_focus();
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building the Athena shell");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            let shared = app.state::<Daemon>();
            daemon::stop(shared.inner());
        }
    });
}
