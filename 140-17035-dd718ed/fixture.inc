use std::{fs, time::Duration};
struct Manifest {
    _tmp: tempfile::TempDir,
    dir: InternedPath,
    start: SystemTime,
}
impl Manifest {
    async fn new(remove: bool) -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("templates");
        fs::create_dir(&dir).unwrap();
        let template = dir.join("page.html");
        fs::write(&template, "").unwrap();
        fs::write(dir.join("keep.txt"), "").unwrap();
        tokio::time::sleep(Duration::from_millis(2100)).await;
        let start = SystemTime::now();
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        tokio::time::sleep(Duration::from_millis(120)).await;
        if remove { fs::remove_file(template).unwrap(); }
        else { fs::write(dir.join("new.html"), "").unwrap(); }
        assert!(fs::metadata(&dir).unwrap().modified().unwrap() > start);
        Self { _tmp: tmp, dir: dir.into(), start }
    }
    fn fresh(&self, rows: TimeInfoEntries) -> bool {
        let (_, info) = rows.iter().find(|(path, _)| path == self.dir.to_str().unwrap()).unwrap();
        let TimeInfoEntry::OnlySafeTimeEntry { safe_time } = info else { panic!("missing context timestamp: {info:?}"); };
        *safe_time >= self.start.duration_since(SystemTime::UNIX_EPOCH).unwrap().as_millis() as u64
    }
}

#[tokio::main(flavor="current_thread")]
async fn main() {
    let removal = trial(Manifest::new(true).await).await;
    let addition = trial(Manifest::new(false).await).await;
    println!(r#"{{"removal":{removal},"addition":{addition}}}"#);
}
