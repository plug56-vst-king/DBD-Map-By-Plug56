use scraper::{Html, Selector};
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, fs, io::Read, path::{Path, PathBuf}};

pub const INDEX_URL: &str = "https://hens333.com/callouts/";
const MANIFEST: &str = ".hens-manifest.json";

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct MapEntry {
    pub name: String,
    pub family: String,
    pub url: String,
    pub old: bool,
}

impl MapEntry {
    fn relative_path(&self) -> PathBuf {
        PathBuf::from("Hens333").join(&self.family).join(format!("{}.webp", self.name))
    }
}

fn safe_name(name: &str) -> bool {
    !name.trim().is_empty() && name.len() < 180 && !name.ends_with(['.', ' '])
        && !name.chars().any(|c| c.is_control() || "/\\:*?\"<>|".contains(c))
        && name != "." && name != ".."
}

pub fn parse_index(source: &str) -> Result<Vec<MapEntry>, String> {
    let document = Html::parse_document(source);
    let realms = Selector::parse("section[data-realm]").unwrap();
    let heading = Selector::parse("h2").unwrap();
    let cards = Selector::parse("[data-map]").unwrap();
    let label = Selector::parse(".map-name").unwrap();
    let image = Selector::parse("img[data-style='classic']").unwrap();
    let mut maps = Vec::new();
    let mut seen = HashSet::new();
    for realm in document.select(&realms) {
        let family = realm.select(&heading).next().ok_or("Hens realm heading missing")?
            .children().filter_map(|node| node.value().as_text().map(|text| text.text.to_string()))
            .collect::<String>().trim().to_string();
        if !safe_name(&family) { return Err("Hens realm name is invalid".into()); }
        for card in realm.select(&cards) {
            let name = card.select(&label).next().ok_or("Hens map name missing")?
                .text().collect::<String>().trim().to_string();
            let src = card.select(&image).next().and_then(|img| img.value().attr("src"))
                .ok_or("Hens Classic image missing")?;
            let path = src.strip_prefix("https://hens333.com").unwrap_or(src);
            if !safe_name(&name) || !path.starts_with("/_astro/") || !path.ends_with(".webp")
                || path.contains("..") || !path.bytes().all(|b| b.is_ascii_alphanumeric() || b"/_.-".contains(&b)) {
                return Err(format!("Hens image or map name is invalid: {name}"));
            }
            if !seen.insert((family.to_lowercase(), name.to_lowercase())) {
                return Err(format!("Duplicate Hens map: {name}"));
            }
            maps.push(MapEntry { name, family: family.clone(), url: format!("https://hens333.com{path}"), old: card.value().attr("data-variation").is_some() });
        }
    }
    // A changed layout/error page must not silently replace the pack with a partial list.
    if maps.len() < 40 || maps.len() > 1000 { return Err("Hens map index is incomplete or has changed format".into()); }
    maps.sort_by(|a,b| (&a.family, &a.name).cmp(&(&b.family, &b.name)));
    Ok(maps)
}

