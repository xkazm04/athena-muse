//! A web page for the person, in their own browser, which is not Athena's child.
//!
//! Windows makes the program it opens a page with a child of the one that asked. An installer ends the window with
//! everything it started (`windows/hooks.nsh`), and the page a newer Athena is downloaded from is opened here: the
//! browser would be ended while it runs that very installer, and the installer with it. So the shell starts itself
//! once more, only to ask, and that one is gone a moment later: Windows keeps no line from the browser to a program
//! that is no more. The service does the same (`in_browser.py`).

use std::process::Command;
use std::time::Duration;

/// `Athena.exe --open-link <address>`: asks for the page and ends.
const WORD: &str = "--open-link";
/// Windows may still be handing the page over when the call is back.
const STAYS: Duration = Duration::from_secs(2);

/// Web pages and nothing else: Windows would start a program of that name as gladly.
fn is_page(url: &str) -> bool {
    let start = url.get(..8).unwrap_or(url).to_ascii_lowercase();
    start.starts_with("https://") || start.starts_with("http://")
}

/// The page this start is for, when it is one that only opens a page.
fn asked(mut args: impl Iterator<Item = String>) -> Option<Option<String>> {
    (args.nth(1)? == WORD).then(|| args.next().filter(|url| is_page(url)))
}

/// Whether this start was only for a page. Asked before there is an app.
pub fn opened() -> bool {
    let Some(page) = asked(std::env::args_os().map(|a| a.to_string_lossy().into_owned())) else { return false };
    if let Some(url) = page {
        let _ = tauri_plugin_opener::open_url(url, None::<&str>);
        std::thread::sleep(STAYS);
    }
    true
}

#[tauri::command]
pub fn open_link(url: String) -> Result<(), String> {
    if !is_page(&url) {
        return Err("only a web page is opened in the browser".into());
    }
    let own = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut asks = Command::new(own);
    asks.args([WORD, &url]);
    // A browser stands where it was started from, and Windows removes no folder a program stands in: not in the install
    // folder, or it would be left behind when Athena is removed.
    if let Some(windows) = std::env::var_os("SystemRoot") {
        asks.current_dir(windows);
    }
    asks.spawn().map(drop).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn start(args: &[&str]) -> Option<Option<String>> {
        asked(std::iter::once("Athena.exe").chain(args.iter().copied()).map(String::from))
    }

    #[test]
    fn a_start_for_a_page_is_told_from_every_other() {
        assert_eq!(start(&[]), None);
        assert_eq!(start(&["--background"]), None);
        assert_eq!(start(&["--background", WORD]), None);
        assert_eq!(start(&[WORD, "https://example.org/a?b=c&d=e"]), Some(Some("https://example.org/a?b=c&d=e".into())));
        // it ends without a window all the same
        assert_eq!(start(&[WORD]), Some(None));
        assert_eq!(start(&[WORD, r"C:\Windows\System32\calc.exe"]), Some(None));
    }

    #[test]
    fn only_a_web_page_is_opened() {
        assert!(is_page("https://example.org") && is_page("HTTP://example.org"));
        for other in ["", "file:///C:/a.exe", "calc.exe", "ms-settings:", "javascript:1", "https:/x", "éééééééé"] {
            assert!(!is_page(other), "{other}");
            assert!(open_link(other.into()).is_err(), "{other}");
        }
    }
}
