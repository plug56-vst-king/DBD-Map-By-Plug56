mod updates;
mod hens;
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use serde::Serialize;
use std::fs;
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use xcap::Window;
use tauri_plugin_opener::OpenerExt;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

#[cfg(windows)]
const STARTUP_ENTRY: &str = "DBD Map By Plug56";
#[cfg(windows)]
const STARTUP_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

#[cfg(windows)]
fn startup_entry_exists(run: &winreg::RegKey) -> std::io::Result<bool> {
    match run.get_value::<String, _>(STARTUP_ENTRY) {
        Ok(_) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e),
    }
}

#[cfg(windows)]
fn write_startup_entry(run: &winreg::RegKey, command: Option<&str>) -> std::io::Result<()> {
    match command {
        Some(command) => run.set_value(STARTUP_ENTRY, &command),
        None => match run.delete_value(STARTUP_ENTRY) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            result => result,
        },
    }
}

#[cfg(all(test, windows))]
mod startup_tests {
    use super::*;
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    #[test]
    fn startup_entry_can_be_enabled_and_disabled() {
        let root = RegKey::predef(HKEY_CURRENT_USER);
        let path = format!("Software\\DBDToolboxTest-{}", std::process::id());
        let (key, _) = root.create_subkey(&path).unwrap();
        assert!(!startup_entry_exists(&key).unwrap());
        write_startup_entry(&key, Some(r#""C:\Program Files\DBD Map By Plug56\DBD Map By Plug56.exe""#)).unwrap();
        assert!(startup_entry_exists(&key).unwrap());
        write_startup_entry(&key, None).unwrap();
        assert!(!startup_entry_exists(&key).unwrap());
        drop(key);
        root.delete_subkey(&path).unwrap();
    }
}

#[tauri::command]
fn get_windows_startup() -> Result<bool, String> {
    #[cfg(windows)]
    {
        use winreg::{enums::HKEY_CURRENT_USER, RegKey};
        let run = RegKey::predef(HKEY_CURRENT_USER).open_subkey(STARTUP_KEY).map_err(|e| e.to_string())?;
        startup_entry_exists(&run).map_err(|e| e.to_string())
    }
    #[cfg(not(windows))]
    { Ok(false) }
}

#[tauri::command]
fn set_windows_startup(enabled: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use winreg::{enums::{HKEY_CURRENT_USER, KEY_READ, KEY_WRITE}, RegKey};
        let run = RegKey::predef(HKEY_CURRENT_USER).open_subkey_with_flags(STARTUP_KEY, KEY_READ | KEY_WRITE).map_err(|e| e.to_string())?;
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let command = format!("\"{}\"", exe.display());
            write_startup_entry(&run, Some(&command)).map_err(|e| e.to_string())?;
        } else {
            write_startup_entry(&run, None).map_err(|e| e.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(windows))]
    { let _ = enabled; Err("Windows startup is only available on Windows".into()) }
}

#[derive(Serialize, Clone)]
struct GalleryImage {
    name: String,
    creator: String,
    family: String,
    path: String,
    version: String,
}

#[tauri::command]
fn minimize_to_tray(app: tauri::AppHandle) -> Result<(), String> {
    app.get_webview_window("main").ok_or("Main window unavailable")?.hide().map_err(|e| e.to_string())
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct OverlaySnapshot {
    image_url: Option<String>,
    map_name: Option<String>,
    visible: bool,
    revision: u64,
}

impl OverlaySnapshot {
    fn refresh_image(&mut self, expected_revision: u64, image_url: String) -> bool {
        if self.revision != expected_revision || self.map_name.is_none() || self.image_url.as_deref() == Some(&image_url) { return false; }
        self.image_url = Some(image_url);
        self.revision += 1;
        true
    }

    fn replace_map(&mut self, name: Option<String>, url: Option<String>) {
        self.visible = url.is_some();
        self.map_name = name;
        self.image_url = url;
        self.revision += 1;
    }
}

#[derive(Default)]
struct OverlayStore(std::sync::Mutex<OverlaySnapshot>);

#[tauri::command]
fn get_overlay_state(app: tauri::AppHandle) -> Result<OverlaySnapshot, String> {
    let store = app.state::<OverlayStore>();
    let snapshot = store.0.lock().map_err(|e| e.to_string())?.clone();
    Ok(snapshot)
}

#[tauri::command]
fn set_overlay_map(app: tauri::AppHandle, image_url: Option<String>, map_name: Option<String>) -> Result<OverlaySnapshot, String> {
    if image_url.is_some() != map_name.is_some() { return Err("Map name and image must be supplied together".into()); }
    if let Some(window) = app.get_webview_window("overlay") {
        if image_url.is_some() { window.show() } else { window.hide() }.map_err(|e| e.to_string())?;
    }
    let store = app.state::<OverlayStore>();
    let snapshot = {
        let mut state = store.0.lock().map_err(|e| e.to_string())?;
        state.replace_map(map_name, image_url);
        state.clone()
    };
    app.emit("overlay-state", &snapshot).map_err(|e| e.to_string())?;
    Ok(snapshot)
}

#[tauri::command]
fn refresh_overlay_image(app: tauri::AppHandle, expected_revision: u64, image_url: String) -> Result<OverlaySnapshot, String> {
    let store = app.state::<OverlayStore>();
    let (snapshot, changed) = {
        let mut state = store.0.lock().map_err(|e| e.to_string())?;
        let changed = state.refresh_image(expected_revision, image_url);
        (state.clone(), changed)
    };
    if changed { app.emit("overlay-state", &snapshot).map_err(|e| e.to_string())?; }
    Ok(snapshot)
}

#[tauri::command]
fn set_overlay_visible(app: tauri::AppHandle, visible: bool) -> Result<OverlaySnapshot, String> {
    if let Some(window) = app.get_webview_window("overlay") {
        if visible { window.show() } else { window.hide() }.map_err(|e| e.to_string())?;
    }
    let store = app.state::<OverlayStore>();
    let snapshot = {
        let mut state = store.0.lock().map_err(|e| e.to_string())?;
        state.visible = visible;
        state.revision += 1;
        state.clone()
    };
    app.emit("overlay-state", &snapshot).map_err(|e| e.to_string())?;
    Ok(snapshot)
}

#[cfg(test)]
mod overlay_tests {
    use super::*;

    #[test]
    fn artwork_refresh_preserves_visibility_and_rejects_stale_revisions() {
        let mut state = OverlaySnapshot::default();
        state.replace_map(Some("A".into()), Some("asset://old".into()));
        state.visible = false;
        let revision = state.revision;
        assert!(state.refresh_image(revision, "asset://new".into()));
        assert!(!state.visible);
        assert_eq!(state.image_url.as_deref(), Some("asset://new"));
        state.replace_map(None, None);
        assert!(!state.refresh_image(revision, "asset://stale".into()));
        assert!(state.image_url.is_none());
    }

    #[test]
    fn selecting_a_map_restores_visibility_and_clear_removes_its_name() {
        let mut state = OverlaySnapshot::default();
        state.replace_map(Some("A".into()), Some("asset://a".into()));
        let first_revision = state.revision;
        state.visible = false;
        state.replace_map(Some("A".into()), Some("asset://a".into()));
        assert!(state.visible);
        assert!(state.revision > first_revision);
        state.replace_map(None, None);
        assert!(state.image_url.is_none());
        assert!(state.map_name.is_none());
        assert!(!state.visible);
    }
}

const IMAGE_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];

fn images_dir(app: &tauri::AppHandle) -> tauri::Result<std::path::PathBuf> {
    let dir = app.path().app_data_dir()?.join("Maps");
    hens::recover_pack(&dir).map_err(std::io::Error::other)?;
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

// Tracks where the startup maps sync currently is so the frontend can show a
// blocking loading screen for it. Kept in managed state (not just events)
// because the sync thread is spawned during `.setup()`, before the frontend
// has necessarily attached its event listener - a state snapshot lets it
// catch up via a command instead of missing events emitted too early.
#[derive(Serialize, Clone)]
struct MapsSyncState {
    phase: String, // "checking" | "downloading" | "done" | "error"
    current: u64,
    total: u64,
    error: Option<String>,
}

struct MapsSyncStateStore(std::sync::Mutex<MapsSyncState>);

fn set_maps_sync_state(app: &tauri::AppHandle, state: MapsSyncState) {
    if let Some(store) = app.try_state::<MapsSyncStateStore>() {
        *store.0.lock().unwrap() = state.clone();
    }
    let _ = app.emit("maps-sync-state", state);
}

#[tauri::command]
fn get_maps_sync_status(app: tauri::AppHandle) -> MapsSyncState {
    app.state::<MapsSyncStateStore>().0.lock().unwrap().clone()
}

// Set only on the raw exe built with `--features portable` in CI (see
// .github/workflows/release.yml) - the installer builds don't set it. Lets
// the frontend show a "portable" badge and, later, skip update-checking for
// copies that didn't come from an installer.
#[tauri::command]
fn is_portable() -> bool {
    cfg!(feature = "portable")
}

static MAPS_FILES_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn sync_maps_from_hens(app: &tauri::AppHandle) {
    let _guard = MAPS_FILES_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    set_maps_sync_state(app, MapsSyncState { phase: "checking".into(), current: 0, total: 0, error: None });
    let result = app.path().app_data_dir().map_err(|e| e.to_string()).and_then(|data| {
        hens::sync_from_hens(&data.join("Maps"), |current, total| {
            set_maps_sync_state(app, MapsSyncState { phase: "downloading".into(), current, total, error: None });
        })
    });
    match result {
        Ok(changed) => {
            if changed { let _ = app.emit("maps-updated", ()); }
            set_maps_sync_state(app, MapsSyncState { phase: "done".into(), current: 0, total: 0, error: None });
        }
        Err(error) => {
            eprintln!("Hens map sync failed: {error}");
            set_maps_sync_state(app, MapsSyncState { phase: "error".into(), current: 0, total: 0, error: Some(error) });
        }
    }
}

fn is_image_file(path: &std::path::Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| IMAGE_EXTENSIONS.contains(&ext.to_lowercase().as_str()))
        .unwrap_or(false)
}

fn file_stem_string(path: &std::path::Path) -> String {
    path.file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("unknown")
        .to_string()
}

// Directory names (creator/family) are used as-is, unlike file_stem_string,
// so a folder like "M.T. Designs" doesn't get truncated at the first dot.
fn dir_name_string(path: &std::path::Path) -> String {
    path.file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("unknown")
        .to_string()
}

// Maps/<Creator>/<Family>/<MapName>.png - the family subfolder groups the
// map variants that share a realm (e.g. "Coldwind Farm"), since the in-game
// text shows both ("Coldwind Farm - Rotten Fields") but only the map name
// itself is meaningful as a display name.
fn image_version(path: &std::path::Path) -> String {
    path.metadata().and_then(|meta| meta.modified()).ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|time| time.as_nanos().to_string()).unwrap_or_default()
}

