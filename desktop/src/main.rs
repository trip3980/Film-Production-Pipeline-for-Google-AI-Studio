// SPDX-License-Identifier: Apache-2.0
// Prevents an extra console window on Windows release builds
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::env;
use std::fs;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

// Reference linked `storytold/craft-libs` crates explicitly so Cargo retains full host, docpath, MCP & interchange capabilities.
#[allow(unused_imports)]
use {
    craft_aaf as _,
    craft_ai_core as _,
    craft_atomic as _,
    craft_dialogs as _,
    craft_docpath as _,
    craft_flags as _,
    craft_mcp_server as _,
    craft_mesh as _,
    craft_platform as _,
    craft_quit as _,
    craft_settings as _,
    craft_timeline as _,
    craft_update as _,
    craft_web_api as _,
    craft_web_host as _,
};

const PORTABLE_DATA_FOLDER_NAME: &str = "flow-studio-data";
const SETTINGS_JSON_FILENAME: &str = "craft_settings_v2.json";
const SETTINGS_BAK_FILENAME: &str = "craft_settings_v2.json.bak";
const SETTINGS_TOML_FILENAME: &str = "config.toml";
const SESSION_GUARD_FILENAME: &str = "session_guard_v2.json";

#[derive(Debug, Clone)]
struct PortableVaultPaths {
    portable_mode: bool,
    vault_dir: PathBuf,
    webview_data_dir: PathBuf,
    settings_json_path: PathBuf,
    settings_bak_path: PathBuf,
    config_toml_path: PathBuf,
    session_guard_path: PathBuf,
}

struct HostRuntimeState {
    paths: PortableVaultPaths,
    io_lock: Mutex<()>,
    quit_ready_acked: AtomicBool,
    close_in_progress: AtomicBool,
    allow_window_close: AtomicBool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct MirrorTomlDocument {
    schema_version: u32,
    general_ui: serde_json::Value,
    flow_editorial: serde_json::Value,
    ai_flags: serde_json::Value,
    pdf_memory: serde_json::Value,
}

fn resolve_portable_vault_paths() -> PortableVaultPaths {
    let exe_dir = env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
        .unwrap_or_else(|| env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));

    let portable_marker = exe_dir.join("portable.flag");
    let sibling_vault = exe_dir.join(PORTABLE_DATA_FOLDER_NAME);
    let prefer_portable =
        portable_marker.exists() || sibling_vault.exists() || cfg!(target_os = "windows");

    if prefer_portable && fs::create_dir_all(sibling_vault.join("webview-profile")).is_ok() {
        return PortableVaultPaths {
            portable_mode: true,
            webview_data_dir: sibling_vault.join("webview-profile"),
            settings_json_path: sibling_vault.join(SETTINGS_JSON_FILENAME),
            settings_bak_path: sibling_vault.join(SETTINGS_BAK_FILENAME),
            config_toml_path: sibling_vault.join(SETTINGS_TOML_FILENAME),
            session_guard_path: sibling_vault.join(SESSION_GUARD_FILENAME),
            vault_dir: sibling_vault,
        };
    }

    let os_base = env::var_os("APPDATA")
        .map(PathBuf::from)
        .or_else(|| {
            env::var_os("HOME").map(|h| {
                if cfg!(target_os = "macos") {
                    PathBuf::from(h).join("Library/Application Support")
                } else {
                    PathBuf::from(h).join(".local/share")
                }
            })
        })
        .unwrap_or_else(env::temp_dir);

    let fallback_vault = os_base.join("GoogleFlowFilmStudio");
    let _ = fs::create_dir_all(fallback_vault.join("webview-profile"));

    PortableVaultPaths {
        portable_mode: false,
        webview_data_dir: fallback_vault.join("webview-profile"),
        settings_json_path: fallback_vault.join(SETTINGS_JSON_FILENAME),
        settings_bak_path: fallback_vault.join(SETTINGS_BAK_FILENAME),
        config_toml_path: fallback_vault.join(SETTINGS_TOML_FILENAME),
        session_guard_path: fallback_vault.join(SESSION_GUARD_FILENAME),
        vault_dir: fallback_vault,
    }
}

const MAX_TAURI_JSON_PAYLOAD_BYTES: usize = 32 * 1024 * 1024;