pub fn recover_pack(root: &Path) -> Result<(), String> {
    let backup = root.with_file_name("Maps.hens-backup");
    if !root.exists() && backup.exists() {
        fs::rename(backup, root).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn cached_file_exists(path: &Path) -> bool { path.metadata().is_ok_and(|m| m.is_file() && m.len() > 0) }

fn validate_image(bytes: &[u8]) -> Result<(), String> {
    if bytes.len() > 8 * 1024 * 1024 { return Err("Hens image is too large".into()); }
    let reader = image::ImageReader::new(std::io::Cursor::new(bytes)).with_guessed_format().map_err(|e| e.to_string())?;
    let (w,h) = reader.into_dimensions().map_err(|e| e.to_string())?;
    if w == 0 || h == 0 || u64::from(w) * u64::from(h) > 32_000_000 { return Err("Hens image dimensions are invalid".into()); }
    image::load_from_memory(bytes).map_err(|e| e.to_string())?;
    Ok(())
}

pub fn sync_pack(
    root: &Path,
    entries: &[MapEntry],
    mut fetch: impl FnMut(&str) -> Result<Vec<u8>, String>,
    mut progress: impl FnMut(u64, u64),
) -> Result<bool, String> {
    recover_pack(root)?;
    let previous: Vec<MapEntry> = fs::read(root.join(MANIFEST)).ok()
        .and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    if previous == entries && entries.iter().all(|e| cached_file_exists(&root.join(e.relative_path()))) { return Ok(false); }
    let staging = root.with_file_name("Maps.hens-staging");
    let backup = root.with_file_name("Maps.hens-backup");
    if staging.exists() { fs::remove_dir_all(&staging).map_err(|e| e.to_string())?; }
    fs::create_dir_all(&staging).map_err(|e| e.to_string())?;
    let stage_result = (|| -> Result<(), String> {
        for (index, entry) in entries.iter().enumerate() {
            let dest = staging.join(entry.relative_path());
            fs::create_dir_all(dest.parent().unwrap()).map_err(|e| e.to_string())?;
            let source = root.join(entry.relative_path());
            if previous.contains(entry) && cached_file_exists(&source) {
                fs::copy(source, &dest).map_err(|e| e.to_string())?;
            } else {
                let bytes = fetch(&entry.url)?;
                validate_image(&bytes).map_err(|e| format!("Invalid Hens image {}: {e}", entry.name))?;
                fs::write(dest, bytes).map_err(|e| e.to_string())?;
            }
            progress(index as u64 + 1, entries.len() as u64);
        }
        fs::write(staging.join(MANIFEST), serde_json::to_vec(entries).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        Ok(())
    })();
    if let Err(error) = stage_result { let _ = fs::remove_dir_all(&staging); return Err(error); }
    if backup.exists() { fs::remove_dir_all(&backup).map_err(|e| e.to_string())?; }
    let had_previous = root.exists();
    if had_previous { fs::rename(root, &backup).map_err(|e| e.to_string())?; }
    if let Err(error) = fs::rename(&staging, root) {
        if had_previous {
            fs::rename(&backup, root).map_err(|rollback| format!("Map swap failed: {error}; restore failed: {rollback}"))?;
        }
        return Err(error.to_string());
    }
    let _ = fs::remove_dir_all(&backup);
    Ok(true)
}

pub fn sync_from_hens(root: &Path, progress: impl FnMut(u64,u64)) -> Result<bool, String> {
    recover_pack(root)?;
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(std::time::Duration::from_secs(20)))
        .user_agent("DBD-Map-By-Plug56").build().into();
    let html = agent.get(INDEX_URL).call().map_err(|e| e.to_string())?
        .body_mut().read_to_string().map_err(|e| e.to_string())?;
    let entries = parse_index(&html)?;
    sync_pack(root, &entries, |url| {
        let mut response = agent.get(url).call().map_err(|e| e.to_string())?;
        let mut bytes = Vec::new();
        response.body_mut().as_reader().take(8 * 1024 * 1024 + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
        Ok(bytes)
    }, progress)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(0);
    fn sandbox() -> PathBuf {
        let path = std::env::temp_dir().join(format!("plug56-hens-{}-{}", std::process::id(), NEXT.fetch_add(1, Ordering::Relaxed)));
        fs::create_dir_all(&path).unwrap(); path
    }
    fn image() -> Vec<u8> { include_bytes!("../tests/fixtures/hartshorne-mall.webp").to_vec() }
    fn entries() -> Vec<MapEntry> { vec![MapEntry { name: "Hartshorne Mall".into(), family: "The Subdivisions".into(), url: "https://hens333.com/_astro/mall.hash.webp".into(), old: false }] }
    #[test]
    fn parses_live_fixture_including_new_maps_and_old_variations() {
        let maps = parse_index(include_str!("../tests/fixtures/hens-callouts.html")).unwrap();
        assert_eq!(maps.len(), 58);
        assert_eq!(maps.iter().filter(|m| m.old).count(), 13);
        assert!(maps.iter().any(|m| m.name == "Midwich Elementary School"));
        assert!(maps.iter().any(|m| m.name == "Hartshorne Mall" && m.family == "The Subdivisions"));
        assert!(maps.iter().all(|m| m.url.starts_with("https://hens333.com/_astro/")));
    }
    #[test]
    fn rejects_partial_index_untrusted_image_hosts_and_unsafe_paths() {
        assert!(parse_index("<html>unavailable</html>").is_err());
        let fixture = include_str!("../tests/fixtures/hens-callouts.html");
        assert!(parse_index(&fixture.replace("/_astro/azarovs-resting-place.CEf4Ha8P_1FrEMq.webp", "https://other.test/a.webp")).is_err());
        assert!(parse_index(&fixture.replace("Hartshorne Mall</span>", "../Mall</span>")).is_err());
    }
    #[test]
    fn fresh_pack_then_cached_pack_then_new_url_only_downloads_changed_image() {
        let dir = sandbox(); let root = dir.join("Maps"); let mut maps = entries();
        let mut calls = 0;
        assert!(sync_pack(&root, &maps, |_| { calls += 1; Ok(image()) }, |_,_| {}).unwrap());
        assert_eq!(calls, 1);
        assert!(!sync_pack(&root, &maps, |_| panic!("unchanged pack should not download"), |_,_| {}).unwrap());
        maps[0].url = "https://hens333.com/_astro/mall.new.webp".into();
        assert!(sync_pack(&root, &maps, |_| { calls += 1; Ok(image()) }, |_,_| {}).unwrap());
        assert_eq!(calls, 2);
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn failed_or_invalid_download_preserves_previous_pack_and_version() {
        let dir = sandbox(); let root = dir.join("Maps"); let mut maps = entries();
        sync_pack(&root, &maps, |_| Ok(image()), |_,_| {}).unwrap();
        let manifest = fs::read(root.join(MANIFEST)).unwrap();
        maps.push(MapEntry { name: "Midwich".into(), ..maps[0].clone() });
        assert!(sync_pack(&root, &maps, |_| Err("offline".into()), |_,_| {}).is_err());
        assert_eq!(fs::read(root.join(MANIFEST)).unwrap(), manifest);
        assert!(sync_pack(&root, &maps, |_| Ok(b"not an image".to_vec()), |_,_| {}).is_err());
        assert_eq!(fs::read(root.join(MANIFEST)).unwrap(), manifest);
        assert!(root.join(maps[0].relative_path()).is_file());
        fs::remove_dir_all(dir).unwrap();
    }
    #[test]
    fn missing_cached_file_is_downloaded_again() {
        let dir = sandbox(); let root = dir.join("Maps"); let maps = entries();
        sync_pack(&root, &maps, |_| Ok(image()), |_,_| {}).unwrap();
        fs::remove_file(root.join(maps[0].relative_path())).unwrap();
        assert!(sync_pack(&root, &maps, |_| Ok(image()), |_,_| {}).unwrap());
        fs::remove_dir_all(dir).unwrap();
    }
}