fn collect_family_images(
    dir: &std::path::Path,
    creator: &str,
    family: &str,
    images: &mut Vec<GalleryImage>,
) -> std::io::Result<()> {
    for entry in fs::read_dir(dir)?.filter_map(|entry| entry.ok()) {
        let path = entry.path();
        if path.is_file() && is_image_file(&path) {
            images.push(GalleryImage {
                name: file_stem_string(&path),
                creator: creator.to_string(),
                family: family.to_string(),
                path: path.to_string_lossy().to_string(),
                version: image_version(&path),
            });
        }
    }
    Ok(())
}

// Managed Maps/<Creator>/<Family or loose file>/... gallery layout.
fn collect_root_images(root: &std::path::Path, images: &mut Vec<GalleryImage>) -> std::io::Result<()> {
    for creator_entry in fs::read_dir(root)?.filter_map(|entry| entry.ok()) {
        let creator_path = creator_entry.path();
        if !creator_path.is_dir() {
            continue;
        }
        let creator = dir_name_string(&creator_path);

        for sub_entry in fs::read_dir(&creator_path)?.filter_map(|entry| entry.ok()) {
            let sub_path = sub_entry.path();
            if sub_path.is_dir() {
                let family = dir_name_string(&sub_path);
                collect_family_images(&sub_path, &creator, &family, images)?;
            } else if is_image_file(&sub_path) {
                // an image placed directly under the creator folder, with no family subfolder
                images.push(GalleryImage {
                    name: file_stem_string(&sub_path),
                    creator: creator.clone(),
                    family: String::new(),
                    path: sub_path.to_string_lossy().to_string(),
                    version: image_version(&sub_path),
                });
            }
        }
    }
    Ok(())
}

