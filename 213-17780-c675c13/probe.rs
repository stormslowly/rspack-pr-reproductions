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

fn matcher(asynchronous: bool) -> Arc<IgnoredMatcher> {
    Arc::new(IgnoredMatcher::new(if asynchronous {
        FsWatcherIgnored::Function(Arc::new(|path| {
            Box::pin(async move {
                tokio::task::yield_now().await;
                path.ends_with("/skip")
            })
        }))
    } else {
        FsWatcherIgnored::None
    }))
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
        let x = path("x");
        let batches = match case {
            "mask-sync" | "mask-async" => [
                (empty(), empty(), add(&path("seed"))),
                (add(&x), empty(), add(&x)),
            ],
            "demote" => {
                std::fs::create_dir_all(root.join("skip/leaf")).unwrap();
                let dir = InternedPath::from(root.to_str().unwrap());
                let leaf = path("skip/leaf");
                [
                    (empty(), (vec![dir, leaf.clone()], vec![]), empty()),
                    (empty(), remove(&leaf), empty()),
                ]
            }
            "migrate" => {
                std::fs::write(root.join("x"), "x").unwrap();
                [(add(&x), empty(), empty()), (remove(&x), empty(), add(&x))]
            }
            _ => unreachable!(),
        };
        Self {
            temp,
            batches,
            start: SystemTime::now() - std::time::Duration::from_secs(5),
            case,
        }
    }

    fn ignored(&self) -> Arc<IgnoredMatcher> {
        matcher(matches!(self.case, "mask-async" | "demote"))
    }

    fn before(&self, i: usize) {
        if i == 1 && self.case == "migrate" {
            std::fs::remove_file(self.temp.path().join("x")).unwrap();
        }
    }

    fn snapshot(&self, i: usize, (files, dirs): (TimeInfoEntries, TimeInfoEntries)) -> String {
        let entry = |p: &str| {
            files
                .iter()
                .find(|(name, _)| name.ends_with(p))
                .map(|(_, e)| e)
        };
        if self.case == "demote" {
            let mut names: Vec<_> = dirs
                .iter()
                .map(|(name, _)| {
                    name.strip_prefix(self.temp.path().to_str().unwrap())
                        .unwrap()
                })
                .collect();
            names.sort();
            if i == 0 {
                assert_eq!(names, ["", "/skip/leaf"]);
            }
            return format!("dirs={}", names.len());
        }
        if i == 0 && self.case == "migrate" {
            assert!(matches!(entry("/x"), Some(TimeInfoEntry::Entry { .. })));
        }
        if i == 1 {
            assert!(!self.temp.path().join("x").exists());
        }
        match entry("/x") {
            Some(TimeInfoEntry::Null) => "x=null",
            Some(TimeInfoEntry::Entry { .. }) => "x=timestamp",
            None if i == 0 => "no-x",
            other => panic!("unexpected entry {other:?}"),
        }
        .into()
    }
}

async fn legacy(f: Fixture) {
    let state = SubscriptionState::new(Arc::new(WatcherManager::new(f.ignored(), false)));
    for (i, (files, dirs, missing)) in f.batches.clone().into_iter().enumerate() {
        f.before(i);
        state.reset();
        let delta = state
            .update_with_start_time(files, dirs, missing, f.start)
            .await
            .unwrap();
        let events =
            scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
        state.manager.prune_deferred(delta.deferred_prune);
        let snapshot = f.snapshot(i, state.manager.collect_time_info_entries());
        if i == 1 {
            let removes = delta
                .attach_events
                .iter()
                .map(|a| &a.raw)
                .chain(&events)
                .filter(|e| e.kind == FsEventKind::Remove)
                .count();
            println!("legacy {} removes={removes} {snapshot}", f.case);
        }
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    for case in ["mask-sync", "mask-async", "demote", "migrate"] {
        legacy(Fixture::new(case)).await;
        #[cfg(review_head)]
        run_graph(Fixture::new(case)).await;
    }
}

#[cfg(review_head)]
include!("graph_driver.inc");
