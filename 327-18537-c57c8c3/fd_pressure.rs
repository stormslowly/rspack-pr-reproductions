use std::{
  fs::File,
  io::Write,
  iter::empty,
  sync::mpsc::{Sender, channel},
  time::{Duration, SystemTime, UNIX_EPOCH},
};

use rspack_paths::InternedPath;
use rspack_util::fx_hash::FxHashSet;
use rspack_watcher::{EventAggregateHandler, EventHandler, FsWatcher, FsWatcherOptions};

#[derive(Clone)]
struct Record(Sender<&'static str>);

impl EventHandler for Record {
  fn on_change(&self, _: String) -> rspack_error::Result<()> {
    self.0.send("change").unwrap();
    Ok(())
  }
}

impl EventAggregateHandler for Record {
  fn on_event_handle(&self, changed: FxHashSet<String>, removed: FxHashSet<String>) {
    assert_eq!(changed.len(), 1);
    assert!(removed.is_empty());
    self.0.send("aggregate").unwrap();
  }

  fn on_error(&self, error: rspack_error::Error) {
    eprintln!("watch error: {error}");
    self.0.send("error").unwrap();
  }
}

fn main() {
  let dir = tempfile::tempdir().unwrap();
  let path = dir.path().join("entry.js");
  let mut file = File::create(&path).unwrap();
  file
    .set_modified(UNIX_EPOCH + Duration::from_secs(1_600_000_000))
    .unwrap();
  let watcher = FsWatcher::new(
    FsWatcherOptions {
      aggregate_timeout: Some(5),
      ..Default::default()
    },
    Default::default(),
  );
  let (tx, rx) = channel();
  let record = Record(tx);
  futures::executor::block_on(watcher.watch(
    (
      std::iter::once(InternedPath::from(path.to_str().unwrap())),
      empty(),
    ),
    (empty(), empty()),
    (empty(), empty()),
    SystemTime::now(),
    Box::new(record.clone()),
    Box::new(record),
  ));
  std::thread::sleep(Duration::from_millis(100));
  assert!(rx.try_recv().is_err());

  let mut held = Vec::new();
  while held.len() < 128 {
    match File::open("/dev/null") {
      Ok(fd) => held.push(fd),
      Err(err) => {
        assert_eq!(err.raw_os_error(), Some(24));
        break;
      }
    }
  }
  assert!(held.len() < 128, "run with ulimit -Sn 128");
  let available: usize = std::env::args().nth(1).unwrap().parse().unwrap();
  held.truncate(held.len() - (available - 1));
  println!("first edit, {available} descriptors available after closing the file");
  file.write_all(b"export default 1;").unwrap();
  drop(file);
  let timeout = Duration::from_secs(3);
  for expected in ["change", "aggregate"] {
    let event = rx.recv_timeout(timeout).unwrap();
    println!("{event}");
    assert_eq!(event, expected);
  }
  drop(held);
  futures::executor::block_on(watcher.close()).unwrap();
  assert!(rx.try_recv().is_err());
  println!("closed");
}
