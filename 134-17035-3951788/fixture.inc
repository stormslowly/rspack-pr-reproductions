use std::{fs, path::PathBuf, time::Duration};
struct Fixture {
    _tmp: tempfile::TempDir,
    dir: InternedPath,
    keep: InternedPath,
    target: InternedPath,
    parts: Vec<PathBuf>,
}
impl Fixture {
    fn new(count: usize) -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("generated");
        fs::create_dir(&dir).unwrap();
        let keep = dir.join("keep.txt");
        let target = dir.join("setting.txt");
        fs::write(&keep, "stable").unwrap();
        fs::write(&target, "OLD").unwrap();
        let parts = (0..count).map(|i| {
            let path = dir.join(format!("part-{i}"));
            fs::write(&path, "old").unwrap();
            path
        }).collect();
        Self { _tmp: tmp, dir: dir.into(), keep: keep.into(), target: target.into(), parts }
    }
    async fn read_then_delete(&self) -> SystemTime {
        tokio::time::sleep(Duration::from_millis(150)).await;
        let start = SystemTime::now();
        assert_eq!(fs::read_to_string(self.target.as_path()).unwrap(), "OLD");
        tokio::time::sleep(Duration::from_millis(100)).await;
        fs::remove_file(self.target.as_path()).unwrap();
        tokio::time::sleep(Duration::from_millis(160)).await;
        start
    }
    async fn clean_siblings(&self) {
        for path in &self.parts { fs::remove_file(path).unwrap(); }
        tokio::time::sleep(Duration::from_millis(800)).await;
    }
}
#[tokio::main(flavor="current_thread")]
async fn main() {
    let below = trial(1023).await;
    let at = trial(1024).await;
    println!(r#"{{"extra1023":{below},"extra1024":{at}}}"#);
}
