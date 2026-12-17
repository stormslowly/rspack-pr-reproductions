#[allow(dead_code)]
#[path = "../tests/helpers/mod.rs"]
mod helpers;

use helpers::{ChangedEvent, Event, TestHelper};
use rspack_paths::InternedPath;
use rspack_watcher::{FsWatcher, FsWatcherIgnored, FsWatcherOptions};
use std::{
    fs,
    iter::empty,
    os::unix::fs::symlink,
    time::{Duration, Instant, SystemTime},
};

fn main() {
    let count: usize = std::env::args().nth(1).unwrap().parse().unwrap();
    let mut helper = TestHelper::new(|| {
        FsWatcher::new(
            FsWatcherOptions {
                follow_symlinks: true,
                aggregate_timeout: Some(50),
                ..Default::default()
            },
            FsWatcherIgnored::None,
        )
    });
    fs::create_dir_all(helper.join("ctx/sub")).unwrap();
    fs::create_dir(helper.join("config")).unwrap();
    fs::write(helper.join("config/options.js"), "before").unwrap();
    symlink(
        helper.join("config/options.js"),
        helper.join("ctx/sub/options.js"),
    )
    .unwrap();
    fs::write(helper.join("ctx/source.js"), "before").unwrap();
    for i in 0..count {
        let target = helper.join(&format!("pkg{i}"));
        fs::create_dir(&target).unwrap();
        fs::write(target.join("index.js"), "entry").unwrap();
        symlink(target, helper.join(&format!("ctx/pkg{i}"))).unwrap();
    }
    let rx = helper.watch_since(
        (empty(), empty()),
        ([InternedPath::from("ctx")].into_iter(), empty()),
        (empty(), empty()),
        SystemTime::now() + Duration::from_secs(60),
    );
    fs::write(helper.join("ctx/source.js"), "ready").unwrap();
    helper.wait_for_change(&rx, "ctx/source.js", "ctx", |_| true);
    while rx.recv_timeout(Duration::from_millis(400)).is_ok() {}
    let logical = helper.join("ctx/sub/options.js");
    let (files, _) = helper.collect_time_info_entries();
    assert!(files.iter().any(|(p, _)| p == logical.as_str()));
    fs::write(helper.join("config/options.js"), "after").unwrap();
    assert_eq!(fs::read_to_string(&logical).unwrap(), "after");
    let mut raw = false;
    let mut aggregate = false;
    let deadline = Instant::now() + Duration::from_millis(1500);
    while let Ok(event) = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        match event {
            Event::Changed(ChangedEvent::Changed(path)) if path == logical.as_str() => raw = true,
            Event::Aggregated(batch)
                if batch.changed_files.contains(helper.join("ctx").as_str()) =>
            {
                aggregate = true
            }
            _ => {}
        }
    }
    fs::write(helper.join("ctx/source.js"), "control").unwrap();
    helper.wait_for_change(&rx, "ctx/source.js", "ctx", |_| true);
    println!("links={count} config_raw={raw} config_aggregate={aggregate} control=true");
}
