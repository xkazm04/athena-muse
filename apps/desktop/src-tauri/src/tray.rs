//! Staying on for schedules and night work (LIFECYCLE.md, 5 and 6). Closing the main window while a
//! schedule is on or a project has night work hides Athena to a tray icon and the daemon keeps running; Quit
//! in the tray ends both. The window asks the person first, once (`standing/leaving.ts`). A second launch
//! reaches the Athena already running, and `--background` (the Task Scheduler entry, made by the
//! daemon) starts her hidden.

use std::net::TcpStream;
use std::sync::Mutex;
use std::time::Duration;

use serde_json::Value;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, State, Wry};

use crate::daemon::{self, Daemon, DaemonInfo};

/// The argument the Task Scheduler entry starts her with.
const BACKGROUND_FLAG: &str = "--background";
const TRAY_ID: &str = "athena";
/// How long closing waits for the daemon to say what keeps running.
const ASK_WAIT: Duration = Duration::from_secs(2);
/// A background start with nothing to do ends after this: the daemon has had its first look by then.
const IDLE_CHECK: Duration = Duration::from_secs(60);

/// How long the window has to say it heard that it was asked to close. A page that is broken or not drawn
/// yet says nothing, and the window is put away without a question.
const HEARD_WAIT: Duration = Duration::from_millis(1500);

/// Whether a close still waits for the window's word.
pub type Waiting = Mutex<bool>;

/// The tray's words: English until the window sends the person's language (`tray_words`).
pub struct Words {
    open: String,
    quit: String,
    tip: String,
}

pub type TrayWords = Mutex<Words>;

pub fn words() -> TrayWords {
    Mutex::new(Words {
        open: "Open Athena".into(),
        quit: "Quit Athena".into(),
        tip: "Athena is on for your schedules and night work".into(),
    })
}

pub fn wants_background<I: IntoIterator<Item = String>>(args: I) -> bool {
    args.into_iter().any(|a| a == BACKGROUND_FLAG)
}

#[derive(Debug, PartialEq)]
enum Close {
    Tray,
    Quit,
}

/// What closing the main window does, from `GET /standing` as `(status, body)`: schedules that are on
/// (`active`), projects with night work (`night`) or on another computer too (`both`), and the word that she
/// renews herself (`renews`) keep her. With no answer,
/// `Err(alive)`: a daemon that is only busy keeps running (the tray has Quit), a gone one does not.
fn on_close(answer: Result<(u16, String), bool>) -> Close {
    match answer {
        Ok((200, body)) => {
            let said = serde_json::from_str::<Value>(&body).unwrap_or_default();
            let runs = ["active", "night", "both"].iter().any(|k| said[*k].as_u64().unwrap_or(0) > 0);
            if runs || said["renews"].as_bool().unwrap_or(false) {
                Close::Tray
            } else {
                Close::Quit
            }
        }
        Ok(_) => Close::Quit,
        Err(true) => Close::Tray,
        Err(false) => Close::Quit,
    }
}

fn alive(conn: &DaemonInfo) -> bool {
    conn.url.strip_prefix("http://").is_some_and(|addr| TcpStream::connect(addr).is_ok())
}

fn ask(app: &AppHandle) -> Close {
    let shared = app.state::<Daemon>().inner().clone();
    let conn = match daemon::info_now(&shared) {
        daemon::Now::Up(conn) => conn,
        // Coming back after it stopped: what runs on her is not lost by closing the window now.
        daemon::Now::Returning => return Close::Tray,
        daemon::Now::Absent => return Close::Quit,
    };
    on_close(crate::browser::http(&conn, "GET", "/standing", None, ASK_WAIT).map_err(|_| alive(&conn)))
}

/// The main window was asked to close. Off the event thread: it asks the daemon first.
pub fn closing(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || match ask(&app) {
        Close::Tray => {
            *app.state::<Waiting>().lock().unwrap() = true;
            tell(&app, "athena:closing");
            std::thread::sleep(HEARD_WAIT);
            if std::mem::take(&mut *app.state::<Waiting>().lock().unwrap()) {
                let inner = app.clone();
                let _ = app.run_on_main_thread(move || put_away(&inner));
            }
        }
        Close::Quit => app.exit(0),
    });
}

#[derive(Debug, PartialEq)]
enum Said {
    Heard,
    Away,
    Quit,
}

/// What the window answers to being asked to close; a word this build does not know keeps her running.
fn said_by(answer: &str) -> Said {
    match answer {
        "heard" => Said::Heard,
        "quit" => Said::Quit,
        _ => Said::Away,
    }
}

