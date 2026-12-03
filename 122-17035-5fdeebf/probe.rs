include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

use std::{fs, time::Duration};
use tokio::sync::Notify;

#[derive(Default)]
struct Gate {
    armed: AtomicBool,
    entered: Notify,
    resume: Notify,
}

fn filter(child: &InternedPath, gate: Arc<Gate>) -> FsWatcherIgnored {
    let selected = child.to_string_lossy().into_owned();
    FsWatcherIgnored::Function(Arc::new(move |candidate| {
        let pause = candidate == selected && gate.armed.swap(false, Ordering::AcqRel);
        let gate = Arc::clone(&gate);
        Box::pin(async move {
            if pause {
                gate.entered.notify_one();
                gate.resume.notified().await;
            }
            false
        })
    }))
}

/* MODE */

async fn trial(starts_missing: bool) -> bool {
    let temp = tempfile::tempdir().unwrap();
    let outer = InternedPath::from(temp.path().join("src"));
    let middle = InternedPath::from(outer.join("packages"));
    let child = InternedPath::from(middle.join("generated"));
    let prepared = temp.path().join("prepared");
    fs::create_dir(outer.as_path()).unwrap();
    fs::create_dir(middle.as_path()).unwrap();
    if !starts_missing {
        fs::create_dir(child.as_path()).unwrap();
    }
    fs::create_dir(&prepared).unwrap();
    let file = InternedPath::from(child.join("entry.js"));
    fs::write(prepared.join("entry.js"), b"module.exports = 1").unwrap();
    let start = SystemTime::now() - Duration::from_secs(3);
    if !starts_missing { fs::rename(&prepared, child.as_path()).unwrap(); }
    let gate = Arc::new(Gate::default());
    let state = create(filter(&middle, Arc::clone(&gate)));
    let roots = vec![outer.clone(), child.clone()];
    register(&state, roots.clone(), start).await;
    gate.armed.store(true, Ordering::Release);
    let scan = traverse(&state, roots, start);
    tokio::pin!(scan);
    tokio::select! {
        _ = gate.entered.notified() => {},
        _ = &mut scan => panic!("parent scan did not reach its child"),
    }
    if starts_missing {
        // Wait for the explicit root to observe absence before putting the populated directory in place.
        tokio::join!(async {
            wait_for_child(&state, &child).await;
            fs::rename(&prepared, child.as_path()).unwrap();
            gate.resume.notify_one();
        }, &mut scan);
    } else {
        gate.resume.notify_one();
        scan.await;
    }
    assert_eq!(fs::read(file.as_path()).unwrap(), b"module.exports = 1");
    let (files, dirs) = times(&state);
    assert!(dirs.iter().any(|(name, _)| name == &child.to_string_lossy()));
    files.iter().any(|(name, e)| name == &file.to_string_lossy() && matches!(e, TimeInfoEntry::Entry { .. }))
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let stable = trial(false).await;
    let materialized = trial(true).await;
    println!(r#"{{"stable":{stable},"materialized":{materialized}}}"#);
}
