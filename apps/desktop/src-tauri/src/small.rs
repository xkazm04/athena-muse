//! Her small window: made when it is first called for, called by a shortcut of the whole system, and with one way over
//! to the main window (ADR 0225). The shortcut is the person's: it is kept beside their data, read before there is any
//! page, and Settings says when another program has it already.

use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, State, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

use crate::tray;

pub const LABEL: &str = "athena";

/// How it comes.
const USUAL: &str = "Ctrl+Shift+Space";
/// What is offered instead, the first that nobody has.
const OTHERS: [&str; 4] = ["Ctrl+Alt+Space", "Alt+Shift+Space", "Ctrl+Shift+Enter", "Ctrl+Alt+A"];
/// The file it is kept in, in the data folder: the shortcut in words, or `OFF`.
const FILE: &str = "shortcut";
const OFF: &str = "off";

/// The person's choice, and how it stands with the system.
pub struct Chord {
    kept_in: PathBuf,
    /// None: they want no shortcut.
    keys: Option<String>,
    /// The system gave it to us.
    ours: Option<Shortcut>,
}

pub type SharedChord = Mutex<Chord>;

/// What Settings is told.
#[derive(Serialize)]
pub struct ShortcutNow {
    keys: Option<String>,
    usual: &'static str,
    /// Another program has it.
    taken: bool,
    /// One that nobody has, when theirs is taken.
    free: Option<&'static str>,
}

/// The shortcut `words` name, unless it would take a key away from every other program: it needs Ctrl, Alt or the
/// system's key, or is one of the keys above the letters.
fn fits(words: &str) -> Option<Shortcut> {
    let chord = Shortcut::from_str(words).ok()?;
    let held = chord.mods.intersects(Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER);
    let above = matches!(chord.key.to_string().strip_prefix('F').map(str::parse::<u8>), Some(Ok(1..=24)));
    (chord.key != Code::Escape && (held || above)).then_some(chord)
}

/// What the file says; the usual one where there is none, or none that can be read.
fn read(kept_in: &Path) -> Option<String> {
    match std::fs::read_to_string(kept_in) {
        Ok(words) if words.trim() == OFF => None,
        Ok(words) if fits(words.trim()).is_some() => Some(words.trim().to_string()),
        _ => Some(USUAL.to_string()),
    }
}

impl Chord {
    fn of(data_dir: &Path) -> Self {
        let kept_in = data_dir.join(FILE);
        Self { keys: read(&kept_in), kept_in, ours: None }
    }

    /// Asks the system for the kept one.
    fn hold(&mut self, app: &AppHandle) {
        let Some(chord) = self.keys.as_deref().and_then(fits) else { return };
        match app.global_shortcut().register(chord) {
            Ok(()) => self.ours = Some(chord),
            Err(e) => eprintln!("could not register {}: {e}", self.keys.as_deref().unwrap_or_default()),
        }
    }

    fn now(&self, app: &AppHandle) -> ShortcutNow {
        let taken = self.keys.is_some() && self.ours.is_none();
        // each is asked for and given back at once: the system has no other way to say whether one is free
        let is_free = |words: &&&str| {
            let shortcuts = app.global_shortcut();
            fits(words).is_some_and(|chord| shortcuts.register(chord).is_ok() && shortcuts.unregister(chord).is_ok())
        };
        ShortcutNow {
            keys: self.keys.clone(),
            usual: USUAL,
            taken,
            free: if taken { OTHERS.iter().find(is_free).copied() } else { None },
        }
    }
}

/// Called once, when the app starts.
pub fn begin(app: &AppHandle, data_dir: &Path) {
    let mut chord = Chord::of(data_dir);
    chord.hold(app);
    app.manage(Mutex::new(chord));
}

/// So long is the shortcut down before it is held and not pressed.
const HELD_MS: u64 = 350;
/// A system that repeats a key that is held does it at least this often: later it is another press, and the release of
/// the one before was missed.
const AGAIN_MS: u128 = 900;

/// The shortcut while it is down.
#[derive(Default)]
struct Down {
    /// Which press this is, so a wait that belongs to an older one knows it.
    n: u64,
    last: Option<Instant>,
    /// The person was in the window already when they pressed it.
    was_in: bool,
    /// Its page was told that it is held.
    told: bool,
}

