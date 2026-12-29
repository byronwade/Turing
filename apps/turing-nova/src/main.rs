//! Native desktop entry point for the interactive Nova shell prototype.
//!
//! The host owns local build orchestration and Servo process discovery. The
//! Nova source remains the visual and component source of truth; this binary
//! deliberately does not recreate its UI in Rust. The long-term replacement
//! for the child-process boundary is a reviewed Servo/Turing embedding host.

#![forbid(unsafe_code)]

use std::collections::HashMap;
use std::env;
use std::fmt::Write as _;
use std::io::{BufRead, BufReader, Read, Write as IoWrite};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, Ordering},
};
use std::thread;
use std::time::Duration;

const PACKAGE_RELATIVE: &str = "apps/nova-shell";
const ENGINE_COMMAND_PREFIX: &str = "TURING_ENGINE_COMMAND\t";
const RUNTIME_READY_PREFIX: &str = "TURING_RUNTIME_READY\t";
const MAX_ENGINE_RECORD_BYTES: usize = 64 * 1024;
const MAX_SURFACE_URL_BYTES: usize = 2048;
const MAX_SURFACE_TEXT_BYTES: usize = 256;
const MAX_SURFACE_RECT_BYTES: usize = 512;
const MAX_HTTP_BRIDGE_BYTES: usize = 96 * 1024;
const MAX_SURFACE_COORDINATE: i32 = 10_000;
const MAX_SURFACE_DIMENSION: u32 = 10_000;
// How long a freshly-attached content surface stays hidden after it is
// reparented and positioned, so the shell's own styled `.view` placeholder
// shows during load instead of the surface's un-painted (black) first frame.
// The surface is revealed once the page has had time to paint, giving a
// placeholder->content transition rather than a black flash. Tuned so the
// native paint proof captures a styled content area, not a blank one; a real
// first-paint signal from the content process would let this be event-driven
// instead of time-based, but that plumbing does not exist yet.
#[cfg(windows)]
const SURFACE_FIRST_SHOW_DELAY_MS: u64 = 2500;
const FALLBACK_SURFACE_RECT: BrowserSurfaceRect = BrowserSurfaceRect {
    x: 0,
    y: 44,
    width: 1440,
    height: 856,
};

/// Typed command kinds observed at the development Servo boundary.
///
/// The host deliberately classifies intent without trusting page payloads as
/// browser authority. A future IPC receiver can attach identity and policy
/// validation before translating a command into `turing-ui-model` state.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum EngineCommandKind {
    AgentApprovalDecide,
    AgentConnectionToggle,
    AgentModeConfirm,
    AgentModeDeny,
    AgentModeDryRun,
    AgentModeMark,
    AgentModeRun,
    AgentModeScopeToggle,
    AgentModeStop,
    AgentPermissionSet,
    AgentScheduleCreate,
    AgentScheduleRun,
    AgentScheduleToggle,
    AgentWatchRemove,
    BrowserLoadFail,
    BrowserLoadFinish,
    BrowserLoadResume,
    BrowserLoadStart,
    BrowserLoadBatchStart,
    BrowserLoadSuspend,
    BrowserSurfaceAttach,
    BrowserSurfaceDetach,
    CaptureAnnotate,
    CaptureCopy,
    CaptureSave,
    DataReload,
    DevtoolsClose,
    DevtoolsConsoleEvaluate,
    DevtoolsDiagnosticExport,
    DevtoolsMark,
    DevtoolsNetworkSelect,
    DevtoolsRecord,
    DevtoolsReplay,
    DevtoolsResize,
    DevtoolsTabSelect,
    ExtensionInstall,
    ExtensionRemove,
    ExtensionStoreOpen,
    ExtensionToggle,
    FocusComplete,
    FocusStart,
    FocusStop,
    LibraryDownloadCancel,
    LibraryDownloadClear,
    LibraryDownloadPause,
    LibraryDownloadRemove,
    LibraryDownloadResume,
    LibraryDownloadRetry,
    LibraryDownloadShow,
    LibraryDownloadStart,
    NavigationHistory,
    NavigationNavigate,
    NavigationReload,
    NavigationCopyUrl,
    NavigationHardReload,
    NavigationCopyCurl,
    SiteClearData,
    ResourcesFreezeIdle,
    ResourcesFreezeToggle,
    ResourcesMark,
    ResourcesOwnerSelect,
    ShellViewOpen,
    ShellSidebarToggle,
    TabsCloseRequest,
    TabsDuplicate,
    TabsReopenClosed,
    TabsBulkCreate,
    TabsCreate,
    TabsPrivateCreate,
    TabsActivate,
    WindowClose,
    WindowMinimize,
    WindowToggleMaximize,
    ViewReaderToggle,
    ViewSplitToggle,
    SettingsToggle,
    TestsRun,
    TestsRunAll,
    TestsRunCategory,
    UiControlClick,
    UiControlPointerdown,
    UiControlInput,
    UiControlChange,
    UiKeyboard,
}

/// Which channel a record belongs to. The shell classifies the same way (see
/// `engineCommandChannel` in engine-bridge.js); this side is what enforces it.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum EngineCommandChannel {
    /// "The user did something." Recorded, never acted on.
    Observation,
    /// "Make the host do something." The only channel with effects.
    Control,
}

impl EngineCommandKind {
    /// Observation records describe input. They must never reach the code that
    /// spawns processes or reparents windows — a keystroke and a process spawn
    /// arriving on one channel at one trust level is what made the earlier
    /// keylogging defect dangerous rather than merely embarrassing.
    fn channel(self) -> EngineCommandChannel {
        match self {
            Self::UiControlClick
            | Self::UiControlPointerdown
            | Self::UiControlInput
            | Self::UiControlChange
            | Self::UiKeyboard => EngineCommandChannel::Observation,
            // Anything not listed is control, so a new command type defaults to
            // "the host may act on it" only after someone adds it deliberately
            // here and in the shell's allowlist.
            _ => EngineCommandChannel::Control,
        }
    }

    fn parse(value: &str) -> Option<Self> {
        Some(match value {
            "agent.approval.decide" => Self::AgentApprovalDecide,
            "agent.connection.toggle" => Self::AgentConnectionToggle,
            "agent.mode.confirm" => Self::AgentModeConfirm,
            "agent.mode.deny" => Self::AgentModeDeny,
            "agent.mode.dry-run" => Self::AgentModeDryRun,
            "agent.mode.mark" => Self::AgentModeMark,
            "agent.mode.run" => Self::AgentModeRun,
            "agent.mode.scope.toggle" => Self::AgentModeScopeToggle,
            "agent.mode.stop" => Self::AgentModeStop,
            "agent.permission.set" => Self::AgentPermissionSet,
            "agent.schedule.create" => Self::AgentScheduleCreate,
            "agent.schedule.run" => Self::AgentScheduleRun,
            "agent.schedule.toggle" => Self::AgentScheduleToggle,
            "agent.watch.remove" => Self::AgentWatchRemove,
            "browser.load.fail" => Self::BrowserLoadFail,
            "browser.load.finish" => Self::BrowserLoadFinish,
            "browser.load.resume" => Self::BrowserLoadResume,
            "browser.load.start" => Self::BrowserLoadStart,
            "browser.load.batch-start" => Self::BrowserLoadBatchStart,
            "browser.load.suspend" => Self::BrowserLoadSuspend,
            "browser.surface.attach" => Self::BrowserSurfaceAttach,
            "browser.surface.detach" => Self::BrowserSurfaceDetach,
            "capture.annotate" => Self::CaptureAnnotate,
            "capture.copy" => Self::CaptureCopy,
            "capture.save" => Self::CaptureSave,
            "data.reload" => Self::DataReload,
            "devtools.close" => Self::DevtoolsClose,
            "devtools.console.evaluate" => Self::DevtoolsConsoleEvaluate,
            "devtools.diagnostic.export" => Self::DevtoolsDiagnosticExport,
            "devtools.mark" => Self::DevtoolsMark,
            "devtools.network.select" => Self::DevtoolsNetworkSelect,
            "devtools.record" => Self::DevtoolsRecord,
            "devtools.replay" => Self::DevtoolsReplay,
            "devtools.resize" => Self::DevtoolsResize,
            "devtools.tab.select" => Self::DevtoolsTabSelect,
            "extension.install" => Self::ExtensionInstall,
            "extension.remove" => Self::ExtensionRemove,
            "extension.store.open" => Self::ExtensionStoreOpen,
            "extension.toggle" => Self::ExtensionToggle,
            "focus.complete" => Self::FocusComplete,
            "focus.start" => Self::FocusStart,
            "focus.stop" => Self::FocusStop,
            "library.download.cancel" => Self::LibraryDownloadCancel,
            "library.download.clear" => Self::LibraryDownloadClear,
            "library.download.pause" => Self::LibraryDownloadPause,
            "library.download.remove" => Self::LibraryDownloadRemove,
            "library.download.resume" => Self::LibraryDownloadResume,
            "library.download.retry" => Self::LibraryDownloadRetry,
            "library.download.show" => Self::LibraryDownloadShow,
            "library.download.start" => Self::LibraryDownloadStart,
            "navigation.history" => Self::NavigationHistory,
            "navigation.navigate" => Self::NavigationNavigate,
            "navigation.reload" => Self::NavigationReload,
            "navigation.copy-url" => Self::NavigationCopyUrl,
            "navigation.hard-reload" => Self::NavigationHardReload,
            "navigation.copy-curl" => Self::NavigationCopyCurl,
            "site.clear-data" => Self::SiteClearData,
            "resources.freeze-idle" => Self::ResourcesFreezeIdle,
            "resources.freeze.toggle" => Self::ResourcesFreezeToggle,
            "resources.mark" => Self::ResourcesMark,
            "resources.owner.select" => Self::ResourcesOwnerSelect,
            "shell.view.open" => Self::ShellViewOpen,
            "shell.sidebar.toggle" => Self::ShellSidebarToggle,
            "tabs.close.request" => Self::TabsCloseRequest,
            "tabs.duplicate" => Self::TabsDuplicate,
            "tabs.reopen-closed" => Self::TabsReopenClosed,
            "tabs.bulk-create" => Self::TabsBulkCreate,
            "tabs.create" => Self::TabsCreate,
            "tabs.private.create" => Self::TabsPrivateCreate,
            "tabs.activate" => Self::TabsActivate,
            "window.close" => Self::WindowClose,
            "window.minimize" => Self::WindowMinimize,
            "window.toggle-maximize" => Self::WindowToggleMaximize,
            "view.reader.toggle" => Self::ViewReaderToggle,
            "view.split.toggle" => Self::ViewSplitToggle,
            "settings.toggle" => Self::SettingsToggle,
            "tests.run" => Self::TestsRun,
            "tests.run-all" => Self::TestsRunAll,
            "tests.run-category" => Self::TestsRunCategory,
            "ui.control.click" => Self::UiControlClick,
            "ui.control.pointerdown" => Self::UiControlPointerdown,
            "ui.control.input" => Self::UiControlInput,
            "ui.control.change" => Self::UiControlChange,
            "ui.keyboard" => Self::UiKeyboard,
            _ => return None,
        })
    }

