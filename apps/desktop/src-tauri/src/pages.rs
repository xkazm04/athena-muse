//! The door a page of hers comes in by (ADR 0170): a protocol of its own, `design:`.
//!
//! Each showing has an address nobody can guess and that opens once: the ticket the window was given is the
//! name of the host (`http://design.<ticket>.localhost/` on Windows, `design://<ticket>/` elsewhere). The shell
//! brings the ticket to the daemon and hands over what comes back only when the headers that shut the page in
//! are on it. The page's own code is a stranger's, whoever wrote it.
//!
//! Beside the door: the listener on this computer that hears whether a page of ours gets out (`page_walls`, tried at
//! every start), and the watch over a page that fills the computer's memory.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::http::{Request, Response};
use tauri::{Builder, Manager, State, Wry};

use crate::daemon::{self, Daemon, DaemonInfo};

pub const SCHEME: &str = "design";
/// The headers taken over from the daemon; whatever else it sends stays here.
const HEADERS: [&str; 8] = [
    "content-security-policy", "connection-allowlist", "permissions-policy", "content-type",
    "x-content-type-options", "x-dns-prefetch-control", "referrer-policy", "cache-control",
];
/// What the policy of every page must hold, or the page is not handed over.
const MUST: [&str; 4] = ["default-src 'none'", "frame-src 'none'", "form-action 'none'", "sandbox allow-scripts"];
/// What stands where no page opens: nothing, shut in like every page.
const SHUT: &str = "default-src 'none'; sandbox";
const FETCH_LIMIT: Duration = Duration::from_secs(20);
const PAGE_MAX: u64 = 32 * 1024 * 1024;
/// How long a page of ours has to try the walls before its listener ends by itself.
const WALLS_LIMIT: Duration = Duration::from_secs(30);

/// A page was handed over and may be running: the watch looks only then.
#[derive(Default)]
pub struct Open(AtomicBool);

/// What was heard from the page that tries the walls.
struct Heard {
    label: String,
    http: u16,
    udp: u16,
    /// Its page was handed over; a second time it is not.
    shown: bool,
    came: Vec<String>,
    over: bool,
}

#[derive(Clone, Default)]
pub struct Walls(Arc<Mutex<Option<Heard>>>);

/// Where the page that tries the walls stands, and what it may try to reach.
#[derive(Serialize)]
pub struct Trying {
    label: String,
    http: u16,
    udp: u16,
}

/// The ticket a request brings: the first name of its host, in the letters a ticket has.
fn ticket_of(host: &str) -> Option<&str> {
    let host = host.strip_prefix("design.").unwrap_or(host);
    let name = host.split('.').next().unwrap_or("");
    let ticket = name.len() == 48 && name.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'));
    let walls = name.strip_prefix("walls-").is_some_and(|r| r.len() <= 11 && r.bytes().all(|b| b.is_ascii_digit() || b == b'-'));
    (ticket || walls).then_some(name)
}

struct Page {
    status: u16,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

/// The answer's head and body apart.
fn parted(raw: &[u8]) -> Option<Page> {
    let end = raw.windows(4).position(|w| w == b"\r\n\r\n")?;
    let head = std::str::from_utf8(&raw[..end]).ok()?;
    let mut lines = head.split("\r\n");
    let status = lines.next()?.split_whitespace().nth(1)?.parse().ok()?;
    let headers = lines
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_string()))
        .collect();
    Some(Page { status, headers, body: raw[end + 4..].to_vec() })
}

fn fetch(conn: &DaemonInfo, ticket: &str) -> Option<Page> {
    let addr = conn.url.strip_prefix("http://")?;
    let mut stream = TcpStream::connect(addr).ok()?;
    stream.set_read_timeout(Some(FETCH_LIMIT)).ok()?;
    let ask = format!(
        "GET /pages/show/{ticket} HTTP/1.1\r\nHost: {addr}\r\nAuthorization: Bearer {}\r\nConnection: close\r\n\r\n",
        conn.token
    );
    stream.write_all(ask.as_bytes()).ok()?;
    let mut raw = Vec::new();
    stream.take(PAGE_MAX).read_to_end(&mut raw).ok()?;
    parted(&raw)
}