fn atomic_write_string(target_path: &Path, contents: &str) -> Result<(), String> {
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let tmp_path = target_path.with_extension("tmp_atomic");
    let write_res = (|| -> Result<(), String> {
        let mut file = fs::File::create(&tmp_path).map_err(|e| e.to_string())?;
        file.write_all(contents.as_bytes()).map_err(|e| e.to_string())?;
        file.sync_all().map_err(|e| e.to_string())?;
        fs::rename(&tmp_path, target_path).map_err(|e| e.to_string())
    })();
    if write_res.is_err() {
        let _ = fs::remove_file(&tmp_path);
    }
    write_res
}

fn stamp_native_clean_exit(state: &HostRuntimeState) {
    if let Ok(_guard) = state.io_lock.lock() {
        if let Ok(existing_raw) = fs::read_to_string(&state.paths.session_guard_path) {
            if let Ok(mut json_val) = serde_json::from_str::<serde_json::Value>(&existing_raw) {
                if let Some(obj) = json_val.as_object_mut() {
                    obj.insert(
                        "status".to_string(),
                        serde_json::Value::String("clean_exit".to_string()),
                    );
                    if let Ok(updated) = serde_json::to_string_pretty(&json_val) {
                        let _ = atomic_write_string(&state.paths.session_guard_path, &updated);
                    }
                }
            }
        }
    }
}

/// Dual-route `craft-mcp-server` `WhenAppClosed` stdio JSON-RPC bridge (`--mcp` flag).
/// Dispatches headless studio commands to `headlessStudioCrunch` when the GUI host is closed.
fn run_headless_mcp_stdio_loop(paths: &PortableVaultPaths) -> Result<(), String> {
    let stdin = io::stdin();
    let mut stdout = io::stdout();
    let autoload_path = paths.vault_dir.join("autoload_workspace.carbon.json");

    for line_res in stdin.lock().lines() {
        let line = line_res.map_err(|e| e.to_string())?;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let parsed: serde_json::Value = match serde_json::from_str(trimmed) {
            Ok(val) => val,
            Err(err) => {
                let err_reply = serde_json::json!({
                    "jsonrpc": "2.0",
                    "id": serde_json::Value::Null,
                    "error": { "code": -32700, "message": err.to_string() }
                });
                let _ = writeln!(stdout, "{}", err_reply);
                let _ = stdout.flush();
                continue;
            }
        };

        let req_id = parsed.get("id").cloned().unwrap_or(serde_json::Value::Null);
        let method = parsed
            .get("method")
            .and_then(|m| m.as_str())
            .unwrap_or("ping");

        let response = match method {
            "initialize" | "app.ping" => serde_json::json!({
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "server": "carbon-studio-craft-mcp",
                    "version": "2.3.0",
                    "whenAppClosed": "headless_crunch_cli",
                    "autoloadWorkspacePath": autoload_path.to_string_lossy()
                }
            }),
            "studio.crunch" => {
                let subcmd = parsed
                    .get("params")
                    .and_then(|p| p.get("subcommand"))
                    .and_then(|s| s.as_str())
                    .unwrap_or("inspect");
                const ALLOWED_SUBCOMMANDS: &[&str] = &[
                    "onboard",
                    "crunch",
                    "env-pass",
                    "export-scene-zip",
                    "ingest-approved-zip",
                    "inspect",
                    "conductor-packet",
                    "patch",
                    "auto-heal",
                    "audit",
                    "scaffold",
                    "turnover",
                ];
                if !ALLOWED_SUBCOMMANDS.contains(&subcmd) {
                    serde_json::json!({
                        "jsonrpc": "2.0",
                        "id": req_id,
                        "error": { "code": -32602, "message": format!("Disallowed studio.crunch subcommand: {subcmd}") }
                    })
                } else {
                    let npm_bin = if cfg!(target_os = "windows") {
                        "npm.cmd"
                    } else {
                        "npm"
                    };
                    let cli_out = Command::new(npm_bin)
                        .args(["run", "--silent", "studio:crunch", "--", subcmd])
                        .output();
                    match cli_out {
                        Ok(out) => serde_json::json!({
                            "jsonrpc": "2.0",
                            "id": req_id,
                            "result": {
                                "status": out.status.code().unwrap_or(-1),
                                "stdout": String::from_utf8_lossy(&out.stdout).to_string(),
                                "stderr": String::from_utf8_lossy(&out.stderr).to_string()
                            }
                        }),
                        Err(err) => serde_json::json!({
                            "jsonrpc": "2.0",
                            "id": req_id,
                            "error": { "code": -32001, "message": err.to_string() }
                        }),
                    }
                }
            }
            _ => serde_json::json!({
                "jsonrpc": "2.0",
                "id": req_id,
                "error": { "code": -32601, "message": format!("Unsupported MCP method: {method}") }
            }),
        };

        let _ = writeln!(stdout, "{}", response);
        let _ = stdout.flush();
    }
    Ok(())
}