    const fn as_str(self) -> &'static str {
        match self {
            Self::AgentApprovalDecide => "agent.approval.decide",
            Self::AgentConnectionToggle => "agent.connection.toggle",
            Self::AgentModeConfirm => "agent.mode.confirm",
            Self::AgentModeDeny => "agent.mode.deny",
            Self::AgentModeDryRun => "agent.mode.dry-run",
            Self::AgentModeMark => "agent.mode.mark",
            Self::AgentModeRun => "agent.mode.run",
            Self::AgentModeScopeToggle => "agent.mode.scope.toggle",
            Self::AgentModeStop => "agent.mode.stop",
            Self::AgentPermissionSet => "agent.permission.set",
            Self::AgentScheduleCreate => "agent.schedule.create",
            Self::AgentScheduleRun => "agent.schedule.run",
            Self::AgentScheduleToggle => "agent.schedule.toggle",
            Self::AgentWatchRemove => "agent.watch.remove",
            Self::BrowserLoadFail => "browser.load.fail",
            Self::BrowserLoadFinish => "browser.load.finish",
            Self::BrowserLoadResume => "browser.load.resume",
            Self::BrowserLoadStart => "browser.load.start",
            Self::BrowserLoadBatchStart => "browser.load.batch-start",
            Self::BrowserLoadSuspend => "browser.load.suspend",
            Self::BrowserSurfaceAttach => "browser.surface.attach",
            Self::BrowserSurfaceDetach => "browser.surface.detach",
            Self::CaptureAnnotate => "capture.annotate",
            Self::CaptureCopy => "capture.copy",
            Self::CaptureSave => "capture.save",
            Self::DataReload => "data.reload",
            Self::DevtoolsClose => "devtools.close",
            Self::DevtoolsConsoleEvaluate => "devtools.console.evaluate",
            Self::DevtoolsDiagnosticExport => "devtools.diagnostic.export",
            Self::DevtoolsMark => "devtools.mark",
            Self::DevtoolsNetworkSelect => "devtools.network.select",
            Self::DevtoolsRecord => "devtools.record",
            Self::DevtoolsReplay => "devtools.replay",
            Self::DevtoolsResize => "devtools.resize",
            Self::DevtoolsTabSelect => "devtools.tab.select",
            Self::ExtensionInstall => "extension.install",
            Self::ExtensionRemove => "extension.remove",
            Self::ExtensionStoreOpen => "extension.store.open",
            Self::ExtensionToggle => "extension.toggle",
            Self::FocusComplete => "focus.complete",
            Self::FocusStart => "focus.start",
            Self::FocusStop => "focus.stop",
            Self::LibraryDownloadCancel => "library.download.cancel",
            Self::LibraryDownloadClear => "library.download.clear",
            Self::LibraryDownloadPause => "library.download.pause",
            Self::LibraryDownloadRemove => "library.download.remove",
            Self::LibraryDownloadResume => "library.download.resume",
            Self::LibraryDownloadRetry => "library.download.retry",
            Self::LibraryDownloadShow => "library.download.show",
            Self::LibraryDownloadStart => "library.download.start",
            Self::NavigationHistory => "navigation.history",
            Self::NavigationNavigate => "navigation.navigate",
            Self::NavigationReload => "navigation.reload",
            Self::NavigationCopyUrl => "navigation.copy-url",
            Self::NavigationHardReload => "navigation.hard-reload",
            Self::NavigationCopyCurl => "navigation.copy-curl",
            Self::SiteClearData => "site.clear-data",
            Self::ResourcesFreezeIdle => "resources.freeze-idle",
            Self::ResourcesFreezeToggle => "resources.freeze.toggle",
            Self::ResourcesMark => "resources.mark",
            Self::ResourcesOwnerSelect => "resources.owner.select",
            Self::ShellViewOpen => "shell.view.open",
            Self::ShellSidebarToggle => "shell.sidebar.toggle",
            Self::TabsCloseRequest => "tabs.close.request",
            Self::TabsDuplicate => "tabs.duplicate",
            Self::TabsReopenClosed => "tabs.reopen-closed",
            Self::TabsBulkCreate => "tabs.bulk-create",
            Self::TabsCreate => "tabs.create",
            Self::TabsPrivateCreate => "tabs.private.create",
            Self::TabsActivate => "tabs.activate",
            Self::WindowClose => "window.close",
            Self::WindowMinimize => "window.minimize",
            Self::WindowToggleMaximize => "window.toggle-maximize",
            Self::ViewReaderToggle => "view.reader.toggle",
            Self::ViewSplitToggle => "view.split.toggle",
            Self::SettingsToggle => "settings.toggle",
            Self::TestsRun => "tests.run",
            Self::TestsRunAll => "tests.run-all",
            Self::TestsRunCategory => "tests.run-category",
            Self::UiControlClick => "ui.control.click",
            Self::UiControlPointerdown => "ui.control.pointerdown",
            Self::UiControlInput => "ui.control.input",
            Self::UiControlChange => "ui.control.change",
            Self::UiKeyboard => "ui.keyboard",
        }
    }
}

fn repository_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn package_root(root: &Path) -> PathBuf {
    root.join(PACKAGE_RELATIVE)
}

fn packaged_shell_root_from_exe(exe: &Path) -> Option<PathBuf> {
    let shell = exe.parent()?.join("shell");
    if shell.join("index.html").is_file() {
        Some(shell)
    } else {
        None
    }
}

fn packaged_shell_root() -> Option<PathBuf> {
    env::current_exe()
        .ok()
        .and_then(|exe| packaged_shell_root_from_exe(&exe))
}

#[cfg(windows)]
fn nova_windows_icon_path() -> Option<PathBuf> {
    if let Ok(exe) = env::current_exe()
        && let Some(parent) = exe.parent()
    {
        let packaged = parent.join("shell").join("brand").join("nova-logo.ico");
        if packaged.is_file() {
            return Some(packaged);
        }
    }
    let source = repository_root()
        .join(PACKAGE_RELATIVE)
        .join("src")
        .join("brand")
        .join("generated")
        .join("nova-logo.ico");
    source.is_file().then_some(source)
}

#[cfg(windows)]
fn powershell_single_quoted(value: &str) -> String {
    value.replace('\'', "''")
}

fn shell_dir_arg(args: &[String]) -> Option<PathBuf> {
    args.iter()
        .find_map(|arg| arg.strip_prefix("--shell-dir="))
        .filter(|value| !value.trim().is_empty())
        .map(PathBuf::from)
}

fn npm_executable() -> &'static str {
    if cfg!(windows) { "npm.cmd" } else { "npm" }
}

fn node_executable() -> &'static str {
    if cfg!(windows) { "node.exe" } else { "node" }
}

fn run_build(root: &Path, package: &Path) -> Result<(), String> {
    let status = Command::new(npm_executable())
        .args(["run", "check", "--prefix"])
        .arg(package)
        .current_dir(root)
        .status()
        .map_err(|error| format!("cannot start npm: {error}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("Nova package check failed with {status}"))
    }
}

fn is_test_run_command(kind: EngineCommandKind) -> bool {
    matches!(
        kind,
        EngineCommandKind::TestsRun
            | EngineCommandKind::TestsRunAll
            | EngineCommandKind::TestsRunCategory
    )
}

fn test_runner_args(engine_record_line: &str) -> Option<Vec<String>> {
    let record = parse_engine_record(engine_record_line)?;
    if !is_test_run_command(record.kind) {
        return None;
    }
    Some(vec![
        PACKAGE_RELATIVE.replace('\\', "/") + "/run-test-catalog.mjs",
        "--update-source".to_owned(),
        format!("--engine-record={engine_record_line}"),
    ])
}

fn run_allowlisted_test_request(root: PathBuf, engine_record_line: String) {
    let Some(args) = test_runner_args(&engine_record_line) else {
        return;
    };
    thread::spawn(move || {
        let status = Command::new(node_executable())
            .args(&args)
            .current_dir(&root)
            .status();
        match status {
            Ok(status) if status.success() => {
                println!("turing-nova: developer test request completed")
            }
            Ok(status) => {
                eprintln!("turing-nova: developer test request failed with {status}")
            }
            Err(error) => {
                eprintln!("turing-nova: developer test request could not start: {error}")
            }
        }
    });
}

fn find_servo() -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Some(configured) = env::var_os("TURING_SERVO")
        && !configured.is_empty()
    {
        candidates.push(PathBuf::from(configured));
    }
    if cfg!(windows) {
        candidates.push(PathBuf::from(r"C:\ts\servo\target\debug\servoshell.exe"));
        candidates.push(PathBuf::from(r"C:\ts\servo\target\release\servoshell.exe"));
    } else {
        candidates.push(PathBuf::from("/usr/local/bin/servoshell"));
        candidates.push(PathBuf::from("/usr/bin/servoshell"));
    }

    candidates
        .into_iter()
        .find(|candidate| candidate.is_file())
        .ok_or_else(|| {
            "Servo was not found; set TURING_SERVO to a servoshell executable".to_owned()
        })
}

fn file_url(path: &Path) -> Result<String, String> {
    let absolute = path
        .canonicalize()
        .map_err(|error| format!("cannot resolve {}: {error}", path.display()))?;
    let mut normalized = absolute.to_string_lossy().replace('\\', "/");
    // Windows canonicalization may return an extended path such as
    // `//?/C:/...`; file URLs need the ordinary drive-path form.
    if cfg!(windows)
        && let Some(stripped) = normalized.strip_prefix("//?/")
    {
        normalized = stripped.to_owned();
    }
    let mut url = if cfg!(windows) {
        String::from("file:///")
    } else {
        String::from("file://")
    };

    for byte in normalized.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'/' | b':' | b'-' | b'_' | b'.' | b'~') {
            url.push(byte as char);
        } else {
            write!(&mut url, "%{byte:02X}").map_err(|_| "cannot encode file URL".to_owned())?;
        }
    }
    Ok(url)
}

#[derive(Debug, Eq, PartialEq)]
struct EngineRecord {
    version: u16,
    kind: EngineCommandKind,
    payload_bytes: usize,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum BrowserSurfaceAction {
    Attach,
    Detach,
}

impl BrowserSurfaceAction {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Attach => "attach",
            Self::Detach => "detach",
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
struct BrowserSurfaceRect {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

impl BrowserSurfaceRect {
    const fn window_size_arg(self) -> SurfaceWindowSizeArg {
        SurfaceWindowSizeArg(self.width, self.height)
    }

    const fn is_valid(self) -> bool {
        self.x >= 0
            && self.y >= 0
            && self.x <= MAX_SURFACE_COORDINATE
            && self.y <= MAX_SURFACE_COORDINATE
            && self.width > 0
            && self.height > 0
            && self.width <= MAX_SURFACE_DIMENSION
            && self.height <= MAX_SURFACE_DIMENSION
    }
}

struct SurfaceWindowSizeArg(u32, u32);

impl std::fmt::Display for SurfaceWindowSizeArg {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "{}x{}", self.0, self.1)
    }
}

#[derive(Debug, Eq, PartialEq)]
struct BrowserSurfaceRequest {
    action: BrowserSurfaceAction,
    id: u64,
    href: Option<String>,
    origin: Option<String>,
    mode: Option<String>,
    lifecycle: Option<String>,
    actual_network: Option<bool>,
    force_reload: bool,
    rect: Option<BrowserSurfaceRect>,
}

#[derive(Debug, Eq, PartialEq)]
struct BrowserSurfacePlan {
    action: BrowserSurfaceAction,
    id: u64,
    href: Option<String>,
    force_reload: bool,
    rect: Option<BrowserSurfaceRect>,
    servo_args: Vec<String>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
enum BrowserSurfaceDecision {
    Launch,
    Replace,
    Reposition,
    Keep,
    Detach,
    Ignore,
}

impl BrowserSurfaceDecision {
    const fn as_str(self) -> &'static str {
        match self {
            Self::Launch => "launch",
            Self::Replace => "replace",
            Self::Reposition => "reposition",
            Self::Keep => "keep",
            Self::Detach => "detach",
            Self::Ignore => "ignore",
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
struct BrowserSurfaceAttachment {
    href: String,
    rect: BrowserSurfaceRect,
}

#[derive(Debug, Default, Eq, PartialEq)]
struct BrowserSurfaceRegistry {
    attached: HashMap<u64, BrowserSurfaceAttachment>,
}

impl BrowserSurfaceRegistry {
    fn apply_plan(&mut self, plan: &BrowserSurfacePlan) -> BrowserSurfaceDecision {
        match plan.action {
            BrowserSurfaceAction::Attach => {
                let Some(href) = plan.href.as_deref() else {
                    return BrowserSurfaceDecision::Ignore;
                };
                let rect = plan.rect.unwrap_or(FALLBACK_SURFACE_RECT);
                let next = BrowserSurfaceAttachment {
                    href: href.to_owned(),
                    rect,
                };
                match self.attached.get(&plan.id) {
                    Some(current)
                        if plan.force_reload && current.href == href && current.rect == rect =>
                    {
                        self.attached.insert(plan.id, next);
                        BrowserSurfaceDecision::Replace
                    }
                    Some(current) if current.href == href && current.rect == rect => {
                        BrowserSurfaceDecision::Keep
                    }
                    Some(current) if current.href == href => {
                        self.attached.insert(plan.id, next);
                        BrowserSurfaceDecision::Reposition
                    }
                    Some(_) => {
                        self.attached.insert(plan.id, next);
                        BrowserSurfaceDecision::Replace
                    }
                    None => {
                        self.attached.insert(plan.id, next);
                        BrowserSurfaceDecision::Launch
                    }
                }
            }
            BrowserSurfaceAction::Detach => {
                if self.attached.remove(&plan.id).is_some() {
                    BrowserSurfaceDecision::Detach
                } else {
                    BrowserSurfaceDecision::Ignore
                }
            }
        }
    }
}

#[derive(Default)]
struct BrowserSurfaceProcesses {
    registry: BrowserSurfaceRegistry,
    children: HashMap<u64, Child>,
}

#[derive(Debug, Eq, PartialEq)]
struct RuntimeRecord {
    version: u16,
    source_sha256: String,
    tokens_sha256: String,
}

/// Bounded host-side observation state for one development launch.
#[derive(Debug, Default, Eq, PartialEq)]
struct BridgeState {
    runtime_ready: bool,
    accepted_commands: u64,
    last_command: Option<EngineCommandKind>,
    recent_commands: Vec<EngineCommandKind>,
}

fn valid_sha256(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn parse_runtime_record(line: &str) -> Option<RuntimeRecord> {
    let record = line
        .find(RUNTIME_READY_PREFIX)
        .map(|index| &line[index..])?;
    let fields: Vec<&str> = record[RUNTIME_READY_PREFIX.len()..].split('\t').collect();
    if fields.len() != 3 {
        return None;
    }
    let version = fields[0].parse().ok()?;
    if version != 1
        || !valid_sha256(fields[1])
        || !valid_sha256(fields[2])
        || !fields[1].eq_ignore_ascii_case(fields[2])
    {
        return None;
    }
    Some(RuntimeRecord {
        version,
        source_sha256: fields[1].to_ascii_uppercase(),
        tokens_sha256: fields[2].to_ascii_uppercase(),
    })
}

impl BridgeState {
    fn observe(&mut self, record: &EngineRecord) {
        self.accepted_commands += 1;
        self.last_command = Some(record.kind);
        self.recent_commands.push(record.kind);
        if self.recent_commands.len() > 128 {
            self.recent_commands.remove(0);
        }
    }
}

fn parse_engine_record(line: &str) -> Option<EngineRecord> {
    let record = line
        .find(ENGINE_COMMAND_PREFIX)
        .map(|index| &line[index..])?;
    let fields: Vec<&str> = record[ENGINE_COMMAND_PREFIX.len()..]
        .splitn(3, '\t')
        .collect();
    if fields.len() != 3 {
        return None;
    }
    let version = fields[0].parse().ok()?;
    let kind = EngineCommandKind::parse(fields[1]);
    if version != 1 {
        return None;
    }
    let kind = kind?;
    let payload_bytes = fields[2].len();
    (payload_bytes <= MAX_ENGINE_RECORD_BYTES).then_some(EngineRecord {
        version,
        kind,
        payload_bytes,
    })
}

fn engine_record_payload(line: &str) -> Option<(EngineCommandKind, &str)> {
    let record = line
        .find(ENGINE_COMMAND_PREFIX)
        .map(|index| &line[index..])?;
    let fields: Vec<&str> = record[ENGINE_COMMAND_PREFIX.len()..]
        .splitn(3, '\t')
        .collect();
    if fields.len() != 3 {
        return None;
    }
    let version: u16 = fields[0].parse().ok()?;
    let kind = EngineCommandKind::parse(fields[1])?;
    if version != 1 || fields[2].len() > MAX_ENGINE_RECORD_BYTES {
        return None;
    }
    Some((kind, fields[2]))
}

fn json_find_value<'a>(payload: &'a str, key: &str) -> Option<&'a str> {
    let needle = format!("\"{key}\"");
    let start = payload.find(&needle)? + needle.len();
    let rest = payload[start..].trim_start();
    let rest = rest.strip_prefix(':')?.trim_start();
    Some(rest)
}

fn json_string_field(payload: &str, key: &str, max_bytes: usize) -> Option<String> {
    let mut chars = json_find_value(payload, key)?.chars();
    if chars.next()? != '"' {
        return None;
    }
    let mut value = String::new();
    let mut escaped = false;
    for ch in chars {
        if escaped {
            let decoded = match ch {
                '"' | '\\' | '/' => ch,
                'n' => '\n',
                'r' => '\r',
                't' => '\t',
                _ => return None,
            };
            value.push(decoded);
            escaped = false;
        } else if ch == '\\' {
            escaped = true;
        } else if ch == '"' {
            return (value.len() <= max_bytes
                && value.bytes().all(|byte| !byte.is_ascii_control()))
            .then_some(value);
        } else {
            value.push(ch);
        }
        if value.len() > max_bytes {
            return None;
        }
    }
    None
}

fn json_bool_field(payload: &str, key: &str) -> Option<bool> {
    let value = json_find_value(payload, key)?;
    if value.starts_with("true") {
        Some(true)
    } else if value.starts_with("false") {
        Some(false)
    } else {
        None
    }
}

fn json_object_field<'a>(payload: &'a str, key: &str, max_bytes: usize) -> Option<&'a str> {
    let value = json_find_value(payload, key)?.trim_start();
    if !value.starts_with('{') {
        return None;
    }
    let mut depth = 0_i32;
    let mut in_string = false;
    let mut escaped = false;
    for (index, ch) in value.char_indices() {
        if in_string {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_string = false;
            }
            continue;
        }
        match ch {
            '"' => in_string = true,
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    let object = &value[..=index];
                    return (object.len() <= max_bytes).then_some(object);
                }
            }
            _ => {}
        }
    }
    None
}

