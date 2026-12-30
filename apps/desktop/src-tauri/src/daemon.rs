//! The daemon child process: spawn, handshake, watch, restart, shutdown.
//!
//! The shell owns the daemon's lifetime (ADR 0002). `daemon.json` `{port, token, pid}` is the
//! handshake; the token is never logged and never put in an error message.
//!
//! One thread (`supervise`) does every start, so two services are never started at once, and the
//! daemon itself takes no lock on its data folder. Before a start the old child and its tree have
//! ended, and no service answers the handshake already in the folder.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime};

use serde::{Deserialize, Serialize};

const STDERR_KEEP: usize = 12;
/// The most of one line that is kept: a program's words are shown, bounded.
const LINE_KEEP: usize = 300;
/// The waits before the automatic restarts; their count is the most there are within `RESTART_WINDOW`.
const RESTART_WAITS: [Duration; 3] = [Duration::from_secs(1), Duration::from_secs(5), Duration::from_secs(15)];
const RESTART_WINDOW: Duration = Duration::from_secs(10 * 60);
const LOOK_EVERY: Duration = Duration::from_millis(150);
const WATCH_EVERY: Duration = Duration::from_millis(500);
/// Looks in a row with nothing listening before a service that is not our child counts as gone.
const GONE_AFTER: u32 = 6;
/// How long ending a child may take before it counts as one that cannot be ended.
const END_WAIT: Duration = Duration::from_secs(10);
/// A word of a renewal nobody has touched for this long holds nothing any more: whoever wrote it is gone.
const HOLD_FRESH: Duration = Duration::from_secs(60);

/// What a window needs to talk to the daemon.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct DaemonInfo {
    pub url: String,
    pub token: String,
}

#[derive(Clone, Deserialize)]
pub(crate) struct Handshake {
    port: u16,
    token: String,
    #[serde(default)]
    pid: u32,
}

impl Handshake {
    fn info(&self) -> DaemonInfo {
        DaemonInfo { url: format!("http://127.0.0.1:{}", self.port), token: self.token.clone() }
    }
}

/// Why there is no service to talk to. The window words `why` in the person's language; `words` are
/// the service's own last lines (or the system's error), shown as they are.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Refusal {
    /// `away` (coming back), `folder`, `runtime` (what the installer brought is missing or does not
    /// start), `spawn`, `exited` (at start), `stopped` or `stuck`.
    pub why: &'static str,
    pub words: String,
}

fn refusal(why: &'static str) -> Refusal {
    Refusal { why, words: String::new() }
}

/// The answer of one look at a handshake already in the folder.
#[derive(Clone, Copy, PartialEq)]
pub(crate) enum Probe {
    /// An Athena service answers and takes the handshake's token.
    Serving,
    /// Something listens and does not answer: it may be a busy service.
    Silent,
    /// Nothing listens, or what does is not that service.
    Gone,
}

/// What Athena bringing herself up to date asks of the shell (ADR 0212).
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Renewal {
    None,
    /// The checkout moves: start nothing until it has, and count this end of the service as no failure.
    Wait,
    /// The shell itself changes, or the way back needs all of her gone: end as Quit does.
    Quit,
}

type Tail = Arc<Mutex<VecDeque<String>>>;

/// A process that is ours to end.
pub(crate) trait Process: Send {
    /// How it ended, once it has.
    fn exited(&mut self) -> Option<String>;
    /// End it with its whole tree. False when it is still running afterwards.
    fn end(&mut self) -> bool;
}

/// Everything the supervisor asks of the system, so tests run it against a fake child.
pub(crate) trait Host: Send + Sync {
    fn prepare(&self) -> Result<(), String>;
    fn handshake(&self) -> Option<Handshake>;
    /// Remove a handshake nothing answers: it would hand the windows a dead port.
    fn clear(&self);
    fn probe(&self, info: &DaemonInfo) -> Probe;
    /// Whether anything listens on the service's port.
    fn alive(&self, info: &DaemonInfo) -> bool;
    fn spawn(&self, tail: &Tail) -> Result<Box<dyn Process>, Refusal>;
    /// The service that goes on after its launcher ended.
    fn left(&self, info: DaemonInfo, pid: u32) -> Box<dyn Process>;
    /// What a renewal under way asks now.
    fn renewal(&self) -> Renewal;
    /// Ends the app as Quit does.
    fn quit(&self);
    fn now(&self) -> Duration;
    fn pause(&self, wait: Duration);
}

enum State {
    /// A start is under way: the first one, or a "Try again".
    Starting,
    Up(DaemonInfo),
    /// It ended by itself and is being started again.
    Restarting,
    Down(Refusal),
}

struct Status {
    state: State,
    been_up: bool,
}

/// Shared between the supervisor thread, the commands, the relay and the exit hook.
pub struct Shared {
    status: Mutex<Status>,
    changed: Condvar,
    child: Mutex<Option<Box<dyn Process>>>,
    quitting: AtomicBool,
}

pub type Daemon = Arc<Shared>;

pub fn new_shared() -> Daemon {
    Arc::new(Shared {
        status: Mutex::new(Status { state: State::Starting, been_up: false }),
        changed: Condvar::new(),
        child: Mutex::new(None),
        quitting: AtomicBool::new(false),
    })
}

/// The data folder: `ATHENA_DATA_DIR` if set, else the app's own (`default`). An empty run
/// (`pnpm app:empty`, ADR 0065) names a fresh folder, so it starts as a first-time person would and
/// leaves the person's own data untouched.
pub fn data_dir(default: PathBuf) -> PathBuf {
    chosen_data_dir(std::env::var_os("ATHENA_DATA_DIR"), default)
}

