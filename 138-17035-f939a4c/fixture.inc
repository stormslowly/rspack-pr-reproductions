use std::{fs, time::Duration};
struct Input {
    _tmp: tempfile::TempDir,
    target: InternedPath,
    start: SystemTime,
}
impl Input {
    async fn new(rename: bool) -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let parent = tmp.path().join("settings");
        fs::create_dir(&parent).unwrap();
        let prepared = tmp.path().join("staging");
        if rename { fs::create_dir(&prepared).unwrap(); }
        let target = parent.join("generated");
        tokio::time::sleep(Duration::from_millis(2400)).await;
        let start = SystemTime::now();
        assert_eq!(fs::read_dir(&target).unwrap_err().kind(), std::io::ErrorKind::NotFound);
        tokio::time::sleep(Duration::from_millis(100)).await;
        if rename {
            fs::write(prepared.join("NEW"), "").unwrap();
            fs::rename(&prepared, &target).unwrap();
        } else {
            fs::create_dir(&target).unwrap();
            fs::write(target.join("NEW"), "").unwrap();
        }
        let meta = fs::metadata(&target).unwrap();
        assert!(meta.modified().unwrap() > start);
        if rename { assert!(meta.created().unwrap() + Duration::from_secs(2) < start); }
        Self { _tmp: tmp, target: target.into(), start }
    }
}

#[tokio::main(flavor="current_thread")]
async fn main() {
    let fresh = trial(Input::new(false).await).await;
    let renamed = trial(Input::new(true).await).await;
    println!(r#"{{"fresh":{fresh},"renamed":{renamed}}}"#);
}