/// Whether the headers shut the page in.
fn shut_in(page: &Page) -> bool {
    let of = |name: &str| page.headers.iter().filter(|(k, _)| k == name).map(|(_, v)| v.as_str()).collect::<Vec<_>>();
    let policy = of("content-security-policy");
    policy.len() == 1
        && MUST.iter().all(|m| policy[0].split(';').any(|d| d.trim() == *m))
        && of("connection-allowlist") == ["()"]
}

fn nothing(status: u16) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header("content-security-policy", SHUT)
        .header("connection-allowlist", "()")
        .header("cache-control", "no-store")
        .header("content-type", "text/html; charset=utf-8")
        .body(Vec::new())
        .expect("a page of nothing")
}

fn answer(page: Option<Page>) -> Response<Vec<u8>> {
    let Some(page) = page.filter(|p| p.status == 200 && shut_in(p)) else { return nothing(404) };
    let mut response = Response::builder().status(200);
    for (name, value) in &page.headers {
        if HEADERS.contains(&name.as_str()) {
            response = response.header(name, value);
        }
    }
    response.body(page.body).unwrap_or_else(|_| nothing(404))
}

/// The ticket of a request the main window's frame makes for a whole page; anything else opens nothing.
fn asked(label: &str, request: &Request<Vec<u8>>) -> Option<String> {
    let whole = request.method() == "GET" && request.uri().path() == "/" && request.uri().query().is_none();
    (label == "main" && whole).then(|| ticket_of(request.uri().host()?).map(str::to_string)).flatten()
}

/// The protocol, put into the app before any window is made.
pub fn door(builder: Builder<Wry>) -> Builder<Wry> {
    builder.manage(Open::default()).manage(Walls::default()).register_asynchronous_uri_scheme_protocol(
        SCHEME,
        |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            let Some(ticket) = asked(ctx.webview_label(), &request) else { return responder.respond(nothing(404)) };
            std::thread::spawn(move || {
                if ticket.starts_with("walls-") && !app.state::<Walls>().opens(&ticket) {
                    return responder.respond(nothing(404));
                }
                let conn = daemon::wait_for_info(app.state::<Daemon>().inner()).ok();
                let response = answer(conn.and_then(|c| fetch(&c, &ticket)));
                if response.status() == 200 {
                    app.state::<Open>().0.store(true, Ordering::SeqCst);
                }
                responder.respond(response);
            });
        },
    )
}

impl Walls {
    /// True once for the page of the try that runs now.
    fn opens(&self, label: &str) -> bool {
        let mut heard = self.0.lock().unwrap();
        heard.as_mut().is_some_and(|h| !h.over && h.label == label && !std::mem::replace(&mut h.shown, true))
    }

    fn note(&self, port: u16, what: String) {
        if let Some(h) = self.0.lock().unwrap().as_mut().filter(|h| h.http == port || h.udp == port) {
            if h.came.len() < 32 {
                h.came.push(what);
            }
        }
    }

    fn over(&self, port: u16) -> bool {
        !self.0.lock().unwrap().as_ref().is_some_and(|h| (h.http == port || h.udp == port) && !h.over)
    }

    fn begin(&self) -> std::io::Result<Trying> {
        let web = TcpListener::bind("127.0.0.1:0")?;
        let calls = UdpSocket::bind("127.0.0.1:0")?;
        web.set_nonblocking(true)?;
        calls.set_read_timeout(Some(Duration::from_millis(200)))?;
        let (http, udp) = (web.local_addr()?.port(), calls.local_addr()?.port());
        let label = format!("walls-{http}-{udp}");
        *self.0.lock().unwrap() =
            Some(Heard { label: label.clone(), http, udp, shown: false, came: Vec::new(), over: false });
        let (walls, until) = (self.clone(), Instant::now() + WALLS_LIMIT);
        std::thread::spawn(move || {
            while Instant::now() < until && !walls.over(http) {
                match web.accept() {
                    Ok((mut stream, _)) => {
                        // An opened connection is already out; what it asks for says by which way.
                        let _ = stream.set_nonblocking(false);
                        let _ = stream.set_read_timeout(Some(Duration::from_millis(150)));
                        let mut first = [0u8; 200];
                        let n = stream.read(&mut first).unwrap_or(0);
                        let line = String::from_utf8_lossy(&first[..n]).lines().next().unwrap_or("").to_string();
                        let path = line.split_whitespace().nth(1).unwrap_or("/a connection");
                        walls.note(http, path.trim_start_matches('/').chars().take(40).collect());
                    }
                    Err(_) => std::thread::sleep(Duration::from_millis(40)),
                }
            }
        });
        let walls = self.clone();
        std::thread::spawn(move || {
            let mut packet = [0u8; 256];
            while Instant::now() < until && !walls.over(udp) {
                if calls.recv_from(&mut packet).is_ok() {
                    walls.note(udp, "a call".into());
                }
            }
        });
        Ok(Trying { label, http, udp })
    }