/// True on the person's own data folder: no `ATHENA_DATA_DIR` names another.
pub fn own_data() -> bool {
    std::env::var_os("ATHENA_DATA_DIR").map_or(true, |p| p.is_empty())
}

fn chosen_data_dir(set: Option<std::ffi::OsString>, default: PathBuf) -> PathBuf {
    match set {
        Some(p) if !p.is_empty() => PathBuf::from(p),
        _ => default,
    }
}

/// The Python an installed Athena brings, in the shell's resource folder (ADR 0183).
const RUNTIME: &str = "runtime/python.exe";
/// Isolated from the person's own Python settings and packages, and writing no bytecode beside the program:
/// what is installed stays as the installer left it.
const RUN: [&str; 4] = ["-I", "-B", "-m", "athena.server"];

/// Named the way a person writes a path, without the `\\?\` Windows' own long form begins with, which Tauri
/// hands over: this Python's name goes on to the programs it starts and into the settings of connected apps.
fn bundled(resources: Option<&Path>) -> Option<PathBuf> {
    let resources = plain(resources?);
    Some(resources.join("runtime").join("python.exe")).filter(|p| p.is_file())
}

fn plain(path: &Path) -> PathBuf {
    match path.to_str().and_then(|p| p.strip_prefix(r"\\?\")) {
        Some(rest) if rest.as_bytes().get(1) == Some(&b':') => PathBuf::from(rest),
        _ => path.to_path_buf(),
    }
}

/// `uv run` in the checkout this crate was built in, or in `ATHENA_REPO`. Only a debug build has it, and with
/// it the checkout's path: a release build is one that leaves this computer, and it must never start what a
/// folder of that name holds there. `debug_assertions` rather than `tauri::is_dev`, because a debug build
/// started without the dev server is still a developer's.
#[cfg(debug_assertions)]
fn checkout() -> Option<Command> {
    let repo = match std::env::var_os("ATHENA_REPO") {
        Some(p) => PathBuf::from(p),
        None => Path::new(env!("CARGO_MANIFEST_DIR")).ancestors().nth(3).map(Path::to_path_buf).unwrap_or_default(),
    };
    let mut cmd = Command::new("uv");
    cmd.arg("run").arg("--project").arg(repo).arg("athena-daemon");
    Some(cmd)
}

#[cfg(not(debug_assertions))]
fn checkout() -> Option<Command> {
    None
}

/// What starts the service, and the `why` when that does not start: the bundled runtime first, else the
/// checkout, else nothing.
fn launcher(runtime: Option<PathBuf>, checkout: Option<Command>) -> Result<(Command, &'static str), Refusal> {
    if let Some(python) = runtime {
        let mut cmd = Command::new(python);
        cmd.args(RUN).env("ATHENA_PACKAGED", "1");
        return Ok((cmd, "runtime"));
    }
    let mut cmd = checkout.ok_or_else(|| Refusal { why: "runtime", words: RUNTIME.to_string() })?;
    cmd.env_remove("ATHENA_PACKAGED");
    Ok((cmd, "spawn"))
}

fn publish(shared: &Shared, state: State) {
    let mut status = shared.status.lock().unwrap();
    status.been_up |= matches!(state, State::Up(_));
    status.state = state;
    shared.changed.notify_all();
}

fn quitting(shared: &Shared) -> bool {
    shared.quitting.load(Ordering::SeqCst)
}

/// Start the daemon and keep it running, on a background thread, so the windows paint at once.
pub fn start(shared: Daemon, place: Place) {
    std::thread::spawn(move || supervise(&shared, &System { place, started: Instant::now() }));
}

/// Leaves for the renewal that asked the app to end whether her window was out of sight, so she comes back
/// as she was.
pub fn note_window(data_dir: &Path, hidden: bool) {
    let _ = std::fs::write(data_dir.join("renewal").join("window"), if hidden { "hidden" } else { "shown" });
}

/// Where this copy of Athena is and which one it is.
pub struct Place {
    pub data_dir: PathBuf,
    /// The shell's resource folder, where an installed copy has its runtime.
    pub resources: Option<PathBuf>,
    /// The app identifier (`ai.athena.meta` in development, `ai.athena.desktop` installed): what the service
    /// keeps outside the data folder is named by it.
    pub identity: String,
    /// Ends the app as Quit does, for a renewal.
    pub quit: Box<dyn Fn() + Send + Sync>,
}

struct Running {
    info: DaemonInfo,
    pid: u32,
}

/// One start. `Err(None)` means the app is quitting.
fn bring_up(shared: &Shared, host: &dyn Host, tail: &Tail) -> Result<Running, Option<Refusal>> {
    host.prepare().map_err(|e| Some(Refusal { why: "folder", words: e }))?;
    {
        // Never two on one data folder: the old child has ended, with its tree, before a new one.
        let mut child = shared.child.lock().unwrap();
        if child.as_mut().is_some_and(|old| !old.end()) {
            return Err(Some(refusal("stuck")));
        }
        *child = None;
    }
    if let Some(found) = host.handshake() {
        // A service somebody else started on this folder (a dev run) is used and left alone.
        match host.probe(&found.info()) {
            Probe::Serving => return Ok(Running { info: found.info(), pid: found.pid }),
            Probe::Silent => return Err(Some(refusal("stuck"))),
            Probe::Gone => {}
        }
    }
    host.clear();
    {
        // Held over the spawn, so a quit either comes first or finds the child to end.
        let mut child = shared.child.lock().unwrap();
        if quitting(shared) {
            return Err(None);
        }
        *child = Some(host.spawn(tail).map_err(Some)?);
    }
    // A slow start is waited for as long as the process lives; the window says it takes long.
    loop {
        if quitting(shared) || asked_to_end(host) {
            return Err(None);
        }
        if let Some(h) = host.handshake() {
            if host.probe(&h.info()) == Probe::Serving {
                return Ok(Running { info: h.info(), pid: h.pid });
            }
        }
        let exited = shared.child.lock().unwrap().as_mut().and_then(|c| c.exited());
        if let Some(status) = exited {
            return Err(Some(last_words(host, "exited", tail, None, &status)));
        }
        host.pause(LOOK_EVERY);
    }
}

/// Wait for the running service to end by itself; how it ended, or None when the app is quitting.
fn watch(shared: &Shared, host: &dyn Host, run: &Running) -> Option<String> {
    let mut ours = shared.child.lock().unwrap().is_some();
    let mut silent = 0;
    loop {
        host.pause(WATCH_EVERY);
        if quitting(shared) || asked_to_end(host) {
            return None;
        }
        if ours {
            let exited = shared.child.lock().unwrap().as_mut().and_then(|c| c.exited());
            if let Some(status) = exited {
                if !host.alive(&run.info) {
                    return Some(status);
                }
                // The launcher ended and the service did not: keep it, and end it at quit.
                let mut child = shared.child.lock().unwrap();
                if quitting(shared) {
                    return None;
                }
                *child = Some(host.left(run.info.clone(), run.pid));
                ours = false;
            }
        } else if host.alive(&run.info) {
            silent = 0;
        } else {
            silent += 1;
            if silent >= GONE_AFTER {
                return Some(String::new());
            }
        }
    }
}

/// Whether a renewal wants the whole app gone; the app is told to end when it does.
fn asked_to_end(host: &dyn Host) -> bool {
    let asked = host.renewal() == Renewal::Quit;
    if asked {
        host.quit();
    }
    asked
}

/// Starts nothing while a renewal moves the checkout. False when the app ends instead.
fn stand_aside(shared: &Shared, host: &dyn Host) -> bool {
    while !quitting(shared) {
        if asked_to_end(host) {
            return false;
        }
        if host.renewal() == Renewal::None {
            return true;
        }
        host.pause(LOOK_EVERY);
    }
    false
}

/// Every start and restart, on one thread.
fn supervise(shared: &Shared, host: &dyn Host) {
    let mut restarts: Vec<Duration> = Vec::new();
    while stand_aside(shared, host) {
        let tail: Tail = Arc::new(Mutex::new(VecDeque::new()));
        let failed = match bring_up(shared, host, &tail) {
            Ok(run) => {
                publish(shared, State::Up(run.info.clone()));
                let Some(status) = watch(shared, host, &run) else { return };
                publish(shared, State::Restarting);
                if host.renewal() != Renewal::None {
                    continue; // she ended to renew herself: no failure, and none of its restarts
                }
                last_words(host, "stopped", &tail, Some(&run.info.token), &status)
            }
            Err(Some(failed)) => failed,
            Err(None) => return,
        };
        // Only a service that had been running is started again by itself; a first start that fails
        // says so and waits for the person.
        let again = shared.status.lock().unwrap().been_up && matches!(failed.why, "stopped" | "exited");
        if again {
            let now = host.now();
            restarts.retain(|at| now.saturating_sub(*at) < RESTART_WINDOW);
            if let Some(wait) = RESTART_WAITS.get(restarts.len()).copied() {
                publish(shared, State::Restarting);
                host.pause(wait);
                restarts.push(host.now());
                continue;
            }
        }
        let why = if again { "stopped" } else { failed.why };
        publish(shared, State::Down(Refusal { why, words: failed.words }));
        let mut status = shared.status.lock().unwrap();
        while matches!(status.state, State::Down(_)) && !quitting(shared) {
            status = shared.changed.wait_timeout(status, WATCH_EVERY).unwrap().0;
            if host.renewal() == Renewal::Quit {
                drop(status); // what the app does to end takes it
                host.quit();
                return;
            }
        }
        restarts.clear();
    }
}

/// "Try again": a stopped service gets a real new start. While one is under way there is nothing to do.
pub fn retry(shared: &Shared) {
    let mut status = shared.status.lock().unwrap();
    if matches!(status.state, State::Down(_)) {
        status.state = State::Starting;
        shared.changed.notify_all();
    }
}

/// The service's last lines, bounded, with its token masked.
fn last_words(host: &dyn Host, why: &'static str, tail: &Tail, token: Option<&str>, status: &str) -> Refusal {
    // Give the reader thread a moment to drain a dying process's last words.
    host.pause(Duration::from_millis(200));
    let lines: Vec<String> = tail.lock().unwrap().iter().map(|l| l.chars().take(LINE_KEEP).collect()).collect();
    let mut words = if lines.is_empty() { status.to_string() } else { lines.join(" / ") };
    if let Some(t) = token.filter(|t| !t.is_empty()) {
        words = words.replace(t, "***");
    }
    Refusal { why, words }
}

/// The word a renewal left in the data folder (`renewal/hold`), as far as it is fresh.
fn held(data_dir: &Path) -> Renewal {
    let file = data_dir.join("renewal").join("hold");
    let Ok(touched) = file.metadata().and_then(|m| m.modified()) else { return Renewal::None };
    // one from the future (a clock set back) is as fresh as its writer says
    if SystemTime::now().duration_since(touched).is_ok_and(|age| age > HOLD_FRESH) {
        return Renewal::None;
    }
    match std::fs::read_to_string(&file).as_deref().map(str::trim) {
        Ok("quit") => Renewal::Quit,
        Ok(_) => Renewal::Wait,
        Err(_) => Renewal::None,
    }
}

/// The system's side of `Host`.
struct System {
    place: Place,
    started: Instant,
}

impl System {
    fn file(&self) -> PathBuf {
        self.place.data_dir.join("daemon.json")
    }
}

impl Host for System {
    fn prepare(&self) -> Result<(), String> {
        std::fs::create_dir_all(&self.place.data_dir).map_err(|e| e.to_string())
    }

    fn handshake(&self) -> Option<Handshake> {
        serde_json::from_str(&std::fs::read_to_string(self.file()).ok()?).ok()
    }

    fn clear(&self) {
        let _ = std::fs::remove_file(self.file());
    }

    /// `GET /health` first, so the token is only sent to something that answers as Athena does.
    fn probe(&self, info: &DaemonInfo) -> Probe {
        if !self.alive(info) {
            return Probe::Gone;
        }
        match get(&info.url, "/health", None) {
            None => Probe::Silent,
            Some((200, body)) if body.contains("\"ok\"") && body.contains("\"version\"") => {
                match get(&info.url, "/standing", Some(&info.token)) {
                    Some((200, _)) => Probe::Serving,
                    Some((401 | 403, _)) => Probe::Gone,
                    _ => Probe::Silent,
                }
            }
            Some(_) => Probe::Gone,
        }
    }

    fn alive(&self, info: &DaemonInfo) -> bool {
        listening(&info.url)
    }

    fn spawn(&self, tail: &Tail) -> Result<Box<dyn Process>, Refusal> {
        let runtime = bundled(self.place.resources.as_deref());
        // A shortcut starts the shell in the install folder, and a program that stands in a folder keeps it
        // from being removed: the service stands in its data instead.
        let own_ground = runtime.is_some() && self.place.data_dir.is_absolute();
        let (mut cmd, why) = launcher(runtime, checkout())?;
        if own_ground {
            cmd.current_dir(&self.place.data_dir);
        }
        cmd.arg("--data")
            .arg(&self.place.data_dir)
            .args(port_arg())
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .env("ATHENA_IDENTITY", &self.place.identity);
        // The program the Task Scheduler entry may start (LIFECYCLE.md, 5): only for the person's own
        // data, which is what a plain start of it opens.
        match std::env::current_exe() {
            Ok(exe) if own_data() => cmd.env("ATHENA_SHELL_EXE", exe),
            _ => cmd.env_remove("ATHENA_SHELL_EXE"),
        };
        // This shell stands aside for a renewal (`Renewal`), which only a checkout on the person's own data has.
        if own_data() && !own_ground {
            cmd.env("ATHENA_RENEWS", std::process::id().to_string());
        } else {
            cmd.env_remove("ATHENA_RENEWS");
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let mut child = cmd.spawn().map_err(|e| Refusal { why, words: e.to_string() })?;

        // Keep the last stderr lines so a failure can say why.
        if let Some(stderr) = child.stderr.take() {
            let tail = Arc::clone(tail);
            std::thread::spawn(move || {
                for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                    let mut t = tail.lock().unwrap();
                    if t.len() == STDERR_KEEP {
                        t.pop_front();
                    }
                    t.push_back(line);
                }
            });
        }
        Ok(Box::new(Launched(child)))
    }

    fn left(&self, info: DaemonInfo, pid: u32) -> Box<dyn Process> {
        Box::new(Left { info, pid })
    }

    fn renewal(&self) -> Renewal {
        held(&self.place.data_dir)
    }

    fn quit(&self) {
        (self.place.quit)();
    }

    fn now(&self) -> Duration {
        self.started.elapsed()
    }

    fn pause(&self, wait: Duration) {
        std::thread::sleep(wait);
    }
}

/// `taskkill /T`: in development `uv run` parents the real service, and the service parents what it started
/// (the hearing program, a model's CLI): kill the whole tree or some of it outlives the app.
fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill")
            .args(["/PID", &pid.to_string(), "/T", "/F"])
            .creation_flags(0x0800_0000)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(not(windows))]
    let _ = Command::new("kill").args(["-9", &pid.to_string()]).status();
}