fn json_u64_field(payload: &str, key: &str) -> Option<u64> {
    let value = json_find_value(payload, key)?;
    let digits: String = value.chars().take_while(|ch| ch.is_ascii_digit()).collect();
    if digits.is_empty() {
        return None;
    }
    digits.parse().ok()
}

fn json_i32_field(payload: &str, key: &str) -> Option<i32> {
    let value = json_find_value(payload, key)?.trim_start();
    let mut chars = value.chars().peekable();
    let mut number = String::new();
    if matches!(chars.peek(), Some('-')) {
        number.push('-');
        chars.next();
    }
    while matches!(chars.peek(), Some(ch) if ch.is_ascii_digit()) {
        if let Some(ch) = chars.next() {
            number.push(ch);
        }
    }
    if number.is_empty() || number == "-" {
        return None;
    }
    number.parse().ok()
}

fn json_u32_field(payload: &str, key: &str) -> Option<u32> {
    let value = json_u64_field(payload, key)?;
    u32::try_from(value).ok()
}

fn valid_surface_href(value: &str) -> bool {
    value.len() <= MAX_SURFACE_URL_BYTES
        && value.starts_with("https://")
        && value
            .bytes()
            .all(|byte| byte.is_ascii() && !byte.is_ascii_control() && byte != b' ')
}

fn valid_surface_text(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= MAX_SURFACE_TEXT_BYTES
        && value
            .bytes()
            .all(|byte| byte.is_ascii() && !byte.is_ascii_control())
}

fn parse_browser_surface_rect(payload: &str) -> Option<BrowserSurfaceRect> {
    let Some(rect) = json_object_field(payload, "rect", MAX_SURFACE_RECT_BYTES) else {
        return Some(FALLBACK_SURFACE_RECT);
    };
    let parsed = BrowserSurfaceRect {
        x: json_i32_field(rect, "x")?,
        y: json_i32_field(rect, "y")?,
        width: json_u32_field(rect, "width")?,
        height: json_u32_field(rect, "height")?,
    };
    parsed.is_valid().then_some(parsed)
}

fn parse_browser_surface_request(line: &str) -> Option<BrowserSurfaceRequest> {
    let (kind, payload) = engine_record_payload(line)?;
    let action = match kind {
        EngineCommandKind::BrowserSurfaceAttach => BrowserSurfaceAction::Attach,
        EngineCommandKind::BrowserSurfaceDetach => BrowserSurfaceAction::Detach,
        _ => return None,
    };
    let id = json_u64_field(payload, "id")?;
    if id == 0 {
        return None;
    }
    let href = json_string_field(payload, "href", MAX_SURFACE_URL_BYTES);
    let origin = json_string_field(payload, "origin", MAX_SURFACE_TEXT_BYTES);
    let mode = json_string_field(payload, "mode", MAX_SURFACE_TEXT_BYTES);
    let lifecycle = json_string_field(payload, "lifecycle", MAX_SURFACE_TEXT_BYTES);
    let actual_network = json_bool_field(payload, "actual_network");
    let force_reload = json_bool_field(payload, "force_reload").unwrap_or(false);
    let rect = if action == BrowserSurfaceAction::Attach {
        Some(parse_browser_surface_rect(payload)?)
    } else {
        None
    };

    if let Some(value) = href.as_deref()
        && !valid_surface_href(value)
    {
        return None;
    }
    if let Some(value) = origin.as_deref()
        && !valid_surface_text(value)
    {
        return None;
    }
    if let Some(value) = mode.as_deref()
        && !matches!(value, "live-frame" | "live-embed" | "native-required")
    {
        return None;
    }
    if let Some(value) = lifecycle.as_deref()
        && !matches!(value, "attached" | "detached" | "suspended")
    {
        return None;
    }
    if action == BrowserSurfaceAction::Attach && (href.is_none() || actual_network != Some(true)) {
        return None;
    }

    Some(BrowserSurfaceRequest {
        action,
        id,
        href,
        origin,
        mode,
        lifecycle,
        actual_network,
        force_reload,
        rect,
    })
}

fn browser_surface_plan(line: &str) -> Option<BrowserSurfacePlan> {
    let request = parse_browser_surface_request(line)?;
    let rect = request.rect.unwrap_or(FALLBACK_SURFACE_RECT);
    let servo_args = match request.action {
        BrowserSurfaceAction::Attach => vec![
            "--no-native-titlebar".to_owned(),
            "--window-size".to_owned(),
            rect.window_size_arg().to_string(),
            request.href.clone()?,
        ],
        BrowserSurfaceAction::Detach => Vec::new(),
    };
    Some(BrowserSurfacePlan {
        action: request.action,
        id: request.id,
        href: request.href,
        force_reload: request.force_reload,
        rect: (request.action == BrowserSurfaceAction::Attach).then_some(rect),
        servo_args,
    })
}

fn stop_browser_surface(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

fn spawn_browser_surface(servo: &Path, plan: &BrowserSurfacePlan) -> Result<Child, String> {
    if plan.action != BrowserSurfaceAction::Attach || plan.href.is_none() {
        return Err("browser surface launch requires an attach plan with a real href".to_owned());
    }
    Command::new(servo)
        .args(&plan.servo_args)
        .env("TURING_SERVO_CONTENT_ONLY", "1")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|error| format!("cannot launch browser surface: {error}"))
}

