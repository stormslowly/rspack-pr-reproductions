use rspack_paths::{AssertUtf8, InternedPath};
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{
    EventAggregateHandler, EventHandler, FsEventKind, FsWatcher, FsWatcherIgnored, FsWatcherOptions,
};
use std::{
    fs,
    os::unix::fs::{PermissionsExt, symlink},
    path::Path,
    time::{Duration, SystemTime},
};
use tokio::time::sleep;

#[derive(Clone, Copy)]
struct Log;
fn name(p: &str) -> &str {
    Path::new(p).file_name().unwrap().to_str().unwrap()
}
impl EventAggregateHandler for Log {
    fn on_event_handle(&self, changed: FxHashSet<String>, deleted: FxHashSet<String>) {
        for p in changed {
            println!("changed {}", name(&p));
        }
        for p in deleted {
            println!("deleted {}", name(&p));
        }
    }
    fn on_error(&self, e: rspack_error::Error) {
        println!("error {e}");
    }
}
impl EventHandler for Log {
    fn on_change(&self, p: String) -> rspack_error::Result<()> {
        println!("raw {}", name(&p));
        Ok(())
    }
    fn on_delete(&self, p: String) -> rspack_error::Result<()> {
        println!("remove {}", name(&p));
        Ok(())
    }
    fn on_context_remove(&self, p: String) -> rspack_error::Result<()> {
        println!("context {}", name(&p));
        Ok(())
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let mode = std::env::args().nth(1).unwrap();
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path().canonicalize().unwrap().assert_utf8();
    let dir = root.join("src");
    fs::create_dir(&dir).unwrap();
    let file = dir.join("child.js");
    let target = root.join("real.js");
    fs::create_dir(root.join("control")).unwrap();
    let marker = root.join("control/ready.js");
    fs::write(&marker, "0").unwrap();
    let mut files = vec![InternedPath::from(marker.clone())];
    let mut dirs = vec![];
    let mut missing = vec![];
    match mode.as_str() {
        "virtual" | "change" => dirs.push(dir.clone().into()),
        "missing" | "edit" => {
            fs::write(&file, "0").unwrap();
            missing.push(dir.clone().into());
        }
        "link" => {
            fs::write(&target, "0").unwrap();
            symlink(&target, &file).unwrap();
            files.push(file.clone().into());
        }
        "gap" | "direct" => {
            fs::create_dir_all(dir.join("skip/leaf")).unwrap();
            dirs.extend([
                InternedPath::from(dir.clone()),
                dir.join("skip/leaf").into(),
            ]);
        }
        "locked" => {
            fs::write(&file, "0").unwrap();
            dirs.push(dir.clone().into());
            fs::set_permissions(&dir, fs::Permissions::from_mode(0o111)).unwrap();
            assert_eq!(
                fs::read_dir(&dir).unwrap_err().kind(),
                std::io::ErrorKind::PermissionDenied
            );
        }
        _ => unreachable!(),
    }
    let ignored = if mode == "gap" {
        FsWatcherIgnored::Function(std::sync::Arc::new(|p: String| {
            Box::pin(async move { p.ends_with("/skip") })
        }))
    } else {
        FsWatcherIgnored::None
    };
    sleep(Duration::from_millis(2300)).await;
    let watcher = FsWatcher::new(
        FsWatcherOptions {
            follow_symlinks: mode == "link",
            aggregate_timeout: Some(30),
            ..Default::default()
        },
        ignored,
    );
    watcher
        .watch(
            (files.into_iter(), std::iter::empty()),
            (dirs.into_iter(), std::iter::empty()),
            (missing.into_iter(), std::iter::empty()),
            SystemTime::now(),
            Box::new(Log),
            Box::new(Log),
        )
        .await;
    sleep(Duration::from_millis(300)).await;
    let snapshot = || {
        let (files, dirs) = watcher.collect_time_info_entries();
        for p in [&dir, &file, &target, &dir.join("skip/leaf")] {
            let entry = files
                .iter()
                .find(|(path, _)| path == p.as_str())
                .map(|(_, t)| t);
            let context = dirs
                .iter()
                .find(|(path, _)| path == p.as_str())
                .map(|(_, t)| t);
            println!(
                "snapshot {} {:?} dir={:?}",
                name(p.as_str()),
                entry,
                context
            );
        }
    };
    snapshot();
    if mode == "locked" {
        assert!(dir.is_dir());
        assert_eq!(fs::read_to_string(&file).unwrap(), "0");
    }
    println!("trigger");
    match mode.as_str() {
        "virtual" => watcher.trigger_event(&file.clone().into(), FsEventKind::Remove),
        "change" => watcher.trigger_event(&file.clone().into(), FsEventKind::Change),
        "gap" | "direct" => fs::remove_dir(dir.join("skip/leaf")).unwrap(),
        "edit" => fs::write(&file, "1").unwrap(),
        "missing" => fs::remove_file(&file).unwrap(),
        "link" => fs::write(&target, "updated").unwrap(),
        "locked" => fs::set_permissions(&dir, fs::Permissions::from_mode(0o700)).unwrap(),
        _ => unreachable!(),
    }
    sleep(Duration::from_millis(600)).await;
    if mode == "link" {
        assert_eq!(fs::read_to_string(&file).unwrap(), "updated");
    }
    if mode == "missing" {
        assert!(!file.exists() && dir.is_dir());
    }
    snapshot();
    println!("marker");
    fs::write(&marker, "1").unwrap();
    sleep(Duration::from_millis(450)).await;
    println!("pending {:?}", watcher.peek_aggregated());
    watcher.close().await.unwrap();
}
