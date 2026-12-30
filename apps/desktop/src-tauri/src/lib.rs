//! Athena's desktop shell: two windows (`main`, `athena`) over one loopback daemon (ADR 0002), and
//! her browser's tabs (`page-<n>`, ADR 0013). A page she wrote for a project is a frame in `main` (`pages.rs`).

mod browser;
mod daemon;
mod folders;
mod links;
mod pages;
mod tray;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, RunEvent, State, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use daemon::{Daemon, DaemonInfo, Refusal};

/// Held while her window is looked for and made, so two calls at once make one.
static SUMMONING: Mutex<()> = Mutex::new(());

fn front(window: &WebviewWindow) {
    let _ = window.show();
    let _ = window.set_focus();
}

/// Brings her window to the front. It is made the first time it is called for, so a day without it
/// costs no page of its own, and kept from then on; the first time it shows once its page has loaded.
/// Never on the main thread: on Windows a window made there waits for itself.
fn summon(app: &AppHandle) {
    let _one = SUMMONING.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(window) = app.get_webview_window("athena") {
        return front(&window);
    }
    let Some(config) = app.config().app.windows.iter().find(|w| w.label == "athena") else { return };
    let shown = AtomicBool::new(false);
    let made = WebviewWindowBuilder::from_config(app, config).and_then(|window| {
        window
            .on_page_load(move |window, load| {
                // only its first load: a page that loads again leaves a window she put away alone
                if load.event() == PageLoadEvent::Finished && !shown.swap(true, Ordering::SeqCst) {
                    front(&window);
                }
            })
            .build()
    });
    if let Err(e) = made {
        eprintln!("could not open her window: {e}");
    }
}