/// The window heard that it was asked to close, or says what the person chose.
#[tauri::command]
pub fn window_closing(app: AppHandle, state: State<'_, Waiting>, answer: String) {
    *state.lock().unwrap() = false;
    match said_by(&answer) {
        Said::Heard => {}
        Said::Away => {
            let inner = app.clone();
            let _ = app.run_on_main_thread(move || put_away(&inner));
        }
        Said::Quit => app.exit(0),
    }
}

/// Tells the window it went out of sight or came back, so what it shows as unread stays true.
fn tell(app: &AppHandle, event: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!("window.dispatchEvent(new Event('{event}'))"));
    }
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let state = app.state::<TrayWords>();
    let words = state.lock().unwrap();
    let open = MenuItem::with_id(app, "open", &words.open, true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", &words.quit, true, None::<&str>)?;
    Menu::with_items(app, &[&open, &quit])
}

fn show_tray(app: &AppHandle) -> tauri::Result<()> {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        return tray.set_visible(true);
    }
    let tip = app.state::<TrayWords>().lock().unwrap().tip.clone();
    let mut tray = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(tip)
        .menu(&menu(app)?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => open_main(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app).map(|_| ())
}

/// Hides the main window behind the tray icon. With no tray there would be no way to quit, so she
/// quits.
fn put_away(app: &AppHandle) {
    if let Err(e) = show_tray(app) {
        eprintln!("could not show the tray icon: {e}");
        app.exit(0);
        return;
    }
    tell(app, "athena:away");
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

/// Shows the main window, from the tray or a second launch.
pub fn open_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    tell(app, "athena:back");
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_visible(false);
    }
}

/// A `--background` start: the tray icon and no window. Started for nothing, she ends again.
pub fn started_hidden(app: &AppHandle) {
    if let Err(e) = show_tray(app) {
        eprintln!("could not show the tray icon: {e}");
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(IDLE_CHECK);
        let hidden = app.get_webview_window("main").is_some_and(|w| !w.is_visible().unwrap_or(true));
        if hidden && ask(&app) == Close::Quit {
            app.exit(0);
        }
    });
}

/// The window sends the tray's words in the person's language.
#[tauri::command]
pub fn tray_words(app: AppHandle, state: State<'_, TrayWords>, open: String, quit: String, tip: String) {
    *state.lock().unwrap() = Words { open, quit, tip: tip.clone() };
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = menu(&app) {
            let _ = tray.set_menu(Some(menu));
        }
        let _ = tray.set_tooltip(Some(tip));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn said(body: &str) -> Result<(u16, String), bool> {
        Ok((200, body.to_string()))
    }

    #[test]
    fn a_schedule_that_is_on_keeps_her_in_the_tray() {
        assert_eq!(on_close(said(r#"{"active":2,"backstop":{}}"#)), Close::Tray);
    }

    #[test]
    fn a_project_with_night_work_keeps_her_in_the_tray() {
        assert_eq!(on_close(said(r#"{"active":0,"night":1}"#)), Close::Tray);
    }

    #[test]
    fn who_renews_herself_or_shares_a_project_with_another_computer_stays() {
        assert_eq!(on_close(said(r#"{"active":0,"night":0,"renews":true}"#)), Close::Tray);
        assert_eq!(on_close(said(r#"{"active":0,"night":0,"both":1}"#)), Close::Tray);
        assert_eq!(on_close(said(r#"{"active":0,"night":0,"renews":false,"both":0}"#)), Close::Quit);
    }

    #[test]
    fn with_none_on_closing_quits_as_before() {
        assert_eq!(on_close(said(r#"{"active":0,"night":0}"#)), Close::Quit);
        assert_eq!(on_close(said("not json")), Close::Quit);
        assert_eq!(on_close(Ok((404, String::new()))), Close::Quit);
    }

    #[test]
    fn a_busy_daemon_is_kept_and_a_gone_one_is_not() {
        assert_eq!(on_close(Err(true)), Close::Tray);
        assert_eq!(on_close(Err(false)), Close::Quit);
    }

    #[test]
    fn only_a_plain_quit_from_the_window_ends_her() {
        assert_eq!(said_by("quit"), Said::Quit);
        assert_eq!(said_by("heard"), Said::Heard);
        assert_eq!(said_by("away"), Said::Away);
        assert_eq!(said_by("something newer"), Said::Away);
    }

    #[test]
    fn only_the_background_flag_starts_hidden() {
        let args = |a: &[&str]| a.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        assert!(wants_background(args(&["athena.exe", "--background"])));
        assert!(!wants_background(args(&["athena.exe"])));
    }
}