#[cfg(windows)]
fn attach_browser_surface_window(shell_pid: u32, child_pid: u32, rect: BrowserSurfaceRect) {
    if !rect.is_valid() {
        return;
    }
    let icon_path = nova_windows_icon_path()
        .map(|path| powershell_single_quoted(&path.to_string_lossy()))
        .unwrap_or_default();
    let script = format!(
        r#"
$shellPid = {shell_pid}
$childPid = {child_pid}
$x = {x}
$y = {y}
$width = {width}
$height = {height}
$firstShowDelayMs = {first_show_delay_ms}
$iconPath = '{icon_path}'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TuringSurfaceAttach {{
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT {{ public int Left; public int Top; public int Right; public int Bottom; }}
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT {{ public int X; public int Y; }}
  public const int GWL_STYLE = -16;
  public const int GWL_EXSTYLE = -20;
  public const long WS_CHILD = 0x40000000L;
  public const long WS_VISIBLE = 0x10000000L;
  public const long WS_POPUP = unchecked((long)0x80000000L);
  public const long WS_CAPTION = 0x00C00000L;
  public const long WS_BORDER = 0x00800000L;
  public const long WS_DLGFRAME = 0x00400000L;
  public const long WS_SYSMENU = 0x00080000L;
  public const long WS_THICKFRAME = 0x00040000L;
  public const long WS_MINIMIZEBOX = 0x00020000L;
  public const long WS_MAXIMIZEBOX = 0x00010000L;
  public const long WS_CLIPSIBLINGS = 0x04000000L;
  public const long WS_CLIPCHILDREN = 0x02000000L;
  public const long WS_EX_DLGMODALFRAME = 0x00000001L;
  public const long WS_EX_CLIENTEDGE = 0x00000200L;
  public const long WS_EX_STATICEDGE = 0x00020000L;
  public const long WS_EX_APPWINDOW = 0x00040000L;
  public const long WS_EX_WINDOWEDGE = 0x00000100L;
  public const UInt32 SWP_SHOWWINDOW = 0x0040;
  public const UInt32 SWP_HIDEWINDOW = 0x0080;
  public const UInt32 SWP_NOACTIVATE = 0x0010;
  public const UInt32 SWP_FRAMECHANGED = 0x0020;
  public const UInt32 WM_SETICON = 0x0080;
  public const UInt32 IMAGE_ICON = 1;
  public const UInt32 LR_LOADFROMFILE = 0x0010;
  public const UInt32 LR_DEFAULTSIZE = 0x0040;
  [DllImport("user32.dll", SetLastError=true)] public static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
  [DllImport("user32.dll", SetLastError=true)] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, UInt32 uFlags);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll", SetLastError=true)] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);
  [DllImport("gdi32.dll", SetLastError=true)] public static extern IntPtr CreateRectRgn(int nLeftRect, int nTopRect, int nRightRect, int nBottomRect);
  [DllImport("user32.dll", SetLastError=true)] public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW", SetLastError=true)] public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll", EntryPoint="SetWindowLongPtrW", SetLastError=true)] public static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr LoadImage(IntPtr hinst, string name, UInt32 type, int cx, int cy, UInt32 fuLoad);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, UInt32 msg, IntPtr wParam, IntPtr lParam);
}}
"@
function Find-WindowByPid([int]$targetProcessId) {{
  # Enumerate top-level windows and return the first visible, unowned one
  # belonging to the target process. This finds the surface window even when
  # MainWindowHandle stays zero (servoshell relaunch, or a window the shell
  # never marks as its "main" one).
  $script:foundSurfaceHwnd = [IntPtr]::Zero
  $callback = [TuringSurfaceAttach+EnumWindowsProc]{{
    param($hWnd, $lParam)
    if (-not [TuringSurfaceAttach]::IsWindowVisible($hWnd)) {{ return $true }}
    $owningPid = 0
    [TuringSurfaceAttach]::GetWindowThreadProcessId($hWnd, [ref]$owningPid) | Out-Null
    if ($owningPid -eq $targetProcessId -and [TuringSurfaceAttach]::GetWindow($hWnd, 4) -eq [IntPtr]::Zero) {{
      $script:foundSurfaceHwnd = $hWnd
      return $false
    }}
    return $true
  }}
  [TuringSurfaceAttach]::EnumWindows($callback, [IntPtr]::Zero) | Out-Null
  return $script:foundSurfaceHwnd
}}
function Find-MainWindow([int]$targetProcessId) {{
  # Poll for up to ~20s (400 * 50ms). A cold debug servoshell can take several
  # seconds to create its top-level window; the previous 4s cap frequently
  # expired first, which left the content surface detached with no parent.
  # MainWindowHandle is the fast path; if it stays zero we fall back to
  # enumerating top-level windows owned by the target PID.
  for ($i = 0; $i -lt 400; $i++) {{
    $process = Get-Process -Id $targetProcessId -ErrorAction SilentlyContinue
    if ($process -and $process.MainWindowHandle -ne [IntPtr]::Zero) {{
      return $process.MainWindowHandle
    }}
    $enumerated = Find-WindowByPid $targetProcessId
    if ($enumerated -ne [IntPtr]::Zero) {{
      return $enumerated
    }}
    Start-Sleep -Milliseconds 50
  }}
  return [IntPtr]::Zero
}}
$parent = Find-MainWindow $shellPid
$child = Find-MainWindow $childPid
Write-Host "turing-nova[attach]: shellPid=$shellPid parent=$parent childPid=$childPid child=$child"
if ($parent -eq [IntPtr]::Zero -or $child -eq [IntPtr]::Zero) {{
  Write-Host "turing-nova[attach]: window handles unresolved within timeout; surface left detached"
  exit 0
}}
function Set-NovaWindowIcon([IntPtr]$target) {{
  if ([string]::IsNullOrWhiteSpace($iconPath) -or !(Test-Path -LiteralPath $iconPath)) {{ return }}
  $small = [TuringSurfaceAttach]::LoadImage([IntPtr]::Zero, $iconPath, [TuringSurfaceAttach]::IMAGE_ICON, 16, 16, [TuringSurfaceAttach]::LR_LOADFROMFILE)
  $large = [TuringSurfaceAttach]::LoadImage([IntPtr]::Zero, $iconPath, [TuringSurfaceAttach]::IMAGE_ICON, 32, 32, [TuringSurfaceAttach]::LR_LOADFROMFILE -bor [TuringSurfaceAttach]::LR_DEFAULTSIZE)
  if ($small -ne [IntPtr]::Zero) {{ [TuringSurfaceAttach]::SendMessage($target, [TuringSurfaceAttach]::WM_SETICON, [IntPtr]0, $small) | Out-Null }}
  if ($large -ne [IntPtr]::Zero) {{ [TuringSurfaceAttach]::SendMessage($target, [TuringSurfaceAttach]::WM_SETICON, [IntPtr]1, $large) | Out-Null }}
}}
function Set-BorderlessChildStyle([IntPtr]$target) {{
  $style = [TuringSurfaceAttach]::GetWindowLongPtr($target, [TuringSurfaceAttach]::GWL_STYLE).ToInt64()
  $style = ($style -bor [TuringSurfaceAttach]::WS_CHILD -bor [TuringSurfaceAttach]::WS_CLIPSIBLINGS -bor [TuringSurfaceAttach]::WS_CLIPCHILDREN)
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_POPUP))
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_CAPTION))
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_BORDER))
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_DLGFRAME))
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_SYSMENU))
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_THICKFRAME))
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_MINIMIZEBOX))
  $style = ($style -band (-bnot [TuringSurfaceAttach]::WS_MAXIMIZEBOX))
  [TuringSurfaceAttach]::SetWindowLongPtr($target, [TuringSurfaceAttach]::GWL_STYLE, [IntPtr]$style) | Out-Null
  $exStyle = [TuringSurfaceAttach]::GetWindowLongPtr($target, [TuringSurfaceAttach]::GWL_EXSTYLE).ToInt64()
  $exStyle = ($exStyle -band (-bnot [TuringSurfaceAttach]::WS_EX_DLGMODALFRAME))
  $exStyle = ($exStyle -band (-bnot [TuringSurfaceAttach]::WS_EX_CLIENTEDGE))
  $exStyle = ($exStyle -band (-bnot [TuringSurfaceAttach]::WS_EX_STATICEDGE))
  $exStyle = ($exStyle -band (-bnot [TuringSurfaceAttach]::WS_EX_APPWINDOW))
  $exStyle = ($exStyle -band (-bnot [TuringSurfaceAttach]::WS_EX_WINDOWEDGE))
  [TuringSurfaceAttach]::SetWindowLongPtr($target, [TuringSurfaceAttach]::GWL_EXSTYLE, [IntPtr]$exStyle) | Out-Null
}}
[TuringSurfaceAttach]::ShowWindow($parent, 5) | Out-Null
Set-NovaWindowIcon $parent
Set-NovaWindowIcon $child
[TuringSurfaceAttach]::ShowWindow($child, 0) | Out-Null
Set-BorderlessChildStyle $child
[TuringSurfaceAttach]::SetWindowPos($child, [IntPtr]::Zero, 0, 0, 0, 0, [TuringSurfaceAttach]::SWP_HIDEWINDOW -bor [TuringSurfaceAttach]::SWP_NOACTIVATE -bor [TuringSurfaceAttach]::SWP_FRAMECHANGED) | Out-Null
$setParentResult = [TuringSurfaceAttach]::SetParent($child, $parent)
if ($setParentResult -eq [IntPtr]::Zero) {{
  Write-Host "turing-nova[attach]: SetParent failed (GetLastError=$([System.Runtime.InteropServices.Marshal]::GetLastWin32Error()))"
}} else {{
  Write-Host "turing-nova[attach]: reparented child into shell window"
}}
Set-BorderlessChildStyle $child
[TuringSurfaceAttach]::MoveWindow($child, $x, $y, $width, $height, $true) | Out-Null
$windowRect = New-Object TuringSurfaceAttach+RECT
$clientPoint = New-Object TuringSurfaceAttach+POINT
$clientPoint.X = 0
$clientPoint.Y = 0
[TuringSurfaceAttach]::GetWindowRect($child, [ref]$windowRect) | Out-Null
[TuringSurfaceAttach]::ClientToScreen($child, [ref]$clientPoint) | Out-Null
$clientTopInset = [Math]::Max(0, [Math]::Min(80, $clientPoint.Y - $windowRect.Top))
$surfaceChromeInset = [Math]::Max($clientTopInset, 24)
if ($surfaceChromeInset -gt 0) {{
  $heightWithInset = $height + $surfaceChromeInset
  [TuringSurfaceAttach]::MoveWindow($child, $x, $y - $surfaceChromeInset, $width, $heightWithInset, $true) | Out-Null
  $region = [TuringSurfaceAttach]::CreateRectRgn(0, $surfaceChromeInset, $width, $heightWithInset)
  if ($region -ne [IntPtr]::Zero) {{
    [TuringSurfaceAttach]::SetWindowRgn($child, $region, $true) | Out-Null
  }}
}} else {{
  [TuringSurfaceAttach]::SetWindowRgn($child, [IntPtr]::Zero, $true) | Out-Null
}}
$showY = $y - $surfaceChromeInset
$showHeight = $height + $surfaceChromeInset
# Reveal the embedded surface after a short settle delay, INLINE. The previous
# implementation scheduled this with Start-Job, but a background job is torn
# down the instant this -Command script returns, so the delayed show never ran
# and a successfully reparented surface stayed hidden. Running it inline (the
# hosting PowerShell process is fire-and-forget from Rust) makes it reliable.
Start-Sleep -Milliseconds $firstShowDelayMs
[TuringSurfaceAttach]::ShowWindow($child, 5) | Out-Null
[TuringSurfaceAttach]::SetWindowPos($child, [IntPtr]::Zero, $x, $showY, $width, $showHeight, [TuringSurfaceAttach]::SWP_SHOWWINDOW -bor [TuringSurfaceAttach]::SWP_NOACTIVATE -bor [TuringSurfaceAttach]::SWP_FRAMECHANGED) | Out-Null
Write-Host "turing-nova[attach]: surface shown at ($x,$showY) ${{width}}x${{showHeight}}"
"#,
        x = rect.x,
        y = rect.y,
        width = rect.width,
        height = rect.height,
        first_show_delay_ms = SURFACE_FIRST_SHOW_DELAY_MS,
        icon_path = icon_path
    );
    // Fire-and-forget: the script now polls for the surface window for up to
    // ~20s and then sleeps before revealing it, so blocking the command thread
    // on `.status()` would stall other engine commands. Dropping the child on
    // Windows does not terminate it, so the attach completes independently.
    let _ = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ])
        .spawn();
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn macos_browser_surface_script(
    shell_pid: u32,
    child_pid: u32,
    rect: BrowserSurfaceRect,
) -> String {
    r#"
set shellPid to __SHELL_PID__
set childPid to __CHILD_PID__
set xOffset to __X__
set yOffset to __Y__
set targetWidth to __WIDTH__
set targetHeight to __HEIGHT__

on waitForWindow(pidValue)
  repeat 80 times
    tell application "System Events"
      set candidates to every process whose unix id is pidValue
      if (count of candidates) > 0 then
        tell item 1 of candidates
          if (count of windows) > 0 then return window 1
        end tell
      end if
    end tell
    delay 0.05
  end repeat
  return missing value
end waitForWindow

set shellWindow to waitForWindow(shellPid)
set childWindow to waitForWindow(childPid)
if shellWindow is missing value or childWindow is missing value then return

tell application "System Events"
  set shellPosition to position of shellWindow
  set shellX to item 1 of shellPosition
  set shellY to item 2 of shellPosition
  set position of childWindow to {shellX + xOffset, shellY + yOffset}
  set size of childWindow to {targetWidth, targetHeight}
  perform action "AXRaise" of childWindow
end tell
"#
    .replace("__SHELL_PID__", &shell_pid.to_string())
    .replace("__CHILD_PID__", &child_pid.to_string())
    .replace("__X__", &rect.x.to_string())
    .replace("__Y__", &rect.y.to_string())
    .replace("__WIDTH__", &rect.width.to_string())
    .replace("__HEIGHT__", &rect.height.to_string())
}

#[cfg(target_os = "macos")]
fn attach_browser_surface_window(shell_pid: u32, child_pid: u32, rect: BrowserSurfaceRect) {
    if !rect.is_valid() {
        return;
    }
    let script = macos_browser_surface_script(shell_pid, child_pid, rect);
    let _ = Command::new("osascript").args(["-e", &script]).status();
}

#[cfg(not(any(windows, target_os = "macos")))]
fn attach_browser_surface_window(_shell_pid: u32, _child_pid: u32, _rect: BrowserSurfaceRect) {}

impl BrowserSurfaceProcesses {
    fn apply_plan(
        &mut self,
        shell_pid: u32,
        servo: &Path,
        plan: BrowserSurfacePlan,
    ) -> BrowserSurfaceDecision {
        let decision = self.registry.apply_plan(&plan);
        match decision {
            BrowserSurfaceDecision::Launch | BrowserSurfaceDecision::Replace => {
                if let Some(mut child) = self.children.remove(&plan.id) {
                    stop_browser_surface(&mut child);
                }
                match spawn_browser_surface(servo, &plan) {
                    Ok(child) => {
                        if let Some(rect) = plan.rect {
                            attach_browser_surface_window(shell_pid, child.id(), rect);
                        }
                        self.children.insert(plan.id, child);
                        decision
                    }
                    Err(error) => {
                        eprintln!("turing-nova: {error}");
                        self.registry.attached.remove(&plan.id);
                        BrowserSurfaceDecision::Ignore
                    }
                }
            }
            BrowserSurfaceDecision::Detach => {
                if let Some(mut child) = self.children.remove(&plan.id) {
                    stop_browser_surface(&mut child);
                }
                decision
            }
            BrowserSurfaceDecision::Reposition => {
                if let (Some(child), Some(rect)) = (self.children.get(&plan.id), plan.rect) {
                    attach_browser_surface_window(shell_pid, child.id(), rect);
                }
                decision
            }
            BrowserSurfaceDecision::Keep | BrowserSurfaceDecision::Ignore => decision,
        }
    }
}