/// What letting go of the shortcut asks for.
#[derive(Debug, PartialEq)]
enum Up {
    Nothing,
    PutAway,
    /// The page is told, and whether the person was in it before.
    Tell(bool),
}

impl Down {
    /// Which press this is; None when it is the last one, repeated by the system.
    fn press(&mut self, now: Instant, was_in: bool) -> Option<u64> {
        let again = self.last.is_some_and(|t| now.duration_since(t).as_millis() < AGAIN_MS);
        self.last = Some(now);
        if again {
            return None;
        }
        (self.n, self.was_in, self.told) = (self.n + 1, was_in, false);
        Some(self.n)
    }

    /// Whether press `n` is still down after the wait: then it is held.
    fn hold(&mut self, n: u64) -> bool {
        self.told = self.n == n && self.last.is_some();
        self.told
    }

    fn release(&mut self) -> Up {
        if self.last.take().is_none() {
            return Up::Nothing;
        }
        match (self.told, self.was_in) {
            (true, was_in) => Up::Tell(was_in),
            (false, true) => Up::PutAway,
            (false, false) => Up::Nothing,
        }
    }
}

static DOWN_NOW: Mutex<Down> = Mutex::new(Down { n: 0, last: None, was_in: false, told: false });

/// Tells its page that the shortcut is held, or was let go. A page that is still being made finds it kept.
fn tell_hold(app: &AppHandle, on: bool, was: bool) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.eval(format!("window.athenaHeld={on};window.dispatchEvent(new CustomEvent('athena:hold',{{detail:{{on:{on},was:{was}}}}}))"));
    }
}

/// Any shortcut pressed is hers: the app asks the system for no other. Pressed, it brings the window up, or puts it away
/// once it is let go; held, her page listens for as long.
pub fn pressed(app: &AppHandle, state: ShortcutState) {
    let mut down = DOWN_NOW.lock().unwrap_or_else(|e| e.into_inner());
    if state == ShortcutState::Released {
        let up = down.release();
        drop(down);
        return match up {
            Up::Nothing => {}
            Up::PutAway => put_away(app),
            Up::Tell(was) => tell_hold(app, false, was),
        };
    }
    let was_in = worked_in(app);
    let Some(n) = down.press(Instant::now(), was_in) else { return };
    drop(down);
    let app = app.clone();
    std::thread::spawn(move || {
        if !was_in {
            summon(&app);
        }
        std::thread::sleep(Duration::from_millis(HELD_MS));
        if DOWN_NOW.lock().unwrap_or_else(|e| e.into_inner()).hold(n) {
            tell_hold(&app, true, was_in);
        }
    });
}

/// The shortcut of her small window, and whether another program has it.
#[tauri::command(async)]
pub fn small_shortcut(app: AppHandle, chord: State<'_, SharedChord>) -> ShortcutNow {
    chord.lock().unwrap_or_else(|e| e.into_inner()).now(&app)
}

