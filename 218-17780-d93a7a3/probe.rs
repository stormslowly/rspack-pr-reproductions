#![allow(dead_code)]
include!("../src/lib.rs");

type Paths = (Vec<InternedPath>, Vec<InternedPath>);
type Batch = (Paths, Paths, Paths);

struct Fixture {
    temp: tempfile::TempDir,
    target: InternedPath,
    case: &'static str,
    start: SystemTime,
}

impl Fixture {
    fn new(case: &'static str) -> Self {
        let temp = tempfile::tempdir().unwrap();
        let name = if matches!(case, "alone" | "gap") {
            "skip/leaf"
        } else {
            "x"
        };
        let target = InternedPath::from(temp.path().join(name).to_str().unwrap());
        if name != "x" {
            std::fs::create_dir_all(target.as_path()).unwrap();
        }
        Self {
            temp,
            target,
            case,
            start: SystemTime::now() - std::time::Duration::from_secs(5),
        }
    }

    fn root(&self) -> InternedPath {
        InternedPath::from(self.temp.path().to_str().unwrap())
    }

    fn matcher(&self) -> Arc<IgnoredMatcher> {
        let ignored = if self.live() {
            FsWatcherIgnored::Function(Arc::new(|path| {
                Box::pin(async move { path.ends_with("/skip") })
            }))
        } else {
            FsWatcherIgnored::None
        };
        Arc::new(IgnoredMatcher::new(ignored))
    }

    fn live(&self) -> bool {
        matches!(self.case, "alone" | "gap")
    }

    fn batches(&self) -> Vec<Batch> {
        let add = |p| (vec![p], vec![]);
        let empty = || (vec![], vec![]);
        let target = self.target.clone();
        let slash = InternedPath::from(self.temp.path().join("x/").to_str().unwrap());
        assert!(slash.as_str().ends_with('/'));
        match self.case {
            "exact" => vec![(add(target.clone()), empty(), add(target))],
            "cold" => vec![(add(target), empty(), add(slash))],
            "warm" => vec![
                (empty(), empty(), add(slash)),
                (add(target), empty(), empty()),
            ],
            "alone" => vec![(empty(), add(target), empty())],
            "gap" => vec![(empty(), (vec![self.root(), target], vec![]), empty())],
            _ => unreachable!(),
        }
    }
}

#[derive(Default)]
struct Output {
    raw: Vec<FsEventKind>,
    deps: Vec<FsEventKind>,
    context: bool,
}

impl Output {
    fn record(&mut self, f: &Fixture, events: ResolvedEvents) {
        for e in events.raw.into_iter().chain(events.recovered) {
            assert_eq!(e.path, f.target);
            self.raw.push(e.kind);
        }
        for e in events.dependencies {
            assert_eq!(
                e.path,
                if f.case == "gap" {
                    f.root()
                } else {
                    f.target.clone()
                }
            );
            self.deps.push(e.kind);
        }
        if let Some(path) = events.context_removal {
            assert_eq!(path, f.target);
            assert!(!self.context);
            self.context = true;
        }
    }

    fn report(&self, f: &Fixture, engine: &str, (files, dirs): (TimeInfoEntries, TimeInfoEntries)) {
        let entries = if f.live() { dirs } else { files };
        assert!(
            entries
                .iter()
                .any(|(p, e)| p == f.target.as_str() && matches!(e, TimeInfoEntry::Null))
        );
        println!(
            "{engine} {} raw={:?} deps={:?} context={} null=true",
            f.case, self.raw, self.deps, self.context
        );
    }
}

async fn legacy(f: Fixture) {
    let state = SubscriptionState::new(Arc::new(WatcherManager::new(f.matcher(), false)));
    let analyzer = analyzer::RecommendedAnalyzer::default();
    let mut out = Output::default();
    for (files, dirs, missing) in f.batches() {
        state.reset();
        let delta = state
            .update_with_start_time(files, dirs, missing, f.start)
            .await
            .unwrap();
        for attach in delta.attach_events {
            if !f.live() {
                assert_eq!(attach.raw.path, f.target);
                assert_eq!(attach.dep.as_interned(), &f.target);
                out.raw.push(attach.raw.kind);
                out.deps.push(attach.raw.kind);
            }
        }
        let scanned =
            scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
        state.manager.prune_deferred(delta.deferred_prune);
        for e in scanned {
            if let Some(events) = events::process_watch_event(
                &state.manager,
                &analyzer,
                &e,
                events::EventOrigin::Scan,
                None,
                &[],
            )
            .await
            {
                if !f.live() {
                    out.record(&f, events);
                }
            }
        }
    }
    if f.live() {
        use notify::Watcher;
        let (send, mut recv) = mpsc::unbounded_channel();
        let mut watcher = notify::recommended_watcher(move |e| {
            let _ = send.send(e);
        })
        .unwrap();
        watcher
            .watch(
                f.target.as_path().as_std_path(),
                notify::RecursiveMode::NonRecursive,
            )
            .unwrap();
        std::fs::remove_dir(f.target.as_path()).unwrap();
        let deletion = tokio::time::timeout(std::time::Duration::from_secs(3), recv.recv())
            .await
            .unwrap()
            .unwrap()
            .unwrap();
        assert!(
            matches!(deletion.kind, notify::EventKind::Remove(_)),
            "{deletion:?}"
        );
        assert_eq!(
            deletion.paths.as_slice(),
            &[f.target.as_path().as_std_path()]
        );
        let event = FsEvent::new(
            InternedPath::from(deletion.paths[0].to_str().unwrap()),
            FsEventKind::Remove,
        );
        if let Some(events) = events::process_watch_event(
            &state.manager,
            &analyzer,
            &event,
            events::EventOrigin::Disk { appeared: false },
            None,
            &[],
        )
        .await
        {
            out.record(&f, events);
        }
    }
    out.report(&f, "legacy", state.manager.collect_time_info_entries());
}

#[cfg(review_head)]
include!("routing_driver.inc");

#[tokio::main(flavor = "current_thread")]
async fn main() {
    for case in ["exact", "cold", "warm", "alone", "gap"] {
        legacy(Fixture::new(case)).await;
        #[cfg(review_head)]
        run_graph(Fixture::new(case)).await;
    }
}