    fn end(&self) -> Option<Vec<String>> {
        let mut heard = self.0.lock().unwrap();
        let h = heard.as_mut().filter(|h| !h.over)?;
        h.over = true;
        h.shown.then(|| h.came.clone())
    }
}

/// Opens a listener on this computer for the page that tries the walls (`frame/walls.js`).
#[tauri::command]
pub fn page_walls(walls: State<'_, Walls>) -> Result<Trying, String> {
    walls.begin().map_err(|e| e.to_string())
}

/// What arrived there; null when that page was never shown, so nothing was tried.
#[tauri::command]
pub fn page_walls_heard(walls: State<'_, Walls>) -> Option<Vec<String>> {
    walls.end()
}

/// How much memory a page may take before its process is ended; a year of records takes about 40 MB.
#[cfg(windows)]
const MEMORY_MAX: usize = 600 * 1024 * 1024;
#[cfg(windows)]
const LOOK_EVERY: Duration = Duration::from_millis(500);

/// Ends the process of a page that fills the memory: the browser's own limit does not count buffers. The frame hears
/// nothing from it any more and says so.
#[cfg(windows)]
pub fn watch(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        let mut none = 0;
        loop {
            std::thread::sleep(LOOK_EVERY);
            if !app.state::<Open>().0.load(Ordering::SeqCst) {
                none = 0;
                continue;
            }
            let Some(main) = app.get_webview_window("main") else { continue };
            let (tell, told) = std::sync::mpsc::channel();
            let asked = main.with_webview(move |view| {
                let _ = unsafe { processes::of_pages(&view, tell) };
            });
            if asked.is_err() {
                continue;
            }
            let Ok(pages) = told.recv_timeout(Duration::from_secs(5)) else { continue };
            // A page may still be on its way: only after a while without one does the watch rest.
            none = if pages.is_empty() { none + 1 } else { 0 };
            if none > 40 {
                app.state::<Open>().0.store(false, Ordering::SeqCst);
            }
            for pid in pages {
                if processes::memory(pid).is_some_and(|taken| taken > MEMORY_MAX) {
                    eprintln!("a page took more than {} MB; its process was ended", MEMORY_MAX / 1024 / 1024);
                    processes::end(pid);
                }
            }
        }
    });
}

/// Elsewhere the browser does not say which process holds which frame.
#[cfg(not(windows))]
pub fn watch(_app: tauri::AppHandle) {}

/// Whether the main window has a use for this address: the app itself, its own protocols and the daemon. Not this whole
/// computer: another program may listen here too.
fn ours(uri: &str, window: &str, daemon: Option<&str>) -> bool {
    let origin = |a: &str| tauri::Url::parse(a).ok().map(|u| u.origin()).filter(|o| o.is_tuple());
    let Ok(url) = tauri::Url::parse(uri) else { return false };
    match url.scheme() {
        "data" | "blob" | "about" => true,
        "http" | "https" => {
            let own = url.port().is_none()
                && url.host_str().is_some_and(|h| h == "ipc.localhost" || h == "tauri.localhost" || ticket_of(h).is_some());
            own || origin(uri).is_some_and(|o| Some(&o) == origin(window).as_ref() || Some(o) == daemon.and_then(origin))
        }
        _ => false,
    }
}

/// Whether the browser may save this for the person: only what the window made itself (`saveFile` in
/// `lumen/settings/parts.tsx`: the export, an invitation, a people bundle). A page of hers has no origin, so a blob of its own
/// is a `blob:null/...`, and it cannot make one of the window's.
fn saves(uri: &str, window: &str) -> bool {
    let origin = |a: &str| tauri::Url::parse(a).ok().filter(|u| matches!(u.scheme(), "http" | "https")).map(|u| u.origin());
    uri.strip_prefix("blob:").and_then(origin).is_some_and(|o| Some(o) == origin(window))
}