// Runs the directory walk on a blocking thread (see capture_screen_region's
// comment) since this is invoked alongside every scan, not just on-demand
// gallery refreshes.
#[tauri::command]
async fn list_gallery_images(app: tauri::AppHandle) -> Result<Vec<GalleryImage>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = MAPS_FILES_LOCK.lock().unwrap_or_else(|e| e.into_inner());
        let mut images: Vec<GalleryImage> = Vec::new();

        let root = images_dir(&app).map_err(|e| e.to_string())?;
        collect_root_images(&root, &mut images).map_err(|e| e.to_string())?;

        images.sort_by(|a, b| {
            a.creator
                .cmp(&b.creator)
                .then(a.family.cmp(&b.family))
                .then(a.name.cmp(&b.name))
        });

        Ok(images)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct CapturableWindow {
    title: String,
    app_name: String,
}

// Titles xcap would otherwise report for this app's own windows - excluded
// so the picker only ever lists other running programs.
const OWN_WINDOW_TITLES: [&str; 4] = ["DBD Map By Plug56", "DBD Toolbox", "Overlay", "OBS Overlay"];

#[tauri::command]
async fn list_capturable_windows() -> Result<Vec<CapturableWindow>, String> {
    tauri::async_runtime::spawn_blocking(collect_capturable_windows).await.map_err(|e| e.to_string())?
}

