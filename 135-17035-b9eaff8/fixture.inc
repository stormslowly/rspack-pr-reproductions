use std::{fs, time::Duration};
struct Tree {
    _tmp: tempfile::TempDir,
    root: InternedPath,
    file: InternedPath,
    start: SystemTime,
}

impl Tree {
    async fn new(depth: usize) -> Self {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("data");
        let mut dir = root.clone();
        for _ in 0..depth { dir.push("d"); }
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("value.txt");
        fs::write(&path, "OLD").unwrap();
        tokio::time::sleep(Duration::from_millis(1250)).await;
        let start = SystemTime::now();
        assert_eq!(fs::read_to_string(&path).unwrap(), "OLD");
        tokio::time::sleep(Duration::from_millis(100)).await;
        fs::write(&path, "NEW").unwrap();
        assert!(fs::metadata(&path).unwrap().modified().unwrap() > start);
        Self { _tmp: tmp, root: root.into(), file: path.into(), start }
    }
}

#[tokio::main(flavor="current_thread")]
async fn main() {
    let a = trial(Tree::new(255).await).await;
    let b = trial(Tree::new(256).await).await;
    println!(r#"{{"depth255":{a},"depth256":{b}}}"#);
}
