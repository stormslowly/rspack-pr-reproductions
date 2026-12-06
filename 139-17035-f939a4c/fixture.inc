use std::{fs, time::Duration};
struct Fixture {
    _tmp: tempfile::TempDir,
    dir: InternedPath,
    keep: InternedPath,
    template: InternedPath,
}
impl Fixture {
    fn new(warm: bool) -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("templates");
        fs::create_dir(&dir).unwrap();
        let keep = if warm { dir.join("keep.txt") } else { tmp.path().join("keep.txt") };
        let template = dir.join("a.html");
        fs::write(&keep, "stable").unwrap();
        fs::write(&template, "template").unwrap();
        Self { _tmp: tmp, dir: dir.into(), keep: keep.into(), template: template.into() }
    }
    async fn change_directory(&self) -> SystemTime {
        tokio::time::sleep(Duration::from_millis(1600)).await;
        let start = SystemTime::now();
        let old_child_mtime = fs::metadata(self.template.as_path()).unwrap().modified().unwrap();
        let old_dir_mtime = fs::metadata(self.dir.as_path()).unwrap().modified().unwrap();
        assert!(old_dir_mtime < start);
        tokio::time::sleep(Duration::from_millis(100)).await;
        fs::File::open(self.dir.as_path()).unwrap().set_modified(SystemTime::now()).unwrap();
        assert_eq!(fs::metadata(self.template.as_path()).unwrap().modified().unwrap(), old_child_mtime);
        assert!(fs::metadata(self.dir.as_path()).unwrap().modified().unwrap() > start);
        tokio::time::sleep(Duration::from_millis(300)).await;
        start
    }
}
#[tokio::main(flavor="current_thread")]
async fn main() {
    let warm = trial(true).await;
    let cold = trial(false).await;
    println!(r#"{{"warm":{warm},"cold":{cold}}}"#);
}
