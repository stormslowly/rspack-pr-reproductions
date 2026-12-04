use std::{fs, time::Duration};

struct Fixture {
    _temp: tempfile::TempDir,
    input: InternedPath,
    keep: InternedPath,
}

impl Fixture {
    fn new(optional: bool) -> Self {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path().join("inputs");
        fs::create_dir(&dir).unwrap();
        let input = dir.join("setting.txt");
        let keep = dir.join("keep.txt");
        let aged = SystemTime::now() - Duration::from_secs(60);
        for path in [&input, &keep] {
            if optional && path == &input {
                continue;
            }
            fs::write(path, "OLD").unwrap();
            fs::File::open(path).unwrap().set_modified(aged).unwrap();
        }
        Self {
            _temp: temp,
            input: input.into(),
            keep: keep.into(),
        }
    }

    async fn build_and_edit(&self, optional: bool) -> SystemTime {
        let build_start = SystemTime::now();
        if optional {
            assert!(!self.input.exists());
        } else {
            assert_eq!(fs::read_to_string(self.input.as_path()).unwrap(), "OLD");
        }
        tokio::time::sleep(Duration::from_millis(60)).await;
        fs::write(self.input.as_path(), "NEW").unwrap();
        assert!(
            fs::metadata(self.input.as_path())
                .unwrap()
                .modified()
                .unwrap()
                > build_start
        );
        tokio::time::sleep(Duration::from_millis(120)).await;
        build_start
    }
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let first = trial(false, false).await;
    let later = trial(true, false).await;
    let first_optional = trial(false, true).await;
    let later_optional = trial(true, true).await;
    println!(
        r#"{{"first":{first},"later":{later},"firstOptional":{first_optional},"laterOptional":{later_optional}}}"#
    );
}

fn additions(path: &InternedPath, optional: bool) -> (Vec<InternedPath>, Vec<InternedPath>) {
    if optional {
        (vec![], vec![path.clone()])
    } else {
        (vec![path.clone()], vec![])
    }
}