fn collect_capturable_windows() -> Result<Vec<CapturableWindow>, String> {
    let windows = Window::all().map_err(|e| e.to_string())?;

    let mut seen = std::collections::HashSet::new();
    let mut result: Vec<CapturableWindow> = windows
        .into_iter()
        .filter_map(|w| {
            let title = w.title().ok()?;
            if title.trim().is_empty() || OWN_WINDOW_TITLES.contains(&title.as_str()) {
                return None;
            }
            Some(CapturableWindow {
                title,
                app_name: w.app_name().unwrap_or_default(),
            })
        })
        .filter(|w| seen.insert(w.title.clone()))
        .collect();

    result.sort_by(|a, b| a.title.cmp(&b.title));

    Ok(result)
}

fn find_capture_window(title: &str) -> Result<Option<Window>, String> {
    if title.trim().is_empty() { return Err("Capture window title is empty".into()); }
    let needle = title.to_lowercase();
    Ok(Window::all().map_err(|e| e.to_string())?.into_iter().find(|window| {
        window.title().map(|name| !OWN_WINDOW_TITLES.contains(&name.as_str()) && name.to_lowercase().contains(&needle)).unwrap_or(false)
            && !window.is_minimized().unwrap_or(false)
    }))
}

// x, y, width, height are fractions (0.0-1.0) of the captured window, so the
// scan region stays correct regardless of the window's resolution/scaling.
#[derive(serde::Deserialize)]
struct RegionInput {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    grayscale: bool,
}

fn crop_bounds(region: &RegionInput, width: u32, height: u32) -> Result<(u32, u32, u32, u32), String> {
    if width == 0 || height == 0 || ![region.x, region.y, region.width, region.height].iter().all(|value| value.is_finite())
        || !(0.0..1.0).contains(&region.x) || !(0.0..1.0).contains(&region.y)
        || region.width <= 0.0 || region.height <= 0.0 {
        return Err("Scan region is empty or outside the captured image".into());
    }
    let x = ((region.x * width as f64) as u32).min(width - 1);
    let y = ((region.y * height as f64) as u32).min(height - 1);
    let w = ((region.width.min(1.0) * width as f64) as u32).max(1).min(width - x);
    let h = ((region.height.min(1.0) * height as f64) as u32).max(1).min(height - y);
    Ok((x, y, w, h))
}