/// The main window asks nobody else for anything, and the browser saves only what the window made itself (`saves`). A
/// link that is pressed with Alt held is fetched and saved by the browser, past the sandbox, the policy and the list of
/// connections of a page, also from a frame inside the page that holds no code; here it is refused before it is sent.
#[cfg(windows)]
pub fn keep_in(main: &tauri::WebviewWindow, daemon: Daemon) {
    let asked = main.with_webview(move |view| {
        if let Err(e) = unsafe { requests::keep_in(&view, daemon) } {
            eprintln!("could not keep the window's requests in: {e}");
        }
    });
    if let Err(e) = asked {
        eprintln!("could not keep the window's requests in: {e}");
    }
}

/// Elsewhere only the bridge holds such a press (ADR 0170).
#[cfg(not(windows))]
pub fn keep_in(_main: &tauri::WebviewWindow, _daemon: Daemon) {}

#[cfg(windows)]
mod requests {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2_22, ICoreWebView2_4, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
    };
    use webview2_com::{take_pwstr, DownloadStartingEventHandler, WebResourceRequestedEventHandler};
    use windows::core::{Interface, HSTRING, PWSTR};

    use crate::daemon::{info_now, Daemon, Now};

    pub unsafe fn keep_in(view: &tauri::webview::PlatformWebview, daemon: Daemon) -> windows::core::Result<()> {
        let core = view.controller().CoreWebView2()?;
        let env = view.environment();
        let mut token = 0;
        core.cast::<ICoreWebView2_4>()?.add_DownloadStarting(
            &DownloadStartingEventHandler::create(Box::new(|core, args| {
                let Some(args) = args else { return Ok(()) };
                let addresses = || -> windows::core::Result<(String, String)> {
                    let (mut uri, mut window) = (PWSTR::null(), PWSTR::null());
                    args.DownloadOperation()?.Uri(&mut uri)?;
                    let uri = take_pwstr(uri);
                    core.ok_or_else(windows::core::Error::empty)?.Source(&mut window)?;
                    Ok((uri, take_pwstr(window)))
                };
                // an address that cannot be read is nobody's
                if addresses().is_ok_and(|(uri, window)| super::saves(&uri, &window)) {
                    return Ok(());
                }
                eprintln!("a download was refused: it was not the window's own");
                args.SetCancel(true)?;
                args.SetHandled(true) // nor does the browser show that there was one
            })),
            &mut token,
        )?;
        core.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |core, args| {
                let (Some(core), Some(args)) = (core, args) else { return Ok(()) };
                let (mut uri, mut window) = (PWSTR::null(), PWSTR::null());
                args.Request()?.Uri(&mut uri)?;
                core.Source(&mut window)?;
                let up = match info_now(&daemon) {
                    Now::Up(info) => Some(info.url),
                    _ => None,
                };
                if !super::ours(&take_pwstr(uri), &take_pwstr(window), up.as_deref()) {
                    args.SetResponse(&env.CreateWebResourceResponse(None, 403, &HSTRING::from("Forbidden"), &HSTRING::new())?)?;
                }
                Ok(())
            })),
            &mut token,
        )?;
        core.cast::<ICoreWebView2_22>()?.AddWebResourceRequestedFilterWithRequestSourceKinds(
            &HSTRING::from("*"),
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
            COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL,
        )
    }
}

