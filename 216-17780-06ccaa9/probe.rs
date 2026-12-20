#![allow(dead_code)]
include!("../src/lib.rs");

type Paths = (Vec<InternedPath>, Vec<InternedPath>);
type Batch = (Paths, Paths, Paths);

fn add(p: &InternedPath) -> Paths {
    (vec![p.clone()], vec![])
}
fn remove(p: &InternedPath) -> Paths {
    (vec![], vec![p.clone()])
}
fn empty() -> Paths {
    (vec![], vec![])
}

struct Fixture {
    temp: tempfile::TempDir,
    batches: [Batch; 2],
    start: SystemTime,
    case: &'static str,
}

impl Fixture {
    fn new(case: &'static str) -> Self {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        let path = |name: &str| InternedPath::from(root.join(name).to_str().unwrap());
        let out = path("out");
        let seed = path("out/seed");
        let batches = match case {
            "switch" | "retain" => [
                (empty(), empty(), (vec![out.clone(), seed], vec![])),
                (empty(), add(&out), if case == "switch" { remove(&out) } else { empty() }),
            ],
            "slash" | "plain" => [
                (empty(), empty(), empty()),
                (empty(), add(&path(if case == "slash" { "out/" } else { "out" })), add(&out)),
            ],
            "withdraw" | "explicit" => {
                let top = InternedPath::from(root.to_str().unwrap());
                let mid = path("skip/mid");
                let leaf = path("skip/mid/leaf");
                std::fs::create_dir_all(leaf.as_path()).unwrap();
                if case == "explicit" {
                    [
                        (empty(), (vec![top, mid.clone(), leaf.clone()], vec![]), empty()),
                        (empty(), (vec![], vec![mid, leaf]), empty()),
                    ]
                } else {
                    [
                        (empty(), (vec![top, leaf.clone()], vec![]), add(&mid)),
                        (empty(), remove(&leaf), remove(&mid)),
                    ]
                }
            }
            _ => unreachable!(),
        };
        Self { temp, batches, start: SystemTime::now() - std::time::Duration::from_secs(5), case }
    }

    fn ignored(&self) -> Arc<IgnoredMatcher> {
        let matcher = if matches!(self.case, "withdraw" | "explicit") {
            FsWatcherIgnored::Function(Arc::new(|path| {
                Box::pin(async move {
                    tokio::task::yield_now().await;
                    path.ends_with("/skip")
                })
            }))
        } else {
            FsWatcherIgnored::None
        };
        Arc::new(IgnoredMatcher::new(matcher))
    }

    fn names(&self, paths: impl Iterator<Item = String>) -> Vec<String> {
        let mut names = paths.map(|p| p.strip_prefix(self.temp.path().to_str().unwrap()).unwrap().to_owned()).collect::<Vec<_>>();
        names.sort();
        names
    }

    fn snapshot(&self, (_, dirs): (TimeInfoEntries, TimeInfoEntries)) -> Vec<String> {
        if !matches!(self.case, "withdraw" | "explicit") {
            assert!(!self.temp.path().join("out").exists());
            assert_eq!(dirs.len(), 1);
            assert!(matches!(dirs[0].1, TimeInfoEntry::Null));
        }
        self.names(dirs.into_iter().map(|(path, _)| path))
    }
}

async fn legacy(f: Fixture) {
    let state = SubscriptionState::new(Arc::new(WatcherManager::new(f.ignored(), false)));
    for (i, (files, dirs, missing)) in f.batches.clone().into_iter().enumerate() {
        state.reset();
        let delta = state.update_with_start_time(files, dirs, missing, f.start).await.unwrap();
        let events = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
        state.manager.prune_deferred(delta.deferred_prune);
        if i == 1 {
            let removes = f.names(delta.attach_events.iter().map(|a| &a.raw).chain(&events)
                .filter(|e| e.kind == FsEventKind::Remove).map(|e| e.path.as_str().to_owned()));
            let dirs = f.snapshot(state.manager.collect_time_info_entries());
            println!("legacy {} removes={removes:?} dirs={dirs:?}", f.case);
        }
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    for case in ["retain", "switch", "plain", "slash", "explicit", "withdraw"] {
        legacy(Fixture::new(case)).await;
        #[cfg(review_head)]
        run_graph(Fixture::new(case)).await;
    }
}

#[cfg(review_head)]
include!("contexts_driver.inc");
