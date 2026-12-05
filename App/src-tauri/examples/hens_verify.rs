#[path = "../src/hens.rs"]
mod hens;
fn main() {
    let root = std::path::PathBuf::from("../../../hens-live-verification/Maps");
    let mut files = 0;
    let first = hens::sync_from_hens(&root, |current, total| { files = current; if current == total { println!("validated {total} images"); } }).unwrap();
    assert!(first);
    assert_eq!(files, 58);
    let entries: Vec<hens::MapEntry> = serde_json::from_slice(&std::fs::read(root.join(".hens-manifest.json")).unwrap()).unwrap();
    assert!(entries.iter().any(|m|m.name == "Midwich Elementary School"));
    assert!(entries.iter().any(|m|m.name == "Hartshorne Mall"));
    assert!(!entries.iter().any(|m|m.name == "Haddonfield"));
    let cached = hens::sync_from_hens(&root, |_,_|panic!("unchanged pack must not download images")).unwrap();
    assert!(!cached);
    println!("live pack: {} entries; cached repeat: zero image downloads", entries.len());
}
