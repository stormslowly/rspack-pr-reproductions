use std::os::unix::fs::symlink;
use std::{fs, time::Duration};
struct Inputs {
    _temp: tempfile::TempDir,
    input: InternedPath,
    target: InternedPath,
    keep: InternedPath,
}
impl Inputs {
    fn new(link: bool) -> Self {
        let t = tempfile::tempdir().unwrap();
        let parent = t.path().join("project/inputs");
        let ext = t.path().join("external");
        fs::create_dir_all(&parent).unwrap();
        fs::create_dir(&ext).unwrap();
        let input = parent.join("setting.txt");
        let keep = parent.join("keep.txt");
        let target = if link {
            ext.join("value.txt")
        } else {
            input.clone()
        };
        fs::write(&keep, "marker").unwrap();
        fs::write(&target, "OLD").unwrap();
        fs::File::open(&target)
            .unwrap()
            .set_modified(SystemTime::now() - Duration::from_secs(80))
            .unwrap();
        if link {
            symlink(&target, &input).unwrap();
        }
        Self {
            _temp: t,
            input: input.into(),
            target: target.into(),
            keep: keep.into(),
        }
    }
    async fn edit_during_build(&self) -> SystemTime {
        // Leave enough time to distinguish the unchanged link timestamp from the target write.
        tokio::time::sleep(Duration::from_millis(120)).await;
        let start = SystemTime::now();
        assert_eq!(fs::read_to_string(self.input.as_path()).unwrap(), "OLD");
        tokio::time::sleep(Duration::from_millis(100)).await;
        fs::write(self.target.as_path(), "NEW").unwrap();
        let target = fs::metadata(self.input.as_path())
            .unwrap()
            .modified()
            .unwrap();
        assert!(target > start);
        if self.input != self.target {
            assert!(
                fs::symlink_metadata(self.input.as_path())
                    .unwrap()
                    .modified()
                    .unwrap()
                    < start
            );
        }
        tokio::time::sleep(Duration::from_millis(240)).await;
        start
    }
}