fn handle_host_record_line(
    line: &str,
    state: &Arc<Mutex<BridgeState>>,
    window_pid: u32,
    root: &Path,
    servo: &Path,
    surface_processes: &Arc<Mutex<BrowserSurfaceProcesses>>,
) {
    if let Some(record) = parse_runtime_record(line) {
        if let Ok(mut bridge) = state.lock() {
            bridge.runtime_ready = true;
        }
        println!(
            "turing-nova: runtime ready v{} source_sha256={} tokens_sha256={}",
            record.version, record.source_sha256, record.tokens_sha256
        );
    } else if let Some(record) = parse_engine_record(line) {
        if let Ok(mut bridge) = state.lock() {
            bridge.observe(&record);
        }
        println!(
            "turing-nova: engine command v{} type={} payload_bytes={}",
            record.version,
            record.kind.as_str(),
            record.payload_bytes
        );
        // One gate in front of every effect. Observation records stop here:
        // they are counted and printed, and nothing else happens.
        if record.kind.channel() == EngineCommandChannel::Observation {
            return;
        }
        if is_test_run_command(record.kind) {
            run_allowlisted_test_request(root.to_path_buf(), line.to_owned());
        }
        apply_window_command(window_pid, record.kind);
        if let Some(plan) = browser_surface_plan(line) {
            let action = plan.action;
            let id = plan.id;
            let arg_count = plan.servo_args.len();
            let decision = surface_processes
                .lock()
                .map(|mut processes| processes.apply_plan(window_pid, servo, plan))
                .unwrap_or(BrowserSurfaceDecision::Ignore);
            println!(
                "turing-nova: browser surface {} tab_id={} decision={} content_process_args={}",
                action.as_str(),
                id,
                decision.as_str(),
                arg_count
            );
        }
    }
}

fn percent_encode_query(value: &str) -> String {
    let mut encoded = String::new();
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            encoded.push(byte as char);
        } else {
            let _ = write!(&mut encoded, "%{byte:02X}");
        }
    }
    encoded
}

fn append_query_param(url: &mut String, key: &str, value: &str) {
    url.push(if url.contains('?') { '&' } else { '?' });
    url.push_str(key);
    url.push('=');
    url.push_str(&percent_encode_query(value));
}

/// Path the bridge answers on. Anything else is refused, so a request that
/// merely guessed the port still has to name the endpoint.
const ENGINE_BRIDGE_PATH: &str = "/engine-command";
const ENGINE_BRIDGE_TOKEN_HEADER: &str = "x-turing-engine-token";
const ENGINE_BRIDGE_TOKEN_PARAM: &str = "token";

/// Per-launch secret for the bridge. The entropy comes from `RandomState`,
/// whose keys the standard library seeds from the operating system, so this
/// needs no external crate and keeps the host's `forbid(unsafe_code)` posture.
fn engine_bridge_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};

    let mut token = String::with_capacity(32);
    for round in 0..2_u64 {
        let mut hasher = RandomState::new().build_hasher();
        hasher.write_u64(round);
        token.push_str(&format!("{:016x}", hasher.finish()));
    }
    token
}

/// Compare without an early return, so a caller cannot time-slice the token.
fn secret_eq(left: &str, right: &str) -> bool {
    let (left, right) = (left.as_bytes(), right.as_bytes());
    if left.len() != right.len() {
        return false;
    }
    let mut diff = 0_u8;
    for index in 0..left.len() {
        diff |= left[index] ^ right[index];
    }
    diff == 0
}

fn bind_engine_http_listener() -> Result<(TcpListener, String, String), String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|error| format!("cannot bind engine HTTP bridge: {error}"))?;
    listener
        .set_nonblocking(true)
        .map_err(|error| format!("cannot configure engine HTTP bridge: {error}"))?;
    let address = listener
        .local_addr()
        .map_err(|error| format!("cannot inspect engine HTTP bridge address: {error}"))?;
    let token = engine_bridge_token();
    Ok((
        listener,
        format!("http://{address}{ENGINE_BRIDGE_PATH}"),
        token,
    ))
}

/// No `Access-Control-Allow-*`: the shell posts with `mode: "no-cors"` and never
/// reads the response, while a wildcard would let any web origin both probe for
/// the port and read back what the bridge said.
fn http_response(status: &str) -> String {
    format!("HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
}

fn percent_decode_query(value: &str, max_bytes: usize) -> Option<String> {
    if value.len() > max_bytes * 3 {
        return None;
    }
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(value.len().min(max_bytes));
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'%' => {
                let hi = bytes.get(index + 1).copied()?;
                let lo = bytes.get(index + 2).copied()?;
                let hex = [hi, lo];
                let text = std::str::from_utf8(&hex).ok()?;
                decoded.push(u8::from_str_radix(text, 16).ok()?);
                index += 3;
            }
            b'+' => {
                decoded.push(b' ');
                index += 1;
            }
            byte => {
                decoded.push(byte);
                index += 1;
            }
        }
        if decoded.len() > max_bytes {
            return None;
        }
    }
    String::from_utf8(decoded).ok()
}

fn header_value<'a>(headers: &'a str, name: &str) -> Option<&'a str> {
    headers.lines().skip(1).find_map(|line| {
        let (key, value) = line.split_once(':')?;
        if key.trim().eq_ignore_ascii_case(name) {
            Some(value.trim())
        } else {
            None
        }
    })
}

fn query_param(query: &str, name: &str) -> Option<String> {
    query.split('&').find_map(|pair| {
        let (key, value) = pair.split_once('=')?;
        if key == name {
            percent_decode_query(value, MAX_ENGINE_RECORD_BYTES)
        } else {
            None
        }
    })
}

/// Accept a record only from a request that names the bridge path AND carries
/// the per-launch token. The token may travel in a header (used by fetch) or as
/// a query parameter, because the boot beacon is an `Image` load and cannot set
/// headers. Without this, any web page that guessed the ephemeral port could
/// drive the host — the bridge spawns processes and reparents windows.
fn http_bridge_record_from_request(headers: &str, body: &[u8], token: &str) -> Option<String> {
    let request_line = headers.lines().next()?.trim();
    let (method, rest) = request_line.split_once(' ')?;
    let target = rest.split_once(' ').map(|(target, _)| target)?;
    let (path, query) = match target.split_once('?') {
        Some((path, query)) => (path, Some(query)),
        None => (target, None),
    };
    if path != ENGINE_BRIDGE_PATH {
        return None;
    }
    let presented = header_value(headers, ENGINE_BRIDGE_TOKEN_HEADER)
        .map(str::to_owned)
        .or_else(|| query.and_then(|query| query_param(query, ENGINE_BRIDGE_TOKEN_PARAM)))?;
    if !secret_eq(&presented, token) {
        return None;
    }
    match method {
        "GET" => query.and_then(|query| query_param(query, "record")),
        "POST" => String::from_utf8(body.to_vec()).ok(),
        _ => None,
    }
}

fn read_http_bridge_record(stream: &mut TcpStream, token: &str) -> Option<String> {
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    let mut bytes = Vec::new();
    let mut buffer = [0_u8; 4096];
    loop {
        match stream.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => {
                bytes.extend_from_slice(&buffer[..count]);
                if bytes.len() > MAX_HTTP_BRIDGE_BYTES {
                    return None;
                }
                if let Some(header_end) = bytes.windows(4).position(|window| window == b"\r\n\r\n")
                {
                    let header_bytes = &bytes[..header_end + 4];
                    let headers = String::from_utf8_lossy(header_bytes);
                    let content_length = headers
                        .lines()
                        .find_map(|line| {
                            let (name, value) = line.split_once(':')?;
                            name.eq_ignore_ascii_case("content-length")
                                .then(|| value.trim().parse::<usize>().ok())
                                .flatten()
                        })
                        .unwrap_or(0);
                    if content_length > MAX_HTTP_BRIDGE_BYTES {
                        return None;
                    }
                    let total = header_end + 4 + content_length;
                    if bytes.len() >= total {
                        return http_bridge_record_from_request(
                            &headers,
                            &bytes[header_end + 4..total],
                            token,
                        );
                    }
                }
            }
            Err(error)
                if matches!(
                    error.kind(),
                    std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
                ) =>
            {
                break;
            }
            Err(_) => return None,
        }
    }
    None
}

fn handle_http_bridge_stream(mut stream: TcpStream, token: &str) -> Option<String> {
    let record = read_http_bridge_record(&mut stream, token);
    let response = http_response(if record.is_some() {
        "204 No Content"
    } else {
        "400 Bad Request"
    });
    let _ = stream.write_all(response.as_bytes());
    record
}

struct EngineHttpBridge {
    running: Arc<AtomicBool>,
    handle: thread::JoinHandle<()>,
}

fn start_engine_http_bridge(
    listener: TcpListener,
    state: Arc<Mutex<BridgeState>>,
    window_pid: u32,
    root: PathBuf,
    servo: PathBuf,
    surface_processes: Arc<Mutex<BrowserSurfaceProcesses>>,
    token: String,
) -> EngineHttpBridge {
    let running = Arc::new(AtomicBool::new(true));
    let thread_running = Arc::clone(&running);
    let handle = thread::spawn(move || {
        while thread_running.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => {
                    if let Some(body) = handle_http_bridge_stream(stream, &token) {
                        handle_host_record_line(
                            body.trim(),
                            &state,
                            window_pid,
                            &root,
                            &servo,
                            &surface_processes,
                        );
                    }
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(20));
                }
                Err(_) => break,
            }
        }
    });
    EngineHttpBridge { running, handle }
}

fn observe_engine_output<R: Read + Send + 'static>(
    output: R,
    state: Arc<Mutex<BridgeState>>,
    window_pid: u32,
    root: PathBuf,
    servo: PathBuf,
    surface_processes: Arc<Mutex<BrowserSurfaceProcesses>>,
) -> thread::JoinHandle<()> {
    thread::spawn(move || {
        let reader = BufReader::new(output);
        for line in reader.lines() {
            let Ok(line) = line else { break };
            handle_host_record_line(&line, &state, window_pid, &root, &servo, &surface_processes);
        }
    })
}

#[cfg(windows)]
fn apply_window_corner_preference(window_pid: u32) {
    let icon_path = nova_windows_icon_path()
        .map(|path| powershell_single_quoted(&path.to_string_lossy()))
        .unwrap_or_default();
    let script = format!(
        r#"
$targetPid = {window_pid}
$iconPath = '{icon_path}'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TuringWindowCorners {{
  public const UInt32 WM_SETICON = 0x0080;
  public const UInt32 IMAGE_ICON = 1;
  public const UInt32 LR_LOADFROMFILE = 0x0010;
  public const UInt32 LR_DEFAULTSIZE = 0x0040;
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr LoadImage(IntPtr hinst, string name, UInt32 type, int cx, int cy, UInt32 fuLoad);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, UInt32 msg, IntPtr wParam, IntPtr lParam);
}}
"@
$handle = [IntPtr]::Zero
for ($i = 0; $i -lt 80; $i++) {{
  $process = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
  if ($process -and $process.MainWindowHandle -ne [IntPtr]::Zero) {{
    $handle = $process.MainWindowHandle
    break
  }}
  Start-Sleep -Milliseconds 100
}}
if ($handle -eq [IntPtr]::Zero) {{ exit 0 }}
if (![string]::IsNullOrWhiteSpace($iconPath) -and (Test-Path -LiteralPath $iconPath)) {{
  $small = [TuringWindowCorners]::LoadImage([IntPtr]::Zero, $iconPath, [TuringWindowCorners]::IMAGE_ICON, 16, 16, [TuringWindowCorners]::LR_LOADFROMFILE)
  $large = [TuringWindowCorners]::LoadImage([IntPtr]::Zero, $iconPath, [TuringWindowCorners]::IMAGE_ICON, 32, 32, [TuringWindowCorners]::LR_LOADFROMFILE -bor [TuringWindowCorners]::LR_DEFAULTSIZE)
  if ($small -ne [IntPtr]::Zero) {{ [TuringWindowCorners]::SendMessage($handle, [TuringWindowCorners]::WM_SETICON, [IntPtr]0, $small) | Out-Null }}
  if ($large -ne [IntPtr]::Zero) {{ [TuringWindowCorners]::SendMessage($handle, [TuringWindowCorners]::WM_SETICON, [IntPtr]1, $large) | Out-Null }}
}}
$DWMWA_WINDOW_CORNER_PREFERENCE = 33
$DWMWCP_ROUND = 2
[TuringWindowCorners]::DwmSetWindowAttribute($handle, $DWMWA_WINDOW_CORNER_PREFERENCE, [ref]$DWMWCP_ROUND, 4) | Out-Null
"#,
        icon_path = icon_path
    );
    let _ = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ])
        .status();
}

#[cfg(not(windows))]
fn apply_window_corner_preference(_window_pid: u32) {}