/// The person chose another one, or none. The one before stays when this cannot be had: `unfit` when it would take a
/// plain key away, `taken` when another program has it.
#[tauri::command(async)]
pub fn choose_small_shortcut(app: AppHandle, chord: State<'_, SharedChord>, keys: Option<String>) -> Result<ShortcutNow, &'static str> {
    let mut mine = chord.lock().unwrap_or_else(|e| e.into_inner());
    let next = match &keys {
        Some(words) => Some(fits(words).ok_or("unfit")?),
        None => None,
    };
    if next != mine.ours || next.is_none() {
        if let Some(new) = next {
            app.global_shortcut().register(new).map_err(|_| "taken")?;
        }
        if let Some(old) = mine.ours.take() {
            let _ = app.global_shortcut().unregister(old);
        }
    }
    mine.ours = next;
    mine.keys = keys;
    if let Err(e) = std::fs::write(&mine.kept_in, mine.keys.as_deref().unwrap_or(OFF)) {
        eprintln!("could not keep the shortcut: {e}");
    }
    Ok(mine.now(&app))
}

/// Held while the window is looked for and made, so two calls at once make one.
static SUMMONING: Mutex<()> = Mutex::new(());

/// How wide its window is, as `tauri.conf.json` makes it: the line, and the room its shadow falls in.
const WIDTH: f64 = 688.0;
/// Its upper edge stands so far down the screen.
const DOWN: f64 = 0.2;
/// The line never takes more of the screen than this, whatever it has to say.
const MOST: f64 = 0.5;
/// The room its shadow falls in, above and below together.
const AROUND: f64 = 48.0;

/// Where its upper left corner goes on a screen whose free part begins at `at` and is `size` large, in the screen's own pixels.
fn corner(at: (i32, i32), size: (u32, u32), scale: f64) -> (i32, i32) {
    let left = (f64::from(size.0) - WIDTH * scale) / 2.0;
    (at.0 + left.max(0.0) as i32, at.1 + (f64::from(size.1) * DOWN) as i32)
}

/// The screen the pointer is on: that is the one the person looks at.
fn looked_at(app: &AppHandle) -> Option<Monitor> {
    let at = app.cursor_position().ok()?;
    app.monitor_from_point(at.x, at.y).ok().flatten().or_else(|| app.primary_monitor().ok().flatten())
}

/// The person works in it. Told by the window itself: what the system answers when asked is about the frame around its page.
static WORKED_IN: AtomicBool = AtomicBool::new(false);

pub fn focused(is: bool) {
    WORKED_IN.store(is, Ordering::SeqCst);
}

/// Comes up where the person looks. One that is up already stays where it is.
fn front(window: &WebviewWindow) {
    if !window.is_visible().unwrap_or(false) {
        if let Some(screen) = looked_at(window.app_handle()) {
            let area = screen.work_area();
            let (x, y) = corner((area.position.x, area.position.y), (area.size.width, area.size.height), screen.scale_factor());
            let _ = window.set_position(PhysicalPosition::new(x, y));
        }
    }
    let _ = window.show();
    let _ = window.set_focus();
}

/// Its page says how high it is by now: the window is never larger than what is drawn in it, for whatever it covers cannot
/// be clicked.
#[tauri::command]
pub fn small_height(window: WebviewWindow, height: f64) {
    if window.label() != LABEL || !height.is_finite() {
        return;
    }
    let screen = window.current_monitor().ok().flatten().map(|m| f64::from(m.work_area().size.height) / m.scale_factor());
    let _ = window.set_size(LogicalSize::new(WIDTH, height.clamp(1.0, screen.unwrap_or(1000.0) * MOST + AROUND)));
}

/// Brings it to the front. It is made the first time it is called for, so a day without it costs no page of its own,
/// and kept from then on; the first time it shows once its page has loaded.
/// Never on the main thread: on Windows a window made there waits for itself.
fn summon(app: &AppHandle) {
    let _one = SUMMONING.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(window) = app.get_webview_window(LABEL) {
        return front(&window);
    }
    let Some(config) = app.config().app.windows.iter().find(|w| w.label == LABEL) else { return };
    let shown = AtomicBool::new(false);
    let made = WebviewWindowBuilder::from_config(app, config).and_then(|window| {
        window
            .on_page_load(move |window, load| {
                // only its first load: a page that loads again leaves a window that was put away alone
                if load.event() == PageLoadEvent::Finished && !shown.swap(true, Ordering::SeqCst) {
                    front(&window);
                    // held since before there was a page to tell
                    let down = DOWN_NOW.lock().unwrap_or_else(|e| e.into_inner());
                    let (held, was_in) = (down.told && down.last.is_some(), down.was_in);
                    drop(down);
                    if held {
                        tell_hold(window.app_handle(), true, was_in);
                    }
                }
            })
            .build()
    });
    if let Err(e) = made {
        eprintln!("could not open her small window: {e}");
    }
}

/// The person is in it, not only is it up behind their work.
fn worked_in(app: &AppHandle) -> bool {
    WORKED_IN.load(Ordering::SeqCst) && app.get_webview_window(LABEL).is_some_and(|w| w.is_visible().unwrap_or(false))
}

fn put_away(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(LABEL) {
        let _ = window.hide();
    }
}

/// Same as the shortcut, for a button in the main window.
#[tauri::command]
pub fn toggle_athena(app: AppHandle) {
    if worked_in(&app) {
        return put_away(&app);
    }
    std::thread::spawn(move || summon(&app));
}

/// So long at most is what one window hands the other.
const WHAT_MAX: usize = 1000;

/// The word for the main window's page: `what` is told as data, never run.
fn told(what: &str) -> Option<String> {
    let known = what.len() <= WHAT_MAX && serde_json::from_str::<serde_json::Value>(what).is_ok_and(|v| v.is_object());
    known.then(|| format!("window.dispatchEvent(new CustomEvent('athena:open',{{detail:{}}}))", serde_json::Value::from(what)))
}

/// Opens the main window at what her small one shows (`lumen/shell/asked.ts` reads `what`), and puts the small one away.
/// Whatever is signed is signed there.
#[tauri::command]
pub fn open_in_main(app: AppHandle, what: String) -> Result<(), &'static str> {
    let word = told(&what).ok_or("not something to open")?;
    tray::open_main(&app);
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.eval(word);
    }
    put_away(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shortcut_never_takes_a_plain_key_from_the_other_programs() {
        for words in ["Ctrl+Shift+Space", "Alt+KeyK", "Super+Digit1", "F9", "Shift+F2", "Ctrl+Alt+ArrowUp"] {
            assert!(fits(words).is_some(), "{words}");
        }
        for words in ["Space", "KeyA", "Shift+KeyA", "Enter", "Ctrl", "", "Ctrl+Escape", "Ctrl+Nothing"] {
            assert!(fits(words).is_none(), "{words}");
        }
        for words in OTHERS.iter().chain([&USUAL]) {
            assert!(fits(words).is_some(), "{words}");
        }
    }

    #[test]
    fn the_persons_shortcut_is_read_before_there_is_a_page_and_a_broken_file_is_the_usual_one() {
        let folder = std::env::temp_dir().join(format!("athena-shortcut-{}", std::process::id()));
        std::fs::create_dir_all(&folder).unwrap();
        let file = folder.join(FILE);
        assert_eq!(read(&file).as_deref(), Some(USUAL));
        std::fs::write(&file, "Ctrl+Alt+KeyA\n").unwrap();
        assert_eq!(read(&file).as_deref(), Some("Ctrl+Alt+KeyA"));
        std::fs::write(&file, "off").unwrap();
        assert_eq!(read(&file), None);
        std::fs::write(&file, "KeyA").unwrap();
        assert_eq!(read(&file).as_deref(), Some(USUAL));
        std::fs::remove_dir_all(&folder).unwrap();
    }

    #[test]
    fn it_stands_in_the_middle_of_the_upper_third_of_the_screen_that_is_looked_at() {
        assert_eq!(corner((0, 0), (1920, 1032), 1.0), (616, 206));
        // a second screen to the left, with letters half as large again
        assert_eq!(corner((-2560, 0), (2560, 1400), 1.5), (-1796, 280));
        // and one that is narrower than the line
        assert_eq!(corner((0, 0), (600, 900), 1.0), (0, 180));
    }

    #[test]
    fn a_shortcut_that_is_held_is_told_once_and_a_short_press_puts_away_what_they_were_in() {
        let mut down = Down::default();
        let t = Instant::now();
        let ms = Duration::from_millis;
        // a short press brings it, and another one puts it away
        assert_eq!(down.press(t, false), Some(1));
        assert_eq!(down.release(), Up::Nothing);
        assert!(!down.hold(1));
        assert_eq!(down.press(t + ms(200), true), Some(2));
        assert_eq!(down.release(), Up::PutAway);
        // held: what the system repeats is no press, and letting go ends it once
        assert_eq!(down.press(t + ms(400), false), Some(3));
        assert_eq!(down.press(t + ms(900), false), None);
        assert!(down.hold(3));
        assert_eq!(down.release(), Up::Tell(false));
        assert_eq!(down.release(), Up::Nothing);
        // the wait of an older press says nothing about this one, and a release that never came holds nobody up
        assert_eq!(down.press(t + ms(3000), true), Some(4));
        assert!(!down.hold(3));
        assert_eq!(down.press(t + ms(6000), true), Some(5));
    }

    #[test]
    fn what_one_window_tells_the_other_stays_data() {
        assert_eq!(told(r#"{"a":"b"}"#).unwrap(), r#"window.dispatchEvent(new CustomEvent('athena:open',{detail:"{\"a\":\"b\"}"}))"#);
        assert_eq!(told("alert(1)"), None);
        assert_eq!(told("[1]"), None);
        assert_eq!(told(&format!(r#"{{"a":"{}"}}"#, "x".repeat(WHAT_MAX))), None);
    }
}