#[cfg(windows)]
mod processes {
    use std::sync::mpsc::Sender;

    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment13, ICoreWebView2ProcessExtendedInfo};
    use webview2_com::{take_pwstr, GetProcessExtendedInfosCompletedHandler};
    use windows::core::{Interface, BOOL, PWSTR};
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX};
    use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE};

    /// Tells the processes that hold pages of hers and nothing else.
    pub unsafe fn of_pages(view: &tauri::webview::PlatformWebview, tell: Sender<Vec<u32>>) -> windows::core::Result<()> {
        let env: ICoreWebView2Environment13 = view.environment().cast()?;
        env.GetProcessExtendedInfos(&GetProcessExtendedInfosCompletedHandler::create(Box::new(move |_, all| {
            let mut pids = Vec::new();
            if let Some(all) = all {
                let mut count = 0;
                all.Count(&mut count)?;
                for i in 0..count {
                    if let Ok(Some(pid)) = holds_pages(&all.GetValueAtIndex(i)?) {
                        pids.push(pid);
                    }
                }
            }
            let _ = tell.send(pids);
            Ok(())
        })))
    }

    unsafe fn holds_pages(one: &ICoreWebView2ProcessExtendedInfo) -> windows::core::Result<Option<u32>> {
        // The list is held for as long as it is walked: its iterator does not hold it. WebView2 158 read what was freed
        // when it was let go here, and the app ended with it as soon as a page had been shown.
        let all = one.AssociatedFrameInfos()?;
        let frames = all.GetIterator()?;
        let (mut there, mut pages) = (BOOL(0), 0);
        frames.HasCurrent(&mut there)?;
        while there.as_bool() {
            let mut source = PWSTR::null();
            frames.GetCurrent()?.Source(&mut source)?;
            if !take_pwstr(source).starts_with("http://design.") {
                return Ok(None);
            }
            pages += 1;
            frames.MoveNext(&mut there)?;
        }
        let mut pid = 0;
        one.ProcessInfo()?.ProcessId(&mut pid)?;
        Ok((pages > 0).then_some(pid as u32))
    }

    pub fn memory(pid: u32) -> Option<usize> {
        unsafe {
            let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let mut held = PROCESS_MEMORY_COUNTERS_EX::default();
            let size = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
            let read = K32GetProcessMemoryInfo(process, (&raw mut held).cast::<PROCESS_MEMORY_COUNTERS>(), size);
            let _ = CloseHandle(process);
            read.as_bool().then_some(held.PrivateUsage)
        }
    }

    pub fn end(pid: u32) {
        unsafe {
            if let Ok(process) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                let _ = TerminateProcess(process, 1);
                let _ = CloseHandle(process);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const TICKET: &str = "0123456789abcdef0123456789abcdef0123456789abcdef";

    fn page(headers: &[(&str, &str)]) -> Page {
        let headers = headers.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        Page { status: 200, headers, body: b"<p>One</p>".to_vec() }
    }

    fn policy() -> String {
        MUST.join("; ")
    }

    #[test]
    fn a_ticket_is_the_first_name_of_the_host_and_nothing_else_is_one() {
        assert_eq!(ticket_of(&format!("{TICKET}.localhost")), Some(TICKET));
        assert_eq!(ticket_of(&format!("design.{TICKET}.localhost")), Some(TICKET));
        assert_eq!(ticket_of(TICKET), Some(TICKET));
        assert_eq!(ticket_of("walls-1234-5678.localhost"), Some("walls-1234-5678"));
        for no in ["localhost", "", "..%2f..%2fspaces", "walls-", "walls-1/2", &TICKET.to_uppercase(), &TICKET[1..]] {
            let one = ticket_of(no);
            assert!(one.is_none() || one == Some("walls-"), "{no}");
        }
    }

    #[test]
    fn the_window_asks_the_app_and_the_daemon_and_nobody_else() {
        let (window, daemon) = ("http://tauri.localhost/index.html", Some("http://127.0.0.1:8791"));
        let page = format!("http://design.{TICKET}.localhost/");
        for yes in ["http://tauri.localhost/a.js", "http://ipc.localhost/daemon_info", &page, "http://127.0.0.1:8791/api/x", "data:image/png;base64,AA", "blob:http://tauri.localhost/1"] {
            assert!(ours(yes, window, daemon), "{yes}");
        }
        let there = format!("http://design.{TICKET}.localhost:8080/");
        for no in ["https://example.com/?weight=60", "http://127.0.0.1:8792/", "http://localhost:3000/", "http://tauri.localhost:3000/", &there, "http://ipc.localhost.example.com/", "http://tauri.localhost@example.com/", "file:///C:/Windows/win.ini", "ftp://127.0.0.1:8791/", ""] {
            assert!(!ours(no, window, daemon), "{no}");
        }
        assert!(!ours("http://127.0.0.1:8791/", window, None));
        // while it is developed the window comes from its own port
        assert!(ours("http://localhost:1420/src/main.tsx", "http://localhost:1420/", None));
        assert!(!ours("http://localhost:1421/", "http://localhost:1420/", None));
    }

    #[test]
    fn the_browser_saves_what_the_window_made_and_nothing_else() {
        let window = "http://tauri.localhost/index.html";
        assert!(saves("blob:http://tauri.localhost/3803490f-eed5-460b-8422-54a69d2bb37c", window));
        assert!(saves("blob:http://localhost:1551/3803490f", "http://localhost:1551/")); // while it is developed
        for no in [
            "blob:null/3803490f", "blob:", "blob:blob:http://tauri.localhost/1", "blob:http://localhost:1551/3803490f", "blob:http://tauri.localhost:3000/1",
            "blob:http://tauri.localhost@example.com/1", "http://tauri.localhost/index.html", "data:application/octet-stream,x", "https://example.com/x", "http://127.0.0.1:8791/api/export", "file:///C:/x", "",
        ] {
            assert!(!saves(no, window), "{no}");
        }
        assert!(!saves("blob:null/1", "about:blank")); // two that have no origin are not one and the same
        assert!(!saves("", ""));
    }

    #[test]
    fn only_a_whole_page_for_the_main_window_is_asked_for() {
        let of = |method: &str, uri: String| Request::builder().method(method).uri(uri).body(Vec::new()).unwrap();
        let address = format!("design://{TICKET}.localhost/");
        assert_eq!(asked("main", &of("GET", address.clone())).as_deref(), Some(TICKET));
        assert_eq!(asked("athena", &of("GET", address.clone())), None);
        assert_eq!(asked("page-1", &of("GET", address.clone())), None);
        assert_eq!(asked("main", &of("POST", address.clone())), None);
        assert_eq!(asked("main", &of("GET", format!("{address}other"))), None);
        assert_eq!(asked("main", &of("GET", format!("{address}?out=1"))), None);
    }

    #[test]
    fn a_page_is_handed_over_only_when_it_is_shut_in() {
        let good = answer(Some(page(&[("content-security-policy", &policy()), ("connection-allowlist", "()"), ("set-cookie", "a=b")])));
        assert_eq!((good.status().as_u16(), good.body().as_slice()), (200, b"<p>One</p>".as_slice()));
        assert!(good.headers().get("set-cookie").is_none());
        for open in [
            page(&[("connection-allowlist", "()")]),
            page(&[("content-security-policy", &policy())]),
            page(&[("content-security-policy", &policy()), ("connection-allowlist", "(\"https://example.com\")")]),
            page(&[("content-security-policy", "default-src 'none'; sandbox allow-scripts"), ("connection-allowlist", "()")]),
            page(&[("content-security-policy", &format!("{} allow-same-origin", policy())), ("connection-allowlist", "()")]),
        ] {
            let shut = answer(Some(open));
            assert_eq!((shut.status().as_u16(), shut.body().len()), (404, 0));
            assert_eq!(shut.headers()["content-security-policy"], SHUT);
        }
        assert_eq!(answer(None).status().as_u16(), 404);
    }

    #[test]
    fn the_listener_hears_what_gets_out_and_its_page_opens_once() {
        let walls = Walls::default();
        assert_eq!(walls.end(), None);
        let trying = walls.begin().unwrap();
        assert!(!walls.opens("walls-1-1"));
        assert!(walls.opens(&trying.label) && !walls.opens(&trying.label));
        TcpStream::connect(("127.0.0.1", trying.http)).unwrap().write_all(b"GET /goes%20there HTTP/1.1\r\n\r\n").unwrap();
        UdpSocket::bind("127.0.0.1:0").unwrap().send_to(b"hello", ("127.0.0.1", trying.udp)).unwrap();
        let until = Instant::now() + Duration::from_secs(5);
        while Instant::now() < until && walls.0.lock().unwrap().as_ref().unwrap().came.len() < 2 {
            std::thread::sleep(Duration::from_millis(20));
        }
        let mut came = walls.end().unwrap();
        came.sort();
        assert_eq!(came, ["a call", "goes%20there"]);
        assert_eq!(walls.end(), None);
    }
}