/// Poll until `done` or `END_WAIT` passes.
fn settles(mut done: impl FnMut() -> bool) -> bool {
    let started = Instant::now();
    loop {
        if done() {
            return true;
        }
        if started.elapsed() > END_WAIT {
            return false;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// The child this app started.
struct Launched(Child);

impl Process for Launched {
    fn exited(&mut self) -> Option<String> {
        self.0.try_wait().ok().flatten().map(|s| s.to_string())
    }

    fn end(&mut self) -> bool {
        if self.exited().is_some() {
            return true;
        }
        #[cfg(windows)]
        kill_tree(self.0.id());
        let _ = self.0.kill();
        settles(|| self.exited().is_some())
    }
}

/// A service whose launcher is gone, known by the pid it wrote in the handshake.
struct Left {
    info: DaemonInfo,
    pid: u32,
}

impl Process for Left {
    fn exited(&mut self) -> Option<String> {
        None
    }

    fn end(&mut self) -> bool {
        // Only while its port is held: a pid that has ended may be another program's by now.
        if !listening(&self.info.url) {
            return true;
        }
        if self.pid != 0 {
            kill_tree(self.pid);
        }
        settles(|| !listening(&self.info.url))
    }
}

/// `ATHENA_DAEMON_PORT` pins the daemon's port (a test run keeps clear of the person's own app).
fn port_arg() -> Vec<String> {
    match std::env::var("ATHENA_DAEMON_PORT") {
        Ok(p) if p.parse::<u16>().is_ok() => vec!["--port".to_string(), p],
        _ => Vec::new(),
    }
}

fn listening(url: &str) -> bool {
    url.strip_prefix("http://").is_some_and(|addr| TcpStream::connect(addr).is_ok())
}

/// One `GET` over a bare socket, `(status, the first of the body)`: the shell has no HTTP client.
fn get(url: &str, path: &str, token: Option<&str>) -> Option<(u16, String)> {
    let addr = url.strip_prefix("http://")?;
    let mut stream = TcpStream::connect(addr).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(5))).ok()?;
    let auth = token.map(|t| format!("Authorization: Bearer {t}\r\n")).unwrap_or_default();
    let req = format!("GET {path} HTTP/1.1\r\nHost: {addr}\r\n{auth}Connection: close\r\n\r\n");
    stream.write_all(req.as_bytes()).ok()?;
    let mut raw = Vec::new();
    // A reply cut short by the timeout still has its status line.
    let _ = stream.take(4096).read_to_end(&mut raw);
    let text = String::from_utf8_lossy(&raw);
    let status = text.split_whitespace().nth(1)?.parse().ok()?;
    let body = text.split_once("\r\n\r\n").map(|(_, b)| b.to_string()).unwrap_or_default();
    Some((status, body))
}

/// For the `daemon_info` command, off the main thread. Only the first start is waited for: once the
/// service has run, a window is told at once that it is away, so no request is held and sent later.
pub fn wait_for_info(shared: &Shared) -> Result<DaemonInfo, Refusal> {
    let mut status = shared.status.lock().unwrap();
    loop {
        match &status.state {
            State::Up(info) => return Ok(info.clone()),
            State::Down(why) => return Err(why.clone()),
            State::Starting if !status.been_up => status = shared.changed.wait(status).unwrap(),
            State::Starting | State::Restarting => return Err(refusal("away")),
        }
    }
}

/// Block until a service is up, however long; None once the app is quitting.
pub fn wait_until_up(shared: &Shared) -> Option<DaemonInfo> {
    let mut status = shared.status.lock().unwrap();
    loop {
        if quitting(shared) {
            return None;
        }
        if let State::Up(info) = &status.state {
            return Some(info.clone());
        }
        status = shared.changed.wait(status).unwrap();
    }
}

/// What the service is now, without waiting.
pub enum Now {
    Up(DaemonInfo),
    /// It has run and is coming back.
    Returning,
    Absent,
}

pub fn info_now(shared: &Shared) -> Now {
    let status = shared.status.lock().unwrap();
    match &status.state {
        State::Up(info) => Now::Up(info.clone()),
        State::Starting | State::Restarting if status.been_up => Now::Returning,
        _ => Now::Absent,
    }
}

/// Quit: end the service and everything under it, and start nothing again. A service that
/// was started by something else is not held here, so it is left alone.
pub fn stop(shared: &Shared) {
    shared.quitting.store(true, Ordering::SeqCst);
    if let Some(mut child) = shared.child.lock().unwrap().take() {
        child.end();
    }
    let _status = shared.status.lock().unwrap();
    shared.changed.notify_all();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::ffi::OsString;

    #[test]
    fn a_named_data_folder_replaces_the_apps_own() {
        let own = PathBuf::from("own");
        assert_eq!(chosen_data_dir(Some(OsString::from("fresh")), own.clone()), PathBuf::from("fresh"));
    }

    #[test]
    fn without_a_name_the_apps_own_data_folder_is_used() {
        let own = PathBuf::from("own");
        assert_eq!(chosen_data_dir(None, own.clone()), own);
        assert_eq!(chosen_data_dir(Some(OsString::new()), own.clone()), own);
    }

    fn folder(name: &str) -> PathBuf {
        let made = std::env::temp_dir().join(format!("athena-shell-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&made);
        std::fs::create_dir_all(&made).unwrap();
        made
    }

    fn said_to(cmd: &Command, name: &str) -> Option<Option<String>> {
        cmd.get_envs().find(|(k, _)| *k == name).map(|(_, v)| v.map(|v| v.to_string_lossy().into_owned()))
    }

    #[test]
    fn the_runtime_that_came_with_the_installer_is_used_before_a_checkout() {
        let resources = folder("runtime");
        assert_eq!(bundled(Some(&resources)), None);
        let python = resources.join("runtime").join("python.exe");
        std::fs::create_dir_all(python.parent().unwrap()).unwrap();
        std::fs::write(&python, "").unwrap();
        let (cmd, why) = launcher(bundled(Some(&resources)), Some(Command::new("uv"))).unwrap();
        assert_eq!((cmd.get_program(), why), (python.as_os_str(), "runtime"));
        assert_eq!(cmd.get_args().collect::<Vec<_>>(), ["-I", "-B", "-m", "athena.server"]);
        assert_eq!(said_to(&cmd, "ATHENA_PACKAGED"), Some(Some("1".into())));
        std::fs::remove_dir_all(resources).unwrap();
    }

    #[test]
    fn the_runtime_is_named_as_a_person_writes_it() {
        assert_eq!(plain(Path::new(r"\\?\C:\Apps\Athena")), Path::new(r"C:\Apps\Athena"));
        // a share has another meaning without it, and stays
        assert_eq!(plain(Path::new(r"\\?\UNC\there\Athena")), Path::new(r"\\?\UNC\there\Athena"));
        assert_eq!(plain(Path::new("/opt/athena")), Path::new("/opt/athena"));
    }

    #[test]
    fn a_checkout_is_not_a_packaged_copy() {
        let (cmd, why) = launcher(None, Some(Command::new("uv"))).unwrap();
        assert_eq!((cmd.get_program().to_str(), why), (Some("uv"), "spawn"));
        assert_eq!(said_to(&cmd, "ATHENA_PACKAGED"), Some(None), "taken away, whatever the shell had");
    }

    #[test]
    fn with_neither_it_refuses_with_a_why_of_its_own() {
        assert_eq!(launcher(None, None).map(|(_, why)| why).unwrap_err().why, "runtime");
        // a release build has no checkout to fall back to
        assert_eq!(checkout().is_some(), cfg!(debug_assertions));
    }

    /// A service whose own child started another: ending it ends all three. The last one keeps `held` open for
    /// writing, and a file that is open cannot be removed.
    #[cfg(windows)]
    #[test]
    fn ending_the_service_ends_what_it_started_and_what_that_started() {
        let dir = folder("tree");
        let held = dir.join("held");
        let mut cmd = Command::new("cmd");
        std::os::windows::process::CommandExt::raw_arg(&mut cmd, "/c \"cmd /c ping -n 600 127.0.0.1 > held\"");
        cmd.current_dir(&dir).stdout(Stdio::null());
        let mut service = Launched(cmd.spawn().unwrap());
        assert!(settles(|| held.metadata().is_ok_and(|m| m.len() > 0)), "the grandchild never wrote");
        assert!(std::fs::remove_file(&held).is_err(), "nothing holds the file, so this test proves nothing");
        assert!(service.end());
        assert!(settles(|| std::fs::remove_file(&held).is_ok()), "something the service started outlived it");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[derive(Clone, Copy, Default)]
    struct Life {
        /// When it starts answering, after its spawn; never when None.
        serves: Option<Duration>,
        /// When it ends by itself, after its spawn.
        exits: Option<Duration>,
        /// It cannot be ended.
        stubborn: bool,
        /// Its launcher ends and the service goes on.
        launcher_only: bool,
    }

    const STAYS: Life = Life { serves: Some(Duration::ZERO), exits: None, stubborn: false, launcher_only: false };

    #[derive(Default)]
    struct World {
        clock: Duration,
        /// The lives of the children to come, in order; the last one repeats.
        lives: Vec<Life>,
        spawned: Vec<(Duration, Life)>,
        ended: Vec<bool>,
        /// A service somebody else started, and how it answers.
        other: Option<Probe>,
        /// What a renewal asks from a time on; the last one that has come holds.
        asks: Vec<(Duration, Renewal)>,
        log: Vec<String>,
    }

    impl World {
        fn serving(&self) -> Option<usize> {
            let n = self.spawned.len().checked_sub(1)?;
            let (at, life) = self.spawned[n];
            let age = self.clock - at;
            let exited = !life.launcher_only && life.exits.is_some_and(|e| age >= e);
            (!self.ended[n] && !exited && life.serves.is_some_and(|s| age >= s)).then_some(n)
        }
    }

    #[derive(Clone, Default)]
    struct Fake(Arc<Mutex<World>>);

    struct FakeChild(Fake, usize);

    impl Process for FakeChild {
        fn exited(&mut self) -> Option<String> {
            let w = self.0 .0.lock().unwrap();
            let (at, life) = w.spawned[self.1];
            (w.ended[self.1] || life.exits.is_some_and(|e| w.clock - at >= e)).then(|| "exit code: 1".to_string())
        }

        fn end(&mut self) -> bool {
            let mut w = self.0 .0.lock().unwrap();
            w.log.push(format!("end {}", self.1));
            if w.spawned[self.1].1.stubborn {
                return false;
            }
            w.ended[self.1] = true;
            true
        }
    }

    fn port_of(info: &DaemonInfo) -> u16 {
        info.url.rsplit(':').next().unwrap().parse().unwrap()
    }

    impl Host for Fake {
        fn prepare(&self) -> Result<(), String> {
            Ok(())
        }

        fn handshake(&self) -> Option<Handshake> {
            let w = self.0.lock().unwrap();
            if w.other.is_some() {
                return Some(Handshake { port: 9000, token: "theirs".into(), pid: 7 });
            }
            let n = w.serving()?;
            Some(Handshake { port: 5000 + n as u16, token: format!("tok{n}"), pid: 100 + n as u32 })
        }

        fn clear(&self) {}

        fn probe(&self, info: &DaemonInfo) -> Probe {
            let w = self.0.lock().unwrap();
            match w.other {
                Some(other) if port_of(info) == 9000 => other,
                _ if w.serving().is_some_and(|n| 5000 + n as u16 == port_of(info)) => Probe::Serving,
                _ => Probe::Gone,
            }
        }

        fn alive(&self, info: &DaemonInfo) -> bool {
            self.probe(info) != Probe::Gone
        }

        fn spawn(&self, tail: &Tail) -> Result<Box<dyn Process>, Refusal> {
            let mut w = self.0.lock().unwrap();
            let n = w.spawned.len();
            let life = *w.lives.get(n).or(w.lives.last()).expect("a life to spawn");
            let at = w.clock;
            w.spawned.push((at, life));
            w.ended.push(false);
            w.log.push(format!("spawn {n}"));
            tail.lock().unwrap().push_back(format!("boom {n} tok{n}"));
            Ok(Box::new(FakeChild(self.clone(), n)))
        }

        fn left(&self, info: DaemonInfo, _pid: u32) -> Box<dyn Process> {
            Box::new(FakeChild(Fake(Arc::clone(&self.0)), usize::from(port_of(&info) - 5000)))
        }

        fn renewal(&self) -> Renewal {
            let w = self.0.lock().unwrap();
            w.asks.iter().rev().find(|(at, _)| w.clock >= *at).map_or(Renewal::None, |a| a.1)
        }

        fn quit(&self) {
            self.0.lock().unwrap().log.push("quit".into());
        }

        fn now(&self) -> Duration {
            self.0.lock().unwrap().clock
        }

        fn pause(&self, wait: Duration) {
            self.0.lock().unwrap().clock += wait;
            std::thread::yield_now();
        }
    }

    struct Run {
        shared: Daemon,
        fake: Fake,
        thread: Option<std::thread::JoinHandle<()>>,
    }

    impl Run {
        fn new(lives: &[Life], other: Option<Probe>) -> Run {
            Run::asked(lives, other, &[])
        }

        fn asked(lives: &[Life], other: Option<Probe>, asks: &[(Duration, Renewal)]) -> Run {
            let fake = Fake::default();
            {
                let mut w = fake.0.lock().unwrap();
                w.lives = lives.to_vec();
                w.other = other;
                w.asks = asks.to_vec();
            }
            let shared = new_shared();
            let (s, f) = (Arc::clone(&shared), fake.clone());
            let thread = Some(std::thread::spawn(move || supervise(&s, &f)));
            Run { shared, fake, thread }
        }

        fn until(&self, what: &str, done: impl Fn(&World, &State) -> bool) {
            let started = Instant::now();
            loop {
                {
                    let status = self.shared.status.lock().unwrap();
                    if done(&self.fake.0.lock().unwrap(), &status.state) {
                        return;
                    }
                }
                assert!(started.elapsed() < Duration::from_secs(20), "never: {what}; {:?}", self.log());
                std::thread::yield_now();
            }
        }

        fn down(&self) -> Refusal {
            self.until("down", |_, s| matches!(s, State::Down(_)));
            wait_for_info(&self.shared).unwrap_err()
        }

        fn log(&self) -> Vec<String> {
            self.fake.0.lock().unwrap().log.clone()
        }

        fn quit(&mut self) {
            stop(&self.shared);
            self.thread.take().unwrap().join().unwrap();
        }
    }

    fn secs(s: u64) -> Duration {
        Duration::from_secs(s)
    }

    fn dies_after(s: u64) -> Life {
        Life { exits: Some(secs(s)), ..STAYS }
    }

    #[test]
    fn a_slow_start_is_waited_for_as_long_as_the_process_lives() {
        let mut run = Run::new(&[Life { serves: Some(secs(90)), ..STAYS }], None);
        assert_eq!(wait_for_info(&run.shared).map(|i| i.token), Ok("tok0".to_string()));
        assert!(run.fake.now() >= secs(90));
        run.quit();
        assert_eq!(run.log(), ["spawn 0", "end 0"]);
    }

    #[test]
    fn a_first_start_that_dies_waits_for_try_again_which_starts_a_new_one() {
        let mut run = Run::new(&[Life { serves: None, ..dies_after(1) }, STAYS], None);
        let said = run.down();
        assert_eq!(said.why, "exited");
        assert!(said.words.contains("boom 0"), "{}", said.words);
        assert_eq!(run.log(), ["spawn 0"]);
        retry(&run.shared);
        assert_eq!(wait_for_info(&run.shared).map(|i| i.token), Ok("tok1".to_string()));
        run.quit();
    }

    #[test]
    fn a_service_that_ends_is_started_again_three_times_with_growing_waits_then_said() {
        let mut run = Run::new(&[dies_after(2)], None);
        let said = run.down();
        assert_eq!(said.why, "stopped");
        assert_eq!(said.words, "boom 3 ***");
        let w = run.fake.0.lock().unwrap();
        let at: Vec<Duration> = w.spawned.iter().map(|s| s.0).collect();
        assert_eq!(at.len(), 4);
        let gaps: Vec<Duration> = at.windows(2).map(|p| p[1] - p[0]).collect();
        assert!(gaps[0] >= secs(3) && gaps[1] >= secs(7) && gaps[2] >= secs(17), "{gaps:?}");
        // the old one was ended before each new one
        assert_eq!(w.log, ["spawn 0", "end 0", "spawn 1", "end 1", "spawn 2", "end 2", "spawn 3"]);
        drop(w);
        run.quit();
    }

    #[test]
    fn a_renewal_is_waited_for_and_uses_no_restart() {
        // she ends after 10 s to renew herself; the checkout has moved 40 s later; then three real failures
        let lives = [dies_after(10), dies_after(2)];
        let asks = [(secs(9), Renewal::Wait), (secs(50), Renewal::None)];
        let mut run = Run::asked(&lives, None, &asks);
        assert_eq!(run.down().why, "stopped");
        let w = run.fake.0.lock().unwrap();
        assert!(w.spawned[1].0 >= secs(50), "nothing starts while the checkout moves: {:?}", w.spawned[1].0);
        assert_eq!(w.spawned.len(), 5, "the start after it and all three restarts");
        drop(w);
        run.quit();
    }

    #[test]
    fn asked_for_the_whole_app_it_ends_it_from_wherever_it_is() {
        let slow = Life { serves: None, ..STAYS };
        for (what, lives) in [("up", [STAYS]), ("starting", [slow]), ("down", [dies_after(1)])] {
            let mut run = Run::asked(&lives, None, &[(secs(200), Renewal::Quit)]);
            if what == "down" {
                run.down();
                run.fake.pause(secs(300));
            }
            run.until(what, |w, _| w.log.last().is_some_and(|l| l == "quit"));
            run.quit();
            assert_eq!(run.log().iter().filter(|l| *l == "quit").count(), 1, "{what}");
        }
    }

    #[test]
    fn a_renewals_word_holds_only_while_somebody_keeps_it_fresh() {
        let dir = folder("hold");
        std::fs::create_dir_all(dir.join("renewal")).unwrap();
        let file = dir.join("renewal").join("hold");
        assert_eq!(held(&dir), Renewal::None);
        std::fs::write(&file, "wait\n").unwrap();
        assert_eq!(held(&dir), Renewal::Wait);
        std::fs::write(&file, "quit").unwrap();
        assert_eq!(held(&dir), Renewal::Quit);
        let old = SystemTime::now() - HOLD_FRESH - secs(5);
        std::fs::File::options().write(true).open(&file).unwrap().set_modified(old).unwrap();
        assert_eq!(held(&dir), Renewal::None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn stops_further_apart_than_ten_minutes_never_use_the_restarts_up() {
        let mut run = Run::new(&[dies_after(700)], None);
        run.until("six starts", |w, _| w.spawned.len() >= 6);
        run.quit();
    }

    #[test]
    fn an_old_child_that_cannot_be_ended_stops_a_second_start() {
        let mut run = Run::new(&[Life { stubborn: true, ..dies_after(2) }], None);
        assert_eq!(run.down().why, "stuck");
        retry(&run.shared);
        assert_eq!(run.down().why, "stuck");
        assert_eq!(run.log().iter().filter(|l| l.starts_with("spawn")).count(), 1);
        run.quit();
    }

    #[test]
    fn a_launcher_that_ends_while_the_service_answers_is_not_replaced() {
        let mut run = Run::new(&[Life { launcher_only: true, ..dies_after(2) }], None);
        wait_for_info(&run.shared).unwrap();
        run.until("a minute on", |w, _| w.clock > secs(60));
        run.quit();
        assert_eq!(run.log(), ["spawn 0", "end 0"]);
    }

    #[test]
    fn a_service_somebody_else_started_is_used_and_left_alone() {
        let mut run = Run::new(&[STAYS], Some(Probe::Serving));
        assert_eq!(wait_for_info(&run.shared).map(|i| i.token), Ok("theirs".to_string()));
        run.until("a minute on", |w, _| w.clock > secs(60));
        run.quit();
        assert_eq!(run.log(), Vec::<String>::new());
    }

    #[test]
    fn once_it_goes_our_own_is_started() {
        let mut run = Run::new(&[STAYS], Some(Probe::Serving));
        wait_for_info(&run.shared).unwrap();
        run.fake.0.lock().unwrap().other = None;
        run.until("our own is up", |_, s| matches!(s, State::Up(i) if i.token == "tok0"));
        run.quit();
    }

    #[test]
    fn a_folder_whose_service_does_not_answer_gets_no_second_one() {
        let mut run = Run::new(&[STAYS], Some(Probe::Silent));
        assert_eq!(run.down().why, "stuck");
        assert_eq!(run.log(), Vec::<String>::new());
        run.quit();
    }

    #[test]
    fn while_it_comes_back_a_window_is_told_at_once_and_not_held() {
        let mut run = Run::new(&[dies_after(2), Life { serves: None, ..STAYS }], None);
        run.until("the second start", |w, _| w.spawned.len() == 2);
        assert_eq!(wait_for_info(&run.shared), Err(refusal("away")));
        assert!(matches!(info_now(&run.shared), Now::Returning));
        run.quit();
    }

    #[test]
    fn quitting_is_not_a_crash() {
        let mut run = Run::new(&[STAYS], None);
        wait_for_info(&run.shared).unwrap();
        run.quit();
        assert_eq!(run.log(), ["spawn 0", "end 0"]);
        assert!(wait_until_up(&run.shared).is_none());
    }

    /// The real service on a folder of its own, with no window. By hand, with `ATHENA_DATA_DIR` naming a
    /// new, empty folder: `cargo test the_real_service -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn the_real_service_comes_back_and_quits_whole() {
        let data_dir = PathBuf::from(std::env::var_os("ATHENA_DATA_DIR").expect("ATHENA_DATA_DIR names a new folder"));
        assert!(!data_dir.join("athena.db").exists(), "that folder is in use");
        let shared = new_shared();
        let place = || Place {
            data_dir: data_dir.clone(),
            resources: None,
            identity: "ai.athena.test".into(),
            quit: Box::new(|| ()),
        };
        start(Arc::clone(&shared), place());
        let first = wait_for_info(&shared).unwrap();
        let system = System { place: place(), started: Instant::now() };
        kill_tree(system.handshake().unwrap().pid);
        assert!(settles(|| !listening(&first.url)));
        let gone = Instant::now();
        while matches!(info_now(&shared), Now::Up(i) if i == first) {
            std::thread::sleep(Duration::from_millis(50));
        }
        let second = wait_until_up(&shared).unwrap();
        println!("back after {:?}", gone.elapsed());
        assert_ne!(second.token, first.token);
        assert!(system.probe(&second) == Probe::Serving);
        assert!(!listening(&first.url) || first.url == second.url);
        stop(&shared);
        assert!(settles(|| !listening(&second.url)), "the service outlived the app");
    }
}