#[tauri::command]
fn craft_read_settings_json(state: tauri::State<'_, HostRuntimeState>) -> Option<String> {
    let _guard = state.io_lock.lock().ok()?;
    fs::read_to_string(&state.paths.settings_json_path).ok()
}

#[tauri::command]
fn craft_read_settings_bak_json(state: tauri::State<'_, HostRuntimeState>) -> Option<String> {
    let _guard = state.io_lock.lock().ok()?;
    fs::read_to_string(&state.paths.settings_bak_path).ok()
}

#[tauri::command]
fn craft_write_settings_bak_json(
    state: tauri::State<'_, HostRuntimeState>,
    raw_json: String,
) -> Result<(), String> {
    if raw_json.len() > MAX_TAURI_JSON_PAYLOAD_BYTES {
        return Err("Settings backup JSON exceeds maximum allowed payload size.".to_string());
    }
    let _guard = state
        .io_lock
        .lock()
        .map_err(|_| "Settings lock poisoned".to_string())?;
    atomic_write_string(&state.paths.settings_bak_path, &raw_json)
}

#[tauri::command]
fn craft_write_settings_json(
    state: tauri::State<'_, HostRuntimeState>,
    raw_json: String,
) -> Result<(), String> {
    if raw_json.len() > MAX_TAURI_JSON_PAYLOAD_BYTES {
        return Err("Settings JSON exceeds maximum allowed payload size.".to_string());
    }
    let _guard = state
        .io_lock
        .lock()
        .map_err(|_| "Settings lock poisoned".to_string())?;
    atomic_write_string(&state.paths.settings_json_path, &raw_json)?;

    if let Ok(doc) = serde_json::from_str::<MirrorTomlDocument>(&raw_json) {
        if let Ok(toml_str) = toml::to_string_pretty(&doc) {
            let _ = atomic_write_string(&state.paths.config_toml_path, &toml_str);
        }
    }
    Ok(())
}

#[tauri::command]
fn craft_read_session_guard_json(state: tauri::State<'_, HostRuntimeState>) -> Option<String> {
    let _guard = state.io_lock.lock().ok()?;
    fs::read_to_string(&state.paths.session_guard_path).ok()
}

#[tauri::command]
fn craft_write_session_guard_json(
    state: tauri::State<'_, HostRuntimeState>,
    raw_json: String,
) -> Result<(), String> {
    if raw_json.len() > MAX_TAURI_JSON_PAYLOAD_BYTES {
        return Err("Session guard JSON exceeds maximum allowed payload size.".to_string());
    }
    let _guard = state
        .io_lock
        .lock()
        .map_err(|_| "Session guard lock poisoned".to_string())?;
    atomic_write_string(&state.paths.session_guard_path, &raw_json)
}

#[tauri::command]
fn craft_confirm_quit_ready(state: tauri::State<'_, HostRuntimeState>) {
    state.quit_ready_acked.store(true, Ordering::SeqCst);
}

fn build_craft_web_host_init_script(paths: &PortableVaultPaths) -> String {
    let config_hint = paths.config_toml_path.to_string_lossy().replace('\\', "/");
    let portable_bool = if paths.portable_mode { "true" } else { "false" };
    let local_env_key = env::var("GEMINI_API_KEY").unwrap_or_default();
    let escaped_key = serde_json::to_string(&local_env_key).unwrap_or_else(|_| "\"\"".to_string());
    let escaped_hint =
        serde_json::to_string(&config_hint).unwrap_or_else(|_| "\"config.toml\"".to_string());

    format!(
        r#"
        window.__FLOW_STUDIO_DESKTOP_ENV__ = Object.freeze({{
          PORTABLE_MODE: {portable_bool},
          GEMINI_API_KEY: {escaped_key}
        }});
        window.__CRAFT_WEB_HOST__ = {{
          portableMode: {portable_bool},
          configPath: {escaped_hint},
          readSettingsJson: () => window.__TAURI_INTERNALS__.invoke('craft_read_settings_json'),
          writeSettingsJson: (rawJson) => window.__TAURI_INTERNALS__.invoke('craft_write_settings_json', {{ rawJson }}),
          readSettingsBakJson: () => window.__TAURI_INTERNALS__.invoke('craft_read_settings_bak_json'),
          writeSettingsBakJson: (rawJson) => window.__TAURI_INTERNALS__.invoke('craft_write_settings_bak_json', {{ rawJson }}),
          readSessionGuardJson: () => window.__TAURI_INTERNALS__.invoke('craft_read_session_guard_json'),
          writeSessionGuardJson: (rawJson) => window.__TAURI_INTERNALS__.invoke('craft_write_session_guard_json', {{ rawJson }}),
          confirmQuitReady: () => window.__TAURI_INTERNALS__.invoke('craft_confirm_quit_ready')
        }};
        "#
    )
}

