include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, time::Duration};
struct Handler;
impl EventHandler for Handler {}
impl EventAggregateHandler for Handler {
    fn on_event_handle(&self, _: HashSet<String>, _: HashSet<String>) {}
    fn on_error(&self, error: rspack_error::Error) { panic!("{error}"); }
}

type Diff = (Vec<InternedPath>, Vec<InternedPath>);
async fn watch(w: &FsWatcher, contexts: Diff, missing: Diff) {
    w.watch((std::iter::empty(), std::iter::empty()),
        (contexts.0.into_iter(), contexts.1.into_iter()),
        (missing.0.into_iter(), missing.1.into_iter()),
        SystemTime::now(), Box::new(Handler), Box::new(Handler)).await;
}

fn time_of(entries: TimeInfoEntries, path: &InternedPath) -> Option<u64> {
    match &entries.iter().rev().find(|(p, _)| p == &path.to_string_lossy()).expect("missing subscription row").1 {
        TimeInfoEntry::Entry { timestamp, .. } => Some(*timestamp),
        TimeInfoEntry::Null => None,
        value => panic!("unexpected bare entry {value:?}"),
    }
}

fn json(time: Option<u64>) -> String { time.map_or_else(|| "null".into(), |v| v.to_string()) }
/* MODE */

async fn observe(trailing: bool) -> String {
    let temp = tempfile::tempdir().unwrap();
    let target = temp.path().join("workspace");
    let link = InternedPath::from(temp.path().join("pkg"));
    fs::create_dir(&target).unwrap();
    fs::File::open(&target).unwrap().set_modified(
        SystemTime::UNIX_EPOCH + Duration::from_millis(1_600_000_000_125)
    ).unwrap();
    std::os::unix::fs::symlink(&target, link.as_path()).unwrap();
    let mut alias = link.as_os_str().to_owned();
    if trailing { alias.push("/"); }
    let ctx = InternedPath::from(std::path::PathBuf::from(alias));
    let w = FsWatcher::new(Default::default(), Default::default());
    watch(&w, Default::default(), (vec![link.clone()], vec![])).await;
    tokio::time::timeout(Duration::from_secs(10), async {
        while time_of(w.collect_time_info_entries().0, &link) != Some(1_600_000_000_125) {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }).await.expect("missing backfill must record the real target mtime");
    let state = bind(&w, &link).await;
    let before = json(time_of(collect(&w, &state).0, &link));
    update_context(&w, &state, (vec![ctx.clone()], vec![])).await;
    let rows = collect(&w, &state).0;
    let added = if trailing {
        json(time_of(rows, &link))
    } else {
        let (_, last) = rows.iter().rev().find(|(p, _)| p == &link.to_string_lossy()).unwrap();
        assert_eq!(*last, TimeInfoEntry::ExistenceOnlyTimeEntry);
        String::from("\"context\"")
    };
    update_context(&w, &state, (vec![], vec![ctx])).await;
    let removed = json(time_of(collect(&w, &state).0, &link));
    assert!(link.is_symlink() && link.is_dir());
    w.close().await.unwrap();
    format!(r#"{{"before":{before},"added":{added},"removed":{removed}}}"#)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let bare = observe(false).await;
    let trailing = observe(true).await;
    println!(r#"{{"bare":{bare},"trailing":{trailing}}}"#);
}