#[cfg(windows)]
fn apply_window_command(window_pid: u32, kind: EngineCommandKind) {
    let action = match kind {
        EngineCommandKind::WindowClose => "close",
        EngineCommandKind::WindowMinimize => "minimize",
        EngineCommandKind::WindowToggleMaximize => "toggle-maximize",
        _ => return,
    };
    let script = format!(
        r#"
$targetPid = {window_pid}
$action = '{action}'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TuringWindowControl {{
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, UInt32 Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr hWnd);
}}
"@
$process = Get-Process -Id $targetPid -ErrorAction Stop
$handle = $process.MainWindowHandle
if ($handle -eq [IntPtr]::Zero) {{ exit 1 }}
switch ($action) {{
  'close' {{ [TuringWindowControl]::PostMessage($handle, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }}
  'minimize' {{ [TuringWindowControl]::ShowWindow($handle, 6) | Out-Null }}
  'toggle-maximize' {{
    if ([TuringWindowControl]::IsZoomed($handle)) {{
      [TuringWindowControl]::ShowWindow($handle, 9) | Out-Null
    }} else {{
      [TuringWindowControl]::ShowWindow($handle, 3) | Out-Null
    }}
  }}
}}
"#
    );
    let _ = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ])
        .status();
}

#[cfg(target_os = "macos")]
fn apply_window_command(window_pid: u32, kind: EngineCommandKind) {
    let action = match kind {
        EngineCommandKind::WindowClose => "close",
        EngineCommandKind::WindowMinimize => "minimize",
        EngineCommandKind::WindowToggleMaximize => "toggle-maximize",
        _ => return,
    };
    let verb = match action {
        "close" => "click button 1 of window 1",
        "minimize" => "set value of attribute \"AXMinimized\" of window 1 to true",
        "toggle-maximize" => "perform action \"AXZoom\" of window 1",
        _ => return,
    };
    let script = format!(
        "tell application \"System Events\" to tell first process whose unix id is {window_pid} to {verb}"
    );
    let _ = Command::new("osascript").args(["-e", &script]).status();
}

#[cfg(not(any(windows, target_os = "macos")))]
fn apply_window_command(_window_pid: u32, _kind: EngineCommandKind) {}

fn parse_webdriver_port(value: &str) -> Option<u16> {
    let port = value.parse::<u16>().ok()?;
    (port > 0).then_some(port)
}

fn launch_servo(
    servo: &Path,
    mut url: String,
    webdriver_port: Option<u16>,
) -> Result<std::process::ExitStatus, String> {
    let (http_listener, http_endpoint, http_token) = bind_engine_http_listener()?;
    append_query_param(&mut url, "turing_engine_http", &http_endpoint);
    append_query_param(&mut url, "turing_engine_token", &http_token);
    let mut command = Command::new(servo);
    command.args(["--no-native-titlebar", "--window-size", "1440x900"]);
    let webdriver_port_string = webdriver_port.map(|port| port.to_string());
    if let Some(port) = webdriver_port_string.as_deref() {
        command.args(["--webdriver", port]);
    }
    let mut child: Child = command
        .arg(url)
        .env("TURING_SERVO_CONTENT_ONLY", "1")
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|error| format!("cannot launch Servo: {error}"))?;
    let window_pid = child.id();
    apply_window_corner_preference(window_pid);
    let output = child
        .stdout
        .take()
        .ok_or_else(|| "Servo stdout pipe was unavailable".to_owned())?;
    let bridge = Arc::new(Mutex::new(BridgeState::default()));
    let surface_processes = Arc::new(Mutex::new(BrowserSurfaceProcesses::default()));
    let http_bridge = start_engine_http_bridge(
        http_listener,
        Arc::clone(&bridge),
        window_pid,
        repository_root(),
        servo.to_path_buf(),
        Arc::clone(&surface_processes),
        http_token,
    );
    let observer = observe_engine_output(
        output,
        Arc::clone(&bridge),
        window_pid,
        repository_root(),
        servo.to_path_buf(),
        Arc::clone(&surface_processes),
    );
    let status = child
        .wait()
        .map_err(|error| format!("cannot wait for Servo: {error}"))?;
    if let Ok(mut processes) = surface_processes.lock() {
        for child in processes.children.values_mut() {
            stop_browser_surface(child);
        }
        processes.children.clear();
    }
    http_bridge.running.store(false, Ordering::Relaxed);
    if let Some(address) = http_endpoint
        .strip_prefix("http://")
        .and_then(|value| value.strip_suffix("/engine-command"))
    {
        let _ = TcpStream::connect(address);
    }
    let _ = http_bridge.handle.join();
    let _ = observer.join();
    if let Ok(state) = bridge.lock() {
        println!(
            "turing-nova: runtime_ready={} observed_commands={} recent_commands={}",
            state.runtime_ready,
            state.accepted_commands,
            state.recent_commands.len()
        );
    }
    Ok(status)
}

fn usage() {
    println!(
        "turing-nova\n\nUsage: cargo run -p turing-nova [-- --no-build] [--webdriver-port=PORT] [--shell-dir=PATH]\n\n\
         Builds the Nova JSX bundle in repo mode, then opens it in local Servo.\n\
         Packaged builds load the bundled shell directory beside the executable.\n\
         Set TURING_SERVO to override the Servo executable path.\n\
         --no-build  launch the existing dist bundle without npm.\n\
         --shell-dir=PATH  launch a specific shell bundle directory.\n\
         --webdriver-port=PORT  expose the shell Servo WebDriver endpoint for native proof tests."
    );
}

fn run() -> Result<(), String> {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.iter().any(|arg| arg == "--help" || arg == "-h") {
        usage();
        return Ok(());
    }
    let no_build = args.iter().any(|arg| arg == "--no-build");
    let explicit_shell_dir = shell_dir_arg(&args);
    let webdriver_port = args
        .iter()
        .find_map(|arg| arg.strip_prefix("--webdriver-port="))
        .map(|value| {
            parse_webdriver_port(value)
                .ok_or_else(|| format!("invalid --webdriver-port value: {value}"))
        })
        .transpose()?;
    if args.iter().any(|arg| {
        arg != "--no-build"
            && !arg.starts_with("--webdriver-port=")
            && !arg.starts_with("--shell-dir=")
    }) {
        return Err("unknown argument; use --help for usage".to_owned());
    }

    let root = repository_root();
    let repo_package = package_root(&root);
    let package = explicit_shell_dir
        .or_else(packaged_shell_root)
        .unwrap_or_else(|| repo_package.clone());
    let repo_mode = package == repo_package;
    let html = if repo_mode {
        package.join("dist/index.html")
    } else {
        package.join("index.html")
    };
    if !no_build && repo_mode {
        run_build(&root, &package)?;
    }
    if !html.is_file() {
        return Err(format!(
            "Nova bundle is missing at {}; run without --no-build in repo mode or rebuild the desktop package",
            html.display()
        ));
    }

    let servo = find_servo()?;
    let mut url = file_url(&html)?;
    url.push_str("?turing_engine_bridge=1");
    println!("turing-nova: launching {}", servo.display());
    println!("turing-nova: loading {url}");
    let status = launch_servo(&servo, url, webdriver_port)?;
    if status.success() {
        Ok(())
    } else {
        Err(format!("Servo exited with {status}"))
    }
}

