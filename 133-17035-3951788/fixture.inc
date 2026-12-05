use std::{fs, time::Duration};
struct Fixture {
    _tmp: tempfile::TempDir,
    dir: InternedPath,
    keep: InternedPath,
    template: InternedPath,
}
impl Fixture {
    fn new() -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("templates");
        fs::create_dir(&dir).unwrap();
        let keep = dir.join("keep.txt");
        let template = dir.join("a.html");
        fs::write(&keep, "stable").unwrap();
        fs::write(&template, "template").unwrap();
        Self { _tmp: tmp, dir: dir.into(), keep: keep.into(), template: template.into() }
    }
    async fn change_directory(&self, delete: bool) -> SystemTime {
        tokio::time::sleep(Duration::from_millis(150)).await;
        let start = SystemTime::now();
        assert_eq!(fs::read_dir(self.dir.as_path()).unwrap().count(), 2);
        tokio::time::sleep(Duration::from_millis(100)).await;
        if delete {
            fs::remove_file(self.template.as_path()).unwrap();
        } else {
            fs::write(self.dir.join("b.html"), "new").unwrap();
        }
        assert!(fs::metadata(self.dir.as_path()).unwrap().modified().unwrap() > start);
        tokio::time::sleep(Duration::from_millis(300)).await;
        start
    }
}
#[tokio::main(flavor="current_thread")]
async fn main() {
    let deleted = trial(true).await;
    let created = trial(false).await;
    println!(r#"{{"deletion":{deleted},"creation":{created}}}"#);
}
