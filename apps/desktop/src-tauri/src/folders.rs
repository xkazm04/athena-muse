//! Which folder the person means (ADR 0189): chosen in the system's own dialog, or let go of over the window. Both hand
//! the page a path and nothing else: no window may ask the dialog plugin itself for anything, and what lies in the folder
//! is only ever read by the daemon, once the person asks for it.

use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

/// The event that hands the main window the folder that was dropped (`lib/windows.ts`).
pub const DROPPED: &str = "athena://dropped";
/// What the page puts beside the files it hands over, so that no other message is taken for a drop. Plain words: at
/// anything else the frame's own listener, which is asked first, fails, and then nobody else is asked.
#[cfg(any(windows, test))]
const MARK: &str = "\"athena-folder\"";

/// The system's dialog for one folder; null when it was closed without one.
#[tauri::command]
pub async fn pick_folder(app: AppHandle, title: String) -> Option<String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        app.dialog().file().set_title(title.chars().take(120).collect::<String>()).blocking_pick_folder()
    });
    picked.await.ok().flatten()?.into_path().ok().map(|p| p.to_string_lossy().into_owned())
}

/// The first of what was dropped that is a folder.
#[cfg(any(windows, test))]
fn folder_of(paths: impl IntoIterator<Item = String>) -> Option<String> {
    paths.into_iter().find(|p| std::path::Path::new(p).is_dir())
}

/// Listens for what the page was dropped on it. The browser tells a page only a folder's name; its path it tells the
/// shell, and only for what the person let go of there. Tauri's own drop would take every drop away from the page.
#[cfg(windows)]
pub fn listen(main: &tauri::WebviewWindow) {
    let app = tauri::Manager::app_handle(main).clone();
    let asked = main.with_webview(move |view| {
        if let Err(e) = unsafe { drops::listen(&view, app) } {
            eprintln!("could not listen for dropped folders: {e}");
        }
    });
    if let Err(e) = asked {
        eprintln!("could not listen for dropped folders: {e}");
    }
}

/// Elsewhere a folder is chosen or typed.
#[cfg(not(windows))]
pub fn listen(_main: &tauri::WebviewWindow) {}

#[cfg(windows)]
mod drops {
    use tauri::Emitter;
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2File, ICoreWebView2WebMessageReceivedEventArgs2};
    use webview2_com::{take_pwstr, WebMessageReceivedEventHandler};
    use windows::core::{Interface, PWSTR};

    pub unsafe fn listen(view: &tauri::webview::PlatformWebview, app: tauri::AppHandle) -> windows::core::Result<()> {
        let core = view.controller().CoreWebView2()?;
        let mut token = 0;
        core.add_WebMessageReceived(
            &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut said = PWSTR::null();
                args.WebMessageAsJson(&mut said)?;
                if take_pwstr(said) != super::MARK {
                    return Ok(());
                }
                let Ok(with) = args.cast::<ICoreWebView2WebMessageReceivedEventArgs2>() else { return Ok(()) };
                let all = with.AdditionalObjects()?;
                let mut count = 0;
                all.Count(&mut count)?;
                let mut paths = Vec::new();
                for i in 0..count {
                    let Ok(file) = all.GetValueAtIndex(i).and_then(|x| x.cast::<ICoreWebView2File>()) else { continue };
                    let mut path = PWSTR::null();
                    file.Path(&mut path)?;
                    paths.push(take_pwstr(path));
                }
                let _ = app.emit_to("main", super::DROPPED, super::folder_of(paths));
                Ok(())
            })),
            &mut token,
        )
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn only_a_folder_is_taken_from_what_was_dropped() {
        let here = env!("CARGO_MANIFEST_DIR").to_string();
        let file = format!("{here}/Cargo.toml");
        assert_eq!(super::folder_of([file.clone(), here.clone()]), Some(here));
        assert_eq!(super::folder_of([file, "nowhere".into()]), None);
    }

    /// The page says the same word (`lib/windows.ts`).
    #[test]
    fn the_page_and_the_shell_mean_the_same_drop() {
        let page = include_str!("../../src/lib/windows.ts");
        assert!(page.contains(super::MARK) && page.contains(super::DROPPED));
    }

    /// The dialog plugin is there for `pick_folder`; its own commands, which open and save files, are for no window.
    #[test]
    fn no_window_may_ask_the_dialog_itself() {
        for file in ["default", "main", "page"] {
            let path = format!("{}/capabilities/{file}.json", env!("CARGO_MANIFEST_DIR"));
            assert!(!std::fs::read_to_string(path).unwrap().contains("dialog:"), "{file}");
        }
    }
}