fn main() {
    if let Err(error) = run() {
        eprintln!("turing-nova: {error}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::file_url;
    use super::{BridgeState, EngineCommandKind, EngineRecord};
    use std::path::Path;
    use std::sync::{Arc, Mutex};

    #[test]
    fn file_url_uses_a_local_file_scheme() {
        let url = file_url(Path::new("Cargo.toml")).expect("workspace file resolves");
        assert!(url.starts_with("file://"));
        assert!(url.ends_with("Cargo.toml"));
        assert!(!url.contains('\\'));
        assert!(!url.contains("%3F"));
    }

    #[test]
    fn webdriver_port_parser_accepts_only_real_ports() {
        assert_eq!(super::parse_webdriver_port("7000"), Some(7000));
        assert_eq!(super::parse_webdriver_port("1"), Some(1));
        assert_eq!(super::parse_webdriver_port("0"), None);
        assert_eq!(super::parse_webdriver_port("65536"), None);
        assert_eq!(super::parse_webdriver_port("abc"), None);
    }

    #[test]
    fn engine_record_accepts_known_types_without_exposing_payload() {
        let record = super::parse_engine_record(
            "prefix TURING_ENGINE_COMMAND\t1\tnavigation.navigate\t{\"url\":\"secret\"}",
        )
        .expect("known command is accepted");
        assert_eq!(record.version, 1);
        assert_eq!(record.kind, EngineCommandKind::NavigationNavigate);
        assert!(record.payload_bytes > 0);
        let reload =
            super::parse_engine_record("TURING_ENGINE_COMMAND\t1\tnavigation.reload\t{\"id\":2}")
                .expect("reload command is accepted");
        assert_eq!(reload.kind, EngineCommandKind::NavigationReload);
        let hard_reload = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tnavigation.hard-reload\t{\"id\":2}",
        )
        .expect("hard reload command is accepted");
        assert_eq!(hard_reload.kind, EngineCommandKind::NavigationHardReload);
        let copy_curl = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tnavigation.copy-curl\t{\"id\":2}",
        )
        .expect("copy as cURL command is accepted");
        assert_eq!(copy_curl.kind, EngineCommandKind::NavigationCopyCurl);
        let browser_load = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tbrowser.load.start\t{\"id\":2,\"origin\":\"example.com\"}",
        )
        .expect("browser load start command is accepted");
        assert_eq!(browser_load.kind, EngineCommandKind::BrowserLoadStart);
        let browser_load_batch = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tbrowser.load.batch-start\t{\"count\":240,\"loads\":[]}",
        )
        .expect("browser load batch-start command is accepted");
        assert_eq!(
            browser_load_batch.kind,
            EngineCommandKind::BrowserLoadBatchStart
        );
        let browser_finish = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tbrowser.load.finish\t{\"id\":2,\"duration_ms\":120}",
        )
        .expect("browser load finish command is accepted");
        assert_eq!(browser_finish.kind, EngineCommandKind::BrowserLoadFinish);
        let browser_fail = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tbrowser.load.fail\t{\"id\":2,\"error_code\":\"timeout\"}",
        )
        .expect("browser load fail command is accepted");
        assert_eq!(browser_fail.kind, EngineCommandKind::BrowserLoadFail);
        let browser_suspend = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tbrowser.load.suspend\t{\"id\":2}",
        )
        .expect("browser load suspend command is accepted");
        assert_eq!(browser_suspend.kind, EngineCommandKind::BrowserLoadSuspend);
        let browser_resume =
            super::parse_engine_record("TURING_ENGINE_COMMAND\t1\tbrowser.load.resume\t{\"id\":2}")
                .expect("browser load resume command is accepted");
        assert_eq!(browser_resume.kind, EngineCommandKind::BrowserLoadResume);
        let surface_attach = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":2,\"href\":\"https://example.com/\",\"origin\":\"example.com\",\"mode\":\"native-required\"}",
        )
        .expect("browser surface attach command is accepted");
        assert_eq!(surface_attach.kind, EngineCommandKind::BrowserSurfaceAttach);
        assert!(surface_attach.payload_bytes > 80);
        let surface_detach = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.detach\t{\"id\":2,\"reason\":\"tab-switch\"}",
        )
        .expect("browser surface detach command is accepted");
        assert_eq!(surface_detach.kind, EngineCommandKind::BrowserSurfaceDetach);
        let clear_site = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tsite.clear-data\t{\"domain\":\"example.com\"}",
        )
        .expect("clear site data command is accepted");
        assert_eq!(clear_site.kind, EngineCommandKind::SiteClearData);
        let resources_freeze_idle = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tresources.freeze-idle\t{\"owners\":8}",
        )
        .expect("resource freeze-idle command is accepted");
        assert_eq!(
            resources_freeze_idle.kind,
            EngineCommandKind::ResourcesFreezeIdle
        );
        let resources_freeze_toggle = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tresources.freeze.toggle\t{\"id\":\"work-mercury\"}",
        )
        .expect("resource freeze toggle command is accepted");
        assert_eq!(
            resources_freeze_toggle.kind,
            EngineCommandKind::ResourcesFreezeToggle
        );
        let resources_select = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tresources.owner.select\t{\"id\":\"work-mercury\"}",
        )
        .expect("resource owner selection command is accepted");
        assert_eq!(
            resources_select.kind,
            EngineCommandKind::ResourcesOwnerSelect
        );
        let private_tab =
            super::parse_engine_record("TURING_ENGINE_COMMAND\t1\ttabs.private.create\t{\"id\":5}")
                .expect("private tab command is accepted");
        assert_eq!(private_tab.kind, EngineCommandKind::TabsPrivateCreate);
        let duplicate_tab =
            super::parse_engine_record("TURING_ENGINE_COMMAND\t1\ttabs.duplicate\t{\"id\":5}")
                .expect("duplicate tab command is accepted");
        assert_eq!(duplicate_tab.kind, EngineCommandKind::TabsDuplicate);
        let reopen_tab = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\ttabs.reopen-closed\t{\"index\":0}",
        )
        .expect("reopen closed tab command is accepted");
        assert_eq!(reopen_tab.kind, EngineCommandKind::TabsReopenClosed);
        let bulk_tabs = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\ttabs.bulk-create\t{\"count\":240,\"tabs\":[]}",
        )
        .expect("bulk tab command is accepted");
        assert_eq!(bulk_tabs.kind, EngineCommandKind::TabsBulkCreate);
        let capture = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tcapture.save\t{\"mode\":\"visible\",\"width\":1440}",
        )
        .expect("capture command is accepted");
        assert_eq!(capture.kind, EngineCommandKind::CaptureSave);
        let data_reload = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tdata.reload\t{\"reason\":\"developer-settings\"}",
        )
        .expect("data reload command is accepted");
        assert_eq!(data_reload.kind, EngineCommandKind::DataReload);
        let devtools_evaluate = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tdevtools.console.evaluate\t{\"query_length\":15}",
        )
        .expect("DevTools evaluate command is accepted");
        assert_eq!(
            devtools_evaluate.kind,
            EngineCommandKind::DevtoolsConsoleEvaluate
        );
        let devtools_export = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tdevtools.diagnostic.export\t{\"safe_bundle\":true}",
        )
        .expect("DevTools diagnostic export command is accepted");
        assert_eq!(
            devtools_export.kind,
            EngineCommandKind::DevtoolsDiagnosticExport
        );
        let devtools_network = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tdevtools.network.select\t{\"id\":4}",
        )
        .expect("DevTools network selection command is accepted");
        assert_eq!(
            devtools_network.kind,
            EngineCommandKind::DevtoolsNetworkSelect
        );
        let devtools_tab = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tdevtools.tab.select\t{\"tab\":\"network\"}",
        )
        .expect("DevTools tab selection command is accepted");
        assert_eq!(devtools_tab.kind, EngineCommandKind::DevtoolsTabSelect);
        let devtools_record =
            super::parse_engine_record("TURING_ENGINE_COMMAND\t1\tdevtools.record\t{}")
                .expect("DevTools record command is accepted");
        assert_eq!(devtools_record.kind, EngineCommandKind::DevtoolsRecord);
        let devtools_replay =
            super::parse_engine_record("TURING_ENGINE_COMMAND\t1\tdevtools.replay\t{}")
                .expect("DevTools replay command is accepted");
        assert_eq!(devtools_replay.kind, EngineCommandKind::DevtoolsReplay);
        let devtools_resize = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tdevtools.resize\t{\"tall\":true}",
        )
        .expect("DevTools resize command is accepted");
        assert_eq!(devtools_resize.kind, EngineCommandKind::DevtoolsResize);
        let devtools_close =
            super::parse_engine_record("TURING_ENGINE_COMMAND\t1\tdevtools.close\t{}")
                .expect("DevTools close command is accepted");
        assert_eq!(devtools_close.kind, EngineCommandKind::DevtoolsClose);
        let focus = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tfocus.start\t{\"minutes\":25,\"left_seconds\":1500}",
        )
        .expect("focus command is accepted");
        assert_eq!(focus.kind, EngineCommandKind::FocusStart);
        let agent_permission = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.permission.set\t{\"capability\":\"fill\",\"level\":\"ask\"}",
        )
        .expect("agent permission command is accepted");
        assert_eq!(agent_permission.kind, EngineCommandKind::AgentPermissionSet);
        let agent_approval = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.approval.decide\t{\"id\":1,\"decision\":\"approved\"}",
        )
        .expect("agent approval command is accepted");
        assert_eq!(agent_approval.kind, EngineCommandKind::AgentApprovalDecide);
        let agent_schedule = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.schedule.run\t{\"id\":1,\"dry_run\":true}",
        )
        .expect("agent schedule command is accepted");
        assert_eq!(agent_schedule.kind, EngineCommandKind::AgentScheduleRun);
        let agent_schedule_create = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.schedule.create\t{\"id\":2,\"name\":\"Digest\"}",
        )
        .expect("agent schedule create command is accepted");
        assert_eq!(
            agent_schedule_create.kind,
            EngineCommandKind::AgentScheduleCreate
        );
        let agent_schedule_toggle = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.schedule.toggle\t{\"id\":2,\"enabled\":false}",
        )
        .expect("agent schedule toggle command is accepted");
        assert_eq!(
            agent_schedule_toggle.kind,
            EngineCommandKind::AgentScheduleToggle
        );
        let agent_watch = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.watch.remove\t{\"id\":1,\"url\":\"example.com\"}",
        )
        .expect("agent watch command is accepted");
        assert_eq!(agent_watch.kind, EngineCommandKind::AgentWatchRemove);
        let agent_connection = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.connection.toggle\t{\"id\":1,\"enabled\":true}",
        )
        .expect("agent connection command is accepted");
        assert_eq!(
            agent_connection.kind,
            EngineCommandKind::AgentConnectionToggle
        );
        let agent_mode_dry_run = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.mode.dry-run\t{\"task_length\":82,\"scope_count\":1}",
        )
        .expect("agent mode dry-run command is accepted");
        assert_eq!(agent_mode_dry_run.kind, EngineCommandKind::AgentModeDryRun);
        let agent_mode_run = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.mode.run\t{\"step_count\":4}",
        )
        .expect("agent mode run command is accepted");
        assert_eq!(agent_mode_run.kind, EngineCommandKind::AgentModeRun);
        let agent_mode_scope = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.mode.scope.toggle\t{\"origin\":\"mercury.com\"}",
        )
        .expect("agent mode scope command is accepted");
        assert_eq!(
            agent_mode_scope.kind,
            EngineCommandKind::AgentModeScopeToggle
        );
        let agent_mode_confirm = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.mode.confirm\t{\"confirm_step\":3,\"decision\":\"allowed\"}",
        )
        .expect("agent mode confirm command is accepted");
        assert_eq!(agent_mode_confirm.kind, EngineCommandKind::AgentModeConfirm);
        let agent_mode_deny = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.mode.deny\t{\"confirm_step\":3,\"decision\":\"denied\"}",
        )
        .expect("agent mode deny command is accepted");
        assert_eq!(agent_mode_deny.kind, EngineCommandKind::AgentModeDeny);
        let agent_mode_stop = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\tagent.mode.stop\t{\"reason\":\"stopped\"}",
        )
        .expect("agent mode stop command is accepted");
        assert_eq!(agent_mode_stop.kind, EngineCommandKind::AgentModeStop);
        let extension_toggle = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\textension.toggle\t{\"id\":\"reader\",\"enabled\":true}",
        )
        .expect("extension toggle command is accepted");
        assert_eq!(extension_toggle.kind, EngineCommandKind::ExtensionToggle);
        let extension_install = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\textension.install\t{\"id\":\"local\",\"source\":\"local\"}",
        )
        .expect("extension install command is accepted");
        assert_eq!(extension_install.kind, EngineCommandKind::ExtensionInstall);
        let extension_remove = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\textension.remove\t{\"id\":\"local\"}",
        )
        .expect("extension remove command is accepted");
        assert_eq!(extension_remove.kind, EngineCommandKind::ExtensionRemove);
        let extension_store = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\textension.store.open\t{\"query\":\"privacy\"}",
        )
        .expect("extension store command is accepted");
        assert_eq!(extension_store.kind, EngineCommandKind::ExtensionStoreOpen);
    }

    #[test]
    fn engine_record_rejects_unknown_or_wrong_version() {
        assert!(super::parse_engine_record("TURING_ENGINE_COMMAND\t2\ttabs.create\t{}").is_none());
        assert!(super::parse_engine_record("TURING_ENGINE_COMMAND\t1\tsecret.read\t{}").is_none());
    }

    #[test]
    fn host_records_startup_commands_even_before_runtime_ready() {
        let state = Arc::new(Mutex::new(BridgeState::default()));
        let surface_processes = Arc::new(Mutex::new(super::BrowserSurfaceProcesses::default()));
        super::handle_host_record_line(
            "TURING_ENGINE_COMMAND\t1\ttabs.activate\t{\"id\":2}",
            &state,
            0,
            Path::new("."),
            Path::new("missing-servo"),
            &surface_processes,
        );
        let state = state.lock().expect("bridge state remains available");
        assert!(!state.runtime_ready);
        assert_eq!(state.accepted_commands, 1);
        assert_eq!(state.last_command, Some(EngineCommandKind::TabsActivate));
        assert_eq!(state.recent_commands, vec![EngineCommandKind::TabsActivate]);
    }

    #[test]
    fn observation_records_never_reach_host_effects() {
        // Input records must classify as observation; anything that makes the
        // host act must classify as control. This is the boundary that keeps a
        // keystroke from sharing a trust level with "spawn a process".
        for kind in [
            EngineCommandKind::UiKeyboard,
            EngineCommandKind::UiControlClick,
            EngineCommandKind::UiControlPointerdown,
            EngineCommandKind::UiControlInput,
            EngineCommandKind::UiControlChange,
        ] {
            assert_eq!(
                kind.channel(),
                super::EngineCommandChannel::Observation,
                "{kind:?}"
            );
            assert!(
                !super::is_test_run_command(kind),
                "{kind:?} must not run tests"
            );
        }
        for kind in [
            EngineCommandKind::BrowserSurfaceAttach,
            EngineCommandKind::WindowClose,
            EngineCommandKind::TestsRun,
        ] {
            assert_eq!(
                kind.channel(),
                super::EngineCommandChannel::Control,
                "{kind:?}"
            );
        }
    }

    #[test]
    fn http_bridge_accepts_post_bodies_and_get_beacons() {
        let record = "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":2,\"href\":\"https://linear.app/nova/team\",\"actual_network\":true}";
        let token = "0123456789abcdef0123456789abcdef";
        let post = super::http_bridge_record_from_request(
            "POST /engine-command HTTP/1.1\r\nContent-Length: 120\r\nX-Turing-Engine-Token: 0123456789abcdef0123456789abcdef\r\n\r\n",
            record.as_bytes(),
            token,
        )
        .expect("POST body with the launch token is accepted");
        assert_eq!(post, record);

        // A request that only guessed the port must be refused: the bridge
        // spawns processes and reparents windows.
        assert!(
            super::http_bridge_record_from_request(
                "POST /engine-command HTTP/1.1\r\nContent-Length: 120\r\n\r\n",
                record.as_bytes(),
                token,
            )
            .is_none()
        );
        assert!(super::http_bridge_record_from_request(
            "POST /engine-command HTTP/1.1\r\nContent-Length: 120\r\nX-Turing-Engine-Token: wrong\r\n\r\n",
            record.as_bytes(),
            token,
        )
        .is_none());
        assert!(super::http_bridge_record_from_request(
            "POST /anything HTTP/1.1\r\nContent-Length: 120\r\nX-Turing-Engine-Token: 0123456789abcdef0123456789abcdef\r\n\r\n",
            record.as_bytes(),
            token,
        )
        .is_none());

        let encoded = record
            .replace('%', "%25")
            .replace('\t', "%09")
            .replace('{', "%7B")
            .replace('}', "%7D")
            .replace('"', "%22")
            .replace(':', "%3A")
            .replace('/', "%2F");
        // The boot beacon is an Image load and cannot set headers, so on that
        // path the token is accepted from the query string.
        let headers =
            format!("GET /engine-command?token={token}&record={encoded}&t=abc HTTP/1.1\r\n\r\n");
        let get = super::http_bridge_record_from_request(&headers, b"", token)
            .expect("GET image beacon record with the launch token is accepted");
        assert_eq!(get, record);

        let untokened = format!("GET /engine-command?record={encoded} HTTP/1.1\r\n\r\n");
        assert!(super::http_bridge_record_from_request(&untokened, b"", token).is_none());
    }

    #[test]
    fn windows_surface_attach_promotes_content_child_z_order() {
        let source = include_str!("main.rs");
        assert!(source.contains("WS_CLIPSIBLINGS"));
        assert!(source.contains("WS_CLIPCHILDREN"));
        assert!(source.contains("WS_SYSMENU"));
        assert!(source.contains("WS_MINIMIZEBOX"));
        assert!(source.contains("WS_MAXIMIZEBOX"));
        assert!(source.contains("WS_EX_APPWINDOW"));
        assert!(source.contains("Set-BorderlessChildStyle"));
        assert!(source.contains("ClientToScreen"));
        assert!(source.contains("CreateRectRgn"));
        assert!(source.contains("SetWindowRgn"));
        assert!(source.contains("$clientTopInset"));
        assert!(source.contains("$surfaceChromeInset"));
        assert!(source.contains("Max($clientTopInset, 24)"));
        assert!(source.contains("SetWindowPos($child"));
        assert!(source.contains("SWP_HIDEWINDOW"));
        assert!(source.contains("SWP_SHOWWINDOW"));
        assert!(source.contains("SWP_NOACTIVATE"));
        assert!(source.contains("SWP_FRAMECHANGED"));
        assert!(source.contains("Find-MainWindow([int]$targetProcessId)"));
        assert!(source.contains("nova_windows_icon_path"));
        assert!(source.contains("nova-logo.ico"));
        assert!(source.contains("WM_SETICON"));
        assert!(source.contains("LoadImage"));
        assert!(source.contains("Set-NovaWindowIcon"));
        let forbidden_pid_parameter = "Find-MainWindow([int]".to_owned() + "$pid)";
        assert!(!source.contains(&forbidden_pid_parameter));
    }

    #[test]
    fn browser_surface_requests_parse_only_safe_metadata() {
        let attach = super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":42,\"href\":\"https://example.com/docs\",\"origin\":\"example.com\",\"mode\":\"native-required\",\"actual_network\":true,\"lifecycle\":\"attached\",\"rect\":{\"x\":22,\"y\":88,\"width\":1200,\"height\":700,\"units\":\"css-px\",\"source\":\"view-bounds\"}}",
        )
        .expect("safe real surface attach is accepted");
        assert_eq!(attach.action, super::BrowserSurfaceAction::Attach);
        assert_eq!(attach.id, 42);
        assert_eq!(attach.href.as_deref(), Some("https://example.com/docs"));
        assert_eq!(attach.origin.as_deref(), Some("example.com"));
        assert_eq!(attach.mode.as_deref(), Some("native-required"));
        assert_eq!(attach.actual_network, Some(true));
        assert!(!attach.force_reload);
        assert_eq!(
            attach.rect,
            Some(super::BrowserSurfaceRect {
                x: 22,
                y: 88,
                width: 1200,
                height: 700
            })
        );

        let plan = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":42,\"href\":\"https://example.com/docs\",\"origin\":\"example.com\",\"mode\":\"native-required\",\"actual_network\":true,\"lifecycle\":\"attached\",\"rect\":{\"x\":22,\"y\":88,\"width\":1200,\"height\":700,\"units\":\"css-px\",\"source\":\"view-bounds\"}}",
        )
        .expect("safe attach creates a content surface launch plan");
        assert_eq!(plan.action, super::BrowserSurfaceAction::Attach);
        assert_eq!(plan.id, 42);
        assert_eq!(plan.href.as_deref(), Some("https://example.com/docs"));
        assert!(!plan.force_reload);
        assert_eq!(
            plan.rect,
            Some(super::BrowserSurfaceRect {
                x: 22,
                y: 88,
                width: 1200,
                height: 700
            })
        );
        assert_eq!(
            plan.servo_args,
            vec![
                "--no-native-titlebar".to_owned(),
                "--window-size".to_owned(),
                "1200x700".to_owned(),
                "https://example.com/docs".to_owned()
            ]
        );

        let detach = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.detach\t{\"id\":42,\"reason\":\"active-tab-change\"}",
        )
        .expect("surface detach by tab id is accepted");
        assert_eq!(detach.action, super::BrowserSurfaceAction::Detach);
        assert_eq!(detach.id, 42);
        assert!(detach.href.is_none());
        assert!(!detach.force_reload);
        assert!(detach.rect.is_none());
        assert!(detach.servo_args.is_empty());
    }

    #[test]
    fn browser_surface_requests_reject_fake_or_unsafe_attach_payloads() {
        assert!(super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":0,\"href\":\"https://example.com/\",\"actual_network\":true}"
        )
        .is_none());
        assert!(super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":1,\"href\":\"http://example.com/\",\"actual_network\":true}"
        )
        .is_none());
        assert!(super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":1,\"href\":\"https://example.com/\",\"actual_network\":false}"
        )
        .is_none());
        assert!(super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":1,\"href\":\"https://example.com/\",\"mode\":\"simulated\",\"actual_network\":true}"
        )
        .is_none());
        assert!(super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tnavigation.navigate\t{\"id\":1,\"href\":\"https://example.com/\",\"actual_network\":true}"
        )
        .is_none());
        assert!(super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":1,\"href\":\"https://example.com/\",\"actual_network\":true,\"rect\":{\"x\":0,\"y\":0,\"width\":0,\"height\":700}}"
        )
        .is_none());
        assert!(super::parse_browser_surface_request(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":1,\"href\":\"https://example.com/\",\"actual_network\":true,\"rect\":{\"x\":-1,\"y\":0,\"width\":800,\"height\":700}}"
        )
        .is_none());
    }

    #[test]
    fn browser_surface_registry_keeps_one_owned_surface_per_tab() {
        let attach_a = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":9,\"href\":\"https://example.com/a\",\"actual_network\":true,\"rect\":{\"x\":10,\"y\":70,\"width\":1000,\"height\":640}}",
        )
        .expect("attach creates plan");
        let attach_a_again = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":9,\"href\":\"https://example.com/a\",\"actual_network\":true,\"rect\":{\"x\":10,\"y\":70,\"width\":1000,\"height\":640}}",
        )
        .expect("repeat attach creates plan");
        let attach_a_forced = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":9,\"href\":\"https://example.com/a\",\"actual_network\":true,\"force_reload\":true,\"rect\":{\"x\":10,\"y\":70,\"width\":1000,\"height\":640}}",
        )
        .expect("forced attach creates plan");
        let attach_a_resized = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":9,\"href\":\"https://example.com/a\",\"actual_network\":true,\"rect\":{\"x\":10,\"y\":70,\"width\":1100,\"height\":640}}",
        )
        .expect("resized attach creates plan");
        let attach_b = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.attach\t{\"id\":9,\"href\":\"https://example.com/b\",\"actual_network\":true,\"rect\":{\"x\":10,\"y\":70,\"width\":1100,\"height\":640}}",
        )
        .expect("replacement attach creates plan");
        let detach = super::browser_surface_plan(
            "TURING_ENGINE_COMMAND\t1\tbrowser.surface.detach\t{\"id\":9,\"reason\":\"active-tab-change\"}",
        )
        .expect("detach creates plan");

        let mut registry = super::BrowserSurfaceRegistry::default();
        assert_eq!(
            registry.apply_plan(&attach_a),
            super::BrowserSurfaceDecision::Launch
        );
        assert_eq!(
            registry
                .attached
                .get(&9)
                .map(|attachment| attachment.href.as_str()),
            Some("https://example.com/a")
        );
        assert_eq!(
            registry.apply_plan(&attach_a_again),
            super::BrowserSurfaceDecision::Keep
        );
        assert_eq!(
            registry.apply_plan(&attach_a_forced),
            super::BrowserSurfaceDecision::Replace
        );
        assert_eq!(
            registry.apply_plan(&attach_a_resized),
            super::BrowserSurfaceDecision::Reposition
        );
        assert_eq!(
            registry
                .attached
                .get(&9)
                .map(|attachment| attachment.rect.width),
            Some(1100)
        );
        assert_eq!(
            registry.apply_plan(&attach_b),
            super::BrowserSurfaceDecision::Replace
        );
        assert_eq!(
            registry
                .attached
                .get(&9)
                .map(|attachment| attachment.href.as_str()),
            Some("https://example.com/b")
        );
        assert_eq!(
            registry.apply_plan(&detach),
            super::BrowserSurfaceDecision::Detach
        );
        assert!(!registry.attached.contains_key(&9));
        assert_eq!(
            registry.apply_plan(&detach),
            super::BrowserSurfaceDecision::Ignore
        );
    }

    #[test]
    fn macos_browser_surface_script_uses_only_processes_and_geometry() {
        let script = super::macos_browser_surface_script(
            111,
            222,
            super::BrowserSurfaceRect {
                x: 10,
                y: 70,
                width: 1000,
                height: 640,
            },
        );
        assert!(script.contains("set shellPid to 111"));
        assert!(script.contains("set childPid to 222"));
        assert!(script.contains("set xOffset to 10"));
        assert!(script.contains("set yOffset to 70"));
        assert!(script.contains("set targetWidth to 1000"));
        assert!(script.contains("set targetHeight to 640"));
        assert!(script.contains("set position of childWindow"));
        assert!(script.contains("set size of childWindow"));
        assert!(script.contains("perform action \"AXRaise\""));
        assert!(!script.contains("https://"));
    }

    #[test]
    fn engine_record_accepts_window_controls_without_payload_trust() {
        let record = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\twindow.toggle-maximize\t{\"platform\":\"windows\"}",
        )
        .expect("window commands are accepted");
        assert_eq!(record.kind, EngineCommandKind::WindowToggleMaximize);
    }

    #[test]
    fn engine_record_accepts_developer_test_run_commands_without_payload_trust() {
        let run_all = super::parse_engine_record("TURING_ENGINE_COMMAND\t1\ttests.run-all\t{}")
            .expect("run-all commands are accepted");
        assert_eq!(run_all.kind, EngineCommandKind::TestsRunAll);
        let run_category = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\ttests.run-category\t{\"category\":\"security\"}",
        )
        .expect("run-category commands are accepted");
        assert_eq!(run_category.kind, EngineCommandKind::TestsRunCategory);
        let run_test = super::parse_engine_record(
            "TURING_ENGINE_COMMAND\t1\ttests.run\t{\"id\":\"model-core\"}",
        )
        .expect("run-test commands are accepted");
        assert_eq!(run_test.kind, EngineCommandKind::TestsRun);
    }

    #[test]
    fn developer_test_runner_args_are_created_only_for_test_commands() {
        let args = super::test_runner_args(
            "TURING_ENGINE_COMMAND\t1\ttests.run-category\t{\"category\":\"security\"}",
        )
        .expect("test command produces runner args");
        assert_eq!(args[0], "apps/nova-shell/run-test-catalog.mjs");
        assert_eq!(args[1], "--update-source");
        assert!(
            args[2].starts_with("--engine-record=TURING_ENGINE_COMMAND\t1\ttests.run-category")
        );
        assert!(
            super::test_runner_args(
                "TURING_ENGINE_COMMAND\t1\tnavigation.navigate\t{\"url\":\"example.com\"}",
            )
            .is_none()
        );
        assert!(
            super::test_runner_args("TURING_ENGINE_COMMAND\t2\ttests.run\t{\"id\":\"model-core\"}")
                .is_none()
        );
    }

    #[test]
    fn bridge_state_keeps_only_bounded_typed_history() {
        let record = EngineRecord {
            version: 1,
            kind: EngineCommandKind::TabsCreate,
            payload_bytes: 2,
        };
        let mut state = BridgeState::default();
        for _ in 0..130 {
            state.observe(&record);
        }
        assert_eq!(state.accepted_commands, 130);
        assert_eq!(state.last_command, Some(EngineCommandKind::TabsCreate));
        assert_eq!(state.recent_commands.len(), 128);
    }

    #[test]
    fn runtime_record_requires_matching_sha256_provenance() {
        let hash = "C812F5545C8EF4B6FEB4E488CCA091E96787042493623B57CB7AAEE0366B50D5";
        let line = format!("prefix TURING_RUNTIME_READY\t1\t{hash}\t{hash}");
        let record = super::parse_runtime_record(&line).expect("matching runtime record");
        assert_eq!(record.version, 1);
        assert_eq!(record.source_sha256, hash);
        assert!(
            super::parse_runtime_record(&format!(
                "TURING_RUNTIME_READY\t1\t{hash}\t{}",
                "0".repeat(64)
            ))
            .is_none()
        );
    }

    #[test]
    fn packaged_shell_root_is_discovered_beside_executable() {
        let unique = format!(
            "turing-nova-packaged-shell-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("system time is valid")
                .as_nanos()
        );
        let root = std::env::temp_dir().join(unique);
        let shell = root.join("shell");
        std::fs::create_dir_all(&shell).expect("shell directory is created");
        std::fs::write(shell.join("index.html"), "<!doctype html>").expect("index is written");
        let exe = root.join(if cfg!(windows) {
            "turing-nova.exe"
        } else {
            "turing-nova"
        });
        std::fs::write(&exe, "").expect("fake exe is written");

        assert_eq!(
            super::packaged_shell_root_from_exe(&exe),
            Some(shell.clone())
        );

        std::fs::remove_dir_all(root).expect("temp package is cleaned up");
    }

    #[test]
    fn packaged_shell_root_requires_an_index_file() {
        let unique = format!(
            "turing-nova-missing-shell-index-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("system time is valid")
                .as_nanos()
        );
        let root = std::env::temp_dir().join(unique);
        std::fs::create_dir_all(root.join("shell")).expect("shell directory is created");
        let exe = root.join(if cfg!(windows) {
            "turing-nova.exe"
        } else {
            "turing-nova"
        });
        std::fs::write(&exe, "").expect("fake exe is written");

        assert_eq!(super::packaged_shell_root_from_exe(&exe), None);

        std::fs::remove_dir_all(root).expect("temp package is cleaned up");
    }

    #[test]
    fn shell_dir_arg_accepts_explicit_packaged_shell_directory() {
        let args = vec![
            "--no-build".to_owned(),
            "--shell-dir=C:/Nova/shell".to_owned(),
            "--webdriver-port=60000".to_owned(),
        ];
        assert_eq!(
            super::shell_dir_arg(&args),
            Some(std::path::PathBuf::from("C:/Nova/shell"))
        );
        assert_eq!(super::shell_dir_arg(&["--shell-dir=".to_owned()]), None);
    }
}
