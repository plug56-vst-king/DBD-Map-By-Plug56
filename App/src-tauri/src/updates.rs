use serde::{Deserialize, Serialize};

pub const RELEASE_PAGE: &str = "https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/latest";
const RELEASE_API: &str = "https://api.github.com/repos/plug56-vst-king/DBD-Map-By-Plug56/releases/latest";
#[derive(Deserialize)]
struct Release { tag_name: String, html_url: String, draft: bool, prerelease: bool }
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdate { pub current_version: String, pub latest_version: String, pub update_available: bool, pub release_url: String }
fn version(value: &str) -> Result<(u64,u64,u64), String> {
    let parts: Vec<_> = value.strip_prefix('v').unwrap_or(value).split('.').collect();
    if parts.len() != 3 || parts.iter().any(|p| p.is_empty() || !p.bytes().all(|b| b.is_ascii_digit())) {
        return Err("Release version is not a stable version".into());
    }
    Ok((parts[0].parse().map_err(|_| "Invalid release version")?, parts[1].parse().map_err(|_| "Invalid release version")?, parts[2].parse().map_err(|_| "Invalid release version")?))
}
fn evaluate(current: &str, release: Release) -> Result<AppUpdate, String> {
    let latest = version(&release.tag_name)?;
    let installed = version(current)?;
    let expected = format!("https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/tag/{}", release.tag_name);
    if release.draft || release.prerelease || release.html_url != expected { return Err("Release is not an official stable release".into()); }
    Ok(AppUpdate { current_version: current.into(), latest_version: release.tag_name.trim_start_matches('v').into(), update_available: latest > installed, release_url: RELEASE_PAGE.into() })
}
pub fn check() -> Result<AppUpdate, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(std::time::Duration::from_secs(8)))
        .user_agent("DBD-Map-By-Plug56").build().into();
    let release: Release = agent.get(RELEASE_API).header("Accept", "application/vnd.github+json")
        .call().map_err(|e| e.to_string())?.body_mut().read_json().map_err(|e|e.to_string())?;
    evaluate(env!("CARGO_PKG_VERSION"), release)
}
#[cfg(test)]
mod tests {
    use super::*;
    fn release(tag: &str) -> Release { Release { tag_name: tag.into(), html_url: format!("https://github.com/plug56-vst-king/DBD-Map-By-Plug56/releases/tag/{tag}"), draft: false, prerelease: false } }
    #[test]
    #[ignore = "contacts the public project release API"]
    fn live_release_api_is_readable() {
        let result = check().unwrap();
        assert_eq!(result.release_url, RELEASE_PAGE);
        assert!(!result.latest_version.is_empty());
        println!("Current: {}; latest stable: {}; update: {}", result.current_version, result.latest_version, result.update_available);
    }

    #[test]
    fn compares_numeric_versions_without_suggesting_downgrades() {
        assert!(evaluate("1.9.9",release("v1.10.0")).unwrap().update_available);
        assert!(!evaluate("1.4.0",release("v1.4.0")).unwrap().update_available);
        assert!(!evaluate("1.4.0",release("v1.3.9")).unwrap().update_available);
    }
    #[test]
    fn rejects_bad_tags_external_links_and_nonstable_releases() {
        assert!(evaluate("1.4.0",release("v1.5.0-beta")).is_err());
        let mut external=release("v1.5.0"); external.html_url="https://other.test/download".into();
        assert!(evaluate("1.4.0",external).is_err());
        let mut draft=release("v1.5.0"); draft.draft=true; assert!(evaluate("1.4.0",draft).is_err());
        let mut prerelease=release("v1.5.0"); prerelease.prerelease=true; assert!(evaluate("1.4.0",prerelease).is_err());
    }
}