#[cfg(test)]
mod capture_tests {
    use super::*;

    #[test]
    fn ocr_crop_upscales_small_regions_and_keeps_only_bright_text() {
        let mut image = image::RgbaImage::from_pixel(100, 40, image::Rgba([20, 20, 20, 255]));
        for x in 10..30 {
            for y in 10..20 {
                image.put_pixel(x, y, image::Rgba([240, 240, 240, 255]));
            }
        }
        let gray = prepare_ocr_crop(image, 120);
        assert_eq!((gray.width(), gray.height()), (300, 120));
        assert_eq!(gray.get_pixel(45, 45)[0], 255);
        assert_eq!(gray.get_pixel(3, 3)[0], 0);
    }

    #[test]
    fn window_preview_is_bounded_without_changing_coordinate_dimensions() {
        let preview = encode_window_preview(image::RgbaImage::new(3200,1800)).unwrap();
        assert_eq!((preview.width,preview.height),(3200,1800));
        let bytes = BASE64.decode(preview.image_url.strip_prefix("data:image/png;base64,").unwrap()).unwrap();
        let image = image::load_from_memory(&bytes).unwrap();
        assert_eq!((image.width(),image.height()),(1600,900));
        assert!(encode_window_preview(image::RgbaImage::new(0,0)).is_err());
    }

    #[test]
    fn crop_bounds_reject_empty_or_invalid_regions_and_clip_at_image_edges() {
        let mut region = RegionInput { x: 0.9, y: 0.9, width: 0.5, height: 0.5, grayscale: false };
        assert_eq!(crop_bounds(&region, 100, 100).unwrap(), (90, 90, 10, 10));
        assert!(crop_bounds(&region, 0, 100).is_err());
        region.x = 1.0;
        assert!(crop_bounds(&region, 100, 100).is_err());
        region.x = f64::NAN;
        assert!(crop_bounds(&region, 100, 100).is_err());
        region.x = 0.0;
        region.width = 0.0;
        assert!(crop_bounds(&region, 100, 100).is_err());
    }
}

#[derive(Serialize)]
struct CapturedRegions {
    available: bool,
    images: Vec<String>,
}

// Captures the target window once and crops out every requested region from
// that single capture, so scanning N regions costs one window enumeration +
// screenshot instead of N.
//
// A plain (non-async) #[tauri::command] still runs its body inline on
// Tauri's async runtime when invoked - it is NOT automatically dispatched to
// a blocking thread pool. Since window enumeration, screen capture, and the
// per-region crop/threshold/encode work here are all synchronous and CPU/IO
// bound, running them inline would stall that runtime (and, with it, the
// rest of the app) for the duration of the scan. Wrapping the work in
// `spawn_blocking` moves it onto a dedicated blocking thread so the UI stays
// responsive while a scan is in progress.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowPreview { image_url: String, width: u32, height: u32 }

fn encode_window_preview(capture: image::RgbaImage) -> Result<WindowPreview, String> {
    let (width, height) = capture.dimensions();
    if width == 0 || height == 0 { return Err("The game returned an empty image. Load a screenshot instead.".into()); }
    let preview = image::DynamicImage::ImageRgba8(capture).thumbnail(1600, 1000);
    let mut bytes = Vec::new();
    preview.write_to(&mut std::io::Cursor::new(&mut bytes), image::ImageFormat::Png).map_err(|e| e.to_string())?;
    Ok(WindowPreview { image_url: format!("data:image/png;base64,{}", BASE64.encode(bytes)), width, height })
}

#[tauri::command]
async fn capture_window_preview(window_title: String) -> Result<WindowPreview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let window = find_capture_window(&window_title)?.ok_or("Open or restore the game window, or load a screenshot instead.")?;
        let capture = window.capture_image().map_err(|e| format!("Could not capture the game: {e}"))?;
        encode_window_preview(capture)
    }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
async fn check_app_update() -> Result<updates::AppUpdate, String> {
    tauri::async_runtime::spawn_blocking(updates::check).await.map_err(|e|e.to_string())?
}

#[tauri::command]
fn open_app_release(app: tauri::AppHandle) -> Result<(), String> {
    app.opener().open_url(updates::RELEASE_PAGE, None::<&str>).map_err(|e|e.to_string())
}

