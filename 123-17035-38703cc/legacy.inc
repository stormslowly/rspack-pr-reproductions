type State = paths::PathManager;
fn inspect_inflight(_: &State, _: &InternedPath, _: &InternedPath) {}
fn init(ignored: FsWatcherIgnored) -> State { State::new(ignored) }
async fn update(s: &State, dirs: (Vec<InternedPath>, Vec<InternedPath>)) {
    s.reset();
    s.update_with_start_time(Default::default(), dirs, Default::default(), SystemTime::now()).await.unwrap();
}
async fn scan_root(s: &State, _: &InternedPath) { s.scan_contexts(SystemTime::now()).await; }
async fn created(s: &State, dir: &InternedPath) { assert!(s.set_context_entry(dir, false).await); }
