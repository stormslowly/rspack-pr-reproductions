use std::{fs, time::Duration};

struct Input {
    _tmp: tempfile::TempDir,
    subscription: InternedPath,
    actual: InternedPath,
    start: SystemTime,
}

impl Input {
    async fn new(spelling: &str) -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("settings");
        fs::create_dir(&dir).unwrap();
        let actual = dir.join("optional.txt");
        let subscription = std::path::PathBuf::from(format!("{}/{}", dir.display(), spelling));
        tokio::time::sleep(Duration::from_millis(1200)).await;
        let start = SystemTime::now();
        assert_eq!(fs::read_to_string(&subscription).unwrap_err().kind(), std::io::ErrorKind::NotFound);
        tokio::time::sleep(Duration::from_millis(100)).await;
        fs::write(&actual, "NEW").unwrap();
        assert_eq!(fs::read_to_string(&subscription).unwrap(), "NEW");
        assert!(fs::metadata(&actual).unwrap().modified().unwrap() > start);
        Self { _tmp: tmp, subscription: subscription.into(), actual: actual.into(), start }
    }
}

#[tokio::main(flavor="current_thread")]
async fn main() {
    let plain = trial(Input::new("optional.txt").await).await;
    let dot = trial(Input::new("./optional.txt").await).await;
    let separator = trial(Input::new("/optional.txt").await).await;
    println!(r#"{{"plain":{plain},"dot":{dot},"separator":{separator}}}"#);
}