fn main() {
    let paths = resolve_portable_vault_paths();

    // Dual-route `craft-mcp-server` `WhenAppClosed` mode when invoked with `--mcp`
    if env::args().any(|arg| arg == "--mcp") {
        if let Err(err) = run_headless_mcp_stdio_loop(&paths) {
            eprintln!("craft-mcp-server error: {err}");
            std::process::exit(1);
        }
        return;
    }

    let init_script = build_craft_web_host_init_script(&paths);
    let webview_dir = paths.webview_data_dir.clone();

    let run_result = tauri::Builder::default()
        .manage(HostRuntimeState {
            paths,
            io_lock: Mutex::new(()),
            quit_ready_acked: AtomicBool::new(false),
            close_in_progress: AtomicBool::new(false),
            allow_window_close: AtomicBool::new(false),
        })
        .invoke_handler(tauri::generate_handler![
            craft_read_settings_json,
            craft_write_settings_json,
            craft_read_settings_bak_json,
            craft_write_settings_bak_json,
            craft_read_session_guard_json,
            craft_write_session_guard_json,
            craft_confirm_quit_ready,
        ])
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<HostRuntimeState>();
                if state.allow_window_close.load(Ordering::SeqCst) {
                    return;
                }

                api.prevent_close();
                if state.close_in_progress.swap(true, Ordering::SeqCst) {
                    return;
                }

                state.quit_ready_acked.store(false, Ordering::SeqCst);
                let app_handle = window.app_handle().clone();
                let label = window.label().to_string();

                let eval_ok = app_handle
                    .get_webview_window(&label)
                    .map(|wv| {
                        wv.eval(
                            "(function(){var api=window.flowStudio||window.flowcraft;var ack=function(){try{window.__CRAFT_WEB_HOST__&&window.__CRAFT_WEB_HOST__.confirmQuitReady&&window.__CRAFT_WEB_HOST__.confirmQuitReady();}catch(_){}};if(api&&api.request){Promise.resolve(api.request('quit.prepare')).catch(function(){}).finally(ack);}else{ack();}})();",
                        )
                        .is_ok()
                    })
                    .unwrap_or(false);

                if !eval_ok {
                    state.quit_ready_acked.store(true, Ordering::SeqCst);
                }

                std::thread::spawn(move || {
                    for _ in 0..30 {
                        if app_handle
                            .state::<HostRuntimeState>()
                            .quit_ready_acked
                            .load(Ordering::SeqCst)
                        {
                            break;
                        }
                        std::thread::sleep(Duration::from_millis(20));
                    }
                    let host_state = app_handle.state::<HostRuntimeState>();
                    stamp_native_clean_exit(&host_state);
                    host_state.allow_window_close.store(true, Ordering::SeqCst);
                    if let Some(wv) = app_handle.get_webview_window(&label) {
                        let _ = wv.close();
                    }
                });
            }
        })
        .setup(move |app| {
            let _ = fs::create_dir_all(&webview_dir);
            WebviewWindowBuilder::new(
                app.handle(),
                "main",
                WebviewUrl::App("index.html".into()),
            )
            .title("Carbon ArtCraft Feature-Film Studio v2.3.0")
            .inner_size(1480.0, 940.0)
            .min_inner_size(1024.0, 700.0)
            .resizable(true)
            .initialization_script(&init_script)
            .build()?;
            Ok(())
        })
        .run(tauri::generate_context!());

    if let Err(err) = run_result {
        eprintln!("error while running Carbon Feature-Film Studio desktop host: {err}");
        std::process::exit(1);
    }
}
