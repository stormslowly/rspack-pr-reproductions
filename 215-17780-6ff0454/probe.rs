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
        let x = path("x");
        let batches = match case {
            "cold" => [
                (empty(), empty(), empty()),
                (add(&x), empty(), add(&x)),
            ],
            "recover-dir" => [
                (empty(), empty(), add(&path("out/seed"))),
                (empty(), add(&path("out")), empty()),
            ],
            "recover-file" => [
                (empty(), empty(), add(&path("out/seed"))),
                (add(&path("out/x")), empty(), empty()),
            ],
            "mask-sync" | "mask-async" => [
                (empty(), empty(), add(&path("seed"))),
                (add(&x), empty(), add(&x)),
            ],
            "demote" | "rejected-parent" => {
                std::fs::create_dir_all(root.join("skip/leaf")).unwrap();
                let dir = InternedPath::from(root.to_str().unwrap());
                let leaf = path("skip/leaf");
                [
                    (empty(), (vec![dir, leaf.clone()], vec![]), empty()),
                    (empty(), if case == "rejected-parent" {
                        (vec![path("skip")], vec![leaf])
                    } else { remove(&leaf) }, empty()),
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
        let case = self.case;
        if matches!(case, "mask-sync" | "migrate" | "recover-dir") {
            return Arc::new(IgnoredMatcher::new(FsWatcherIgnored::None));
        }
        let seen = AtomicBool::new(false);
        let ignored = FsWatcherIgnored::Function(Arc::new(move |path| {
            let second = case == "cold" && path.ends_with("/x") && seen.swap(true, Ordering::SeqCst);
            Box::pin(async move {
                tokio::task::yield_now().await;
                if second {
                    tokio::time::sleep(std::time::Duration::from_millis(250)).await;
                }
                if case == "recover-file" && path.ends_with("/out/x") {
                    std::fs::create_dir_all(std::path::Path::new(&path).parent().unwrap()).unwrap();
                }
                path.ends_with("/skip")
            })
        }));
        Arc::new(IgnoredMatcher::new(ignored))
    }

    fn before(&self, i: usize) {
        if i == 1 && self.case == "recover-dir" {
            std::fs::create_dir(self.temp.path().join("out")).unwrap();
        }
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
        if self.case == "recover-dir" && i == 1 {
            assert!(dirs.iter().any(|(path, e)| path.ends_with("/out") && matches!(e, TimeInfoEntry::OnlySafeTimeEntry { .. })));
            return "out=present".into();
        }
        if matches!(self.case, "demote" | "rejected-parent") {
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
            return format!("dirs={names:?}");
        }
        if i == 0 && self.case == "migrate" {
            assert!(matches!(entry("/x"), Some(TimeInfoEntry::Entry { .. })));
        }
        if i == 1 {
            if self.case == "recover-file" {
                assert!(self.temp.path().join("out").is_dir());
                assert!(!self.temp.path().join("out/x").exists());
            } else {
                assert!(!self.temp.path().join("x").exists());
            }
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
            let emitted = delta.attach_events.iter().map(|a| &a.raw).chain(&events);
            if f.case == "recover-file" {
                assert!(emitted.clone().any(|e| e.kind == FsEventKind::Remove && e.path.as_str().ends_with("/out/x")));
            }
            if f.case == "recover-dir" {
                assert!(emitted.clone().any(|e| e.kind == FsEventKind::Change && e.path.as_str().ends_with("/out")));
            }
            let removes = emitted
                .filter(|e| e.kind == FsEventKind::Remove)
                .count();
            println!("legacy {} removes={removes} {snapshot}", f.case);
        }
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    for case in ["mask-sync", "mask-async", "demote", "migrate", "recover-dir", "cold", "rejected-parent", "recover-file"] {
        legacy(Fixture::new(case)).await;
        #[cfg(review_head)]
        run_graph(Fixture::new(case)).await;
    }
}

#[cfg(review_head)]
include!("edges_driver.inc");
