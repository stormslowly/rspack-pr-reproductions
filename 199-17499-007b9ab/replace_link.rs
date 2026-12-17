#[allow(dead_code)]
#[path = "../tests/helpers/mod.rs"]
mod helpers;

use helpers::{ChangedEvent, Event, TestHelper};
use rspack_paths::InternedPath;
use rspack_watcher::{FsWatcher, FsWatcherOptions};
use std::{
    fs,
    iter::empty,
    os::unix::fs::symlink,
    time::{Duration, Instant, SystemTime},
};

fn main() {
    let mut h = TestHelper::new(|| {
        FsWatcher::new(
            FsWatcherOptions {
                follow_symlinks: true,
                aggregate_timeout: Some(50),
                ..Default::default()
            },
            Default::default(),
        )
    });
    let link = h.join("ctx/pkg");
    let outside = h.join("outside");
    let ghost = outside.join("old.js");
    fs::create_dir(h.join("ctx")).unwrap();
    fs::create_dir(&outside).unwrap();
    fs::write(&ghost, "initial").unwrap();
    symlink(&outside, &link).unwrap();
    let watch = |h: &mut TestHelper, initial: bool| {
        h.watch_since(
            (empty(), empty()),
            (
                initial.then(|| InternedPath::from("ctx")).into_iter(),
                empty(),
            ),
            (empty(), empty()),
            SystemTime::now() + Duration::from_secs(60),
        )
    };
    let rx = watch(&mut h, true);
    h.wait_for_files(&["ctx/pkg/old.js"]);
    while rx.recv_timeout(Duration::from_millis(300)).is_ok() {}
    fs::remove_file(&link).unwrap();
    h.wait_for_change(&rx, "ctx/pkg", "ctx", |_| true);
    let rx = match std::env::args().nth(1).as_deref() {
        Some("early") => {
            h.pause();
            watch(&mut h, false)
        }
        Some("late") => rx,
        _ => panic!("pass early or late"),
    };
    fs::create_dir(&link).unwrap();
    h.wait_for_change(&rx, "ctx/pkg", "ctx", |_| true);
    h.file("ctx/pkg/live.js");
    h.wait_for_change(&rx, "ctx/pkg/live.js", "ctx", |_| true);
    while rx.recv_timeout(Duration::from_millis(300)).is_ok() {}
    for i in 1..=2 {
        h.pause();
        let rx = watch(&mut h, false);
        while rx.recv_timeout(Duration::from_millis(300)).is_ok() {}
        assert!(!link.is_symlink() && link.is_dir() && !link.join("old.js").exists());
        fs::write(&ghost, format!("unrelated edit {i}")).unwrap();
        let mut raw = false;
        let mut aggregate = false;
        let deadline = Instant::now() + Duration::from_millis(1500);
        while let Ok(ev) = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
            match ev {
                Event::Changed(ChangedEvent::Changed(path))
                    if path == link.join("old.js").as_str() =>
                {
                    raw = true
                }
                Event::Aggregated(batch)
                    if batch.changed_files.contains(h.join("ctx").as_str()) =>
                {
                    aggregate = true
                }
                _ => {}
            }
        }
        fs::write(link.join("live.js"), format!("still active {i}")).unwrap();
        h.wait_for_change(&rx, "ctx/pkg/live.js", "ctx", |_| true);
        println!("cycle={i} old_raw={raw} old_aggregate={aggregate} live=true");
    }
}
