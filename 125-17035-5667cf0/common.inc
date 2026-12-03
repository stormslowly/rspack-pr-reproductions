use std::{fs, time::Duration};

struct Fixture {
    _temp: tempfile::TempDir,
    dir: InternedPath,
    file: InternedPath,
    first_start: SystemTime,
    second_start: SystemTime,
}

fn fixture() -> Fixture {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path().join("catalog");
    fs::create_dir(&dir).unwrap();
    let file = dir.join("entry.js");
    fs::write(&file, "first").unwrap();
    let second_start = SystemTime::now();
    let first_start = second_start - Duration::from_secs(120);
    let mtime = second_start - Duration::from_secs(60);
    for path in [&file, &dir] {
        fs::File::open(path).unwrap().set_modified(mtime).unwrap();
    }
    Fixture { _temp: temp, dir: InternedPath::from(dir), file: InternedPath::from(file), first_start, second_start }
}
