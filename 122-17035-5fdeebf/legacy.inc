type State = paths::PathManager;
fn create(ignore: FsWatcherIgnored) -> State { State::new(ignore) }
async fn register(s: &State, dirs: Vec<InternedPath>, start: SystemTime) {
    s.update_with_start_time(Default::default(), (dirs, vec![]), Default::default(), start).await.unwrap();
}
async fn traverse(s: &State, _: Vec<InternedPath>, start: SystemTime) { s.scan_contexts(start).await; }
// The legacy scan is serial: it always descends again when the parent discovers the child.
async fn wait_for_child(_: &State, _: &InternedPath) {}
fn times(s: &State) -> (TimeInfoEntries, TimeInfoEntries) { s.collect_time_info_entries() }
