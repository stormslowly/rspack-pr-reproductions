include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, process::Command, time::Duration};

struct Handler;
impl EventHandler for Handler {}
impl EventAggregateHandler for Handler {
    fn on_event_handle(&self, _: HashSet<String>, _: HashSet<String>) {}
    fn on_error(&self, error: rspack_error::Error) { panic!("{error}"); }
}

async fn update(w: &FsWatcher, add: Vec<InternedPath>, remove: Vec<InternedPath>) {
    w.watch((std::iter::empty(), std::iter::empty()), (add.into_iter(), remove.into_iter()),
        (std::iter::empty(), std::iter::empty()), SystemTime::now(), Box::new(Handler), Box::new(Handler)).await;
}

fn timestamp(rows: TimeInfoEntries, link: &InternedPath) -> Option<u64> {
    rows.into_iter().rev().find_map(|(p, value)| {
        if p != link.to_string_lossy() { return None; }
        match value {
            TimeInfoEntry::Entry { timestamp, .. } => Some(timestamp),
            other => panic!("unexpected entry for bare link {other:?}"),
        }
    })
}

/* MODE */

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let temp = tempfile::tempdir().unwrap();
    let outer = InternedPath::from(temp.path().join("templates"));
    fs::create_dir(outer.as_path()).unwrap();
    let link = InternedPath::from(outer.join("current"));
    let spare = temp.path().join("replacement");
    let a = temp.path().join("release-a");
    let b = temp.path().join("release-b");
    for dir in [&a, &b] { fs::create_dir(dir).unwrap(); }
    for (name, target, mtime) in [(link.as_path(), &a, "@1600000000.125"), (spare.as_path(), &b, "@1700000000.125")] {
        std::os::unix::fs::symlink(target, name).unwrap();
        assert!(Command::new("touch").args(["-h", "-d", mtime]).arg(name).status().unwrap().success());
    }
    let mut alias = link.as_os_str().to_owned();
    alias.push("/");
    let context = InternedPath::from(std::path::PathBuf::from(alias));
    let dirs = vec![outer.clone(), context.clone()];
    let watcher = FsWatcher::new(Default::default(), Default::default());
    update(&watcher, dirs.clone(), vec![]).await;
    let state = bind(&watcher, dirs).await;
    let initial = timestamp(snapshot(&watcher, &state).0, &link).unwrap();
    fs::rename(&spare, link.as_path()).unwrap();
    tokio::time::timeout(Duration::from_secs(10), async {
        while timestamp(snapshot(&watcher, &state).0, &link) != Some(1_700_000_000_125) {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }).await.expect("native watcher must observe the new link timestamp before withdrawal");
    let observed = timestamp(snapshot(&watcher, &state).0, &link).unwrap();
    withdraw(&watcher, &state, outer).await;
    let (files, directories) = snapshot(&watcher, &state);
    assert!(directories.iter().any(|(p, v)| p == &context.to_string_lossy() && matches!(v, TimeInfoEntry::OnlySafeTimeEntry { .. })));
    let after = timestamp(files, &link).unwrap();
    assert_eq!(fs::read_link(link.as_path()).unwrap(), b);
    watcher.close().await.unwrap();
    println!(r#"{{"initial":{initial},"observed":{observed},"after":{after}}}"#);
}