/// Hide her window when it is up, else bring it to the front.
fn toggle(app: &AppHandle) {
    match app.get_webview_window("athena") {
        Some(window) if window.is_visible().unwrap_or(false) => {
            let _ = window.hide();
        }
        _ => {
            let app = app.clone();
            std::thread::spawn(move || summon(&app));
        }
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

/// Her window in front, for the main window to hand it something (`lib/windows.ts`).
#[tauri::command]
async fn show_athena(app: AppHandle) {
    let _ = tauri::async_runtime::spawn_blocking(move || summon(&app)).await;
}

pub fn run() {
    if links::opened() {
        return;
    }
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

    let app = pages::door(builder)
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_dialog::init())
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
        .manage(tray::Waiting::new(false))
        .invoke_handler(tauri::generate_handler![
            daemon_info,
            daemon_retry,
            links::open_link,
            toggle_athena,
            show_athena,
            browser::browser_reply,
            pages::page_walls,
            pages::page_walls_heard,
            tray::tray_words,
            tray::window_closing,
            folders::pick_folder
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
                    // Quits, unless something runs on: then the window asks once and she stays in the tray (`tray.rs`).
                    api.prevent_close();
                    tray::closing(window.app_handle());
                }
            }
        })
        .setup(move |app| {
            let data_dir = daemon::data_dir(app.path().app_data_dir()?);
            let place = daemon::Place {
                data_dir: data_dir.clone(),
                resources: app.path().resource_dir().ok(),
                identity: app.config().identifier.clone(),
                quit: {
                    let (app, data) = (app.handle().clone(), data_dir.clone());
                    Box::new(move || {
                        let main = app.get_webview_window("main");
                        daemon::note_window(&data, main.is_some_and(|w| !w.is_visible().unwrap_or(true)));
                        app.exit(0);
                    })
                },
            };
            daemon::start(shared.clone(), place);
            let hands = browser::new_shared(data_dir);
            app.manage(hands.clone());
            browser::start(app.handle().clone(), hands, shared.clone());
            pages::watch(app.handle().clone());
            if let Some(main) = app.get_webview_window("main") {
                pages::keep_in(&main, shared.clone());
                folders::listen(&main);
            }
            // Another app may own the chord; Athena still works from the button.
            if let Err(e) = app.global_shortcut().register(shortcut) {
                eprintln!("could not register Ctrl+Shift+Space: {e}");
            }
            // The app draws the main window's frame itself (ADR 0129); on macOS the system's stays.
            #[cfg(target_os = "macos")]
            if let Some(main) = app.get_webview_window("main") {
                let _ = main.set_decorations(true);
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

#[cfg(test)]
mod tests {
    use serde_json::Value;

    const CAPABILITIES: [&str; 3] = [
        include_str!("../capabilities/default.json"),
        include_str!("../capabilities/main.json"),
        include_str!("../capabilities/page.json"),
    ];
    /// Commands no capability has to grant: none today. One listed here is refused to every window.
    const UNGRANTED: [&str; 0] = [];

    /// The names between `open` and the next `]`.
    fn listed<'a>(source: &'a str, open: &str) -> Vec<&'a str> {
        let rest = source.split_once(open).expect(open).1;
        let list = rest.split_once(']').expect("a closing bracket").0;
        list.split(',')
            .map(|n| n.trim().trim_matches('"').rsplit("::").next().unwrap_or(""))
            .filter(|n| !n.is_empty())
            .collect()
    }

    /// The windows each capability that grants `command` covers.
    fn granted_to(command: &str) -> Vec<String> {
        holds(&format!("allow-{}", command.replace('_', "-")))
    }

    /// The windows that hold `permission`.
    fn holds(permission: &str) -> Vec<String> {
        CAPABILITIES
            .iter()
            .map(|c| serde_json::from_str::<Value>(c).expect("a capability is JSON"))
            .filter(|c| c["permissions"].as_array().unwrap().iter().any(|p| p == permission))
            .flat_map(|c| c["windows"].as_array().unwrap().clone())
            .map(|w| w.as_str().unwrap().to_string())
            .collect()
    }

    fn handled() -> Vec<&'static str> {
        listed(include_str!("lib.rs"), "generate_handler![")
    }

    #[test]
    fn every_command_is_declared_and_granted() {
        let declared = listed(include_str!("../build.rs"), ".commands(&[");
        assert!(handled().len() >= 4, "{:?}", handled());
        for command in handled() {
            assert!(declared.contains(&command), "{command} is not declared in build.rs");
            assert!(UNGRANTED.contains(&command) || !granted_to(command).is_empty(), "no capability grants {command}");
        }
    }

    #[test]
    fn her_window_is_made_when_it_is_first_called_for() {
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let windows = config["app"]["windows"].as_array().unwrap();
        let made: Vec<_> = windows.iter().filter(|w| w["create"] != false).map(|w| w["label"].as_str().unwrap()).collect();
        assert_eq!(made, ["main"]);
        assert!(windows.iter().any(|w| w["label"] == "athena"), "`summon` makes it from here");
    }

    #[test]
    fn the_main_window_draws_its_own_frame_and_may_do_what_a_frame_does() {
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let windows = config["app"]["windows"].as_array().unwrap();
        let main = windows.iter().find(|w| w["label"] == "main").unwrap();
        assert_eq!(main["decorations"], false);
        for control in ["minimize", "toggle-maximize"] {
            assert_eq!(holds(&format!("core:window:allow-{control}")), ["main"], "{control}");
        }
        for control in ["close", "start-dragging"] {
            assert!(holds(&format!("core:window:allow-{control}")).iter().any(|w| w == "main"), "{control}");
        }
    }

    /// A page may drag, and a file is dropped on the window (W1.4, W1.8): on Windows Tauri takes both away
    /// unless the window says so.
    #[test]
    fn the_main_window_leaves_dragging_to_its_pages() {
        let config: Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let windows = config["app"]["windows"].as_array().unwrap();
        assert_eq!(windows.iter().find(|w| w["label"] == "main").unwrap()["dragDropEnabled"], false);
    }

    #[test]
    fn the_shells_own_controls_are_for_the_main_window_and_a_page_gets_one_command() {
        for command in ["tray_words", "window_closing", "daemon_retry", "page_walls", "page_walls_heard", "pick_folder"] {
            assert_eq!(granted_to(command), ["main"], "{command}");
        }
        for command in handled() {
            let on_pages = granted_to(command).iter().any(|w| w.starts_with("page"));
            assert_eq!(on_pages, command == "browser_reply", "{command}");
        }
    }
}
