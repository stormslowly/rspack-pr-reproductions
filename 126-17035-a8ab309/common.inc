use std::{fs, os::unix::fs::MetadataExt, time::Duration};

struct Inputs {
    _temp: tempfile::TempDir,
    root: InternedPath,
    requested: InternedPath,
    marker: InternedPath,
}

fn inputs(alternate: bool) -> Inputs {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().canonicalize().unwrap().join("assets");
    fs::create_dir(&root).unwrap();
    let actual = root.join("theme.css");
    let requested = root.join(if alternate { "Theme.css" } else { "theme.css" });
    let marker = root.join("control.txt");
    fs::write(&actual, "old theme").unwrap();
    fs::write(&marker, "old control").unwrap();
    assert_eq!(
        fs::metadata(&actual).unwrap().ino(),
        fs::metadata(&requested)
            .expect("case-insensitive volume required")
            .ino()
    );
    let old = SystemTime::now() - Duration::from_secs(60);
    for path in [&actual, &marker, &root] {
        fs::File::open(path).unwrap().set_modified(old).unwrap();
    }
    Inputs {
        _temp: temp,
        root: root.into(),
        requested: requested.into(),
        marker: marker.into(),
    }
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let exact = trial(false).await;
    let alternate = trial(true).await;
    println!(r#"{{"exact":{exact},"alternate":{alternate},"realEdit":true}}"#);
}