// The map name is the brightest content in the crop, so Otsu separates it from
// grass, props and the dark name bar without a fixed cutoff. Upscaling first
// gives Tesseract larger letter shapes and smooths single-pixel scenery
// speckle that would otherwise survive the black/white threshold.
fn otsu_threshold(gray: &image::GrayImage) -> u8 {
    let mut histogram = [0u64; 256];
    for pixel in gray.pixels() {
        histogram[pixel[0] as usize] += 1;
    }
    let total: u64 = gray.width() as u64 * gray.height() as u64;
    if total == 0 { return 0; }
    let sum: u64 = histogram.iter().enumerate().map(|(level, count)| level as u64 * count).sum();
    let (mut background_weight, mut background_sum, mut best_threshold, mut best_variance) = (0u64, 0u64, 0u8, 0f64);
    for level in 0..256 {
        background_weight += histogram[level];
        if background_weight == 0 { continue; }
        let foreground_weight = total - background_weight;
        if foreground_weight == 0 { break; }
        background_sum += level as u64 * histogram[level];
        let background_mean = background_sum as f64 / background_weight as f64;
        let foreground_mean = (sum - background_sum) as f64 / foreground_weight as f64;
        let variance = background_weight as f64 * foreground_weight as f64
            * (background_mean - foreground_mean) * (background_mean - foreground_mean);
        if variance > best_variance {
            best_variance = variance;
            best_threshold = level as u8;
        }
    }
    best_threshold
}

fn prepare_ocr_crop(cropped: image::RgbaImage, brightness_threshold: u8) -> image::GrayImage {
    let scale = if cropped.width() < 700 { 3 } else if cropped.width() < 1400 { 2 } else { 1 };
    let scaled = if scale > 1 {
        image::imageops::resize(&cropped, cropped.width() * scale, cropped.height() * scale, image::imageops::FilterType::CatmullRom)
    } else {
        cropped
    };
    let mut gray = image::DynamicImage::ImageRgba8(scaled).to_luma8();
    let cutoff = brightness_threshold.max(otsu_threshold(&gray));
    for pixel in gray.pixels_mut() {
        pixel[0] = if pixel[0] >= cutoff { 255 } else { 0 };
    }
    gray
}

#[tauri::command]
async fn capture_screen_region(
    regions: Vec<RegionInput>,
    window_title: String,
    brightness_threshold: u8,
) -> Result<CapturedRegions, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if regions.is_empty() { return Err("No scan regions were supplied".into()); }
        let Some(window) = find_capture_window(&window_title)? else {
            return Ok(CapturedRegions { available: false, images: Vec::new() });
        };

        let mut image = window
            .capture_image()
            .map_err(|e| format!("failed to capture \"{}\": {}", window_title, e))?;

        let win_width = image.width();
        let win_height = image.height();

        let mut results = Vec::with_capacity(regions.len());
        for region in &regions {
            let (px, py, pw, ph) = crop_bounds(region, win_width, win_height)?;

            let cropped = image::imageops::crop(&mut image, px, py, pw, ph).to_image();

            let mut buf: Vec<u8> = Vec::new();
            if region.grayscale {
                // Map names render as solid light text over a translucent bar, but
                // the game background behind/around it is busy and confuses the OCR
                // engine into "reading" nonsense. Upscaling, grayscale and an Otsu
                // threshold isolate the bright text and drop most of that noise.
                let gray = prepare_ocr_crop(cropped, brightness_threshold);
                image::DynamicImage::ImageLuma8(gray)
                    .write_to(&mut std::io::Cursor::new(&mut buf), image::ImageFormat::Png)
                    .map_err(|e| e.to_string())?;
            } else {
                image::DynamicImage::ImageRgba8(cropped)
                    .write_to(&mut std::io::Cursor::new(&mut buf), image::ImageFormat::Png)
                    .map_err(|e| e.to_string())?;
            }

            results.push(format!("data:image/png;base64,{}", BASE64.encode(&buf)));
        }

        Ok(CapturedRegions { available: true, images: results })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Default)]
