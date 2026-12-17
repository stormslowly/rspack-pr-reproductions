#[allow(dead_code)]
#[path = "../tests/helpers/mod.rs"]
mod helpers;

use helpers::{ChangedEvent, Event, TestHelper};
use rspack_paths::InternedPath;
use rspack_regex::RspackRegex;
use rspack_watcher::{FsWatcher, FsWatcherIgnored, FsWatcherOptions};
use std::{
    fs,
    iter::empty,
    os::unix::fs::symlink,
    time::{Duration, SystemTime},
};

fn main() {
    let mut helper = TestHelper::new(|| {
        FsWatcher::new(
            FsWatcherOptions {
                follow_symlinks: true,
                aggregate_timeout: Some(50),
                ..Default::default()
            },
            FsWatcherIgnored::Regex(RspackRegex::new("/dist$").unwrap()),
        )
    });
    fs::create_dir(helper.join("ctx")).unwrap();
    fs::create_dir_all(helper.join("outside/dist")).unwrap();
    symlink(helper.join("outside"), helper.join("ctx/link")).unwrap();
    for file in [
        "outside/dist/bundle.js",
        "ctx/source.js",
        "outside/entry.js",
    ] {
        fs::write(helper.join(file), "before").unwrap();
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
    let (files, dirs) = helper.collect_time_info_entries();
    let ignored = helper.join("ctx/link/dist");
    assert!(
        files
            .iter()
            .any(|(p, _)| p == helper.join("ctx/link/entry.js").as_str())
    );
    assert!(
        !files
            .iter()
            .chain(&dirs)
            .any(|(p, _)| p.starts_with(ignored.as_str()))
    );
    fs::write(helper.join("outside/dist/bundle.js"), "output").unwrap();
    let mut raw = false;
    let mut aggregate = false;
    let deadline = std::time::Instant::now() + Duration::from_millis(1500);
    while let Ok(event) =
        rx.recv_timeout(deadline.saturating_duration_since(std::time::Instant::now()))
    {
        match event {
            Event::Changed(ChangedEvent::Changed(path))
                if path == ignored.join("bundle.js").as_str() =>
            {
                raw = true
            }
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
    println!("ignored_snapshot=false output_raw={raw} output_aggregate={aggregate} control=true");
}