struct ShortcutConfig(std::sync::Mutex<Option<(String, String)>>);

fn register_shortcuts(app: &tauri::AppHandle, scan: &str, close: &str) -> Result<(), String> {
    let shortcuts = app.global_shortcut();
    shortcuts.on_shortcut(scan, |app, _, event| {
        if event.state() == ShortcutState::Pressed { let _ = app.emit("trigger-scan", ()); }
    }).map_err(|e| e.to_string())?;
    if let Err(error) = shortcuts.on_shortcut(close, |app, _, event| {
        if event.state() == ShortcutState::Pressed { let _ = app.emit("close-map-and-detect", ()); }
    }) {
        let _ = shortcuts.unregister(scan);
        return Err(error.to_string());
    }
    Ok(())
}

#[tauri::command]
fn set_shortcuts(app: tauri::AppHandle, scan: String, close: String) -> Result<(), String> {
    let scan_key: Shortcut = scan.parse().map_err(|e| format!("Invalid scan shortcut: {e}"))?;
    let close_key: Shortcut = close.parse().map_err(|e| format!("Invalid close shortcut: {e}"))?;
    if scan_key.id() == close_key.id() { return Err("Choose two different shortcuts.".into()); }
    let state = app.state::<ShortcutConfig>();
    let mut previous = state.0.lock().map_err(|e| e.to_string())?;
    app.global_shortcut().unregister_all().map_err(|e| e.to_string())?;
    if let Err(error) = register_shortcuts(&app, &scan, &close) {
        if let Some((old_scan, old_close)) = &*previous {
            if let Err(restore_error) = register_shortcuts(&app, old_scan, old_close) {
                *previous = None;
                return Err(format!("{error}. Previous shortcuts could not be restored: {restore_error}"));
            }
        }
        return Err(error);
    }
    *previous = Some((scan, close));
    Ok(())
}

#[tauri::command]
async fn open_obs_popout(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("overlay-popout") {
        return window.set_focus().map_err(|e| e.to_string());
    }

    WebviewWindowBuilder::new(
        &app,
        "overlay-popout",
        WebviewUrl::App("index.html#/overlay-popout".into()),
    )
    .title("OBS Overlay")
    .resizable(true)
    .inner_size(1280.0, 720.0)
    .build()
    .map_err(|e| e.to_string())?;

    Ok(())
}

fn create_overlay(app: &tauri::AppHandle) -> tauri::Result<()> {
    let monitor = app
        .primary_monitor()?
        .expect("no primary monitor found");

    let size = monitor.size();
    let position = monitor.position();

    let overlay = WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("index.html#/overlay".into()))
        .title("Overlay")
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .focused(false)
        .focusable(false)
        .visible(false)
        .build()?;

    overlay.set_position(tauri::PhysicalPosition::new(position.x, position.y))?;
    overlay.set_size(tauri::PhysicalSize::new(size.width, size.height))?;
    overlay.set_ignore_cursor_events(true)?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_main(app)))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(ShortcutConfig::default())
        .manage(OverlayStore::default())
        .manage(MapsSyncStateStore(std::sync::Mutex::new(MapsSyncState {
            phase: "checking".to_string(),
            current: 0,
            total: 0,
            error: None,
        })))
        .invoke_handler(tauri::generate_handler![
            list_gallery_images,
            list_capturable_windows,
            capture_screen_region,
            capture_window_preview,
            check_app_update,
            open_app_release,
            get_overlay_state,
            set_overlay_map,
            refresh_overlay_image,
            set_overlay_visible,
            open_obs_popout,
            get_maps_sync_status,
            set_shortcuts,
            get_windows_startup,
            set_windows_startup,
            is_portable,
            minimize_to_tray
        ])
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Open DBD Map By Plug56", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Exit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::new().tooltip("DBD Map By Plug56").menu(&menu).show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() { tray = tray.icon(icon.clone()); }
            tray.build(app)?;
            images_dir(app.handle())?;
            create_overlay(app.handle())?;
            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                sync_maps_from_hens(&app_handle);
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
                if let WindowEvent::Resized(_) = event {
                    if window.is_minimized().unwrap_or(false) {
                        let _ = window.hide();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
